import { Link } from 'react-router-dom';

const statusNames = {
  NEW: 'New', ASSIGNED: 'Assigned', CONTACTED: 'Contacted', INTERESTED: 'Interested',
  FOLLOW_UP_SCHEDULED: 'Follow-up scheduled', CONVERTED: 'Converted',
  NOT_INTERESTED: 'Not interested', NO_RESPONSE: 'No response', INVALID_NUMBER: 'Invalid number',
};

export default function AnalyticsStatusBreakdown({ counts, total }) {
  return <div className="space-y-3">{Object.entries(statusNames).map(([status, label]) => {
    const count = counts[status] || 0;
    const width = total > 0 ? `${(count / total) * 100}%` : '0%';
    return <Link key={status} to={`/leads?status=${status}`} className="grid grid-cols-[minmax(9rem,1fr)_3rem_minmax(5rem,2fr)] items-center gap-3 rounded-lg px-2 py-1 hover:bg-slate-50">
      <span className="text-sm text-slate-700">{label}</span><span className="text-right text-sm font-semibold tabular-nums text-slate-900">{count}</span>
      <span className="h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-indigo-600" style={{ width }} /></span>
    </Link>;
  })}</div>;
}
