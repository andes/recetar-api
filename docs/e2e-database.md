# Base de datos E2E (`recetar_e2e`)

Guía para levantar la API contra una base exclusiva de pruebas sin una segunda API
ni una segunda app Angular.

## 1. Crear el usuario de MongoDB

Conectarse como administrador al `authSource` actual (en este entorno, `recetar`):

```js
use recetar

db.createUser({
    user: 'recetarE2e',
    pwd: '<password-fuerte>',
    roles: [
        { role: 'readWrite', db: 'recetar_e2e' }
    ]
})
```

Verificar que solo tenga permisos sobre `recetar_e2e`:

```js
db.getUser('recetarE2e')
```

- `readWrite`: operaciones normales de la API y borrado de colecciones.
- `reset:e2e` no dropea la base: borra las colecciones una por una, así que
  `readWrite` alcanza y no hace falta `dbAdmin`.
- El usuario **no** debe tener roles sobre `recetar`.

Si en lugar de crear `recetarE2e` reutilizás un usuario existente, por ejemplo
`recetarUser`, tenés que darle permisos sobre `recetar_e2e`:

```js
use recetar

db.grantRolesToUser('recetarUser', [
    { role: 'readWrite', db: 'recetar_e2e' }
])
```

Con `readWrite` alcanza: el reset borra colecciones, no la base completa.

## 2. Crear la base

No hace falta crearla a mano. `npm run seed:e2e` la crea al insertar roles y usuarios.

Si se quiere crear explícitamente:

```js
use recetar_e2e
db.createCollection('roles')
```

No copiar las colecciones de `recetar` (prescriptions, patients, etc.). La base E2E
arranca con roles y usuarios, y nada más.

## 3. Configurar la API

```bash
cd recetar-api
cp .env.e2e.example .env.e2e
```

Editar `.env.e2e`:

- `MONGODB_URI`: apuntar a `recetar_e2e`.
- `ANDES_ENDPOINT`, `ANDES_MPI_ENDPOINT`, `JWT_MPI_TOKEN`: usar los mismos valores
  de test que `.env`. Se usan para lecturas reales (SNOMED, organizaciones,
  coberturas e historial).
- `PRAXYS_ENDPOINT` y `PRAXYS_API_KEY`: dejar vacíos para no publicar recetas reales.
- Los usuarios del seed deben coincidir con `recetar-app/.env.e2e`.

`.env.e2e` no se commitea.

### Mock de ANDES en E2E

Con `E2E_MODE=1`, la API usa `MockAndesClient`:

- Pacientes: store en memoria; no se llama a MPI.
- Profesional: fixture en memoria; no se consulta ANDES.
- Farmacia: fixture en memoria; no se consulta ANDES.
- SNOMED, organizaciones, coberturas e historial: siguen siendo lecturas reales
  contra ANDES, pero no escriben nada.
- Recetas, certificados y prácticas: locales en `recetar_e2e`.

Con esto, la suite no escribe pacientes, profesionales ni farmacias en ANDES.
El profesional `99999999` y el paciente `99000001` ya no necesitan existir en
ANDES para correr E2E. El mock se reinicia al reiniciar `dev:e2e`.

## 4. Levantar la API manualmente

```bash
cd recetar-api
npm run dev:e2e
```

`dev:e2e`:

1. Carga `.env.e2e`.
2. Valida que la base termine en `_e2e`.
3. Borra las colecciones de la base.
4. Siembra roles y usuarios.
5. Arranca la API en el puerto `4000`.

Usa el puerto `4000`. Si la API principal está corriendo en ese puerto, detenerla
antes.

Verificar la base conectada:

```bash
curl http://localhost:4000/api/health
```

Debe devolver:

```json
{
  "status": "success",
  "data": {
    "status": "ok",
    "db": "recetar_e2e"
  }
}
```

## 5. Correr la suite

La API se levanta a mano con `dev:e2e`:

```bash
# Terminal 1
cd recetar-api
npm run dev:e2e
```

Después se corre Playwright:

```bash
# Terminal 2
cd recetar-app
npm run e2e
```

o, para debugging local:

```bash
cd recetar-app
npm run e2e:ui
```

Playwright no levanta la API: usa la que ya está en `4000` con `dev:e2e`.

Con `recetar-app/.env.e2e`:

```env
E2E_START_APP=1
```

- `E2E_START_APP=1`: Playwright levanta `ng serve` o reutiliza el que ya está en `4200`.

Si preferís levantar también la app a mano:

```env
E2E_START_APP=0
```

y corrés `npx ng serve` en otra terminal.

El preflight compara `E2E_EXPECTED_DB` con el `db` de `/api/health` y aborta si no
coinciden.

## 6. Limpieza

