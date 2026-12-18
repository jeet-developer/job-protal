import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { popularSkills, skillLabels, suggestSkills } from '../dictionary.js';

// public: the skill box on the sign-up, profile and job forms asks for suggestions while someone types
export const skills = Router();
skills.use(rateLimit({ windowMs: 60 * 1000, limit: 120, message: { error: 'Too many requests, slow down' } }));

// [{ name, label }]: the popular ones when nothing is typed yet
skills.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 50);
  res.json(q ? await suggestSkills(q) : await popularSkills());
});

// every label at once, so the pages can show "PostgreSQL" for the stored key "postgresql"
skills.get('/labels', async (req, res) => res.json(await skillLabels()));
