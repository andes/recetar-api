import mongoose from 'mongoose';
import { env } from '../config/config';
import { isDev } from '../shared/logger/dev-logger';
import { getDatabaseName, isE2eDatabaseName } from '../shared/utils/database-name';

const validateE2eTarget = (uri: string): void => {
    if (process.env.E2E_MODE !== '1') {
        return;
    }

    if (process.env.NODE_ENV === 'production') {
        throw new Error('E2E_MODE=1 no está permitido con NODE_ENV=production');
    }

    const dbName = getDatabaseName(uri);
    if (!isE2eDatabaseName(dbName)) {
        throw new Error(
            `E2E_MODE=1 pero la base configurada es "${dbName}". Se esperaba una base *_e2e.`,
        );
    }
};

export const initializeMongo = async (): Promise<void> => {
    const MONGO_URI = process.env.MONGODB_URI || env.MONGODB_CONNECTION;
    validateE2eTarget(MONGO_URI);
    try {
        await mongoose.connect(MONGO_URI, {
            useNewUrlParser: true,
            useCreateIndex: true,
            useUnifiedTopology: true,
            useFindAndModify: false,
        } as any);
        if (process.env.E2E_MODE === '1') {
            const dbName = mongoose.connection.name;
            if (!isE2eDatabaseName(dbName)) {
                await mongoose.disconnect();
                throw new Error(
                    `E2E_MODE=1 pero la base conectada es "${dbName}". Se esperaba una base *_e2e.`,
                );
            }
        }
        if (isDev()) {
            // eslint-disable-next-line no-console
            console.log('DB is connected');
        }
    } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Error connecting to MongoDB:', error);
        throw error;
    }
};
