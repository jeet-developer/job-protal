import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { totalYears } from '../src/profile.js';
import { startDb } from './db.js';

let app, db, stopDb, uploads, extracted, rankCandidates;

before(async () => {
  uploads = mkdtempSync(path.join(tmpdir(), 'cv-'));
  Object.assign(process.env, { JWT_SECRET: 'test-secret', UPLOAD_DIR: uploads, GEMINI_API_KEY: '', GEMINI_RETRY_MS: '1', AUTH_LIMIT: '1000' });
  stopDb = await startDb();
  ({ db } = await import('../src/db.js'));
  ({ extracted } = await import('../src/cv.js'));
  ({ rankCandidates } = await import('../src/skills.js'));
  app = (await import('../src/app.js')).createApp();
  await (await import('../prisma/seed.js')).seed();
  await (await import('../src/dictionary.js')).loadDictionary();
});

after(async () => {
  await db?.$disconnect();
  await stopDb?.();
  rmSync(uploads, { recursive: true, force: true });
});

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: 'Demo@1234' }).expect(200);
  return agent;
}

const job = { title: 'QA Engineer', description: 'Test things', location: 'Delhi', requiredSkills: ['ReactJS'] };
const pdf = Buffer.from('%PDF-1.4\n%demo\n');

test('wrong password and anonymous access are rejected', async () => {
  await request(app).post('/api/auth/login').send({ email: 'admin@example.com', password: 'nope' }).expect(401);
  await request(app).get('/api/admin/companies').expect(401);
  await (await login('candidate@example.com')).get('/api/admin/companies').expect(403);
});

test('a new company cannot post until the admin approves it', async () => {
  const fresh = request.agent(app);
  const res = await fresh.post('/api/auth/register/company').send({
    name: 'Nina', email: 'Nina@Example.com', password: 'Secret123', companyName: 'Nina Co', location: 'Delhi', role: 'ADMIN',
  }).expect(201);
  assert.equal(res.body.user.role, 'COMPANY');
  assert.equal(res.body.user.company.status, 'PENDING');
  await fresh.post('/api/company/jobs').send(job).expect(403);

  const admin = await login('admin@example.com');
  const { body } = await admin.get('/api/admin/companies').expect(200);
  const id = body.find((c) => c.name === 'Nina Co').id;
  await admin.patch(`/api/admin/companies/${id}`).send({ status: 'APPROVED' }).expect(200);

  const created = await fresh.post('/api/company/jobs').send(job).expect(201);
  assert.deepEqual(created.body.requiredSkills, ['react']);
  await request(app).get(`/api/jobs/${created.body.id}`).expect(200);

  await admin.patch(`/api/admin/companies/${id}`).send({ status: 'REJECTED' }).expect(200);
  await request(app).get(`/api/jobs/${created.body.id}`).expect(404);
});

test('candidate sign-up, CV upload, apply once, and CV privacy', async () => {
  const cand = request.agent(app);
  await cand.post('/api/auth/register/candidate').send({ name: 'Tara', email: 'tara@example.com', password: 'Secret123', phone: '90000' }).expect(201);
  const [first] = (await request(app).get('/api/jobs?q=full%20stack').expect(200)).body;

  await cand.post(`/api/candidate/jobs/${first.id}/apply`).expect(400); // no CV yet
  await cand.post('/api/candidate/cv').attach('cv', Buffer.from('not a pdf'), 'cv.pdf').expect(400);
  await cand.post('/api/candidate/cv').attach('cv', Buffer.alloc(3 * 1024 * 1024), 'cv.pdf').expect(400);
  const up = await cand.post('/api/candidate/cv').attach('cv', pdf, 'cv.pdf').expect(200);
  assert.equal(up.body.reason, 'no-key'); // no Gemini key: upload still works

  await cand.post(`/api/candidate/jobs/${first.id}/apply`).expect(201);
  await cand.post(`/api/candidate/jobs/${first.id}/apply`).expect(409);

  const url = `/api/cv/${up.body.cvKey}`;
  const owner = await login('company@example.com');
  await cand.get(url).expect(200);
  await owner.get(url).expect(200);
  await (await login('admin@example.com')).get(url).expect(200);
  await (await login('bikram@example.com')).get(url).expect(403);
  await (await login('pending@example.com')).get(url).expect(403);
  await request(app).get(url).expect(401);

  const apps = (await owner.get(`/api/company/jobs/${first.id}/applications`).expect(200)).body;
  assert.equal(apps[0].cvKey, up.body.cvKey);
  assert.equal(apps[0].candidate.name, 'Tara');
  await owner.patch(`/api/company/applications/${apps[0].id}`).send({ status: 'SHORTLISTED' }).expect(200);
  assert.equal((await cand.get('/api/candidate/applications')).body[0].status, 'SHORTLISTED');
});

