// Demo data. All people and companies are made up.
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { db } from '../src/db.js';
import { totalYears } from '../src/profile.js';
import { titleCase } from '../src/skills.js';
import { STARTER_DEGREES } from './degrees-seed.js';
import { STARTER_ALIASES, STARTER_LABELS, STARTER_SKILLS } from './skills-seed.js';

const job = (company, role, start, end, description) => ({ company, role, start, end, current: !end, description });
const degree = (degree, field, institution, startYear, endYear) => ({ degree, field, institution, startYear, endYear });

// email -> profile; one demo person per skill mix, so the top 10 list has something to rank
const PEOPLE = {
  'candidate@example.com': ['Asha Demo', ['react', 'node.js', 'postgresql', 'docker'],
    [job('Acme Cloud', 'Software Developer', '2019-06', '2022-03', 'Built React dashboards and Node.js APIs.'), job('Orbit Labs', 'Senior Developer', '2022-04', '', 'Lead developer for a PostgreSQL backed booking product.')],
    [degree('B.Tech / B.E.', 'Computer Science', 'Sample Institute of Technology', 2015, 2019)]],
  'bikram@example.com': ['Bikram Demo', ['react', 'javascript', 'node.js'],
    [job('Pixel Works', 'Full Stack Developer', '2022-01', '', 'Maintained React front ends and small Node.js services.')],
    [degree('BCA', 'Computer Applications', 'Demo College', 2018, 2021)]],
  'chitra@example.com': ['Chitra Demo', ['php', 'laravel', 'mysql', 'redis'],
    [job('Blue Kite Labs', 'Laravel Developer', '2018-08', '', 'Built Laravel APIs, queues and admin panels.')],
    [degree('MCA', 'Computer Applications', 'Sample University', 2016, 2018)]],
  'dev@example.com': ['Dev Demo', ['react', 'tailwind'],
    [job('Pixel Orchard', 'Frontend Intern', '2025-01', '2025-12', 'Built responsive pages with React and Tailwind CSS.')],
    [degree('B.Sc', 'Computer Science', 'Demo College', 2022, 2025)]],
};

const profileOf = ([, skills, experience, education], email) => ({
  contactEmail: email, skills, experience, education, experienceYears: totalYears(experience), searchable: true,
});

// safe to run again: adds what is missing and never touches rows an admin has changed
export async function seedSkills() {
  await db.skill.createMany({
    data: STARTER_SKILLS.map((name) => ({ name, status: 'APPROVED', aliases: STARTER_ALIASES[name] ?? [], label: STARTER_LABELS[name] ?? titleCase(name) })),
    skipDuplicates: true,
  });
  // rows made before labels existed get one; a label an admin has set is never overwritten
  await db.$transaction(
    STARTER_SKILLS.map((name) => db.skill.updateMany({ where: { name, label: '' }, data: { label: STARTER_LABELS[name] ?? titleCase(name) } })),
  );
  await db.degree.createMany({
    data: Object.entries(STARTER_DEGREES).map(([name, aliases]) => ({ name, aliases, status: 'APPROVED' })),
    skipDuplicates: true,
  });
  // degrees people already typed before the dictionary existed wait for review
  await db.$executeRaw`
    INSERT INTO "Degree" (name, aliases)
    SELECT DISTINCT e->>'degree', ARRAY[]::text[] FROM "CandidateProfile" p, jsonb_array_elements(p.education) e
    WHERE e->>'degree' <> ''
    ON CONFLICT (name) DO NOTHING`;
  // skills people already used before the dictionary existed wait for review
  await db.$executeRaw`
    INSERT INTO "Skill" (name, aliases)
    SELECT DISTINCT s, ARRAY[]::text[] FROM (
      SELECT unnest(skills) AS s FROM "CandidateProfile" UNION ALL SELECT unnest("requiredSkills") FROM "Job"
    ) used
    ON CONFLICT (name) DO NOTHING`;
}

export async function seed() {
  await seedSkills();
  if (await db.user.count()) {
    // already seeded: only refresh the demo candidates' profiles
    for (const [email, person] of Object.entries(PEOPLE)) {
      await db.candidateProfile.updateMany({ where: { user: { email } }, data: profileOf(person, email) });
    }
    return console.log('Database already has users: demo candidate profiles refreshed, nothing else changed');
  }

  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD || 'Demo@1234', 10);
  const user = (name, email, role, extra) => db.user.create({ data: { name, email, role, passwordHash, ...extra } });

  await user('Admin', 'admin@example.com', 'ADMIN');
  await user('Ravi Demo', 'company@example.com', 'COMPANY', {
    company: {
      create: {
        name: 'Acme Softworks', location: 'Kolkata', website: 'https://example.com', status: 'APPROVED',
        jobs: {
          create: [
            { title: 'Full Stack Developer', location: 'Kolkata', salaryMin: 8, salaryMax: 12, minExperience: 3, requiredSkills: ['react', 'node.js', 'postgresql'], description: 'Build and maintain our web products.' },
            { title: 'Laravel Developer', location: 'Remote', salaryMin: 6, salaryMax: 9, minExperience: 2, requiredSkills: ['php', 'laravel', 'mysql'], description: 'Work on our internal tools.' },
          ],
        },
      },
    },
  });
  await user('Meera Demo', 'pending@example.com', 'COMPANY', {
    company: { create: { name: 'Blue Kite Labs', location: 'Pune' } },
  });

  for (const [email, person] of Object.entries(PEOPLE)) {
    await user(person[0], email, 'CANDIDATE', { profile: { create: profileOf(person, email) } });
  }
  console.log('Seeded demo data');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await seed();
  await db.$disconnect();
}
