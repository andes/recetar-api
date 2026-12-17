export async function waitFor(
    predicate: () => Promise<boolean> | boolean,
    timeoutMs = 5000,
    intervalMs = 50,
): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await predicate()) {
            return;
        }
        await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
    throw new Error(`Condición no cumplida en ${timeoutMs}ms`);
}
