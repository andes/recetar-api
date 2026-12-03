import { AsyncLocalStorage } from 'async_hooks';
import type { Request, Response, NextFunction } from 'express';

interface RequestContext {
    requestId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Obtiene el contexto del request actual (requestId si está disponible). */
export function getRequestContext(): RequestContext {
    return storage.getStore() ?? {};
}

/**
 * Middleware que expone el request_id (fijado por wideEventMiddleware) al
 * resto del request a través de AsyncLocalStorage, para que la auditoría
 * pueda correlacionar sin recibir `req` explícitamente.
 */
export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const requestId = req.request_id;
    storage.run({ requestId }, () => next());
}
