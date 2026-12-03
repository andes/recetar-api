# Design

## Context

recetar-api (rama `refactor-mati`, Node 24, mongoose 5.13) no tiene integración de observabilidad. La integración operacional de `@andes/log` v4 ya está diseñada y verificada en la rama `CORE-129` (`src/telemetry.ts`, `src/telemetry.config.ts`, `src/shared/shutdown.ts`, `server.ts` con `httpMiddleware`/`wideEventMiddleware`); solo hay que portarla a `refactor-mati`. La auditoría de dominio no existe: los módulos inyectan `devLogger` (console). El contrato de auditoría vive en `@andes/log/audit` (change `auditoria-dominio-log-v4`). Ver `proposal.md` para la motivación.

## Goals / Non-Goals

**Goals:**

- Portar la integración operacional de `@andes/log` v4 a `refactor-mati` sin reintroducir cambios del refactor previo.
- Consumir `@andes/log/audit` para registrar auditoría de dominio, reutilizando el contrato ya definido.
- Dejar el canal operacional y el de auditoría separados (OTLP vs Mongo).

**Non-Goals:**

- Instrumentar el frontend (`recetar-app`) o `agenda-ui`.
- Extraer la auditoría de Mongo a otro destino.
- Exponer un endpoint HTTP de consulta de auditoría en este cambio (la UI de "audit" de recetar-app es gestión de usuarios, no un visor de logs).

## Decisions

### D1. Portar el bootstrap operacional desde `CORE-129`

Se copian `src/telemetry.ts`, `src/telemetry.config.ts` y `src/shared/shutdown.ts` de `CORE-129`, y se ajusta `src/server.ts` para: importar `./telemetry` como primer import, usar `httpMiddleware()` y `wideEventMiddleware(createLogger('wide-event'))`, y `gracefulShutdown()` con `server.close()` + `shutdownOtel()`.

- Alternativa descartada: reimplementar el bootstrap desde cero (ya está probado en `CORE-129` con 694 tests).

### D2. Re-exportar `Logger` y reemplazar `devLogger`

`src/shared/logger/logger.interface.ts` re-exporta el tipo `Logger` de `@andes/log`; los índices de módulo que hoy usan `devLogger` pasan a `createLogger('<módulo>')`. Se elimina el `devLogger` solo de los puntos de composición (se conserva `isDev()` si aún se usa para logs de arranque).

- Alternativa descartada: mantener `devLogger` y agregar Pino por separado (duplica el canal y pierde la correlación de trazas).

### D3. Auditoría como infraestructura compartida

Se crea `src/shared/audit/` con un `createAuditLogger({ connection })` que inicializa el logger de `@andes/log/audit` sobre la conexión de Mongo de la app y expone una instancia `auditLogger`. Los servicios que auditan lo reciben por inyección (mismo patrón que el `Logger` operacional).

- Alternativa descartada: crear un módulo de dominio `audit` con rutas en este cambio (no hay consumidor de lectura todavía).

### D4. Misma conexión de Mongo (sin conexión separada)

A diferencia de ANDES (`Connections.logs`), recetar-api usa su única conexión (`initializeMongo` / `MONGODB_URI`). La auditoría escribe en la colección `logs` de esa misma base.

- Alternativa descartada: conexión dedicada (más configuración de ops sin beneficio para el caso actual).

### D5. Eventos de auditoría a instrumentar primero

Se instrumentan las mutaciones de mayor valor: ciclo de vida de recetas (`prescriptions` y `praxys-events`) y gestión de usuarios (`users`). El sujeto usa `{ tipo: 'paciente' | 'receta' | 'usuario', id }` y el payload lleva `anterior`/`valor`.

- Alternativa descartada: auditar todos los módulos de una vez (alcance mayor, sin prioridad clara).

### D6. Lectura vía `query()`, sin endpoint HTTP

La lectura queda disponible a través de `auditLogger.query()` de la librería. Un endpoint HTTP de consulta queda como follow-up si aparece una UI que lo requiera.

## Risks / Trade-offs

- [Port desde `CORE-129` puede traer cambios del refactor previo] → se copia solo `telemetry*` y `shutdown`, y se verifica `npm run build` + `npm test`.
- [Mongoose 5 + `@andes/log/audit`] → el subpath usa tipado estructural y peer `>=5`; la conexión de recetar-api (mongoose 5.13) es compatible sin cast.
- [Auditar en el mismo `logs` de la app] → colección nueva (`logs`) en la base existente; no afecta los datos de negocio.
- [Alcance de eventos a auditar] → se limita a recetas y usuarios en este cambio; el resto es incremental.

## Migration Plan

1. Publicar `@andes/log@4.0.0` (prerequisito: change `auditoria-dominio-log-v4`).
2. En `recetar-api` (rama `REC-316`): portar el bootstrap operacional y agregar el módulo de auditoría.
3. Verificar `npm run lint`, `npm run build` y `npm test`.
4. Desplegar en `recetartest` con `SERVICE_NAME=recetar-api`, `OTEL_EXPORTER_OTLP_ENDPOINT=http://<alloy>:4318`, `DEPLOYMENT_ENVIRONMENT=test`, `INSTANCE_ID`, `APP_VERSION`.
5. Rollback: revertir el import de telemetría deja el comportamiento previo sin afectar la API ni los datos.

## Open Questions

- Si la UI de auditoría de recetar-app llegara a necesitar un visor, se agregaría un endpoint de lectura (follow-up).
- Retención/TTL de la colección `logs` de auditoría: decisión de ops al desplegar.
