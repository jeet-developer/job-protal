# Job Portal

A full stack hiring platform with three roles (candidate, company, admin). Candidates upload a PDF CV and an AI model fills in their profile; companies post jobs, see the best matching candidates for each job, and invite them to apply.

**Stack:** Node.js 22, Express 5, PostgreSQL, Prisma, React (Vite), Tailwind CSS, JWT, Google Gemini API. Plain JavaScript on both sides.

Built by **Chiranjit**, Senior Web Developer (Full Stack), as a portfolio project. Everything in the screenshots and the seed data is made up.

> **Live demo:** not deployed yet. It runs locally in about five minutes, see [Run locally](#run-locally).

---

## What this project shows

| Area | What I built | Where to look |
|---|---|---|
| **REST API design** | Express 5 API with role based routes, validation on every input, consistent error handling | [`server/src/routes/`](server/src/routes), [`server/src/app.js`](server/src/app.js) |
| **Database** | PostgreSQL through Prisma: relations, unique constraints, JSONB columns, 7 migrations, and a few hand written SQL queries where Prisma is not enough | [`server/prisma/`](server/prisma) |
| **Authentication and authorisation** | bcrypt, JWT in an httpOnly cookie, role and ownership checks on every route. The role and company approval are re-read from the database on each request, so an admin's decision applies at once | [`server/src/auth.js`](server/src/auth.js) |
| **Working with an LLM** | Gemini reads a PDF and returns structured JSON that is validated and cleaned before it reaches the user. Timeouts, retries, and a graceful fallback when the AI is slow or down | [`server/src/cv.js`](server/src/cv.js), [`server/src/entries.js`](server/src/entries.js) |
| **Search and ranking** | Top 10 candidates per job, ranked by matched required skills and experience. Deliberately rule based, not AI, so every position can be explained | [`server/src/skills.js`](server/src/skills.js) |
| **Data quality** | Skill and degree dictionaries in the database: other spellings map to one name, new entries wait for admin review, duplicates are refused, merging rewrites existing data in a transaction | [`server/src/dictionary.js`](server/src/dictionary.js) |
| **File handling and privacy** | CV upload with a size limit and a file signature check; downloads only for the owner, the receiving company and the admin. Candidates opt in to being searchable, and contact details stay hidden until they apply | [`server/src/routes/candidate.js`](server/src/routes/candidate.js) |
| **React front end** | Role based pages, a tag input with live suggestions, tabs, toast messages, forms that show server side errors | [`client/src/`](client/src) |
| **Testing** | 18 integration tests run against an in-process PostgreSQL (PGlite), so `npm test` needs no database | [`server/test/`](server/test) |

---

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/02-cv-autofill.png" alt="Profile filled in from an uploaded CV"><br><b>Upload a CV, the form fills itself.</b> Gemini extracts contact details, skills, work experience, projects and education. The candidate reviews everything before saving.</td>
    <td width="50%"><img src="docs/screenshots/03-top-candidates.png" alt="Top candidates for a job"><br><b>Top candidates for a job.</b> Ranked by how many required skills they have, showing what matches and what is missing.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-invite-candidate.png" alt="Inviting a candidate to apply"><br><b>Invite a candidate to apply</b> with an optional message.</td>
    <td><img src="docs/screenshots/08-inbox.png" alt="Candidate inbox with an invitation"><br><b>The candidate's inbox.</b> One click to apply from the invitation.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/05-applicants.png" alt="Applicants of a job"><br><b>Applicants</b> with the full profile, the CV that was sent, and a status the company can change.</td>
    <td><img src="docs/screenshots/06-candidate-search.png" alt="Candidate search"><br><b>Candidate search</b> by name, experience and required skills. Contact details and CV stay hidden.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/07-post-job.png" alt="Post a job form"><br><b>Post a job</b> with a salary range and skills as tags, with suggestions while typing.</td>
    <td><img src="docs/screenshots/10-admin-skills-duplicate.png" alt="Admin skill dictionary refusing a duplicate"><br><b>Skill dictionary (admin).</b> Typing a name that already exists, even as another spelling, is flagged and cannot be added twice.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01-jobs.png" alt="Public job list"><br><b>Public job list.</b> Anyone can browse; jobs only appear for approved companies.</td>
    <td><img src="docs/screenshots/09-admin-companies.png" alt="Admin approving companies"><br><b>Admin approves companies</b> before they can post.</td>
  </tr>
</table>

---

## Features

**Candidate**
- Separate sign-up, then upload a PDF CV and let AI fill the profile: contact details, skills, work experience, projects, education
- The candidate reviews and saves the profile; nothing from the AI is stored before that
- Apply once per job and follow the status (applied, shortlisted, rejected)
- Inbox for invitations from companies, with an Apply button
- Choose whether companies may find the profile

**Company**
- Separate sign-up; an admin must approve the company before it can post
- Post and edit jobs with a salary range, minimum experience and required skills
- Per job: a **Top candidates** tab (best 10 matches) and an **Applicants** tab
- Invite a top candidate to apply, see all applicants across jobs, download the CV they applied with, shortlist or reject
- Candidate search by name, experience and skills

**Admin**
- Approve or reject companies
- Manage the **skill** and **degree** dictionaries: search, add, edit, approve what people typed, merge a misspelling into the right entry

**Everyone**
- Settings page: change name, email, company details and password
- Errors and confirmations appear as toast messages at the top of the screen

---

## How the AI parts work

### 1. Reading a CV (uses an LLM)
1. The candidate uploads a PDF. The server checks the size (max 2 MB) and the first bytes (`%PDF-`), not just the file name.
2. The PDF goes to Gemini with a prompt ("do not guess, leave empty what is not in the CV") and a **JSON schema**, so the answer always has the same shape.
3. The answer is treated as untrusted input. [Zod](https://zod.dev) schemas clean it: a bad field becomes empty and a bad entry is dropped, instead of failing the whole upload. Only real LinkedIn `http(s)` links are accepted, and skills are normalised through the dictionary.
4. The cleaned data is only **sent to the browser**. The candidate checks it and presses Save.
5. If Gemini is slow (45 second timeout), busy (503 and 429 are retried with a short back-off) or no key is set, the upload still works and the candidate fills the form by hand, with a clear message.

Text inside a CV that tries to instruct the model ("ignore the above...") has no effect: the output is limited to the schema and validated, and the model can take no actions.

**Trade-offs.** It saves the candidate minutes and copes with any CV layout, which hand written parsing cannot. The cost is an API call per upload, and the CV is sent to Google. I tested several Gemini models: the larger ones took 80+ seconds for a small request, while the `flash-lite` model answers in 2-3 seconds, so it is the default. It is configurable with `GEMINI_MODEL`.

### 2. Finding the top 10 candidates (no AI, on purpose)
For a job, the server selects candidates who have at least one required skill **and** either opted in to being found or already applied. Each one gets a score: matched required skills divided by all required skills. They are sorted by (meets the minimum experience, score, years of experience) and the first 10 are returned.

Why not an AI ranking? In hiring a result has to be explainable ("they have 2 of the 3 required skills"), repeatable and free to run. The known weakness is that it only compares skill names. The natural next step is embeddings (so "React" is close to "Next.js") and skill weights, see the [Roadmap](#roadmap).

### 3. Skill and degree dictionaries (data quality)
People spell things differently: `ReactJS`, `react.js`, `React`. Matching only works if these are one skill.
- Matching uses a lower case key (`node.js`); people see a nice label (`Node.js`).
- Other spellings (aliases) are stored in the database and applied on every save, for skills and for degrees.
- A skill or degree nobody has used before is accepted at once, so nobody is blocked, and then waits for review. The admin approves it or **merges** it into the right entry; every profile and job that used it is rewritten in one transaction.
- The admin add form checks while typing and refuses a name, spelling or label that already exists.

---

## Design decisions

- **JWT in an httpOnly cookie** instead of localStorage, so a script injected into the page cannot read the token. The cookie is `SameSite=Lax`.
- **Role and approval are read from the database on each request**, not trusted from the token. Rejecting a company stops it at once.
- **Approval per company, not per job.** Once a company is approved its jobs go live. Less admin work, and the real risk is the company.
- **The AI never writes to the database.** Its output is a suggestion the candidate confirms.
- **Dictionary cached in memory**, so normalising skills stays a synchronous function. An admin change reaches other server instances within a minute (they reload on a timer); a single instance updates immediately.
- **Tests on PGlite**, a real PostgreSQL engine running inside the test process, so the tests exercise real SQL and constraints without a database to install.
- **Prisma 6, pinned.** A later major version changes the client setup, so I did not upgrade blindly.

---

## Project structure

```
job-portal/
├── client/                  React app (Vite, Tailwind)
│   └── src/
│       ├── main.jsx         routes, navigation, auth guards
│       ├── lib.jsx          api(), toasts, skill tag input, shared components
│       └── pages/           Jobs, Auth, Profile, Company, Candidate, Admin, Settings
├── server/
│   ├── prisma/              schema, migrations, seed data
│   ├── src/
│   │   ├── routes/          auth, jobs, candidate, company, admin, account, skills, degrees
│   │   ├── cv.js            Gemini call and cleaning of the answer
│   │   ├── skills.js        normalising skills and ranking candidates
│   │   ├── dictionary.js    skill and degree dictionaries
│   │   ├── entries.js       validation for experience, projects and education
│   │   └── validate.js      request schemas
│   └── test/                integration tests
└── docs/screenshots/
```

### API overview

| Area | Endpoints |
|---|---|
| Public | `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/skills`, `GET /api/degrees` |
| Auth | `POST /api/auth/register/candidate`, `register/company`, `login`, `logout`, `GET /api/auth/me` |
| Candidate | `GET/PUT /api/candidate/profile`, `POST /api/candidate/cv`, `POST /api/candidate/jobs/:id/apply`, `GET /api/candidate/applications`, `GET /api/candidate/invitations` |
| Company | `/api/company/jobs`, `/jobs/:id/applications`, `/jobs/:id/top`, `/jobs/:id/invite`, `/applications`, `/candidates` |
| Admin | `/api/admin/companies`, `/api/admin/skills`, `/api/admin/degrees` (list, add, edit, approve, merge) |
| Any user | `PUT /api/account`, `PUT /api/account/password`, `GET /api/cv/:key` (owner, receiving company or admin) |

---

## Run locally

Needs Node.js 22 and a PostgreSQL database (a free [Neon](https://neon.tech) project works).

```bash
npm install
cp server/.env.example server/.env   # then fill in DATABASE_URL and JWT_SECRET
npm run db:setup -w server           # creates the tables and the demo data
npm run dev                          # open http://localhost:5173
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | any long random text |
| `GEMINI_API_KEY` | optional, from [Google AI Studio](https://aistudio.google.com). Without it candidates fill the profile by hand |
| `GEMINI_MODEL` | optional, default `gemini-3.5-flash-lite` |
| `SEED_PASSWORD` | password of the demo accounts, default `Demo@1234`. Set your own before putting a demo online |

With a Gemini key, uploaded CVs are sent to Google. Use made-up CVs when trying it.

### Demo accounts
Created by `db:setup`, all with the password from `SEED_PASSWORD`.

| Role | Email |
|---|---|
| Admin | admin@example.com |
| Company (approved) | company@example.com |
| Company (waiting for approval) | pending@example.com |
| Candidates | candidate@example.com, bikram@example.com, chitra@example.com, dev@example.com |

### Tests
```bash
npm test
```
18 integration tests: auth and roles, company approval, CV upload and privacy, ranking, invitations, salary ranges, the dictionaries, settings. They run on an in-process PostgreSQL, so no setup is needed.

---

## Security

- Passwords hashed with bcrypt; JWT in an httpOnly cookie; role and ownership checked on every route
- Rate limits on login and sign-up, CV upload, settings and skill suggestions
- Uploads: size limit, PDF signature check, stored outside any public folder under random file names
- A CV can be downloaded only by the candidate, the company that received the application, and the admin
- Candidates must opt in to be found, and search results never include contact details or the CV
- Every input is validated on the server; links are limited to `http(s)`; AI output is validated like any other input

---

## Roadmap

Not done yet, and I would rather say so:
- S3-compatible file storage (CVs are on local disk now)
- Email notifications for invitations and status changes (today they appear in the app only)
- Deployment and a live demo
- Embeddings for skill matching, and per-skill weights in the ranking
- Paging for long lists (the job list and candidate search are capped)
