import { mkdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import postgres from 'postgres';

export type DbRow = Record<string, unknown>;

export interface DbSession {
  query<T extends DbRow = DbRow>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
}

export interface DbEngine extends DbSession {
  transaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

class Mutex {
  private tail: Promise<void> = Promise.resolve();

  public run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn, fn);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

class PgliteEngine implements DbEngine {
  private readonly mutex = new Mutex();

  constructor(private readonly pg: PGlite) {}

  public query<T extends DbRow = DbRow>(text: string, params?: unknown[]): Promise<T[]> {
    return this.mutex.run(async () => {
      const result = await this.pg.query<T>(text, (params ?? []) as never[]);
      return result.rows;
    });
  }

  public exec(text: string): Promise<void> {
    return this.mutex.run(async () => {
      await this.pg.exec(text);
    });
  }

  public transaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      await this.pg.exec('BEGIN');
      try {
        const tx: DbSession = {
          query: async <R extends DbRow = DbRow>(text: string, params?: unknown[]) => {
            const result = await this.pg.query<R>(text, (params ?? []) as never[]);
            return result.rows;
          },
          exec: async (text: string) => {
            await this.pg.exec(text);
          },
        };
        const result = await fn(tx);
        await this.pg.exec('COMMIT');
        return result;
      } catch (err) {
        await this.pg.exec('ROLLBACK').catch(() => undefined);
        throw err;
      }
    });
  }

  public close(): Promise<void> {
    return this.mutex.run(async () => {
      await this.pg.close();
    });
  }
}

class PostgresEngine implements DbEngine {
  constructor(private readonly sql: postgres.Sql) {}

  public async query<T extends DbRow = DbRow>(text: string, params?: unknown[]): Promise<T[]> {
    const rows: unknown = await this.sql.unsafe(text, (params ?? []) as never[]);
    return rows as T[];
  }

  public async exec(text: string): Promise<void> {
    await this.sql.unsafe(text);
  }

  public async transaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T> {
    const result = await this.sql.begin(async (tx) => {
      const session: DbSession = {
        query: async <R extends DbRow = DbRow>(text: string, params?: unknown[]) => {
          const rows: unknown = await tx.unsafe(text, (params ?? []) as never[]);
          return rows as R[];
        },
        exec: async (text: string) => {
          await tx.unsafe(text);
        },
      };
      return fn(session);
    });
    return result as unknown as T;
  }

  public async close(): Promise<void> {
    await this.sql.end({ timeout: 5 });
  }
}

export async function openPgliteEngine(dataDir?: string): Promise<DbEngine> {
  if (dataDir) {
    await mkdir(dataDir, { recursive: true });
  }
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  return new PgliteEngine(pg);
}

export function openPostgresEngine(connectionString: string): DbEngine {
  const sql = postgres(connectionString, { max: 10, onnotice: () => undefined });
  return new PostgresEngine(sql);
}

export async function openEngine(options: {
  connectionString?: string | undefined;
  dataDir?: string | undefined;
}): Promise<DbEngine> {
  if (options.connectionString) {
    return openPostgresEngine(options.connectionString);
  }
  return openPgliteEngine(options.dataDir);
}
