# Proposal

## Why

recetar-api (rama `refactor-mati`) no emite telemetría operacional ni registra auditoría de dominio. La integración operacional de `@andes/log` v4 existe solo en `CORE-129` (sin portar a `refactor-mati`) y no hay auditoría alguna: los módulos usan `devLogger` (console). Para que `recetartest` quede conectado al stack de observabilidad y auditado, hay que portar la integración operacional y consumir `@andes/log/audit`.

## What Changes

- Portar la integración operacional de `@andes/log` v4 a `refactor-mati`: bootstrap OTel por primer import (`src/telemetry.ts`), `httpMiddleware()`, `wideEventMiddleware(createLogger('wide-event'))` y `shutdownOtel()` en el cierre ordenado.
- Re-exportar `Logger` desde `@andes/log` y reemplazar `devLogger` por `createLogger('<módulo>')` en los módulos que hoy inyectan el logger de consola.
- Consumir `@andes/log/audit`: `createAuditLogger({ connection })` con la conexión de Mongo de la app y registrar eventos de auditoría de dominio (ciclo de vida de recetas, gestión de usuarios, entre otros).
- Agregar la dependencia `@andes/log@^4.0.0` (reemplaza el `file:../log` de desarrollo) y documentar las variables de entorno (`SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `DEPLOYMENT_ENVIRONMENT`, `INSTANCE_ID`, `APP_VERSION` y las del canal de auditoría).

## Capabilities

### New Capabilities

- `operational-observability`: recetar-api como emisor del canal operacional (logs, trazas y métricas por OTLP hacia Alloy), con bootstrap temprano, wide events, sampling y cierre ordenado.
- `audit-trail`: recetar-api como emisor y lector del canal de auditoría de dominio (eventos de negocio persistidos en Mongo vía `@andes/log/audit`).

### Modified Capabilities

Ninguna.

## Impact

- **recetar-api**: código (`src/telemetry.ts`, `src/server.ts`, `src/shared/shutdown.ts`, `src/shared/logger/`, índices de módulos y un módulo de auditoría), dependencia `@andes/log@^4.0.0`, configuración (`src/config/config.ts`, `.env.example`) y `README.md`. Rama `REC-316` (desde `refactor-mati`).
- **recetar-app**: sin cambios; el frontend queda fuera del canal operacional/auditoría (su tráfico ya se observa como wide events en recetar-api).
- **log** (`@andes/log` v4): dependencia publicada `^4.0.0`; el subpath `./audit` proviene del change `auditoria-dominio-log-v4`.
- **api (ANDES)**: dependencia externa documentada; el contrato de auditoría vive en `@andes/log/audit`. Sin cambios de código en este repo.
