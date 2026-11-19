import { Types } from 'mongoose';
import { AndesClient, AndesClientConfig } from './andes.client';
import {
    AndesContacto,
    AndesDireccion,
    AndesFarmacia,
    AndesInsumoPayload,
    AndesMPICreateResponse,
    AndesMPIPatient,
    AndesMPISearchParams,
    AndesPrescription,
    AndesProfesionalDetalle,
    AndesSuspendPayload,
    GetPrescriptionsByDniParams,
    GetPrescriptionsByPatientParams,
    GetPrescriptionsByProfessionalParams,
    ValidatedPatient,
} from './andes.types';

interface StoredPatient extends AndesMPIPatient {
    activo: boolean;
    tokens: string[];
}

const patientStore = new Map<string, StoredPatient>();
let basePatientId: string | null = null;
let renaperPatientId: string | null = null;

function makeId(): string {
    return new Types.ObjectId().toString();
}

function normalizeText(value?: unknown): string {
    return String(value || '').trim();
}

function normalizeUpper(value?: unknown): string {
    return normalizeText(value).toUpperCase();
}

function normalizeLower(value?: unknown): string {
    return normalizeText(value).toLowerCase();
}

function normalizeSexo(value?: unknown): string {
    const sexo = normalizeLower(value);
    return sexo || 'otro';
}

function normalizeGenero(value: unknown, sexo: string): string {
    const genero = normalizeLower(value);
    if (genero) {
        return genero;
    }
    if (sexo.startsWith('f')) {
        return 'mujer';
    }
    if (sexo.startsWith('m')) {
        return 'varon';
    }
    return 'otro';
}

function buildTokens(...values: Array<unknown>): string[] {
    const tokens = new Set<string>();
    for (const value of values) {
        const text = normalizeLower(value)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();

        for (const token of text.split(/\s+/)) {
            if (token) {
                tokens.add(token);
            }
        }
    }
    return [...tokens];
}

