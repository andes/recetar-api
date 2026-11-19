import { readFileSync, globSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';

const API_PREFIX = process.env.API_URI_PREFIX || process.env.API_URI_PRFIX || '/api';

function readDocsFile(relativePath: string): string | null {
    try {
        return readFileSync(join(process.cwd(), relativePath), 'utf-8');
    } catch {
        return null;
    }
}

const baseSpec: Record<string, unknown> = {
    openapi: '3.0.3',
    info: {
        title: 'RecetAR API',
        version: '1.0.0',
        description: readDocsFile('docs/index.md') || 'RecetAR API',
    },
    servers: [
        { url: `http://localhost:${process.env.PORT || 4000}${API_PREFIX}`, description: 'Local' },
    ],
    'x-tagGroups': [
        {
            name: 'Endpoints',
            tags: ['Autenticación', 'Prescripciones', 'Pacientes', 'Profesionales',
                   'Farmacéuticos', 'Farmacias', 'Insumos', 'Prácticas', 'Stock', 'Certificados',
                   'Usuarios', 'Sistema'],
        },
        {
            name: 'Integraciones',
            tags: ['Andes', 'Praxys', 'Praxys Eventos'],
        },
    ],
};

const MERGE_KEYS = ['paths', 'components', 'tags', 'security'] as const;

function mergeComponents(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...existing, ...incoming };
    const nestedKeys = ['schemas', 'responses', 'parameters', 'securitySchemes'];

    for (const key of nestedKeys) {
        const existingValue = existing[key];
        const incomingValue = incoming[key];
        if (!existingValue && !incomingValue) {
            continue;
        }

        const existingRecord = typeof existingValue === 'object' && existingValue !== null
            ? existingValue as Record<string, unknown>
            : {};
        const incomingRecord = typeof incomingValue === 'object' && incomingValue !== null
            ? incomingValue as Record<string, unknown>
            : {};

        merged[key] = { ...existingRecord, ...incomingRecord };
    }

    return merged;
}

function mergeYamlIntoSpec(spec: Record<string, unknown>, yamlDoc: Record<string, unknown>): void {
    for (const key of MERGE_KEYS) {
        const value = yamlDoc[key];
        if (value === undefined) { continue; }

        if (key === 'tags' && Array.isArray(value)) {
            const existing = (spec[key] ?? []) as unknown[];
            spec[key] = existing.concat(value as unknown[]);
        } else if (key === 'components' && typeof value === 'object' && value !== null) {
            const existing = (spec[key] ?? {}) as Record<string, unknown>;
            spec[key] = mergeComponents(existing, value as Record<string, unknown>);
        } else if (typeof value === 'object' && value !== null) {
            const existing = (spec[key] ?? {}) as Record<string, unknown>;
            spec[key] = { ...existing, ...value as Record<string, unknown> };
        }
    }
}

export function buildOpenApiSpec(): Record<string, unknown> {
    const spec: Record<string, unknown> = { ...baseSpec };

    const yamlFiles = globSync('src/{modules,integrations,routes}/**/*.openapi.yaml');
    for (const filePath of yamlFiles) {
        const doc = load(readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
        mergeYamlIntoSpec(spec, doc);
    }

    resolveDescriptionFiles(spec);

    return spec;
}

function resolveDescriptionFiles(obj: unknown): void {
    if (typeof obj !== 'object' || obj === null) { return; }

    if (Array.isArray(obj)) {
        obj.forEach(resolveDescriptionFiles);
        return;
    }

    const record = obj as Record<string, unknown>;

    if ('x-description-file' in record && typeof record['x-description-file'] === 'string') {
        const content = readDocsFile(record['x-description-file'] as string);
        record['description'] = content
            || `*Documentation not found: ${record['x-description-file']}*`;
        delete record['x-description-file'];
    }

    for (const key of Object.keys(record)) {
        resolveDescriptionFiles(record[key]);
    }
}

// zod-to-openapi integration
let _registry: OpenAPIRegistry | null = null;

export function getZodRegistry(): OpenAPIRegistry {
    if (!_registry) {
        _registry = new OpenAPIRegistry();
    }
    return _registry;
}

export function generateZodComponents(): Record<string, unknown> {
    const registry = getZodRegistry();
    const generator = new OpenApiGeneratorV3(registry.definitions);
    return generator.generateComponents();
}
