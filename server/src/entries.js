import { z } from 'zod';
import { canonicalDegree } from './degrees.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Schemas for the profile lists. strict (lenient = false) rejects bad input from the candidate.
 * lenient is for text read from a CV by the model: bad fields become empty, bad entries are dropped.
 */
export function entrySchemas(lenient) {
  const f = (schema, fallback) => (lenient ? schema.catch(fallback) : schema);
  const str = (max) => (lenient ? z.string().transform((s) => s.trim().slice(0, max)).catch('') : z.string().trim().max(max));
  const year = f(z.number().int().min(1950).max(2100).nullable(), null);

  const experience = z
    .object({
      company: str(150).pipe(z.string().min(1, 'Company name is required')),
      role: str(150),
      start: f(z.string().regex(MONTH, 'Start month is required'), ''),
      end: f(z.union([z.literal(''), z.string().regex(MONTH)]), ''),
      current: f(z.boolean(), false),
      description: str(2000),
    })
    .refine((e) => MONTH.test(e.start), { message: 'Start month is required', path: ['start'] })
    .refine((e) => e.current || (e.end && e.end >= e.start), { message: 'End month must not be before the start month', path: ['end'] })
    .transform((e) => (e.current ? { ...e, end: '' } : e));

  const education = z
    .object({
      degree: (lenient ? str(100) : str(100).pipe(z.string().min(1, 'Degree is required'))).transform(canonicalDegree),
      field: str(150),
      institution: str(150),
      startYear: year,
      endYear: year,
    })
    .refine((e) => e.startYear == null || e.endYear == null || e.endYear >= e.startYear, {
      message: 'End year must not be before the start year',
      path: ['endYear'],
    });

  const project = z.object({
    name: str(150).pipe(z.string().min(1, 'Project name is required')),
    description: str(2000),
  });

  const list = (item, max) =>
    lenient
      ? z.array(z.unknown()).catch([]).transform((a) => a.flatMap((x) => { const r = item.safeParse(x); return r.success ? [r.data] : []; }).slice(0, max))
      : z.array(item).max(max);

  return { experience: list(experience, 20), education: list(education, 10), projects: list(project, 20) };
}
