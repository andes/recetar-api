import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../../src/shared/middlewares/error-handler';
import { PasswordExpiredError } from '../../../src/modules/auth/auth.errors';
import { ForbiddenError, ValidationError } from '../../../src/shared/errors';

describe('errorHandler', () => {
    const app = express();

    app.get('/expired', (_req, _res, next) => next(new PasswordExpiredError()));
    app.get('/forbidden', (_req, _res, next) => next(new ForbiddenError('errors.forbidden.selfUpdate')));
    app.get('/custom', (_req, _res, next) => next(new ValidationError('errors.custom.noDescription')));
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
});
