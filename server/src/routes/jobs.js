import { Router } from 'express';
import { db } from '../db.js';
import { id } from '../validate.js';

export const jobs = Router();

export const visible = { status: 'OPEN', company: { status: 'APPROVED' } };
const include = { company: { select: { name: true, website: true } } };
const contains = (q) => ({ contains: String(q).slice(0, 100), mode: 'insensitive' });

jobs.get('/', async (req, res) => {
  const { q, location } = req.query;
  res.json(
    await db.job.findMany({
      where: { ...visible, ...(q && { title: contains(q) }), ...(location && { location: contains(location) }) },
      include,
      orderBy: { createdAt: 'desc' },
      take: 100, // shortcut: no paging; add it past 100 open jobs
    }),
  );
});

jobs.get('/:id', async (req, res) => {
  const job = await db.job.findFirst({ where: { ...visible, id: id.parse(req.params.id) }, include });
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});
