import type { Agenda as AgendaInstance } from 'agenda' with { 'resolution-mode': 'import' };
import type { MongoBackend as MongoBackendInstance } from '@agendajs/mongo-backend' with { 'resolution-mode': 'import' };
import { env } from '../config/config';

export interface AgendaConnectionOptions {
    uri?: string;
    collection?: string;
    processEvery?: string | number;
    maxConcurrency?: number;
    defaultConcurrency?: number;
    defaultLockLifetime?: number;
    logging?: boolean;
}

export interface AgendaConnection {
    agenda: AgendaInstance;
    backend: MongoBackendInstance;
    close: () => Promise<void>;
}

export async function createAgendaConnection(options: AgendaConnectionOptions = {}): Promise<AgendaConnection> {
    const [{ Agenda }, { MongoBackend }] = await Promise.all([
        import('agenda'),
        import('@agendajs/mongo-backend'),
    ]);

    const uri = options.uri || process.env.MONGODB_URI || env.MONGODB_CONNECTION;
    const backend = new MongoBackend({
        address: uri,
        collection: options.collection || 'agendaJobs',
    });

    const agenda = new Agenda({
        backend,
        name: 'recetar-api',
        processEvery: options.processEvery ?? '30 seconds',
        maxConcurrency: options.maxConcurrency ?? 20,
        defaultConcurrency: options.defaultConcurrency ?? 5,
        defaultLockLifetime: options.defaultLockLifetime ?? 10000,
        logging: options.logging ?? true,
    });

    return {
        agenda,
        backend,
        close: async () => {
            if (agenda.isActiveJobProcessor()) {
                await agenda.stop();
            } else {
                await backend.disconnect();
            }
        },
    };
}
