import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../shared/api-response';
import { AuthService } from '../auth/auth.service';
import { LoginDTO } from '../auth/auth.dto';
import { AgendaAdminService } from '../../agenda/agenda-admin.service';
import { JobConfigInput } from '../../agenda/job-config.repository';
import { Logger } from '../../shared/logger/logger.interface';
import { safeRecordAudit, AuditEvent } from '../../shared/audit';
import { ValidationError } from '../../shared/errors';
import { sanitizeAgendashJobsResponse, sanitizeJobData } from './jobs-admin.sanitize';
import {
    AGENDA_SESSION_COOKIE,
    sessionCookieOptions,
    getTokenLifetimeMs,
    getCookie,
    revokeAgendaToken,
} from './jobs-admin.session';
import {
    recordLoginFailure,
    resetLoginAttempts,
} from './jobs-admin.rate-limit';

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Administración de Jobs - RecetAR</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f4f6f8; color: #1f2933; margin: 0; }
    main { max-width: 360px; margin: 12vh auto; background: #fff; padding: 28px; border-radius: 10px; box-shadow: 0 4px 16px rgba(0,0,0,.08); }
    h1 { font-size: 1.3rem; margin: 0 0 18px; }
    label { display: block; font-size: .9rem; margin: 12px 0 4px; }
    input { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #cbd2d9; border-radius: 6px; font-size: 1rem; }
    button { margin-top: 18px; width: 100%; padding: 10px; border: 0; border-radius: 6px; background: #1f6feb; color: #fff; font-size: 1rem; cursor: pointer; }
    .error { background: #ffebe9; color: #a40e26; padding: 8px 10px; border-radius: 6px; margin-bottom: 12px; font-size: .9rem; }
  </style>
</head>
<body>
  <main>
    <h1>Administración de Jobs</h1>
    <p id="error" class="error" style="display:none">Credenciales inválidas o sesión no permitida.</p>
    <form method="post" action="/agenda/auth/login">
      <label for="identifier">Usuario o email</label>
      <input id="identifier" name="identifier" autocomplete="username" required />
      <label for="password">Contraseña</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required />
      <button type="submit">Ingresar</button>
    </form>
  </main>
  <script>
    if (new URLSearchParams(window.location.search).get('error')) {
      document.getElementById('error').style.display = 'block';
    }
  </script>
</body>
</html>`;

function isFormPost(req: Request): boolean {
    const contentType = req.headers['content-type'] || '';
    const accept = req.headers.accept || '';
    return contentType.includes('application/x-www-form-urlencoded') && accept.includes('text/html');
}

function getActor(req: Request) {
    const user = req.user as any;
    return {
        id: user?._id ? String(user._id) : user?.id ? String(user.id) : undefined,
        username: user?.username,
        roles: user?.roleNames || [],
    };
}

function buildAuditEvent(
    req: Request,
    action: string,
    result: 'success' | 'failure',
    entityId: string | undefined,
    data?: Record<string, unknown>,
    reason?: string,
): AuditEvent {
    return {
        action,
        entity: 'job',
        entityId,
        actor: getActor(req),
        ip: req.ip,
        result,
        ...(reason ? { reason } : {}),
        ...(data ? { data: sanitizeJobData(data) as Record<string, unknown> } : {}),
    };
}

export class JobsAdminController {
    constructor(
        private readonly agendaAdminService: AgendaAdminService,
        private readonly authService: AuthService,
        private readonly logger: Logger,
    ) {}

    showLogin = (_req: Request, res: Response): void => {
        res.type('html').send(LOGIN_HTML);
    };

    login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const formPost = isFormPost(req);
        try {
            const result = await this.authService.login(req.body as LoginDTO);
            resetLoginAttempts(req);
            res.cookie(AGENDA_SESSION_COOKIE, result.jwt, sessionCookieOptions(getTokenLifetimeMs()));
            if (formPost) {
                res.redirect(302, '/agenda/');
                return;
            }
            res.status(200).json(ApiResponse.success({ authenticated: true }));
        } catch (error) {
            recordLoginFailure(req);
            if (formPost) {
                res.redirect(302, '/agenda/login?error=1');
                return;
            }
            next(error);
        }
    };

    logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            revokeAgendaToken(getCookie(req, AGENDA_SESSION_COOKIE));
            const options = sessionCookieOptions();
            delete options.maxAge;
            res.clearCookie(AGENDA_SESSION_COOKIE, options);
            res.status(200).json(ApiResponse.success({ message: 'Sesión cerrada' }));
        } catch (error) {
            next(error);
        }
    };

    listConfigs = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const configs = await this.agendaAdminService.listConfigs();
            res.status(200).json(ApiResponse.success(configs));
        } catch (error) {
            next(error);
        }
    };

    updateConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const name = req.params.name;
        try {
            if (req.body && typeof req.body.enabled !== 'undefined' && typeof req.body.enabled !== 'boolean') {
                throw new ValidationError('errors.validation.default', [
                    { field: 'enabled', message: 'enabled debe ser booleano' },
                ]);
            }
            const actor = getActor(req);
            const result = await this.agendaAdminService.updateConfig(name, req.body as JobConfigInput, actor.username);
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.update_config',
                'success',
                name,
                { before: result.before, after: result.after },
            ));
            res.status(200).json(ApiResponse.success(result.after));
        } catch (error) {
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.update_config',
                'failure',
                name,
                { input: req.body },
                (error as Error).message,
            ));
            next(error);
        }
    };

    runNow = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const name = typeof req.body?.name === 'string' ? req.body.name : '';
        try {
            if (!name) {
                throw new ValidationError('errors.validation.default', [
                    { field: 'name', message: 'El nombre del job es requerido' },
                ]);
            }
            const result = await this.agendaAdminService.runNow(name);
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.run',
                'success',
                name,
                { jobId: result.id },
            ));
            res.status(200).json(ApiResponse.success(result));
        } catch (error) {
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.run',
                'failure',
                name || undefined,
                undefined,
                (error as Error).message,
            ));
            next(error);
        }
    };

    getJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            await this.agendaAdminService.initialize();
            const query = req.query as Record<string, string | undefined>;
            const controller = this.agendaAdminService.getController();
            const result = await controller.getJobs({
                name: query.job,
                state: query.state as any,
                search: query.q,
                property: query.property,
                isObjectId: query.isObjectId,
                skip: query.skip ? parseInt(query.skip, 10) : 0,
                limit: query.limit ? parseInt(query.limit, 10) : 50,
                sortBy: query.sortBy,
                sortDir: query.sortDir,
            });
            res.json(sanitizeAgendashJobsResponse(result));
        } catch (error) {
            next(error);
        }
    };

    getStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            await this.agendaAdminService.initialize();
            const result = await this.agendaAdminService.getController().getStats(req.query.fullDetails === 'true');
            res.json(result);
        } catch (error) {
            next(error);
        }
    };

    getLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            await this.agendaAdminService.initialize();
            const query = req.query as Record<string, string | undefined>;
            const result = await this.agendaAdminService.getController().getLogs({
                jobId: query.jobId,
                jobName: query.jobName,
                level: query.level,
                event: query.event,
                from: query.from,
                to: query.to,
                limit: query.limit ? parseInt(query.limit, 10) : 50,
                offset: query.offset ? parseInt(query.offset, 10) : 0,
                sort: (query.sort as 'asc' | 'desc') || 'desc',
            });
            res.json(sanitizeAgendashJobsResponse(result));
        } catch (error) {
            next(error);
        }
    };

    createJob = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const jobName = typeof req.body?.jobName === 'string' ? req.body.jobName : undefined;
        try {
            const result = await this.agendaAdminService.getController().createJob(req.body);
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.create',
                'success',
                jobName,
                {
                    jobSchedule: req.body?.jobSchedule,
                    jobRepeatEvery: req.body?.jobRepeatEvery,
                    jobData: req.body?.jobData,
                },
            ));
            res.json(result);
        } catch (error) {
            await safeRecordAudit(buildAuditEvent(
                req,
                'job.admin.create',
                'failure',
                jobName,
                { jobData: req.body?.jobData },
                (error as Error).message,
            ));
            next(error);
        }
    };

    requeueJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        await this.handleAgendashMutation(req, res, next, 'job.admin.requeue', async () => {
            const ids = req.body?.jobIds || [];
            return this.agendaAdminService.getController().requeueJobs(ids);
        }, req.body?.jobIds);
    };

    retryJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        await this.handleAgendashMutation(req, res, next, 'job.admin.retry', async () => {
            const ids = req.body?.jobIds || [];
            return this.agendaAdminService.getController().retryJobs(ids);
        }, req.body?.jobIds);
    };

    deleteJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        await this.handleAgendashMutation(req, res, next, 'job.admin.delete', async () => {
            const ids = req.body?.jobIds || [];
            return this.agendaAdminService.getController().deleteJobs(ids);
        }, req.body?.jobIds);
    };

    pauseJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        await this.handleAgendashMutation(req, res, next, 'job.admin.pause', async () => {
            const ids = req.body?.jobIds || [];
            return this.agendaAdminService.getController().pauseJobs(ids);
        }, req.body?.jobIds);
    };

    resumeJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        await this.handleAgendashMutation(req, res, next, 'job.admin.resume', async () => {
            const ids = req.body?.jobIds || [];
            return this.agendaAdminService.getController().resumeJobs(ids);
        }, req.body?.jobIds);
    };

    private async handleAgendashMutation(
        req: Request,
        res: Response,
        next: NextFunction,
        action: string,
        execute: () => Promise<unknown>,
        jobIds?: unknown,
    ): Promise<void> {
        let entityId: string | undefined;
        try {
            await this.agendaAdminService.initialize();
            const ids = Array.isArray(jobIds) ? jobIds.map(String) : [];
            if (ids.length > 0) {
                const { jobs } = await this.agendaAdminService.getAgenda().queryJobs({ ids });
                entityId = jobs.map((job: any) => job.name).filter(Boolean).join(',') || ids.join(',');
            }
            const result = await execute();
            await safeRecordAudit(buildAuditEvent(
                req,
                action,
                'success',
                entityId,
                { jobIds: ids, result },
            ));
            res.json(result);
        } catch (error) {
            this.logger.logError(error as Error, { action, entityId });
            await safeRecordAudit(buildAuditEvent(
                req,
                action,
                'failure',
                entityId,
                { jobIds: Array.isArray(jobIds) ? jobIds.map(String) : [] },
                (error as Error).message,
            ));
            next(error);
        }
    }
}
