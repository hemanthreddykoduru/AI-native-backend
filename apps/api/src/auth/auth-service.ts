import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AppError, type AuthUser } from '@repo/contracts';
import type { EmailAdapter } from './email.js';

const scryptAsync = promisify(scrypt);

export interface AuthSession {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface AuthService {
  signUp(input: { email: string; password: string; name: string }): Promise<{ user: AuthUser }>;
  signIn(input: {
    email: string;
    password: string;
    ip?: string;
  }): Promise<{ user: AuthUser; session: AuthSession }>;
  verifyEmail(token: string): Promise<{ user: AuthUser }>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(input: { token: string; newPassword: string }): Promise<void>;
  getSession(sessionId: string): Promise<{ user: AuthUser; session: AuthSession } | null>;
  signOut(sessionId: string): Promise<void>;
}

interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  emailVerified: boolean;
}

interface StoredToken {
  userId: string;
  kind: 'verify' | 'reset';
  expiresAt: number;
  used: boolean;
}

export interface AuthServiceOptions {
  emailAdapter: EmailAdapter;
  now?: () => number;
  maxLoginAttempts?: number;
  lockoutMs?: number;
  tokenTtlMs?: number;
  sessionTtlMs?: number;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  if (keyBuf.length !== derived.length) return false;
  return timingSafeEqual(keyBuf, derived);
}

export class InMemoryAuthService implements AuthService {
  private readonly usersByEmail = new Map<string, StoredUser>();
  private readonly usersById = new Map<string, StoredUser>();
  private readonly tokens = new Map<string, StoredToken>();
  private readonly sessions = new Map<string, AuthSession>();
  private readonly failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

  private readonly emailAdapter: EmailAdapter;
  private readonly now: () => number;
  private readonly maxLoginAttempts: number;
  private readonly lockoutMs: number;
  private readonly tokenTtlMs: number;
  private readonly sessionTtlMs: number;

  constructor(options: AuthServiceOptions) {
    this.emailAdapter = options.emailAdapter;
    this.now = options.now ?? (() => Date.now());
    this.maxLoginAttempts = options.maxLoginAttempts ?? 5;
    this.lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
    this.tokenTtlMs = options.tokenTtlMs ?? 60 * 60 * 1000;
    this.sessionTtlMs = options.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000;
  }

  private toAuthUser(u: StoredUser): AuthUser {
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      emailVerified: u.emailVerified,
    };
  }

  public async signUp(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<{ user: AuthUser }> {
    const email = input.email.trim().toLowerCase();
    if (this.usersByEmail.has(email)) {
      throw new AppError(
        'CONFLICT',
        'An account with this email already exists.',
        'Sign in or use a different email address.',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const user: StoredUser = {
      id: randomUUID(),
      email,
      name: input.name.trim(),
      passwordHash,
      emailVerified: false,
    };
    this.usersByEmail.set(email, user);
    this.usersById.set(user.id, user);

    const token = randomBytes(32).toString('hex');
    this.tokens.set(token, {
      userId: user.id,
      kind: 'verify',
      expiresAt: this.now() + this.tokenTtlMs,
      used: false,
    });

    await this.emailAdapter.send({
      to: user.email,
      subject: 'Verify your email',
      text: `Verification token: ${token}`,
    });

    return { user: this.toAuthUser(user) };
  }

  public async signIn(input: {
    email: string;
    password: string;
    ip?: string;
  }): Promise<{ user: AuthUser; session: AuthSession }> {
    const email = input.email.trim().toLowerCase();
    const rateKey = `${email}:${input.ip ?? 'unknown'}`;
    const attempt = this.failedAttempts.get(rateKey);

    if (attempt && attempt.lockedUntil > this.now()) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many failed sign-in attempts.',
        'Wait before trying again.',
      );
    }

    const user = this.usersByEmail.get(email);
    const valid = user ? await verifyPassword(input.password, user.passwordHash) : false;

    if (!user || !valid) {
      const nextCount = (attempt?.count ?? 0) + 1;
      const lockedUntil = nextCount >= this.maxLoginAttempts ? this.now() + this.lockoutMs : 0;
      this.failedAttempts.set(rateKey, { count: nextCount, lockedUntil });

      if (lockedUntil > 0) {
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

    this.failedAttempts.delete(rateKey);
    const session: AuthSession = {
      id: randomBytes(32).toString('hex'),
      userId: user.id,
      expiresAt: new Date(this.now() + this.sessionTtlMs),
    };
    this.sessions.set(session.id, session);

    return { user: this.toAuthUser(user), session };
  }

  public async verifyEmail(token: string): Promise<{ user: AuthUser }> {
    const record = this.tokens.get(token);
    if (!record || record.kind !== 'verify' || record.used || record.expiresAt <= this.now()) {
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid or expired verification token.',
        'Request a new verification email.',
      );
    }

    record.used = true;
    const user = this.usersById.get(record.userId);
    if (!user) {
      throw new AppError('NOT_FOUND', 'User not found.', 'Sign up again.');
    }

    user.emailVerified = true;
    return Promise.resolve({ user: this.toAuthUser(user) });
  }

  public async requestPasswordReset(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalized);
    if (!user) {
      return;
    }

    const token = randomBytes(32).toString('hex');
    this.tokens.set(token, {
      userId: user.id,
      kind: 'reset',
      expiresAt: this.now() + this.tokenTtlMs,
      used: false,
    });

    await this.emailAdapter.send({
      to: user.email,
      subject: 'Reset your password',
      text: `Reset token: ${token}`,
    });
  }

  public async resetPassword(input: { token: string; newPassword: string }): Promise<void> {
    const record = this.tokens.get(input.token);
    if (!record || record.kind !== 'reset' || record.used || record.expiresAt <= this.now()) {
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid or expired password reset token.',
        'Request a new password reset.',
      );
    }

    record.used = true;
    const user = this.usersById.get(record.userId);
    if (!user) {
      throw new AppError('NOT_FOUND', 'User not found.', 'Sign up again.');
    }

    user.passwordHash = await hashPassword(input.newPassword);
  }

  public async getSession(
    sessionId: string,
  ): Promise<{ user: AuthUser; session: AuthSession } | null> {
    const session = this.sessions.get(sessionId);
    if (!session || session.expiresAt.getTime() <= this.now()) {
      this.sessions.delete(sessionId);
      return Promise.resolve(null);
    }
    const user = this.usersById.get(session.userId);
    if (!user) return Promise.resolve(null);
    return Promise.resolve({ user: this.toAuthUser(user), session });
  }

  public async signOut(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
    await Promise.resolve();
  }
}
