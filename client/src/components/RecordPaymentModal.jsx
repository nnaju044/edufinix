import { useState } from 'react';
import { leadApi } from '../services/api/leads.js';

export default function RecordPaymentModal({ lead, onClose, onSuccess }) {
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => {
    const d = new Date();
    return d.toISOString().slice(0, 10);
  });
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Please enter a valid advance amount greater than ₹0.');
      return;
    }
    if (!paymentDate) {
      setError('Please select a payment date.');
      return;
    }

    setSubmitting(true);
    try {
      await leadApi.recordPayment(lead.leadId || lead._id, {
        amount: numAmount,
        paymentDate,
        reference: reference.trim() || undefined,
        remarks: remarks.trim() || undefined,
      });
      onSuccess?.(`Advance payment of ₹${numAmount.toLocaleString('en-IN')} recorded successfully. Lead closed!`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to record advance payment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
        <header className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Record Advance Payment</h3>
            <p className="text-xs text-slate-500 font-medium">Closing lead: <strong className="text-slate-800">{lead.name}</strong></p>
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
          <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3 text-xs text-brand-navy font-medium leading-relaxed">
            ℹ️ In EduFinix CRM, a lead is formally <strong>Closed / Converted</strong> only upon recording an advance payment.
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Advance Amount (INR) <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-bold text-slate-400">₹</span>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 5000"
                className="w-full rounded-xl border border-slate-300 pl-8 pr-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal font-semibold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Payment Date <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Payment Reference / Receipt # (Optional)
            </label>
            <input
              type="text"
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. UPI / UTR-98234120 / REC-102"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Feedback / Remarks (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Paid advance for Pro Trading course batch starting next Monday..."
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
              className="touch-target flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
            >
              {submitting ? 'Recording & Closing…' : 'Record Payment & Close Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
