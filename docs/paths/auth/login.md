## POST /auth/login

Autentica al usuario con email o nombre de usuario y contraseña.

### Detalle

- La autenticación se realiza contra MongoDB local (no LDAP ni SSO).
- El campo `identifier` acepta tanto email como username.
- La contraseña debe tener al menos 8 caracteres.
- Si la contraseña venció (3 meses sin cambios), el endpoint responde 401 y envía un email de recuperación si el servicio de email está configurado.
- Al iniciar sesión se sincronizan (best-effort) los datos del usuario con ANDES: matrícula, CUIL y nombre/apellido (profesional) o matrícula del DT, CUIL y razón social (farmacéutico). Si ANDES no responde, el login continúa con los datos previos.

### Errores

El cuerpo de error sigue el contrato unificado:

```json
{
  "status": "error",
  "error": {
    "code": "AUTH_PASSWORD_EXPIRED",
    "message": "Su contraseña ha vencido",
    "description": "Para continuar, generá una nueva contraseña."
  }
}
```

Códigos posibles del login:

| Código | HTTP | Cuándo |
|---|---|---|
| `AUTH_INVALID_CREDENTIALS` | 401 | Usuario/contraseña incorrectos, usuario inexistente o usuario inactivo. |
| `AUTH_PASSWORD_EXPIRED` | 401 | La contraseña superó los 3 meses sin cambios. |
| `VALIDATION_ERROR` | 422 | Body incompleto o inválido. |

`description` es opcional y contiene una instrucción o contexto para el usuario. El cliente puede usar `code` para decidir acciones específicas, por ejemplo mostrar el botón **Restablecer** para `AUTH_PASSWORD_EXPIRED`.

### Ejemplo cURL

```bash
curl -s -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"profesional@test.com","password":"12345678"}'
```
