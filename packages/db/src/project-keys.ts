import { randomBytes } from 'node:crypto';
import { signJwt } from './jwt.js';

export interface ProjectCredentials {
  ref: string;
  jwtSecret: string;
  anonKey: string;
  serviceKey: string;
}

export function generateProjectRef(): string {
  return randomBytes(10).toString('hex');
}

export function createProjectCredentials(): ProjectCredentials {
  const ref = generateProjectRef();
  const jwtSecret = randomBytes(32).toString('hex');
  const anonKey = signJwt({ iss: 'baas', ref, role: 'anon' }, jwtSecret);
  const serviceKey = signJwt({ iss: 'baas', ref, role: 'service_role' }, jwtSecret);
  return { ref, jwtSecret, anonKey, serviceKey };
}

export function signProjectUserToken(
  project: { ref: string; jwtSecret: string },
  user: { id: string; email: string },
  expiresInSec = 60 * 60,
): string {
  return signJwt(
    {
      iss: 'baas',
      ref: project.ref,
      role: 'authenticated',
      sub: user.id,
      email: user.email,
    },
    project.jwtSecret,
    expiresInSec,
  );
}
