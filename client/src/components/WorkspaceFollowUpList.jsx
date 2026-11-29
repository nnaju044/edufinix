import { Link } from 'react-router-dom';

const timeFormatter = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

function FollowUpGroup({ title, count, items, emptyText, onComplete }) {
  return <section className="space-y-3">
    <div className="flex items-center justify-between"><h3 className="font-semibold text-slate-900">{title}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{count ?? items.length}</span></div>
    {items.length ? <ul className="space-y-2">{items.map((item) => <li key={item._id} className="rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><Link to={`/leads/${encodeURIComponent(item.lead?.leadId || item.lead?._id || item.leadId)}`} className="font-medium text-indigo-700 hover:underline">{item.lead?.name || 'Lead'}</Link><p className="mt-0.5 text-xs text-slate-500">{item.lead?.phone || 'Phone unavailable'} · {timeFormatter.format(new Date(item.scheduledAt))} IST</p>{item.notes && <p className="mt-2 break-words text-sm text-slate-700">{item.notes}</p>}</div>
        {item.status === 'pending' && <button onClick={() => onComplete(item)} className="shrink-0 rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Complete</button>}
      </div>
    </li>)}</ul> : <p className="rounded-lg bg-slate-50 px-3 py-4 text-sm text-slate-500">{emptyText}</p>}
  </section>;
}

export default function WorkspaceFollowUpList({ followUps, onComplete }) {
  return <div className="grid gap-6 xl:grid-cols-3">
    <FollowUpGroup title="Overdue" count={followUps.totals.overdue} items={followUps.overdue} emptyText="No overdue follow-ups." onComplete={onComplete} />
    <FollowUpGroup title="Due today" count={followUps.totals.dueToday} items={followUps.dueToday} emptyText="Nothing due today." onComplete={onComplete} />
    <FollowUpGroup title="Upcoming" count={followUps.totals.upcoming} items={followUps.upcoming} emptyText="No upcoming follow-ups." onComplete={onComplete} />
  </div>;
}
