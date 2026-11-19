/**
 * Códigos estables por `messageKey`.
 *
 * El código es el contrato que consumen los clientes para decidir
 * instrucciones o acciones (por ejemplo, `AUTH_PASSWORD_EXPIRED`).
 * No cambiar un código existente sin versionar el contrato.
 *
 * Algunos códigos se comparten entre messageKeys del mismo significado
 * (por ejemplo, `PATIENT_NOT_FOUND` para `errors.notFound.patient` y
 * `errors.business.patientNotFound`).
 */
export const ERROR_CODE_BY_MESSAGE_KEY: Record<string, string> = {
    // Auth
    'errors.auth.default': 'AUTH_UNAUTHORIZED',
    'errors.auth.invalidCredentials': 'AUTH_INVALID_CREDENTIALS',
    'errors.auth.expiredPassword': 'AUTH_PASSWORD_EXPIRED',
    'errors.auth.samePassword': 'AUTH_SAME_PASSWORD',
    'errors.auth.invalidCaptcha': 'AUTH_INVALID_CAPTCHA',
    'errors.auth.incompleteBody': 'AUTH_INCOMPLETE_BODY',
    'errors.auth.invalidConnection': 'AUTH_INVALID_CONNECTION',
    'errors.auth.tokenExpired': 'AUTH_TOKEN_EXPIRED',
    'errors.auth.invalidToken': 'AUTH_INVALID_TOKEN',
    'errors.auth.userInactive': 'AUTH_USER_INACTIVE',

    // Validación
    'errors.validation.default': 'VALIDATION_ERROR',
    'errors.validation.invalidDni': 'PATIENT_INVALID_DNI',
    'errors.validation.nameRequiredWithoutDni': 'PATIENT_NAME_REQUIRED',
    'errors.validation.dniRequiredForValidation': 'PATIENT_DNI_REQUIRED_FOR_VALIDATION',
    'errors.validation.dniOrIdMpiRequired': 'PATIENT_DNI_OR_ANDES_ID_REQUIRED',
    'errors.validation.invalidSex': 'PATIENT_INVALID_SEX',
    'errors.validation.requiredField': 'VALIDATION_REQUIRED_FIELD',
    'errors.validation.invalidEmail': 'VALIDATION_INVALID_EMAIL',
    'errors.validation.weakPassword': 'AUTH_WEAK_PASSWORD',
    'errors.validation.passwordMin': 'AUTH_PASSWORD_MIN',
    'errors.validation.invalidUsername': 'USER_INVALID_USERNAME',
    'errors.validation.invalidBusinessName': 'USER_INVALID_BUSINESS_NAME',
    'errors.validation.invalidEnrollment': 'PROFESSIONAL_INVALID_ENROLLMENT',
    'errors.validation.invalidCuil': 'PROFESSIONAL_INVALID_CUIL',
    'errors.validation.invalidRole': 'USER_INVALID_ROLE',
    'errors.validation.rolesRequired': 'USER_ROLES_REQUIRED',
    'errors.validation.duplicateUser': 'USER_ALREADY_EXISTS',
    'errors.validation.invalidSupplies': 'PRESCRIPTION_INVALID_SUPPLIES',
    'errors.validation.invalidObjectId': 'VALIDATION_INVALID_OBJECT_ID',
    'errors.validation.emailTaken': 'USER_EMAIL_TAKEN',
    'errors.validation.usernameTaken': 'USER_USERNAME_TAKEN',
    'errors.validation.unavailable': 'VALIDATION_UNAVAILABLE',
    'errors.validation.magistralRequiresPublicOrganization': 'PRESCRIPTION_MAGISTRAL_REQUIRES_PUBLIC_ORGANIZATION',
    'errors.validation.noDniRequiresPublicOrganization': 'PRESCRIPTION_NO_DNI_REQUIRES_PUBLIC_ORGANIZATION',
    'errors.validation.professionalFormationRequired': 'PROFESSIONAL_FORMATION_REQUIRED',
    'errors.validation.professionalCuilRequired': 'PROFESSIONAL_CUIL_REQUIRED',

    // Pacientes
    'errors.patient.duplicateDni': 'PATIENT_DUPLICATED',
    'errors.patient.validationNotFound': 'PATIENT_VALIDATION_NOT_FOUND',

    // No encontrado
    'errors.notFound.default': 'RECURSO_NOT_FOUND',
    'errors.notFound.patient': 'PATIENT_NOT_FOUND',
    'errors.notFound.prescription': 'PRESCRIPTION_NOT_FOUND',
    'errors.notFound.prescriptionPdf': 'PRESCRIPTION_PDF_UNAVAILABLE',
    'errors.notFound.professional': 'PROFESSIONAL_NOT_FOUND',
    'errors.notFound.pharmacist': 'PHARMACIST_NOT_FOUND',
    'errors.notFound.pharmacy': 'PHARMACY_NOT_FOUND',
    'errors.notFound.supply': 'SUPPLY_NOT_FOUND',
    'errors.notFound.practice': 'PRACTICE_NOT_FOUND',
    'errors.notFound.certificate': 'CERTIFICATE_NOT_FOUND',
    'errors.notFound.stock': 'STOCK_NOT_FOUND',
    'errors.notFound.user': 'USER_NOT_FOUND',
    'errors.notFound.role': 'ROLE_NOT_FOUND',
    'errors.notFound.application': 'APPLICATION_NOT_FOUND',

    // Permisos
    'errors.forbidden.default': 'FORBIDDEN',
    'errors.forbidden.noPermission': 'FORBIDDEN_NO_PERMISSION',
    'errors.forbidden.selfUpdate': 'USER_SELF_UPDATE_FORBIDDEN',
    'errors.forbidden.selfDelete': 'USER_SELF_DELETE_FORBIDDEN',

    // Integraciones y errores internos
    'errors.badGateway.default': 'BAD_GATEWAY',
    'errors.badGateway.andes': 'ANDES_UNAVAILABLE',
    'errors.badGateway.andesUnauthorized': 'ANDES_UNAUTHORIZED',
    'errors.badGateway.praxysPublication': 'PRAXYS_PUBLICATION_ERROR',
    'errors.internal.default': 'INTERNAL_ERROR',
    'errors.internal.dbConnection': 'INTERNAL_DB_CONNECTION',

    // Praxys inbound
    'errors.praxysEvent.notFound': 'PRAXYS_EVENT_NOT_FOUND',
    'errors.praxysEvent.disabled': 'PRAXYS_EVENT_DISABLED',
    'errors.praxysEvent.ipNotAllowed': 'PRAXYS_EVENT_IP_NOT_ALLOWED',
    'errors.praxysEvent.invalidApiKey': 'PRAXYS_EVENT_INVALID_API_KEY',
    'errors.praxysEvent.httpsRequired': 'PRAXYS_EVENT_HTTPS_REQUIRED',

    // Aplicaciones
    'errors.application.inactive': 'APPLICATION_INACTIVE',

    // Reglas de negocio de recetas
    'errors.business.alreadyDispensed': 'PRESCRIPTION_ALREADY_DISPENSED',
    'errors.business.notDispensable': 'PRESCRIPTION_NOT_DISPENSABLE',
    'errors.business.cancelTimeExceeded': 'PRESCRIPTION_CANCEL_TIME_EXCEEDED',
    'errors.business.alreadyCancelled': 'PRESCRIPTION_ALREADY_CANCELLED',
    'errors.business.prescriptionNotFound': 'PRESCRIPTION_NOT_FOUND',
    'errors.business.patientNotFound': 'PATIENT_NOT_FOUND',
    'errors.business.treatmentRequiresMedications': 'PRESCRIPTION_TREATMENT_REQUIRES_MEDICATIONS',
    'errors.business.notSuspendable': 'PRESCRIPTION_NOT_SUSPENDABLE',
    'errors.business.publishedPrescription': 'PRESCRIPTION_PUBLISHED',

    // Seguridad
    'errors.security.invalidPassword': 'SECURITY_INVALID_PASSWORD',
    'errors.security.invalidPin': 'SECURITY_INVALID_PIN',
    'errors.security.pinAlreadyActive': 'SECURITY_PIN_ALREADY_ACTIVE',
    'errors.security.pinNotActive': 'SECURITY_PIN_NOT_ACTIVE',
    'errors.security.credentialNotFound': 'SECURITY_CREDENTIAL_NOT_FOUND',
    'errors.security.invalidWebAuthnResponse': 'SECURITY_INVALID_WEBAUTHN_RESPONSE',
    'errors.security.challengeExpired': 'SECURITY_CHALLENGE_EXPIRED',
    'errors.security.invalidToken': 'SECURITY_INVALID_TOKEN',
    'errors.security.tokenExpired': 'SECURITY_TOKEN_EXPIRED',
    'errors.security.pinRequired': 'SECURITY_PIN_REQUIRED',
};

export function resolveErrorCode(messageKey: string | undefined, fallback: string): string {
    if (!messageKey) {
        return fallback;
    }

    return ERROR_CODE_BY_MESSAGE_KEY[messageKey] ?? fallback;
}
