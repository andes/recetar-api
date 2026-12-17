import mongoose from 'mongoose';
import { devLogger } from '../logger/dev-logger';

export interface AuditActor {
    id?: string;
    username?: string;
    roles?: string[];
}

export interface AuditEvent {
    action: string;
    entity?: string;
    entityId?: string;
    actor?: AuditActor;
    result?: 'success' | 'failure';
    reason?: string;
    data?: Record<string, unknown>;
    ip?: string;
    timestamp?: Date | string;
    [key: string]: unknown;
}

/**
 * Registra un evento de auditoría en la colección `auditEvents`.
 * Se usa la conexión cruda de Mongoose para no atar el esquema de auditoría
 * a un modelo de dominio.
 */
export async function recordAudit(event: AuditEvent): Promise<void> {
    const doc = {
        ...event,
        timestamp: event.timestamp ? new Date(event.timestamp) : new Date(),
    };
    const connection = mongoose.connection;
    if (connection.readyState === 1 && connection.db) {
        await connection.db.collection('auditEvents').insertOne(doc as Record<string, unknown>);
        return;
    }
    devLogger.logInfo('Evento de auditoría sin conexión a DB', doc as Record<string, unknown>);
}

/**
 * Variante segura para usar en el flujo de una request: un fallo de auditoría
 * se registra en logs pero no rompe la operación de negocio.
 */
export async function safeRecordAudit(event: AuditEvent): Promise<void> {
    try {
        await recordAudit(event);
    } catch (error) {
        devLogger.logError(error as Error, { action: event.action, entityId: event.entityId });
    }
}
