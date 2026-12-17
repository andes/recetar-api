import { ApiError } from './base.error';

export class TooManyRequestsError extends ApiError {
    constructor(messageKey = 'errors.auth.tooManyAttempts') {
        super(429, 'TOO_MANY_REQUESTS', messageKey);
    }
}
