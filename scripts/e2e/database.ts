import mongoose from 'mongoose';
import { assertE2eDatabase, getMongoUri, loadE2eEnv } from './env';

export interface PrepareE2eDatabaseOptions {
    reset: boolean;
}

async function dropE2eCollections(connection: mongoose.Connection): Promise<void> {
    const db = connection.db;
    if (!db) {
        throw new Error('No hay conexión activa a MongoDB');
    }

    try {
        const collections = await db.listCollections().toArray();

        for (const collection of collections) {
            try {
                await db.dropCollection(collection.name);
            } catch (error) {
                // NamespaceNotFound: otro proceso ya la borró.
                if ((error as { code?: number }).code !== 26) {
                    throw error;
                }
            }
        }
    } catch (error) {
        if ((error as { code?: number }).code === 13) {
            throw new Error(
                'El usuario de Mongo no tiene readWrite sobre la base E2E. ' +
                'Pedí a un admin que ejecute db.grantRolesToUser("<usuario>", ' +
                '[{ role: "readWrite", db: "recetar_e2e" }])',
            );
        }
        throw error;
    }
}

export async function prepareE2eDatabase(options: PrepareE2eDatabaseOptions): Promise<string> {
    loadE2eEnv();
    const dbName = assertE2eDatabase(getMongoUri());

    // Se cargan después de .env.e2e para que config use la URI correcta.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { initializeMongo } = require('../../src/database/dbconfig') as {
        initializeMongo: () => Promise<void>;
    };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { seedE2e } = require('./seed') as { seedE2e: () => Promise<void> };

    try {
        await initializeMongo();

        if (options.reset) {
            await dropE2eCollections(mongoose.connection);
        }

        await seedE2e();
        return dbName;
    } finally {
        await mongoose.disconnect().catch(() => undefined);
    }
}
