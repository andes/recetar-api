import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { AgendaAdminService } from '../../src/agenda/agenda-admin.service';
import { ValidationError } from '../../src/shared/errors';
import { waitFor } from '../helpers/wait';

jest.setTimeout(20000);

describe('AgendaAdminService', () => {
    let service: AgendaAdminService;
    let startSpy: jest.SpyInstance;

    beforeAll(async () => {
        await connectTestDB();
        const agendaModule = await import('agenda');
        startSpy = jest.spyOn(agendaModule.Agenda.prototype, 'start');
    });

    afterAll(async () => {
        startSpy.mockRestore();
        await disconnectTestDB();
    });

    beforeEach(async () => {
        await clearCollections();
        startSpy.mockClear();
        service = new AgendaAdminService({
            connectionOptions: {
                uri: process.env.MONGODB_URI,
                processEvery: 100,
                logging: false,
            },
        });
    });

    afterEach(async () => {
        if (service) {
            await service.close();
        }
    });

    it('inicializa y lista el catálogo sin arrancar el procesador de jobs', async () => {
        const configs = await service.listConfigs();

        expect(configs).toHaveLength(3);
        expect(configs.map(config => config.name)).toEqual(expect.arrayContaining([
            'sync-praxys-identifiers',
            'vencimiento-recetas',
            'actualizar-estados-dispensa',
        ]));
        expect(startSpy).not.toHaveBeenCalled();
        expect(service.isProcessorActive()).toBe(false);
    });

    it('permite actualizar configuración y persiste el cambio', async () => {
        const result = await service.updateConfig('vencimiento-recetas', { cron: '0 4 * * *' }, 'admin');
        expect(result.before.cron).toBe('0 3 * * *');
        expect(result.after.cron).toBe('0 4 * * *');
        expect(result.after.updatedBy).toBe('admin');

        const configs = await service.listConfigs();
        expect(configs.find(config => config.name === 'vencimiento-recetas')?.cron).toBe('0 4 * * *');
        expect(startSpy).not.toHaveBeenCalled();
    });

    it('rechaza cron inválido conservando la configuración', async () => {
        await expect(service.updateConfig('vencimiento-recetas', { cron: 'bad cron' }, 'admin'))
            .rejects.toBeInstanceOf(ValidationError);
        const configs = await service.listConfigs();
        expect(configs.find(config => config.name === 'vencimiento-recetas')?.cron).toBe('0 3 * * *');
    });

    it('runNow encola una ejecución manual sin iniciar worker', async () => {
        const result = await service.runNow('vencimiento-recetas');
        expect(result.name).toBe('vencimiento-recetas');
        expect(result.id).toBeTruthy();

        await new Promise(resolve => setTimeout(resolve, 250));
        const { jobs } = await service.getAgenda().queryJobs({ name: 'vencimiento-recetas' });
        expect(jobs).toHaveLength(1);
        expect((jobs[0] as any).lastRunAt).toBeFalsy();
        expect(startSpy).not.toHaveBeenCalled();
        expect(service.isProcessorActive()).toBe(false);

        await waitFor(async () => {
            const { jobs: current } = await service.getAgenda().queryJobs({ name: 'vencimiento-recetas' });
            return current.length === 1 && !current[0].lastRunAt;
        });
    });
});
