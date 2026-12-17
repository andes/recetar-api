# Proposal

## Why

RecetAR usa Agenda 3.1 con Agendash 1.0 (paquete de 2019, sin mantenimiento y sin autenticación). La UI vieja expone jobs y permite borrarlos/reencolarlos sin login, corre en un proceso separado que además es hoy el único que arranca el scheduler, y no permite administrar de forma segura la configuración de los jobs.

## What Changes

- Actualizar el runtime de jobs a Agenda 6 con backend Mongo y reemplazar Agendash 1.0 por Agendash 8, servido por la API como assets locales (sin CDN).
- Separar explícitamente el worker de ejecución (instancia dedicada en producción) del proceso que expone la API y la UI de administración; la API no ejecuta jobs.
- Mantener los 3 jobs actuales (`sync-praxys-identifiers`, `vencimiento-recetas`, `actualizar-estados-dispensa`) con sus cadencias por defecto y agregar un catálogo de definiciones con configuración editable y persistente (habilitado, cron/zona, timeout y concurrencia cuando aplique), sembrada de forma idempotente sin pisar cambios de UI.
- Proteger la UI y sus operaciones con el login existente de RecetAR: sesión en cookie httpOnly, sin credenciales nuevas, y autorización por rol para un recurso `job`.
- Dar acceso de administración de jobs al rol `admin` (y lectura/eliminación a `owner` según la convención de grants existente); cualquier otro rol queda sin acceso.
- Agregar auditoría de acciones mutantes (ejecutar ahora, reencolar, pausar/reanudar, editar configuración, eliminar) y sanitizar datos de jobs mostrados en la UI.
- Retirar Agendash 1.0, el script/proceso `agenda-ui` sin auth y los endpoints legacy de jobs no usados.

## Capabilities

### New Capabilities

- `job-scheduling`: ejecución persistente de jobs, propiedad única del worker, catálogo de definiciones y configuración administrable que sobrevive reinicios.
- `job-admin-access`: UI de administración autenticada, login reutilizado, autorización por rol, auditoría y protección de datos de jobs.

### Modified Capabilities

Ninguna.

## Impact

- **recetar-api**: `package.json` (`agenda`, remover `agendash` 1.0, agregar backend/paquetes de Agenda 6 y Agendash 8), `src/agenda/`, `src/agenda-ui.ts`, nuevo worker y módulo admin/UI, `src/server.ts`, `src/routes/routes.ts`, `src/shared/security/access-control.ts`, `src/modules/auth` (reutilización de login/sesión), `AGENTS.md`, `README`/docs de operación y `.env.example`.
- **Operación**: en producción las ejecuciones corren en una instancia dedicada de worker; la API deja de arrancar el scheduler. Se requieren variables de entorno para Mongo/Agenda y configuración de la cookie de sesión; confirmar MongoDB >= 4 en el entorno antes de desplegar.
- **Rama y verificación de entorno**: rama `MISC-537` (base `refactor-mati`); Node `v24.15.0`; MongoDB local verificado `8.0.38` (requisito >= 4).
- **Workspace (`openspec/`)**: change paraguas `agenda-jobs-admin-multirepo` que referencia este change para la implementación posterior en `api` (ANDES).
- Fuera de alcance: UI propia distinta de Agendash 8, cambios en el frontend `recetar-app`, migración de los jobs de ANDES (se hace en el change paraguas).
