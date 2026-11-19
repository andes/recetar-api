import fs from 'node:fs';
import path from 'node:path';

const envFile = process.env.ENV_FILE || path.resolve(__dirname, '..', '.env.e2e');

if (!fs.existsSync(envFile)) {
    throw new Error(
        `No existe ${envFile}. Copiá .env.e2e.example a .env.e2e y completá los valores.`,
    );
}

process.env.ENV_FILE = envFile;
process.env.NODE_ENV = process.env.NODE_ENV || 'development';

async function main(): Promise<void> {
    // Carga .env.e2e con override para que el shell no pise MONGODB_URI.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { loadE2eEnv } = require('./e2e/env') as { loadE2eEnv: () => string };
    loadE2eEnv();
    // `dev:e2e` siempre debe activar el guard de base *_e2e.
    process.env.E2E_MODE = '1';

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { prepareE2eDatabase } = require('./e2e/database') as {
        prepareE2eDatabase: (options: { reset: boolean }) => Promise<string>;
    };
    const dbName = await prepareE2eDatabase({ reset: true });
    process.env.E2E_MODE = '1';

    // eslint-disable-next-line no-console
    console.log(`Base E2E preparada: "${dbName}" limpia y sembrada`);

    // Debe cargarse después de preparar la base para que el server conecte.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('../src/server');
}

main().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Error en dev:e2e:', error);
    process.exitCode = 1;
});
