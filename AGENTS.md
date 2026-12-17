# AGENTS

## Contexto de refactorización
- El proyecto está en proceso de refactorización hacia una arquitectura modular por dominio.
- `src/` contendrá el código nuevo siguiendo la nueva arquitectura.
- `src-legacy/` es referencia documental del código anterior; **no se modifica**.
- El objetivo es separar responsabilidades en módulos (features), integraciones y capas compartidas.

## Runtime y entrypoints
- Hay dos procesos separados: API en `src/server.ts` (expone también la administración de jobs en `/agenda`, sin ejecutar workers) y worker dedicado de Agenda en `src/agenda-worker.ts` (único que llama `agenda.start()`).
- `npm run dev` levanta solo la API; `npm run dev:agenda-worker` levanta solo el worker; `npm run dev:all` corre ambos.
- `npm start` ejecuta `dist/src/server.js`; `npm run start:agenda-worker` ejecuta `dist/src/agenda-worker.js`; `npm run start:all` corre ambos (en producción el worker va en su propia instancia dedicada).
- TypeScript compila a `dist/src`, no a `dist` plano.
- `npm test` usa `NODE_OPTIONS=--experimental-vm-modules` por el `import()` dinámico de Agenda/Agendash 8 (ESM-only) en Jest.

## Verificacion
- Los tests se definen por módulo en `tests/modules/` y se ejecutan con `npm test`. Ver `.opencode/skills/recetar-api-tests/SKILL.md`.
- La verificacion normal es `npm run lint` y, si el cambio toca compilacion o imports, `npm run build`.
- Si el cambio agrega o modifica funcionalidad, verificar que `npm test` pase.

## Entorno y prerequisitos
- El repo fija Node `24.x` en `package.json`; `.nvmrc` usa `24.15.0` y `.envrc` hace `nvm use`.
- `src/config/config.ts` carga `.env` con `dotenv.config()`; defaults importantes: `API_URI_PREFIX=/api` y Mongo local `mongodb://localhost/recetar`.
- La conexion usa `MONGODB_URI`; `MONGO_URI` aparece en docs de Agenda pero no es la variable que consume `src/database/dbconfig.ts`.
- La API usa `PORT`; el worker dedicado de Agenda comparte `MONGODB_URI`, `JWT_SECRET` y variables `AGENDA_*` (`AGENDA_TIMEZONE`, `AGENDA_LOGIN_MAX_ATTEMPTS`, `AGENDA_LOGIN_WINDOW_MS`, `AGENDA_COOKIE_SECURE`).
- Integraciones con ANDES dependen de variables como `ANDES_ENDPOINT`, `ANDES_MPI_ENDPOINT` y `JWT_MPI_TOKEN`; sin ellas fallan varios controladores y jobs.
- Integración email usa `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USERNAME`, `EMAIL_PASSWORD` y opcional `TEMPLATES_PATH`.

## Routing y auth
- El prefijo real de la API sale de `process.env.API_URI_PREFIX || process.env.API_URI_PRFIX || env.API_URI_PREFIX`; existe el typo heredado `API_URI_PRFIX`.
- Las rutas se definen dentro de cada módulo en `src/modules/*/` y se componen en `src/routes/routes.ts`.
- Para rutas privadas, reutilizar `checkAuth` y `hasPermissionIn(...)`; no mover chequeos de permisos adentro de controladores si ya existe middleware.

## Agenda
- Agenda 6 + `@agendajs/mongo-backend` + Agendash 8; el paquete abre su propia conexion a `MONGODB_URI` y usa las colecciones `agendaJobs`, `agenda_logs` y `agendaJobConfigs` (configuracion persistente editable, seed idempotente).
- `AgendaAdminService` (`src/agenda/agenda-admin.service.ts`) conecta Agenda para la API sin llamar `start()` ni definir handlers; `AgendaWorker` (`src/agenda/agenda-worker.service.ts`) registra handlers, sincroniza programaciones y ejecuta en `src/agenda-worker.ts`.
- Catalogos/defaults en `src/agenda/job-catalog.ts`; sincronizacion config → Agenda en `src/agenda/job-scheduler.ts`; handlers actuales en `src/agenda/jobs/`.
- La administracion se monta en `/agenda` (raiz de la app, fuera del prefijo `/api`) desde `src/modules/jobs-admin/`: login/sesion por cookie `agenda_session`, CSRF por `Origin`/`Referer`, rate limit, RBAC recurso `job`, sanitizacion y auditoria en `auditEvents` via `recordAudit` (`src/shared/audit`).
- El servidor no debe iniciar workers ni exponer el viejo Agendash 1/puerto 3001. Operacion y rollback: `src/agenda/AGENDA_README.md`.

