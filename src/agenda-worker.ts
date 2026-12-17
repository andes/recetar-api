import mongoose from 'mongoose';
import './config/config';
import { initializeMongo } from './database/dbconfig';
import { AgendaWorker } from './agenda/agenda-worker.service';
import { isDev } from './shared/logger/dev-logger';

const worker = new AgendaWorker();

async function startWorker(): Promise<void> {
    await initializeMongo();
    await worker.start();
    if (isDev()) {
        // eslint-disable-next-line no-console
        console.log('Agenda worker running (proceso dedicado de ejecución de jobs)');
    }
}

async function gracefulShutdown(): Promise<void> {
    if (isDev()) {
        // eslint-disable-next-line no-console
        console.log('Cerrando Agenda worker...');
    }
    await worker.stop();
    await mongoose.disconnect();
    process.exit(0);
}

process.on('SIGTERM', () => { void gracefulShutdown(); });
process.on('SIGINT', () => { void gracefulShutdown(); });

startWorker().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Error starting Agenda worker:', error);
    process.exit(1);
});
