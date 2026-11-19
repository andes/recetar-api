export function getDatabaseName(uri: string): string {
    const withoutQuery = uri.split('?')[0];
    const lastSlash = withoutQuery.lastIndexOf('/');
    return lastSlash >= 0 ? withoutQuery.slice(lastSlash + 1) : '';
}

export function isE2eDatabaseName(name: string): boolean {
    return /_e2e$/.test(name);
}
