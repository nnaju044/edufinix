import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo.jsx';
import WorkspaceLeadCard from '../components/WorkspaceLeadCard.jsx';
import WorkspaceStatCard from '../components/WorkspaceStatCard.jsx';
import OfficeVisitActionModal from '../components/OfficeVisitActionModal.jsx';
import RecordPaymentModal from '../components/RecordPaymentModal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { leadApi } from '../services/api/leads.js';
import { workspaceApi } from '../services/api/workspace.js';

export default function SalespersonWorkspacePage() {
  const { user, logout } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Mobile-first dashboard sections:
  // 'summary' | 'overdue' | 'dueToday' | 'upcoming' | 'visits' | 'awaitingAdvance' | 'attention' | 'recentlyUpdated'
  const [activeSection, setActiveSection] = useState('summary');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected visit for outcome modal
  const [selectedVisit, setSelectedVisit] = useState(null);
  // Selected lead for advance payment modal
  const [payingLead, setPayingLead] = useState(null);

  // Two-panel lead status workflow state (Assigned Leads vs Updated Leads)
  const [assignedPanel, setAssignedPanel] = useState({ items: [], total: 0, page: 1, pages: 1, loading: false, loadingMore: false, error: '' });
  const [updatedPanel, setUpdatedPanel] = useState({ items: [], total: 0, page: 1, pages: 1, loading: false, loadingMore: false, error: '' });
  const [actionFeedback, setActionFeedback] = useState(null);

  const loadWorkflowPanel = useCallback(async (workflow, { page = 1, append = false } = {}) => {
    const setPanel = workflow === 'assigned' ? setAssignedPanel : setUpdatedPanel;
    setPanel((prev) => ({
      ...prev,
      loading: !append,
      loadingMore: append,
      error: '',
    }));
    try {
      const res = await leadApi.list({
        workflow,
        page,
        limit: 25,
        q: searchQuery.trim() || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      const incoming = res.items || [];
      setPanel((prev) => {
        const merged = append
          ? [...prev.items, ...incoming.filter((item) => !prev.items.some((existing) => existing._id === item._id))]
          : incoming;
        return {
          items: merged,
          total: res.pagination?.total ?? merged.length,
          page: res.pagination?.page ?? page,
          pages: res.pagination?.pages ?? 1,
          loading: false,
          loadingMore: false,
          error: '',
        };
      });
    } catch (err) {
      setPanel((prev) => ({
        ...prev,
        loading: false,
        loadingMore: false,
        error: err.response?.data?.error?.message || 'Could not load leads.',
      }));
    }
  }, [searchQuery, statusFilter]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      setWorkspace(await workspaceApi.salesperson());
    } catch (err) {
      if (import.meta.env.DEV) {
        console.error('Failed to load salesperson workspace:', err);
      }
      const status = err.response?.status;
      const apiCode = err.response?.data?.error?.code;
      if (status === 401 || apiCode === 'AUTH_REQUIRED' || apiCode === 'SESSION_INVALID') {
        setError('Your session has expired. Please sign in again.');
      } else if (status === 403 || apiCode === 'FORBIDDEN') {
        setError('Access denied. The Staff Workspace is only accessible to authorized salespeople.');
      } else if (!err.response) {
        setError('Network error: Unable to connect to the EduFinix CRM server. Please check your internet connection.');
      } else {
        setError('Service temporarily unavailable. Please retry in a few moments.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadWorkflowPanel('assigned', { page: 1, append: false });
    void loadWorkflowPanel('updated', { page: 1, append: false });
  }, [load, loadWorkflowPanel]);

  const action = useCallback(async (work) => {
    setError('');
    try {
      const result = await work();
      await load({ quiet: true });
      return result;
    } catch (err) {
      setError(err.response?.data?.error?.message || 'That action could not be completed.');
      throw err;
    }
  }, [load]);

  const completeFollowUp = useCallback((item) => {
    if (!window.confirm(`Mark follow-up for ${item.lead?.name || 'this lead'} as complete?`)) return Promise.resolve();
    return action(() => leadApi.completeFollowUp(item._id));
  }, [action]);

  const updateStatus = useCallback((lead, status, description) => {
    return action(() => leadApi.changeStatus(lead.leadId || lead._id, status, description));
  }, [action]);

  const logCallAttempt = useCallback((lead, remarks) => {
    return leadApi.logCallAttempt(lead.leadId || lead._id, remarks);
  }, []);

  const scheduleFollowUp = useCallback((lead, values) => {
    return action(() => leadApi.createFollowUp(lead.leadId || lead._id, values));
  }, [action]);

  // Section 5: Leads Needing Attention (Uncontacted + Interested without follow-up + Inactive 7+ days)
  const leadsNeedingAttention = useMemo(() => {
    if (!workspace) return [];
    const rows = [
      ...workspace.priorities.recentlyAssignedNotContacted.map((lead) => ({ lead, title: 'Uncontacted Lead' })),
      ...workspace.priorities.interestedNeedingFollowUp.map((lead) => ({ lead, title: 'Interested · Needs Follow-up' })),
      ...workspace.priorities.noRecentActivity.map((lead) => ({ lead, title: 'No Activity in 7+ Days' })),
    ];
    const unique = new Map();
    for (const row of rows) {
      if (!unique.has(row.lead._id)) unique.set(row.lead._id, row);
    }
    return [...unique.values()];
  }, [workspace]);

  // Section 6: Recently updated leads
  const recentlyUpdatedLeads = useMemo(() => {
    if (!workspace?.recentlyUpdatedLeads) return [];
    return workspace.recentlyUpdatedLeads.map((lead) => ({ lead, title: 'Recently Updated' }));
  }, [workspace]);

  // Filter helper applied across active lists
  const filterLeads = useCallback((items) => {
    let list = items;
    if (statusFilter !== 'all') {
      list = list.filter((item) => item.lead.status === statusFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (item) =>
          item.lead.name?.toLowerCase().includes(q) ||
          item.lead.phone?.includes(q) ||
          item.lead.leadId?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [statusFilter, searchQuery]);

  const data = workspace;
  const todayLabel = data?.reportingDay?.start
    ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full' }).format(new Date(data.reportingDay.start))
    : '';

  return (
    <main className="min-h-screen bg-slate-50 pb-28 md:pb-14">
      {/* Top Mobile/Desktop Brand Header */}
      <header className="sticky top-0 z-30 pt-safe border-b border-slate-200/80 bg-brand-navy text-white shadow-md">
        <div className="mx-auto flex flex-wrap max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-auto" variant="light" />
            <div className="hidden sm:block border-l border-white/20 pl-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">Staff Workspace</p>
              <p className="text-sm font-medium text-slate-200">Hello, {user.name.split(' ')[0]}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              className="touch-target flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 active:scale-95 transition"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Refresh
            </button>
            <button
              onClick={logout}
              className="touch-target rounded-xl px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>

        {/* Quick Date Banner */}
        <div className="bg-brand-navyDark px-4 py-1 text-[11px] text-cyan-200/90 text-center font-medium">
          {todayLabel ? `${todayLabel} (India Time)` : 'India Standard Time'}
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 space-y-6">
        {error && (
          <div role="alert" className="flex items-center justify-between rounded-xl bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 border border-rose-200">
            <span>{error}</span>
            <button onClick={() => void load()} className="underline ml-2">Retry</button>
          </div>
        )}

        {loading && !workspace ? (
          <div className="flex flex-col items-center justify-center p-12 text-slate-400 space-y-3">
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-brand-teal border-t-transparent" />
            <p className="text-sm font-medium">Loading your pipeline…</p>
          </div>
        ) : !workspace ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 mb-3">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-base font-bold text-slate-900">Workspace Unavailable</h2>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              {error || 'Could not retrieve your assigned pipeline. Please try refreshing or check back shortly.'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void load()}
                className="touch-target rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={logout}
                className="touch-target rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Workspace Section Selector Tabs (Scrollable on small mobile screens) */}
            <div className="flex overflow-x-auto border-b border-slate-200 text-xs font-bold no-scrollbar space-x-1 pb-px -mx-4 px-4 sm:mx-0 sm:px-0 scroll-smooth overscroll-x-contain">
              {[
                { id: 'summary', label: "Today's Summary", badge: null },
                { id: 'assignedLeads', label: 'Assigned Leads', badge: assignedPanel.total, color: 'text-indigo-700 bg-indigo-50' },
                { id: 'updatedLeads', label: 'Updated Leads', badge: updatedPanel.total, color: 'text-emerald-700 bg-emerald-50' },
                { id: 'overdue', label: 'Overdue Follow-ups', badge: data.followUps.totals.overdue || 0, color: 'text-rose-600 bg-rose-50' },
                { id: 'dueToday', label: 'Due Today', badge: data.followUps.totals.dueToday || 0, color: 'text-blue-600 bg-blue-50' },
                { id: 'upcoming', label: 'Upcoming', badge: data.followUps.totals.upcoming || 0 },
                { id: 'visits', label: 'Office Visits', badge: (data.officeVisits?.totals.today || 0) + (data.officeVisits?.totals.upcoming || 0), color: 'text-purple-700 bg-purple-50' },
                { id: 'awaitingAdvance', label: 'Awaiting Advance', badge: data.leadsAwaitingAdvance?.length || 0, color: 'text-emerald-700 bg-emerald-50' },
                { id: 'attention', label: 'Needs Attention', badge: leadsNeedingAttention.length, color: 'text-amber-700 bg-amber-50' },
                { id: 'recentlyUpdated', label: 'Recently Updated', badge: recentlyUpdatedLeads.length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSection(tab.id)}
                  className={`touch-target shrink-0 flex items-center gap-1.5 whitespace-nowrap px-3.5 py-3 border-b-2 font-bold transition ${activeSection === tab.id
                    ? 'border-brand-teal text-brand-navy'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge !== null && tab.badge > 0 && (
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${tab.color || 'bg-slate-100 text-slate-600'}`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Quick Search and Filter bar (Available across list views) */}
            {activeSection !== 'summary' && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, phone, or ID in this section..."
                  className="touch-target flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="touch-target rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="NEW">New</option>
                  <option value="ASSIGNED">Assigned</option>
                  <option value="CONTACTED">Contacted</option>
                  <option value="INTERESTED">Interested</option>
                  <option value="VISIT_INTERESTED">Visit Interested</option>
                  <option value="FOLLOW_UP_SCHEDULED">Follow Scheduled</option>
                  <option value="NO_RESPONSE">Not Reached</option>
                  <option value="NOT_INTERESTED">Not Interested</option>
                  <option value="CONVERTED">Closed</option>
                </select>
              </div>
            )}

            {/* SECTION 1: Today's Summary */}
            {activeSection === 'summary' && (
              <section className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-3">
                    Pipeline Snapshot
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                    <WorkspaceStatCard label="Assigned Active" value={data.overview.assignedLeads} />
                    <WorkspaceStatCard label="Due Today" value={data.overview.followUpsDueToday} />
                    <WorkspaceStatCard label="Overdue" value={data.overview.overdueFollowUps} />
                    <WorkspaceStatCard label="Call Attempts" value={data.overview.callAttemptsToday || 0} detail="Total calls initiated via phone dialer today" />
                    <WorkspaceStatCard label="Interested / Visit" value={data.overview.interestedLeads} />
                    <WorkspaceStatCard label="Closed" value={data.overview.closedLeads || 0} />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800">
                    Today's Activity & Progress
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <WorkspaceStatCard label="Follow-ups Done" value={data.activity.followUpsCompletedToday} />
                    <WorkspaceStatCard label="Status Changes" value={data.activity.statusChangesToday} />
                    <WorkspaceStatCard label="Leads Contacted" value={data.overview.leadsContactedToday} detail="Distinct leads with status update today" />
                    <WorkspaceStatCard label="Conversions Today" value={data.activity.conversionsToday} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-slate-500">
                    <span>Follow-ups due today: {data.overview.followUpsDueToday}</span>
                    <button
                      type="button"
                      onClick={() => setActiveSection('dueToday')}
                      className="font-bold text-brand-teal hover:underline"
                    >
                      View Due Today →
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* SECTION 2: Overdue Follow-ups */}
            {activeSection === 'overdue' && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-rose-800 bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
                    ⚠️ Overdue follow-ups scheduled before today's date boundary.
                  </p>
                </div>
                {data.followUps.overdue?.length ? (
                  <div className="space-y-3">
                    {data.followUps.overdue.map((item) => (
                      <div key={item._id} className="rounded-2xl border border-rose-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900 text-sm">{item.lead?.name}</p>
                          <p className="text-xs text-slate-500 font-mono">{item.lead?.phone}</p>
                          <p className="text-xs font-bold text-rose-700 mt-1">
                            Scheduled: {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.scheduledAt))}
                          </p>
                          {item.notes && <p className="text-xs text-slate-600 italic mt-0.5">"{item.notes}"</p>}
                        </div>
                        <div className="flex gap-2 w-full sm:w-auto">
                          <a href={`tel:${encodeURIComponent(item.lead?.phone)}`} className="touch-target flex-1 sm:flex-initial rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                            Call
                          </a>
                          <button onClick={() => completeFollowUp(item)} className="touch-target flex-1 sm:flex-initial rounded-xl bg-brand-navy px-3 py-2 text-xs font-bold text-white">
                            Complete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    🎉 Excellent! You have no overdue follow-ups.
                  </div>
                )}
              </section>
            )}

            {/* SECTION 3: Follow-ups Due Today */}
            {activeSection === 'dueToday' && (
              <section className="space-y-3">
                <p className="text-xs font-semibold text-blue-900 bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200">
                  📅 Follow-ups scheduled for today (India time).
                </p>
                {data.followUps.dueToday?.length ? (
                  <div className="space-y-3">
                    {data.followUps.dueToday.map((item) => (
                      <div key={item._id} className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900 text-sm">{item.lead?.name}</p>
                          <p className="text-xs text-slate-500 font-mono">{item.lead?.phone}</p>
                          <p className="text-xs font-bold text-brand-blue mt-1">
                            Due: {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', timeStyle: 'short' }).format(new Date(item.scheduledAt))}
                          </p>
                          {item.notes && <p className="text-xs text-slate-600 italic mt-0.5">"{item.notes}"</p>}
                        </div>
                        <div className="flex gap-2 w-full sm:w-auto">
                          <a href={`tel:${encodeURIComponent(item.lead?.phone)}`} className="touch-target flex-1 sm:flex-initial rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                            Call
                          </a>
                          <button onClick={() => completeFollowUp(item)} className="touch-target flex-1 sm:flex-initial rounded-xl bg-brand-navy px-3 py-2 text-xs font-bold text-white">
                            Complete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No follow-ups due today.
                  </div>
                )}
              </section>
            )}

            {/* SECTION 4: Upcoming Follow-ups */}
            {activeSection === 'upcoming' && (
              <section className="space-y-3">
                <p className="text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200">
                  Follow-ups scheduled for future dates.
                </p>
                {data.followUps.upcoming?.length ? (
                  <div className="space-y-3">
                    {data.followUps.upcoming.map((item) => (
                      <div key={item._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900 text-sm">{item.lead?.name}</p>
                          <p className="text-xs text-slate-500 font-mono">{item.lead?.phone}</p>
                          <p className="text-xs font-semibold text-slate-700 mt-1">
                            {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.scheduledAt))}
                          </p>
                          {item.notes && <p className="text-xs text-slate-500 italic mt-0.5">"{item.notes}"</p>}
                        </div>
                        <div className="flex gap-2 w-full sm:w-auto">
                          <a href={`tel:${encodeURIComponent(item.lead?.phone)}`} className="touch-target flex-1 sm:flex-initial rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                            Call
                          </a>
                          <button onClick={() => completeFollowUp(item)} className="touch-target flex-1 sm:flex-initial rounded-xl bg-brand-navy px-3 py-2 text-xs font-bold text-white">
                            Complete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No upcoming follow-ups scheduled.
                  </div>
                )}
              </section>
            )}

            {/* SECTION: Office Visits (Today & Upcoming) */}
            {activeSection === 'visits' && (
              <section className="space-y-5">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-purple-900 mb-2">
                    🏢 Office Visits Today ({data.officeVisits?.today?.length || 0})
                  </h4>
                  {data.officeVisits?.today?.length ? (
                    <div className="space-y-3">
                      {data.officeVisits.today.map((item) => (
                        <div key={item._id} className="rounded-2xl border border-purple-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-slate-900 text-sm">{item.lead?.name}</p>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                                {item.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-mono">{item.lead?.phone}</p>
                            <p className="text-xs font-bold text-purple-700 mt-1">
                              Time: {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', timeStyle: 'short' }).format(new Date(item.visitDate))}
                            </p>
                            {item.remarks && <p className="text-xs text-slate-600 italic mt-0.5">"{item.remarks}"</p>}
                            {item.outcome && <p className="text-xs text-emerald-700 font-semibold mt-0.5">Outcome: {item.outcome}</p>}
                          </div>
                          <div className="flex gap-2 w-full sm:w-auto">
                            <a href={`tel:${encodeURIComponent(item.lead?.phone)}`} className="touch-target flex-1 sm:flex-initial rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => setSelectedVisit(item)}
                              className="touch-target flex-1 sm:flex-initial rounded-xl bg-purple-700 px-3 py-2 text-xs font-bold text-white hover:bg-purple-800"
                            >
                              Record Outcome
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                      No office visits scheduled for today.
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                    Upcoming Office Visits ({data.officeVisits?.upcoming?.length || 0})
                  </h4>
                  {data.officeVisits?.upcoming?.length ? (
                    <div className="space-y-3">
                      {data.officeVisits.upcoming.map((item) => (
                        <div key={item._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-slate-900 text-sm">{item.lead?.name}</p>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                {item.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-mono">{item.lead?.phone}</p>
                            <p className="text-xs font-semibold text-slate-700 mt-1">
                              Date: {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.visitDate))}
                            </p>
                            {item.remarks && <p className="text-xs text-slate-600 italic mt-0.5">"{item.remarks}"</p>}
                          </div>
                          <div className="flex gap-2 w-full sm:w-auto">
                            <a href={`tel:${encodeURIComponent(item.lead?.phone)}`} className="touch-target flex-1 sm:flex-initial rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => setSelectedVisit(item)}
                              className="touch-target flex-1 sm:flex-initial rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Update Visit
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                      No upcoming office visits scheduled.
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* SECTION: Leads Awaiting Advance Payment */}
            {activeSection === 'awaitingAdvance' && (
              <section className="space-y-4">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 font-medium">
                  💰 High-intent leads marked as <strong>Interested</strong> or <strong>Visit Interested</strong>. Record an advance payment when the client confirms enrollment to formally close the lead.
                </div>
                {data.leadsAwaitingAdvance?.length ? (
                  <div className="grid gap-3.5 md:grid-cols-2">
                    {data.leadsAwaitingAdvance.map((lead) => (
                      <div key={lead._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <h4 className="font-bold text-slate-900">{lead.name}</h4>
                            <p className="text-xs font-mono text-slate-500">{lead.phone}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{lead.leadId} · {lead.source}</p>
                          </div>
                          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-900 border border-teal-200">
                            {lead.status === 'VISIT_INTERESTED' ? 'Visit Interested' : 'Interested'}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <a href={`tel:${encodeURIComponent(lead.phone)}`} className="touch-target flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white text-center">
                            Call
                          </a>
                          <button
                            type="button"
                            onClick={() => setPayingLead(lead)}
                            className="touch-target flex-1 rounded-xl bg-brand-navy px-3 py-2 text-xs font-bold text-white text-center hover:opacity-95"
                          >
                            Record Advance
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No leads currently awaiting advance payment.
                  </div>
                )}
              </section>
            )}

            {/* SECTION 5: Leads Needing Attention */}
            {activeSection === 'attention' && (
              <section className="space-y-4">
                {filterLeads(leadsNeedingAttention).length ? (
                  <div className="grid gap-3.5 md:grid-cols-2">
                    {filterLeads(leadsNeedingAttention).map(({ lead, title }) => (
                      <WorkspaceLeadCard
                        key={lead._id}
                        lead={lead}
                        title={title}
                        onStatusUpdate={updateStatus}
                        onLogCallAttempt={logCallAttempt}
                        onScheduleFollowUp={scheduleFollowUp}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No leads requiring immediate attention matching your filters.
                  </div>
                )}
              </section>
            )}

            {/* SECTION 6: Recently Updated Leads */}
            {activeSection === 'recentlyUpdated' && (
              <section className="space-y-4">
                {filterLeads(recentlyUpdatedLeads).length ? (
                  <div className="grid gap-3.5 md:grid-cols-2">
                    {filterLeads(recentlyUpdatedLeads).map(({ lead, title }) => (
                      <WorkspaceLeadCard
                        key={lead._id}
                        lead={lead}
                        title={title}
                        onStatusUpdate={updateStatus}
                        onLogCallAttempt={logCallAttempt}
                        onScheduleFollowUp={scheduleFollowUp}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No recently updated leads found.
                  </div>
                )}
              </section>
            )}

            {/* PANEL A: Assigned Leads (Unprocessed) */}
            {activeSection === 'assignedLeads' && (
              <section className="space-y-4">
                {actionFeedback && (
                  <div role="status" className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${actionFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}>
                    {actionFeedback.message}
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Showing {assignedPanel.items.length} of {assignedPanel.total} assigned unprocessed leads</span>
                </div>
                {assignedPanel.error && (
                  <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                    {assignedPanel.error}
                  </div>
                )}
                {assignedPanel.loading ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Loading assigned leads…</div>
                ) : assignedPanel.items.length ? (
                  <>
                    <div className="grid gap-3.5 md:grid-cols-2">
                      {assignedPanel.items.map((lead) => (
                        <WorkspaceLeadCard
                          key={lead._id}
                          lead={lead}
                          title="Assigned Lead"
                          onStatusUpdate={async (id, nextStatus) => {
                            setActionFeedback(null);
                            try {
                              const res = await leadApi.updateStatus(id, nextStatus);
                              const updatedLead = res.lead || { ...lead, status: nextStatus, statusUpdatedAt: new Date().toISOString() };
                              setAssignedPanel((prev) => ({
                                ...prev,
                                items: prev.items.filter((item) => item._id !== id),
                                total: Math.max(0, prev.total - 1),
                              }));
                              setUpdatedPanel((prev) => {
                                const exists = prev.items.some((item) => item._id === id);
                                const nextItems = exists
                                  ? prev.items.map((item) => (item._id === id ? updatedLead : item))
                                  : [updatedLead, ...prev.items];
                                return {
                                  ...prev,
                                  items: nextItems,
                                  total: exists ? prev.total : prev.total + 1,
                                };
                              });
                              setActionFeedback({ type: 'success', message: `Updated ${updatedLead.name} to ${nextStatus} and moved to Updated Leads.` });
                              void load({ quiet: true });
                            } catch (err) {
                              setActionFeedback({ type: 'error', message: err.response?.data?.error?.message || 'Could not update lead status.' });
                              throw err;
                            }
                          }}
                          onLogCallAttempt={logCallAttempt}
                          onScheduleFollowUp={scheduleFollowUp}
                        />
                      ))}
                    </div>
                    {assignedPanel.page < assignedPanel.pages && (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          disabled={assignedPanel.loadingMore}
                          onClick={() => void loadWorkflowPanel('assigned', { page: assignedPanel.page + 1, append: true })}
                          className="touch-target rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {assignedPanel.loadingMore ? 'Loading more…' : 'Load more assigned leads'}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    All assigned leads have been updated!
                  </div>
                )}
              </section>
            )}

            {/* PANEL B: Updated Leads (Processed) */}
            {activeSection === 'updatedLeads' && (
              <section className="space-y-4">
                {actionFeedback && (
                  <div role="status" className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${actionFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}>
                    {actionFeedback.message}
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Showing {updatedPanel.items.length} of {updatedPanel.total} updated leads</span>
                </div>
                {updatedPanel.error && (
                  <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                    {updatedPanel.error}
                  </div>
                )}
                {updatedPanel.loading ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Loading updated leads…</div>
                ) : updatedPanel.items.length ? (
                  <>
                    <div className="grid gap-3.5 md:grid-cols-2">
                      {updatedPanel.items.map((lead) => (
                        <WorkspaceLeadCard
                          key={lead._id}
                          lead={lead}
                          title={`Updated · ${new Date(lead.statusUpdatedAt || lead.updatedAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}`}
                          onStatusUpdate={async (id, nextStatus) => {
                            setActionFeedback(null);
                            try {
                              const res = await leadApi.updateStatus(id, nextStatus);
                              const updatedLead = res.lead || { ...lead, status: nextStatus, statusUpdatedAt: new Date().toISOString() };
                              setUpdatedPanel((prev) => ({
                                ...prev,
                                items: prev.items.map((item) => (item._id === id ? updatedLead : item)),
                              }));
                              setActionFeedback({ type: 'success', message: `Saved status ${nextStatus} for ${updatedLead.name}.` });
                              void load({ quiet: true });
                            } catch (err) {
                              setActionFeedback({ type: 'error', message: err.response?.data?.error?.message || 'Could not update lead status.' });
                              throw err;
                            }
                          }}
                          onLogCallAttempt={logCallAttempt}
                          onScheduleFollowUp={scheduleFollowUp}
                        />
                      ))}
                    </div>
                    {updatedPanel.page < updatedPanel.pages && (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          disabled={updatedPanel.loadingMore}
                          onClick={() => void loadWorkflowPanel('updated', { page: updatedPanel.page + 1, append: true })}
                          className="touch-target rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {updatedPanel.loadingMore ? 'Loading more…' : 'Load more updated leads'}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No updated leads yet.
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* Modals */}
        {payingLead && (
          <RecordPaymentModal
            lead={payingLead}
            onClose={() => setPayingLead(null)}
            onSuccess={() => {
              setPayingLead(null);
              void reload();
            }}
          />
        )}

        {selectedVisit && (
          <OfficeVisitActionModal
            visit={selectedVisit}
            onClose={() => setSelectedVisit(null)}
            onSuccess={() => {
              setSelectedVisit(null);
              void reload();
            }}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar (Persistent on screens < md with safe-area support) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t border-slate-200 bg-white px-2 py-1.5 md:hidden shadow-lg pb-safe">
        <button
          type="button"
          onClick={() => setActiveSection('summary')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-lg text-[10px] font-bold touch-target justify-center ${activeSection === 'summary' ? 'text-brand-navy' : 'text-slate-400'
            }`}
        >
          <span className="text-lg">📊</span>
          <span>Summary</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('attention')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-lg text-[10px] font-bold touch-target justify-center ${activeSection === 'attention' ? 'text-brand-navy' : 'text-slate-400'
            }`}
        >
          <span className="text-lg">⚡</span>
          <span>Attention</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('dueToday')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-lg text-[10px] font-bold touch-target justify-center ${activeSection === 'dueToday' ? 'text-brand-navy' : 'text-slate-400'
            }`}
        >
          <span className="text-lg">📅</span>
          <span>Today</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('recentlyUpdated')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-lg text-[10px] font-bold touch-target justify-center ${activeSection === 'recentlyUpdated' ? 'text-brand-navy' : 'text-slate-400'
            }`}
        >
          <span className="text-lg">🕒</span>
          <span>Recent</span>
        </button>

        <Link
          to="/leads"
          className="flex flex-col items-center py-1 px-2.5 rounded-lg text-[10px] font-bold text-slate-400 touch-target justify-center"
        >
          <span className="text-lg">📋</span>
          <span>All Leads</span>
        </Link>
      </nav>
    </main>
  );
}
