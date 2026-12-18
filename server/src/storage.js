import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// shortcut: local disk; switch to S3-compatible storage before deploying (free hosts lose files).
// shortcut: replaced CVs are never deleted; add cleanup if disk use matters.
const dir = () => process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads', import.meta.url));

export async function saveCv(buffer) {
  const key = `${randomUUID()}.pdf`;
  await mkdir(dir(), { recursive: true });
  await writeFile(path.join(dir(), key), buffer);
  return key;
}

// only call with a key that was found in the database
export const cvPath = (key) => path.resolve(dir(), key);
