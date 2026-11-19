import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../../src/shared/middlewares/error-handler';
import { PasswordExpiredError } from '../../../src/modules/auth/auth.errors';
import { ForbiddenError, InternalError, ValidationError } from '../../../src/shared/errors';
import { PraxysEligibilityError, PraxysPublicationError } from '../../../src/integrations/praxys';

describe('errorHandler', () => {
    const app = express();

    app.get('/expired', (_req, _res, next) => next(new PasswordExpiredError()));
    app.get('/forbidden', (_req, _res, next) => next(new ForbiddenError('errors.forbidden.selfUpdate')));
    app.get('/custom', (_req, _res, next) => next(new ValidationError('errors.custom.noDescription')));
    app.get('/unexpected', (_req, _res, next) => next(new Error(
        'Plan executor error during findAndModify :: caused by :: E11000 duplicate key error collection: recetar.professionals index: enrollment_1 dup key: { enrollment: null }',
    )));
    app.get('/internal-raw', (_req, _res, next) => next(new InternalError('Mongo duplicate key error')));
    app.get('/praxys-eligibility', (_req, _res, next) => next(new PraxysEligibilityError('Paciente sin fecha de nacimiento')));
    app.get('/praxys-publication', (_req, _res, next) => next(new PraxysPublicationError(400)));
    app.use(errorHandler);

    it('incluye code, message y description', async () => {
        const res = await request(app).get('/expired');

        expect(res.status).toBe(401);
        expect(res.body.status).toBe('error');
        expect(res.body.error.code).toBe('AUTH_PASSWORD_EXPIRED');
        expect(res.body.error.message).toBe('Su contraseña ha vencido');
        expect(res.body.error.description).toBe('Para continuar, generá una nueva contraseña.');
    });

    it('resuelve un código específico con descripción', async () => {
        const res = await request(app).get('/forbidden');

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('USER_SELF_UPDATE_FORBIDDEN');
        expect(res.body.error.description).toBe('No podés modificar tu propio usuario desde esta pantalla.');
    });

    it('omite description cuando no hay una descripción configurada', async () => {
        const res = await request(app).get('/custom');

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error).not.toHaveProperty('description');
    });

    it('oculta el detalle técnico de errores no controlados', async () => {
        const res = await request(app).get('/unexpected');

        expect(res.status).toBe(500);
        expect(res.body.error.code).toBe('INTERNAL_ERROR');
        expect(res.body.error.message).toBe('Error interno del servidor');
        expect(res.body.error.description).toBe('Ocurrió un error inesperado. Intentá nuevamente en unos minutos.');
        expect(JSON.stringify(res.body)).not.toContain('E11000');
        expect(JSON.stringify(res.body)).not.toContain('Plan executor');
    });

    it('oculta el detalle técnico de ApiError 5xx sin mensaje traducido', async () => {
        const res = await request(app).get('/internal-raw');

        expect(res.status).toBe(500);
        expect(res.body.error.message).toBe('Error interno del servidor');
        expect(res.body.error.description).toBe('Ocurrió un error inesperado. Intentá nuevamente en unos minutos.');
        expect(JSON.stringify(res.body)).not.toContain('Mongo duplicate key error');
    });

    it('mantiene el motivo de negocio en errores 4xx controlados', async () => {
        const res = await request(app).get('/praxys-eligibility');

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('PRAXYS_NOT_ELIGIBLE');
        expect(res.body.error.message).toBe('Paciente sin fecha de nacimiento');
    });

    it('traduce errores de Praxys con messageKey', async () => {
        const res = await request(app).get('/praxys-publication');

        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe('PRAXYS_PUBLICATION_ERROR');
        expect(res.body.error.message).toBe('No se pudo publicar la receta');
        expect(res.body.error.description).toContain('Intentá nuevamente');
    });
});
