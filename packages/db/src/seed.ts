import { createDb } from './client.js';
import { environments, memberships, organizations, projects, users } from './schema.js';

async function seed(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('Refusing to run local dev seed in production.');
  }

  const url =
    process.env['DATABASE_URL'] ?? 'postgres://postgres:postgres@localhost:5432/baas_control';
  const { db, sql } = createDb(url);

  try {
    const [user] = await db
      .insert(users)
      .values({ email: 'dev@example.com', name: 'Local Developer' })
      .onConflictDoNothing()
      .returning();

    const [org] = await db
      .insert(organizations)
      .values({ name: 'Local Org', slug: 'local-org' })
      .onConflictDoNothing()
      .returning();

    if (user && org) {
      await db
        .insert(memberships)
        .values({ organizationId: org.id, userId: user.id, role: 'owner' })
        .onConflictDoNothing();

      const [project] = await db
        .insert(projects)
        .values({ organizationId: org.id, name: 'Demo Project', slug: 'demo-project' })
        .onConflictDoNothing()
        .returning();

      if (project) {
        await db
          .insert(environments)
          .values({
            organizationId: org.id,
            projectId: project.id,
            name: 'main',
            kind: 'main',
          })
          .onConflictDoNothing();
      }
    }
  } finally {
    await sql.end();
  }
}

await seed();
