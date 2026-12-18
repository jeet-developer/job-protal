import { useState } from 'react';
import { api, formData, toast, Field, PasswordField, Error_ } from '../lib.jsx';

function Details({ user, setUser }) {
  const [state, setState] = useState({ ok: '', error: '' });
  const company = user.company;
  const save = async (e) => {
    setState({ ok: '', error: '' });
    e.preventDefault();
    try {
      const { user: updated } = await api('/account', { method: 'PUT', body: formData(e) });
      setUser(updated);
      toast('Saved.', 'success');
    } catch (err) {
      setState({ ok: '', error: err.message });
    }
  };
  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
      <h2 className="text-lg font-bold sm:col-span-2">Account details</h2>
      <Field label="Your name" name="name" defaultValue={user.name} required />
      <Field label="Email" name="email" type="email" defaultValue={user.email} required />
      {company && (
        <>
          <Field label="Company name" name="companyName" defaultValue={company.name} required />
          <Field label="Company location" name="location" defaultValue={company.location} required />
          <Field label="Website" name="website" defaultValue={company.website} placeholder="https://" />
        </>
      )}
      <div className="sm:col-span-2">
        <PasswordField label="Current password (only needed to change your email)" name="currentPassword" autoComplete="current-password" />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Error_ text={state.error} />
        <button className="btn">Save</button>
      </div>
    </form>
  );
}

function Password() {
  const [state, setState] = useState({ ok: '', error: '' });
  const save = async (e) => {
    e.preventDefault();
    const form = e.target;
    const { currentPassword, newPassword, confirm } = formData(e);
    if (newPassword !== confirm) return setState({ ok: '', error: 'The new passwords do not match' });
    setState({ ok: '', error: '' });
    try {
      await api('/account/password', { method: 'PUT', body: { currentPassword, newPassword } });
      form.reset();
      toast('Password changed.', 'success');
    } catch (err) {
      setState({ ok: '', error: err.message });
    }
  };
  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-3">
      <h2 className="text-lg font-bold sm:col-span-3">Change password</h2>
      <PasswordField label="Current password" name="currentPassword" required autoComplete="current-password" />
      <PasswordField label="New password (8+ characters)" name="newPassword" required minLength={8} maxLength={72} autoComplete="new-password" />
      <PasswordField label="Repeat new password" name="confirm" required minLength={8} maxLength={72} autoComplete="new-password" />
      <div className="space-y-2 sm:col-span-3">
        <Error_ text={state.error} />
        <button className="btn">Change password</button>
      </div>
    </form>
  );
}

export function Settings({ user, setUser }) {
  return (
    <>
      <h1 className="text-2xl font-bold">Settings</h1>
      <Details user={user} setUser={setUser} />
      <Password />
    </>
  );
}
