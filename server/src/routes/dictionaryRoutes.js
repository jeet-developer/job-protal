import { addEntry, approveEntry, checkEntry, editEntry, findEntry, listEntries, mergeEntry } from '../dictionary.js';
import { id, schemas } from '../validate.js';

const notFound = (res) => res.status(404).json({ error: 'Not found' });

/** The admin screens for one dictionary: list and search, add, edit, approve and merge. `kind` is "skills" or "degrees". */
export function dictionaryRoutes(router, kind) {
  const base = `/${kind}`;

  router.get(base, async (req, res) => res.json(await listEntries(kind, String(req.query.q ?? '').slice(0, 100))));

  // "does this already exist?", asked while the admin types in the add form
  router.get(`${base}/check`, async (req, res) => res.json(await checkEntry(kind, String(req.query.name ?? '').slice(0, 100))));

  router.post(base, async (req, res) => res.status(201).json(await addEntry(kind, schemas.entry.parse(req.body))));

  router.put(`${base}/:id`, async (req, res) => {
    const current = await findEntry(kind, id.parse(req.params.id));
    if (!current) return notFound(res);
    await editEntry(kind, current, schemas.entry.parse(req.body));
    res.json({});
  });

  router.post(`${base}/:id/approve`, async (req, res) => {
    const { label } = schemas.approve.parse(req.body ?? {});
    return (await approveEntry(kind, id.parse(req.params.id), label)) ? res.json({}) : notFound(res);
  });

  router.post(`${base}/:id/merge`, async (req, res) => {
    const { into } = schemas.merge.parse(req.body);
    const fromId = id.parse(req.params.id);
    if (into === fromId) return res.status(400).json({ error: 'Cannot be merged into itself' });
    const [from, target] = await Promise.all([findEntry(kind, fromId), findEntry(kind, into)]);
    if (!from || !target) return notFound(res);
    if (target.status !== 'APPROVED') return res.status(400).json({ error: 'Approve the one you are merging into first' });
    await mergeEntry(kind, from, target);
    res.json({});
  });
}
