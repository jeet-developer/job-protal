import { z } from 'zod';
import { entrySchemas } from './entries.js';
import { normalizeSkills } from './skills.js';

const text = (max = 200) => z.string().trim().max(max);
const required = (max = 200) => text(max).min(1);
const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
// only http(s), so a "javascript:" link can never reach an href
const webUrl = text(300).regex(/^(https?:\/\/\S+)?$/i, 'must start with http:// or https://');
const skills = z.array(text(50)).max(100).transform(normalizeSkills);
const years = z.coerce.number().min(0).max(60);
const account = { name: required(100), email, password: z.string().min(8).max(72) };

// a blank form field means "not given"
const money = z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number().min(0).max(1e9).nullable());

export const id = z.coerce.number().int().positive().max(2147483647);

export const schemas = {
  candidate: z.object({ ...account, phone: required(30) }),
  company: z.object({ ...account, companyName: required(150), website: webUrl.default(''), location: required(150) }),
  details: z.object({
    name: required(100),
    email,
    currentPassword: z.string().max(72).default(''),
    companyName: required(150).optional(),
    website: webUrl.optional(),
    location: required(150).optional(),
  }),
  password: z.object({ currentPassword: z.string().min(1).max(72), newPassword: account.password }),
  login: z.object({ email, password: z.string().min(1).max(72) }),
  profile: z.object({
    phone: text(30),
    contactEmail: z.union([z.literal(''), email]),
    linkedin: webUrl,
    skills,
    ...entrySchemas(false),
    searchable: z.boolean(),
  }),
  job: z
    .object({
      title: required(150),
      description: required(5000),
      location: required(150),
      salaryMin: money.default(null),
      salaryMax: money.default(null),
      salaryUnit: z.enum(['LPA', 'YEARLY', 'MONTHLY']).default('LPA'),
      requiredSkills: skills,
      minExperience: years.default(0),
      status: z.enum(['OPEN', 'CLOSED']).default('OPEN'),
    })
    .refine((j) => j.salaryMin == null || j.salaryMax == null || j.salaryMin <= j.salaryMax, {
      message: 'Maximum salary must not be below the minimum',
      path: ['salaryMax'],
    }),
  approve: z.object({ label: text(50).default('') }),
  entry: z.object({ name: required(100), label: text(50).default(''), aliases: z.array(text(100)).max(30).default([]) }),
  merge: z.object({ into: id }),
  invite: z.object({ candidateId: id, message: text(500).default('') }),
  applicationStatus: z.object({ status: z.enum(['APPLIED', 'SHORTLISTED', 'REJECTED']) }),
  companyStatus: z.object({ status: z.enum(['APPROVED', 'REJECTED']) }),
};
