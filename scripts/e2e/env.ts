import path from 'node:path';
import dotenv from 'dotenv';
import { getDatabaseName, isE2eDatabaseName } from '../../src/shared/utils/database-name';

export function loadE2eEnv(): string {
    const envFile = process.env.E2E_ENV_FILE
        || process.env.ENV_FILE
        || path.resolve(__dirname, '..', '..', '.env.e2e');
    const result = dotenv.config({ path: envFile, override: true });

    if (result.error) {
        throw new Error(
            `No se pudo cargar ${envFile}. Copiá .env.e2e.example a .env.e2e y completá los valores.`,
        );
    }

    process.env.ENV_FILE = envFile;
    return envFile;
}

export function getMongoUri(): string {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        throw new Error('Falta MONGODB_URI en .env.e2e');
    }
    return uri;
}

export function assertE2eDatabase(uri: string): string {
    const dbName = getDatabaseName(uri);
    if (!isE2eDatabaseName(dbName)) {
        throw new Error(
            `La base "${dbName}" no termina en _e2e. Abortando para no tocar datos reales.`,
        );
    }
    return dbName;
}
