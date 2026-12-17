import request from 'supertest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { connectTestDB, disconnectTestDB, clearCollections } from '../helpers/db';
import { createApp } from '../helpers/app';
import { agendaAdminService } from '../../src/agenda/agenda-admin.service';
import { resetLoginRateLimiter } from '../../src/modules/jobs-admin/jobs-admin.rate-limit';
import {
    AGENDA_HOST,
    agendaRead,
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
});

describe('UI de administración Agendash 8', () => {
    it('sirve login local mínimo sin assets remotos', async () => {
        const res = await request(app).get('/agenda/login').set('Host', AGENDA_HOST);
        expect(res.status).toBe(200);
        expect(res.text).toContain('action="/agenda/auth/login"');
        expect(res.text).not.toMatch(/https?:\/\//);
    });

    it('admin carga la UI con assets locales desde el mismo origen', async () => {
        const { cookie } = await loginAgendaUser(app, 'admin', 'uiadmin');

        const withoutSlash = await agendaRead(request(app).get('/agenda'), cookie);
        expect(withoutSlash.status).toBe(302);
        expect(withoutSlash.headers.location).toBe('/agenda/');

        const page = await agendaRead(request(app).get('/agenda/'), cookie);
        expect(page.status).toBe(200);
        expect(page.text).toContain('<title>Agendash</title>');
        expect(page.text).toContain('./assets/');
        expect(page.text).not.toMatch(/https?:\/\//);

        const scriptMatch = page.text.match(/src="\.\/(assets\/[^"]+\.js)"/);
        const styleMatch = page.text.match(/href="\.\/(assets\/[^"]+\.css)"/);
        expect(scriptMatch).toBeTruthy();
        expect(styleMatch).toBeTruthy();

        const script = await agendaRead(request(app).get(`/agenda/${scriptMatch![1]}`), cookie);
        const style = await agendaRead(request(app).get(`/agenda/${styleMatch![1]}`), cookie);
        expect(script.status).toBe(200);
        expect(script.headers['content-type']).toMatch(/javascript/);
        expect(style.status).toBe(200);
        expect(style.headers['content-type']).toMatch(/css/);

        const api = await agendaRead(request(app).get('/agenda/api'), cookie);
        expect(api.status).toBe(200);
        expect(Array.isArray(api.body.overview)).toBe(true);
    });

    it('usuario sin permisos recibe 403 en UI y API', async () => {
        const { cookie } = await loginAgendaUser(app, 'auditor', 'uiauditor');
        const page = await agendaRead(request(app).get('/agenda/'), cookie);
        const api = await agendaRead(request(app).get('/agenda/api'), cookie);
        expect(page.status).toBe(403);
        expect(api.status).toBe(403);
    });

    it('la UI vieja y el puerto 3001 fueron retirados', () => {
        const root = join(__dirname, '../..');
        expect(existsSync(join(root, 'src/agenda-ui.ts'))).toBe(false);
        const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'));
        const scripts = Object.keys(pkg.scripts);
        expect(scripts.some(script => script.includes('agenda-ui'))).toBe(false);
        const envExample = readFileSync(join(root, '.env.example'), 'utf-8');
        expect(envExample).not.toContain('AGENDA_UI_PORT');
    });
});