test('top candidates are ranked and carry no contact details', async () => {
  const owner = await login('company@example.com');
  const jobs = (await owner.get('/api/company/jobs').expect(200)).body;
  const full = jobs.find((j) => j.title === 'Full Stack Developer');
  const top = (await owner.get(`/api/company/jobs/${full.id}/top`).expect(200)).body;
  assert.equal(top[0].name, 'Asha Demo');
  assert.equal(top[0].score, 100);
  assert.deepEqual(top[1].missing, ['postgresql']);
  assert.ok(!top.some((c) => c.name === 'Chitra Demo'));
  assert.ok(!('phone' in top[0]) && !('contactEmail' in top[0]) && !('cvKey' in top[0]));
});

test('ranking puts experience requirement first and returns at most 10', () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ skills: ['react'], experienceYears: i }));
  const top = rankCandidates({ requiredSkills: ['react', 'node.js'], minExperience: 12 }, many);
  assert.equal(top.length, 10);
  assert.equal(top[0].experienceYears, 14);
  assert.deepEqual(rankCandidates({ requiredSkills: [], minExperience: 0 }, many), []);
});

test('dangerous links and junk from the model or user are dropped', async () => {
  const out = extracted.parse({ name: 5, linkedin: 'javascript:alert(1)', skills: ['NodeJS', 'node', 7] });
  assert.equal(out.name, '');
  assert.equal(out.linkedin, '');
  assert.deepEqual(out.skills, ['node.js']);
  assert.equal(extracted.parse({ linkedin: 'linkedin.com/in/asha' }).linkedin, 'https://linkedin.com/in/asha');

  await request(app).post('/api/auth/register/company').send({
    name: 'X', email: 'x@example.com', password: 'Secret123', companyName: 'X', location: 'Y', website: 'javascript:alert(1)',
  }).expect(400);
});

test('reads the Gemini answer, and survives an API error', async (t) => {
  const { extractCv } = await import('../src/cv.js');
  process.env.GEMINI_API_KEY = 'fake';
  t.after(() => (process.env.GEMINI_API_KEY = ''));
  t.mock.method(console, 'error', () => {});
  const answer = { steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{"name":"Asha","skills":["ReactJS"]}' }] }] };
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(answer)));
  const { fields } = await extractCv(pdf);
  assert.equal(fields.name, 'Asha');
  assert.deepEqual(fields.skills, ['react']);
  let calls = 0;
  mock.mock.mockImplementation(async () => (++calls < 3 ? new Response('busy', { status: 503 }) : new Response(JSON.stringify(answer))));
  assert.equal((await extractCv(pdf)).fields.name, 'Asha'); // two 503s, then it works
  mock.mock.mockImplementation(async () => new Response('quota', { status: 429 }));
  assert.deepEqual(await extractCv(pdf), { reason: 'busy' });
  mock.mock.mockImplementation(async () => new Response('{"steps":[]}'));
  assert.deepEqual(await extractCv(pdf), { reason: 'failed' });
});

const job1 = { company: 'Acme', role: 'Dev', start: '2020-01', end: '2020-12', current: false, description: '' };
const edu1 = { degree: 'MCA', field: 'Computer Applications', institution: 'Demo University', startYear: 2016, endYear: 2018 };

