# Contrato de errores de la API

Todas las respuestas de error usan el envelope de `ApiResponse.error`:

```json
{
  "status": "error",
  "error": {
    "code": "AUTH_PASSWORD_EXPIRED",
    "message": "Su contraseña ha vencido",
    "description": "Para continuar, generá una nueva contraseña.",
    "details": []
  }
}
```

| Campo | Obligatorio | Uso |
|---|---|---|
| `code` | Sí | Identificador estable en mayúsculas y snake_case. El cliente lo usa para decidir instrucciones o acciones. |
| `message` | Sí | Mensaje corto y legible de lo que pasó. |
| `description` | No | Instrucción o contexto adicional para el usuario. |
| `details` | No | Errores por campo (`field`, `message`). |

## Cómo se resuelve

1. Cada clase de error pasa un `messageKey` (i18n) y un código base.
2. `ApiError` resuelve el código específico con `ERROR_CODE_BY_MESSAGE_KEY` (`src/shared/errors/error-codes.ts`). Si la key no está mapeada, mantiene el código base de la clase.
3. `errorHandler` traduce el `messageKey` y busca una descripción opcional en `descriptions` (`src/shared/lang/es.ts`) usando la misma ruta:
   - `errors.auth.expiredPassword` → `descriptions.auth.expiredPassword`.
4. `ApiResponse.error` incluye `description` solo si existe.

## Agregar un error nuevo

1. Agregar el mensaje en `src/shared/lang/es.ts` (`errors.<dominio>.<motivo>`).
2. Agregar la descripción en `descriptions.<dominio>.<motivo>` si aporta una instrucción.
3. Agregar el mapa `errors.<dominio>.<motivo>` → `DOMINIO_MOTIVO` en `src/shared/errors/error-codes.ts`.
4. Usar una clase de error con ese `messageKey` (los códigos se resuelven solos).
5. Actualizar el OpenAPI del endpoint con el código nuevo.

## Catálogo

El catálogo completo vive en `src/shared/errors/error-codes.ts` y las descripciones en `src/shared/lang/es.ts`. Cubre auth, pacientes, profesionales, recetas, seguridad, aplicaciones, Praxys/Andes y errores internos.

Resumen de los códigos de auth:

| Código | HTTP | Mensaje | Descripción |
|---|---|---|---|
| `AUTH_INVALID_CREDENTIALS` | 401 | Credenciales inválidas | Verificá tu usuario y contraseña e intentá nuevamente. |
| `AUTH_PASSWORD_EXPIRED` | 401 | Su contraseña ha vencido | Para continuar, generá una nueva contraseña. |
| `AUTH_INVALID_TOKEN` | 401 | Token inválido | Volvé a iniciar sesión o solicitá un nuevo enlace. |
| `AUTH_TOKEN_EXPIRED` | 401 | Token expirado | Tu sesión venció. Volvé a iniciar sesión. |
| `AUTH_USER_INACTIVE` | 401/409 | El usuario está inactivo | Contactá al administrador para reactivar tu cuenta. |
| `AUTH_SAME_PASSWORD` | 422 | La nueva contraseña debe ser distinta a la anterior | Elegí una contraseña que no hayas usado antes. |
| `SECURITY_INVALID_PASSWORD` | 401 | Contraseña incorrecta | La contraseña actual es incorrecta. |
| `VALIDATION_ERROR` | 422 | Error de validación | Revisá los datos ingresados e intentá nuevamente. |
| `USER_ALREADY_EXISTS` | 409 | El usuario ya existe | Ya existe una cuenta con esos datos. Iniciá sesión o recuperá tu contraseña. |

El cliente de la app muestra `message` + `description` y usa `code` solo para acciones específicas (por ejemplo, `AUTH_PASSWORD_EXPIRED` → botón **Restablecer**). Si un código todavía no tiene descripción, la app usa un fallback por status HTTP.

