import { Router } from 'express';
import { db } from '../db.js';
import { requireRole } from '../auth.js';
import { kinds } from '../dictionary.js';
import { dictionaryRoutes } from './dictionaryRoutes.js';
import { id, schemas } from '../validate.js';

export const admin = Router();
admin.use(requireRole('ADMIN'));

admin.get('/companies', async (req, res) => {
  res.json(
    await db.company.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ status: 'asc' }, { id: 'desc' }],
    }),
  );
});

admin.patch('/companies/:id', async (req, res) => {
  const { status } = schemas.companyStatus.parse(req.body);
  res.json(await db.company.update({ where: { id: id.parse(req.params.id) }, data: { status } }));
});

for (const kind of kinds) dictionaryRoutes(admin, kind);
