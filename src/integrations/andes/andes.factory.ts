import { AndesClient, AndesClientConfig } from './andes.client';
import { MockAndesClient } from './andes.mock';

export function createAndesClient(config: AndesClientConfig): AndesClient {
    if (process.env.E2E_MODE === '1') {
        return new MockAndesClient(config);
    }
    return new AndesClient(config);
}
