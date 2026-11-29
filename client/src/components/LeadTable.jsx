import { Link } from 'react-router-dom';
import LeadStatusBadge from './LeadStatusBadge.jsx';

export default function LeadTable({ items, role }) {
  if (!items.length) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <h3 className="font-semibold text-slate-900">No leads found</h3>
        <p className="mt-1 text-xs text-slate-500">Try changing the search or filters.</p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile Stacked Cards (Visible on screens < md) */}
      <div className="grid gap-3 md:hidden">
        {items.map((lead) => (
          <article key={lead._id} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <Link to={`/leads/${lead.leadId}`} className="font-bold text-brand-navy hover:underline text-sm truncate block">
                  {lead.name}
                </Link>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  {lead.leadId} · {lead.source}
                </p>
              </div>
              <LeadStatusBadge status={lead.status} />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <a
                href={`tel:${encodeURIComponent(lead.phone)}`}
                className="font-mono font-semibold text-emerald-700 flex items-center gap-1.5 hover:underline touch-target"
                title={`Call ${lead.name} (${lead.phone})`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 text-xs">📞</span>
                <span>{lead.phone}</span>
              </a>
              <span className="font-medium text-[11px] text-slate-500">
                {role === 'salesperson' ? 'Assigned to you' : (lead.assignedTo?.name || 'Unassigned')}
              </span>
            </div>

            {lead.nextFollowUpAt && (
              <p className="text-[11px] text-brand-teal font-medium">
                Next Follow-up: {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lead.nextFollowUpAt))}
              </p>
            )}
          </article>
        ))}
      </div>

      {/* Desktop Responsive Table (Hidden on screens < md) */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5 font-bold">Lead</th>
                <th className="px-5 py-3.5 font-bold">Phone</th>
                <th className="px-5 py-3.5 font-bold">Status</th>
                <th className="px-5 py-3.5 font-bold">Priority</th>
                <th className="px-5 py-3.5 font-bold">Assigned to</th>
                <th className="px-5 py-3.5 font-bold">Next follow-up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((lead) => (
                <tr key={lead._id} className="hover:bg-slate-50/80 transition">
                  <td className="px-5 py-4">
                    <Link to={`/leads/${lead.leadId}`} className="font-semibold text-brand-navy hover:text-brand-blue">
                      {lead.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-400 font-mono">{lead.leadId} · {lead.source}</p>
                  </td>
                  <td className="px-5 py-4 font-mono text-slate-700">
                    <a
                      href={`tel:${encodeURIComponent(lead.phone)}`}
                      className="inline-flex items-center gap-1.5 text-slate-800 hover:text-emerald-700 hover:underline"
                      title={`Call ${lead.name}`}
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 text-[10px]">📞</span>
                      <span>{lead.phone}</span>
                    </a>
                  </td>
                  <td className="px-5 py-4"><LeadStatusBadge status={lead.status} /></td>
                  <td className="px-5 py-4 text-slate-700 font-medium">{lead.priority}</td>
                  <td className="px-5 py-4 text-slate-700">{lead.assignedTo?.name || (role === 'salesperson' ? 'You' : 'Unassigned')}</td>
                  <td className="px-5 py-4 text-slate-600 text-xs">
                    {lead.nextFollowUpAt ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lead.nextFollowUpAt)) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
