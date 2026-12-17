import { CronExpressionParser } from 'cron-parser';
import AgendaJobConfig, { IAgendaJobConfig } from './job-config.model';
import { JOB_CATALOG, JobDefinition, getJobDefinition } from './job-catalog';
import { ValidationError, NotFoundError } from '../shared/errors';
import { sanitizeJobData } from '../modules/jobs-admin/jobs-admin.sanitize';

export interface JobConfigInput {
    enabled?: boolean;
    cron?: string;
    timezone?: string;
    timeoutMs?: number;
    concurrency?: number;
}

export interface PublicJobConfig {
    name: string;
    action: string;
    description: string;
    enabled: boolean;
    cron: string;
    timezone: string;
    timeoutMs: number;
    concurrency: number;
    supportsTimeout: boolean;
    supportsConcurrency: boolean;
    defaults: {
        cron: string;
        timezone: string;
        timeoutMs: number;
        concurrency: number;
    };
    updatedBy?: string;
    updatedAt?: Date;
}

export function validateJobConfig(input: {
    cron: string;
    timezone: string;
    timeoutMs: number;
    concurrency: number;
}): void {
    const details: Array<{ field: string; message: string }> = [];

    if (!input.cron || typeof input.cron !== 'string') {
        details.push({ field: 'cron', message: 'El cron es requerido' });
    }
    if (!input.timezone || typeof input.timezone !== 'string') {
        details.push({ field: 'timezone', message: 'La zona horaria es requerida' });
    } else {
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: input.timezone });
        } catch {
            details.push({ field: 'timezone', message: 'Zona horaria inválida' });
        }
    }

    if (details.length === 0) {
        try {
            CronExpressionParser.parse(input.cron, { tz: input.timezone });
        } catch {
            details.push({ field: 'cron', message: 'Expresión cron inválida' });
        }
    }

    if (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1) {
        details.push({ field: 'timeoutMs', message: 'timeoutMs debe ser un entero positivo' });
    }
    if (!Number.isInteger(input.concurrency) || input.concurrency < 1) {
        details.push({ field: 'concurrency', message: 'concurrency debe ser un entero positivo' });
    }

    if (details.length > 0) {
        throw new ValidationError('errors.validation.default', details);
    }
}

function definitionDefaults(definition: JobDefinition) {
    return {
        enabled: true,
        cron: definition.defaultCron,
        timezone: definition.defaultTimezone,
        timeoutMs: definition.defaultTimeoutMs,
        concurrency: definition.defaultConcurrency,
    };
}

export class JobConfigRepository {
    async seedMissing(): Promise<void> {
        if (JOB_CATALOG.length === 0) {
            return;
        }
        const now = new Date();
        await AgendaJobConfig.bulkWrite(JOB_CATALOG.map(definition => ({
            updateOne: {
                filter: { name: definition.name },
                update: {
                    $setOnInsert: {
                        name: definition.name,
                        ...definitionDefaults(definition),
                        createdAt: now,
                        updatedAt: now,
                    },
                },
                upsert: true,
            },
        })));
    }

    async findAll(): Promise<IAgendaJobConfig[]> {
        return AgendaJobConfig.find({}).sort({ name: 1 }).exec();
    }

    async findByName(name: string): Promise<IAgendaJobConfig | null> {
        return AgendaJobConfig.findOne({ name }).exec();
    }

    async updateConfig(name: string, input: JobConfigInput, updatedBy?: string): Promise<IAgendaJobConfig> {
        const definition = getJobDefinition(name);
        if (!definition) {
            throw new NotFoundError('errors.notFound.default');
        }

        const current = await AgendaJobConfig.findOne({ name }).exec();
        if (!current) {
            throw new NotFoundError('errors.notFound.default');
        }

        const next = {
            enabled: input.enabled ?? current.enabled,
            cron: input.cron ?? current.cron,
            timezone: input.timezone ?? current.timezone,
            timeoutMs: input.timeoutMs ?? current.timeoutMs,
            concurrency: input.concurrency ?? current.concurrency,
        };
        validateJobConfig(next);

        const updated = await AgendaJobConfig.findOneAndUpdate(
            { name },
            {
                $set: {
                    ...next,
                    ...(updatedBy !== undefined ? { updatedBy } : {}),
                    updatedAt: new Date(),
                },
            },
            { new: true, runValidators: true },
        ).exec();
        if (!updated) {
            throw new NotFoundError('errors.notFound.default');
        }
        return updated;
    }

    toPublic(config: IAgendaJobConfig): PublicJobConfig {
        const definition = getJobDefinition(config.name);
        const defaults = definition ? definitionDefaults(definition) : {
            enabled: true,
            cron: config.cron,
            timezone: config.timezone,
            timeoutMs: config.timeoutMs,
            concurrency: config.concurrency,
        };
        return {
            name: config.name,
            action: definition?.action || config.name,
            description: definition?.description || '',
            enabled: config.enabled,
            cron: config.cron,
            timezone: config.timezone,
            timeoutMs: config.timeoutMs,
            concurrency: config.concurrency,
            supportsTimeout: definition?.supportsTimeout ?? true,
            supportsConcurrency: definition?.supportsConcurrency ?? true,
            defaults: {
                cron: defaults.cron,
                timezone: defaults.timezone,
                timeoutMs: defaults.timeoutMs,
                concurrency: defaults.concurrency,
            },
            updatedBy: config.updatedBy,
            updatedAt: config.updatedAt,
        };
    }

    async listPublic(): Promise<PublicJobConfig[]> {
        const configs = await this.findAll();
        return configs
            .filter(config => !!getJobDefinition(config.name))
            .map(config => this.toPublic(config));
    }

    sanitizeConfig(config: PublicJobConfig | IAgendaJobConfig): unknown {
        return sanitizeJobData(config);
    }
}
