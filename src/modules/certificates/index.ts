import { CertificateRepository } from './certificates.repository';
import { CertificateService } from './certificates.service';
import { CertificateController } from './certificates.controller';
import { createLogger } from '@andes/log';
import { getPatientService } from '../patients';
import { createProfessionalService } from '../professionals';

const logger = createLogger('certificates');
const repository = new CertificateRepository();
const professionalProfileService = createProfessionalService(undefined, logger);
const service = new CertificateService(repository, getPatientService, logger, professionalProfileService);
const controller = new CertificateController(service);

export { controller as certificateController };
export { CertificateController, CertificateService, CertificateRepository };
