import bcrypt from 'bcryptjs';
import Professional from '../../src/modules/professionals/professionals.model';
import Role from '../../src/models/role.model';
import User from '../../src/models/user.model';
import { RoleName, seedRoles } from '../../src/shared/seed/roles';

interface E2eOrganization {
    _id: string;
    nombre: string;
    direccion: string;
    provincia?: string;
    ambito?: 'publico' | 'privado';
}

interface E2eUserSeed {
    role: RoleName;
    username: string;
    password: string;
    email: string;
    businessName: string;
    cuil?: string;
    pin?: string;
    organizaciones?: E2eOrganization[];
}

const DEFAULT_PASSWORD = '12345678';

const PROFESSIONAL_ORGANIZATIONS: E2eOrganization[] = [
    {
        _id: 'e2e-org-publica',
        nombre: 'ORGANIZACION PUBLICA FICTICIA E2E',
        direccion: 'Calle Ficticia 123',
        provincia: 'Neuquén',
        ambito: 'publico',
    },
    {
        _id: 'e2e-org-privada',
        nombre: 'ORGANIZACION PRIVADA FICTICIA E2E',
        direccion: 'Calle Ficticia 456',
        provincia: 'Neuquén',
        ambito: 'privado',
    },
];

function readUser(
    role: RoleName,
    envSuffix: string,
    defaults: {
        username: string;
        password: string;
        businessName: string;
        cuil?: string;
        pin?: string;
        organizaciones?: E2eOrganization[];
    },
): E2eUserSeed {
    return {
        role,
        username: process.env[`E2E_USER_${envSuffix}`] || defaults.username,
        password: process.env[`E2E_PASS_${envSuffix}`] || defaults.password,
        email: process.env[`E2E_${envSuffix}_EMAIL`] || `e2e.${role}@recetar.local`,
        businessName: process.env[`E2E_${envSuffix}_BUSINESS_NAME`] || defaults.businessName,
        cuil: process.env[`E2E_${envSuffix}_CUIL`] || defaults.cuil,
        pin: process.env[`E2E_${envSuffix}_PIN`] || defaults.pin,
        organizaciones: defaults.organizaciones,
    };
}

function buildSeeds(): E2eUserSeed[] {
    const seeds: E2eUserSeed[] = [
        readUser('professional', 'PROFESSIONAL', {
            username: '99999999',
            password: DEFAULT_PASSWORD,
            businessName: 'PROFESIONAL E2E',
            cuil: '20999999999',
            pin: process.env.E2E_PROFESSIONAL_PIN || '',
            organizaciones: PROFESSIONAL_ORGANIZATIONS,
        }),
        readUser('pharmacist', 'PHARMACIST', {
            username: 'farmacia.e2e',
            password: '11111111',
            businessName: 'FARMACIA FICTICIA E2E',
            cuil: process.env.E2E_PHARMACY_CUIL || '27999999994',
        }),
        readUser('auditor', 'AUDITOR', {
            username: 'auditor.e2e',
            password: DEFAULT_PASSWORD,
            businessName: 'AUDITOR FICTICIO E2E',
        }),
        readUser('admin', 'ADMIN', {
            username: 'admin.e2e',
            password: DEFAULT_PASSWORD,
            businessName: 'ADMIN FICTICIO E2E',
        }),
    ];

    const pinUsername = process.env.E2E_USER_PIN;
    const pinPassword = process.env.E2E_PASS_PIN;
    if (pinUsername && pinPassword) {
        seeds.push({
            role: 'professional',
            username: pinUsername,
            password: pinPassword,
            email: process.env.E2E_PIN_EMAIL || 'e2e.pin@recetar.local',
            businessName: process.env.E2E_PIN_BUSINESS_NAME || 'PROFESIONAL PIN E2E',
            cuil: process.env.E2E_PIN_CUIL || process.env.E2E_PROFESSIONAL_CUIL || '20999999999',
            pin: process.env.E2E_PIN_VALUE || '1234',
            organizaciones: PROFESSIONAL_ORGANIZATIONS,
        });
    }

    const usernames = new Set<string>();
    for (const seed of seeds) {
        if (usernames.has(seed.username)) {
            throw new Error(
                `El usuario E2E "${seed.username}" está repetido. Usá nombres distintos para auditor y admin.`,
            );
        }
        usernames.add(seed.username);
    }

    return seeds;
}

async function upsertUser(seed: E2eUserSeed): Promise<void> {
    const role = await Role.findOne({ role: seed.role }).exec();
    if (!role) {
        throw new Error(`No existe el rol "${seed.role}". Ejecutá seedRoles antes de sembrar usuarios.`);
    }

    let user = await User.findOne({ username: seed.username }).exec();
    const data = {
        username: seed.username,
        email: seed.email,
        businessName: seed.businessName,
        cuil: seed.cuil,
        isActive: true,
        passwordCreatedAt: new Date(),
        roles: [role._id],
        organizaciones: seed.organizaciones || [],
    };

    if (!user) {
        user = new User({ ...data, password: seed.password });
    } else {
        user.set(data);
        user.password = seed.password;
    }

    if (seed.pin) {
        user.securityPin = {
            hash: await bcrypt.hash(seed.pin, 10),
            isActive: true,
        };
    } else {
        user.securityPin = { hash: '', isActive: false };
    }

    await user.save();
    await Role.updateOne({ _id: role._id }, { $addToSet: { users: user._id } }).exec();
}

export async function seedE2e(): Promise<void> {
    await seedRoles();
    await User.createIndexes();
    await Role.createIndexes();
    await Professional.createIndexes();

    const seeds = buildSeeds();
    for (const seed of seeds) {
        await upsertUser(seed);
    }
}
