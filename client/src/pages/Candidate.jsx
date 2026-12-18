import { Link } from 'react-router-dom';
import { formatSalary } from '../../../server/src/lists.js';
import { useState } from 'react';
import { api, useApi, toast, Error_, Chips } from '../lib.jsx';

export function MyApplications() {
  const { data, error } = useApi('/candidate/applications');
  return (
    <>
      <h1 className="text-2xl font-bold">My applications</h1>
      <Error_ text={error} />
      {data?.length === 0 && <p>You have not applied to any job yet.</p>}
      {data?.map(({ id, status, createdAt, cvKey, job }) => (
        <div key={id} className="card space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <Link to={`/jobs/${job.id}`} className="font-semibold text-indigo-700 hover:underline">
              {job.title} · {job.company.name}
            </Link>
            <span className="chip">{status}</span>
          </div>
          <p className="text-sm text-slate-600">
            {[job.location, formatSalary(job), job.minExperience > 0 && `${job.minExperience}+ yrs`].filter(Boolean).join(' · ')}
            {' · '}Applied on {new Date(createdAt).toLocaleDateString()}
            {job.status === 'CLOSED' && ' · Job closed'}
          </p>
          <Chips items={job.requiredSkills} />
          <details>
            <summary className="cursor-pointer text-sm text-indigo-700">Job description</summary>
            <p className="mt-1 whitespace-pre-line text-sm">{job.description}</p>
          </details>
          <a href={`/api/cv/${cvKey}`} className="text-sm text-indigo-700 underline">The CV I sent</a>
        </div>
      ))}
    </>
  );
}

function Invitation({ invitation: { message, createdAt, applied, open, job }, onApplied }) {
  const [error, setError] = useState('');
  const apply = async () => {
    setError('');
    try {
      await api(`/candidate/jobs/${job.id}/apply`, { method: 'POST' });
      toast('Application sent.', 'success');
      onApplied();
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <div className="card space-y-2">
      <p>
        <b>{job.company.name}</b> wants to connect with you about <Link to={`/jobs/${job.id}`} className="font-semibold text-indigo-700 hover:underline">{job.title}</Link>.
      </p>
      {message && <p className="border-l-2 border-indigo-200 pl-3 text-slate-700">{message}</p>}
      <p className="text-sm text-slate-600">
        {[job.location, formatSalary(job)].filter(Boolean).join(' · ')} · Received {new Date(createdAt).toLocaleDateString()}
      </p>
      <Chips items={job.requiredSkills} />
      {applied ? (
        <span className="chip">You applied</span>
      ) : open ? (
        <button type="button" className="btn" onClick={apply}>Apply now</button>
      ) : (
        <span className="text-sm text-slate-600">This job is no longer open.</span>
      )}
      <Error_ text={error} />
      {error.includes('CV') && <Link to="/profile" className="text-sm text-indigo-700 underline">Go to my profile to upload a CV</Link>}
    </div>
  );
}

export function Inbox({ onChanged }) {
  const { data, error, reload } = useApi('/candidate/invitations');
  return (
    <>
      <h1 className="text-2xl font-bold">Inbox</h1>
      <Error_ text={error} />
      {data?.length === 0 && <p>No messages yet. Companies that find your profile can invite you to apply here.</p>}
      {data?.map((i) => <Invitation key={i.id} invitation={i} onApplied={() => { reload(); onChanged(); }} />)}
    </>
  );
}
