import jwt from 'jsonwebtoken';
import { db } from './db.js';

function secret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return process.env.JWT_SECRET;
}

const cookie = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });

export function signIn(res, user) {
  const token = jwt.sign({ id: user.id }, secret(), { expiresIn: '7d' });
  res.cookie('token', token, { ...cookie(), maxAge: 7 * 24 * 60 * 60 * 1000 });
}

export const signOut = (res) => res.clearCookie('token', cookie());

export const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  company: u.company && { name: u.company.name, website: u.company.website, location: u.company.location, status: u.company.status },
});

// read from the database each time, so approval changes apply at once
export async function loadUser(req, res, next) {
  const { token } = req.cookies;
  if (token) {
    let payload;
    try {
      payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    } catch {
      signOut(res);
    }
    if (payload) req.user = await db.user.findUnique({ where: { id: payload.id }, include: { company: true } });
  }
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed' });
  next();
};

export function requireApproved(req, res, next) {
  if (req.user.company?.status !== 'APPROVED') {
    return res.status(403).json({ error: 'Your company is not approved yet' });
  }
  next();
}
