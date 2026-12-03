import { Types } from 'mongoose';
import { PrescriptionRepository } from './prescription.repository';
import { AndesClient, PrescriptionAndesRepository, PrescriptionAndesNotFoundError } from '../../integrations/andes';
import { PatientService } from '../patients';
import type { PatientSnapshot } from '../patients';
import { Logger } from '../../shared/logger/logger.interface';
import { recordAudit } from '../../shared/audit';
import { IPrescription, PRESCRIPTION_SEARCH_LIMIT, PrescriptionDispenser, ExternalIdentifierEntity } from './prescription.types';
import { IPrescriptionAndes } from '../../integrations/andes';
import {
    CreatePrescriptionDTO, UpdatePrescriptionDTO,
    DispensePrescriptionDTO,
} from './prescription.dto';
import { AndesDispenseDTO, AndesCancelDispenseDTO, AndesSuspendDTO } from '../../integrations/andes';
import {
    PrescriptionNotFoundError,
    PrescriptionAlreadyDispensedError,
    PrescriptionNotDispensableError,
    PrescriptionCancelTimeExceededError,
    PrescriptionAlreadyCancelledError,
    TreatmentRequiresMedicationsError,
    PrescriptionNotSuspendableError,
    PrescriptionPublishedError,
    PrescriptionPdfUnavailableError,
} from './prescription.errors';
import { PatientNotFoundError } from '../patients/patients.errors';
import { generatePrescriptionId, mapPrescriptionStatus, normalizeCuil, addDays } from './prescription.utils';
import { UsersRepository } from '../users/users.repository';
import { ProfessionalService } from '../professionals';
import { AndesPrescription } from '../../integrations/andes/andes.types';
import { PraxysClient, PraxysMapper, PraxysNotEligibleError, PraxysResponseError, PraxysEligibilityError, PraxysPublicationError, PraxysPrescriptionResponse } from '../../integrations/praxys';
import { AndesIngestDTO } from './ingest.dto';
import { toRecetaCompatible } from '../../integrations/andes/receta-output.mapper';

type SupplyPublication =
    | { kind: 'ok'; response: PraxysPrescriptionResponse }
    | { kind: 'local'; reason?: string; codigo?: number | string }
    | { kind: 'pending' };

export class PrescriptionService {
    constructor(
        private readonly prescriptionRepository: PrescriptionRepository,
        private readonly prescriptionAndesRepository: PrescriptionAndesRepository,
        private readonly andesClient: AndesClient,
        private readonly patientServiceProvider: PatientService | (() => PatientService),
        private readonly logger: Logger,
        private readonly usersRepository: UsersRepository,
        private readonly praxysClient?: PraxysClient,
        private readonly professionalProfileService?: ProfessionalService,
    ) {}

    private get patientService(): PatientService {
        return typeof this.patientServiceProvider === 'function'
            ? this.patientServiceProvider()
            : this.patientServiceProvider;
    }

    async index(
        skip = 0,
        limit = 20,
        filters?: { status?: string; sexo?: string; dateFrom?: string; dateTo?: string; searchTerm?: string },
    ): Promise<{ prescriptions: IPrescription[]; total: number }> {
        await this.prescriptionRepository.expireOldPrescriptions();
        return this.prescriptionRepository.findWithFilters(filters, skip, limit);
    }

