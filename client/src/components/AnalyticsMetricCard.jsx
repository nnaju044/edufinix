import { Link } from 'react-router-dom';

export default function AnalyticsMetricCard({ label, value, detail, to }) {
  const content = <><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>{detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}</>;
  return to
    ? <Link to={to} className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow"><span className="sr-only">Open filtered leads: </span>{content}</Link>
    : <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">{content}</div>;
}
