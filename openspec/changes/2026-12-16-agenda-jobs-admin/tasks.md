# Tasks

## 1. Base, spike y dependencias

- [x] 1.1 Crear rama de trabajo `MISC-537` en `recetar-api` desde `refactor-mati` y registrar su nombre en `proposal.md`. Verificar con `git rev-parse --abbrev-ref HEAD` que no se trabaja sobre `main`/`REC-316-b` directamente.
- [x] 1.2 Verificar prerequisitos de entorno: Node 24 (`node -v`), MongoDB >= 4 en la base objetivo (`db.version()` con cliente/mongosh) y que existe `MONGODB_URI`. Documentar la versión de Mongo verificada en el PR.
- [x] 1.3 Actualizar `package.json`: `agenda@6.2.9`, `@agendajs/mongo-backend@4.0.6`, `agendash@8.2.7`; quitar `agendash@1.0.0` y tipos obsoletos si no aplican. Verificar con `npm install`, `npm run build` y `npm ls agenda agendash @agendajs/mongo-backend` que queda una sola versión de Agenda y Agendash 8.
- [x] 1.4 Ejecutar spike de carga de Agenda 6/Agendash 8 desde el proyecto TS/CJS (adapter o `import()` según corresponda): script temporal que conecta a Mongo de prueba, crea Agenda y monta `createExpressMiddleware` en una app Express. Verificar que responde `/api/info` o equivalente y documentar en `design.md` si se necesitó adapter ESM.

## 2. Runtime, worker y configuración de jobs

- [x] 2.1 Implementar el catálogo de definiciones con metadata y la colección `agendaJobConfigs` (defaults de los 3 jobs actuales), con validación de cron/zona/timeout y seed idempotente (`$setOnInsert`). Agregar tests con `mongodb-memory-server`: el seed crea faltantes, no pisa config existente y rechaza cron inválido. Verificar con `npm test -- <archivo>`.
- [x] 2.2 Separar `AgendaAdminService` (sin `start()` ni ejecución de handlers) del worker en `src/agenda-worker.ts` (define handlers, sincroniza programaciones y llama `start()`). Actualizar scripts de `package.json` (`dev:agenda-worker`, `start:agenda-worker`, `dev:all`, `start:all`) y retirar `agenda-ui`/`agenda-ui:prod`. Verificar con test unitario/spy que el admin service nunca arranca workers y con `npm run build`.
- [x] 2.3 Implementar sincronización config → Agenda recurrente: alta/actualización por `name` sin duplicar, cancelación de recurrencia cuando `enabled=false`, reprogramación al cambiar cron/zona y ejecución manual como job `single` sin modificar la recurrencia. Agregar tests de persistencia tras reinicio, job deshabilitado y run-now. Verificar con `npm test -- <archivos>`.
- [x] 2.4 Conectar los handlers actuales de los 3 jobs (`sync-praxys-identifiers`, `vencimiento-recetas`, `actualizar-estados-dispensa`) al worker respetando timeout/concurrencia y registrando éxito/fallo. Agregar tests de ejecución correcta, error registrado y que un fallo no cancela la recurrencia. Verificar con `npm test` y una corrida manual del worker contra Mongo de desarrollo.
- [x] 2.5 Verificar el ownership único: con API arriba y worker detenido un job con horario cumplido no se ejecuta; con worker dedicado arriba se ejecuta una sola vez. Agregar prueba de integración/automatizada o verificación manual documentada en el PR.

## 3. Auth, RBAC, UI y auditoría

- [x] 3.1 Agregar grants del recurso `job` en `src/shared/security/access-control.ts`: `admin` con `create/read/update/delete:any`; `owner` con `read:any` y `delete:any`. Agregar tests: admin permitido, owner acotado, `professional`/`pharmacist` rechazados con 403 y sin token 401. Verificar con `npm test`.
- [x] 3.2 Implementar endpoints de sesión de administración: login que reutiliza `AuthService.login` y setea cookie `agenda_session` httpOnly/Secure(prod)/SameSite=Strict/Path=/agenda; logout; middleware que valida JWT y carga usuario/roles; validación CSRF por Origin/Referer en métodos unsafe y rate limit de login. Tests de cookie, 401 sin sesión, logout, 403 CSRF y límite de intentos. Verificar con `npm test`.
- [x] 3.3 Implementar sanitización de `data` de jobs (enmascarar claves sensibles/truncar payloads) y auditoría con `recordAudit` en cada mutación (run, requeue, update config, pause/resume, delete) incluyendo fallos. Tests de payload sensible enmascarado y evento de auditoría generado. Verificar con `npm test`.
- [x] 3.4 Montar Agendash 8 bajo `/agenda` en la API detrás de login/RBAC, con página de login local mínima y assets servidos localmente; eliminar `src/agenda-ui.ts` y referencias a Agendash 1.0. Tests/verificación: sin sesión 401/redirect, con admin carga UI y assets desde mismo origen (sin URLs a CDN), sin permisos 403, y confirmar que no queda ningún proceso/puerto 3001 de UI vieja.

## 4. Verificación integral y documentación

- [x] 4.1 Actualizar documentación operativa (`README`, `AGENTS.md`, `.env.example` y doc de Agenda): proceso worker dedicado en producción, scripts nuevos, variables de entorno, colección `agendaJobConfigs`, cómo agregar un job y cómo operar/rollback. Verificar que los comandos documentados existen en `package.json` y corren en local.
- [x] 4.2 Ejecutar `npm run lint`, `npm run build` y `npm test` completos sin errores. Verificar por búsqueda que no queden referencias activas a `agendash@1`, CDN externos en assets de UI ni el entrypoint `agenda-ui` sin auth.
- [x] 4.3 Prueba end-to-end manual/manual asistida en dev: levantar Mongo + API (`npm run dev`) + worker (`npm run dev:agenda-worker`); login con usuario admin, ver los 3 jobs, ejecutar uno ahora, cambiar un cron y reiniciar worker verificando persistencia, pausar/reanudar/eliminar una ejecución de prueba, logout y verificar 403 con usuario no admin. Registrar evidencia en el PR.

## Workflow follow-up

- Archivar este change y sincronizar las specs `job-scheduling` y `job-administration` cuando las tareas 1–4 estén completas.
- Registrar en `openspec/changes/agenda-jobs-admin-multirepo/proposal.md` y `tasks.md` del workspace la rama y commit finales de `recetar-api` para habilitar la implementación en ANDES.
