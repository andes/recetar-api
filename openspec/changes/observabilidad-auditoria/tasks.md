# Tasks

## 1. Port operacional desde `CORE-129`

- [x] 1.1 Agregar `@andes/log@^4.0.0` a `package.json` (reemplaza `file:../log`). Verificar: `npm install` resuelve la versión publicada.
- [x] 1.2 Crear `src/telemetry.ts` y `src/telemetry.config.ts` (bootstrap OTel por primer import, resolución de `SERVICE_NAME`/`OTEL_EXPORTER_OTLP_ENDPOINT`/`DEPLOYMENT_ENVIRONMENT`/`INSTANCE_ID`/`APP_VERSION`). Verificar: `npm run build`.
- [x] 1.3 Crear `src/shared/shutdown.ts` (`gracefulShutdown` con `server.close()` + `shutdownOtel()` y timeout acotado). Verificar: test de shutdown.
- [x] 1.4 Ajustar `src/server.ts`: `import './telemetry'` como primer import, `httpMiddleware()` + `wideEventMiddleware(createLogger('wide-event'))`, y `gracefulShutdown()` en `SIGTERM`/`SIGINT`. Verificar: test que fija el orden de carga y el cierre.
- [x] 1.5 Re-exportar `Logger` desde `src/shared/logger/logger.interface.ts` y reemplazar `devLogger` por `createLogger('<módulo>')` en los índices de módulo. Verificar: `grep -rn "devLogger" src/` no devuelve usos salvo `isDev`.

## 2. Auditoría de dominio

- [x] 2.1 Crear `src/shared/audit/` con `createAuditLogger({ connection })` y una instancia `auditLogger` sobre la conexión de Mongo de la app. Verificar: test que inicializa sobre la conexión sin efectos secundarios al importar.
- [x] 2.2 Instrumentar el ciclo de vida de recetas (`prescriptions` y `praxys-events`) con eventos de auditoría (operación, sujeto receta/paciente, `anterior`/`valor`). Verificar: test de una mutación de receta.
- [x] 2.3 Instrumentar `users` con eventos de auditoría (crear/actualizar/eliminar). Verificar: test de una mutación de usuario.
- [x] 2.4 Correlacionar `requestId`/`traceId` en los eventos de auditoría. Verificar: test que persiste `requestId` desde `req.request_id`.

## 3. Configuración y documentación

- [x] 3.1 Actualizar `.env.example` con `SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `DEPLOYMENT_ENVIRONMENT`, `INSTANCE_ID`, `APP_VERSION` y las variables de auditoría. Verificar: revisión de `.env.example`.
- [x] 3.2 Actualizar `README.md` con bootstrap operacional, uso de `@andes/log/audit` y pasos de verificación. Verificar: un lector completa la integración sin abrir otros repos.

## 4. Verificación integral

- [x] 4.1 Ejecutar `npm run lint && npm run build && npm test` y dejar la suite en verde. Verificar: exit 0 sin warnings.
- [x] 4.2 Verificación end-to-end contra el stack local: un request produce traza en Tempo y wide event en Loki (mismo `trace_id`) y una mutación persiste su evento de auditoría en Mongo. Verificar: queries documentadas.

## Workflow follow-up

- Publicar `@andes/log@4.0.1` (fix de la augmentation de `Request.user`): hecho; el cast temporal en `auth.middleware.ts` ya se quitó y se re-instaló `@andes/log@^4.0.1`.
- Desplegar en `recetartest` con las variables de la sección 3 y confirmar la ingesta.
- Archivar el change cuando 1–4 estén completos.
