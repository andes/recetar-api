import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createJobHandler, AgendaWorker } from '../../src/agenda/agenda-worker.service';
import { JobConfigRepository } from '../../src/agenda/job-config.repository';
import { waitFor } from '../helpers/wait';

jest.setTimeout(30000);

describe('Agenda worker', () => {
    const repository = new JobConfigRepository();

    beforeAll(async () => {
        await connectTestDB();
    });

    afterAll(async () => {
        await disconnectTestDB();
    });

    beforeEach(async () => {
        await clearCollections();
    });

    describe('createJobHandler', () => {
        it('ejecuta el runner correctamente', async () => {
            await repository.seedMissing();
            const runner = jest.fn().mockResolvedValue(undefined);
            const handler = createJobHandler('vencimiento-recetas', runner, repository);

            await handler({ attrs: { data: { manual: true } } } as any);

            expect(runner).toHaveBeenCalledTimes(1);
        });

        it('propaga el error del runner', async () => {
            await repository.seedMissing();
            const handler = createJobHandler('vencimiento-recetas', () => {
                throw new Error('fallo de prueba');
            }, repository);

            await expect(handler({ attrs: { data: { manual: true } } } as any))
                .rejects.toThrow('fallo de prueba');
        });

        it('aplica timeout y registra el motivo', async () => {
            await repository.seedMissing();
            await repository.updateConfig('vencimiento-recetas', { timeoutMs: 30 }, 'admin');
            const handler = createJobHandler('vencimiento-recetas', async () => {
                await new Promise(resolve => setTimeout(resolve, 200));
            }, repository);

            await expect(handler({ attrs: { data: { manual: true } } } as any))
                .rejects.toThrow(/timeout de 30ms/);
        });

        it('limita la concurrencia configurada', async () => {
            await repository.seedMissing();
            await repository.updateConfig('vencimiento-recetas', { concurrency: 1, timeoutMs: 5000 }, 'admin');
            let release: () => void = () => undefined;
            const gate = new Promise<void>(resolve => { release = resolve; });
            const runner = jest.fn().mockImplementation(() => gate);
            const handler = createJobHandler('vencimiento-recetas', runner, repository);

            const first = handler({ attrs: { data: { manual: true } } } as any);
            await waitFor(() => runner.mock.calls.length === 1);
            await expect(handler({ attrs: { data: { manual: true } } } as any))
                .rejects.toThrow(/concurrency=1/);
            expect(runner).toHaveBeenCalledTimes(1);

            release();
            await first;
        });
    });

    describe('AgendaWorker', () => {
        it('registra los 3 jobs, ejecuta y registra última ejecución', async () => {
            const runners = {
                'sync-praxys-identifiers': jest.fn().mockResolvedValue(undefined),
                'vencimiento-recetas': jest.fn().mockResolvedValue(undefined),
                'actualizar-estados-dispensa': jest.fn().mockResolvedValue(undefined),
            };
            const worker = new AgendaWorker({
                connectionOptions: {
                    uri: process.env.MONGODB_URI,
                    processEvery: 100,
                    logging: false,
                },
                runners,
            });

            try {
                await worker.start();
                const agenda = worker.getAgenda()!;
                const { jobs: configured } = await agenda.queryJobs({});
                expect(configured.filter((job: any) => job.type === 'single')).toHaveLength(3);

                await agenda.now('vencimiento-recetas', { manual: true });
                await waitFor(() => runners['vencimiento-recetas'].mock.calls.length === 1);
                await waitFor(async () => {
                    const { jobs } = await agenda.queryJobs({ name: 'vencimiento-recetas' });
                    const manual = jobs.find((job: any) => job.type === 'normal');
                    return !!manual?.lastFinishedAt;
                });

                const { jobs } = await agenda.queryJobs({ name: 'vencimiento-recetas' });
                const manual = jobs.find((job: any) => job.type === 'normal');
                expect((manual as any).lastRunAt).toBeTruthy();
                expect((manual as any).lastFinishedAt).toBeTruthy();
            } finally {
                await worker.stop();
            }
        });

        it('un fallo se registra y la recurrencia sigue programada', async () => {
            await repository.seedMissing();
            // Cada segundo para forzar una ejecución recurrente en el test.
            await repository.updateConfig('vencimiento-recetas', { cron: '* * * * * *' }, 'admin');
            const runner = jest.fn().mockRejectedValue(new Error('error recurrente'));
            const worker = new AgendaWorker({
                connectionOptions: {
                    uri: process.env.MONGODB_URI,
                    processEvery: 100,
                    logging: false,
                },
                runners: {
                    'sync-praxys-identifiers': jest.fn().mockResolvedValue(undefined),
                    'vencimiento-recetas': runner,
                    'actualizar-estados-dispensa': jest.fn().mockResolvedValue(undefined),
                },
            });

            try {
                await worker.start();
                const agenda = worker.getAgenda()!;
                await waitFor(() => runner.mock.calls.length >= 1, 6000);

                const { jobs } = await agenda.queryJobs({ name: 'vencimiento-recetas' });
                const recurring = jobs.find((job: any) => job.type === 'single') as any;
                expect(recurring).toBeDefined();
                expect(recurring.repeatInterval).toBe('* * * * * *');
                expect(recurring.failCount).toBeGreaterThanOrEqual(1);
                expect(recurring.failReason).toContain('error recurrente');
                expect(recurring.nextRunAt).toBeTruthy();
            } finally {
                await worker.stop();
            }
        });
    });
});