test('totalYears counts months once and ends open jobs today', () => {
  assert.equal(totalYears([job1]), 1);
  assert.equal(totalYears([job1, { ...job1, start: '2020-07', end: '2021-06' }]), 1.5); // 6 months overlap
  assert.equal(totalYears([{ ...job1, start: '2025-11', end: '', current: true }], new Date(2026, 0, 15)), 0.3); // Nov, Dec, Jan
  assert.equal(totalYears([]), 0);
});

test('profile with experience, projects and education; bad entries are rejected', async () => {
  const cand = await login('dev@example.com');
  const profile = { phone: '1', contactEmail: '', linkedin: '', skills: ['NodeJS'], searchable: true, experience: [job1], projects: [{ name: 'Shop', description: 'A shop' }], education: [edu1] };
  const saved = (await cand.put('/api/candidate/profile').send(profile).expect(200)).body;
  assert.equal(saved.experienceYears, 1);
  assert.deepEqual(saved.skills, ['node.js']);
  assert.equal(saved.education[0].degree, 'MCA');

  const bad = (patch) => cand.put('/api/candidate/profile').send({ ...profile, ...patch }).expect(400);
  await bad({ experience: [{ ...job1, end: '2019-01' }] }); // ends before it starts
  await bad({ experience: [{ ...job1, start: '' }] });
  await bad({ education: [{ ...edu1, degree: '  ' }] });
  const odd = await cand.put('/api/candidate/profile').send({ ...profile, education: [{ ...edu1, degree: 'PGDM (Finance)' }] }).expect(200);
  assert.equal(odd.body.education[0].degree, 'PGDM (Finance)'); // not in any list, still accepted
  await bad({ education: [{ ...edu1, endYear: 2010 }] });
  await bad({ projects: [{ name: '', description: 'x' }] });
  const open = await cand.put('/api/candidate/profile').send({ ...profile, experience: [{ ...job1, end: '2020-06', current: true }] }).expect(200);
  assert.equal(open.body.experience[0].end, ''); // a current job has no end date

  const apps = await (await login('company@example.com')).get('/api/company/jobs/1/applications').expect(200);
  assert.ok(Array.isArray(apps.body));
});

test('model output: bad entries are dropped, any degree text is kept', () => {
  const out = extracted.parse({
    experience: [{ company: 'Ok', role: 'Dev', start: '2020-03', end: '', current: true, description: 5 }, { company: '', start: '2020-01' }, 'junk'],
    education: [{ degree: 'Magic', field: 'X', institution: 'Y', startYear: 0, endYear: 2020 }],
    projects: [{ name: 'P', description: 'd' }, { description: 'no name' }],
  });
  assert.equal(out.experience.length, 1);
  assert.equal(out.experience[0].description, '');
  assert.equal(out.education[0].degree, 'Magic');
  assert.equal(out.education[0].startYear, null);
  assert.deepEqual(out.projects, [{ name: 'P', description: 'd' }]);
});

test('salary is a min/max range, blank means not given, max cannot be below min', async () => {
  const owner = await login('company@example.com');
  const ok = await owner.post('/api/company/jobs').send({ ...job, salaryMin: '8', salaryMax: 12, salaryUnit: 'LPA' }).expect(201);
  assert.equal(ok.body.salaryMin, 8);
  assert.equal(ok.body.salaryMax, 12);
  const blank = await owner.post('/api/company/jobs').send({ ...job, salaryMin: '', salaryMax: '' }).expect(201);
  assert.equal(blank.body.salaryMin, null);
  assert.equal(blank.body.salaryUnit, 'LPA');
  await owner.post('/api/company/jobs').send({ ...job, salaryMin: 12, salaryMax: 8 }).expect(400);
  await owner.post('/api/company/jobs').send({ ...job, salaryUnit: 'DAILY' }).expect(400);
  const { formatSalary } = await import('../src/lists.js');
  assert.equal(formatSalary(ok.body), '8 - 12 LPA');
  assert.equal(formatSalary({ salaryMin: 50000, salaryMax: null, salaryUnit: 'MONTHLY' }), 'From 50,000 per month');
  assert.equal(formatSalary(blank.body), '');
});

