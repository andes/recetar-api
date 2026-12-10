import './telemetry';
import express from 'express';
import cors from 'cors';
import type { Server as HttpServer } from 'http';
import { httpMiddleware, createLogger, wideEventMiddleware } from '@andes/log';
import { errorHandler } from './shared/middlewares/error-handler';
import { env } from './config/config';
import { isDev } from './shared/logger/dev-logger';
import { buildOpenApiSpec } from './config/openapi';
import { initializeMongo } from './database/dbconfig';
import { gracefulShutdown as closeGracefully } from './shared/shutdown';
import { shutdownTelemetry } from './telemetry';
import { requestContextMiddleware } from './shared/context/request-context';
import routes from './routes/routes';

const apiSpec = buildOpenApiSpec();

class Server {
    protected app: express.Application;
    private httpServer?: HttpServer;

    constructor() {
        this.app = express();
    }

    private getApiPrefix(): string {
        return process.env.API_URI_PREFIX || process.env.API_URI_PRFIX || env.API_URI_PREFIX;
    }

    async config() {
        await initializeMongo();
        this.app.set('port', process.env.PORT || 4000);

        this.app.use(httpMiddleware());
        this.app.use(wideEventMiddleware(createLogger('wide-event')));
        this.app.use(requestContextMiddleware);
        this.app.use(express.json());
        this.app.use(cors());

        const trustProxy = process.env.TRUST_PROXY;
        if (trustProxy) {
            const hops = parseInt(trustProxy, 10);
            const value = trustProxy === 'true'
                ? true
                : trustProxy === 'false'
                    ? false
                    : Number.isNaN(hops) ? trustProxy : hops;
            this.app.set('trust proxy', value);
        }

        this.app.set('etag', false);

        const { apiReference } = await import('@scalar/express-api-reference');
        this.app.use('/api-docs', apiReference({
            spec: { content: apiSpec },
            metaData: { title: 'RecetAR API - Documentación' },
        }));
        this.app.use(this.getApiPrefix(), routes);

        this.app.use(errorHandler);
        this.app.use((_req, res) => {
            res.status(404).json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
        });
    }

    async start() {
        await this.config();
        this.httpServer = this.app.listen(this.app.get('port'), () => {
            if (!isDev()) { return; }
            // eslint-disable-next-line no-console
            console.log(`API Server running on port ${this.app.get('port')}`);
            // eslint-disable-next-line no-console
            console.log(`API disponible en: http://localhost:${this.app.get('port')}${this.getApiPrefix()}`);
            // eslint-disable-next-line no-console
            console.log(`Documentación API: http://localhost:${this.app.get('port')}/api-docs`);
        });
    }

    async gracefulShutdown() {
        if (isDev()) {
            // eslint-disable-next-line no-console
            console.log('Cerrando servidor API...');
        }
        await closeGracefully({
            server: this.httpServer,
            shutdown: shutdownTelemetry,
        });
        process.exit(0);
    }
}

const server = new Server();

process.on('SIGTERM', () => server.gracefulShutdown());
process.on('SIGINT', () => server.gracefulShutdown());

server.start().catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
});
