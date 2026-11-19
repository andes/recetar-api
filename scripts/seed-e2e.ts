import { prepareE2eDatabase } from './e2e/database';

async function main(): Promise<void> {
    const dbName = await prepareE2eDatabase({ reset: false });

    // eslint-disable-next-line no-console
    console.log(`Seed E2E completado en la base "${dbName}"`);
}

main().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Error en seed:e2e:', error);
    process.exitCode = 1;
});
