import { useEffect, useState } from 'react';
import { STAFF_STATUS_OPTIONS, getStatusBadgeLabel } from '../utils/leadStatuses.js';
import RecordPaymentModal from './RecordPaymentModal.jsx';
import ScheduleOfficeVisitModal from './ScheduleOfficeVisitModal.jsx';

function toIstIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return '';
  const [, year, month, day, hour, minute] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - (5 * 60 + 30) * 60_000).toISOString();
}

export default function WorkspaceLeadCard({ lead, title, onStatusUpdate, onLogCallAttempt, onScheduleFollowUp }) {
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [showCallAttemptModal, setShowCallAttemptModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showOfficeVisitModal, setShowOfficeVisitModal] = useState(false);

  // Status form state
  const [selectedStatus, setSelectedStatus] = useState(
    lead.status === 'NEW' || lead.status === 'ASSIGNED' ? 'CONTACTED' : lead.status
  );
  const [statusRemarks, setStatusRemarks] = useState('');
  const [followUpDateFromStatus, setFollowUpDateFromStatus] = useState('');
  const [followUpGoalFromStatus, setFollowUpGoalFromStatus] = useState('');

  // Standalone follow-up modal state
  const [directFollowUpDate, setDirectFollowUpDate] = useState('');
  const [directFollowUpNote, setDirectFollowUpNote] = useState('');

  // Call attempt logging state
  const [callAttemptRemarks, setCallAttemptRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [callLoggedMsg, setCallLoggedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setSelectedStatus(lead.status === 'NEW' || lead.status === 'ASSIGNED' ? 'CONTACTED' : lead.status);
  }, [lead.status]);

  // 1. Direct phone link click: triggers native dialer (without auto-logging a completed or attempted call)
  function handleDialerOpen() {
    // Allows native phone dialer to open cleanly via href tel:
  }

  // 2. Log Call Attempt submission: staff explicitly confirms they attempted the call and enters outcome
  async function handleCallAttemptSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (onLogCallAttempt) {
        const res = await onLogCallAttempt(lead, callAttemptRemarks.trim());
        if (res?.duplicateIgnored) {
          setCallLoggedMsg('Call attempt already recorded moments ago.');
        } else {
          setCallLoggedMsg('Call attempt logged with remarks.');
        }
        setShowCallAttemptModal(false);
        setCallAttemptRemarks('');
        setTimeout(() => setCallLoggedMsg(''), 4000);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not log call attempt.');
    } finally {
      setSubmitting(false);
    }
  }

  // 3. Status update submission: optional feedback/remarks supported
  async function handleStatusSubmit(e) {
    e.preventDefault();
    setError('');
    if (selectedStatus === 'FOLLOW_UP_SCHEDULED' && !followUpDateFromStatus) {
      setError('Please select a follow-up date and time.');
      return;
    }

    setSubmitting(true);
    try {
      if (selectedStatus === 'FOLLOW_UP_SCHEDULED') {
        const iso = toIstIso(followUpDateFromStatus);
        if (!iso) {
          setError('Invalid date format for follow-up.');
          setSubmitting(false);
          return;
        }
        await onScheduleFollowUp(lead, {
          scheduledAt: iso,
          notes: `${statusRemarks.trim()} ${followUpGoalFromStatus ? `(${followUpGoalFromStatus.trim()})` : ''}`.trim(),
        });
      }

      await onStatusUpdate(lead, selectedStatus, statusRemarks.trim());
      setShowStatusModal(false);
      setStatusRemarks('');
      setFollowUpDateFromStatus('');
      setFollowUpGoalFromStatus('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update status.');
    } finally {
      setSubmitting(false);
    }
  }

  // 4. Standalone Add Follow-up submission
  async function handleDirectFollowUpSubmit(e) {
    e.preventDefault();
    setError('');
    if (!directFollowUpDate) {
      setError('Please select a date and time.');
      return;
    }
    const iso = toIstIso(directFollowUpDate);
    if (!iso) {
      setError('Invalid date format.');
      return;
    }

    setSubmitting(true);
    try {
      await onScheduleFollowUp(lead, {
        scheduledAt: iso,
        notes: directFollowUpNote.trim(),
      });
      setShowFollowUpModal(false);
      setDirectFollowUpDate('');
      setDirectFollowUpNote('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to schedule follow-up.');
    } finally {
      setSubmitting(false);
    }
  }

  const badgeText = getStatusBadgeLabel(lead.status);

  return (
    <article className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs transition hover:shadow-md">
      {/* Lead Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {title && (
            <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-brand-blue mb-1">
              {title}
            </span>
          )}
          <h3 className="text-base font-bold text-slate-900 truncate">
            {lead.name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 flex items-center gap-1.5 font-mono">
            <span>{lead.leadId || lead._id?.slice(-6)}</span>
            <span>•</span>
            <span>Source: {lead.source}</span>
          </p>
        </div>

        {/* Current status pill */}
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200">
          {badgeText}
        </span>
      </div>

      {/* Phone, Last Description & Next Follow-Up */}
      <div className="mt-3.5 space-y-2 rounded-xl bg-slate-50 p-3 text-xs border border-slate-100">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-500">Phone:</span>
          <span className="font-semibold text-slate-900 font-mono text-sm">{lead.phone}</span>
        </div>

        {lead.lastDescription && (
          <div className="border-t border-slate-200/60 pt-1.5">
            <span className="font-medium text-slate-500 block mb-0.5">Last Remarks:</span>
            <p className="text-slate-800 italic bg-white p-2 rounded-lg border border-slate-100">
              "{lead.lastDescription}"
            </p>
          </div>
        )}

        {lead.nextFollowUpAt && (
          <div className="flex items-center justify-between border-t border-slate-200/60 pt-1.5">
            <span className="font-medium text-slate-500">Next Follow-up:</span>
            <span className="font-bold text-brand-teal">
              {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lead.nextFollowUpAt))}
            </span>
          </div>
        )}
      </div>

      {/* Temporary Toast message */}
      {callLoggedMsg && (
        <div className="mt-2 text-center text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-xl py-1.5 border border-emerald-200 animate-in fade-in">
          ✓ {callLoggedMsg}
        </div>
      )}

      {/* 4 Action Buttons (Call, Status, Follow-up, Close/Advance) */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {/* Direct Call via Phone Dialer */}
        <a
          href={`tel:${encodeURIComponent(lead.phone)}`}
          onClick={handleDialerOpen}
          className="touch-target flex flex-col items-center justify-center rounded-xl bg-emerald-600 px-2 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 active:scale-95 transition"
        >
          <span className="text-sm">📞</span>
          <span>Call</span>
        </a>

        {/* Update Status */}
        <button
          type="button"
          onClick={() => setShowStatusModal(true)}
          className="touch-target flex flex-col items-center justify-center rounded-xl bg-brand-navy px-2 py-2 text-xs font-bold text-white shadow-xs hover:bg-brand-navyLight active:scale-95 transition"
        >
          <span className="text-sm">✏️</span>
          <span>Status</span>
        </button>

        {/* Add Follow-up */}
        <button
          type="button"
          onClick={() => setShowFollowUpModal(true)}
          className="touch-target flex flex-col items-center justify-center rounded-xl border border-brand-teal bg-teal-50 px-2 py-2 text-xs font-bold text-teal-800 shadow-xs hover:bg-teal-100 active:scale-95 transition"
        >
          <span className="text-sm">📅</span>
          <span>Follow-up</span>
        </button>

        {/* Advance Payment (Lead Closure) */}
        {lead.status !== 'CONVERTED' ? (
          <button
            type="button"
            onClick={() => setShowPaymentModal(true)}
            className="touch-target flex flex-col items-center justify-center rounded-xl border border-emerald-600 bg-emerald-50 px-2 py-2 text-xs font-bold text-emerald-800 shadow-xs hover:bg-emerald-100 active:scale-95 transition"
          >
            <span className="text-sm">💰</span>
            <span>Advance</span>
          </button>
        ) : (
          <div className="touch-target flex flex-col items-center justify-center rounded-xl bg-slate-100 text-[11px] font-bold text-slate-500">
            <span>✓</span>
            <span>Closed</span>
          </div>
        )}
      </div>

      {/* Auxiliary Actions */}
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[11px]">
        <button
          type="button"
          onClick={() => setShowOfficeVisitModal(true)}
          className="font-semibold text-purple-700 hover:underline"
        >
          + Plan Office Visit
        </button>
        <span className="text-slate-300">•</span>
        <button
          type="button"
          onClick={() => setShowCallAttemptModal(true)}
          className="font-semibold text-slate-500 hover:text-brand-blue underline"
        >
          + Log Call Attempt
        </button>
      </div>

      {/* MODAL 1: Update Status */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <div>
                <h4 className="text-base font-bold text-slate-900">Update Lead: {lead.name}</h4>
                <p className="text-xs text-slate-500 font-mono">{lead.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg text-lg"
              >
                ✕
              </button>
            </header>

            {error && (
              <div role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleStatusSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Select Lead Outcome / Status
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {STAFF_STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedStatus(opt.value)}
                      className={`touch-target rounded-xl border px-3 py-2 text-xs font-bold text-left transition ${selectedStatus === opt.value
                        ? `${opt.color} ring-2 ring-brand-teal`
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedStatus === 'FOLLOW_UP_SCHEDULED' && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-blue-950 uppercase tracking-wide">
                    Follow-Up Schedule (India Time)
                  </p>
                  <label className="block text-xs font-semibold text-slate-700">
                    Follow-up Date & Time *
                    <input
                      type="datetime-local"
                      required
                      value={followUpDateFromStatus}
                      onChange={(e) => setFollowUpDateFromStatus(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Specific Follow-up Objective
                    <input
                      type="text"
                      maxLength={200}
                      value={followUpGoalFromStatus}
                      onChange={(e) => setFollowUpGoalFromStatus(e.target.value)}
                      placeholder="e.g., Explain course fee & batch schedule"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                    />
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Feedback / Remarks (optional)
                </label>
                <textarea
                  rows={3}
                  value={statusRemarks}
                  onChange={(e) => setStatusRemarks(e.target.value)}
                  placeholder="Feedback / Remarks (optional)..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal"
                />
                <span className="text-[11px] text-slate-400">
                  Feedback is saved as a separate status-history entry with your user ID and timestamp.
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="touch-target flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target flex-1 rounded-xl bg-brand-navy py-2.5 text-sm font-semibold text-white shadow-md hover:bg-brand-navyLight disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save & Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Follow-up */}
      {showFollowUpModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <div>
                <h4 className="text-base font-bold text-slate-900">Schedule Follow-up</h4>
                <p className="text-xs text-slate-500 font-mono">{lead.name} · {lead.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowFollowUpModal(false)}
                className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg text-lg"
              >
                ✕
              </button>
            </header>

            {error && (
              <div role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleDirectFollowUpSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Follow-up Date & Time (India Time) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={directFollowUpDate}
                  onChange={(e) => setDirectFollowUpDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Follow-up Goal / Remarks
                </label>
                <textarea
                  rows={3}
                  value={directFollowUpNote}
                  onChange={(e) => setDirectFollowUpNote(e.target.value)}
                  placeholder="Reason for scheduling follow-up..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-brand-teal focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFollowUpModal(false)}
                  className="touch-target flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target flex-1 rounded-xl bg-brand-teal py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? 'Scheduling...' : 'Confirm Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Log Call Attempt with Remarks */}
      {showCallAttemptModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <div>
                <h4 className="text-base font-bold text-slate-900">Log Call Attempt</h4>
                <p className="text-xs text-slate-500 font-mono">{lead.name} · {lead.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCallAttemptModal(false)}
                className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg text-lg"
              >
                ✕
              </button>
            </header>

            {error && (
              <div role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleCallAttemptSubmit} className="space-y-4">
              <p className="text-xs text-slate-600">
                Record that a phone call was initiated to this lead. Does not assume call was completed or answered.
              </p>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Call Outcome / Remarks (Optional)
                </label>
                <textarea
                  rows={3}
                  value={callAttemptRemarks}
                  onChange={(e) => setCallAttemptRemarks(e.target.value)}
                  placeholder="e.g., Rang full, line busy, or sent follow-up SMS..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-brand-teal focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCallAttemptModal(false)}
                  className="touch-target flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
                >
                  {submitting ? 'Logging...' : 'Log Attempt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Record Advance Payment */}
      {showPaymentModal && (
        <RecordPaymentModal
          lead={lead}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={(msg) => {
            setCallLoggedMsg(msg);
            setTimeout(() => setCallLoggedMsg(''), 4000);
            onStatusUpdate?.(lead, 'CONVERTED', 'Advance payment recorded');
          }}
        />
      )}

      {/* MODAL 5: Schedule Office Visit */}
      {showOfficeVisitModal && (
        <ScheduleOfficeVisitModal
          lead={lead}
          onClose={() => setShowOfficeVisitModal(false)}
          onSuccess={(msg) => {
            setCallLoggedMsg(msg);
            setTimeout(() => setCallLoggedMsg(''), 4000);
            onStatusUpdate?.(lead, 'VISIT_INTERESTED', 'Office visit planned');
          }}
        />
      )}
    </article>
  );
}
