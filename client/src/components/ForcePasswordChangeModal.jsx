import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import BrandLogo from './BrandLogo.jsx';

export default function ForcePasswordChangeModal() {
  const { user, changePassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!user?.requirePasswordChange) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!currentPassword) {
      setError('Please enter your current temporary password.');
      return;
    }
    if (newPassword.length < 12) {
      setError('Permanent password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    // Check against phone and email
    if (user.email && newPassword.trim().toLowerCase() === user.email.toLowerCase()) {
      setError('Permanent password cannot be the same as your email address.');
      return;
    }
    if (user.phone) {
      const cleanPass = newPassword.trim().replace(/[\s\-\(\)\+]/g, '');
      const cleanPhone = user.phone.replace(/[\s\-\(\)\+]/g, '');
      if (cleanPass === cleanPhone || newPassword.trim() === user.phone) {
        setError('Permanent password cannot be the same as your phone number.');
        return;
      }
    }
    setSubmitting(true);
    try {
      await changePassword({ currentPassword, newPassword });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update password. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-navyDark/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 sm:p-8 shadow-2xl border border-slate-100">
        <div className="flex flex-col items-center text-center mb-5">
          <BrandLogo className="h-10 w-auto mb-2" variant="dark" />
          <h2 className="text-lg font-bold text-slate-900">Password Change Required</h2>
          <p className="mt-1 text-xs text-slate-500">
            Your account was provisioned with a temporary password. You must set a permanent secure password to continue.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800 border border-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Current Temporary Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
              placeholder="••••••••••••"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              New Password (min 12 characters)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
              placeholder="••••••••••••"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
              placeholder="••••••••••••"
            />
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="touch-target w-full rounded-xl bg-gradient-to-r from-brand-navy to-brand-blue py-3 font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60 transition text-sm"
            >
              {submitting ? 'Setting New Password…' : 'Update Password & Access CRM'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 py-1"
            >
              Sign out instead
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
