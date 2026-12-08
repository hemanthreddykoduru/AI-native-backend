import { randomBytes } from 'node:crypto';
import { AppError, type AuthUser } from '@repo/contracts';
import {
  ControlPlane,
  hashPassword,
  tokenHash,
  verifyPassword,
  type UserRecord,
} from '@repo/db';
import type { AuthService, AuthSession } from './auth-service.js';
import type { EmailAdapter } from './email.js';

export interface PostgresAuthServiceOptions {
  emailAdapter: EmailAdapter;
  now?: () => number;
  maxLoginAttempts?: number;
  lockoutMs?: number;
  tokenTtlMs?: number;
  sessionTtlMs?: number;
}

function toAuthUser(user: UserRecord): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === '23505'
  );
}

export class PostgresAuthService implements AuthService {
  private readonly emailAdapter: EmailAdapter;
  private readonly maxLoginAttempts: number;
  private readonly lockoutMs: number;
  private readonly tokenTtlMs: number;
  private readonly sessionTtlMs: number;

  constructor(
    private readonly controlPlane: ControlPlane,
    options: PostgresAuthServiceOptions,
  ) {
    this.emailAdapter = options.emailAdapter;
    this.maxLoginAttempts = options.maxLoginAttempts ?? 5;
    this.lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
    this.tokenTtlMs = options.tokenTtlMs ?? 60 * 60 * 1000;
    this.sessionTtlMs = options.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000;
  }

  public async signUp(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<{ user: AuthUser }> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.controlPlane.findUserByEmail(email);
    if (existing) {
      throw new AppError(
        'CONFLICT',
        'An account with this email already exists.',
        'Sign in or use a different email address.',
      );
    }

    const passwordHash = await hashPassword(input.password);
    let user: UserRecord;
    try {
      user = await this.controlPlane.createUser({
        email,
        name: input.name.trim(),
        passwordHash,
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new AppError(
          'CONFLICT',
          'An account with this email already exists.',
          'Sign in or use a different email address.',
        );
      }
      throw err;
    }

    const token = randomBytes(32).toString('hex');
    await this.controlPlane.createAuthToken({
      tokenHash: tokenHash(token),
      userId: user.id,
      kind: 'verify',
      expiresAt: new Date(Date.now() + this.tokenTtlMs),
    });
    await this.emailAdapter.send({
      to: user.email,
      subject: 'Verify your email',
      text: `Verification token: ${token}`,
    });

    return { user: toAuthUser(user) };
  }

  public async signIn(input: {
    email: string;
    password: string;
    ip?: string;
  }): Promise<{ user: AuthUser; session: AuthSession }> {
    const email = input.email.trim().toLowerCase();
    const rateKey = `${email}:${input.ip ?? 'unknown'}`;

    const attempt = await this.controlPlane.getAttempt(rateKey);
    if (attempt.lockedUntil > Date.now()) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many failed sign-in attempts.',
        'Wait before trying again.',
      );
    }

    const user = await this.controlPlane.findUserByEmail(email);
    const valid = user ? await verifyPassword(input.password, user.passwordHash) : false;

    if (!user || !valid) {
      const failure = await this.controlPlane.recordFailedAttempt(
        rateKey,
        this.maxLoginAttempts,
        this.lockoutMs,
      );
      if (failure.locked) {
        throw new AppError(
          'RATE_LIMITED',
          'Too many failed sign-in attempts.',
          'Wait before trying again.',
        );
      }
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid email or password.',
        'Check your credentials and try again.',
      );
    }

    await this.controlPlane.clearAttempts(rateKey);
    const session: AuthSession = {
      id: randomBytes(32).toString('hex'),
      userId: user.id,
      expiresAt: new Date(Date.now() + this.sessionTtlMs),
    };
    await this.controlPlane.createSession(session);

    return { user: toAuthUser(user), session };
  }

  public async verifyEmail(token: string): Promise<{ user: AuthUser }> {
    const userId = await this.controlPlane.consumeAuthToken(tokenHash(token), 'verify');
    if (!userId) {
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid or expired verification token.',
        'Request a new verification email.',
      );
    }
    const user = await this.controlPlane.markEmailVerified(userId);
    if (!user) {
      throw new AppError('NOT_FOUND', 'User not found.', 'Sign up again.');
    }
    return { user: toAuthUser(user) };
  }

  public async requestPasswordReset(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    const user = await this.controlPlane.findUserByEmail(normalized);
    if (!user) return;

    const token = randomBytes(32).toString('hex');
    await this.controlPlane.createAuthToken({
      tokenHash: tokenHash(token),
      userId: user.id,
      kind: 'reset',
      expiresAt: new Date(Date.now() + this.tokenTtlMs),
    });
    await this.emailAdapter.send({
      to: user.email,
      subject: 'Reset your password',
      text: `Reset token: ${token}`,
    });
  }

  public async resetPassword(input: { token: string; newPassword: string }): Promise<void> {
    const userId = await this.controlPlane.consumeAuthToken(tokenHash(input.token), 'reset');
    if (!userId) {
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid or expired password reset token.',
        'Request a new password reset.',
      );
    }
    await this.controlPlane.updatePassword(userId, await hashPassword(input.newPassword));
  }

  public async getSession(
    sessionId: string,
  ): Promise<{ user: AuthUser; session: AuthSession } | null> {
    const result = await this.controlPlane.getSession(sessionId);
    if (!result) return null;
    return {
      user: toAuthUser(result.user),
      session: {
        id: result.session.id,
        userId: result.session.userId,
        expiresAt: result.session.expiresAt,
      },
    };
  }

  public async signOut(sessionId: string): Promise<void> {
    await this.controlPlane.deleteSession(sessionId);
  }
}
