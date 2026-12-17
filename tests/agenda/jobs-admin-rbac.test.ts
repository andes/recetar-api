import request from 'supertest';
import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createApp } from '../helpers/app';
import { agendaAdminService } from '../../src/agenda/agenda-admin.service';
import { resetLoginRateLimiter } from '../../src/modules/jobs-admin/jobs-admin.rate-limit';
import { resetRevokedAgendaTokens } from '../../src/modules/jobs-admin/jobs-admin.session';
import {
    AGENDA_HOST,
    AGENDA_ORIGIN,
    agendaMutation,
    agendaRead,
    createUserAndSessionRoles,
    loginAgendaUser,
} from '../helpers/agenda-admin';

jest.setTimeout(20000);

let app: ReturnType<typeof createApp>;

beforeAll(async () => {
    await connectTestDB();
    app = createApp();
});

afterAll(async () => {
    await agendaAdminService.close();
    await disconnectTestDB();
});

beforeEach(async () => {
    await clearCollections();
    resetLoginRateLimiter();
    resetRevokedAgendaTokens();
});

describe('RBAC de administración de jobs (recurso job)', () => {
    it('admin puede listar, actualizar y ejecutar', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'rbacadmin');

        const list = await agendaRead(request(app).get('/agenda/api/config'), cookie);
        expect(list.status).toBe(200);
        expect(list.body.data).toHaveLength(3);

        const update = await agendaMutation(
            request(app).put('/agenda/api/config/vencimiento-recetas'),
            cookie,
        ).send({ cron: '0 4 * * *' });
        expect(update.status).toBe(200);
        expect(update.body.data.cron).toBe('0 4 * * *');

        const run = await agendaMutation(
            request(app).post('/agenda/api/jobs/run-now'),
            cookie,
        ).send({ name: 'vencimiento-recetas' });
        expect(run.status).toBe(200);
        expect(run.body.data.id).toBeTruthy();
    });

    it('owner puede leer y eliminar, pero recibe 403 en el resto', async () => {
        const { cookie: adminCookie } = await loginAgendaUser(app, 'admin', 'rbacadmin2');
        const run = await agendaMutation(
            request(app).post('/agenda/api/jobs/run-now'),
            adminCookie,
        ).send({ name: 'vencimiento-recetas' });
        const jobId = run.body.data.id;

        const { cookie: ownerCookie } = await loginAgendaUser(app, 'owner', 'rbacowner');

        const list = await agendaRead(request(app).get('/agenda/api/config'), ownerCookie);
        expect(list.status).toBe(200);

        const update = await agendaMutation(
            request(app).put('/agenda/api/config/vencimiento-recetas'),
            ownerCookie,
        ).send({ cron: '0 5 * * *' });
        expect(update.status).toBe(403);

        const runNow = await agendaMutation(
            request(app).post('/agenda/api/jobs/run-now'),
            ownerCookie,
        ).send({ name: 'vencimiento-recetas' });
        expect(runNow.status).toBe(403);

        const requeue = await agendaMutation(
            request(app).post('/agenda/api/jobs/requeue'),
            ownerCookie,
        ).send({ jobIds: [jobId] });
        expect(requeue.status).toBe(403);

        const deleteRes = await agendaMutation(
            request(app).post('/agenda/api/jobs/delete'),
            ownerCookie,
        ).send({ jobIds: [jobId] });
        expect(deleteRes.status).toBe(200);
        expect(deleteRes.body.deletedCount).toBe(1);
    });

    it('professional y pharmacist reciben 403 en la administración de jobs', async () => {
        const professional = await createUserAndSessionRoles('professional', 'rbacprof');
        const pharmacist = await createUserAndSessionRoles('pharmacist', 'rbacpharm');

        for (const { cookie } of [professional, pharmacist]) {
            const configRes = await agendaRead(request(app).get('/agenda/api/config'), cookie);
            const uiRes = await request(app)
                .get('/agenda/')
                .set('Host', AGENDA_HOST)
                .set('Cookie', cookie);
            const mutationRes = await agendaMutation(
                request(app).post('/agenda/api/jobs/run-now'),
                cookie,
            ).send({ name: 'vencimiento-recetas' });

            expect(configRes.status).toBe(403);
            expect(uiRes.status).toBe(403);
            expect(mutationRes.status).toBe(403);
        }
    });

    it('sin token/sesión responde 401', async () => {
        const res = await request(app)
            .get('/agenda/api/config')
            .set('Host', AGENDA_HOST)
            .set('Origin', AGENDA_ORIGIN);
        expect(res.status).toBe(401);
    });
});
