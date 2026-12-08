import { createHmac, timingSafeEqual } from 'node:crypto';

export interface JwtPayload extends Record<string, unknown> {
  iss?: string;
  aud?: string;
  ref?: string;
  role?: string;
  sub?: string;
  email?: string;
  iat?: number;
  exp?: number;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64');
}

function sign(data: string, secret: string): string {
  return base64Url(createHmac('sha256', secret).update(data).digest());
}

export function signJwt(payload: JwtPayload, secret: string, expiresInSec?: number): string {
  const now = Math.floor(Date.now() / 1000);
  const body: JwtPayload = {
    ...payload,
    iat: payload.iat ?? now,
  };
  if (expiresInSec !== undefined) {
    body.exp = now + expiresInSec;
  }
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64Url(JSON.stringify(body));
  const signature = sign(`${header}.${claims}`, secret);
  return `${header}.${claims}.${signature}`;
}

export function verifyJwt(token: string, secret: string): JwtPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, claims, signature] = parts;
  if (!header || !claims || !signature) return null;

  const expected = sign(`${header}.${claims}`, secret);
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signature);
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(fromBase64Url(claims).toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;

  const parsed = payload as JwtPayload;
  if (typeof parsed.exp === 'number' && parsed.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return parsed;
}
