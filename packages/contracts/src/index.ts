import { z } from 'zod';

export const ERROR_CODES = {
  VALIDATION_ERROR: {
    code: 'VALIDATION_ERROR',
    status: 400,
    retryable: false,
    docsPath: '/docs/errors/validation-error',
  },
  UNAUTHORIZED: {
    code: 'UNAUTHORIZED',
    status: 401,
    retryable: false,
    docsPath: '/docs/errors/unauthorized',
  },
  FORBIDDEN: {
    code: 'FORBIDDEN',
    status: 403,
    retryable: false,
    docsPath: '/docs/errors/forbidden',
  },
  NOT_FOUND: {
    code: 'NOT_FOUND',
    status: 404,
    retryable: false,
    docsPath: '/docs/errors/not-found',
  },
  NOT_ACCEPTABLE: {
    code: 'NOT_ACCEPTABLE',
    status: 406,
    retryable: false,
    docsPath: '/docs/errors/not-acceptable',
  },
  CONFLICT: {
    code: 'CONFLICT',
    status: 409,
    retryable: false,
    docsPath: '/docs/errors/conflict',
  },
  RATE_LIMITED: {
    code: 'RATE_LIMITED',
    status: 429,
    retryable: true,
    docsPath: '/docs/errors/rate-limited',
  },
  INTERNAL_ERROR: {
    code: 'INTERNAL_ERROR',
    status: 500,
    retryable: true,
    docsPath: '/docs/errors/internal-error',
  },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export const ErrorEnvelopeSchema = z.object({
  code: z.enum([
    'VALIDATION_ERROR',
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
    'NOT_ACCEPTABLE',
    'CONFLICT',
    'RATE_LIMITED',
    'INTERNAL_ERROR',
  ]),
  message: z.string(),
  hint: z.string(),
  docs_url: z.string(),
  request_id: z.string(),
  retryable: z.boolean(),
});

export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly hint: string;
  public readonly retryable: boolean;
  public readonly docsUrl: string;

  constructor(code: ErrorCode, message: string, hint: string) {
    super(message);
    this.name = 'AppError';
    const meta = ERROR_CODES[code];
    this.code = meta.code;
    this.status = meta.status;
    this.hint = hint;
    this.retryable = meta.retryable;
    this.docsUrl = meta.docsPath;
  }

  public toEnvelope(requestId: string): ErrorEnvelope {
    return {
      code: this.code,
      message: this.message,
      hint: this.hint,
      docs_url: this.docsUrl,
      request_id: requestId,
      retryable: this.retryable,
    };
  }
}

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export * from './auth.js';
export * from './orgs.js';
export * from './ai.js';
export * from './project.js';
