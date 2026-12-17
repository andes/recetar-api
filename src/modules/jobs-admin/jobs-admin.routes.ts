import { Router, Request, Response, NextFunction } from 'express';
import express from 'express';
import { validate } from '../../shared/middlewares/validate.middleware';
import { requirePermission } from '../../shared/middlewares/permission.middleware';
import { loginSchema } from '../auth/auth.dto';
import { jobsAdminController } from './index';
import { agendaAdminService } from '../../agenda/agenda-admin.service';
import { checkAgendaSession, validateCsrf } from './jobs-admin.session';
import { checkLoginRateLimit } from './jobs-admin.rate-limit';

const router = Router();

router.use(express.json());
router.use(express.urlencoded({ extended: false }));

router.get('/login', jobsAdminController.showLogin);
router.post(
    '/auth/login',
    checkLoginRateLimit,
    validate(loginSchema),
    jobsAdminController.login,
);

router.post('/auth/logout', checkAgendaSession, validateCsrf, jobsAdminController.logout);

router.use(checkAgendaSession);
router.use(validateCsrf);
router.use(requirePermission('read:any', 'job'));

router.get('/api/config', jobsAdminController.listConfigs);
router.put(
    '/api/config/:name',
    requirePermission('update:any', 'job'),
    jobsAdminController.updateConfig,
);
router.post(
    '/api/jobs/run-now',
    requirePermission('create:any', 'job'),
    jobsAdminController.runNow,
);

router.get('/api', jobsAdminController.getJobs);
router.get('/api/stats', jobsAdminController.getStats);
router.get('/api/logs', jobsAdminController.getLogs);
router.post(
    '/api/jobs/create',
    requirePermission('create:any', 'job'),
    jobsAdminController.createJob,
);
router.post(
    '/api/jobs/requeue',
    requirePermission('create:any', 'job'),
    jobsAdminController.requeueJobs,
);
router.post(
    '/api/jobs/retry',
    requirePermission('update:any', 'job'),
    jobsAdminController.retryJobs,
);
router.post(
    '/api/jobs/delete',
    requirePermission('delete:any', 'job'),
    jobsAdminController.deleteJobs,
);
router.post(
    '/api/jobs/pause',
    requirePermission('update:any', 'job'),
    jobsAdminController.pauseJobs,
);
router.post(
    '/api/jobs/resume',
    requirePermission('update:any', 'job'),
    jobsAdminController.resumeJobs,
);

router.get('/', (req: Request, res: Response, next: NextFunction) => {
    const path = (req.originalUrl || req.url).split('?')[0];
    if (!path.endsWith('/')) {
        res.redirect(302, '/agenda/');
        return;
    }
    next();
});

router.use((req: Request, res: Response, next: NextFunction) => {
    agendaAdminService.initialize()
        .then(() => {
            const middleware = agendaAdminService.getAgendashMiddleware();
            middleware(req, res, next);
        })
        .catch(next);
});

export default router;
