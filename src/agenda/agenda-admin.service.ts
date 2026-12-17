import type { Agenda as AgendaInstance } from 'agenda' with { 'resolution-mode': 'import' };
import type { AgendashController as AgendashControllerType } from 'agendash' with { 'resolution-mode': 'import' };
import type { Router } from 'express';
import { createAgendaConnection, AgendaConnection, AgendaConnectionOptions } from './agenda.factory';
import { JobConfigRepository, JobConfigInput, PublicJobConfig } from './job-config.repository';
import { getJobDefinition } from './job-catalog';
import { MANUAL_JOB_DATA, syncRecurringSchedule } from './job-scheduler';
import { NotFoundError } from '../shared/errors';

export interface AgendaAdminServiceOptions {
    repository?: JobConfigRepository;
    connectionOptions?: AgendaConnectionOptions;
}

export interface UpdateConfigResult {
    before: PublicJobConfig;
    after: PublicJobConfig;
}

export class AgendaAdminService {
    private readonly repository: JobConfigRepository;
    private readonly connectionOptions?: AgendaConnectionOptions;
    private connection?: AgendaConnection;
    private controller?: AgendashControllerType;
    private agendashMiddleware?: Router;
    private initPromise?: Promise<void>;

    constructor(options: AgendaAdminServiceOptions = {}) {
        this.repository = options.repository ?? new JobConfigRepository();
        this.connectionOptions = options.connectionOptions;
    }

    async initialize(): Promise<void> {
        if (this.connection && this.controller && this.agendashMiddleware) {
            return;
        }
        if (this.initPromise) {
            return this.initPromise;
        }
        this.initPromise = (async () => {
            await this.repository.seedMissing();
            const connection = await createAgendaConnection({ ...this.connectionOptions });
            await connection.agenda.ready;
            const { AgendashController, createExpressMiddleware } = await import('agendash');
            this.connection = connection;
            this.controller = new AgendashController(connection.agenda);
            this.agendashMiddleware = createExpressMiddleware(connection.agenda);
        })().catch(error => {
            this.initPromise = undefined;
            throw error;
        });
        return this.initPromise;
    }

    getAgenda(): AgendaInstance {
        if (!this.connection) {
            throw new Error('AgendaAdminService no está inicializado');
        }
        return this.connection.agenda;
    }

    getController(): AgendashControllerType {
        if (!this.controller) {
            throw new Error('AgendaAdminService no está inicializado');
        }
        return this.controller;
    }

    getAgendashMiddleware(): Router {
        if (!this.agendashMiddleware) {
            throw new Error('AgendaAdminService no está inicializado');
        }
        return this.agendashMiddleware;
    }

    isProcessorActive(): boolean {
        return this.connection?.agenda.isActiveJobProcessor() ?? false;
    }

    async listConfigs(): Promise<PublicJobConfig[]> {
        await this.initialize();
        await this.repository.seedMissing();
        return this.repository.listPublic();
    }

    async updateConfig(name: string, input: JobConfigInput, updatedBy?: string): Promise<UpdateConfigResult> {
        await this.initialize();
        await this.repository.seedMissing();
        if (!getJobDefinition(name)) {
            throw new NotFoundError('errors.notFound.default');
        }
        const current = await this.repository.findByName(name);
        if (!current) {
            throw new NotFoundError('errors.notFound.default');
        }
        const before = this.repository.toPublic(current);
        const updated = await this.repository.updateConfig(name, input, updatedBy);
        await syncRecurringSchedule(this.getAgenda(), updated);
        const after = this.repository.toPublic(updated);
        return { before, after };
    }

    async runNow(name: string): Promise<{ id?: string; name: string; type?: string; nextRunAt?: Date | null }> {
        await this.initialize();
        if (!getJobDefinition(name)) {
            throw new NotFoundError('errors.notFound.default');
        }
        const job = await this.getAgenda().now(name, { ...MANUAL_JOB_DATA });
        return {
            id: job.attrs._id ? String(job.attrs._id) : undefined,
            name,
            type: job.attrs.type,
            nextRunAt: job.attrs.nextRunAt,
        };
    }

    async close(): Promise<void> {
        if (this.initPromise) {
            try {
                await this.initPromise;
            } catch {
                // Si falló la inicialización no hay conexión que cerrar.
            }
        }
        if (this.connection) {
            const connection = this.connection;
            this.connection = undefined;
            this.controller = undefined;
            this.agendashMiddleware = undefined;
            this.initPromise = undefined;
            await connection.close();
        }
    }
}

export const agendaAdminService = new AgendaAdminService();
