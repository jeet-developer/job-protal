import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { normalizeSkills, titleCase } from '../../server/src/skills.js';

export async function api(path, { method = 'GET', body } = {}) {
  const form = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: form ? body : body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Request failed');
  return data;
}

export function useApi(path) {
  const [state, setState] = useState({ data: null, error: '' });
  const latest = useRef(0);
  // an answer that arrives after a newer request was sent (a slow list, then a quick search) is ignored
  const load = useCallback(() => {
    const mine = ++latest.current;
    return api(path).then(
      (data) => mine === latest.current && setState({ data, error: '' }),
      (e) => mine === latest.current && setState({ data: null, error: e.message }),
    );
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load };
}

export const formData = (e) => Object.fromEntries(new FormData(e.target));
export const toList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function Field({ label, as: Tag = 'input', ...props }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <Tag className="input" {...props} />
    </label>
  );
}

// Messages for save, error and success pop up at the top of the screen, so they are seen wherever the form is scrolled to.
let toasts = [];
let nextToast = 1;
const listeners = new Set();
const publish = (next) => { toasts = next; listeners.forEach((l) => l()); };
const dismiss = (id) => publish(toasts.filter((t) => t.id !== id));

/** kind: 'error' | 'success' | 'warning'. The same message shown again replaces the old one instead of piling up. */
export function toast(message, kind = 'error') {
  const id = nextToast++;
  publish([...toasts.filter((t) => t.message !== message), { id, message, kind }].slice(-4));
  setTimeout(() => dismiss(id), kind === 'error' ? 9000 : 5000);
}

const LOOK = {
  error: 'border-red-300 bg-red-50 text-red-900',
  success: 'border-green-300 bg-green-50 text-green-900',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
};

export function Toaster() {
  const list = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => toasts);
  return (
    <div className="pointer-events-none fixed top-4 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] space-y-2">
      {list.map((t) => (
        <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex items-start gap-3 rounded-md border p-3 text-sm shadow-lg ${LOOK[t.kind]}`}>
          <p className="flex-1">{t.message}</p>
          <button type="button" aria-label="Dismiss" className="cursor-pointer text-lg leading-none opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}

// kept as a component so every page that shows an error shows it as a toast: <Error_ text={error} />
export function Error_({ text }) {
  useEffect(() => {
    if (text) toast(text);
  }, [text]);
  return null;
}

// skills are stored as lower case keys ("postgresql"); people see them as the dictionary spells them ("PostgreSQL")
let labels = {};
export const loadLabels = () => api('/skills/labels').then((l) => { labels = l; }, () => {});
export const skillLabel = (key) => labels[key] ?? titleCase(key);

export const Chips = ({ items }) => (
  <span className="flex flex-wrap gap-1">{items.map((s) => <span key={s} className="chip">{skillLabel(s)}</span>)}</span>
);

const eye = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z';
const eyeOff = 'M3 3l18 18 M10.6 10.6a3 3 0 0 0 4.2 4.2 M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1 M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1';

export function PasswordField({ label, ...props }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} className="input pr-10" type={shown ? 'text' : 'password'} {...props} />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          className="absolute inset-y-0 right-0 mt-1 cursor-pointer px-3 text-slate-500 hover:text-slate-900"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={shown ? eyeOff : eye} />
          </svg>
        </button>
      </div>
    </div>
  );
}

export function SkillInput({ value, onChange }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const typed = text.trim().toLowerCase();
  // the list comes from the skill dictionary on the server: the popular skills when the box is empty, matches while typing.
  // Any other skill can still be typed.
  const [focused, setFocused] = useState(false);
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (!focused) return;
    let stale = false;
    const timer = setTimeout(() => {
      api(`/skills?q=${encodeURIComponent(typed)}`).then((list) => {
        if (stale) return;
        for (const s of list) if (s.label) labels[s.name] ??= s.label;
        setFound(list);
      }, () => {});
    }, typed ? 150 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [typed, focused]);
  const shownList = focused ? found.filter((s) => !value.includes(s.name)) : [];
  const options = shownList.map((s) => s.name);
  // "node" and Enter means Node.js when "node" is a name or another spelling of a skill in the list
  const exact = shownList.find((s) => s.name === typed || s.aliases?.includes(typed))?.name;

  const add = (skill) => {
    const [clean] = normalizeSkills([skill]);
    if (clean && !value.includes(clean) && value.length < 100) onChange([...value, clean]);
    setText('');
    setActive(-1);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault(); // Enter must not submit the whole profile form
      add(options[active] ?? exact ?? text);
    } else if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setActive((active + 1) % options.length);
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setActive((active - 1 + options.length) % options.length);
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className="relative">
      <div className="input flex flex-wrap items-center gap-1.5 focus-within:ring-2 focus-within:ring-indigo-400">
        {value.map((s) => (
          <span key={s} className="flex items-center gap-1 rounded-full bg-indigo-100 py-0.5 pr-1 pl-3 text-sm text-indigo-900">
            {skillLabel(s)}
            <button type="button" aria-label={`Remove ${skillLabel(s)}`} className="size-5 cursor-pointer rounded-full hover:bg-indigo-200" onClick={() => onChange(value.filter((x) => x !== s))}>×</button>
          </span>
        ))}
        <input
          role="combobox"
          aria-label="Add a skill"
          aria-expanded={options.length > 0}
          aria-controls="skill-options"
          aria-activedescendant={active >= 0 ? `skill-${active}` : undefined}
          className="min-w-32 flex-1 bg-transparent py-1 outline-none"
          placeholder={value.length ? '' : 'Type a skill, press Enter'}
          value={text}
          onChange={(e) => { setText(e.target.value); setActive(-1); }}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </div>
      {options.length > 0 && (
        <ul id="skill-options" role="listbox" className="absolute z-10 mt-1 w-full rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {options.map((s, i) => (
            <li key={s} id={`skill-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); add(s); }} className={`cursor-pointer px-3 py-1.5 ${i === active ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
              {skillLabel(s)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
