import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiResponse } from '../shared/api-response';
import authRoutes from '../modules/auth/auth.routes';
import patientsRoutes from '../modules/patients/patients.routes';
import professionalsRoutes from '../modules/professionals/professionals.routes';
import pharmacistsRoutes from '../modules/pharmacists/pharmacists.routes';
import pharmaciesRoutes from '../modules/pharmacists/pharmacies.routes';

import suppliesRoutes from '../modules/supplies/supplies.routes';
import practicesRoutes from '../modules/practices/practices.routes';
import certificatesRoutes from '../modules/certificates/certificates.routes';
import prescriptionsRoutes from '../modules/prescriptions/prescription.routes';
import recetasRoutes from '../modules/prescriptions/recetas.routes';
import stockRoutes from '../modules/stock/stock.routes';
import vademecumRoutes from './vademecum.routes';
import recentDocumentsRoutes from './recent-documents.routes';
import documentsRoutes from '../modules/documents/documents.routes';
import usersRoutes from '../modules/users/users.routes';
import securityRoutes from '../modules/security/security.routes';
import applicationsRoutes from '../modules/applications/applications.routes';
import praxysEventsRoutes from '../modules/praxys-events/praxys-events.routes';

const router = Router();

router.get('/health', (_req, res) => {
    res.json(ApiResponse.success({
        status: 'ok',
        db: process.env.E2E_MODE === '1' ? mongoose.connection.name : undefined,
    }));
});

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/users', securityRoutes);
router.use('/applications', applicationsRoutes);
router.use('/patients', patientsRoutes);
router.use('/professionals', professionalsRoutes);
router.use('/pharmacists', pharmacistsRoutes);
router.use('/pharmacies', pharmaciesRoutes);
router.use('/supplies', suppliesRoutes);
router.use('/practices', practicesRoutes);
router.use('/certificates', certificatesRoutes);
router.use('/prescriptions', prescriptionsRoutes);
router.use('/modules/recetas', recetasRoutes);
router.use('/stock', stockRoutes);
router.use('/vademecum', vademecumRoutes);
router.use('/professionals', recentDocumentsRoutes);
router.use('/documents', documentsRoutes);
router.use('/praxys', praxysEventsRoutes);

export default router;