test('company sees all its applicants, and only its own', async () => {
  const owner = await login('company@example.com');
  const mine = (await owner.get('/api/company/applications').expect(200)).body;
  assert.ok(mine.length > 0);
  assert.ok(mine.every((a) => a.job.title && a.candidate.name && !('password' in a.candidate)));
  await login('pending@example.com').then((a) => a.get('/api/company/applications').expect(403));
});

test('candidate search finds only searchable profiles and hides contact details', async () => {
  const owner = await login('company@example.com');
  const all = (await owner.get('/api/company/candidates').expect(200)).body;
  assert.ok(all.length > 0);
  const flat = JSON.stringify(all);
  for (const c of await db.candidateProfile.findMany({ where: { searchable: false }, include: { user: true } })) {
    assert.ok(!flat.includes(c.user.name));
  }
  assert.ok(!all.some((c) => 'phone' in c || 'contactEmail' in c || 'cvKey' in c || 'email' in c));
  const react = (await owner.get('/api/company/candidates?skills=ReactJS,node.js&minExperience=1').expect(200)).body;
  assert.ok(react.every((c) => c.skills.includes('react') && c.skills.includes('node.js') && c.experienceYears >= 1));
  assert.equal((await owner.get('/api/company/candidates?q=zzzz-nobody').expect(200)).body.length, 0);
  await (await login('candidate@example.com')).get('/api/company/candidates').expect(403);
});

test('account settings: change details and password', async () => {
  const me = request.agent(app);
  await me.post('/api/auth/register/company').send({ name: 'Sam', email: 'sam@example.com', password: 'Secret123', companyName: 'Sam Co', location: 'Goa' }).expect(201);

  const saved = await me.put('/api/account').send({ name: 'Samir', email: 'sam@example.com', companyName: 'Sam Works', website: 'https://sam.example', location: 'Pune' }).expect(200);
  assert.equal(saved.body.user.name, 'Samir');
  assert.equal(saved.body.user.company.name, 'Sam Works');
  assert.equal(saved.body.user.company.status, 'PENDING'); // editing never changes approval
  await me.put('/api/account').send({ name: 'Samir', email: 'sam@example.com', website: 'javascript:alert(1)' }).expect(400);

  // a new e-mail needs the password, and cannot take someone else's
  await me.put('/api/account').send({ name: 'Samir', email: 'sam2@example.com' }).expect(403);
  await me.put('/api/account').send({ name: 'Samir', email: 'admin@example.com', currentPassword: 'Secret123' }).expect(409);
  await me.put('/api/account').send({ name: 'Samir', email: 'sam2@example.com', currentPassword: 'Secret123' }).expect(200);

  await me.put('/api/account/password').send({ currentPassword: 'nope', newPassword: 'Another123' }).expect(403);
  await me.put('/api/account/password').send({ currentPassword: 'Secret123', newPassword: 'short' }).expect(400);
  await me.put('/api/account/password').send({ currentPassword: 'Secret123', newPassword: 'Another123' }).expect(200);
  await request(app).post('/api/auth/login').send({ email: 'sam2@example.com', password: 'Secret123' }).expect(401);
  await request(app).post('/api/auth/login').send({ email: 'sam2@example.com', password: 'Another123' }).expect(200);
  await request(app).put('/api/account/password').send({}).expect(401);

  // a candidate's request cannot touch company data
  const cand = await login('bikram@example.com');
  const res = await cand.put('/api/account').send({ name: 'Bikram Demo', email: 'bikram@example.com', companyName: 'Hack' }).expect(200);
  assert.equal(res.body.user.company, null);
});

