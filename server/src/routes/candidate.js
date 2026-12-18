import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { db } from '../db.js';
import { requireRole } from '../auth.js';
import { extractCv } from '../cv.js';
import { recordDegrees, recordSkills } from '../dictionary.js';
import { saveCv } from '../storage.js';
import { totalYears } from '../profile.js';
import { id, schemas } from '../validate.js';
import { visible } from './jobs.js';

export const candidate = Router();
candidate.use(requireRole('CANDIDATE'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const cvLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `user-${req.user.id}`,
  message: { error: 'Too many uploads, try again later' },
});

const profileOf = (req) => db.candidateProfile.findUnique({ where: { userId: req.user.id } });

candidate.get('/profile', async (req, res) => res.json(await profileOf(req)));

candidate.put('/profile', async (req, res) => {
  const data = schemas.profile.parse(req.body);
  const experienceYears = totalYears(data.experience);
  await recordSkills(data.skills);
  await recordDegrees(data.education.map((e) => e.degree));
  res.json(await db.candidateProfile.update({ where: { userId: req.user.id }, data: { ...data, experienceYears } }));
});

candidate.post('/cv', cvLimit, upload.single('cv'), async (req, res) => {
  if (!req.file?.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return res.status(400).json({ error: 'Please upload a PDF file (max 2 MB)' });
  }
  const cvKey = await saveCv(req.file.buffer);
  await db.candidateProfile.update({ where: { userId: req.user.id }, data: { cvKey } });
  // extracted values are only returned; they are saved when the candidate submits the form
  res.json({ cvKey, ...(await extractCv(req.file.buffer)) });
});

candidate.get('/applications', async (req, res) => {
  res.json(
    await db.application.findMany({
      where: { candidateId: req.user.id },
      include: { job: { include: { company: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    }),
  );
});

candidate.get('/invitations', async (req, res) => {
  const rows = await db.invitation.findMany({
    where: { candidateId: req.user.id },
    include: { job: { include: { company: { select: { name: true, status: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  const applied = new Set(
    (await db.application.findMany({ where: { candidateId: req.user.id }, select: { jobId: true } })).map((a) => a.jobId),
  );
  res.json(
    rows.map(({ job: { company, ...job }, ...i }) => ({
      ...i,
      job: { ...job, company: { name: company.name } },
      applied: applied.has(i.jobId),
      open: job.status === 'OPEN' && company.status === 'APPROVED', // same rule as the public job list
    })),
  );
});

candidate.post('/jobs/:id/apply', async (req, res) => {
  const job = await db.job.findFirst({ where: { ...visible, id: id.parse(req.params.id) } });
  if (!job) return res.status(404).json({ error: 'Job not found' });
  const { cvKey } = await profileOf(req);
  if (!cvKey) return res.status(400).json({ error: 'Upload your CV first' });
  res.status(201).json(await db.application.create({ data: { jobId: job.id, candidateId: req.user.id, cvKey } }));
});
