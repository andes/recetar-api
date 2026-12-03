import { requestContextMiddleware, getRequestContext } from '../../../src/shared/context/request-context';
import type { Request, Response, NextFunction } from 'express';

describe('requestContextMiddleware', () => {
    it('expone requestId en el contexto dentro del request', () => {
        const req = { request_id: 'req-123' } as unknown as Request;
        const res = {} as Response;
        let captured: string | undefined;

        const next: NextFunction = () => {
            captured = getRequestContext().requestId;
        };

        requestContextMiddleware(req, res, next);

        expect(captured).toBe('req-123');
    });

    it('deja requestId undefined si no hay request_id', () => {
        const req = {} as Request;
        const res = {} as Response;
        let captured: string | undefined;

        const next: NextFunction = () => {
            captured = getRequestContext().requestId;
        };

        requestContextMiddleware(req, res, next);

        expect(captured).toBeUndefined();
    });
});
