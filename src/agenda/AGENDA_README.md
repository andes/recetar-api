# Administración y ejecución de jobs (Agenda 6 + Agendash 8)

## Arquitectura

- **API (`src/server.ts`)**: expone la API REST y la administración de jobs en `/agenda` (Agendash 8 + endpoints propios de configuración). Usa `AgendaAdminService`, que conecta Agenda 6 con su propio `MongoBackend` pero **nunca llama `agenda.start()` ni ejecuta handlers**. Puede haber varias réplicas de API.
- **Worker dedicado (`src/agenda-worker.ts`)**: único proceso que registra handlers, sincroniza las programaciones recurrentes y llama `agenda.start()`. En producción debe correr en una instancia propia, separada de las instancias HTTP.
- **Agendash 8** se sirve desde la API en `/agenda` con assets locales (sin CDN). El login mínimo está en `/agenda/login` y reutiliza `AuthService.login`; la sesión es una cookie `agenda_session` (`httpOnly`, `SameSite=Strict`, `Path=/agenda`, `Secure` en producción, expiración alineada a `TOKEN_LIFETIME`). Logout la limpia y revoca el token en el proceso.
- Las mutaciones por cookie validan `Origin`/`Referer` contra el host de la request (CSRF) y el login tiene rate limit por IP+identificador. Las rutas y la UI exigen permisos del recurso `job`: `admin` CRUD completo y `owner` lectura + eliminación.

## Scripts

| Script | Uso |
|---|---|
| `npm run dev` | API en desarrollo (nodemon, solo administración; no ejecuta jobs) |
| `npm run dev:agenda-worker` | Worker dedicado en desarrollo (nodemon) |
| `npm run dev:all` | API + worker en desarrollo |
| `npm start` | API compilada (`dist/src/server.js`) |
| `npm run start:agenda-worker` | Worker compilado (`dist/src/agenda-worker.js`) |
| `npm run start:all` | API + worker compilados |

En producción no usar `start:all` en una única instancia: desplegar el worker dedicado como una única instancia y las réplicas de API solo con `npm start`.

## Variables de entorno relevantes

| Variable | Descripción | Default |
|---|---|---|
| `MONGODB_URI` | URI de MongoDB usada por Mongoose, Agenda 6 y el worker | `mongodb://localhost/recetar` |
| `AGENDA_TIMEZONE` | Zona horaria por defecto de los jobs | `America/Argentina/Buenos_Aires` |
| `AGENDA_LOGIN_MAX_ATTEMPTS` | Intentos fallidos de login permitidos por IP+identificador | `5` |
| `AGENDA_LOGIN_WINDOW_MS` | Ventana del rate limit de login en ms | `900000` (15 min) |
| `AGENDA_COOKIE_SECURE` | Fuerza `Secure=true/false` en la cookie; si se omite queda `true` en `NODE_ENV=production` | vacío |
| `JWT_SECRET` | Secreto HS256 de la sesión y de la API | requerido |
| `TOKEN_LIFETIME` | Horas de validez del JWT/cookie | `1` |
| `TRUST_PROXY` | Configuración de proxy para `req.ip`/host | vacío |

## Colecciones Mongo

- `agendaJobConfigs`: fuente de verdad editable de configuración. Campos: `name`, `enabled`, `cron`, `timezone`, `timeoutMs`, `concurrency`, `updatedBy`, `createdAt`, `updatedAt`. Índice único por `name`. El seed es idempotente (`$setOnInsert`) y nunca pisa cambios hechos por la UI/API.
- `agendaJobs`: jobs de Agenda 6 (recurrentes `type: single` y ejecuciones manuales/históricas `type: normal`).
- `agenda_logs`: logging persistente de eventos de Agenda (`logging: true`), visible desde Agendash.
- `auditEvents`: auditoría de mutaciones de administración (`recordAudit`): actor, IP, acción, job, resultado, motivo y datos sanitizados.

## Catálogo base y cómo agregar un job

Catálogo de metadata en `src/agenda/job-catalog.ts`:

| Job | Cron por defecto | Descripción |
|---|---|---|
| `sync-praxys-identifiers` | `*/15 * * * *` | Sincroniza identificadores de recetas pendientes con Praxys |
| `vencimiento-recetas` | `0 3 * * *` | Actualiza recetas pendientes y marca recetas vencidas |
| `actualizar-estados-dispensa` | `0 */2 * * *` | Reconcilia recetas con dispensa parcial completa |

Para agregar un job:

1. Agregar su entrada en `JOB_CATALOG` (`job-catalog.ts`) con defaults, descripción y `action`.
2. Implementar el runner/handler en `src/agenda/jobs/` y registrarlo en `DEFAULT_JOB_RUNNERS` de `src/agenda/agenda-worker.service.ts`.
3. Reiniciar el worker: el seed crea la configuración faltante y sincroniza el recurrente en `agendaJobs`.
4. No hace falta migrar datos manualmente; los cambios de configuración existentes se conservan.

## Operación

- **Editar configuración** (`PUT /agenda/api/config/:name` o desde la UI): valida cron/timezone/timeout/concurrencia; si es inválida responde 422 y conserva lo anterior. Si `enabled=true`, sincroniza la recurrencia por `name`; si `enabled=false`, cancela el recurrente y conserva las ejecuciones manuales/históricas. Los cambios persisten tras reiniciar el worker.
- **Ejecutar ahora** (`POST /agenda/api/jobs/run-now`): crea un job manual `type: normal` con `data.manual=true`; la recurrencia conserva su próxima fecha. Lo ejecuta el worker.
- **Reencolar / retry / pausar / reanudar / eliminar**: endpoints usados por Agendash (`/agenda/api/jobs/*`) con autorización por acción y auditoría; `owner` solo puede eliminar además de leer.
- La API también sincroniza la programación cuando se actualiza una configuración; el worker sincroniza todo el catálogo al arrancar y elimina recurrentes duplicados por `name`.

## Producción y rollback

- Desplegar **una única instancia** de worker (`npm run start:agenda-worker`) y N réplicas de API (`npm start`). Solo el worker procesa jobs; las réplicas de API no llaman `agenda.start()`.
- El puerto 3001/Agendash 1 fue retirado: no exponer procesos separados de UI. El acceso es `/agenda` en el mismo origen de la API, detrás de HTTPS/reverse proxy para que la cookie viaje `Secure`.
- Verificar salud del worker (última ejecución/errores) y que `MONGODB_URI` apunte a MongoDB >= 4.
- Rollback: detener el worker nuevo y volver a desplegar la versión anterior del repo; no hace falta borrar `agendaJobConfigs`, `agendaJobs`, `agenda_logs` ni `auditEvents` (conservan historial y configuración). Si se vuelve a la versión vieja, recordar que el scheduler/Agenda UI viejo debe ser el único ejecutor para evitar doble ejecución.

## Verificación local

```bash
npm run lint
npm run build
npm test
```

`npm test` usa `NODE_OPTIONS=--experimental-vm-modules` porque los tests integran Agenda/Agendash 8 (paquetes ESM-only) mediante `import()` dinámico desde Jest.
