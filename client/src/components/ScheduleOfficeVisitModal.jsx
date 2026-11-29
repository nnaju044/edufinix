import { useState } from 'react';
import { leadApi } from '../services/api/leads.js';

function toIstIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return '';
  const [, year, month, day, hour, minute] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - (5 * 60 + 30) * 60_000).toISOString();
}

export default function ScheduleOfficeVisitModal({ lead, onClose, onSuccess }) {
  const [visitDate, setVisitDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!visitDate) {
      setError('Please select a planned visit date and time.');
      return;
    }
    const iso = toIstIso(visitDate);
    if (!iso) {
      setError('Invalid date format.');
      return;
    }

    setSubmitting(true);
    try {
      await leadApi.scheduleOfficeVisit(lead.leadId || lead._id, {
        visitDate: iso,
        remarks: remarks.trim() || undefined,
      });
      onSuccess?.(`Office visit scheduled for ${lead.name} successfully!`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to schedule office visit.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
        <header className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Schedule Office Visit</h3>
            <p className="text-xs text-slate-500 font-medium">Lead: <strong className="text-slate-800">{lead.name}</strong></p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg text-lg"
          >
            ✕
          </button>
        </header>

        {error && (
          <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800 border border-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="rounded-xl bg-purple-50/70 border border-purple-200 p-3 text-xs text-purple-950 font-medium leading-relaxed">
            🏢 Plan an in-person meeting at EduFinix Academy office. Status will be marked as <strong>Visit Interested</strong>.
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Planned Visit Date &amp; Time (IST) <span className="text-rose-600">*</span>
            </label>
            <input
              type="datetime-local"
              required
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Feedback / Remarks (Optional)
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Client interested in offline classroom trading lab demo..."
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal"
            />
          </div>

          <div className="flex gap-2 pt-2 border-t">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="touch-target flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="touch-target flex-1 rounded-xl bg-purple-700 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-purple-800 disabled:opacity-50 transition"
            >
              {submitting ? 'Scheduling…' : 'Schedule Office Visit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
