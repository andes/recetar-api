# Design

## Context

Ver `proposal.md` — Why. Estado y restricciones relevantes:

- `recetar-api` corre sobre Node 24 y TypeScript con `module: nodenext`, pero el paquete no declara `type: module` (emite CommonJS).
- Hoy `src/agenda/agenda.service.ts` usa `agenda@3.1.0`; `src/agenda-ui.ts` monta `agendash@1.0.0` en `/` en un puerto separado sin auth y es el único entrypoint que arranca `AgendaService` y el scheduler.
- `src/server.ts` no inicializa Agenda; `src/agenda/` tiene 3 jobs async (`sync-praxys-identifiers`, `vencimiento-recetas`, `actualizar-estados-dispensa`).
- El acceso ya se resuelve con JWT (`checkAuth`) y RBAC `access-control` con roles `owner`, `admin`, `auditor`, etc.; la auditoría de dominio se registra con `recordAudit` de `src/shared/audit`.
- En producción las ejecuciones correrán en una instancia dedicada; la API puede tener réplicas y no debe ejecutar workers.
- Restricción externa: Agenda 6 es ESM-only y usa su propio driver MongoDB; hay que validar integración con la compilación CJS y con MongoDB del entorno.

## Goals / Non-Goals

**Goals:**

- Dejar una única fuente de verdad de configuración de jobs, editable desde la UI y sobrevivible a reinicios.
- Separar worker de ejecución y API/administración de forma explícita y operable.
- Reemplazar la UI vieja sin auth por Agendash 8 detrás del login/RBAC de RecetAR.
- Mantener el comportamiento de los 3 jobs actuales y permitir auditoría y sanitización de datos.

**Non-Goals:**

- Construir una UI propia o modificar `recetar-app`.
- Migrar los jobs de ANDES (queda en el change paraguas).
- Cambiar las reglas de negocio de los handlers de los 3 jobs.
- Soportar múltiples workers compitiendo activamente en esta iteración; la instancia dedicada es el worker oficial (los locks de Agenda siguen siendo defensa adicional).

## Decisions

### D1. Agenda 6 + backend Mongo, con conexión propia
Se actualiza a `agenda@6.2.9` y `@agendajs/mongo-backend@4.0.6`, usando la misma base de `MONGODB_URI` y la colección `agendaJobs`. Agenda 6 abre su propia conexión con driver MongoDB 6; no se reutiliza la conexión de Mongoose 5.

- Verificación previa (spike): confirmar MongoDB >= 4 en producción y que `agenda`/backend se pueden cargar desde el proyecto CJS/TS. Si TypeScript se queja por ESM-only, se encapsula la carga en un adapter con `await import()`/`createRequire` o se ejecuta el worker como entrypoint ESM; el resto del código consume una interfaz tipada propia.
- Resultado del spike (Node `24.15.0`, MongoDB `8.0.38`): `await import('agenda')`, `await import('@agendajs/mongo-backend')` y `await import('agendash')` desde TS/CJS (`module: nodenext`, sin `type: module`) funcionan sin adapter adicional; los tipos ESM se importan sólo con `import type ... with { 'resolution-mode': 'import' }`. El script temporal creó una `Agenda` con `MongoBackend`, levantó Express y verificó `GET /agenda/api` → 200 y `GET /agenda/` → 200 con HTML local. `MongoBackend` usa su propia conexión y requiere `mongodb` 6/7: se actualizó la dependencia directa `mongodb` a `6.22.0` y se mapeó el tipo `mongodb` de Mongoose 5 a `@types/mongodb` 3 en `tsconfig.json` para no romper el tipado legacy. El frontend de Agendash usa la ruta relativa `api`, por lo que `/agenda` debe resolver con barra final (`/agenda/`) o redirigir.
- Alternativa descartada: mantener Agenda 3.1 + actualizar sólo Agendash (Agendash 8 exige Agenda 6 y el contrato de seguridad/ESM no se resuelve).

### D2. Agendash 8 montado por la API, sin CDN
Se elimina `agendash@1.0.0` y el servidor `src/agenda-ui.ts`. Agendash 8 (`createExpressMiddleware`) se monta en el router de administración de la API bajo `/agenda`, sirviendo su bundle local. No se usan assets remotos ni se agrega un servidor frontend separado.

- La sesión y el RBAC se aplican como middlewares antes de montar el middleware de Agendash.
- Se valida que la UI sólo haga requests al mismo origen.

### D3. Separación worker / admin
- `src/agenda-worker.ts`: entrypoint dedicado a ejecutar. Conecta Mongo, registra el catálogo y handlers, sincroniza programaciones y llama `start()`. En producción corre en la instancia dedicada (único proceso que ejecuta).
- `AgendaAdminService`: cliente de Agenda para la API. Conecta backend y permite consultar/crear/reprogramar/eliminar jobs, pero **no** llama `start()` ni define ejecución de handlers.
- `AgendaService` actual se divide en piezas: catálogo/configuración, conexión/backend compartido, worker y administración.
- Scripts: reemplazar `start:agenda-ui`/`dev:agenda-ui` por `start:agenda-worker`/`dev:agenda-worker`; `dev:all` y `start:all` corren API + worker. Documentar que en producción el worker se despliega en su instancia propia y la API no arranca Agenda como worker.

### D4. Configuración persistente en colección propia + sincronización con Agenda
La configuración de negocio se guarda en una colección nueva `agendaJobConfigs`, con `_id`/clave `name` y campos `enabled`, `cron`, `timezone`, `timeoutMs`, `concurrency`, `updatedBy`, `updatedAt`. El catálogo de metadata (descripción, handler, defaults, si acepta timeout/concurrencia) vive en código.

