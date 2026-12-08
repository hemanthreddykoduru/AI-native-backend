import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { AppError } from '@repo/contracts';

const BUCKET_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/;
const REF_RE = /^[a-z0-9]{6,32}$/;
const BUCKET_META = '.bucket.json';

interface BucketMeta {
  public: boolean;
}

const MIME_TYPES: Record<string, string> = {
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
};

export function contentTypeFor(key: string): string {
  const ext = key.split('.').at(-1)?.toLowerCase() ?? '';
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

export interface StoredObject {
  name: string;
  id: string;
  updated_at: string;
  created_at: string;
  last_accessed_at: string;
  metadata: { size: number; mimetype: string };
}

export interface StorageBucket {
  id: string;
  name: string;
  public: boolean;
  created_at: string;
  updated_at: string;
}

export class LocalObjectStorage {
  constructor(private readonly root: string) {}

  private bucketPath(ref: string, bucket: string): string {
    if (!REF_RE.test(ref)) {
      throw new AppError('VALIDATION_ERROR', 'Invalid project ref.', 'Check the project ref.');
    }
    if (!BUCKET_RE.test(bucket)) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Invalid bucket name.',
        'Use lowercase letters, numbers, dots, dashes or underscores.',
      );
    }
    return join(this.root, ref, bucket);
  }

  private objectPath(ref: string, bucket: string, key: string): string {
    const base = this.bucketPath(ref, bucket);
    if (!key || key.startsWith('/') || key.includes('\\')) {
      throw new AppError('VALIDATION_ERROR', 'Invalid object key.', 'Use a relative object path.');
    }
    const full = resolve(base, key);
    if (full !== base && !full.startsWith(base + sep)) {
      throw new AppError('VALIDATION_ERROR', 'Invalid object key.', 'Use a relative object path.');
    }
    return full;
  }

  public async put(
    ref: string,
    bucket: string,
    key: string,
    data: Uint8Array,
  ): Promise<{ key: string; size: number }> {
    const target = this.objectPath(ref, bucket, key);
    await mkdir(dirname(target), { recursive: true });
    const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
    await writeFile(temp, data);
    await rename(temp, target);
    return { key, size: data.byteLength };
  }

  public async get(ref: string, bucket: string, key: string): Promise<Uint8Array | null> {
    const target = this.objectPath(ref, bucket, key);
    try {
      return await readFile(target);
    } catch (err) {
      if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  private async readBucketMeta(ref: string, bucket: string): Promise<BucketMeta> {
    try {
      const raw = await readFile(join(this.bucketPath(ref, bucket), BUCKET_META), 'utf8');
      const parsed = JSON.parse(raw) as { public?: unknown };
      return { public: parsed.public === true };
    } catch (err) {
      if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT') {
        return { public: false };
      }
      throw err;
    }
  }

  public async isPublic(ref: string, bucket: string): Promise<boolean> {
    return (await this.readBucketMeta(ref, bucket)).public;
  }

  public async setBucketPublic(
    ref: string,
    bucket: string,
    isPublic: boolean,
  ): Promise<StorageBucket> {
    const dir = this.bucketPath(ref, bucket);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, BUCKET_META), JSON.stringify({ public: isPublic }));
    const info = await stat(dir);
    return {
      id: bucket,
      name: bucket,
      public: isPublic,
      created_at: info.birthtime.toISOString(),
      updated_at: info.mtime.toISOString(),
    };
  }

  public async createBucket(
    ref: string,
    bucket: string,
    isPublic = false,
  ): Promise<StorageBucket> {
    const dir = this.bucketPath(ref, bucket);
    await mkdir(dir, { recursive: true });
    if (isPublic) {
      await writeFile(join(dir, BUCKET_META), JSON.stringify({ public: true }));
    }
    const info = await stat(dir);
    const now = info.birthtime.toISOString();
    return { id: bucket, name: bucket, public: isPublic, created_at: now, updated_at: now };
  }

  public async removeBucket(ref: string, bucket: string): Promise<void> {
    await rm(this.bucketPath(ref, bucket), { recursive: true, force: true });
  }

  public async listBuckets(ref: string): Promise<StorageBucket[]> {
    if (!REF_RE.test(ref)) {
      throw new AppError('VALIDATION_ERROR', 'Invalid project ref.', 'Check the project ref.');
    }
    const root = join(this.root, ref);
    try {
      const entries = await readdir(root, { withFileTypes: true });
      const buckets: StorageBucket[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || !BUCKET_RE.test(entry.name)) continue;
        const info = await stat(join(root, entry.name));
        const meta = await this.readBucketMeta(ref, entry.name);
        buckets.push({
          id: entry.name,
          name: entry.name,
          public: meta.public,
          created_at: info.birthtime.toISOString(),
          updated_at: info.mtime.toISOString(),
        });
      }
      return buckets;
    } catch (err) {
      if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT') {
        return [];
      }
      throw err;
    }
  }

  public async list(
    ref: string,
    bucket: string,
    prefix = '',
    limit = 100,
    offset = 0,
  ): Promise<StoredObject[]> {
    const base = this.bucketPath(ref, bucket);
    const start = prefix ? this.objectPath(ref, bucket, prefix).replace(/\/+$/, '') : base;
    const objects: StoredObject[] = [];

    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (err) {
        if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT') {
          return;
        }
        throw err;
      }
      for (const entry of entries) {
        if (entry.name.endsWith('.tmp') || entry.name === BUCKET_META) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
          continue;
        }
        const info = await stat(full);
        const key = relative(base, full).split(sep).join('/');
        const stamp = info.mtime.toISOString();
        objects.push({
          name: key,
          id: key,
          created_at: info.birthtime.toISOString(),
          updated_at: stamp,
          last_accessed_at: info.atime.toISOString(),
          metadata: { size: info.size, mimetype: contentTypeFor(key) },
        });
      }
    };

    await walk(start);
    return objects
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(Math.max(offset, 0), Math.max(offset, 0) + Math.max(limit, 1));
  }

  public async delete(ref: string, bucket: string, key: string): Promise<boolean> {
    const target = this.objectPath(ref, bucket, key);
    try {
      await rm(target);
      return true;
    } catch (err) {
      if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT') {
        return false;
      }
      throw err;
    }
  }
}