## Convenciones de codigo
- ESLint impone 4 espacios, comillas simples y sin `console`, salvo donde ya esta deshabilitado inline.
- **En el nuevo `src/`** se sigue la arquitectura modular descrita en `.opencode/skills/recetar-api-refactor/SKILL.md`.
- Mantener cambios acotados: no hacer refactors amplios ni limpieza incidental fuera del requerimiento.

## Patrón de rutas (nuevo `src/`)
Cada módulo exporta un `Router` de Express como default en su `*.routes.ts`:

```typescript
// modules/auth/auth.routes.ts
const router = Router();
router.post('/login', ..., controller.login);
export default router;
```

Las rutas NO crean dependencias (logger, repository, service). El `index.ts` del módulo es el composition root que las crea y exporta el controller ya armado:

```typescript
// modules/auth/index.ts
const repository = new AuthRepository();
const service = new AuthService(repository, logger);
const controller = new AuthController(service);
export { controller as authController };
```

En `src/routes/routes.ts` solo se montan (sin repetir el prefix, que ya lo pone `server.ts`):
```typescript
import authRoutes from '../modules/auth/auth.routes';
router.use('/auth', authRoutes);
```

Cada módulo es autónomo sin mezclar responsabilidades.

## Estructura del proyecto (nuevo `src/`)
```
src/
├── modules/               # Un directorio por dominio de negocio
│   ├── auth/
│   ├── users/
│   ├── prescriptions/
│   ├── patients/
│   ├── professionals/
│   ├── pharmacists/
│   ├── certificates/
│   ├── practices/
│   ├── supplies/
│   ├── stock/
│   └── jobs-admin/        # /agenda: login/sesión, RBAC, sanitización y auditoría
├── integrations/          # Una carpeta por sistema externo
│   ├── andes/             # Fase 1 completada
│   ├── email/             # Fase 1 completada
│   └── ...
├── shared/                # Infraestructura común
│   ├── errors/
│   ├── logger/
│   ├── middlewares/
│   └── utils/
├── models/                # Schemas Mongoose (contenido no se modifica)
├── routes/
│   └── routes.ts
├── config/
│   └── config.ts
├── database/
│   └── dbconfig.ts
├── agenda/
│   ├── agenda.factory.ts
│   ├── agenda-admin.service.ts
│   ├── agenda-worker.service.ts
│   ├── job-catalog.ts
│   ├── job-config.repository.ts
│   ├── job-scheduler.ts
│   ├── AGENDA_README.md
│   └── jobs/
├── server.ts
└── agenda-worker.ts
```

## Plan de renovacion (API)
El refactoring se ejecuta en las siguientes etapas (sin tests, que son proyecto aparte):

| Etapa | Descripcion | Prioridad |
|---|---|---|
| 1 | Base técnica: eliminar secrets hardcodeados, corregir bugs críticos, limpiar controllers comentados | 🔴 Critica |
| 2 | Arquitectura: crear módulos con services/repositories, migrar lógica de negocio fuera de controllers | 🟡 Alta |
| 4 | DTOs y Mapper ANDES: `AndesToRecetarMapper` unificado en `integrations/andes/` | 🟡 Alta |
| 5 | Logger: interfaz en `shared/logger/`, implementación desacoplada | 🟢 Media |
| 7 | Seguridad: rate limiting, CORS explícito, sanitizar queries, TLS condicional | 🟡 Alta |

## Estado de refactorización
El progreso se lleva en el checklist del skill en `.opencode/skills/recetar-api-refactor/SKILL.md`. Cada módulo se completa en orden de fases antes de avanzar al siguiente.

