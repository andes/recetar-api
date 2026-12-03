# Spec Delta

## Purpose

Define el comportamiento de recetar-api como emisor del canal operacional: logs, trazas y métricas por OTLP hacia el stack de observabilidad, con bootstrap temprano, wide events, sampling y cierre ordenado.

## ADDED Requirements

### Requirement: Bootstrap temprano de OpenTelemetry

El SDK de OpenTelemetry SHALL inicializarse antes de cargar Express y Pino, mediante un import de telemetría como primer import del entrypoint.

#### Scenario: Orden de carga

- **WHEN** se inicia el proceso de recetar-api
- **THEN** el SDK OTel arranca antes de que se importen Express y Pino

### Requirement: Identidad del servicio por entorno

La identidad OTLP SHALL resolverse desde el entorno (`SERVICE_NAME`, `DEPLOYMENT_ENVIRONMENT`, `INSTANCE_ID`, `APP_VERSION`) y no desde valores hardcodeados.

#### Scenario: SERVICE_NAME ausente

- **WHEN** se inicia sin `SERVICE_NAME`
- **THEN** se emite un aviso y el recurso queda como `unknown`

#### Scenario: Identidad completa

- **WHEN** se inicia con `SERVICE_NAME`, `DEPLOYMENT_ENVIRONMENT` e `INSTANCE_ID`
- **THEN** las trazas y logs llevan esos valores como `service.name`, `deployment.environment` y `service.instance.id`

### Requirement: Wide event como access log canónico

Cada request HTTP SHALL producir un wide event con `action`, `request_id`, `method`, `path`, `status_code`, `duration_ms` y `outcome`, usando `httpMiddleware` y `wideEventMiddleware`.

#### Scenario: Request exitoso

- **WHEN** se atiende un request con `X-Request-Id`
- **THEN** se respeta ese id y se devuelve en `X-Request-Id`

#### Scenario: Request sin id

- **WHEN** se atiende un request sin `X-Request-Id`
- **THEN** se genera un `request_id` nuevo y se devuelve en `X-Request-Id`

### Requirement: Sampling de wide events

Los wide events SHALL emitirse siempre para errores (>= 400) y requests lentos, y muestrearse con ratio para el resto.

#### Scenario: Error siempre emitido

- **WHEN** un request responde con 5xx
- **THEN** el wide event se emite independientemente del ratio de sample

#### Scenario: Éxito muestreado

- **WHEN** un request responde 2xx y no supera el umbral de lentitud
- **THEN** el wide event se emite según `LOG_SAMPLE_RATE`

### Requirement: Correlación de trazas en logs

Cada log operacional SHALL incluir `trace_id` y `span_id` cuando hay un span activo.

#### Scenario: Log dentro de un span

- **WHEN** se emite un log dentro de un request instrumentado
- **THEN** el log incluye `trace_id` y `span_id` del span activo

### Requirement: Cierre ordenado con flush de telemetría

Al recibir `SIGTERM` o `SIGINT`, recetar-api SHALL cerrar el servidor HTTP y ejecutar `shutdownOtel()` antes de salir, sin colgarse.

#### Scenario: Señal de terminación

- **WHEN** el proceso recibe `SIGTERM`
- **THEN** se cierra el servidor y se hace flush de OTel dentro de un timeout acotado

### Requirement: Sin PII/PHI en el canal operacional

El canal operacional SHALL NOT emitir DNI, tokens ni datos clínicos en logs ni wide events; los headers sensibles se redactan.

#### Scenario: Redacción de headers

- **WHEN** se emite un log de un request con `Authorization`
- **THEN** el valor del header aparece redactado

### Requirement: Sin doble ingesta

recetar-api SHALL exportar logs operacionales solo por OTLP y no habilitar scrape de stdout (`obs.enabled`) para esos logs.

#### Scenario: Único path a Loki

- **WHEN** recetar-api está instrumentado con OTLP
- **THEN** no se habilita `obs.enabled` para la ingesta de sus logs
