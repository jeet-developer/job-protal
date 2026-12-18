import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SALARY_UNITS, formatSalary } from '../../../server/src/lists.js';
import { api, useApi, formData, toast, Field, Chips, Error_, SkillInput, skillLabel } from '../lib.jsx';

function JobForm({ job = {}, onSaved }) {
  const [error, setError] = useState('');
  const [skills, setSkills] = useState(job.requiredSkills ?? []);
  const save = async (e) => {
    e.preventDefault();
    setError('');
    const form = e.target;
    const f = formData(e);
    try {
      const saved = await api(job.id ? `/company/jobs/${job.id}` : '/company/jobs', {
        method: job.id ? 'PUT' : 'POST',
        body: { ...f, requiredSkills: skills },
      });
      if (!job.id) { form.reset(); setSkills([]); }
      toast(job.id ? 'Job saved.' : 'Job posted.', 'success');
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
      <Field label="Title" name="title" defaultValue={job.title} required />
      <Field label="Location" name="location" defaultValue={job.location} required />
      <fieldset className="grid grid-cols-3 gap-2 sm:col-span-2">
        <legend className="text-sm font-medium">Salary (optional)</legend>
        <Field label="Minimum" name="salaryMin" type="number" min="0" step="any" defaultValue={job.salaryMin ?? ''} />
        <Field label="Maximum" name="salaryMax" type="number" min="0" step="any" defaultValue={job.salaryMax ?? ''} />
        <Field label="Type" as="select" name="salaryUnit" defaultValue={job.salaryUnit ?? 'LPA'}>
          {Object.entries(SALARY_UNITS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Field>
      </fieldset>
      <Field label="Minimum experience (years)" name="minExperience" type="number" min="0" max="60" step="0.5" defaultValue={job.minExperience ?? 0} />
      <div className="sm:col-span-2">
        <span className="block text-sm font-medium">Required skills</span>
        <SkillInput value={skills} onChange={setSkills} />
      </div>
      <Field label="Status" as="select" name="status" defaultValue={job.status ?? 'OPEN'}>
        <option value="OPEN">Open</option>
        <option value="CLOSED">Closed</option>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Description" as="textarea" name="description" rows={5} defaultValue={job.description} required />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Error_ text={error} />
        <button className="btn">{job.id ? 'Save job' : 'Post job'}</button>
      </div>
    </form>
  );
}

function InviteButton({ jobId, candidateId, invited, applied, onSent }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (applied) return null;
  if (invited) return <span className="chip">invited</span>;
  const send = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/company/jobs/${jobId}/invite`, { method: 'POST', body: { candidateId, message: formData(e).message } });
      toast('Invitation sent.', 'success');
      onSent();
    } catch (err) {
      setError(err.message);
    }
  };
  return open ? (
    <form onSubmit={send} className="space-y-2">
      <Field label="Message (optional)" as="textarea" name="message" rows={2} maxLength={500} placeholder="We think you would be a good fit for this job." />
      <Error_ text={error} />
      <span className="flex gap-2">
        <button className="btn">Send invite</button>
        <button type="button" className="btn-light" onClick={() => setOpen(false)}>Cancel</button>
      </span>
    </form>
  ) : (
    <button type="button" className="btn-light" onClick={() => setOpen(true)}>Invite to apply</button>
  );
}

function ApplicantCard({ application: { id, status, cvKey, job, candidate: c }, showJob, onChanged }) {
  const [failed, setFailed] = useState('');
  const setStatus = async (value) => {
    setFailed('');
    try {
      await api(`/company/applications/${id}`, { method: 'PATCH', body: { status: value } });
      toast('Status updated.', 'success');
      onChanged();
    } catch (e) {
      setFailed(e.message);
    }
  };
  return (
    <div className="card space-y-2">
      <p className="font-semibold">
        {c.name} · {c.experienceYears} yrs
        {showJob && <> <span className="font-normal text-slate-600">applied for</span> <Link to={`/company/jobs/${job.id}`} className="text-indigo-700 hover:underline">{job.title}</Link></>}
      </p>
      <p className="text-sm text-slate-600">{[c.contactEmail || c.email, c.phone].filter(Boolean).join(' · ')}</p>
      <Chips items={c.skills} />
      {c.experience.map((x, i) => (
        <p key={i} className="text-sm">
          <b>{x.role || 'Role'}</b>, {x.company} <span className="text-slate-500">({x.start} to {x.current ? 'now' : x.end})</span>
          {x.description && <span className="block text-slate-600">{x.description}</span>}
        </p>
      ))}
      {c.education.map((x, i) => (
        <p key={i} className="text-sm">
          <b>{x.degree}</b>{x.field && `, ${x.field}`}{x.institution && `, ${x.institution}`}{' '}
          <span className="text-slate-500">({x.startYear ?? '?'} to {x.endYear ?? 'now'})</span>
        </p>
      ))}
      {c.projects.map((x, i) => (
        <p key={i} className="text-sm">
          <b>Project: {x.name}</b>
          {x.description && <span className="block text-slate-600">{x.description}</span>}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <a href={`/api/cv/${cvKey}`} className="text-indigo-700 underline">Download CV</a>
        {c.linkedin && <a href={c.linkedin} target="_blank" rel="noreferrer" className="text-indigo-700 underline">LinkedIn</a>}
        <select aria-label={`Status for ${c.name}`} className="btn-light" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="APPLIED">Applied</option>
          <option value="SHORTLISTED">Shortlisted</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>
      <Error_ text={failed} />
    </div>
  );
}

export function CompanyApplicants() {
  const { data, error, reload } = useApi('/company/applications');
  const [jobId, setJobId] = useState('');
  const jobs = data ? [...new Map(data.map((a) => [a.job.id, a.job.title]))] : [];
  const shown = data?.filter((a) => !jobId || String(a.job.id) === jobId);
  return (
    <>
      <h1 className="text-2xl font-bold">Applicants</h1>
      <Error_ text={error} />
      {jobs.length > 1 && (
        <select aria-label="Filter by job" className="btn-light" value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">All jobs</option>
          {jobs.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      )}
      {data?.length === 0 && <p>Nobody has applied yet.</p>}
      {shown?.map((a) => <ApplicantCard key={a.id} application={a} showJob onChanged={reload} />)}
    </>
  );
}

export function CandidateSearch() {
  const [skills, setSkills] = useState([]);
  const [query, setQuery] = useState('/company/candidates');
  const { data, error } = useApi(query);
  const search = (e) => {
    e.preventDefault();
    const f = formData(e);
    const params = new URLSearchParams({ q: f.q, minExperience: f.minExperience, skills: skills.join(',') });
    setQuery(`/company/candidates?${params}`);
  };
  return (
    <>
      <h1 className="text-2xl font-bold">Find candidates</h1>
      <p className="text-sm text-slate-600">Only people who allowed companies to find them are listed. Contact details and CV stay hidden until they apply to one of your jobs.</p>
      <form onSubmit={search} className="card grid gap-3 sm:grid-cols-2">
        <Field label="Name" name="q" />
        <Field label="Minimum experience (years)" name="minExperience" type="number" min="0" max="60" step="0.5" />
        <div className="sm:col-span-2">
          <span className="block text-sm font-medium">Must have these skills</span>
          <SkillInput value={skills} onChange={setSkills} />
        </div>
        <div className="sm:col-span-2"><button className="btn">Search</button></div>
      </form>
      <Error_ text={error} />
      {data?.length === 0 && <p>No candidates found.</p>}
      {data?.map((c) => (
        <div key={c.id} className="card space-y-1">
          <p className="font-semibold">{c.name} · {c.experienceYears} yrs</p>
          <Chips items={c.skills} />
          {c.experience.map((x, i) => <p key={i} className="text-sm">{[x.role, x.company].filter(Boolean).join(', ')}</p>)}
          {c.education.length > 0 && (
            <p className="text-sm text-slate-600">{c.education.map((x) => [x.degree, x.field].filter(Boolean).join(' ')).join(' · ')}</p>
          )}
        </div>
      ))}
    </>
  );
}

function NotApproved({ status }) {
  return (
    <p className="card">
      {status === 'PENDING' ? 'Your company is waiting for admin approval. Refresh this page after approval.' : 'Your company was not approved.'}
    </p>
  );
}

export function PostJob({ user }) {
  const navigate = useNavigate();
  if (user.company.status !== 'APPROVED') return <NotApproved status={user.company.status} />;
  return (
    <>
      <h1 className="text-2xl font-bold">Post a job</h1>
      <JobForm onSaved={(job) => navigate(`/company/jobs/${job.id}`)} />
    </>
  );
}

export function CompanyJobs({ user }) {
  const approved = user.company.status === 'APPROVED';
  const { data, error } = useApi('/company/jobs');
  if (!approved) return <NotApproved status={user.company.status} />;
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">My jobs</h1>
        <Link to="/company/jobs/new" className="btn">Post a job</Link>
      </div>
      {data?.length === 0 && <p>You have not posted any job yet.</p>}
      <Error_ text={error} />
      {data?.map((job) => (
        <Link key={job.id} to={`/company/jobs/${job.id}`} className="card flex flex-wrap justify-between gap-2 hover:border-indigo-400">
          <span className="space-y-1">
            <span className="block font-semibold">{job.title}</span>
            <span className="block text-sm text-slate-600">{[job.location, formatSalary(job)].filter(Boolean).join(' · ')}</span>
            <Chips items={job.requiredSkills} />
          </span>
          <span className="chip h-fit">{job.status} · {job._count.applications} applicants</span>
        </Link>
      ))}
    </>
  );
}

export function CompanyJob() {
  const { id } = useParams();
  const job = useApi(`/company/jobs/${id}`);
  const applications = useApi(`/company/jobs/${id}/applications`);
  const top = useApi(`/company/jobs/${id}/top`);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('top');

  if (!job.data) return <Error_ text={job.error} />;
  const j = job.data;
  const tabs = [['top', 'Top candidates'], ['applicants', `Applicants (${applications.data?.length ?? 0})`]];
  return (
    <>
      <section className="card space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="text-2xl font-bold">{j.title}</h1>
          <span className="flex items-center gap-2">
            <span className="chip">{j.status}</span>
            <button type="button" className="btn-light" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Edit'}</button>
          </span>
        </div>
        {editing ? (
          <JobForm job={j} onSaved={() => { job.reload(); top.reload(); setEditing(false); }} />
        ) : (
          <>
            <p className="text-slate-600">
              {[j.location, formatSalary(j), j.minExperience > 0 && `${j.minExperience}+ yrs experience`].filter(Boolean).join(' · ')}
            </p>
            <Chips items={j.requiredSkills} />
            <p className="whitespace-pre-wrap">{j.description}</p>
          </>
        )}
      </section>

      <div role="tablist" className="flex gap-2 border-b border-slate-200">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px cursor-pointer border-b-2 px-4 py-2 font-medium ${tab === key ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'top' ? (
        <section role="tabpanel" className="space-y-2">
          <Error_ text={top.error} />
          {top.data?.length === 0 && <p>No matches yet. Add required skills to this job to get matches.</p>}
          <ol className="space-y-2">
            {top.data?.map((c, i) => (
              <li key={c.id} className="card space-y-1">
                <p className="font-semibold">{i + 1}. {c.name} · {c.score}% match · {c.experienceYears} yrs {c.applied && <span className="chip">applied</span>}</p>
                <Chips items={c.matched} />
                {c.missing.length > 0 && <p className="text-sm text-slate-600">Missing: {c.missing.map(skillLabel).join(', ')}</p>}
                {!c.meetsExperience && <p className="text-sm text-amber-700">Below the minimum experience</p>}
                <InviteButton jobId={j.id} candidateId={c.id} invited={c.invited} applied={c.applied} onSent={top.reload} />
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <section role="tabpanel" className="space-y-2">
          <Error_ text={applications.error} />
          {applications.data?.length === 0 && <p>No applications yet.</p>}
          {applications.data?.map((a) => <ApplicantCard key={a.id} application={a} onChanged={applications.reload} />)}
        </section>
      )}
    </>
  );
}
