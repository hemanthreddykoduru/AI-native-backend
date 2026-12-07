import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES, ErrorEnvelopeSchema } from './index.js';

describe('contracts error envelope', () => {
  it('registers all required error codes with valid metadata', () => {
    expect(ERROR_CODES.VALIDATION_ERROR.status).toBe(400);
    expect(ERROR_CODES.UNAUTHORIZED.status).toBe(401);
    expect(ERROR_CODES.FORBIDDEN.status).toBe(403);
    expect(ERROR_CODES.NOT_FOUND.status).toBe(404);
    expect(ERROR_CODES.INTERNAL_ERROR.status).toBe(500);
    expect(ERROR_CODES.INTERNAL_ERROR.retryable).toBe(true);
  });

  it('serializes AppError into a valid ErrorEnvelope', () => {
    const err = new AppError('NOT_FOUND', 'Project not found', 'Verify the project ID.');
    const envelope = err.toEnvelope('req-123');
    const parsed = ErrorEnvelopeSchema.parse(envelope);
    expect(parsed).toEqual({
      code: 'NOT_FOUND',
      message: 'Project not found',
      hint: 'Verify the project ID.',
      docs_url: '/docs/errors/not-found',
      request_id: 'req-123',
      retryable: false,
    });
  });
});