test('a company can invite a searchable candidate, who sees it in the inbox and applies', async () => {
  const owner = await login('company@example.com');
  const full = (await owner.get('/api/company/jobs').expect(200)).body.find((j) => j.title === 'Full Stack Developer');
  const bikram = (await owner.get('/api/company/candidates?q=Bikram').expect(200)).body[0];

  await owner.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: bikram.id, message: 'We liked your Laravel work' }).expect(201);
  await owner.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: bikram.id }).expect(409);
  const top = (await owner.get(`/api/company/jobs/${full.id}/top`).expect(200)).body;
  assert.equal(top.find((c) => c.id === bikram.id).invited, true);

  const inbox = await login('bikram@example.com');
  let [mail] = (await inbox.get('/api/candidate/invitations').expect(200)).body;
  assert.equal(mail.job.company.name, 'Acme Softworks');
  assert.equal(mail.message, 'We liked your Laravel work');
  assert.deepEqual([mail.applied, mail.open], [false, true]);
  assert.ok(!('status' in mail.job.company));

  await inbox.post(`/api/candidate/jobs/${full.id}/apply`).expect(400); // no CV yet, same rule as always
  await inbox.post('/api/candidate/cv').attach('cv', pdf, 'cv.pdf').expect(200);
  await inbox.post(`/api/candidate/jobs/${full.id}/apply`).expect(201);
  [mail] = (await inbox.get('/api/candidate/invitations')).body;
  assert.equal(mail.applied, true);
  await owner.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: bikram.id }).expect(409);

  // not everyone can be invited, and not by everyone
  const hidden = await db.candidateProfile.findFirst({ where: { searchable: false } });
  await owner.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: hidden.userId }).expect(404);
  await owner.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: 'x' }).expect(400);
  await inbox.post(`/api/company/jobs/${full.id}/invite`).send({ candidateId: bikram.id }).expect(403);
  await (await login('candidate@example.com')).get('/api/candidate/invitations').expect(200).then((r) => assert.deepEqual(r.body, []));
});

test('skill dictionary: new skills wait for review, admin approves or merges them, spellings follow', async () => {
  const admin = await login('admin@example.com');
  const owner = await login('company@example.com');
  const cand = await login('dev@example.com');
  const profile = (await cand.get('/api/candidate/profile').expect(200)).body;
  const save = (skills) => cand.put('/api/candidate/profile').send({ ...profile, skills }).expect(200);
  const names = (rows) => rows.map((r) => r.name);

  // a skill that did not exist when the system was built still works, and is queued for review
  await save(['react', 'Bun.js']);
  await owner.post('/api/company/jobs').send({ ...job, title: 'Runtime Dev', requiredSkills: ['bun.js'] }).expect(201);
  let { body } = await admin.get('/api/admin/skills').expect(200);
  const pending = body.pending.find((s) => s.name === 'bun.js');
  assert.equal(pending.uses, 2); // one profile, one job
  assert.ok(!names(body.pending).includes('react')); // starter skills are already approved
  assert.deepEqual((await request(app).get('/api/skills?q=bun').expect(200)).body, []); // not suggested until approved

  // typing a spelling finds the real skill
  const hit = (await request(app).get('/api/skills?q=reactj').expect(200)).body[0];
  assert.deepEqual([hit.name, hit.label, hit.aliases.includes('reactjs')], ['react', 'React', true]);
  assert.deepEqual((await request(app).get('/api/skills?q=%25').expect(200)).body, []); // % is just a character

  // approve one, merge the other spelling into it
  await admin.post(`/api/admin/skills/${pending.id}/approve`).send({ label: 'Bun.JS' }).expect(200);
  assert.equal((await request(app).get('/api/skills/labels').expect(200)).body['bun.js'], 'Bun.JS');
  assert.equal((await request(app).get('/api/skills/labels')).body.postgresql, 'PostgreSQL');
  const popular = (await request(app).get('/api/skills').expect(200)).body; // nothing typed: the most used
  assert.ok(popular.length > 0 && popular.length <= 12 && popular.every((s) => s.name && s.label));
  const bunHit = (await request(app).get('/api/skills?q=bun').expect(200)).body;
  assert.deepEqual(bunHit.map((s) => [s.name, s.label]), [['bun.js', 'Bun.JS']]);
  await save(['react', 'bun']);
  body = (await admin.get('/api/admin/skills').expect(200)).body;
  const bun = body.pending.find((s) => s.name === 'bun');
  const target = body.approved.find((s) => s.name === 'bun.js');
  await admin.post(`/api/admin/skills/${bun.id}/merge`).send({ into: bun.id }).expect(400);
  await admin.post(`/api/admin/skills/${bun.id}/merge`).send({ into: target.id }).expect(200);
  assert.deepEqual((await cand.get('/api/candidate/profile')).body.skills, ['react', 'bun.js']); // rewritten, no duplicate
  assert.deepEqual((await save(['BUN'])).body.skills, ['bun.js']); // the old spelling now maps to the real one
  const jobs = (await owner.get('/api/company/jobs')).body;
  assert.deepEqual(jobs.find((j) => j.title === 'Runtime Dev').requiredSkills, ['bun.js']);
  assert.ok(!names((await admin.get('/api/admin/skills')).body.pending).includes('bun'));

  await admin.put(`/api/admin/skills/${target.id}`).send({ name: 'bun.js', label: 'Bun', aliases: ['bun'] }).expect(200);
  assert.equal((await request(app).get('/api/skills/labels')).body['bun.js'], 'Bun');
  await admin.put('/api/admin/skills/99999').send({ name: 'x' }).expect(404);

  // only an admin can do this, and only into an approved skill
  await owner.get('/api/admin/skills').expect(403);
  await cand.post(`/api/admin/skills/${bun.id}/approve`).expect(403);
  await save(['zzz-new']);
  const fresh = (await admin.get('/api/admin/skills')).body.pending.find((s) => s.name === 'zzz-new');
  await admin.post(`/api/admin/skills/${target.id}/merge`).send({ into: fresh.id }).expect(400);
  await admin.post('/api/admin/skills/99999/approve').expect(404);
});

