import mongoose from 'mongoose';
import { context, trace } from '@opentelemetry/api';
import { createAuditLogger } from '@andes/log/audit';
import type { AuditEvent } from '@andes/log/audit';
import { getRequestContext } from '../context/request-context';

let auditLogger: ReturnType<typeof createAuditLogger> | null = null;

/**
 * Devuelve el logger de auditoría, creado de forma diferida sobre la conexión
 * de Mongo de la app (la conexión ya está lista cuando se procesan requests).
 */
export function getAuditLogger(): ReturnType<typeof createAuditLogger> {
    if (!auditLogger) {
        auditLogger = createAuditLogger({ connection: mongoose.connection });
    }
    return auditLogger;
}

/**
 * Registra un evento de auditoría correlacionándolo con el canal operacional:
 * rellena `traceId` desde el span OTel activo y `requestId` desde el request
 * actual, cuando están disponibles.
 */
export async function recordAudit(event: AuditEvent): Promise<void> {
    const span = trace.getSpan(context.active());
    const spanTraceId = span?.spanContext().traceId;
    const traceId = spanTraceId && spanTraceId !== '00000000000000000000000000000000' ? spanTraceId : undefined;
    const { requestId } = getRequestContext();

    await getAuditLogger().log({
        ...event,
        ...(traceId ? { traceId } : {}),
        ...(requestId ? { requestId } : {}),
    });
}
