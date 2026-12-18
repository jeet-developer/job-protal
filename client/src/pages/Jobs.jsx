import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatSalary } from '../../../server/src/lists.js';
import { api, useApi, formData, toast, Chips, Error_ } from '../lib.jsx';

export function Jobs() {
  const [query, setQuery] = useState('');
  const { data, error } = useApi(`/jobs?${query}`);
  const search = (e) => {
    e.preventDefault();
    setQuery(new URLSearchParams(formData(e)).toString());
  };
  return (
    <>
      <h1 className="text-2xl font-bold">Open jobs</h1>
      <form onSubmit={search} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" name="q" placeholder="Job title" aria-label="Job title" />
        <input className="input" name="location" placeholder="Location" aria-label="Location" />
        <button className="btn mt-1">Search</button>
      </form>
      <Error_ text={error} />
      {data?.length === 0 && <p>No jobs found.</p>}
      {data?.map((job) => (
        <Link key={job.id} to={`/jobs/${job.id}`} className="card block space-y-1 hover:border-indigo-400">
          <h2 className="font-semibold">{job.title}</h2>
          <p className="text-sm text-slate-600">{[job.company.name, job.location, formatSalary(job)].filter(Boolean).join(' · ')}</p>
          <Chips items={job.requiredSkills} />
        </Link>
      ))}
    </>
  );
}

export function JobDetail({ user }) {
  const { id } = useParams();
  const { data: job, error } = useApi(`/jobs/${id}`);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState('');

  const apply = async () => {
    setFailed('');
    try {
      await api(`/candidate/jobs/${id}/apply`, { method: 'POST' });
      setMessage('Application sent.');
      toast('Application sent.', 'success');
    } catch (e) {
      setFailed(e.message);
    }
  };

  if (!job) return <Error_ text={error} />;
  return (
    <article className="card space-y-3">
      <h1 className="text-2xl font-bold">{job.title}</h1>
      <p className="text-slate-600">{[job.company.name, job.location, formatSalary(job)].filter(Boolean).join(' · ')}</p>
      {job.company.website && (
        <a href={job.company.website} target="_blank" rel="noreferrer" className="text-indigo-700 underline">{job.company.website}</a>
      )}
      <p className="whitespace-pre-wrap">{job.description}</p>
      {job.minExperience > 0 && <p>Experience: {job.minExperience}+ years</p>}
      <Chips items={job.requiredSkills} />
      {!user && <p><Link to="/login" className="text-indigo-700 underline">Log in</Link> as a candidate to apply.</p>}
      {user?.role === 'CANDIDATE' && (message ? <p role="status" className="text-green-700">{message}</p> : <button className="btn" onClick={apply}>Apply</button>)}
      <Error_ text={failed} />
      {failed === 'Upload your CV first' && <Link to="/profile" className="text-indigo-700 underline">Go to my profile</Link>}
    </article>
  );
}