test('admin skill list: search, add, edit, and never a duplicate', async () => {
  const admin = await login('admin@example.com');
  const cand = await login('dev@example.com');
  const add = (body) => admin.post('/api/admin/skills').send(body);

  // search finds by name and by another spelling, and the merge list is not filtered
  const found = (await admin.get('/api/admin/skills?q=postg').expect(200)).body;
  assert.deepEqual(found.approved.map((s) => s.name), ['postgresql']);
  assert.ok(found.options.length > 50);
  assert.equal((await admin.get('/api/admin/skills?q=reactj').expect(200)).body.approved[0].name, 'react');

  // a new skill is cleaned up and usable at once
  const made = (await add({ name: '  SvelteKit ', label: 'SvelteKit', aliases: ['Svelte Kit', 'svelte-kit'] }).expect(201)).body;
  assert.equal(made.name, 'sveltekit');
  assert.deepEqual(made.aliases, ['svelte kit', 'svelte-kit']);
  assert.equal((await request(app).get('/api/skills?q=svelte').expect(200)).body[0].name, 'sveltekit');

  // same name (any case), a spelling someone has, a label: all refused, and the answer says what already exists
  const dup = await add({ name: 'SVELTEKIT' }).expect(409);
  assert.equal(dup.body.existing.name, 'sveltekit');
  await add({ name: 'Svelte Kit' }).expect(409);
  await add({ name: 'reactjs' }).expect(409);
  await add({ name: 'Brand New', aliases: ['react.js'] }).expect(409);
  assert.equal((await admin.get('/api/admin/skills?q=brand+new')).body.approved.length, 0); // the refused one was not half saved
  assert.equal((await admin.get('/api/admin/skills/check?name=ReactJS').expect(200)).body.same.name, 'react');
  const near = (await admin.get('/api/admin/skills/check?name=sveltek').expect(200)).body;
  assert.equal(near.same, null);
  assert.equal(near.similar[0].name, 'sveltekit');

  await admin.put(`/api/admin/skills/${made.id}`).send({ name: 'sveltekit', label: 'React', aliases: [] }).expect(409); // a label another skill shows
  await add({ name: 'Another One', label: 'react' }).expect(409);
  // edit: a spelling that belongs to another skill is refused; renaming rewrites the data and keeps the old name working
  await admin.put(`/api/admin/skills/${made.id}`).send({ name: 'sveltekit', label: 'SvelteKit', aliases: ['react'] }).expect(409);
  const profile = (await cand.get('/api/candidate/profile')).body;
  await cand.put('/api/candidate/profile').send({ ...profile, skills: ['react', 'SvelteKit'] }).expect(200);
  await admin.put(`/api/admin/skills/${made.id}`).send({ name: 'Svelte', label: 'Svelte', aliases: [] }).expect(200);
  assert.deepEqual((await cand.get('/api/candidate/profile')).body.skills, ['react', 'svelte']);
  const saved = await cand.put('/api/candidate/profile').send({ ...profile, skills: ['SvelteKit'] }).expect(200);
  assert.deepEqual(saved.body.skills, ['svelte']); // the name it had is now a spelling of it
  await request(app).post('/api/admin/skills').send({ name: 'x' }).expect(401);
  await cand.post('/api/admin/skills').send({ name: 'x' }).expect(403);
});

