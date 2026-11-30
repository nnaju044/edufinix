import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { user, ready, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  if (ready && user) return <Navigate to={user.role === 'salesperson' ? '/workspace' : '/dashboard'} replace />;
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try { const signedInUser = await login({ email, password }); navigate(location.state?.from?.pathname || (signedInUser.role === 'salesperson' ? '/workspace' : '/dashboard'), { replace: true }); }
    catch (err) { setError(err.response?.data?.error?.message || 'Unable to sign in. Try again.'); }
    finally { setBusy(false); }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-navyDark via-brand-navy to-brand-navyLight px-4 py-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo className="h-14 w-auto mb-2" variant="light" />
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
            EduFinix Academy · Sales Portal
          </p>
        </div>

        <form onSubmit={submit} className="space-y-5 rounded-2xl bg-white p-7 shadow-xl border border-slate-100">
          <header>
            <h1 className="text-xl font-bold text-slate-900">Sign in to your workspace</h1>
            <p className="mt-1 text-xs text-slate-500">Access your assigned leads, follow-ups, and performance.</p>
          </header>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 border border-red-100">{error}</p>}
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Email address
            <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20" placeholder="sales@edufinix.com" />
          </label>
          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 pl-3.5 pr-11 py-2.5 text-sm text-[#000000] focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 focus:outline-none focus:text-brand-blue"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.964-7.178z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <button disabled={busy} className="touch-target w-full rounded-xl bg-gradient-to-r from-brand-navy to-brand-blue py-3 font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60 transition">
            {busy ? 'Signing in…' : 'Sign in to CRM'}
          </button>
        </form>
      </div>
    </main>
  );
}
