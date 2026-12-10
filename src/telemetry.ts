/**
 * Bootstrap de OpenTelemetry. Debe ser el primer import del entrypoint:
 * el SDK tiene que arrancar antes de cargar Express y Pino.
 *
 * `dotenv/config` va primero para que la telemetría lea `.env`: el bootstrap
 * corre antes que `config.ts` (que también hace `dotenv.config()`), y sin esto
 * las variables del archivo no estarían disponibles para el resource OTLP.
 * En test/prod las variables se pasan al proceso (PM2), así que `dotenv` solo
 * completa las que falten.
 */
import 'dotenv/config';
import { initLogger, initOtel, shutdownOtel } from '@andes/log';
import { resolveTelemetryConfig } from './telemetry.config';

const config = resolveTelemetryConfig();

if (config.missingServiceName) {
    process.emitWarning(
        '[recetar-api] SERVICE_NAME no definido: el resource OTLP quedará como "unknown".',
        'AndesLogOtelWarning'
    );
}

initOtel({
    serviceName: config.serviceName,
    instanceId: config.instanceId,
    environment: config.environment,
    endpoint: config.endpoint,
});

export const baseLogger = initLogger({ serviceName: config.serviceName });

export function shutdownTelemetry(): Promise<void> {
    return shutdownOtel();
}
