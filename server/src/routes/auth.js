import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { db } from '../db.js';
import { publicUser, signIn, signOut } from '../auth.js';
import { schemas } from '../validate.js';

export const auth = Router();

const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_LIMIT ?? 20), message: { error: 'Too many attempts, try again later' } });

async function register(res, { password, ...user }, extra) {
  const passwordHash = await bcrypt.hash(password, 10);
  const created = await db.user.create({ data: { ...user, passwordHash, ...extra }, include: { company: true } });
  signIn(res, created);
  res.status(201).json({ user: publicUser(created) });
}

auth.post('/register/candidate', limit, async (req, res) => {
  const { phone, ...user } = schemas.candidate.parse(req.body);
  await register(res, user, { role: 'CANDIDATE', profile: { create: { phone, contactEmail: user.email } } });
});

auth.post('/register/company', limit, async (req, res) => {
  const { companyName, website, location, ...user } = schemas.company.parse(req.body);
  await register(res, user, { role: 'COMPANY', company: { create: { name: companyName, website, location } } });
});

auth.post('/login', limit, async (req, res) => {
  const { email, password } = schemas.login.parse(req.body);
  const user = await db.user.findUnique({ where: { email }, include: { company: true } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  signIn(res, user);
  res.json({ user: publicUser(user) });
});

auth.post('/logout', (req, res) => {
  signOut(res);
  res.json({});
});

auth.get('/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));
