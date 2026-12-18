import { useEffect, useState } from 'react';
import { titleCase } from '../../../server/src/skills.js';
import { api, useApi, formData, toast, Field, Error_, loadLabels } from '../lib.jsx';

export function Admin() {
  const { data, error, reload } = useApi('/admin/companies');
  const [failed, setFailed] = useState('');

  const setStatus = async (id, status) => {
    setFailed('');
    try {
      await api(`/admin/companies/${id}`, { method: 'PATCH', body: { status } });
      toast('Updated.', 'success');
      reload();
    } catch (e) {
      setFailed(e.message);
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Companies</h1>
      <Error_ text={error || failed} />
      {data?.map((c) => (
        <div key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{c.name} <span className="chip">{c.status}</span></p>
            <p className="text-sm text-slate-600">{[c.location, c.user.name, c.user.email, c.website].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex gap-2">
            {c.status !== 'APPROVED' && <button className="btn" onClick={() => setStatus(c.id, 'APPROVED')}>Approve</button>}
            {c.status !== 'REJECTED' && <button className="btn-light" onClick={() => setStatus(c.id, 'REJECTED')}>Reject</button>}
          </div>
        </div>
      ))}
    </>
  );
}

const WORDS = {
  skills: { title: 'Skills', one: 'skill', labelled: true, example: 'e.g. react', help: 'A skill nobody has used before waits here until you approve it or merge it into the skill it is a spelling of.' },
  degrees: { title: 'Degrees', one: 'degree', labelled: false, example: 'e.g. PGDM', help: 'People can type any degree. One that is not in the list waits here until you approve it or merge it into the degree it is a spelling of.' },
};
const toAliases = (text) => text.split(',').map((x) => x.trim()).filter(Boolean);
const shown = (e) => e.label || e.name;

// the skill and the degree lists are the same screen, so one component serves both
export function AdminDictionary({ kind }) {
  const w = WORDS[kind];
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const { data, error, reload } = useApi(`/admin/${kind}?q=${encodeURIComponent(q)}`);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(0); // the entry whose editor is open
  const done = async () => { await loadLabels(); reload(); };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{w.title}</h1>
        <button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : `Add a ${w.one}`}</button>
      </div>
      <p className="text-sm text-slate-600">{w.help}</p>
      {adding && (
        <AddForm
          kind={kind}
          w={w}
          onAdded={() => { setAdding(false); done(); }}
          onUseExisting={(e) => { setAdding(false); setSearch(e.name); setOpenId(e.id); }}
        />
      )}
      <input className="input" type="search" placeholder={`Search ${w.title.toLowerCase()} by name or spelling`} aria-label={`Search ${w.title.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} />
      <Error_ text={error} />

      {data?.pending.length > 0 && <h2 className="text-lg font-bold">Waiting for review ({data.pending.length})</h2>}
      {data?.pending.map((e) => <PendingRow key={e.id} entry={e} kind={kind} w={w} options={data.options} onDone={done} />)}

      <h2 className="text-lg font-bold">In the list ({data?.approved.length ?? 0}{q ? ` matching "${q}"` : ''})</h2>
      {data?.approved.length === 0 && <p>{q ? 'Nothing matches. Use "Add" to create it.' : 'Nothing here yet.'}</p>}
      {data?.approved.map((e) => (
        <ApprovedRow key={`${e.id}-${e.id === openId}`} entry={e} kind={kind} w={w} options={data.options} startOpen={e.id === openId} onDone={done} />
      ))}
    </>
  );
}

function AddForm({ kind, w, onAdded, onUseExisting }) {
  const [name, setName] = useState('');
  const [check, setCheck] = useState({ same: null, similar: [] });
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!name.trim()) return setCheck({ same: null, similar: [] });
    let stale = false;
    const timer = setTimeout(() => {
      api(`/admin/${kind}/check?name=${encodeURIComponent(name)}`).then((r) => !stale && setCheck(r), () => {});
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [name, kind]);

  const save = async (e) => {
    e.preventDefault();
    setFailed('');
    const f = formData(e);
    try {
      await api(`/admin/${kind}`, { method: 'POST', body: { name, label: f.label ?? '', aliases: toAliases(f.aliases) } });
      toast('Added.', 'success');
      onAdded();
    } catch (err) {
      setFailed(err.message);
    }
  };
  const { same, similar } = check;
  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
      <Field label={`${w.title.slice(0, -1)} name`} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.example} required maxLength={100} />
      {w.labelled && <Field label="Shown as (optional)" name="label" placeholder="e.g. React" maxLength={50} />}
      <div className={w.labelled ? 'sm:col-span-2' : ''}>
        <Field label="Other spellings (comma separated, optional)" name="aliases" placeholder={kind === 'skills' ? 'e.g. reactjs, react.js' : 'e.g. pgdm, post graduate diploma'} />
      </div>
      <div className="space-y-2 sm:col-span-2">
        {same && (
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
            <b>"{shown(same)}" already exists</b>{same.status === 'PENDING' && ' (it is waiting in the review list)'}. Adding it again would make a duplicate, so it is not saved.{' '}
            <button type="button" className="text-indigo-700 underline" onClick={() => onUseExisting(same)}>Open it to edit</button>
          </div>
        )}
        {!same && similar.length > 0 && (
          <p className="text-sm text-slate-600">Already in the list and similar: {similar.map(shown).join(', ')}. Is it one of these?</p>
        )}
        <Error_ text={failed} />
        <button className="btn" disabled={!!same || !name.trim()}>Add</button>
      </div>
    </form>
  );
}

function MergeBox({ entry, kind, options, onDone, setFailed }) {
  const [into, setInto] = useState('');
  const merge = async () => {
    setFailed('');
    try {
      await api(`/admin/${kind}/${entry.id}/merge`, { method: 'POST', body: { into: Number(into) } });
      toast('Merged. Every profile that used it was updated.', 'success');
      onDone();
    } catch (e) {
      setFailed(e.message);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={`Merge ${entry.name} into`} className="btn-light" value={into} onChange={(e) => setInto(e.target.value)}>
        <option value="">Or it is another spelling of…</option>
        {options.filter((x) => x.id !== entry.id).map((x) => <option key={x.id} value={x.id}>{shown(x)}</option>)}
      </select>
      <button className="btn-light" disabled={!into} onClick={merge}>Merge</button>
    </div>
  );
}

function PendingRow({ entry, kind, w, options, onDone }) {
  const [label, setLabel] = useState(titleCase(entry.name));
  const [failed, setFailed] = useState('');
  const approve = async () => {
    setFailed('');
    try {
      await api(`/admin/${kind}/${entry.id}/approve`, { method: 'POST', body: { label } });
      toast('Approved.', 'success');
      onDone();
    } catch (e) {
      setFailed(e.message);
    }
  };
  return (
    <div className="card space-y-2">
      <p>
        <span className="chip">{entry.name}</span>
        <span className="ml-2 text-sm text-slate-600">used {entry.uses} time{entry.uses === 1 ? '' : 's'}</span>
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {w.labelled && (
          <label className="text-sm font-medium">
            Shown as
            <input className="input" value={label} maxLength={50} onChange={(e) => setLabel(e.target.value)} />
          </label>
        )}
        <button className="btn" onClick={approve}>Approve as a new {w.one}</button>
      </div>
      <MergeBox entry={entry} kind={kind} options={options} onDone={onDone} setFailed={setFailed} />
      <Error_ text={failed} />
    </div>
  );
}

function ApprovedRow({ entry, kind, w, options, startOpen, onDone }) {
  const [editing, setEditing] = useState(startOpen);
  const [failed, setFailed] = useState('');
  const save = async (e) => {
    e.preventDefault();
    setFailed('');
    const f = formData(e);
    try {
      await api(`/admin/${kind}/${entry.id}`, { method: 'PUT', body: { name: f.name, label: f.label ?? '', aliases: toAliases(f.aliases) } });
      setEditing(false);
      toast('Saved.', 'success');
      onDone();
    } catch (err) {
      setFailed(err.message);
    }
  };
  return (
    <div className="card space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="space-x-2">
          <b>{shown(entry)}</b>
          {entry.label && entry.label !== entry.name && <span className="text-sm text-slate-500">({entry.name})</span>}
          {entry.aliases.length > 0 && <span className="text-sm text-slate-600">also: {entry.aliases.join(', ')}</span>}
        </p>
        <button className="btn-light" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Edit'}</button>
      </div>
      {editing && (
        <>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" name="name" defaultValue={entry.name} required maxLength={100} />
            {w.labelled && <Field label="Shown as" name="label" defaultValue={entry.label} maxLength={50} />}
            <div className="sm:col-span-2">
              <Field label="Other spellings (comma separated)" name="aliases" defaultValue={entry.aliases.join(', ')} />
            </div>
            <p className="text-sm text-slate-600 sm:col-span-2">
              Changing the name updates every profile{kind === 'skills' ? ' and job' : ''} that uses it, and the old name stays understood as a spelling.
            </p>
            <div className="sm:col-span-2"><button className="btn">Save</button></div>
          </form>
          <MergeBox entry={entry} kind={kind} options={options} onDone={onDone} setFailed={setFailed} />
        </>
      )}
      <Error_ text={failed} />
    </div>
  );
}
