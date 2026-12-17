# RecetAR API

API de prescripciones médicas electrónicas de RecetAR (NodeJS 24 + MongoDB + Express + Mongoose).

## Requisitos

- **Node.js 24.x** (ver `.nvmrc`)
- **MongoDB** 4.x+

## Instalación

```bash
git clone <repo-url>
cd recetar-api
npm install
```

## Ejecución

```bash
# Desarrollo con recarga automática (solo API, sin ejecutar jobs)
npm run dev

# Worker dedicado de jobs en desarrollo
npm run dev:agenda-worker

# API + worker en desarrollo
npm run dev:all

# Producción
npm run build
npm start
npm run start:agenda-worker   # instancia dedicada de ejecución de jobs
```

API en `http://localhost:4000/api`, documentación interactiva en `http://localhost:4000/api-docs` y administración de jobs en `http://localhost:4000/agenda` (requiere login y permisos del recurso `job`).

En producción las ejecuciones de Agenda corren en **una única instancia dedicada de worker** (`npm run start:agenda-worker`); las réplicas de la API solo administran/consultan y no llaman `agenda.start()`. Ver [`src/agenda/AGENDA_README.md`](./src/agenda/AGENDA_README.md) para operación, catálogo de jobs, configuración persistente (`agendaJobConfigs`), variables de entorno y rollback.

## Tests

```bash
npm test                # todos
npm run test:watch      # modo watch
npm run test:coverage   # con cobertura
```

`npm test` configura `NODE_OPTIONS=--experimental-vm-modules` para permitir el `import()` dinámico de Agenda/Agendash 8 (ESM-only) dentro de Jest.

## Linter

```bash
npm run lint
npm run lint:fix
```

## Variables de entorno

Ver `.env.example` para el listado completo. Variables principales:

| Variable | Descripción | Valor por defecto |
|----------|-------------|-------------------|
| `PORT` | Puerto del servidor API | `4000` |
| `API_URI_PREFIX` | Prefijo de rutas API | `/api` |
| `MONGODB_URI` | URI de MongoDB (API, Agenda y worker) | `mongodb://localhost/recetar` |
| `JWT_SECRET` | Secreto para JWT | *(requerido)* |
| `TOKEN_LIFETIME` | Horas de validez del token/cookie | `1` |
| `AGENDA_TIMEZONE` | Zona horaria por defecto de los jobs | `America/Argentina/Buenos_Aires` |
| `AGENDA_LOGIN_MAX_ATTEMPTS` | Máximo de intentos fallidos de login por IP+usuario | `5` |
| `AGENDA_LOGIN_WINDOW_MS` | Ventana del rate limit de login (ms) | `900000` |
| `AGENDA_COOKIE_SECURE` | Override opcional de cookie `Secure` | `true` en producción |
| `ANDES_ENDPOINT` | Endpoint de ANDES | *(requerido)* |
| `JWT_MPI_TOKEN` | Token para ANDES | *(requerido)* |

## Autenticación

La API usa JWT HS256 enviado mediante `Authorization: Bearer <token>`. La administración de jobs en `/agenda` usa login de navegador con cookie de sesión `agenda_session` (`httpOnly`, `SameSite=Strict`, `Path=/agenda`, `Secure` en producción), reutilizando las credenciales existentes de RecetAR y autorizando con RBAC el recurso `job` (`admin` CRUD completo; `owner` lectura y eliminación).

## Formato de respuesta

Todas las respuestas siguen el formato:

```json
{
  "status": "success" | "error",
  "data": { ... },
  "error": {
    "code": "ERROR_CODE",
    "message": "Descripción del error"
  }
}
```

## Integración Praxys (eventos RPE)

La recepción de eventos de ciclo de vida enviados por Praxys está documentada en
[praxys-inbound-integracion.md](./docs/praxys-inbound-integracion.md). El contrato técnico detallado
está en [praxys-events.md](./docs/praxys-events.md).
