import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { JobConfigRepository } from '../../src/agenda/job-config.repository';
import AgendaJobConfig from '../../src/agenda/job-config.model';
import { ValidationError } from '../../src/shared/errors';

jest.setTimeout(15000);

describe('JobConfigRepository', () => {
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

    it('seed crea los 3 jobs faltantes con sus defaults', async () => {
        await repository.seedMissing();

        const configs = await repository.findAll();
        expect(configs).toHaveLength(3);
        const byName = new Map(configs.map(config => [config.name, config]));
        expect(byName.get('sync-praxys-identifiers')?.cron).toBe('*/15 * * * *');
        expect(byName.get('vencimiento-recetas')?.cron).toBe('0 3 * * *');
        expect(byName.get('actualizar-estados-dispensa')?.cron).toBe('0 */2 * * *');
        for (const config of configs) {
            expect(config.enabled).toBe(true);
            expect(config.concurrency).toBe(1);
            expect(config.timeoutMs).toBeGreaterThan(0);
            expect(config.timezone).toBeTruthy();
        }
    });

    it('seed no pisa configuración existente', async () => {
        await repository.seedMissing();
        await repository.updateConfig('vencimiento-recetas', {
            cron: '0 4 * * *',
            enabled: false,
            concurrency: 2,
            timeoutMs: 120000,
        }, 'admin');

        await repository.seedMissing();

        const saved = await repository.findByName('vencimiento-recetas');
        expect(saved?.cron).toBe('0 4 * * *');
        expect(saved?.enabled).toBe(false);
        expect(saved?.concurrency).toBe(2);
        expect(saved?.timeoutMs).toBe(120000);
        expect(saved?.updatedBy).toBe('admin');
        expect(await AgendaJobConfig.countDocuments()).toBe(3);
    });

    it('rechaza cron inválido y conserva la configuración anterior', async () => {
        await repository.seedMissing();
        const before = await repository.findByName('vencimiento-recetas');

        await expect(repository.updateConfig('vencimiento-recetas', { cron: 'esto no es cron' }))
            .rejects.toBeInstanceOf(ValidationError);

        const after = await repository.findByName('vencimiento-recetas');
        expect(after?.cron).toBe(before?.cron);
        expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
    });

    it('rechaza zona horaria inválida y valores no positivos', async () => {
        await repository.seedMissing();

        await expect(repository.updateConfig('vencimiento-recetas', { timezone: 'Zona/Inventada' }))
            .rejects.toBeInstanceOf(ValidationError);
        await expect(repository.updateConfig('vencimiento-recetas', { timeoutMs: 0 }))
            .rejects.toBeInstanceOf(ValidationError);
        await expect(repository.updateConfig('vencimiento-recetas', { concurrency: 0 }))
            .rejects.toBeInstanceOf(ValidationError);
        await expect(repository.updateConfig('job-inexistente', { cron: '0 4 * * *' }))
            .rejects.toThrow();
    });
});
