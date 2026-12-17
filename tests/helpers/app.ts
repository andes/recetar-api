import express from 'express';
import { errorHandler } from '../../src/shared/middlewares/error-handler';
import routes from '../../src/routes/routes';
import jobsAdminRoutes from '../../src/modules/jobs-admin/jobs-admin.routes';

export function createApp(): express.Application {
    const app = express();
    app.use(express.json());
    app.use('/agenda', jobsAdminRoutes);
    app.use('/api', routes);
    app.use(errorHandler);
    return app;
}
