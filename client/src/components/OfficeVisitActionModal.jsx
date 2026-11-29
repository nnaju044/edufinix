import { useState } from 'react';
import { leadApi } from '../services/api/leads.js';

function toIstIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return '';
  const [, year, month, day, hour, minute] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - (5 * 60 + 30) * 60_000).toISOString();
}

export default function OfficeVisitActionModal({ visit, lead, onClose, onSuccess }) {
  const [status, setStatus] = useState(visit.status || 'COMPLETED');
  const [outcome, setOutcome] = useState('');
  const [remarks, setRemarks] = useState(visit.remarks || '');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [scheduleNextFollowUp, setScheduleNextFollowUp] = useState(false);
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [nextFollowUpNotes, setNextFollowUpNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (status === 'RESCHEDULED' && !rescheduleDate) {
      setError('Please provide a new date for rescheduling.');
      return;
    }
    if (scheduleNextFollowUp && !nextFollowUpDate) {
      setError('Please choose a date/time for the next follow-up.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        status,
        outcome: outcome.trim() || undefined,
        remarks: remarks.trim() || undefined,
        rescheduledDate: status === 'RESCHEDULED' ? toIstIso(rescheduleDate) : undefined,
      };
      await leadApi.updateOfficeVisit(visit._id, payload);

      if (scheduleNextFollowUp && nextFollowUpDate) {
        await leadApi.createFollowUp(lead.leadId || lead._id, {
          scheduledAt: toIstIso(nextFollowUpDate),
          notes: nextFollowUpNotes.trim() || `Follow-up after visit (${status})`,
        });
      }

      onSuccess?.('Office visit updated successfully!');
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update office visit.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
        <header className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Record Visit Outcome</h3>
            <p className="text-xs text-slate-500 font-medium">Lead: <strong className="text-slate-800">{lead?.name}</strong></p>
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
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Visit Outcome State
            </label>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {[
                { id: 'COMPLETED', label: 'Completed', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                { id: 'NO_SHOW', label: 'No Show', color: 'bg-rose-50 text-rose-800 border-rose-200' },
                { id: 'RESCHEDULED', label: 'Reschedule', color: 'bg-amber-50 text-amber-800 border-amber-200' },
                { id: 'CONFIRMED', label: 'Confirmed', color: 'bg-blue-50 text-blue-800 border-blue-200' },
                { id: 'CANCELLED', label: 'Cancelled', color: 'bg-slate-100 text-slate-700 border-slate-200' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={`touch-target rounded-xl border p-2 font-bold text-center transition ${
                    status === opt.id ? `${opt.color} ring-2 ring-brand-teal` : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {status === 'RESCHEDULED' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                New Visit Date &amp; Time (IST) *
              </label>
              <input
                type="datetime-local"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm bg-white"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Feedback / Outcome Remarks
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="e.g. Attended counselling with parents. Discussed technical analysis curriculum..."
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
            />
          </div>

          <div className="border-t pt-2.5 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={scheduleNextFollowUp}
                onChange={(e) => setScheduleNextFollowUp(e.target.checked)}
                className="rounded accent-brand-teal h-4 w-4"
              />
              Schedule next follow-up for this lead
            </label>

            {scheduleNextFollowUp && (
              <div className="rounded-xl bg-slate-50 p-3 space-y-2 border border-slate-200">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Follow-up Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={nextFollowUpDate}
                    onChange={(e) => setNextFollowUpDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs bg-white"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    maxLength={200}
                    value={nextFollowUpNotes}
                    onChange={(e) => setNextFollowUpNotes(e.target.value)}
                    placeholder="Objective: Follow up on admission form submission"
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs bg-white"
                  />
                </div>
              </div>
            )}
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
              className="touch-target flex-1 rounded-xl bg-brand-navy py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              {submitting ? 'Updating…' : 'Save Visit Outcome'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
