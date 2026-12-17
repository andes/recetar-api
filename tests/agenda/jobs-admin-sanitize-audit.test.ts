import request from 'supertest';
import mongoose from 'mongoose';
import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createApp } from '../helpers/app';
import { agendaAdminService } from '../../src/agenda/agenda-admin.service';
import { sanitizeJobData } from '../../src/modules/jobs-admin/jobs-admin.sanitize';
import { resetLoginRateLimiter } from '../../src/modules/jobs-admin/jobs-admin.rate-limit';
import { resetRevokedAgendaTokens } from '../../src/modules/jobs-admin/jobs-admin.session';
import {
    AGENDA_HOST,
    agendaMutation,
    agendaRead,
    loginAgendaUser,
} from '../helpers/agenda-admin';

jest.setTimeout(20000);

let app: ReturnType<typeof createApp>;

async function auditEvents(filter: Record<string, unknown> = {}): Promise<any[]> {
    return mongoose.connection.db.collection('auditEvents').find(filter).toArray();
}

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

describe('Sanitización de datos de jobs', () => {
    it('enmascara claves sensibles y trunca payloads extensos', () => {
        const result = sanitizeJobData({
            password: 'secreto',
            token: 'tok-123',
            email: 'persona@example.com',
            contacto: 'otra@example.com',
            nested: { secret: 'oculto', visible: 'ok' },
            big: 'x'.repeat(5000),
            items: Array.from({ length: 100 }, (_, index) => index),
        }) as any;

        expect(result.password).toBe('***');
        expect(result.token).toBe('***');
        expect(result.email).toBe('***');
        expect(result.contacto).toBe('***');
        expect(result.nested.secret).toBe('***');
        expect(result.nested.visible).toBe('ok');
        expect(result.big.length).toBeLessThan(400);
        expect(result.items.length).toBe(21);
        expect(JSON.stringify(result)).not.toContain('secreto');
        expect(JSON.stringify(result)).not.toContain('persona@example.com');
    });

    it('el endpoint de Agendash devuelve jobs con data sanitizada', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'sanitizeadmin');
        await agendaAdminService.initialize();
        await agendaAdminService.getAgenda().now('vencimiento-recetas', {
            password: 'clave-super-secreta',
            token: 'token-super-secreto',
            email: 'privado@example.com',
            nested: { secret: 'no-mostrar' },
            big: 'z'.repeat(5000),
            items: Array.from({ length: 100 }, (_, index) => index),
        });

        const res = await agendaRead(request(app).get('/agenda/api'), cookie);
        expect(res.status).toBe(200);
        const job = res.body.jobs.find((item: any) => item.job.name === 'vencimiento-recetas');
        expect(job).toBeDefined();
        expect(job.job.data.password).toBe('***');
        expect(job.job.data.token).toBe('***');
        expect(job.job.data.email).toBe('***');
        expect(job.job.data.nested.secret).toBe('***');
        expect(job.job.data.big.length).toBeLessThan(400);
        expect(job.job.data.items.length).toBe(21);
        const serialized = JSON.stringify(res.body);
        expect(serialized).not.toContain('clave-super-secreta');
        expect(serialized).not.toContain('token-super-secreto');
        expect(serialized).not.toContain('privado@example.com');
        expect(serialized).not.toContain('no-mostrar');
    });
});

describe('Auditoría de mutaciones de jobs', () => {
    it('registra éxito al editar cron con antes/después sanitizados', async () => {
        const { user, cookie } = await loginAgendaUser(app, 'admin', 'auditadmin');
        const res = await agendaMutation(
            request(app).put('/agenda/api/config/vencimiento-recetas'),
            cookie,
        ).send({ cron: '0 4 * * *' });

        expect(res.status).toBe(200);
        const events = await auditEvents({ action: 'job.admin.update_config', result: 'success' });
        expect(events).toHaveLength(1);
        expect(events[0].actor.username).toBe(user.username);
        expect(events[0].entityId).toBe('vencimiento-recetas');
        expect(events[0].data.before.cron).toBe('0 3 * * *');
        expect(events[0].data.after.cron).toBe('0 4 * * *');
        expect(events[0].timestamp).toBeTruthy();
    });

    it('registra fallo al intentar guardar cron inválido', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'auditfail');
        const res = await agendaMutation(
            request(app).put('/agenda/api/config/vencimiento-recetas'),
            cookie,
        ).send({ cron: 'cron-invalido' });

        expect(res.status).toBe(422);
        const events = await auditEvents({ action: 'job.admin.update_config', result: 'failure' });
        expect(events).toHaveLength(1);
        expect(events[0].entityId).toBe('vencimiento-recetas');
        expect(events[0].reason).toBeTruthy();
    });

    it('audita ejecutar ahora, reencolar, pausar/reanudar y eliminar', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'auditops');

        const run = await agendaMutation(
            request(app).post('/agenda/api/jobs/run-now'),
            cookie,
        ).send({ name: 'vencimiento-recetas' });
        expect(run.status).toBe(200);
        const jobId = run.body.data.id;

        const requeue = await agendaMutation(
            request(app).post('/agenda/api/jobs/requeue'),
            cookie,
        ).send({ jobIds: [jobId] });
        expect(requeue.status).toBe(200);

        const pause = await agendaMutation(
            request(app).post('/agenda/api/jobs/pause'),
            cookie,
        ).send({ jobIds: [jobId] });
        expect(pause.status).toBe(200);

        const resume = await agendaMutation(
            request(app).post('/agenda/api/jobs/resume'),
            cookie,
        ).send({ jobIds: [jobId] });
        expect(resume.status).toBe(200);

        const remove = await agendaMutation(
            request(app).post('/agenda/api/jobs/delete'),
            cookie,
        ).send({ jobIds: [jobId] });
        expect(remove.status).toBe(200);

        const successActions = (await auditEvents({ result: 'success' })).map(event => event.action);
        expect(successActions).toEqual(expect.arrayContaining([
            'job.admin.run',
            'job.admin.requeue',
            'job.admin.pause',
            'job.admin.resume',
            'job.admin.delete',
        ]));
        const operations = await auditEvents({ action: 'job.admin.run', result: 'success' });
        expect(operations[0].actor.username).toBe('auditops');
        expect(operations[0].entityId).toBe('vencimiento-recetas');
        expect(operations[0].ip).toBeTruthy();
    });
});
