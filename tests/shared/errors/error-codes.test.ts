import { resolveErrorCode } from '../../../src/shared/errors/error-codes';

describe('error codes', () => {
    it('resuelve los códigos de auth', () => {
        expect(resolveErrorCode('errors.auth.invalidCredentials', 'UNAUTHORIZED')).toBe('AUTH_INVALID_CREDENTIALS');
        expect(resolveErrorCode('errors.auth.expiredPassword', 'UNAUTHORIZED')).toBe('AUTH_PASSWORD_EXPIRED');
        expect(resolveErrorCode('errors.auth.invalidToken', 'UNAUTHORIZED')).toBe('AUTH_INVALID_TOKEN');
        expect(resolveErrorCode('errors.auth.samePassword', 'VALIDATION_ERROR')).toBe('AUTH_SAME_PASSWORD');
    });

    it('resuelve códigos de otros dominios', () => {
        expect(resolveErrorCode('errors.patient.duplicateDni', 'UNKNOWN')).toBe('PATIENT_DUPLICATED');
        expect(resolveErrorCode('errors.business.notDispensable', 'UNKNOWN')).toBe('PRESCRIPTION_NOT_DISPENSABLE');
        expect(resolveErrorCode('errors.security.pinRequired', 'UNKNOWN')).toBe('SECURITY_PIN_REQUIRED');
        expect(resolveErrorCode('errors.business.alreadyDispensed', 'UNKNOWN')).toBe('PRESCRIPTION_ALREADY_DISPENSED');
    });

    it('mantiene el código explícito cuando la key no está mapeada', () => {
        expect(resolveErrorCode('errors.custom.error', 'CUSTOM_CODE')).toBe('CUSTOM_CODE');
    });

    it('mantiene el código explícito cuando no hay messageKey', () => {
        expect(resolveErrorCode(undefined, 'PRAXYS_NOT_ELIGIBLE')).toBe('PRAXYS_NOT_ELIGIBLE');
    });
});
