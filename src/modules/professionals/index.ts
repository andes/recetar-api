import { ProfessionalRepository } from './professionals.repository';
import { ProfessionalService } from './professionals.service';
import { ProfessionalController } from './professionals.controller';
import { AndesClient, createAndesClient } from '../../integrations/andes';
import { UsersRepository } from '../users/users.repository';
import { Logger } from '../../shared/logger/logger.interface';
import { createLogger } from '@andes/log';
import { env } from '../../config/config';

export function createProfessionalService(
    andesClient?: AndesClient,
    logger: Logger = createLogger('professionals'),
): ProfessionalService {
    const client = andesClient ?? createAndesClient({
        andesEndpoint: env.ANDES_ENDPOINT,
        jwtMpiToken: env.JWT_MPI_TOKEN,
        mpiEndpoint: env.ANDES_MPI_ENDPOINT,
    });
    return new ProfessionalService(
        new ProfessionalRepository(),
        new UsersRepository(),
        client,
        logger,
    );
}

const service = createProfessionalService();
const controller = new ProfessionalController(service);

export { controller as professionalController };
export { ProfessionalController, ProfessionalService, ProfessionalRepository };
