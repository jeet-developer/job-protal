import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { ZodError } from 'zod';
import { db } from './db.js';
import { loadUser, requireRole } from './auth.js';
import { cvPath } from './storage.js';
import { auth } from './routes/auth.js';
import { jobs } from './routes/jobs.js';
import { company } from './routes/company.js';
import { candidate } from './routes/candidate.js';
import { admin } from './routes/admin.js';
import { account } from './routes/account.js';
import { skills } from './routes/skills.js';
import { degrees } from './routes/degrees.js';
import { Conflict } from './dictionary.js';

async function downloadCv(req, res) {
  const { key } = req.params;
  const { id, role, company: own } = req.user;
  const allowed =
    (await db.application.findFirst({
      where: {
        cvKey: key,
        ...(role === 'CANDIDATE' && { candidateId: id }),
        // -1 matches nothing; a company that is not approved gets no CVs
        ...(role === 'COMPANY' && { job: { companyId: own?.status === 'APPROVED' ? own.id : -1 } }),
      },
    })) ?? (await db.candidateProfile.findFirst({ where: { cvKey: key, ...(role !== 'ADMIN' && { userId: id }) } }));
  if (!allowed) return res.status(403).json({ error: 'Not allowed' });
  res.download(cvPath(key), 'cv.pdf');
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '100kb' }), cookieParser(), loadUser);

  app.get('/api/health', async (req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  });
  app.use('/api/auth', auth);
  app.use('/api/jobs', jobs);
  app.use('/api/company', company);
  app.use('/api/candidate', candidate);
  app.use('/api/admin', admin);
  app.use('/api/account', account);
  app.use('/api/skills', skills);
  app.use('/api/degrees', degrees);
  app.get('/api/cv/:key', requireRole(), downloadCv);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  const dist = fileURLToPath(new URL('../../client/dist', import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: dist }));
  }

  app.use((err, req, res, next) => {
    if (err instanceof ZodError) {
      const { path, message } = err.issues[0];
      return res.status(400).json({ error: `${path.join('.')}: ${message}` });
    }
    if (err instanceof Conflict) return res.status(409).json({ error: err.message, existing: err.existing });
    if (err.code === 'P2002') return res.status(409).json({ error: 'This already exists' });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File is larger than 2 MB' });
    if (err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
