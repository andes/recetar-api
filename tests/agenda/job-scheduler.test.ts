import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createAgendaConnection, AgendaConnection } from '../../src/agenda/agenda.factory';
import { JobConfigRepository } from '../../src/agenda/job-config.repository';
import { syncRecurringSchedule } from '../../src/agenda/job-scheduler';

jest.setTimeout(20000);

describe('Sincronización config → Agenda', () => {
    const repository = new JobConfigRepository();
    const openConnections: AgendaConnection[] = [];

    async function connect(): Promise<AgendaConnection> {
        const connection = await createAgendaConnection({
            uri: process.env.MONGODB_URI,
            processEvery: 100,
            logging: false,
        });
        await connection.agenda.ready;
        openConnections.push(connection);
        return connection;
    }

    beforeAll(async () => {
        await connectTestDB();
    });

    afterEach(async () => {
        while (openConnections.length > 0) {
            const connection = openConnections.pop();
            if (connection) {
                await connection.close();
            }
        }
    });

    afterAll(async () => {
        await disconnectTestDB();
    });

    beforeEach(async () => {
        await clearCollections();
    });

    it('crea el recurrente una sola vez aunque se sincronice repetidamente y en otro proceso', async () => {
        await repository.seedMissing();
        const config = await repository.findByName('vencimiento-recetas');
        const first = await connect();

        await syncRecurringSchedule(first.agenda, config!);
        await syncRecurringSchedule(first.agenda, config!);
        const second = await connect();
        await syncRecurringSchedule(second.agenda, config!);

        const { jobs } = await first.agenda.queryJobs({ name: 'vencimiento-recetas' });
        expect(jobs).toHaveLength(1);
        expect((jobs[0] as any).type).toBe('single');
        expect((jobs[0] as any).repeatInterval).toBe('0 3 * * *');
        expect((jobs[0] as any).nextRunAt).toBeTruthy();
    });

    it('cancela la recurrencia cuando enabled=false sin borrar ejecuciones manuales', async () => {
        await repository.seedMissing();
        const config = await repository.findByName('vencimiento-recetas');
        const connection = await connect();
        await syncRecurringSchedule(connection.agenda, config!);
        await connection.agenda.now('vencimiento-recetas', { manual: true });

        const disabled = await repository.updateConfig('vencimiento-recetas', { enabled: false }, 'admin');
        await syncRecurringSchedule(connection.agenda, disabled);

        const { jobs } = await connection.agenda.queryJobs({ name: 'vencimiento-recetas' });
        const recurring = jobs.filter((job: any) => job.type === 'single');
        const manual = jobs.filter((job: any) => job.type === 'normal');
        expect(recurring).toHaveLength(0);
        expect(manual).toHaveLength(1);

        const reenabled = await repository.updateConfig('vencimiento-recetas', { enabled: true }, 'admin');
        await syncRecurringSchedule(connection.agenda, reenabled);
        const after = await connection.agenda.queryJobs({ name: 'vencimiento-recetas' });
        expect(after.jobs.filter((job: any) => job.type === 'single')).toHaveLength(1);
    });

    it('reprograma al cambiar cron y zona horaria', async () => {
        await repository.seedMissing();
        const config = await repository.findByName('vencimiento-recetas');
        const connection = await connect();
        await syncRecurringSchedule(connection.agenda, config!);

        const updated = await repository.updateConfig('vencimiento-recetas', {
            cron: '0 4 * * *',
            timezone: 'UTC',
        }, 'admin');
        await syncRecurringSchedule(connection.agenda, updated);

        const { jobs } = await connection.agenda.queryJobs({ name: 'vencimiento-recetas' });
        expect(jobs).toHaveLength(1);
        expect((jobs[0] as any).repeatInterval).toBe('0 4 * * *');
        expect((jobs[0] as any).repeatTimezone).toBe('UTC');
        expect((jobs[0] as any).nextRunAt).toBeTruthy();
    });

    it('ejecutar ahora crea un single manual sin alterar la recurrencia', async () => {
        await repository.seedMissing();
        const config = await repository.findByName('vencimiento-recetas');
        const connection = await connect();
        const recurringJob = await syncRecurringSchedule(connection.agenda, config!);
        const recurringId = String(recurringJob!.attrs._id);
        const { jobs: beforeJobs } = await connection.agenda.queryJobs({ name: 'vencimiento-recetas' });
        const beforeNextRunAt = (beforeJobs[0] as any).nextRunAt?.getTime();

        await connection.agenda.now('vencimiento-recetas', { manual: true });

        const { jobs } = await connection.agenda.queryJobs({ name: 'vencimiento-recetas' });
        const recurring = jobs.find((job: any) => String(job._id) === recurringId);
        const manual = jobs.find((job: any) => job.type === 'normal');
        expect(recurring).toBeDefined();
        expect((recurring as any).nextRunAt?.getTime()).toBe(beforeNextRunAt);
        expect((recurring as any).repeatInterval).toBe('0 3 * * *');
        expect(manual).toBeDefined();
        expect((manual as any).data).toEqual({ manual: true });
    });

    it('conserva la configuración y el recurrente tras reiniciar la conexión', async () => {
        await repository.seedMissing();
        const updated = await repository.updateConfig('vencimiento-recetas', { cron: '30 5 * * *' }, 'admin');
        const first = await connect();
        await syncRecurringSchedule(first.agenda, updated);
        await first.close();
        openConnections.pop();

        const second = await connect();
        const persisted = await repository.findByName('vencimiento-recetas');
        await syncRecurringSchedule(second.agenda, persisted!);

        const { jobs } = await second.agenda.queryJobs({ name: 'vencimiento-recetas' });
        expect(jobs).toHaveLength(1);
        expect((jobs[0] as any).repeatInterval).toBe('30 5 * * *');
        expect(persisted?.cron).toBe('30 5 * * *');
    });
});