- El seed del worker/API inserta defaults con `$setOnInsert` sólo si no existe el documento; nunca pisa cambios de UI.
- Al iniciar el worker y al editar desde administración, se sincroniza la programación recurrente en Agenda a partir de `agendaJobConfigs`: crear/actualizar job recurrente por `name`, cancelar el recurrente si `enabled=false`, reprogramar con el nuevo cron/zona si cambia.
- Las ejecuciones manuales se encolan como job one-off (`agenda.now`, `type: normal`, `data.manual=true`) sin tocar el job recurrente (`type: single`).
- Alternativa descartada: editar directamente documentos de `agendaJobs` como fuente de verdad (se mezclan ejecuciones históricas con configuración y se pierde metadata/timeout).

### D5. Login y sesión de navegador reutilizando AuthService
La UI de Agendash no maneja Bearer por su cuenta; se agrega un login mínimo en el router `/agenda`:

- `GET /agenda/login` sirve un formulario local mínimo; `POST /agenda/auth/login` reutiliza `AuthService.login` (mismas validaciones, bloqueo por contraseña vencida, etc.) y setea una cookie `agenda_session` con el JWT, `httpOnly`, `secure` en producción, `sameSite=strict`, `path=/agenda`, expiración alineada a `TOKEN_LIFETIME`.
- Middleware de sesión verifica el JWT con el secreto existente, carga el usuario/roles como `checkAuth` y deja el principal en la request. `POST /agenda/auth/logout` limpia la cookie.
- Protección CSRF sin modificar el frontend de Agendash: cookie `SameSite=Strict` + validación de `Origin`/`Referer` contra el host en métodos unsafe. Si el navegador no envía un Origin válido, se rechaza con 403. Se limita la tasa de intentos de login.
- Alternativa descartada: login separado con usuario/password propio (duplica identidad y riesgo) o proxy externo de autenticación (depende de infraestructura no presente en el repo).

### D6. RBAC: recurso `job`
Se agregan grants en `src/shared/security/access-control.ts`:
- `admin`: `create:any`, `read:any`, `update:any`, `delete:any` sobre `job`.
- `owner`: `read:any`, `delete:any` sobre `job` (coherente con otros recursos administrativos).
- Los demás roles no tienen grants.

Mapeo de operaciones de Agendash/administración: lectura/listado/detalle → `read:any`; ejecutar ahora/crear/requeue → `create:any`/`update:any` según la acción; editar configuración → `update:any`; eliminar → `delete:any`. Cada ruta aplica middleware `requirePermission` acorde. La sesión de cookie pasa por el mismo evaluador RBAC que las rutas JWT.

### D7. Sanitización y auditoría
- Los endpoints de administración transforman los jobs antes de devolverlos: se enmascaran claves sensibles (`password`, `token`, `secret`, `authorization`, `email`/PII según lista configurable) y se trunca `data` extenso; el detalle nunca devuelve secretos completos.
- Cada mutación llama a `recordAudit` con `action` (`job.admin.run`, `job.admin.requeue`, `job.admin.update_config`, `job.admin.delete`, etc.), actor, job, resultado y cambios sanitizados. Los fallos también se registran.

### D8. Datos existentes en `agendaJobs`
Los 3 jobs actuales ya viven en `agendaJobs` bajo Agenda 3.1. Antes de activar el worker nuevo se verifica compatibilidad de documentos y se evita duplicar: el seed crea `agendaJobConfigs` con los defaults y el worker adopta/actualiza la programación existente por `name` en lugar de crear otra. Se documenta un plan de rollback (detener worker nuevo, volver a la versión anterior del repo; la colección no se borra).

## Risks / Trade-offs

- [Agenda 6 ESM-only con proyecto CJS/TS] → spike de carga y adapter aislado; si no es viable, worker en entrypoint ESM y API usa adapter con import dinámico.
- [Doble conexión a MongoDB (Mongoose + driver de Agenda)] → aceptado; usar la misma base y `agendaJobs`, verificar versión de servidor y monitorear conexiones.
- [Instancia de worker caída deja jobs sin ejecutar] → monitoreo/alerta sobre última ejecución, documentación de operación y healthcheck del worker.
- [Cookie de sesión en la UI detrás de proxy/HTTPS] → respetar `TRUST_PROXY`/HTTPS, `Secure` en producción y validar `Origin`; documentar configuración de proxy.
- [UI de terceros (Agendash 8) con API interna] → se fija versión exacta, se envuelve con nuestros middlewares y se prueba el flujo login/RBAC/CSRF; si una versión rompe compatibilidad se puede fijar una versión anterior.
- [Migración de datos de `agendaJobs` y cambios de configuración] → pruebas con `mongodb-memory-server`, seed idempotente y verificación manual en dev con los 3 jobs; no borrar la colección en el deploy.
- [Permisos demasiado amplios] → sólo `admin` con CRUD y `owner` acotado; tests de 401/403 para roles no autorizados.

## Migration Plan

1. Rama nueva en `recetar-api`; mantener la versión actual como rollback.
2. Spike de Agenda 6/Agendash 8 y verificación de Mongo.
3. Implementar configuración/catálogo, worker y admin service con tests.
4. Implementar auth/RBAC/UI/auditoría con tests y prueba manual.
5. Deploy: detener proceso `agenda-ui` viejo y exponer la API nueva; levantar la instancia dedicada de worker; verificar que no queda el puerto 3001 público y que los 3 jobs se ejecutan con sus cadencias.
6. Rollback: detener worker nuevo, volver a desplegar la versión anterior; conservar `agendaJobConfigs` y `agendaJobs` sin borrar.
