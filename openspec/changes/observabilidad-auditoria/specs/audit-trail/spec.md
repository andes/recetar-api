# Spec Delta

## Purpose

Define el comportamiento de recetar-api como emisor y lector del canal de auditoría de dominio: eventos de negocio (quién hizo qué sobre qué, con diff antes/después) persistidos en Mongo vía `@andes/log/audit`, separados del canal operacional.

## ADDED Requirements

### Requirement: Logger de auditoría con conexión de la app

recetar-api SHALL inicializar el logger de auditoría con la conexión de Mongo de la app mediante `createAuditLogger({ connection })`.

#### Scenario: Inicialización

- **WHEN** la app conecta a Mongo
- **THEN** se crea el logger de auditoría sobre esa conexión, sin conexiones globales

### Requirement: Registro de eventos de auditoría de dominio

Las mutaciones de dominio (ciclo de vida de recetas, gestión de usuarios) SHALL registrar un evento de auditoría con `operacion`, sujeto (`paciente` o `key`) y payload con diff `anterior`/`valor`.

#### Scenario: Mutación de receta

- **WHEN** se anula o dispensa una receta
- **THEN** se registra un evento con la operación, el sujeto de la receta y el estado anterior/nuevo

#### Scenario: Mutación de usuario

- **WHEN** se crea o modifica un usuario
- **THEN** se registra un evento con la operación y el actor

### Requirement: Actor y contexto en el evento

El evento de auditoría SHALL incluir el actor (`usuario`, `organizacion`) y, cuando estén disponibles, `requestId` y `traceId`.

#### Scenario: Evento dentro de un request

- **WHEN** se registra una mutación dentro de un request autenticado
- **THEN** el evento incluye `usuario`, `organizacion` y `requestId`

### Requirement: Separación del canal operacional

La auditoría de dominio SHALL persistir en Mongo y NUNCA exportarse por OTLP.

#### Scenario: Auditoría no genera telemetría

- **WHEN** se registra un evento de auditoría
- **THEN** el evento se persiste en Mongo y no emite logs ni trazas OTLP

### Requirement: Lectura de auditoría

recetar-api SHALL poder consultar los eventos de auditoría por `key` o por `paciente` mediante `query()` de `@andes/log/audit`.

#### Scenario: Consulta por sujeto

- **WHEN** se consulta por un sujeto (key o paciente)
- **THEN** se devuelven los eventos de ese sujeto ordenados por fecha descendente
