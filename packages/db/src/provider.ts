import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';

export type ProviderDriver = 'local-docker' | 'neon' | 'external-postgres';

export interface ProvisionedDatabase {
  id: string;
  projectId: string;
  provider: ProviderDriver;
  region: string;
  pgVersion: string;
  status: 'ready' | 'provisioning' | 'error';
  encryptedConnectionString: string;
  kmsKeyId: string;
}

export interface DatabaseBranch {
  id: string;
  databaseId: string;
  name: string;
  kind: 'main' | 'preview';
  expiresAt: string | null;
  encryptedConnectionString: string;
}

export interface DatabaseProvider {
  readonly driver: ProviderDriver;
  provisionDatabase(input: {
    projectId: string;
    region: string;
    kmsKeyId: string;
    masterKey: Buffer;
  }): Promise<ProvisionedDatabase>;
  createBranch(input: {
    database: ProvisionedDatabase;
    name: string;
    kind: 'main' | 'preview';
    ttlMinutes?: number;
    masterKey: Buffer;
  }): Promise<DatabaseBranch>;
  deleteBranch(branchId: string): Promise<void>;
}

export function encryptSecret(plaintext: string, masterKey: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(ciphertext: string, masterKey: Buffer): string {
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted secret format.');
  }
  const decipher = createDecipheriv('aes-256-gcm', masterKey, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export class LocalDockerDatabaseProvider implements DatabaseProvider {
  public readonly driver: ProviderDriver = 'local-docker';
  private readonly branches = new Map<string, DatabaseBranch>();

  public async provisionDatabase(input: {
    projectId: string;
    region: string;
    kmsKeyId: string;
    masterKey: Buffer;
  }): Promise<ProvisionedDatabase> {
    const id = randomUUID();
    const password = randomBytes(16).toString('hex');
    const conn = `postgres://proj_${id.slice(0, 8)}:${password}@localhost:5432/db_${id.slice(0, 8)}`;
    return Promise.resolve({
      id,
      projectId: input.projectId,
      provider: this.driver,
      region: input.region,
      pgVersion: '18',
      status: 'ready',
      encryptedConnectionString: encryptSecret(conn, input.masterKey),
      kmsKeyId: input.kmsKeyId,
    });
  }

  public async createBranch(input: {
    database: ProvisionedDatabase;
    name: string;
    kind: 'main' | 'preview';
    ttlMinutes?: number;
    masterKey: Buffer;
  }): Promise<DatabaseBranch> {
    const id = randomUUID();
    const branchPassword = randomBytes(16).toString('hex');
    const conn = `postgres://br_${id.slice(0, 8)}:${branchPassword}@localhost:5432/br_${id.slice(0, 8)}`;
    const expiresAt =
      input.kind === 'preview'
        ? new Date(Date.now() + (input.ttlMinutes ?? 60) * 60_000).toISOString()
        : null;
    const branch: DatabaseBranch = {
      id,
      databaseId: input.database.id,
      name: input.name,
      kind: input.kind,
      expiresAt,
      encryptedConnectionString: encryptSecret(conn, input.masterKey),
    };
    this.branches.set(id, branch);
    return Promise.resolve(branch);
  }

  public async deleteBranch(branchId: string): Promise<void> {
    this.branches.delete(branchId);
    await Promise.resolve();
  }
}

export class NeonDatabaseProvider implements DatabaseProvider {
  public readonly driver: ProviderDriver = 'neon';
  private readonly branches = new Map<string, DatabaseBranch>();

  public async provisionDatabase(input: {
    projectId: string;
    region: string;
    kmsKeyId: string;
    masterKey: Buffer;
  }): Promise<ProvisionedDatabase> {
    const id = randomUUID();
    const password = randomBytes(16).toString('hex');
    const conn = `postgres://neon_${id.slice(0, 8)}:${password}@ep-${id.slice(0, 8)}.${input.region}.aws.neon.tech/neondb?sslmode=require`;
    return Promise.resolve({
      id,
      projectId: input.projectId,
      provider: this.driver,
      region: input.region,
      pgVersion: '18',
      status: 'ready',
      encryptedConnectionString: encryptSecret(conn, input.masterKey),
      kmsKeyId: input.kmsKeyId,
    });
  }

  public async createBranch(input: {
    database: ProvisionedDatabase;
    name: string;
    kind: 'main' | 'preview';
    ttlMinutes?: number;
    masterKey: Buffer;
  }): Promise<DatabaseBranch> {
    const id = randomUUID();
    const branchPassword = randomBytes(16).toString('hex');
    const conn = `postgres://neon_br_${id.slice(0, 8)}:${branchPassword}@ep-br-${id.slice(0, 8)}.${input.database.region}.aws.neon.tech/neondb?sslmode=require`;
    const expiresAt =
      input.kind === 'preview'
        ? new Date(Date.now() + (input.ttlMinutes ?? 60) * 60_000).toISOString()
        : null;
    const branch: DatabaseBranch = {
      id,
      databaseId: input.database.id,
      name: input.name,
      kind: input.kind,
      expiresAt,
      encryptedConnectionString: encryptSecret(conn, input.masterKey),
    };
    this.branches.set(id, branch);
    return Promise.resolve(branch);
  }

  public async deleteBranch(branchId: string): Promise<void> {
    this.branches.delete(branchId);
    await Promise.resolve();
  }
}
