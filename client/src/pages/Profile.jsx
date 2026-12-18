import { useState } from 'react';
import { DEGREES } from '../../../server/src/lists.js';
import { api, useApi, toast, Field, Error_, SkillInput } from '../lib.jsx';

const REASONS = {
  'no-key': 'Auto-fill is not set up on this server.',
  busy: 'The AI service is busy or too slow right now, try again in a minute.',
  failed: 'The CV could not be read automatically.',
};
const NEW = {
  experience: { company: '', role: '', start: '', end: '', current: false, description: '' },
  projects: { name: '', description: '' },
  education: { degree: '', field: '', institution: '', startYear: null, endYear: null },
};
const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: thisYear + 7 - 1980 }, (_, i) => thisYear + 6 - i);

function Section({ title, hint, addLabel, onAdd, children }) {
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          {hint && <p className="text-sm text-slate-600">{hint}</p>}
        </div>
        {onAdd && <button type="button" className="btn-light" onClick={onAdd}>+ {addLabel}</button>}
      </div>
      {children}
    </section>
  );
}

const Entry = ({ onRemove, children }) => (
  <div className="relative grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
    {children}
    <button type="button" className="justify-self-start text-sm text-red-700 underline sm:col-span-2" onClick={onRemove}>Remove</button>
  </div>
);

const YearSelect = ({ label, value, onChange, blank }) => (
  <Field label={label} as="select" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
    <option value="">{blank}</option>
    {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
  </Field>
);

export function Profile() {
  const degrees = useApi('/degrees');
  const { data, error } = useApi('/candidate/profile');
  const [form, setForm] = useState(null);
  const [cvKey, setCvKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  if (data && !form) setForm(data); // fill the editable copy once, after loading
  if (!form) return <Error_ text={error} />;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (key, i, patch) => set({ [key]: form[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const addItem = (key) => set({ [key]: [...form[key], NEW[key]] });
  const removeItem = (key, i) => set({ [key]: form[key].filter((_, j) => j !== i) });

  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const body = new FormData();
    body.append('cv', file);
    setBusy(true);
    setFailed('');
    try {
      const res = await api('/candidate/cv', { method: 'POST', body });
      setCvKey(res.cvKey);
      if (res.fields) {
        const { name, email, ...found } = res.fields;
        // CV values replace what is in the form; anything the CV does not mention stays
        const filled = Object.entries({ ...found, contactEmail: email }).filter(([, v]) => (Array.isArray(v) ? v.length : v));
        set(Object.fromEntries(filled));
        toast('CV uploaded and the form is filled in. Please check everything, then save.', 'success');
      } else {
        toast(`CV uploaded. ${REASONS[res.reason] ?? REASONS.failed} Please fill the form by hand.`, 'warning');
      }
    } catch (err) {
      setFailed(err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setFailed('');
    try {
      const { experience, projects, education, skills, phone, contactEmail, linkedin, searchable } = form;
      set(await api('/candidate/profile', { method: 'PUT', body: { experience, projects, education, skills, phone, contactEmail, linkedin, searchable } }));
      toast('Profile saved.', 'success');
    } catch (err) {
      setFailed(err.message);
    }
  };

  const key = cvKey || form.cvKey;
  return (
    <form onSubmit={save} className="space-y-4">
      <h1 className="text-2xl font-bold">My profile</h1>

      <section className="card space-y-2">
        <label className="block font-medium">
          Upload CV (PDF, max 2 MB)
          <input type="file" accept="application/pdf" onChange={upload} disabled={busy} className="input" />
        </label>
        {busy && <p role="status">Reading your CV…</p>}
        {key && <a href={`/api/cv/${key}`} className="text-indigo-700 underline">Download current CV</a>}
        <Error_ text={failed} />
      </section>

      <Section title="Contact">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Phone" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          <Field label="Contact email" type="email" value={form.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} />
          <Field label="LinkedIn URL" type="url" value={form.linkedin} onChange={(e) => set({ linkedin: e.target.value })} />
        </div>
      </Section>

      <Section title="Skills" hint="Start typing and pick a skill, or type your own and press Enter.">
        <SkillInput value={form.skills} onChange={(skills) => set({ skills })} />
      </Section>

      <Section title="Work experience" addLabel="Add experience" onAdd={() => addItem('experience')} hint={form.experienceYears ? `About ${form.experienceYears} years in total (calculated when you save)` : undefined}>
        {form.experience.length === 0 && <p className="text-sm text-slate-600">No experience added. Freshers can leave this empty.</p>}
        {form.experience.map((x, i) => (
          <Entry key={i} onRemove={() => removeItem('experience', i)}>
            <Field label="Company" value={x.company} onChange={(e) => setItem('experience', i, { company: e.target.value })} required />
            <Field label="Job title" value={x.role} onChange={(e) => setItem('experience', i, { role: e.target.value })} />
            <Field label="From" type="month" value={x.start} onChange={(e) => setItem('experience', i, { start: e.target.value })} required />
            <div className="space-y-1">
              <Field label="To" type="month" value={x.end} disabled={x.current} onChange={(e) => setItem('experience', i, { end: e.target.value })} required={!x.current} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={x.current} onChange={(e) => setItem('experience', i, { current: e.target.checked, end: '' })} />
                I currently work here
              </label>
            </div>
            <div className="sm:col-span-2">
              <Field label="What did you do there?" as="textarea" rows={3} value={x.description} onChange={(e) => setItem('experience', i, { description: e.target.value })} />
            </div>
          </Entry>
        ))}
      </Section>

      <Section title="Projects" addLabel="Add project" onAdd={() => addItem('projects')}>
        {form.projects.map((x, i) => (
          <Entry key={i} onRemove={() => removeItem('projects', i)}>
            <div className="sm:col-span-2">
              <Field label="Project name" value={x.name} onChange={(e) => setItem('projects', i, { name: e.target.value })} required />
            </div>
            <div className="sm:col-span-2">
              <Field label="What did you build?" as="textarea" rows={3} value={x.description} onChange={(e) => setItem('projects', i, { description: e.target.value })} />
            </div>
          </Entry>
        ))}
      </Section>

      <Section title="Education" addLabel="Add education" onAdd={() => addItem('education')}>
        {form.education.map((x, i) => (
          <Entry key={i} onRemove={() => removeItem('education', i)}>
            <Field label="Degree" list="degree-suggestions" required placeholder="e.g. B.Tech, MBA, PGDM" maxLength={100} value={x.degree} onChange={(e) => setItem('education', i, { degree: e.target.value })} />
            <Field label="Field of study" value={x.field} placeholder="e.g. Computer Science" onChange={(e) => setItem('education', i, { field: e.target.value })} />
            <div className="sm:col-span-2">
              <Field label="School / college / university" value={x.institution} onChange={(e) => setItem('education', i, { institution: e.target.value })} />
            </div>
            <YearSelect label="From (year)" blank="Select year" value={x.startYear} onChange={(startYear) => setItem('education', i, { startYear })} />
            <YearSelect label="To (year)" blank="Present" value={x.endYear} onChange={(endYear) => setItem('education', i, { endYear })} />
          </Entry>
        ))}
      </Section>

      <datalist id="degree-suggestions">{(degrees.data ?? DEGREES).map((d) => <option key={d} value={d} />)}</datalist>

      <label className="card flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.searchable} onChange={(e) => set({ searchable: e.target.checked })} />
        Companies can find me (they see my name, skills and experience)
      </label>

      <Error_ text={failed} />
      <button className="btn" disabled={busy}>Save profile</button>
    </form>
  );
}
