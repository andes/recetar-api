# Spec Delta

## Purpose

Define el acceso autenticado y autorizado a la interfaz de administración de jobs de RecetAR, reutilizando la identidad existente y protegiendo datos y acciones sensibles.

## ADDED Requirements

### Requirement: UI de administración servida localmente y autenticada
RecetAR SHALL servir la UI de administración de jobs desde la API en el mismo origen, con todos sus assets incluidos localmente y sin dependencias de CDN externas. Ninguna ruta de datos o mutación SHALL ser accesible sin autenticación.

#### Scenario: Acceso sin sesión
- **WHEN** un cliente sin sesión válida solicita la UI o un endpoint de administración de jobs
- **THEN** RecetAR no expone datos de jobs y responde redirigiendo al login o con 401 según el tipo de ruta

#### Scenario: Assets sin CDN
- **WHEN** el navegador carga la UI de administración de jobs
- **THEN** todos los scripts, estilos y fuentes se descargan desde el mismo origen de RecetAR sin solicitudes a dominios externos de CDN

#### Scenario: Retiro de la UI vieja
- **WHEN** se despliega la nueva versión
- **THEN** no existe el proceso ni el puerto que servía Agendash 1.0 sin autenticación

### Requirement: Login reutilizando la identidad de RecetAR
La UI SHALL autenticarse con las credenciales existentes de RecetAR y establecer una sesión de navegador mediante cookie httpOnly, SameSite estricta y Secure en producción, con expiración y logout. No SHALL existir un almacén separado de usuarios o contraseñas para jobs.

#### Scenario: Login exitoso
- **WHEN** un usuario con credenciales válidas inicia sesión desde la UI
- **THEN** RecetAR emite la cookie de sesión y permite acceder a la UI según sus roles

#### Scenario: Credenciales inválidas
- **WHEN** un usuario ingresa credenciales inválidas
- **THEN** RecetAR rechaza el login sin crear sesión

#### Scenario: Logout
- **WHEN** un usuario cierra sesión
- **THEN** la cookie se invalida y las siguientes solicitudes de administración no quedan autorizadas

#### Scenario: Sesión expirada o alterada
- **WHEN** la cookie está vencida o su token no es válido
- **THEN** RecetAR responde 401 y exige un nuevo login

### Requirement: Autorización por rol sobre recurso job
RecetAR SHALL definir el recurso `job` en su modelo de autorización. El rol `admin` SHALL tener grants para leer, crear/ejecutar, actualizar y eliminar jobs; `owner` conservará el alcance de lectura y eliminación definido para recursos administrativos; los demás roles no tendrán acceso.

#### Scenario: Admin con acceso completo
- **WHEN** un usuario con rol `admin` inicia sesión y opera sobre jobs
- **THEN** puede listar, ver detalle, ejecutar, reencolar, editar configuración y eliminar jobs

#### Scenario: Rol sin permiso
- **WHEN** un usuario autenticado con rol `professional` o `pharmacist` intenta acceder a la administración de jobs
- **THEN** RecetAR responde 403 y no muestra datos ni permite acciones

#### Scenario: Owner con alcance acotado
- **WHEN** un usuario con rol `owner` consulta la administración de jobs
- **THEN** RecetAR le permite las operaciones de lectura y eliminación definidas para su rol y rechaza las demás con 403

### Requirement: Protección CSRF y de sesión
Las operaciones mutantes de administración de jobs SHALL requerir una protección CSRF válida cuando usen autenticación por cookie. Los intentos de login y de mutación SHALL estar sujetos a límites de tasa razonables.

#### Scenario: Mutación sin token CSRF
- **WHEN** una solicitud mutante autenticada por cookie llega sin el token CSRF esperado
- **THEN** RecetAR responde 403 sin ejecutar la acción

#### Scenario: Exceso de intentos de login
- **WHEN** un cliente supera el límite configurado de intentos fallidos de login
- **THEN** RecetAR rechaza temporalmente nuevos intentos

### Requirement: Auditoría de acciones sobre jobs
Cada acción mutante sobre jobs (ejecutar ahora, reencolar, pausar/reanudar, editar configuración, eliminar) SHALL registrar usuario, momento, acción, job afectado y resultado, sin incluir secretos ni tokens.

#### Scenario: Auditoría de edición de cron
- **WHEN** un admin modifica el cron de un job
- **THEN** se registra una entrada de auditoría con el actor, el nombre del job, la configuración anterior y la nueva sanitizadas

#### Scenario: Auditoría de acción fallida
- **WHEN** una acción de administración falla
- **THEN** se registra el resultado fallido y su motivo sin tumbar la solicitud con datos sensibles

### Requirement: Sanitización de datos de jobs en la UI
La UI y los endpoints de administración SHALL sanitizar los datos almacenados en los jobs, ocultando o enmascarando campos sensibles y truncando estructuras sobre tamaño antes de mostrarlas.

#### Scenario: Job con datos sensibles
- **WHEN** un job contiene contraseñas, tokens, emails o identificadores personales en su payload
- **THEN** la UI muestra los campos sensibles enmascarados u omitidos y no expone el valor completo

#### Scenario: Payload extenso
- **WHEN** el payload de un job supera el tamaño de visualización permitido
- **THEN** la UI muestra un resumen truncado sin romper la página ni la respuesta JSON
