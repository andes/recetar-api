import { authService } from '../auth';
import { agendaAdminService } from '../../agenda/agenda-admin.service';
import { devLogger } from '../../shared/logger/dev-logger';
import { JobsAdminController } from './jobs-admin.controller';

const controller = new JobsAdminController(agendaAdminService, authService, devLogger);

export { controller as jobsAdminController };
export { JobsAdminController };
