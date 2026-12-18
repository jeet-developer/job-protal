import { Router } from 'express';
import { db } from '../db.js';
import { requireApproved, requireRole } from '../auth.js';
import { normalizeSkills, rankCandidates } from '../skills.js';
import { recordSkills } from '../dictionary.js';
import { id, schemas } from '../validate.js';

export const company = Router();
company.use(requireRole('COMPANY'), requireApproved);

const notFound = (res) => res.status(404).json({ error: 'Not found' });
const ownJob = (req) => db.job.findFirst({ where: { id: id.parse(req.params.id), companyId: req.user.company.id } });

company.get('/jobs', async (req, res) => {
  res.json(
    await db.job.findMany({
      where: { companyId: req.user.company.id },
      include: { _count: { select: { applications: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  );
});

company.post('/jobs', async (req, res) => {
  const data = schemas.job.parse(req.body);
  await recordSkills(data.requiredSkills);
  res.status(201).json(await db.job.create({ data: { ...data, companyId: req.user.company.id } }));
});

company.get('/jobs/:id', async (req, res) => {
  const job = await ownJob(req);
  return job ? res.json(job) : notFound(res);
});

company.put('/jobs/:id', async (req, res) => {
  const job = await ownJob(req);
  if (!job) return notFound(res);
  const data = schemas.job.parse(req.body);
  await recordSkills(data.requiredSkills);
  res.json(await db.job.update({ where: { id: job.id }, data }));
});

const applicantsOf = async (where) => {
  const rows = await db.application.findMany({
    where,
    include: { job: { select: { id: true, title: true } }, candidate: { select: { name: true, email: true, profile: true } } },
    orderBy: { createdAt: 'desc' },
  });
  // send the CV that came with this application, not the candidate's newest one
  return rows.map(({ candidate: { profile, ...c }, ...a }) => ({ ...a, candidate: { ...c, ...profile, cvKey: undefined } }));
};

company.get('/jobs/:id/applications', async (req, res) => {
  const job = await ownJob(req);
  if (!job) return notFound(res);
  res.json(await applicantsOf({ jobId: job.id }));
});

// everyone who applied to any job of this company, newest first
company.get('/applications', async (req, res) => {
  res.json(await applicantsOf({ job: { companyId: req.user.company.id } }));
});

// search among candidates who ticked "searchable": no contact details or CV, those come with an application
company.get('/candidates', async (req, res) => {
  const { q, skills, minExperience } = req.query;
  const wanted = normalizeSkills(String(skills ?? '').split(','));
  const profiles = await db.candidateProfile.findMany({
    where: {
      searchable: true,
      ...(wanted.length && { skills: { hasEvery: wanted } }),
      ...(minExperience && { experienceYears: { gte: Math.max(0, Number(minExperience) || 0) } }),
      ...(q && { user: { name: { contains: String(q).slice(0, 100), mode: 'insensitive' } } }),
    },
    include: { user: { select: { name: true } } },
    orderBy: { experienceYears: 'desc' },
    take: 50, // shortcut: no paging; add it past 50 matches
  });
  res.json(
    profiles.map((p) => ({
      id: p.userId,
      name: p.user.name,
      skills: p.skills,
      experienceYears: p.experienceYears,
      experience: p.experience.slice(0, 3).map(({ role, company }) => ({ role, company })),
      education: p.education.map(({ degree, field }) => ({ degree, field })),
    })),
  );
});

company.patch('/applications/:id', async (req, res) => {
  const { status } = schemas.applicationStatus.parse(req.body);
  const { count } = await db.application.updateMany({
    where: { id: id.parse(req.params.id), job: { companyId: req.user.company.id } },
    data: { status },
  });
  return count ? res.json({ status }) : notFound(res);
});

// ask a candidate to apply: lands in their inbox. Only people who opted in to being found can be invited
company.post('/jobs/:id/invite', async (req, res) => {
  const job = await ownJob(req);
  if (!job) return notFound(res);
  if (job.status !== 'OPEN') return res.status(400).json({ error: 'Open the job before inviting people' });
  const { candidateId, message } = schemas.invite.parse(req.body);
  const profile = await db.candidateProfile.findFirst({ where: { userId: candidateId, searchable: true } });
  if (!profile) return notFound(res);
  const key = { jobId_candidateId: { jobId: job.id, candidateId } };
  if (await db.application.findUnique({ where: key })) return res.status(409).json({ error: 'This person already applied' });
  if (await db.invitation.findUnique({ where: key })) return res.status(409).json({ error: 'You already invited this person' });
  await db.invitation.create({ data: { jobId: job.id, candidateId, message } });
  res.status(201).json({});
});

company.get('/jobs/:id/top', async (req, res) => {
  const job = await ownJob(req);
  if (!job) return notFound(res);
  // shortcut: ranks in memory; move to SQL past a few thousand candidates
  const profiles = await db.candidateProfile.findMany({
    where: {
      skills: { hasSome: job.requiredSkills },
      OR: [{ searchable: true }, { user: { applications: { some: { jobId: job.id } } } }],
    },
    include: { user: { select: { name: true, applications: { where: { jobId: job.id }, select: { id: true } }, invitations: { where: { jobId: job.id }, select: { id: true } } } } },
  });
  // name, skills and experience only: contact details and CV come with an application
  const candidates = profiles.map((p) => ({
    id: p.userId,
    name: p.user.name,
    skills: p.skills,
    experienceYears: p.experienceYears,
    applied: p.user.applications.length > 0,
    invited: p.user.invitations.length > 0,
  }));
  res.json(rankCandidates(job, candidates));
});
