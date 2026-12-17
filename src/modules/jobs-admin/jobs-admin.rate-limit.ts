import { Request, Response, NextFunction } from 'express';
import { TooManyRequestsError } from '../../shared/errors';

interface AttemptEntry {
    count: number;
    resetAt: number;
}

const attempts = new Map<string, AttemptEntry>();

function maxAttempts(): number {
    const raw = process.env.AGENDA_LOGIN_MAX_ATTEMPTS;
    const parsed = parseInt(raw || '5', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

function windowMs(): number {
    const raw = process.env.AGENDA_LOGIN_WINDOW_MS;
    const parsed = parseInt(raw || '900000', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 900000;
}

export function loginRateLimitKey(req: Request): string {
    const identifier = typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim().toLowerCase()
        : '';
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    return `${ip}:${identifier}`;
}

export function resetLoginRateLimiter(): void {
    attempts.clear();
}

export function checkLoginRateLimit(req: Request, _res: Response, next: NextFunction): void {
    const key = loginRateLimitKey(req);
    const now = Date.now();
    const entry = attempts.get(key);
    if (entry && entry.resetAt <= now) {
        attempts.delete(key);
    }
    const current = attempts.get(key);
    if (current && current.count >= maxAttempts()) {
        return next(new TooManyRequestsError());
    }
    next();
}

export function recordLoginFailure(req: Request): void {
    const key = loginRateLimitKey(req);
    const now = Date.now();
    const entry = attempts.get(key);
    if (!entry || entry.resetAt <= now) {
        attempts.set(key, { count: 1, resetAt: now + windowMs() });
        return;
    }
    entry.count += 1;
}

export function resetLoginAttempts(req: Request): void {
    attempts.delete(loginRateLimitKey(req));
}
