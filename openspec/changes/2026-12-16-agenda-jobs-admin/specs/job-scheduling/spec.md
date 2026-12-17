# Spec Delta

## Purpose

Define la ejecución persistente de trabajos programados en RecetAR, con un worker dedicado, catálogo de definiciones y configuración administrable que sobrevive reinicios.

## ADDED Requirements

### Requirement: Registro persistente de trabajos periódicos
RecetAR SHALL persistir cada trabajo periódico en MongoDB con nombre, cadencia, zona horaria, datos y estado, garantizando una única programación recurrente vigente por nombre de trabajo.

#### Scenario: Arranque sin duplicar programaciones
- **WHEN** el worker se inicia más de una vez con el mismo catálogo de jobs
- **THEN** cada trabajo recurrente existe una sola vez en la colección de Agenda y conserva una única próxima ejecución

#### Scenario: Reinicio del worker
- **WHEN** el proceso de ejecución se reinicia con trabajos ya persistidos
- **THEN** los trabajos pendientes continúan disponibles y se reprograman según su configuración vigente

### Requirement: Catálogo de definiciones y configuración persistente
RecetAR SHALL exponer un catálogo de definiciones con nombre, descripción, acción y valores por defecto, y SHALL permitir editar habilitado, cron, zona horaria, timeout y concurrencia cuando el job lo admita. Los cambios SHALL persistir y sobrevivir al reinicio sin ser sobrescritos por el seed.

#### Scenario: Seed idempotente
- **WHEN** el worker arranca y ya existe configuración guardada para un job
- **THEN** el seed no modifica los valores configurados por el administrador

#### Scenario: Cambio de cron persistente
- **WHEN** un administrador cambia el cron de un job y luego se reinicia el worker
- **THEN** el job conserva el nuevo cron y calcula su próxima ejecución con esa cadencia

#### Scenario: Cron inválido
- **WHEN** un administrador intenta guardar una expresión cron inválida
- **THEN** RecetAR rechaza la actualización con error de validación y conserva la configuración anterior

#### Scenario: Job deshabilitado
- **WHEN** un job queda deshabilitado desde la administración
- **THEN** no se ejecuta en sus próximas fechas pero sigue visible en el catálogo y puede volver a habilitarse

### Requirement: Propiedad única del worker de ejecución
Solo el proceso de worker dedicado SHALL ejecutar los trabajos. Los procesos de API y administración SHALL poder consultar, programar y configurar trabajos sin procesarlos.

#### Scenario: API sin worker
- **WHEN** la API está levantada con el worker detenido y un job cumple su horario
- **THEN** el job no se ejecuta hasta que el worker dedicado esté activo

#### Scenario: Instancia dedicada en producción
- **WHEN** en producción corre una instancia de worker y una o más instancias de API/UI
- **THEN** cada ejecución es tomada por la instancia de worker y no se duplica por efecto de las instancias de API/UI

### Requirement: Ejecución programada y registro de resultado
Cada ejecución SHALL registrar inicio, fin, resultado o error y mantener la programación recurrente aunque una ejecución falle. El sistema SHALL respetar el timeout y la concurrencia configurados para cada definición.

#### Scenario: Ejecución exitosa
- **WHEN** un job recurrente llega a su fecha y el worker lo ejecuta correctamente
- **THEN** el registro muestra última ejecución, finalización y próxima fecha calculada

#### Scenario: Ejecución fallida
- **WHEN** un job lanza un error o supera su timeout
- **THEN** se registra el fallo con motivo y el trabajo recurrente sigue programado para la próxima fecha

#### Scenario: Concurrencia limitada
- **WHEN** un job tiene concurrencia configurada en 1 y ya existe una ejecución en curso
- **THEN** el worker no inicia otra instancia simultánea de ese job

### Requirement: Control manual desde administración
Un administrador SHALL poder ejecutar un job ahora, reencolar una ejecución y pausar o reanudar un job recurrente. La ejecución manual no SHALL alterar la cadencia recurrente configurada.

#### Scenario: Ejecutar ahora
- **WHEN** un administrador solicita ejecutar un job ahora
- **THEN** se encola una ejecución inmediata que procesa el worker y la próxima ejecución recurrente conserva su fecha original

#### Scenario: Reencolar ejecución fallida
- **WHEN** un administrador reencola una ejecución fallida
- **THEN** se crea una nueva ejecución pendiente y el historial anterior se conserva

### Requirement: Preservación de los jobs existentes de RecetAR
RecetAR SHALL mantener registrados los jobs `sync-praxys-identifiers` cada 15 minutos, `vencimiento-recetas` a las 03:00 y `actualizar-estados-dispensa` cada 2 horas, con sus acciones actuales.

#### Scenario: Arranque inicial con los tres jobs
- **WHEN** el worker inicia con el catálogo base de RecetAR
- **THEN** los tres jobs existen en la colección de Agenda con sus cadencias por defecto y quedan disponibles para administración
