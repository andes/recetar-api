import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createUser } from './factories';

export const AGENDA_HOST = 'localhost:4000';
export const AGENDA_ORIGIN = 'http://localhost:4000';

export function getSetCookieHeader(res: request.Response, name = 'agenda_session'): string {
    const raw = res.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
    return cookies.find(cookie => cookie.startsWith(`${name}=`)) || '';
}

export function cookiePair(res: request.Response, name = 'agenda_session'): string {
    const header = getSetCookieHeader(res, name);
    return header.split(';')[0];
}

export async function withAgendaHeaders<T extends request.Test>(test: T): Promise<T> {
    return test.set('Host', AGENDA_HOST);
}

export function agendaMutation<T extends request.Test>(test: T, cookie: string): T {
    return test
        .set('Host', AGENDA_HOST)
        .set('Origin', AGENDA_ORIGIN)
        .set('Cookie', cookie) as T;
}

export function agendaRead<T extends request.Test>(test: T, cookie: string): T {
    return test
        .set('Host', AGENDA_HOST)
        .set('Cookie', cookie) as T;
}

export async function createUserAndSessionRoles(roleType: string, username: string): Promise<{ user: any; cookie: string }> {
    const user = await createUser({
        roleType,
        username,
        email: `${username}@test.com`,
        password: 'password123',
    });
    const now = Math.floor(Date.now() / 1000);
    const token = jwt.sign(
        {
            iss: 'recetar.andes',
            sub: user._id.toString(),
            usrn: user.username,
            bsname: user.businessName,
            rl: [roleType],
            iat: now,
            exp: now + 3600,
        },
        process.env.JWT_SECRET || 'test-jwt-secret',
        { algorithm: 'HS256' },
    );
    return { user, cookie: `agenda_session=${token}` };
}

export async function loginAgendaUser(
    app: any,
    roleType: string,
    username: string,
): Promise<{ user: any; cookie: string; loginRes: request.Response }> {
    const user = await createUser({
        roleType,
        username,
        email: `${username}@test.com`,
        password: 'password123',
    });
    const loginRes = await request(app)
        .post('/agenda/auth/login')
        .set('Host', AGENDA_HOST)
        .send({ identifier: username, password: 'password123' });
    return {
        user,
        cookie: cookiePair(loginRes),
        loginRes,
    };
}
