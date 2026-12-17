import { Request, Response, NextFunction, CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import User from '../../models/user.model';
import { AuthError, ForbiddenError } from '../../shared/errors';
import { extractRoleNames } from '../../shared/middlewares/auth.types';

export const AGENDA_SESSION_COOKIE = 'agenda_session';
export const AGENDA_COOKIE_PATH = '/agenda';

const revokedTokens = new Map<string, number>();

function cleanupRevokedTokens(): void {
    const now = Date.now();
    for (const [token, expiresAt] of revokedTokens.entries()) {
        if (expiresAt <= now) {
            revokedTokens.delete(token);
        }
    }
}

export function revokeAgendaToken(token?: string): void {
    if (!token) {
        return;
    }
    cleanupRevokedTokens();
    let expiresAt = Date.now() + getTokenLifetimeMs();
    try {
        const decoded = jwt.decode(token) as { exp?: number } | null;
        if (decoded?.exp) {
            expiresAt = decoded.exp * 1000;
        }
    } catch {
        // Si no se puede decodificar, se guarda hasta el tiempo de vida configurado.
    }
    revokedTokens.set(token, expiresAt);
}

export function isAgendaTokenRevoked(token: string): boolean {
    cleanupRevokedTokens();
    return revokedTokens.has(token);
}

export function resetRevokedAgendaTokens(): void {
    revokedTokens.clear();
}

export function parseCookies(header?: string): Record<string, string> {
    if (!header) {
        return {};
    }
    return header.split(';').reduce<Record<string, string>>((cookies, part) => {
        const separator = part.indexOf('=');
        if (separator === -1) {
            return cookies;
        }
        const name = part.slice(0, separator).trim();
        const rawValue = part.slice(separator + 1).trim();
        if (!name) {
            return cookies;
        }
        try {
            cookies[name] = decodeURIComponent(rawValue);
        } catch {
            cookies[name] = rawValue;
        }
        return cookies;
    }, {});
}

export function getCookie(req: Request, name: string): string | undefined {
    return parseCookies(req.headers.cookie)[name];
}

export function isSecureCookie(): boolean {
    if (process.env.AGENDA_COOKIE_SECURE === 'true') {
        return true;
    }
    if (process.env.AGENDA_COOKIE_SECURE === 'false') {
        return false;
    }
    return process.env.NODE_ENV === 'production';
}

export function getTokenLifetimeMs(): number {
    const lifetimeHours = parseInt(process.env.TOKEN_LIFETIME || '1', 10);
    const safeHours = Number.isFinite(lifetimeHours) && lifetimeHours > 0 ? lifetimeHours : 1;
    return safeHours * 60 * 60 * 1000;
}

export function sessionCookieOptions(maxAge?: number): CookieOptions {
    return {
        httpOnly: true,
        secure: isSecureCookie(),
        sameSite: 'strict',
        path: AGENDA_COOKIE_PATH,
        ...(maxAge !== undefined ? { maxAge } : {}),
    };
}

function wantsHtml(req: Request): boolean {
    const accept = req.headers.accept || '';
    return req.method === 'GET' && accept.includes('text/html');
}

export const checkAgendaSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = getCookie(req, AGENDA_SESSION_COOKIE);
    if (!token) {
        if (wantsHtml(req)) {
            res.redirect(302, '/agenda/login');
            return;
        }
        return next(new AuthError('errors.auth.default'));
    }
    if (isAgendaTokenRevoked(token)) {
        return next(new AuthError('errors.auth.invalidToken'));
    }

    let payload: any;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET || '', { algorithms: ['HS256'] });
    } catch {
        return next(new AuthError('errors.auth.invalidToken'));
    }

    if (!payload || typeof payload === 'string' || !payload.sub) {
        return next(new AuthError('errors.auth.invalidToken'));
    }

    const user = await User.findById(payload.sub)
        .populate({ path: 'roles', select: 'role' })
        .exec();
    if (!user) {
        return next(new AuthError('errors.auth.default'));
    }

    (user as any).roleNames = extractRoleNames(user.roles as unknown as Array<{ role?: string }>);
    req.user = user;
    next();
};

function getExpectedHosts(req: Request): string[] {
    const hosts: string[] = [];
    const forwardedHost = req.headers['x-forwarded-host'];
    if (typeof forwardedHost === 'string' && forwardedHost.length > 0) {
        hosts.push(forwardedHost.split(',')[0].trim().toLowerCase());
    }
    const host = req.headers.host;
    if (typeof host === 'string' && host.length > 0) {
        hosts.push(host.trim().toLowerCase());
    }
    return hosts.filter(Boolean);
}

export const validateCsrf = (req: Request, _res: Response, next: NextFunction): void => {
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        return next();
    }

    const source = req.headers.origin || req.headers.referer;
    if (!source || typeof source !== 'string') {
        return next(new ForbiddenError('errors.forbidden.invalidCsrf'));
    }

    let parsed: URL;
    try {
        parsed = new URL(source);
    } catch {
        return next(new ForbiddenError('errors.forbidden.invalidCsrf'));
    }

    const expectedHosts = getExpectedHosts(req);
    if (expectedHosts.length === 0 || !expectedHosts.includes(parsed.host.toLowerCase())) {
        return next(new ForbiddenError('errors.forbidden.invalidCsrf'));
    }
    next();
};
