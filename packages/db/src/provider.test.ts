import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  LocalDockerDatabaseProvider,
  NeonDatabaseProvider,
  type DatabaseProvider,
} from './provider.js';

const MASTER_KEY = randomBytes(32);

describe.each<[string, DatabaseProvider]>([
  ['local-docker', new LocalDockerDatabaseProvider()],
  ['neon', new NeonDatabaseProvider()],
])('DatabaseProvider contract (%s)', (_name, provider) => {
  it('provisions a database and creates/deletes isolated preview branches', async () => {
    const db = await provider.provisionDatabase({
      projectId: 'proj-1',
      region: 'ap-southeast-2',
      kmsKeyId: '32a3ec6a-f3af-4155-b242-2a7100198ef6',
      masterKey: MASTER_KEY,
    });

    expect(db.status).toBe('ready');
    expect(db.region).toBe('ap-southeast-2');

    const mainConn = decryptSecret(db.encryptedConnectionString, MASTER_KEY);
    expect(mainConn).toContain('postgres://');

    const preview = await provider.createBranch({
      database: db,
      name: 'preview-1',
      kind: 'preview',
      ttlMinutes: 30,
      masterKey: MASTER_KEY,
    });

    expect(preview.kind).toBe('preview');
    expect(preview.expiresAt).toBeTruthy();

    const previewConn = decryptSecret(preview.encryptedConnectionString, MASTER_KEY);
    expect(previewConn).not.toBe(mainConn);

    await provider.deleteBranch(preview.id);
  });
});

describe('envelope encryption', () => {
  it('encrypts and decrypts secrets and rejects tampering', () => {
    const secret = 'postgres://user:supersecret@host:5432/db';
    const ciphertext = encryptSecret(secret, MASTER_KEY);
    expect(ciphertext).not.toContain('supersecret');
    expect(decryptSecret(ciphertext, MASTER_KEY)).toBe(secret);

    const tampered = ciphertext.slice(0, -2) + 'ff';
    expect(() => decryptSecret(tampered, MASTER_KEY)).toThrow();
  });
});