- `dev:e2e` resetea y siembra la base **al arrancar**.
- `e2e/global-teardown.ts` ejecuta `reset:e2e` **al terminar** `npm run e2e` o al
  cerrar `e2e:ui`.

No hay `globalSetup`: el reset inicial lo hace `dev:e2e`.

`reset:e2e`:

1. Valida que la base termine en `_e2e`.
2. Borra las colecciones de la base.
3. Vuelve a sembrar roles y usuarios.

Si el proceso de Playwright se mata de forma abrupta, el teardown puede no correr.
La próxima vez que levantes `dev:e2e`, el reset de arranque limpia la base.

En `e2e:ui`, el teardown corre al cerrar la UI, no en cada rerun. Si corrés tests
varias veces sin cerrar la UI, los datos se acumulan hasta el cierre o hasta el
próximo `dev:e2e`.

Los comandos manuales siguen disponibles para debugging:

```bash
cd recetar-api
npm run seed:e2e
npm run reset:e2e
```

## 7. Seguridad

- `E2E_MODE=1` hace que la API no arranque si la base no termina en `_e2e`.
- `E2E_MODE=1` no está permitido con `NODE_ENV=production`.
- El usuario de Mongo solo puede tocar `recetar_e2e`.
- `reset:e2e` valida el nombre antes de borrar colecciones.
- El preflight aborta si la API no informa `recetar_e2e`.

## 8. CI

El job levanta la API a mano. Hay que hacer checkout de ambos repos y ejecutar
`npm ci` en cada uno:

```bash
# recetar-api
npm ci
npm run dev:e2e &

# esperar http://localhost:4000/api/health

# recetar-app
npm ci
npm run e2e
```

Definir `E2E_API_DIR` si `recetar-api` no está como repo hermano:

```env
E2E_API_DIR=/ruta/al/recetar-api
```

`globalTeardown` ejecuta `reset:e2e` al terminar Playwright, aunque los tests fallen.
Como respaldo, si el job se cancela de forma abrupta, agregar con `if: always()`:

```yaml
- name: Reset E2E DB
  if: always()
  working-directory: recetar-api
  run: npm run reset:e2e
```

El runner necesita acceso de red al Mongo de test. Si Mongo está en una IP privada,
usar un runner self-hosted o VPN/túnel.

## 9. Variables del seed

| Variable | Default | Uso |
|---|---|---|
| `E2E_USER_PROFESSIONAL` | `99999999` | Profesional ficticio |
| `E2E_PASS_PROFESSIONAL` | `12345678` | Password |
| `E2E_PROFESSIONAL_BUSINESS_NAME` | `PROFESIONAL E2E` | Nombre visible |
| `E2E_PROFESSIONAL_CUIL` | `20999999999` | CUIL |
| `E2E_PROFESSIONAL_PIN` | `0422` | PIN activo del profesional |
| `E2E_USER_PHARMACIST` | `farmacia.e2e` | Farmacéutico ficticio |
| `E2E_PASS_PHARMACIST` | `11111111` | Password |
| `E2E_PHARMACIST_BUSINESS_NAME` | `FARMACIA FICTICIA E2E` | Farmacia |
| `E2E_PHARMACY_CUIL` | `27999999994` | CUIL de la farmacia |
| `E2E_USER_AUDITOR` | `auditor.e2e` | Auditor con rol `auditor` únicamente |
| `E2E_PASS_AUDITOR` | `12345678` | Password |
| `E2E_AUDITOR_BUSINESS_NAME` | `AUDITOR FICTICIO E2E` | Nombre visible |
| `E2E_USER_ADMIN` | `admin.e2e` | Admin con rol `admin` únicamente |
| `E2E_PASS_ADMIN` | `12345678` | Password |
| `E2E_ADMIN_BUSINESS_NAME` | `ADMIN FICTICIO E2E` | Nombre visible |
| `E2E_USER_PIN` | vacío | Usuario extra con PIN (opcional) |
| `E2E_PASS_PIN` | vacío | Password del usuario PIN |
| `E2E_PIN_VALUE` | `0422` | PIN del usuario extra |

El seed es idempotente: busca por `username` y actualiza. No siembra el perfil
profesional: con `E2E_MODE=1` el mock devuelve el profesional y el login crea el
perfil local (`syncUserFromAndes`). Tampoco crea pacientes: el paciente base se
siembra en el mock.

El paciente base del mock se define en `recetar-api/.env.e2e`:

```env
E2E_PATIENT_DNI=99000001
E2E_PATIENT_SEX=Masculino
E2E_PATIENT_CUIL=20990000019
```

Y `recetar-app/.env.e2e` tiene que usar el mismo DNI y sexo:

```env
E2E_PATIENT_DNI=99000001
E2E_PATIENT_SEX=Masculino
```
