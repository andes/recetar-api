import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../errors';
import { ApiResponse } from '../api-response';
import { t, tOptional } from '../lang';
import { devLogger } from '../logger/dev-logger';

function resolveApiErrorMessage(error: ApiError): { message: string; description?: string } {
    const translatedMessage = error.messageKey ? tOptional(error.messageKey) : undefined;

    if (translatedMessage) {
        const descriptionKey = error.messageKey
            ? error.messageKey.replace(/^errors\./, 'descriptions.')
            : undefined;
        return {
            message: translatedMessage,
            description: descriptionKey ? tOptional(descriptionKey) : undefined,
        };
    }

    // Errores 5xx sin mensaje traducido (Praxys, Mongo, configuración, etc.):
    // el detalle técnico queda en logs y al usuario se le responde un texto genérico.
    if (error.statusCode >= 500) {
        devLogger.logError(new Error(error.message), { code: error.code, statusCode: error.statusCode });
        return {
            message: t('errors.internal.default'),
            description: tOptional('descriptions.internal.default'),
        };
    }

    return { message: error.message };
}

export const errorHandler = (
    error: Error,
    _request: Request,
    response: Response,
    _next: NextFunction
): void => {
    if (error instanceof ApiError) {
        const { message, description } = resolveApiErrorMessage(error);

        response.status(error.statusCode).json(
            ApiResponse.error(error.code, message, error.details, description)
        );
        return;
    }

    devLogger.logError(error instanceof Error ? error : new Error(String(error)));
    response.status(500).json(
        ApiResponse.error('INTERNAL_ERROR', t('errors.internal.default'), undefined, tOptional('descriptions.internal.default'))
    );
};
