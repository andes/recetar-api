import { prepareE2eDatabase } from './e2e/database';

async function main(): Promise<void> {
    const dbName = await prepareE2eDatabase({ reset: true });

    // eslint-disable-next-line no-console
    console.log(`Reset E2E completado: base "${dbName}" limpia y sembrada`);
}

main().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Error en reset:e2e:', error);
    process.exitCode = 1;
});
