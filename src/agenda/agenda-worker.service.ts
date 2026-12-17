import type { Agenda as AgendaInstance, Job as AgendaJob } from 'agenda' with { 'resolution-mode': 'import' };
import { createAgendaConnection, AgendaConnection, AgendaConnectionOptions } from './agenda.factory';
import { JobConfigRepository } from './job-config.repository';
import { JOB_CATALOG, getJobDefinition } from './job-catalog';
import { syncAllSchedules } from './job-scheduler';
import { runPraxysSync } from './jobs/sync-praxys-identifiers';
import { runVencimientoRecetas } from './jobs/vencimiento-recetas';
import { runActualizarEstadosDispensa } from './jobs/actualizar-estados-dispensa';
import { Logger } from '../shared/logger/logger.interface';
import { devLogger } from '../shared/logger/dev-logger';

export type JobRunner = (job?: AgendaJob) => Promise<unknown> | unknown;

export const DEFAULT_JOB_RUNNERS: Record<string, JobRunner> = {
    'sync-praxys-identifiers': () => runPraxysSync(),
    'vencimiento-recetas': () => runVencimientoRecetas(),
    'actualizar-estados-dispensa': () => runActualizarEstadosDispensa(),
};

export interface AgendaWorkerOptions {
    connectionOptions?: AgendaConnectionOptions;
    repository?: JobConfigRepository;
    runners?: Record<string, JobRunner>;
    logger?: Logger;
}

export function createJobHandler(
    jobName: string,
    runner: JobRunner,
    repository: JobConfigRepository = new JobConfigRepository(),
    runningCounts: Map<string, number> = new Map(),
): (job?: AgendaJob) => Promise<void> {
    const definition = getJobDefinition(jobName);

    return async (job?: AgendaJob): Promise<void> => {
        const config = await repository.findByName(jobName);
        const enabled = config?.enabled ?? true;
        const timeoutMs = config?.timeoutMs ?? definition?.defaultTimeoutMs ?? 300000;
        const concurrency = config?.concurrency ?? definition?.defaultConcurrency ?? 1;
        const isManual = !!(job?.attrs?.data as { manual?: boolean } | undefined)?.manual;

        if (!enabled && !isManual) {
            return;
        }

        const running = runningCounts.get(jobName) ?? 0;
        if (running >= concurrency) {
            throw new Error(`Job ${jobName} ya está en ejecución (concurrency=${concurrency})`);
        }
        runningCounts.set(jobName, running + 1);

        let timer: NodeJS.Timeout | undefined;
        try {
            await new Promise<void>((resolve, reject) => {
                let settled = false;
                timer = setTimeout(() => {
                    if (!settled) {
                        settled = true;
                        reject(new Error(`Job ${jobName} excedió el timeout de ${timeoutMs}ms`));
                    }
                }, timeoutMs);
                timer.unref?.();

                Promise.resolve()
                    .then(() => runner(job))
                    .then(
                        () => {
                            if (!settled) {
                                settled = true;
                                if (timer) { clearTimeout(timer); }
                                resolve();
                            }
                        },
                        error => {
                            if (!settled) {
                                settled = true;
                                if (timer) { clearTimeout(timer); }
                                reject(error);
                            }
                        },
                    );
            });
        } finally {
            if (timer) { clearTimeout(timer); }
            const current = runningCounts.get(jobName) ?? 1;
            if (current <= 1) {
                runningCounts.delete(jobName);
            } else {
                runningCounts.set(jobName, current - 1);
            }
        }
    };
}

export class AgendaWorker {
    private readonly repository: JobConfigRepository;
    private readonly connectionOptions?: AgendaConnectionOptions;
    private readonly runners: Record<string, JobRunner>;
    private readonly logger: Logger;
    private connection?: AgendaConnection;
    private readonly runningCounts = new Map<string, number>();

    constructor(options: AgendaWorkerOptions = {}) {
        this.repository = options.repository ?? new JobConfigRepository();
        this.connectionOptions = options.connectionOptions;
        this.runners = options.runners ?? DEFAULT_JOB_RUNNERS;
        this.logger = options.logger ?? devLogger;
    }

    async start(): Promise<void> {
        if (this.connection) {
            return;
        }
        await this.repository.seedMissing();
        const configs = await this.repository.findAll();
        const connection = await createAgendaConnection({ ...this.connectionOptions });
        this.connection = connection;

        const configByName = new Map(configs.map(config => [config.name, config]));
        for (const definition of JOB_CATALOG) {
            const runner = this.runners[definition.name];
            if (!runner) {
                continue;
            }
            const config = configByName.get(definition.name);
            const handler = createJobHandler(
                definition.name,
                runner,
                this.repository,
                this.runningCounts,
            );
            connection.agenda.define(definition.name, handler, {
                concurrency: config?.concurrency ?? definition.defaultConcurrency,
                lockLifetime: Math.max((config?.timeoutMs ?? definition.defaultTimeoutMs) + 5000, 60000),
            });
        }

        await syncAllSchedules(connection.agenda, configs);
        await connection.agenda.start();
        this.logger.logInfo('Agenda worker iniciado', {
            jobs: JOB_CATALOG.map(def => def.name),
        });
    }

    getAgenda(): AgendaInstance | undefined {
        return this.connection?.agenda;
    }

    async stop(): Promise<void> {
        if (!this.connection) {
            return;
        }
        const connection = this.connection;
        this.connection = undefined;
        await connection.close();
    }
}
