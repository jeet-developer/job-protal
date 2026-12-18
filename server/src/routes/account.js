import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { db } from '../db.js';
import { publicUser, requireRole } from '../auth.js';
import { schemas } from '../validate.js';

// settings for whoever is logged in, whatever the role
export const account = Router();
account.use(requireRole());

// these check a password, so they get the same brake as log in
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, message: { error: 'Too many attempts, try again later' } });
const wrongPassword = (res) => res.status(403).json({ error: 'Current password is wrong' });

account.put('/', limit, async (req, res) => {
  const { name, email, currentPassword, companyName, website, location } = schemas.details.parse(req.body);
  const { user } = req;
  if (email !== user.email && !(await bcrypt.compare(currentPassword, user.passwordHash))) return wrongPassword(res);
  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      name,
      email,
      // company details only mean something for a company account
      ...(user.company && { company: { update: { name: companyName ?? user.company.name, website: website ?? user.company.website, location: location ?? user.company.location } } }),
    },
    include: { company: true },
  });
  res.json({ user: publicUser(updated) });
});

account.put('/password', limit, async (req, res) => {
  const { currentPassword, newPassword } = schemas.password.parse(req.body);
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) return wrongPassword(res);
  await db.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } });
  res.json({});
});
