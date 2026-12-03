# RecetAR API

NodeJS + MongoDB API for Prescriptions Management

## Observabilidad (canal operacional)

La API emite logs, trazas y métricas por OTLP hacia el stack `observabilidad`
(Alloy → Loki / Tempo / Prometheus) usando `@andes/log` v4. El bootstrap de
OpenTelemetry se hace por primer import en `src/server.ts` (`import './telemetry'`),
antes de cargar Express y Pino.

Variables de entorno (ver `.env.example`):

| Variable | Default | Descripción |
|---|---|---|
| `SERVICE_NAME` | `unknown` | `service.name` (obligatorio) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4318` | Base OTLP del Alloy |
| `DEPLOYMENT_ENVIRONMENT` | `local` | `deployment.environment` |
| `INSTANCE_ID` | `1` | `service.instance.id` |
| `APP_VERSION` | — | `version` del wide event |
| `OTEL_TRACES_SAMPLER_RATIO` | `1` | Ratio de trazas raíz (0-1) |

El cierre ordenado (`SIGTERM`/`SIGINT`) cierra el servidor y hace flush de la
telemetría (`shutdownOtel`) vía `src/shared/shutdown.ts`.

## Auditoría de dominio

Las mutaciones de negocio (ciclo de vida de recetas, gestión de usuarios) se
registran como eventos de auditoría en Mongo usando `@andes/log/audit`
(`src/shared/audit/`), separados del canal operacional.

```typescript
import { recordAudit } from '../shared/audit';

await recordAudit({
    operacion: 'receta.dispensar',
    sujeto: { tipo: 'receta', id: recetaId },
    usuario: { id: userId },
    payload: { valor: { status: 'Dispensada' } },
});
```

`recordAudit` correlaciona automáticamente `requestId` (desde el request actual)
y `traceId` (desde el span OTel activo). La lectura se hace con
`getAuditLogger().query({ key | paciente, desde, hasta, skip, limit })`.

## Verificación

1. Configurar `OTEL_EXPORTER_OTLP_ENDPOINT` y `SERVICE_NAME`.
2. Levantar la API y emitir un request.
3. Comprobar la traza en Tempo y el wide event en Loki con el mismo `trace_id`.
4. Comprobar que una mutación persiste su evento de auditoría en la colección `logs`.
