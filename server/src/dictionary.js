import { db } from './db.js';
import { setAliases } from './skills.js';
import { setDegrees } from './degrees.js';

/** A name or spelling that is already taken. `existing` is the entry that has it. */
export class Conflict extends Error {
  constructor(message, existing) {
    super(message);
    this.existing = existing;
  }
}

// The skill and degree dictionaries work the same way, so one set of functions serves both.
// A skill's name is a lower case key; a degree's name is how it is written. Both have other spellings (aliases, lower case).
const KINDS = {
  skills: {
    table: 'Skill',
    model: () => db.skill,
    labelled: true,
    key: (s) => s.trim().toLowerCase().replace(/\s+/g, ' '),
    // how many profiles and jobs use the name
    uses: (a) => `((SELECT count(*) FROM "CandidateProfile" p WHERE ${a}.name = ANY(p.skills)) + (SELECT count(*) FROM "Job" j WHERE ${a}.name = ANY(j."requiredSkills")))::int`,
    // swap `from` for `to` everywhere it is used; the GROUP BY drops a duplicate when the person already had `to`
    rewrite: (from, to) => {
      const swap = (column) => `ARRAY(SELECT x FROM unnest(array_replace(${column}, $1, $2)) WITH ORDINALITY AS t(x, o) GROUP BY x ORDER BY min(o))`;
      return [
        db.$executeRawUnsafe(`UPDATE "CandidateProfile" SET skills = ${swap('skills')} WHERE $1 = ANY(skills)`, from, to),
        db.$executeRawUnsafe(`UPDATE "Job" SET "requiredSkills" = ${swap('"requiredSkills"')} WHERE $1 = ANY("requiredSkills")`, from, to),
      ];
    },
  },
  degrees: {
    table: 'Degree',
    model: () => db.degree,
    labelled: false,
    key: (s) => s.trim().replace(/\s+/g, ' '),
    uses: (a) => `(SELECT count(*) FROM "CandidateProfile" p, jsonb_array_elements(p.education) e WHERE e->>'degree' = ${a}.name)::int`,
    rewrite: (from, to) => [
      db.$executeRawUnsafe(
        `UPDATE "CandidateProfile" SET education = (
           SELECT jsonb_agg(CASE WHEN e->>'degree' = $1 THEN jsonb_set(e, '{degree}', to_jsonb($2::text)) ELSE e END ORDER BY o)
           FROM jsonb_array_elements(education) WITH ORDINALITY AS t(e, o))
         WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(education) e WHERE e->>'degree' = $1)`,
        from, to,
      ),
    ],
  },
};

const like = (s) => s.replace(/[\\%_]/g, '\\$&');

/** Reads the approved entries into memory, so normalizeSkills and canonicalDegree can stay synchronous. */
export async function loadDictionary() {
  const skills = await db.skill.findMany({ where: { status: 'APPROVED' }, select: { name: true, aliases: true } });
  setAliases(Object.fromEntries(skills.flatMap(({ name, aliases }) => aliases.map((a) => [a, name]))));
  const degrees = await db.degree.findMany({ where: { status: 'APPROVED' }, select: { name: true, aliases: true } });
  setDegrees(Object.fromEntries(degrees.flatMap(({ name, aliases }) => [[name.toLowerCase(), name], ...aliases.map((a) => [a, name])])));
}

/** Skills and degrees nobody has seen before wait in their dictionary as PENDING until an admin approves or merges them. */
export const recordSkills = (names) => (names.length ? db.skill.createMany({ data: names.map((name) => ({ name })), skipDuplicates: true }) : null);
export const recordDegrees = (names) => {
  const clean = [...new Set(names.filter(Boolean))];
  return clean.length ? db.degree.createMany({ data: clean.map((name) => ({ name })), skipDuplicates: true }) : null;
};

/** skill name (the matching key) -> label (how it is shown), for every approved skill that has one. */
export async function skillLabels() {
  const rows = await db.skill.findMany({ where: { status: 'APPROVED', NOT: { label: '' } }, select: { name: true, label: true } });
  return Object.fromEntries(rows.map((r) => [r.name, r.label]));
}

/** The most used approved skills: what the skill box shows before anything is typed. */
export const popularSkills = (limit = 12) =>
  db.$queryRawUnsafe(`SELECT s.name, s.label, COALESCE(s.aliases, ARRAY[]::text[]) AS aliases FROM "Skill" s WHERE s.status = 'APPROVED' ORDER BY ${KINDS.skills.uses('s')} DESC, s.name LIMIT ${Number(limit)}`);

/** Approved skills whose name or another spelling contains the text; names that start with it come first. */
export const suggestSkills = (q) => db.$queryRaw`
  SELECT name, label, COALESCE(aliases, ARRAY[]::text[]) AS aliases FROM "Skill"
  WHERE status = 'APPROVED'
    AND (name ILIKE ${`%${like(q)}%`} OR EXISTS (SELECT 1 FROM unnest(aliases) a WHERE a ILIKE ${`%${like(q)}%`}))
  ORDER BY (name ILIKE ${`${like(q)}%`}) DESC, name
  LIMIT 8`;

/** Every approved degree name, for the suggestion list on the profile form. */
export const degreeNames = async () => (await db.degree.findMany({ where: { status: 'APPROVED' }, select: { name: true }, orderBy: { name: 'asc' }, take: 200 })).map((d) => d.name);

// ---- admin side, for both kinds ----

