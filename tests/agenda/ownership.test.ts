import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { AgendaAdminService } from '../../src/agenda/agenda-admin.service';
import { AgendaWorker } from '../../src/agenda/agenda-worker.service';
import { waitFor } from '../helpers/wait';

jest.setTimeout(30000);

describe('Ownership único API vs worker', () => {
    beforeAll(async () => {
        await connectTestDB();
    });

    afterAll(async () => {
        await disconnectTestDB();
    });

    beforeEach(async () => {
        await clearCollections();
    });

    it('la API no ejecuta jobs y el worker dedicado ejecuta una sola vez', async () => {
        const service = new AgendaAdminService({
            connectionOptions: {
                uri: process.env.MONGODB_URI,
                processEvery: 100,
                logging: false,
            },
        });

        await service.runNow('vencimiento-recetas');
        await new Promise(resolve => setTimeout(resolve, 350));

        const { jobs: afterApi } = await service.getAgenda().queryJobs({ name: 'vencimiento-recetas' });
        expect(afterApi).toHaveLength(1);
        expect((afterApi[0] as any).lastRunAt).toBeFalsy();
        expect((afterApi[0] as any).lastFinishedAt).toBeFalsy();
        expect(service.isProcessorActive()).toBe(false);
        await service.close();

        const runner = jest.fn().mockImplementation(async () => {
            await new Promise(resolve => setTimeout(resolve, 100));
        });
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
            await waitFor(() => runner.mock.calls.length === 1);
            await new Promise(resolve => setTimeout(resolve, 350));

            expect(runner).toHaveBeenCalledTimes(1);
            const agenda = worker.getAgenda()!;
            const { jobs } = await agenda.queryJobs({ name: 'vencimiento-recetas' });
            const manual = jobs.find((job: any) => job.type === 'normal');
            expect((manual as any).lastFinishedAt).toBeTruthy();
        } finally {
            await worker.stop();
        }
    });
});
