import { useState } from 'react';
import { api, formData, Field, PasswordField, Error_ } from '../lib.jsx';

function useAuthForm(path, setUser) {
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { user } = await api(path, { method: 'POST', body: formData(e) });
      setUser(user); // the PublicOnly route then moves the person on
    } catch (err) {
      setError(err.message);
    }
  };
  return { error, submit };
}

export function Login({ setUser }) {
  const { error, submit } = useAuthForm('/auth/login', setUser);
  return (
    <form onSubmit={submit} className="card mx-auto max-w-sm space-y-3">
      <h1 className="text-xl font-bold">Log in</h1>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <Error_ text={error} />
      <button className="btn w-full">Log in</button>
    </form>
  );
}

function SignUp({ type, setUser }) {
  const { error, submit } = useAuthForm(`/auth/register/${type}`, setUser);
  const company = type === 'company';
  return (
    <form onSubmit={submit} className="space-y-3">
      {company && <Field label="Company name" name="companyName" required />}
      <Field label={company ? 'Contact person' : 'Full name'} name="name" autoComplete="name" required />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <PasswordField label="Password (8+ characters)" name="password" autoComplete="new-password" minLength={8} required />
      {company ? (
        <>
          <Field label="Website (optional)" name="website" type="url" placeholder="https://" />
          <Field label="Location" name="location" required />
          <p className="text-sm text-slate-600">An admin must approve your company before you can post jobs.</p>
        </>
      ) : (
        <Field label="Phone" name="phone" type="tel" autoComplete="tel" required />
      )}
      <Error_ text={error} />
      <button className="btn w-full">Create account</button>
    </form>
  );
}

export function Register({ setUser }) {
  const [type, setType] = useState('candidate');
  return (
    <div className="card mx-auto max-w-sm space-y-3">
      <h1 className="text-xl font-bold">Sign up</h1>
      <div className="grid grid-cols-2 gap-2">
        {[['candidate', 'Candidate'], ['company', 'Company']].map(([value, label]) => (
          <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)} className={type === value ? 'btn' : 'btn-light'}>
            {label}
          </button>
        ))}
      </div>
      <SignUp key={type} type={type} setUser={setUser} />
    </div>
  );
}