/** The entry that already has this text as its name, one of its spellings or (skills) its label, if any. */
async function findSame(kind, text, exceptId = 0) {
  const k = KINDS[kind];
  const key = text.trim().toLowerCase();
  const rows = await db.$queryRawUnsafe(
    `SELECT id, name, ${k.labelled ? 'label' : "''"} AS label, status FROM "${k.table}"
     WHERE id <> $2 AND (lower(name) = $1 OR $1 = ANY(aliases)${k.labelled ? ' OR lower(label) = $1' : ''}) LIMIT 1`,
    key, exceptId,
  );
  return rows[0] ?? null;
}

const describe = (e) => `${e.label || e.name}${e.status === 'PENDING' ? ' (waiting in the pending list)' : ''}`;

/** Lets the add form say "this already exists" while the admin is still typing. */
export async function checkEntry(kind, text) {
  const k = KINDS[kind];
  const name = k.key(text);
  if (!name) return { same: null, similar: [] };
  const same = await findSame(kind, name);
  const similar = await db.$queryRawUnsafe(
    `SELECT id, name, ${k.labelled ? 'label' : "''"} AS label FROM "${k.table}"
     WHERE name ILIKE $1 ${k.labelled ? 'OR label ILIKE $1' : ''} ORDER BY name LIMIT 6`,
    `%${like(name)}%`,
  );
  return { same, similar: similar.filter((s) => s.id !== same?.id) };
}

/** Pending entries (most used first), the approved ones that match `q`, and every approved one for the merge list. */
export async function listEntries(kind, q = '') {
  const k = KINDS[kind];
  const p = `%${like(q.trim())}%`;
  const rows = await db.$queryRawUnsafe(
    `SELECT s.id, s.name, ${k.labelled ? 's.label' : "''"} AS label, COALESCE(s.aliases, ARRAY[]::text[]) AS aliases, s.status, ${k.uses('s')} AS uses FROM "${k.table}" s
     WHERE s.name ILIKE $1 ${k.labelled ? 'OR s.label ILIKE $1' : ''} OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE a ILIKE $1)
     ORDER BY s.name LIMIT 300`,
    p,
  );
  const options = await k.model().findMany({ where: { status: 'APPROVED' }, select: { id: true, name: true, ...(k.labelled && { label: true }) }, orderBy: { name: 'asc' } });
  return {
    pending: rows.filter((r) => r.status === 'PENDING').sort((a, b) => b.uses - a.uses),
    approved: rows.filter((r) => r.status === 'APPROVED'),
    options,
  };
}

// every spelling must be free: not the name, spelling or label of any other entry
async function cleanAliases(kind, aliases, name, exceptId) {
  const list = [...new Set(aliases.map((a) => a.trim().toLowerCase().replace(/\s+/g, ' ')).filter((a) => a && a !== name.toLowerCase()))];
  for (const a of list) {
    const other = await findSame(kind, a, exceptId);
    if (other) throw new Conflict(`"${a}" is already used by ${describe(other)}`, other);
  }
  return list;
}

// a label is shown to people, so it must not be the name, spelling or label of a different skill either
async function checkLabel(kind, label, exceptId) {
  const text = label.trim();
  const other = text && (await findSame(kind, text, exceptId));
  if (other) throw new Conflict(`"${text}" is already used by ${describe(other)}`, other);
}

export async function addEntry(kind, { name, label, aliases }) {
  const k = KINDS[kind];
  const clean = k.key(name);
  const same = await findSame(kind, clean);
  if (same) throw new Conflict(`"${clean}" already exists as ${describe(same)}`, same);
  if (k.labelled) await checkLabel(kind, label, 0);
  const spellings = await cleanAliases(kind, aliases, clean, 0);
  const created = await k.model().create({
    data: { name: clean, aliases: spellings, status: 'APPROVED', ...(k.labelled && { label: label.trim() }) },
  });
  await loadDictionary();
  return created;
}

export async function editEntry(kind, current, { name, label, aliases }) {
  const k = KINDS[kind];
  const clean = k.key(name);
  const same = await findSame(kind, clean, current.id);
  if (same) throw new Conflict(`"${clean}" already exists as ${describe(same)}`, same);
  if (k.labelled) await checkLabel(kind, label, current.id);
  // the spelling it had stays understood
  const spellings = await cleanAliases(kind, [...aliases, ...(clean === current.name ? [] : [current.name])], clean, current.id);
  const update = k.model().update({
    where: { id: current.id },
    data: { name: clean, aliases: spellings, ...(k.labelled && { label: label.trim() }) },
  });
  await db.$transaction(clean === current.name ? [update] : [...k.rewrite(current.name, clean), update]);
  await loadDictionary();
}

export async function approveEntry(kind, id, label = '') {
  const k = KINDS[kind];
  const { count } = await k.model().updateMany({ where: { id }, data: { status: 'APPROVED', ...(k.labelled && label && { label }) } });
  if (count) await loadDictionary();
  return count > 0;
}

/** Makes `from` another spelling of `into`: rewrites every profile and job that uses it, then removes it. */
export async function mergeEntry(kind, from, into) {
  const k = KINDS[kind];
  const aliases = [...new Set([...into.aliases, from.name.toLowerCase(), ...from.aliases])].filter((a) => a !== into.name.toLowerCase());
  await db.$transaction([
    ...k.rewrite(from.name, into.name),
    k.model().update({ where: { id: into.id }, data: { aliases } }),
    k.model().delete({ where: { id: from.id } }),
  ]);
  await loadDictionary();
}

export const findEntry = (kind, id) => KINDS[kind].model().findUnique({ where: { id } });
export const kinds = Object.keys(KINDS);
