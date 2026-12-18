import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, loadLabels, Toaster } from './lib.jsx';
import { Jobs, JobDetail } from './pages/Jobs.jsx';
import { Login, Register } from './pages/Auth.jsx';
import { MyApplications, Inbox } from './pages/Candidate.jsx';
import { Profile } from './pages/Profile.jsx';
import { CompanyJobs, CompanyJob, CompanyApplicants, CandidateSearch, PostJob } from './pages/Company.jsx';
import { Settings } from './pages/Settings.jsx';
import { Admin, AdminDictionary } from './pages/Admin.jsx';
import './index.css';

const links = {
  CANDIDATE: [['/profile', 'My profile'], ['/applications', 'My applications'], ['/inbox', 'Inbox']],
  COMPANY: [['/company', 'My jobs'], ['/company/jobs/new', 'Post a job'], ['/company/applicants', 'Applicants'], ['/company/candidates', 'Find candidates']],
  ADMIN: [['/admin', 'Companies'], ['/admin/skills', 'Skills'], ['/admin/degrees', 'Degrees']],
};

function App() {
  const [user, setUser] = useState(undefined);
  const navigate = useNavigate();
  const location = useLocation();

  // invitations still waiting for an answer, shown next to "Inbox"
  const [waiting, setWaiting] = useState(0);
  const countWaiting = useCallback(() => {
    api('/candidate/invitations').then((rows) => setWaiting(rows.filter((i) => !i.applied && i.open).length), () => {});
  }, []);
  const isCandidate = user?.role === 'CANDIDATE';
  useEffect(() => {
    if (isCandidate) countWaiting();
  }, [isCandidate, countWaiting, location.pathname]);

  useEffect(() => {
    // the skill names are loaded first, so no page ever shows a skill in lower case for a moment
    Promise.all([api('/auth/me').catch(() => ({ user: null })), loadLabels()]).then(([d]) => setUser(d.user));
  }, []);

  if (user === undefined) return <p className="p-8">Loading…</p>;

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
    navigate('/');
  };
  // the server enforces roles; this only keeps people on pages that make sense
  // wrong role goes home (not to /login, which would send a logged in person straight back here)
  const only = (role, page) =>
    user?.role === role ? page : user ? <Navigate to="/" replace /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // log in and sign up pages are for visitors; a logged in person goes back where they came from, or home
  const publicOnly = (page) => (user ? <Navigate to={location.state?.from ?? '/'} replace /> : page);

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-4 p-4">
          <Link to="/" className="text-lg font-bold text-indigo-700">Job Portal</Link>
          <span className="flex-1" />
          {user ? (
            <>
              {[...links[user.role], ['/settings', 'Settings']].map(([to, label]) => <Link key={to} to={to} className="hover:underline">{label}{to === '/inbox' && waiting > 0 && <span className="ml-1 rounded-full bg-indigo-600 px-1.5 text-xs text-white">{waiting}</span>}</Link>)}
              <button className="btn-light" onClick={logout}>Log out ({user.name})</button>
            </>
          ) : (
            <>
              <Link to="/login" className="hover:underline">Log in</Link>
              <Link to="/register" className="btn">Sign up</Link>
            </>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <Routes>
          <Route path="/" element={<Jobs />} />
          <Route path="/jobs/:id" element={<JobDetail user={user} />} />
          <Route path="/login" element={publicOnly(<Login setUser={setUser} />)} />
          <Route path="/register" element={publicOnly(<Register setUser={setUser} />)} />
          <Route path="/profile" element={only('CANDIDATE', <Profile />)} />
          <Route path="/applications" element={only('CANDIDATE', <MyApplications />)} />
          <Route path="/inbox" element={only('CANDIDATE', <Inbox onChanged={countWaiting} />)} />
          <Route path="/company" element={only('COMPANY', <CompanyJobs user={user} />)} />
          <Route path="/company/applicants" element={only('COMPANY', <CompanyApplicants />)} />
          <Route path="/company/candidates" element={only('COMPANY', <CandidateSearch />)} />
          <Route path="/company/jobs/new" element={only('COMPANY', <PostJob user={user} />)} />
          <Route path="/company/jobs/:id" element={only('COMPANY', <CompanyJob />)} />
          <Route path="/settings" element={user ? <Settings user={user} setUser={setUser} /> : <Navigate to="/login" replace state={{ from: '/settings' }} />} />
          <Route path="/admin" element={only('ADMIN', <Admin />)} />
          <Route path="/admin/skills" element={only('ADMIN', <AdminDictionary key="skills" kind="skills" />)} />
          <Route path="/admin/degrees" element={only('ADMIN', <AdminDictionary key="degrees" kind="degrees" />)} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <Toaster />
  </StrictMode>,
);
