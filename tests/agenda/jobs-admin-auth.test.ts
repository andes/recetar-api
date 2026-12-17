import request from 'supertest';
import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createApp } from '../helpers/app';
import { createUser } from '../helpers/factories';
import { agendaAdminService } from '../../src/agenda/agenda-admin.service';
import { resetLoginRateLimiter } from '../../src/modules/jobs-admin/jobs-admin.rate-limit';
import { resetRevokedAgendaTokens } from '../../src/modules/jobs-admin/jobs-admin.session';
import {
    AGENDA_HOST,
    AGENDA_ORIGIN,
    agendaMutation,
    agendaRead,
    cookiePair,
    getSetCookieHeader,
    loginAgendaUser,
} from '../helpers/agenda-admin';

jest.setTimeout(20000);

let app: ReturnType<typeof createApp>;

beforeAll(async () => {
    await connectTestDB();
    app = createApp();
});

afterAll(async () => {
    await agendaAdminService.close();
    await disconnectTestDB();
});

beforeEach(async () => {
    await clearCollections();
    resetLoginRateLimiter();
    resetRevokedAgendaTokens();
    delete process.env.AGENDA_COOKIE_SECURE;
    delete process.env.AGENDA_LOGIN_MAX_ATTEMPTS;
});

describe('Sesión de administración de jobs', () => {
    it('login exitoso emite cookie httpOnly, SameSite=Strict y Path=/agenda', async () => {
        const { loginRes, cookie } = await loginAgendaUser(app, 'admin', 'adminjobs1');
        expect(loginRes.status).toBe(200);
        expect(loginRes.body.status).toBe('success');
        expect(cookie.startsWith('agenda_session=')).toBe(true);
        const header = getSetCookieHeader(loginRes);
        expect(header).toMatch(/HttpOnly/i);
        expect(header).toMatch(/SameSite=Strict/i);
        expect(header).toMatch(/Path=\/agenda/i);
    });

    it('en producción la cookie incluye Secure', async () => {
        const previous = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        try {
            const { loginRes } = await loginAgendaUser(app, 'admin', 'adminjobs2');
            expect(loginRes.status).toBe(200);
            expect(getSetCookieHeader(loginRes)).toMatch(/Secure/i);
        } finally {
            process.env.NODE_ENV = previous;
            delete process.env.AGENDA_COOKIE_SECURE;
        }
    });

    it('credenciales inválidas responden 401 sin crear sesión', async () => {
        await createUser({ roleType: 'admin', username: 'badlogin', email: 'badlogin@test.com' });
        const res = await request(app)
            .post('/agenda/auth/login')
            .set('Host', AGENDA_HOST)
            .send({ identifier: 'badlogin', password: 'incorrecta' });

        expect(res.status).toBe(401);
        expect(getSetCookieHeader(res)).toBe('');
    });

    it('sin sesión los endpoints de administración responden 401 y la UI redirige al login', async () => {
        const apiRes = await request(app).get('/agenda/api').set('Host', AGENDA_HOST);
        const configRes = await request(app).get('/agenda/api/config').set('Host', AGENDA_HOST);
        const uiRes = await request(app)
            .get('/agenda/')
            .set('Host', AGENDA_HOST)
            .set('Accept', 'text/html');

        expect(apiRes.status).toBe(401);
        expect(configRes.status).toBe(401);
        expect(uiRes.status).toBe(302);
        expect(uiRes.headers.location).toBe('/agenda/login');
    });

    it('cookie alterada o expirada responde 401', async () => {
        const res = await request(app)
            .get('/agenda/api')
            .set('Host', AGENDA_HOST)
            .set('Cookie', 'agenda_session=token-invalido');

        expect(res.status).toBe(401);
    });

    it('logout limpia cookie e invalida la sesión', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'adminlogout');

        const logoutRes = await agendaMutation(
            request(app).post('/agenda/auth/logout'),
            cookie,
        );
        expect(logoutRes.status).toBe(200);
        expect(getSetCookieHeader(logoutRes)).toMatch(/agenda_session=;/);

        const afterOldCookie = await agendaRead(request(app).get('/agenda/api'), cookie);
        expect(afterOldCookie.status).toBe(401);
        const withoutCookie = await request(app).get('/agenda/api').set('Host', AGENDA_HOST);
        expect(withoutCookie.status).toBe(401);
    });

    it('mutación sin Origin/Referer válido responde 403 y con Origin válido funciona', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'admincsrf');

        const noOrigin = await request(app)
            .post('/agenda/api/jobs/run-now')
            .set('Host', AGENDA_HOST)
            .set('Cookie', cookie)
            .send({ name: 'vencimiento-recetas' });
        expect(noOrigin.status).toBe(403);

        const wrongOrigin = await request(app)
            .post('/agenda/api/jobs/run-now')
            .set('Host', AGENDA_HOST)
            .set('Origin', 'http://evil.example')
            .set('Cookie', cookie)
            .send({ name: 'vencimiento-recetas' });
        expect(wrongOrigin.status).toBe(403);

        const valid = await request(app)
            .post('/agenda/api/jobs/run-now')
            .set('Host', AGENDA_HOST)
            .set('Origin', AGENDA_ORIGIN)
            .set('Cookie', cookie)
            .send({ name: 'vencimiento-recetas' });
        expect(valid.status).toBe(200);
        expect(valid.body.status).toBe('success');
    });

    it('rechaza intentos repetidos de login con 429', async () => {
        process.env.AGENDA_LOGIN_MAX_ATTEMPTS = '3';
        await createUser({ roleType: 'admin', username: 'ratelimit', email: 'ratelimit@test.com' });

        for (let i = 0; i < 3; i++) {
            const res = await request(app)
                .post('/agenda/auth/login')
                .set('Host', AGENDA_HOST)
                .send({ identifier: 'ratelimit', password: 'mal' });
            expect(res.status).toBe(401);
        }
        const blocked = await request(app)
            .post('/agenda/auth/login')
            .set('Host', AGENDA_HOST)
            .send({ identifier: 'ratelimit', password: 'mal' });
        expect(blocked.status).toBe(429);

        resetLoginRateLimiter();
        const ok = await request(app)
            .post('/agenda/auth/login')
            .set('Host', AGENDA_HOST)
            .send({ identifier: 'ratelimit', password: 'password123' });
        expect(ok.status).toBe(200);
        expect(cookiePair(ok)).toContain('agenda_session=');
    });
});
