import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AnalyticsMetricCard from '../components/AnalyticsMetricCard.jsx';
import AnalyticsStatusBreakdown from '../components/AnalyticsStatusBreakdown.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { analyticsApi } from '../services/api/analytics.js';

const panel = 'rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm';
const control = 'rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-teal focus:outline-none';
function indiaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function shiftDate(value, offset) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}
const initialToday = indiaToday();

export default function AnalyticsDashboardPage() {
  const { user, logout } = useAuth();
  const [period, setPeriod] = useState('7d');
  const [startDate, setStartDate] = useState(shiftDate(initialToday, -6));
  const [endDate, setEndDate] = useState(initialToday);
  const [inactivityDays, setInactivityDays] = useState('7');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (event) => {
    event?.preventDefault();
    if (period === 'custom' && (!startDate || !endDate)) {
      setError('Choose both a start and end date.');
      return;
    }
    setLoading(true); setError('');
    try {
      const params = { period, inactivityDays };
      if (period === 'custom') Object.assign(params, { startDate, endDate });
      setData(await analyticsApi.overview(params));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Analytics could not be loaded.');
    } finally { setLoading(false); }
  }, [period, startDate, endDate, inactivityDays]);
  useEffect(() => { void load(); }, []);

  const formatRate = (value) => value === null ? '—' : `${(value * 100).toFixed(1)}%`;
  const periodLabel = data ? `${data.period.from} to ${data.period.to} · ${data.reportingTimeZone}` : 'Select a period';
  const pipeline = data?.pipeline;
  const health = data?.followUpHealth;
  const leakage = data?.leakage;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-7 max-w-7xl mx-auto">
      {/* Top Banner & Quick Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Management Analytics</h1>
          <p className="text-sm text-slate-500">{periodLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-brand-teal px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 active:scale-95 transition"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Refresh Analytics</span>
          </button>
        </div>
      </div>
      <form onSubmit={load} className={`${panel} flex flex-wrap items-end gap-3`}>
        <label className="text-sm font-medium text-slate-700">Date range<select value={period} onChange={(event) => setPeriod(event.target.value)} className={`${control} mt-1 block`}><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="custom">Custom</option></select></label>
        {period === 'custom' && <><label className="text-sm font-medium text-slate-700">From<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={`${control} mt-1 block`} required /></label><label className="text-sm font-medium text-slate-700">To<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className={`${control} mt-1 block`} required /></label></>}
        <label className="text-sm font-medium text-slate-700">No-activity window<select value={inactivityDays} onChange={(event) => setInactivityDays(event.target.value)} className={`${control} mt-1 block`}><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></label>
        <button disabled={loading} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">{loading ? 'Loading…' : 'Apply filters'}</button>
        <p className="basis-full text-xs text-slate-500">Period dates and follow-up day buckets use Asia/Kolkata. No-activity uses a rolling window ending now.</p>
      </form>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-800"><span>{error}</span><button onClick={() => void load()} className="font-semibold underline">Retry</button></div>}
      {loading && !data ? <div className={`${panel} p-10 text-center text-sm text-slate-500`}>Loading analytics…</div> : data && <>
        <section className="space-y-3"><div><h2 className="text-lg font-semibold text-slate-900">Lead pipeline overview</h2><p className="text-sm text-slate-500">Current-state counts exclude archived leads. Created leads use the selected period.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <AnalyticsMetricCard label="Active leads" value={pipeline.totalActiveLeads} to="/leads" />
            <AnalyticsMetricCard label="Created in period" value={pipeline.newlyCreatedInPeriod} detail={`${data.period.from} – ${data.period.to}`} />
            <AnalyticsMetricCard label="Assigned" value={pipeline.assignedActiveLeads} detail="Current active leads" />
            <AnalyticsMetricCard label="Unassigned" value={pipeline.unassignedActiveLeads} detail="Current active leads" />
            <AnalyticsMetricCard label="Converted" value={pipeline.convertedActiveLeads} to="/leads?status=CONVERTED" />
            <AnalyticsMetricCard label="Not interested / invalid" value={pipeline.notInterestedActiveLeads + pipeline.invalidNumberActiveLeads} detail={`${pipeline.notInterestedActiveLeads} not interested · ${pipeline.invalidNumberActiveLeads} invalid`} />
          </div>
          <div className={`${panel} space-y-3`}><div><h3 className="font-semibold text-slate-900">Active leads by current status</h3>{pipeline.totalActiveLeads === 0 && <p className="mt-1 text-sm text-slate-500">No active leads are currently in the pipeline.</p>}</div><AnalyticsStatusBreakdown counts={pipeline.byStatus} total={pipeline.totalActiveLeads} /></div>
        </section>

        <section className="space-y-3"><div><h2 className="text-lg font-semibold text-slate-900">Lead follow-up health</h2><p className="text-sm text-slate-500">Each card counts distinct active leads using their earliest pending follow-up where applicable. Overdue means scheduled before today’s India-time boundary.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <AnalyticsMetricCard label="Leads with overdue follow-up" value={health.leadsWithOverdueFollowUps} />
            <AnalyticsMetricCard label="Leads due today" value={health.leadsWithFollowUpsDueToday} />
            <AnalyticsMetricCard label="No scheduled follow-up" value={health.leadsWithNoScheduledFollowUp} />
            <AnalyticsMetricCard label={`No activity in ${data.period.inactivityDays} days`} value={health.leadsWithNoRecentActivity} />
            <AnalyticsMetricCard label="Interested · no follow-up" value={health.interestedLeadsWithoutFollowUp} />
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Staff Leaderboard & Performance</h2>
            <p className="text-xs text-slate-500">
              Click any staff member or metric cell to view filtered leads. Call attempts represent tel: clicks, not answered calls. Contacted and closed metrics deduplicate distinct leads.
            </p>
          </div>
          <div className={`${panel} overflow-x-auto p-0`}>
            <table className="min-w-[1100px] w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 font-bold">Staff Member</th>
                  <th className="px-4 py-3.5 font-bold text-center">Active Assigned</th>
                  <th className="px-4 py-3.5 font-bold text-center">Call Attempts</th>
                  <th className="px-4 py-3.5 font-bold text-center">Contacted Leads</th>
                  <th className="px-4 py-3.5 font-bold text-center">Interested</th>
                  <th className="px-4 py-3.5 font-bold text-center">Visit Interested</th>
                  <th className="px-4 py-3.5 font-bold text-center">Closed Leads</th>
                  <th className="px-4 py-3.5 font-bold text-center">Follow-ups Done</th>
                  <th className="px-4 py-3.5 font-bold text-center">Same-Period Yield</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.salespeople.map((person) => (
                  <tr key={person.userId} className="text-slate-700 hover:bg-slate-50/80 transition">
                    <th className="px-4 py-3.5 font-semibold text-slate-900">
                      <Link to={`/leads?assignedTo=${encodeURIComponent(person.userId)}`} className="text-brand-blue hover:underline">
                        {person.name}
                      </Link>
                      {!person.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-slate-500">Inactive</span>}
                    </th>
                    <td className="px-4 py-3.5 tabular-nums text-center font-medium">
                      <Link to={`/leads?assignedTo=${encodeURIComponent(person.userId)}`} className="hover:text-brand-teal">
                        {person.currentlyAssignedActiveLeads}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center text-slate-600" title="Total calls initiated via phone dialer links">
                      {person.callAttemptsDuringPeriod || 0}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center font-medium">
                      {person.leadsContactedDuringPeriod}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center text-teal-700 font-semibold">
                      <Link to={`/leads?assignedTo=${encodeURIComponent(person.userId)}&status=INTERESTED`} className="hover:underline">
                        {person.interestedDuringPeriod || 0}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center text-purple-700 font-semibold">
                      <Link to={`/leads?assignedTo=${encodeURIComponent(person.userId)}&status=VISIT_INTERESTED`} className="hover:underline">
                        {person.visitInterestedDuringPeriod || 0}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center text-emerald-700 font-bold">
                      <Link to={`/leads?assignedTo=${encodeURIComponent(person.userId)}&status=CONVERTED`} className="hover:underline">
                        {person.conversionsDuringPeriod}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center text-slate-600">
                      {person.followUpsCompletedDuringPeriod}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-center font-semibold text-slate-900" title={`${person.conversionRateNumerator} / ${person.conversionRateDenominator}`}>
                      {formatRate(person.conversionRate)}
                    </td>
                  </tr>
                ))}
                {data.salespeople.length === 0 && (
                  <tr>
                    <td colSpan="9" className="px-4 py-8 text-center text-slate-500">
                      No salesperson accounts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3"><div><h2 className="text-lg font-semibold text-slate-900">Pipeline leakage</h2><p className="text-sm text-slate-500">Current-state counts exclude archived leads. Loss outcomes count distinct lead/status transitions recorded during the selected period; archived leads remain included in historical event counts.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <AnalyticsMetricCard label="New or assigned · no contact" value={leakage.newOrAssignedWithoutContact} />
            <AnalyticsMetricCard label="Contacted · no pending follow-up" value={leakage.contactedWithoutPendingFollowUp} />
            <AnalyticsMetricCard label="Interested · no pending follow-up" value={leakage.interestedWithoutPendingFollowUp} />
            <AnalyticsMetricCard label="Became not interested" value={leakage.becameNotInterestedDuringPeriod} detail="Distinct leads entering this status during selected period" />
            <AnalyticsMetricCard label="Became no response" value={leakage.becameNoResponseDuringPeriod} detail="Distinct leads entering this status during selected period" />
          </div>
        </section>
      </>}
    </div>
  );
}