### Progreso actual
- Fase 0 (shared/): Completada
- Fase 1 (integrations/andes/, integrations/email/): Completada
- Fase 2 (modules/auth/): Completada
- Fase 2 (modules/users/): Completada
- Fase 2 (modules/patients/, modules/professionals/, modules/pharmacists/): Completada
- Fase 2 (modules/supplies/, modules/practices/): Completada
- Fase 3 (modules/prescriptions/, modules/certificates/, modules/stock/): Completada

## Skills disponibles
- **recetar-api-refactor** (`.opencode/skills/recetar-api-refactor/SKILL.md`): reglas de implementación (controllers, services, repositories, mappers, errores, etc.) — se eliminará al terminar la refactorización.
- **recetar-api-docs** (`.opencode/skills/recetar-api-docs/SKILL.md`): guía de documentación OpenAPI con YAML + markdown.
- **recetar-api-tests** (`.opencode/skills/recetar-api-tests/SKILL.md`): guía para escribir tests con Jest + mongodb-memory-server.
- **recetar-api-maintenance** (`.opencode/skills/recetar-api-maintenance/SKILL.md`): reglas permanentes del proyecto — documentación sincronizada, convención REST, formato de respuestas, estructura de módulos, verificación pre-commit.

## Skills obligatorios

- **Antes de cualquier tarea**, leer los skills del proyecto en `.opencode/skills/`. Los skills definen reglas de arquitectura, convenciones y verificación que tienen precedencia.
- **Cómo leerlos:** cada skill vive en `.opencode/skills/{skill}/SKILL.md`. Leerlo con la herramienta `Read` (o `bash`) sobre el path literal. **No buscar skills con `glob` ni `grep`**: esas herramientas ignoran los directorios ocultos (`.opencode/`) y devuelven vacío, lo que lleva a concluir erróneamente que no existen.
- **Si una instrucción del usuario contradice un skill**, preguntar antes de escribir o modificar código. No asumir que la instrucción del usuario reemplaza automáticamente lo que dice el skill.
- **Después de leer un skill nuevo**, revisar el código existente en el área de trabajo para detectar violaciones que deban corregirse.

## Specs (OpenSpec)
- Los specs del circuito de recetas viven **en este repo**, en `openspec/` (changes en `openspec/changes/`, specs fuente de verdad en `openspec/specs/`, historico en `openspec/changes/archive/`).
- Contexto multi-repo: hay changes que tocan o dependen de `recetar-app` y de `api` (ANDES). `api` **no usa OpenSpec** (equipo mas grande), por lo que el trabajo a realizar alli queda documentado como dependencia/contrato dentro de los changes de este repo.
- Escribir los artefactos en espanol. Ver `openspec/config.yaml`.

### Descripcion de PR a partir de un change
Al cerrar un change, armar la descripcion del PR a partir de sus artefactos (seguir el template `.github/pull_request_template.md`):
- **Requerimiento**: el `Why` del `proposal.md` (+ link a la User Story de Jira).
- **Funcionalidad desarrollada**: resumen numerado por capability/area implementada (no por commit).
- **Requiere actualizaciones en la base de datos**: indicar indices nuevos, seeds y campos nuevos de schema. Incluir el comando Mongo cuando aplique (ej. `db.<col>.createIndex(...)`) y el comando de seed.
- **UserStories llegó a completarse**: marcar **No** si quedaron follow-ups (changes separados con tareas pendientes).
- Listar **variables de entorno nuevas** y **flags de activacion** (y el comportamiento por defecto/fallback).
- Aclarar **fuera de alcance / follow-ups** y el estado de los changes archivados.
- Si el cambio es multi-repo, separar la descripcion por repositorio (`recetar-api`, `api`, etc.).

## Referencias utiles
- Operacion de Agenda: `src/agenda/AGENDA_README.md`.
- Convenciones de PR: `.github/pull_request_template.md`.
- Plan de renovacion completo: `RECETAR Plan de renovación.md`.
- Autorizacion (RBAC): `docs/authorization.md`.
