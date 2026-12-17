import type { Agenda as AgendaInstance } from 'agenda' with { 'resolution-mode': 'import' };
import type { IAgendaJobConfig } from './job-config.model';

export const RECURRING_JOB_DATA = { recurring: true, manual: false };
export const MANUAL_JOB_DATA = { manual: true };

interface JobLike {
    _id?: unknown;
    type?: string;
    repeatInterval?: string | number;
    repeatAt?: string;
    [key: string]: unknown;
}

function isRecurringJob(job: JobLike): boolean {
    return job.type === 'single' || !!job.repeatInterval || !!job.repeatAt;
}

async function removeRecurringJobs(agenda: AgendaInstance, name: string, keepJobId?: string): Promise<number> {
    const { jobs } = await agenda.queryJobs({ name });
    const recurring = (jobs as unknown as JobLike[]).filter(job =>
        isRecurringJob(job) && (!keepJobId || String(job._id) !== keepJobId),
    );
    const ids = recurring.map(job => job._id).filter((id): id is string => !!id);
    if (ids.length === 0) {
        return 0;
    }
    return agenda.cancel({ ids: ids.map(id => String(id)) });
}

/**
 * Sincroniza la definición recurrente de un job en Agenda según su configuración
 * persistida. Nunca elimina ejecuciones manuales/históricas (type normal).
 */
export async function syncRecurringSchedule(agenda: AgendaInstance, config: IAgendaJobConfig) {
    if (!config.enabled) {
        await removeRecurringJobs(agenda, config.name);
        return null;
    }

    const job = await agenda.every(config.cron, config.name, { ...RECURRING_JOB_DATA }, {
        timezone: config.timezone,
    });
    await removeRecurringJobs(agenda, config.name, String(job.attrs._id));
    return job;
}

export async function syncAllSchedules(agenda: AgendaInstance, configs: IAgendaJobConfig[]): Promise<void> {
    for (const config of configs) {
        await syncRecurringSchedule(agenda, config);
    }
}