function toIsoDate(value: unknown): string | undefined {
    if (!value) {
        return undefined;
    }
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function notFoundError(): Error & { response: { status: number } } {
    const error = new Error('Paciente no encontrado') as Error & { response: { status: number } };
    error.response = { status: 404 };
    return error;
}

function basePatient(): StoredPatient {
    if (basePatientId) {
        const existing = patientStore.get(basePatientId);
        if (existing) {
            return existing;
        }
    }

    const id = makeId();
    basePatientId = id;
    const dni = process.env.E2E_PATIENT_DNI || '99000001';
    const sexo = normalizeSexo(process.env.E2E_PATIENT_SEX || 'Masculino');
    const nombre = 'PACIENTE';
    const apellido = 'FICTICIO E2E';
    const patient: StoredPatient = {
        id,
        _id: id,
        documento: dni,
        nombre,
        apellido,
        sexo,
        genero: normalizeGenero(undefined, sexo),
        fechaNacimiento: '1990-01-01T00:00:00.000Z',
        estado: 'validado',
        cuil: process.env.E2E_PATIENT_CUIL || '20990000019',
        activo: true,
        tokens: buildTokens(dni, nombre, apellido),
        contacto: [],
        direccion: [],
    };
    patientStore.set(id, patient);
    return patient;
}

function renaperPositivePatient(): StoredPatient {
    const dni = process.env.E2E_RENAPER_POSITIVE_DNI || '99000002';
    const baseDni = process.env.E2E_PATIENT_DNI || '99000001';

    if (dni === baseDni) {
        return basePatient();
    }

    if (renaperPatientId) {
        const existing = patientStore.get(renaperPatientId);
        if (existing) {
            return existing;
        }
    }

    const id = makeId();
    renaperPatientId = id;
    const sexo = normalizeSexo(process.env.E2E_RENAPER_POSITIVE_SEX || 'Masculino');
    const nombre = 'PACIENTE';
    const apellido = 'RENAPER E2E';
    const patient: StoredPatient = {
        id,
        _id: id,
        documento: dni,
        nombre,
        apellido,
        sexo,
        genero: normalizeGenero(undefined, sexo),
        fechaNacimiento: '1990-01-01T00:00:00.000Z',
        estado: 'temporal',
        cuil: process.env.E2E_RENAPER_POSITIVE_CUIL || '20990000027',
        activo: true,
        tokens: buildTokens(dni, nombre, apellido),
        contacto: [],
        direccion: [],
    };
    patientStore.set(id, patient);
    return patient;
}

function allPatients(): StoredPatient[] {
    basePatient();
    renaperPositivePatient();
    return [...patientStore.values()];
}

function findPatient(id: string): StoredPatient | undefined {
    return patientStore.get(id) || allPatients().find(patient => patient.id === id || patient._id === id);
}

function matchesSearch(patient: StoredPatient, search: string): boolean {
    const words = buildTokens(search);
    return words.every(word => patient.tokens.some(token => token.startsWith(word)));
}

function professionalFixture(params: {
    id: string;
    documento: string;
    apellido: string;
    cuit: string;
    matriculaNumero: number;
}): AndesProfesionalDetalle {
    return {
        id: params.id,
        documento: params.documento,
        tipoDocumento: 'DNI',
        nombre: 'E2E',
        apellido: params.apellido,
        sexo: 'Otro',
        cuit: params.cuit,
        habilitado: true,
        formacionGrado: [{
            profesion: {
                codigo: 1,
                nombre: 'Médico',
                tipoDeFormacion: 'Grado',
            },
            entidadFormadora: {
                codigo: 9999,
                nombre: 'Universidad Ficticia E2E',
            },
            titulo: 'Médico',
            fechaEgreso: '2015-12-15T00:00:00.000Z',
            matriculacion: [{
                matriculaNumero: params.matriculaNumero,
                libro: 'E2E',
                folio: 'E2E',
                inicio: '2016-01-01T00:00:00.000Z',
                fin: '2035-12-31T00:00:00.000Z',
            }],
            matriculado: true,
            papelesVerificados: true,
        }],
    };
}

function profileFixture(documento: string): AndesProfesionalDetalle | null {
    const mainDocumento = process.env.E2E_USER_PROFESSIONAL || '99999999';
    if (documento === mainDocumento) {
        return professionalFixture({
            id: 'mock-profesional-e2e',
            documento: mainDocumento,
            apellido: 'Profesional',
            cuit: process.env.E2E_PROFESSIONAL_CUIL || '20999999999',
            matriculaNumero: 99999,
        });
    }

    const pinDocumento = process.env.E2E_USER_PIN;
    if (pinDocumento && documento === pinDocumento) {
        return professionalFixture({
            id: 'mock-profesional-pin-e2e',
            documento: pinDocumento,
            apellido: 'Profesional PIN',
            cuit: process.env.E2E_PIN_CUIL || '20999999981',
            matriculaNumero: 99998,
        });
    }

    return null;
}

function pharmacyFixture(cuit: string): AndesFarmacia | null {
    const username = process.env.E2E_USER_PHARMACIST || 'farmacia.e2e';
    const expectedCuit = process.env.E2E_PHARMACY_CUIL || '27999999994';
    if (cuit !== username && cuit !== expectedCuit) {
        return null;
    }

    return {
        _id: 'mock-farmacia-e2e',
        id: 'mock-farmacia-e2e',
        denominacion: 'FARMACIA FICTICIA E2E',
        razonSocial: 'FARMACIA FICTICIA E2E',
        cuit: expectedCuit,
        matriculaDTResponsable: '99999',
        disposicionHabilitacion: 'E2E',
        vencimientoHabilitacion: '2035-12-31',
    };
}

export class MockAndesClient extends AndesClient {
    constructor(config: AndesClientConfig) {
        super(config);
    }

    async searchPatients(params: AndesMPISearchParams): Promise<AndesMPIPatient[]> {
        let results = allPatients();

        if (params.activo !== undefined) {
            results = results.filter(patient => patient.activo === params.activo);
        }
        if (params.documento) {
            results = results.filter(patient => (patient.documento || '').includes(params.documento as string));
        }
        if (params.sexo) {
            const sexo = normalizeSexo(params.sexo);
            results = results.filter(patient => normalizeSexo(patient.sexo) === sexo);
        }
        if (params.estado) {
            const estado = normalizeLower(params.estado);
            results = results.filter(patient => normalizeLower(patient.estado) === estado);
        }
        if (params.nombre) {
            const nombre = normalizeLower(params.nombre);
            results = results.filter(patient => normalizeLower(patient.nombre).includes(nombre));
        }
        if (params.apellido) {
            const apellido = normalizeLower(params.apellido);
            results = results.filter(patient => normalizeLower(patient.apellido).includes(apellido));
        }
        if (params.search) {
            results = results.filter(patient => matchesSearch(patient, params.search as string));
        }

        const skip = params.skip ?? 0;
        const limit = params.limit ?? 50;
        return results.slice(skip, skip + limit);
    }

    async createPatientInMPI(
        patientData: Record<string, unknown>,
    ): Promise<AndesMPICreateResponse> {
        const id = makeId();
        const nombre = normalizeUpper(patientData.nombre);
        const apellido = normalizeUpper(patientData.apellido);
        const documento = normalizeText(patientData.documento) || undefined;
        const sexo = normalizeSexo(patientData.sexo);
        const patient: StoredPatient = {
            id,
            _id: id,
            documento,
            nombre,
            apellido,
            sexo,
            genero: normalizeGenero(patientData.genero, sexo),
            fechaNacimiento: toIsoDate(patientData.fechaNacimiento),
            estado: normalizeLower(patientData.estado) || 'temporal',
            alias: normalizeUpper(patientData.alias) || undefined,
            cuil: normalizeText(patientData.cuil) || undefined,
            activo: true,
            tokens: buildTokens(documento, nombre, apellido, patientData.alias),
            contacto: Array.isArray(patientData.contacto) ? patientData.contacto as AndesContacto[] : [],
            direccion: Array.isArray(patientData.direccion) ? patientData.direccion as AndesDireccion[] : [],
        };
        patientStore.set(id, patient);
        return patient;
    }

    async getPatientFromMPI(id: string): Promise<AndesMPIPatient> {
        const patient = findPatient(id);
        if (!patient) {
            throw notFoundError();
        }
        return patient;
    }

    async updatePatientInMPI(id: string, data: Record<string, unknown>): Promise<AndesMPIPatient> {
        const current = findPatient(id);
        if (!current) {
            throw notFoundError();
        }

        const next: StoredPatient = { ...current };
        if (data.documento !== undefined) {
            next.documento = normalizeText(data.documento) || undefined;
        }
        if (data.nombre !== undefined) {
            next.nombre = normalizeUpper(data.nombre);
        }
        if (data.apellido !== undefined) {
            next.apellido = normalizeUpper(data.apellido);
        }
        if (data.sexo !== undefined) {
            next.sexo = normalizeSexo(data.sexo);
            next.genero = normalizeGenero(data.genero ?? next.genero, next.sexo);
        }
        if (data.genero !== undefined) {
            next.genero = normalizeGenero(data.genero, next.sexo);
        }
        if (data.estado !== undefined) {
            next.estado = normalizeLower(data.estado) || next.estado;
        }
        if (data.alias !== undefined) {
            next.alias = normalizeUpper(data.alias) || undefined;
        }
        if (data.cuil !== undefined) {
            next.cuil = normalizeText(data.cuil) || undefined;
        }
        if (data.fechaNacimiento !== undefined) {
            next.fechaNacimiento = toIsoDate(data.fechaNacimiento);
        }
        if (data.contacto !== undefined) {
            next.contacto = Array.isArray(data.contacto) ? data.contacto as AndesContacto[] : [];
        }
        if (data.direccion !== undefined) {
            next.direccion = Array.isArray(data.direccion) ? data.direccion as AndesDireccion[] : [];
        }

        next.tokens = buildTokens(next.documento, next.nombre, next.apellido, next.alias);
        patientStore.set(next.id, next);
        return next;
    }

    async deletePatientInMPI(id: string): Promise<void> {
        const patient = findPatient(id);
        if (!patient) {
            throw notFoundError();
        }
        patientStore.delete(patient.id);
    }

    async validatePatient(dni: string, _sexo: string): Promise<ValidatedPatient | null> {
        const patient = allPatients().find(item => item.documento === dni);
        if (!patient) {
            return null;
        }

        return {
            dni: patient.documento || '',
            nombre: patient.nombre,
            apellido: patient.apellido,
            sexo: patient.sexo.charAt(0).toUpperCase() + patient.sexo.slice(1).toLowerCase(),
            genero: patient.genero,
            fechaNacimiento: patient.fechaNacimiento || '',
            cuil: patient.cuil,
            idMPI: patient.id,
            direcciones: [],
        };
    }

    async getProfessionalFormacion(documento: string): Promise<AndesProfesionalDetalle | null> {
        return profileFixture(documento);
    }

    async getPharmacyByCuit(cuit: string): Promise<AndesFarmacia | null> {
        return pharmacyFixture(cuit);
    }

    async getPrescriptionsByPatient(
        _params: GetPrescriptionsByPatientParams,
    ): Promise<AndesPrescription[]> {
        return [];
    }

    async getPrescriptionsByProfessional(
        _params: GetPrescriptionsByProfessionalParams,
    ): Promise<AndesPrescription[]> {
        return [];
    }

    async getPrescriptionsByDni(
        _params: GetPrescriptionsByDniParams,
    ): Promise<AndesPrescription[]> {
        return [];
    }

    async verificarRecetaExistente(
        _dni: string,
        _conceptId: string,
        _sexo: string,
    ): Promise<unknown> {
        return [];
    }

    async sendPrescription(_payload: AndesInsumoPayload): Promise<unknown> {
        return {};
    }

    async updatePrescription(_body: Record<string, unknown>): Promise<unknown> {
        return {};
    }

    async suspendPrescription(_payload: AndesSuspendPayload): Promise<unknown> {
        return {};
    }
}