    async show(id: string): Promise<IPrescription> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        return prescription;
    }

    async getByUserId(
        userId: string,
        ambito?: string,
        skip = 0,
        limit = 20,
        filters?: { patient?: string; dateFrom?: string; dateTo?: string; status?: string }
    ): Promise<{ prescriptions: (IPrescription | AndesPrescription)[]; total: number }> {
        await this.prescriptionRepository.expireOldPrescriptions();

        const local = await this.prescriptionRepository.findByUserId(userId, skip, limit, filters);

        if (ambito === 'publico') {
            try {
                const andesResult = await this.andesClient.getPrescriptionsByProfessional({
                    professionalId: userId,
                });
                const combined = [...local.prescriptions, ...andesResult.map((p) => ({ ...p, isFromAndes: true }))];
                combined.sort((a, b) => {
                    const dateA = (a as IPrescription).createdAt || (a as AndesPrescription).fechaRegistro;
                    const dateB = (b as IPrescription).createdAt || (b as AndesPrescription).fechaRegistro;
                    return new Date(dateB).getTime() - new Date(dateA).getTime();
                });
                return { prescriptions: combined, total: local.total + andesResult.length };
            } catch (error) {
                this.logger.logError(new Error('Error fetching ANDES prescriptions'));
                return { prescriptions: local.prescriptions, total: local.total };
            }
        }

        return { prescriptions: local.prescriptions, total: local.total };
    }

    async searchByUserId(
        userId: string,
        searchTerm: string,
        skip = 0,
        limit = 20,
    ): Promise<{ prescriptions: IPrescription[]; total: number }> {
        await this.prescriptionRepository.expireOldPrescriptions();
        return this.prescriptionRepository.searchByUserId(userId, searchTerm, skip, limit);
    }

    async findByPatient(
        dni: string,
        startDate?: string,
        endDate?: string,
        status?: string,
        sexo?: string,
        skip = 0,
        limit = 20,
    ): Promise<{ prescriptions: (IPrescription | AndesPrescription)[]; total: number }> {
        await this.prescriptionRepository.expireOldPrescriptions();

        const mappedStatus = mapPrescriptionStatus(status);
        const cappedLimit = Math.max(0, Math.min(limit, PRESCRIPTION_SEARCH_LIMIT - skip));
        const local = await this.prescriptionRepository.findByPatientDniAndDateRange(
            dni, startDate, endDate, mappedStatus, sexo, skip, cappedLimit,
        );

        try {
            const andesResult = await this.andesClient.getPrescriptionsByDni({
                dni,
                sexo,
                status,
                dateFrom: startDate,
                dateTo: endDate,
            });
            const remaining = Math.max(0, cappedLimit - local.prescriptions.length);
            const andesCapped = andesResult.slice(0, remaining);
            return {
                prescriptions: [...local.prescriptions, ...andesCapped.map((p) => ({ ...p, isFromAndes: true }))],
                total: Math.min(local.total + andesResult.length, PRESCRIPTION_SEARCH_LIMIT),
            };
        } catch {
            return { prescriptions: local.prescriptions, total: Math.min(local.total, PRESCRIPTION_SEARCH_LIMIT) };
        }
    }

    async getDispensedByCuil(
        cuil: string,
        skip = 0,
        limit = 20,
    ): Promise<{ prescriptions: IPrescription[]; total: number; dispenser: PrescriptionDispenser | null }> {
        const matches = await this.usersRepository.findByCuilOrUsername(cuil);
        const userIds = matches.map((match) => match._id);
        const result = await this.prescriptionRepository.findByDispensedByCuilOrUserIds(cuil, userIds, skip, limit);
        return { ...result, dispenser: this.resolveDispenser(matches, result.prescriptions) };
    }

    private resolveDispenser(
        matches: Array<{ _id: Types.ObjectId; businessName?: string; cuil?: string; username?: string; email?: string }>,
        prescriptions: IPrescription[],
    ): PrescriptionDispenser | null {
        if (matches.length) {
            const match = matches[0];
            return {
                _id: match._id.toString(),
                businessName: match.businessName,
                cuil: match.cuil,
                username: match.username,
                email: match.email,
            };
        }
        const fallback = prescriptions[0]?.dispensedBy;
        if (fallback) {
            return {
                _id: fallback.userId ? fallback.userId.toString() : undefined,
                businessName: fallback.businessName,
                cuil: fallback.cuil,
            };
        }
        return null;
    }

    async create(dto: CreatePrescriptionDTO): Promise<IPrescription> {
        await this.enrichProfessional(dto);
        const now = new Date(dto.date || new Date());
        const patientSnapshot = await this.resolvePatient(dto);
        const fallbackMonths = dto.tratamientoProlongado ?? (dto.trimestral ? 3 : undefined);

        const prepared: Array<{
            dataList: Partial<IPrescription>[];
            supply: CreatePrescriptionDTO['supplies'][number];
            publication: SupplyPublication;
        }> = [];

        for (const supply of dto.supplies) {
            const meses = this.resolveTreatmentMonths(supply, fallbackMonths);
            const treatmentGroupId = meses ? new Types.ObjectId().toString() : undefined;
            const dates = [now];
            if (meses && meses > 1) {
                for (let i = 1; i < meses; i++) {
                    dates.push(addDays(now, i * 30));
                }
            }

            const dataList: Partial<IPrescription>[] = [];
            for (let index = 0; index < dates.length; index++) {
                const date = dates[index];
                const patient = { ...dto.patient, ...patientSnapshot } as IPrescription['patient'];
                if (supply.obraSocial?.nombre) {
                    patient.obraSocial = {
                        nombre: supply.obraSocial.nombre,
                        codigoPuco: supply.obraSocial.codigoPuco,
                        numeroAfiliado: supply.obraSocial.numeroAfiliado,
                    };
                }
                dataList.push({
                    prescriptionId: generatePrescriptionId(date),
                    patient,
                    professional: {
                        ...dto.professional,
                    },
                    supplies: [supply],
                    status: 'Pendiente',
                    date,
                    ambito: dto.ambito || 'privado',
                    ...(meses ? { tratamientoProlongado: meses, ordenTratamiento: index } : {}),
                    ...(treatmentGroupId ? { treatmentGroupId } : {}),
                    organizacion: dto.organizacion,
                });
            }

            // Publicar antes de persistir: si Praxys falla, no se guarda nada.
            const publication = await this.publishSupply(dataList[0], supply);
            prepared.push({ dataList, supply, publication });
        }

        const createdDocs: IPrescription[] = [];
        for (const group of prepared) {
            const docs: IPrescription[] = [];
            for (const data of group.dataList) {
                const created = await this.prescriptionRepository.create(data);
                docs.push(created);
                createdDocs.push(created);
            }
            await this.applyPublication(docs, group.publication);
        }

        const firstCreated = await this.prescriptionRepository.findById(createdDocs[0]._id.toString());
        return firstCreated || createdDocs[0];
    }

    // Completa los datos del prescriptor desde el perfil de profesional (caché ANDES).
    // Si no se resuelve (sin matrícula/formación), lanza 422 y no se emite el documento.
    private async enrichProfessional(dto: CreatePrescriptionDTO): Promise<void> {
        const professional = dto.professional;
        if (!professional?.userId || !this.professionalProfileService) {
            return;
        }
        const profile = await this.professionalProfileService.requireForUser(professional.userId);
        dto.professional = {
            ...professional,
            tipoDocumento: profile.tipoDocumento,
            documento: profile.documento,
            cuil: professional.cuil || profile.cuit,
            enrollment: profile.profesionGrado?.[0]?.numeroMatricula || professional.enrollment,
            profesionGrado: profile.profesionGrado,
        };
    }

    private async publishSupply(
        data: Partial<IPrescription>,
        supply: CreatePrescriptionDTO['supplies'][number],
    ): Promise<SupplyPublication> {
        // Magistrales e insumos no se publican en Praxys (local-only válido).
        if (supply.supply?.type) {
            return { kind: 'local', reason: 'Tipo de prescripción no publicable en Praxys' };
        }

        if (!this.praxysClient || this.praxysClient.isConfigured?.() === false) {
            return { kind: 'pending' };
        }

        try {
            const payload = PraxysMapper.toPraxysFromDoc(data as IPrescription);
            const response = await this.praxysClient.createPrescription(payload);
            const warnings = (response.mensajes || []).filter(mensaje => mensaje.severidad !== 'E');
            for (const warning of warnings) {
                this.logger.logWarn(`Praxys: ${warning.mensaje || warning.codigo || 'aviso sin detalle'}`);
            }
            return { kind: 'ok', response };
        } catch (error) {
            this.logger.logError(new Error(`Praxys sync failed: ${(error as Error).message}`));
            if (error instanceof PraxysNotEligibleError) {
                // Paciente sin DNI en ámbito público: local-only válido.
                if (error.reason === 'Paciente sin DNI' && data.ambito === 'publico') {
                    return { kind: 'local', reason: error.reason, codigo: error.codigo };
                }
                throw new PraxysEligibilityError(error.reason, error.codigo);
            }
            if (error instanceof PraxysResponseError) {
                throw new PraxysPublicationError(`No se pudo publicar la receta: ${error.message}`, error.codigo);
            }
            throw new PraxysPublicationError(`No se pudo publicar la receta: ${(error as Error).message}`);
        }
    }

    private async applyPublication(
        docs: IPrescription[],
        publication: SupplyPublication,
    ): Promise<void> {
        if (publication.kind === 'local') {
            await this.markPraxysSync(docs, {
                estado: 'no_aplicable',
                intentos: 0,
                ultimoError: publication.reason,
                codigo: publication.codigo,
            });
            return;
        }

        if (publication.kind === 'pending') {
            await this.markPraxysSync(docs, { estado: 'pendiente', intentos: 0 });
            return;
        }

        await this.prescriptionRepository.savePraxysResponse(docs, publication.response, 0);
    }

    private async markPraxysSync(
        docs: IPrescription[],
        praxys: { estado: 'pendiente' | 'ok' | 'no_aplicable' | 'error'; intentos: number; ultimoError?: string; codigo?: number | string },
    ): Promise<void> {
        for (const doc of docs) {
            await this.prescriptionRepository.updateSyncExterno(doc._id.toString(), { praxys });
        }
    }

    async ingest(dto: AndesIngestDTO): Promise<IPrescription[]> {
        const medicamento = dto.medicamento;
        const esMagistral = !!medicamento?.esMagistral;
        const conceptId = !esMagistral
            ? (medicamento?.concepto?.conceptId || medicamento?.generico?.conceptId)
            : undefined;
        const magistralNombre = esMagistral ? medicamento?.magistral?.nombre : undefined;

        const existing = await this.prescriptionRepository.findByRegistroAndConcept(dto.idRegistro, conceptId, magistralNombre);
        if (existing) {
            return [existing];
        }

        const meses = this.ingestTreatmentMonths(medicamento);
        const treatmentGroupId = meses ? new Types.ObjectId().toString() : undefined;
        const now = new Date(dto.fechaRegistro || new Date());

        const supply = this.buildIngestSupply(medicamento, dto.diagnostico);
        const patient = this.buildPatientFromIngest(dto.paciente);
        const professional = this.buildProfessionalFromIngest(dto.profesional);

        const docs: IPrescription[] = [];
        const count = meses || 1;
        for (let index = 0; index < count; index++) {
            const date = addDays(now, index * 30);
            const data: Partial<IPrescription> = {
                prescriptionId: generatePrescriptionId(date),
                patient,
                professional,
                supplies: [supply],
                status: 'Pendiente',
                date,
                ambito: 'publico',
                ...(meses ? { tratamientoProlongado: meses, ordenTratamiento: index } : {}),
                ...(treatmentGroupId ? { treatmentGroupId } : {}),
                ...(dto.organizacion ? { organizacion: { _id: dto.organizacion.id, nombre: dto.organizacion.nombre } } : {}),
            };
            const created = await this.prescriptionRepository.create(data);
            await this.prescriptionRepository.addExternalIdentifier(created._id.toString(), 'prestacion', dto.idPrestacion);
            await this.prescriptionRepository.addExternalIdentifier(created._id.toString(), 'registro', dto.idRegistro);
            docs.push(created);
        }

        // Ingesta desde ANDES: la receta ya existe; si Praxys falla no se bloquea, se reintenta luego.
        try {
            const publication = await this.publishSupply(docs[0], supply);
            await this.applyPublication(docs, publication);
        } catch (error) {
            const estado = error instanceof PraxysEligibilityError ? 'no_aplicable' : 'pendiente';
            await this.markPraxysSync(docs, {
                estado,
                intentos: 0,
                ultimoError: (error as Error).message,
            });
        }

        const refreshed: IPrescription[] = [];
        for (const doc of docs) {
            const found = await this.prescriptionRepository.findById(doc._id.toString());
            if (found) {
                refreshed.push(found);
            }
        }
        return refreshed;
    }

    private ingestTreatmentMonths(medicamento: AndesIngestDTO['medicamento']): number | undefined {
        if (!medicamento?.tratamientoProlongado) {
            return undefined;
        }
        const months = parseInt(medicamento?.tiempoTratamiento?.id || '', 10);
        return Number.isFinite(months) && months > 1 ? months : undefined;
    }

    private buildIngestSupply(
        medicamento: AndesIngestDTO['medicamento'],
        diagnostic?: string,
    ): IPrescription['supplies'][number] {
        const esMagistral = !!medicamento?.esMagistral;
        const conceptId = !esMagistral
            ? (medicamento?.concepto?.conceptId || medicamento?.generico?.conceptId)
            : undefined;
        const term = !esMagistral
            ? (medicamento?.concepto?.term || medicamento?.generico?.term)
            : undefined;

        return {
            supply: esMagistral
                ? { name: medicamento?.magistral?.nombre || '', type: 'magistral' }
                : {
                    name: term || '',
                    ...(conceptId ? { code: { source: 'SNOMED' as const, value: conceptId } } : {}),
                },
            quantity: medicamento?.cantEnvases || 1,
            quantityPresentation: medicamento?.cantidad || 1,
            diagnostic: diagnostic || 'Sin diagnóstico',
            indication: medicamento?.dosisDiaria?.notaMedica || '',
        };
    }

    private buildPatientFromIngest(paciente: AndesIngestDTO['paciente']): IPrescription['patient'] {
        return {
            firstName: paciente?.nombre || '',
            lastName: paciente?.apellido || '',
            dni: paciente?.documento || '',
            sex: paciente?.sexo || '',
            ...(paciente?.fechaNacimiento ? { fechaNac: new Date(paciente.fechaNacimiento) } : {}),
            ...(paciente?.id ? { idMPI: paciente.id } : {}),
            ...(paciente?.obraSocial ? { obraSocial: { nombre: paciente.obraSocial.nombre, numeroAfiliado: paciente.obraSocial.numeroAfiliado } } : {}),
        };
    }

    private buildProfessionalFromIngest(profesional: AndesIngestDTO['profesional']): IPrescription['professional'] {
        return {
            businessName: `${profesional?.apellido || ''}, ${profesional?.nombre || ''}`.trim(),
            ...(profesional?.matricula ? { enrollment: profesional.matricula } : {}),
            ...(profesional?.matricula ? { profesionGrado: [{ numeroMatricula: profesional.matricula }] } : {}),
        };
    }

    private resolveTreatmentMonths(
        supply: CreatePrescriptionDTO['supplies'][number],
        fallbackMonths?: number,
    ): number | undefined {
        const isInsumo = supply.supply?.type === 'device' || supply.supply?.type === 'nutrition';

        if (supply.tratamientoProlongado != null) {
            if (isInsumo) {
                throw new TreatmentRequiresMedicationsError();
            }
            return supply.tratamientoProlongado;
        }

        if (fallbackMonths != null && !isInsumo) {
            return fallbackMonths;
        }

        return undefined;
    }

    private async resolvePatient(dto: CreatePrescriptionDTO): Promise<PatientSnapshot> {
        const snapshot = dto.patient.idMPI
            ? await this.patientService.resolveSnapshotById(dto.patient.idMPI)
            : dto.patient.dni
                ? await this.patientService.resolveSnapshot(dto.patient.dni, dto.patient.sex)
                : null;
        if (!snapshot) {
            throw new PatientNotFoundError();
        }
        return snapshot;
    }

    async update(id: string, dto: UpdatePrescriptionDTO): Promise<IPrescription> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        if (prescription.status !== 'Pendiente') {
            throw new PrescriptionNotDispensableError();
        }

        const data: Partial<IPrescription> = {
            ...dto as unknown as Partial<IPrescription>,
            ...(dto.date ? { date: new Date(dto.date) } : {}),
        };
        const updated = await this.prescriptionRepository.update(id, data);
        if (!updated) {
            throw new PrescriptionNotFoundError();
        }
        return updated;
    }

    async delete(id: string): Promise<void> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        if (prescription.status !== 'Pendiente') {
            throw new PrescriptionNotDispensableError();
        }
        if (this.getExternalIdentifier(prescription, 'praxys')) {
            throw new PrescriptionPublishedError();
        }
        await this.prescriptionRepository.delete(id);
    }

    async suspend(id: string, dto: { motivo?: string; observacion?: string } = {}): Promise<IPrescription> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        if (prescription.status !== 'Pendiente') {
            throw new PrescriptionNotSuspendableError();
        }

        const updated = await this.prescriptionRepository.pushEstado(id, {
            tipo: 'suspendida',
            fecha: new Date(),
            motivo: dto.motivo,
            observacion: dto.observacion,
        }, 'Suspendida');
        if (!updated) {
            throw new PrescriptionNotFoundError();
        }

        await this.annulInPraxys(prescription);

        await recordAudit({
            operacion: 'receta.suspender',
            sujeto: { tipo: 'receta', id },
            payload: { valor: { status: 'Suspendida', motivo: dto.motivo } },
        });

        return updated;
    }

    async getPdf(id: string): Promise<{ pdf: string; contentType: string }> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        const praxysId = this.getPraxysId(prescription);
        const praxysHash = prescription.praxysHash;
        if (!praxysId || !praxysHash || !this.praxysClient) {
            throw new PrescriptionPdfUnavailableError();
        }
        try {
            return await this.praxysClient.getPrescriptionPdf(praxysId, praxysHash);
        } catch (error) {
            this.logger.logError(new Error(`Praxys pdf failed: ${(error as Error).message}`));
            throw new PrescriptionPdfUnavailableError();
        }
    }

    private getExternalIdentifier(
        prescription: IPrescription,
        entidad: ExternalIdentifierEntity,
    ): string | undefined {
        return prescription.identificadoresExternos?.find((entry) => entry.entidad === entidad)?.valor;
    }

    // El `idPrescripcion` vive en la metadata de sincronización; el identificador `praxys`
    // guarda el hash. Se mantiene el fallback para recetas publicadas antes de este cambio.
    private getPraxysId(prescription: IPrescription): string | undefined {
        return prescription.syncExterno?.praxys?.idPrescripcion
            || this.getExternalIdentifier(prescription, 'praxys');
    }

    private async annulInPraxys(prescription: IPrescription): Promise<void> {
        const praxysId = this.getPraxysId(prescription);
        const praxysHash = prescription.praxysHash;
        if (!praxysId || !praxysHash || !this.praxysClient) {
            return;
        }
        try {
            await this.praxysClient.annulPrescription(praxysId, praxysHash);
        } catch (error) {
            this.logger.logError(new Error(`Praxys annul failed: ${(error as Error).message}`));
        }
    }

    async dispense(id: string, dto: DispensePrescriptionDTO): Promise<IPrescription> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        if (prescription.status !== 'Pendiente') {
            throw new PrescriptionNotDispensableError();
        }

        const updated = await this.prescriptionRepository.update(id, {
            $set: {
                status: 'Dispensada',
                dispensedBy: {
                    userId: dto.userId,
                    businessName: dto.businessName,
                    cuil: normalizeCuil(dto.cuil),
                },
                dispensedAt: new Date(),
                ...this.buildReplacementData(prescription, dto),
            },
        } as unknown as Partial<IPrescription>);

        if (!updated || updated.status !== 'Dispensada') {
            throw new PrescriptionNotDispensableError();
        }

        await recordAudit({
            operacion: 'receta.dispensar',
            sujeto: { tipo: 'receta', id },
            usuario: { id: dto.userId },
            payload: { valor: { status: 'Dispensada', businessName: dto.businessName } },
        });

        return updated;
    }

    private buildReplacementData(
        prescription: IPrescription,
        dto: DispensePrescriptionDTO,
    ): Partial<IPrescription> {
        if (!dto.replacement) {
            return {};
        }

        const plain = (prescription as unknown as { toObject(): Record<string, unknown> }).toObject() as unknown as IPrescription;
        const original = plain.supplies?.[0];
        const originalSupply = original?.supply;
        const replacement = dto.replacement;

        const replacedMedication: Partial<IPrescription>['replacedMedication'] = {
            name: originalSupply?.name,
            quantity: original?.quantity,
            supply: originalSupply,
        };

        const newSupply: IPrescription['supplies'][number]['supply'] = {
            ...(originalSupply || {}),
            name: replacement.name || originalSupply?.name,
        };

        const supplies = (plain.supplies || []).map((entry, index) => {
            if (index !== 0) {
                return entry;
            }
            return {
                ...entry,
                supply: newSupply,
                quantity: replacement.quantity ?? entry.quantity,
            };
        });

        return { replacedMedication, supplies };
    }

    async cancelDispense(id: string, userId: string, isAdmin = false): Promise<IPrescription> {
        const prescription = await this.prescriptionRepository.findById(id);
        if (!prescription) {
            throw new PrescriptionNotFoundError();
        }
        if (prescription.status !== 'Dispensada') {
            throw new PrescriptionAlreadyCancelledError();
        }

        if (!isAdmin && prescription.dispensedAt) {
            const twoHours = 2 * 60 * 60 * 1000;
            if (Date.now() - new Date(prescription.dispensedAt).getTime() > twoHours) {
                throw new PrescriptionCancelTimeExceededError();
            }
        }

        const updated = await this.prescriptionRepository.update(id, {
            status: 'Pendiente',
            $unset: { dispensedBy: '', dispensedAt: '' },
        } as unknown as Partial<IPrescription>);

        if (!updated) {
            throw new PrescriptionNotFoundError();
        }
        return updated;
    }

    async getAndesPrescription(id: string): Promise<IPrescriptionAndes> {
        const local = await this.prescriptionAndesRepository.findById(id);
        if (local) { return local; }

        const byAndesId = await this.prescriptionAndesRepository.findByIdAndes(id);
        if (byAndesId) { return byAndesId; }

        throw new PrescriptionAndesNotFoundError();
    }

    async andesDispense(dto: AndesDispenseDTO): Promise<IPrescriptionAndes> {
        const existing = await this.prescriptionAndesRepository.findByIdAndes(dto.recetaId);
        if (existing) {
            throw new PrescriptionAlreadyDispensedError();
        }

        const created = await this.prescriptionAndesRepository.create({
            idAndes: dto.recetaId,
            estadoDispensaActual: { tipo: 'dispensada' },
            dispensa: [{
                descripcion: dto.descripcion,
                cantidad: dto.cantidad,
                organizacion: dto.organizacion,
            }],
        } as Partial<IPrescriptionAndes>);

        try {
            await this.andesClient.updatePrescription({
                op: 'dispensar',
                recetaId: dto.recetaId,
                descripcion: dto.descripcion,
                cantidad: dto.cantidad,
            } as Record<string, unknown>);
        } catch (error) {
            this.logger.logError(new Error('ANDES dispense failed, keeping local record'));
        }

        return created;
    }

    async andesCancelDispense(dto: AndesCancelDispenseDTO): Promise<void> {
        const local = await this.prescriptionAndesRepository.findByIdAndes(dto.recetaId);
        if (!local) {
            throw new PrescriptionAndesNotFoundError();
        }

        await this.prescriptionAndesRepository.deleteByIdAndes(dto.recetaId);

        try {
            await this.andesClient.updatePrescription({
                op: 'cancelar-dispensa',
                recetaId: dto.recetaId,
                idDispensaApp: dto.idDispensaApp,
                ...(dto.motivo && { motivo: dto.motivo }),
            } as Record<string, unknown>);
        } catch (error) {
            this.logger.logError(new Error('ANDES cancel dispense failed'));
        }
    }

    async andesSuspend(dto: AndesSuspendDTO): Promise<void> {
        const local = await this.prescriptionAndesRepository.findByIdAndes(dto.recetaId);
        if (local) {
            await this.prescriptionAndesRepository.deleteByIdAndes(dto.recetaId);
        }

        try {
            await this.andesClient.suspendPrescription({
                op: 'suspender',
                recetaId: dto.recetaId,
                motivo: dto.motivo,
                ...(dto.observacion && { observacion: dto.observacion }),
                fecha: new Date().toISOString(),
            });
        } catch (error) {
            this.logger.logError(new Error('ANDES suspend failed'));
            throw error;
        }
    }

    async verifyAndesReceta(dni: string, conceptId: string, sexo: string): Promise<{ local: IPrescriptionAndes[]; andes: unknown }> {
        const local = await this.prescriptionAndesRepository.findByDocumentAndConcept(dni, conceptId);
        let andesResult: unknown = [];
        try {
            andesResult = await this.andesClient.verificarRecetaExistente(dni, conceptId, sexo);
        } catch (error) {
            this.logger.logError(new Error('ANDES verify failed'));
        }
        return { local, andes: andesResult };
    }

    async getRecetasPorPrestacion(idPrestacion: string): Promise<Record<string, unknown>[]> {
        const docs = await this.prescriptionRepository.findByPrestacion(idPrestacion);
        return docs.map(toRecetaCompatible);
    }

    async getRecetasPorPaciente(dni: string, ambito?: string): Promise<Record<string, unknown>[]> {
        const docs = await this.prescriptionRepository.findByPacienteAmbito(dni, ambito);
        return docs.map(toRecetaCompatible);
    }

    async getRecetasPorProfesional(id: string): Promise<Record<string, unknown>[]> {
        const result = await this.prescriptionRepository.findByUserId(id, 0, 100);
        return result.prescriptions.map(toRecetaCompatible);
    }

    async getRecetasCompatibles(filtros?: {
        documento?: string;
        estado?: string;
        fechaInicio?: string;
        fechaFin?: string;
    }): Promise<Record<string, unknown>[]> {
        const mappedEstado = mapPrescriptionStatus(filtros?.estado);
        const docs = await this.prescriptionRepository.findRecetasHub({ ...filtros, estado: mappedEstado });
        return docs.map(toRecetaCompatible);
    }

    getMotivos(): Array<{ label: string; descripcion: string }> {
        return [
            { label: 'vencimiento', descripcion: 'Receta vencida' },
            { label: 'error', descripcion: 'Error en la receta' },
            { label: 'otro', descripcion: 'Otro motivo' },
        ];
    }

    async getVerificar(dni: string, conceptId: string, sexo: string): Promise<Record<string, unknown>[]> {
        const docs = await this.prescriptionRepository.findByPacienteAmbito(dni, 'todas');
        const matches = docs.filter(doc =>
            doc.supplies?.some(s => s.supply?.code?.value === conceptId) &&
            (!sexo || doc.patient?.sex?.toLowerCase() === sexo.toLowerCase()),
        );
        return matches.map(toRecetaCompatible);
    }

    async patchReceta(op: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
        const id = body.recetaId as string;
        if (!id) {
            throw new PrescriptionNotFoundError();
        }
        const doc = await this.prescriptionRepository.findByIdOrPrescriptionId(id);
        if (!doc) {
            throw new PrescriptionNotFoundError();
        }

        switch (op) {
            case 'suspender': {
                const updated = await this.prescriptionRepository.pushEstado(doc._id.toString(), {
                    tipo: 'suspendida',
                    fecha: new Date(),
                    motivo: body.motivo as string | undefined,
                    observacion: body.observacion as string | undefined,
                }, 'Suspendida');
                await this.annulInPraxys(doc);
                return updated ? toRecetaCompatible(updated) : null;
            }
            case 'rechazar': {
                const updated = await this.prescriptionRepository.pushEstado(doc._id.toString(), {
                    tipo: 'rechazada',
                    fecha: new Date(),
                }, 'Rechazada');
                return updated ? toRecetaCompatible(updated) : null;
            }
            case 'dispensar': {
                const estadoDispensa = { tipo: 'dispensada', fecha: new Date(), sistema: body.sistema as string | undefined };
                const dispensa = { descripcion: body.descripcion as string | undefined, cantidad: body.cantidad as number | undefined, fecha: new Date(), sistema: body.sistema as string | undefined };
                const updated = await this.prescriptionRepository.pushDispensa(doc._id.toString(), estadoDispensa, dispensa, 'Dispensada');
                if (updated) {
                    await this.prescriptionRepository.pushEstado(doc._id.toString(), { tipo: 'finalizada', fecha: new Date() }, 'Dispensada');
                }
                return updated ? toRecetaCompatible(updated) : null;
            }
            case 'cancelar-dispensa': {
                const updated = await this.prescriptionRepository.pushDispensa(doc._id.toString(), {
                    tipo: 'sin-dispensa', fecha: new Date(), sistema: body.sistema as string | undefined,
                }, null, 'Pendiente');
                return updated ? toRecetaCompatible(updated) : null;
            }
            case 'sin-dispensar': {
                const updated = await this.prescriptionRepository.pushDispensa(doc._id.toString(), {
                    tipo: 'sin-dispensa', fecha: new Date(), sistema: body.sistema as string | undefined,
                }, null, doc.status);
                return updated ? toRecetaCompatible(updated) : null;
            }
            case 'dispensa-parcial': {
                const updated = await this.prescriptionRepository.pushDispensa(doc._id.toString(), {
                    tipo: 'dispensa-parcial', fecha: new Date(), sistema: body.sistema as string | undefined,
                }, {
                    descripcion: body.descripcion as string | undefined,
                    cantidad: body.cantidad as number | undefined,
                    fecha: new Date(),
                    sistema: body.sistema as string | undefined,
                }, 'Dispensada');
                return updated ? toRecetaCompatible(updated) : null;
            }
            default:
                throw new PrescriptionNotDispensableError();
        }
    }

    async recordDispensa(
        id: string,
        dto: { tipo?: 'dispensada' | 'dispensa-parcial'; sistema?: string; cantidad?: number; descripcion?: string },
    ): Promise<Record<string, unknown> | null> {
        const doc = await this.prescriptionRepository.findByIdOrPrescriptionId(id);
        if (!doc) {
            throw new PrescriptionNotFoundError();
        }
        const tipo = dto.tipo || 'dispensada';
        const estadoDispensa = { tipo, fecha: new Date(), sistema: dto.sistema };
        const dispensa = {
            descripcion: dto.descripcion,
            cantidad: dto.cantidad,
            fecha: new Date(),
            sistema: dto.sistema,
        };

        const updated = await this.prescriptionRepository.pushDispensa(doc._id.toString(), estadoDispensa, dispensa, 'Dispensada');
        if (tipo === 'dispensada') {
            await this.prescriptionRepository.pushEstado(doc._id.toString(), { tipo: 'finalizada', fecha: new Date() }, 'Dispensada');
        }
        return updated ? toRecetaCompatible(updated) : null;
    }
}
