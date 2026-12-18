// An in-process PostgreSQL (PGlite) so tests never touch a real database.
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

export async function startDb(port = 54329) {
  const cwd = fileURLToPath(new URL('..', import.meta.url));
  const sql = execSync('npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script', {
    cwd,
    encoding: 'utf8',
  });
  const pg = await PGlite.create();
  await pg.exec(sql);
  const server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1' });
  await server.start();
  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=1&pgbouncer=true`;
  return async () => {
    await server.stop();
    await pg.close();
  };
}