test('degree dictionary: spellings become the real name, the admin keeps the list', async () => {
  const admin = await login('admin@example.com');
  const cand = await login('dev@example.com');
  const profile = (await cand.get('/api/candidate/profile')).body;
  const save = async (...degrees) =>
    (await cand.put('/api/candidate/profile').send({ ...profile, education: degrees.map((degree) => ({ ...edu1, degree })) }).expect(200)).body.education.map((e) => e.degree);

  assert.deepEqual(await save('btech', 'Master of Business Administration', 'mca'), ['B.Tech / B.E.', 'MBA', 'MCA']);
  assert.deepEqual(await save('PGDM (Finance)'), ['PGDM (Finance)']); // not in any list: kept as typed

  const names = async (path) => (await request(app).get(path).expect(200)).body;
  assert.ok((await names('/api/degrees')).includes('MBA'));
  assert.ok(!(await names('/api/degrees')).includes('PGDM (Finance)')); // not suggested until approved
  let { body } = await admin.get('/api/admin/degrees').expect(200);
  assert.equal(body.pending.find((d) => d.name === 'PGDM (Finance)').uses, 1);
  assert.deepEqual((await admin.get('/api/admin/degrees?q=bachelor+of+tech').expect(200)).body.approved.map((d) => d.name), ['B.Tech / B.E.']);

  // no duplicates: same name in another case, or a spelling someone already has
  const dup = await admin.post('/api/admin/degrees').send({ name: 'mba' }).expect(409);
  assert.equal(dup.body.existing.name, 'MBA');
  await admin.post('/api/admin/degrees').send({ name: 'PGDM', aliases: ['BTech'] }).expect(409);
  assert.equal((await admin.get('/api/admin/degrees/check?name=m.b.a').expect(200)).body.same.name, 'MBA');

  // add the real one and merge the typed one into it: the profile is rewritten and the spelling works from now on
  const pgdm = (await admin.post('/api/admin/degrees').send({ name: 'PGDM', aliases: ['post graduate diploma in management'] }).expect(201)).body;
  assert.ok((await names('/api/degrees')).includes('PGDM'));
  const typed = (await admin.get('/api/admin/degrees')).body.pending.find((d) => d.name === 'PGDM (Finance)');
  await admin.post(`/api/admin/degrees/${typed.id}/merge`).send({ into: pgdm.id }).expect(200);
  assert.equal((await cand.get('/api/candidate/profile')).body.education[0].degree, 'PGDM');
  assert.deepEqual(await save('pgdm (finance)'), ['PGDM']);

  // rename: the old name stays a spelling
  await admin.put(`/api/admin/degrees/${pgdm.id}`).send({ name: 'PGDM (Management)', aliases: [] }).expect(200);
  assert.deepEqual(await save('PGDM'), ['PGDM (Management)']);
  await cand.get('/api/admin/degrees').expect(403);
});
