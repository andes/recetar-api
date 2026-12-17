import { env } from '../config/config';

export interface JobDefinition {
    name: string;
    action: string;
    description: string;
    defaultCron: string;
    defaultTimezone: string;
    defaultTimeoutMs: number;
    defaultConcurrency: number;
    supportsTimeout: boolean;
    supportsConcurrency: boolean;
}

export const JOB_CATALOG: JobDefinition[] = [
    {
        name: 'sync-praxys-identifiers',
        action: 'sync-praxys-identifiers',
        description: 'Sincroniza identificadores de recetas pendientes con Praxys',
        defaultCron: '*/15 * * * *',
        defaultTimezone: env.AGENDA_TIMEZONE,
        defaultTimeoutMs: 300000,
        defaultConcurrency: 1,
        supportsTimeout: true,
        supportsConcurrency: true,
    },
    {
        name: 'vencimiento-recetas',
        action: 'vencimiento-recetas',
        description: 'Actualiza recetas pendientes y marca recetas vencidas',
        defaultCron: '0 3 * * *',
        defaultTimezone: env.AGENDA_TIMEZONE,
        defaultTimeoutMs: 300000,
        defaultConcurrency: 1,
        supportsTimeout: true,
        supportsConcurrency: true,
    },
    {
        name: 'actualizar-estados-dispensa',
        action: 'actualizar-estados-dispensa',
        description: 'Reconcilia recetas con dispensa parcial completa',
        defaultCron: '0 */2 * * *',
        defaultTimezone: env.AGENDA_TIMEZONE,
        defaultTimeoutMs: 300000,
        defaultConcurrency: 1,
        supportsTimeout: true,
        supportsConcurrency: true,
    },
];

export function getJobDefinition(name: string): JobDefinition | undefined {
    return JOB_CATALOG.find(def => def.name === name);
}

export function isKnownJob(name: string): boolean {
    return !!getJobDefinition(name);
}
