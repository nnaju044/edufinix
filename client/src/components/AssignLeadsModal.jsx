import { useEffect, useMemo, useRef, useState } from 'react';
import LeadStatusBadge from './LeadStatusBadge.jsx';
import { leadApi } from '../services/api/leads.js';
import { staffApi } from '../services/api/staff.js';

const TERMINAL_STATUSES = new Set(['CONVERTED', 'NOT_INTERESTED', 'INVALID_NUMBER']);

export default function AssignLeadsModal({ staff, onClose, onSuccess }) {
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notification, setNotification] = useState('');
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  // Pool of leads loaded from backend (assigned to this staff + search results + available leads)
  const [leadsMap, setLeadsMap] = useState(new Map());
  const [searchResults, setSearchResults] = useState([]);
  const [staffMap, setStaffMap] = useState(new Map());
  const [poolPage, setPoolPage] = useState(1);
  const [poolHasMore, setPoolHasMore] = useState(false);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Set of selected lead IDs (_id strings)
  const [selectedIds, setSelectedIds] = useState(new Set());
  // Initial assigned lead IDs for this staff member (persisted in DB)
  const [initialStaffLeadIds, setInitialStaffLeadIds] = useState(new Set());

  // Reassignment confirmation state
  const [pendingReassignLead, setPendingReassignLead] = useState(null);

  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);
  const staffIdStr = String(staff.id || staff._id);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 1. Initial Load: Fetch staff list and leads already assigned to this staff member
  useEffect(() => {
    let active = true;
    async function fetchInitialData() {
      setLoading(true);
      setError('');
      try {
        const [staffRes, assignedLeadsRes, unassignedLeadsRes] = await Promise.all([
          staffApi.list({ limit: 100 }),
          leadApi.list({ assignedTo: staffIdStr, archived: 'false', limit: 100 }),
          leadApi.list({ archived: 'false', limit: 50 }),
        ]);

        if (!active) return;

        // Staff lookup
        const sMap = new Map();
        for (const s of staffRes.items || []) {
          sMap.set(String(s.id || s._id), s.name);
        }
        setStaffMap(sMap);

        // Store leads in map
        const lMap = new Map();
        const initialIds = new Set();

        const addLeadToPool = (l) => {
          if (!l || l.isArchived || TERMINAL_STATUSES.has(l.status)) return;
          const id = String(l._id);
          lMap.set(id, l);
        };

        for (const l of assignedLeadsRes.items || []) {
          addLeadToPool(l);
          initialIds.add(String(l._id));
        }

        for (const l of unassignedLeadsRes.items || []) {
          addLeadToPool(l);
        }

        setLeadsMap(lMap);
        setPoolPage(unassignedLeadsRes.pagination?.page || 1);
        setPoolHasMore((unassignedLeadsRes.pagination?.page || 1) < (unassignedLeadsRes.pagination?.pages || 1));
        setInitialStaffLeadIds(new Set(initialIds));
        setSelectedIds(new Set(initialIds));
      } catch (err) {
        if (active) {
          setError(err.response?.data?.error?.message || 'Could not load staff or lead data. Please try again.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchInitialData();
    return () => {
      active = false;
    };
  }, [staffIdStr]);

  // 2. Debounced search when user types in the search input
  useEffect(() => {
    if (!search.trim()) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await leadApi.list({ q: search.trim(), archived: 'false', page: 1, limit: 30 });
        const eligible = (res.items || []).filter(
          (l) => !l.isArchived && !TERMINAL_STATUSES.has(l.status)
        );

        // Add to global leadsMap so selected items retain their details even when search clears
        setLeadsMap((prev) => {
          const next = new Map(prev);
          for (const l of eligible) next.set(String(l._id), l);
          return next;
        });
        setSearchResults(eligible);
        setSearchPage(res.pagination?.page || 1);
        setSearchHasMore((res.pagination?.page || 1) < (res.pagination?.pages || 1));
      } catch (err) {
        // Log/display non-fatal search failure
        setNotification(err.response?.data?.error?.message || 'Search failed');
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [search]);

  // Helper functions for lead categories and owners
  function getLeadCategory(lead) {
    const assignedId = lead.assignedTo?._id
      ? String(lead.assignedTo._id)
      : (lead.assignedTo ? String(lead.assignedTo) : null);
    if (assignedId === staffIdStr) return 'assigned_to_this';
    if (!assignedId) return 'unassigned';
    return 'assigned_to_other';
  }

  function getAssigneeName(lead) {
    if (lead.assignedTo?.name) return lead.assignedTo.name;
    const assignedId = lead.assignedTo?._id
      ? String(lead.assignedTo._id)
      : (lead.assignedTo ? String(lead.assignedTo) : null);
    if (!assignedId) return null;
    return staffMap.get(assignedId) || 'Another Salesperson';
  }

  function showToast(msg) {
    setNotification(msg);
    setTimeout(() => {
      setNotification((curr) => (curr === msg ? '' : curr));
    }, 4500);
  }

  // Handle clicking a lead option in the dropdown
  function handleSelectLead(lead) {
    const leadId = String(lead._id);
    const category = getLeadCategory(lead);
    const isSelected = selectedIds.has(leadId);

    // If currently selected, remove it from selection
    if (isSelected) {
      handleRemoveLead(leadId);
      return;
    }

    // If assigned to another salesperson, require explicit confirmation before selecting
    if (category === 'assigned_to_other') {
      setPendingReassignLead(lead);
      return;
    }

    // Otherwise, add to selectedIds
    setSelectedIds((prev) => new Set(prev).add(leadId));
    setLeadsMap((prev) => new Map(prev).set(leadId, lead));
  }

  // Remove lead from selection (action on chip or checkbox)
  function handleRemoveLead(leadId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(leadId);
      return next;
    });
  }

  // Confirm reassignment
  function confirmReassignment() {
    if (!pendingReassignLead) return;
    const leadId = String(pendingReassignLead._id);
    setSelectedIds((prev) => new Set(prev).add(leadId));
    setLeadsMap((prev) => new Map(prev).set(leadId, pendingReassignLead));
    setPendingReassignLead(null);
  }

  // Compute options to display in dropdown
  const dropdownOptions = useMemo(() => {
    let list = [];
    if (search.trim()) {
      list = [...searchResults];
    } else {
      list = Array.from(leadsMap.values());
    }

    // Sort order:
    // 1. Currently assigned to this staff
    // 2. Unassigned leads
    // 3. Leads assigned to other staff
    return list.sort((a, b) => {
      const catOrder = { assigned_to_this: 1, unassigned: 2, assigned_to_other: 3 };
      const orderA = catOrder[getLeadCategory(a)] || 99;
      const orderB = catOrder[getLeadCategory(b)] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [search, searchResults, leadsMap, staffIdStr]);

  // Selected leads list objects for chips
  const selectedLeads = useMemo(() => {
    return Array.from(selectedIds)
      .map((id) => leadsMap.get(id))
      .filter(Boolean);
  }, [selectedIds, leadsMap]);

  // 3. Save Assignments
  async function handleSave() {
    setError('');

    // Leads to assign: selected IDs that were NOT initially assigned
    const toAssign = [...selectedIds].filter((id) => !initialStaffLeadIds.has(id));
    // Leads to unassign: initial IDs that were DESELECTED
    const toUnassign = [...initialStaffLeadIds].filter((id) => !selectedIds.has(id));

    if (toAssign.length === 0 && toUnassign.length === 0) {
      showToast('No changes to save.');
      return;
    }

    setSaving(true);
    try {
      if (toAssign.length > 0) {
        await leadApi.batchAssign(toAssign, staff.id || staff._id);
      }
      if (toUnassign.length > 0) {
        await leadApi.batchUnassign(toUnassign);
      }

      const msgParts = [];
      if (toAssign.length > 0) msgParts.push(`assigned ${toAssign.length} lead(s)`);
      if (toUnassign.length > 0) msgParts.push(`removed ${toUnassign.length} lead(s)`);
      onSuccess?.(`Successfully ${msgParts.join(' and ')} for ${staff.name}.`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save lead assignments.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 sm:p-6 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50/50">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Assign Leads to {staff.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select leads to assign to this staff member using the searchable multi-select dropdown.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target rounded-xl p-2 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Alerts */}
        {notification && (
          <div role="status" className="mx-6 mt-3 rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs font-semibold text-brand-navy flex items-center justify-between">
            <span>ℹ️ {notification}</span>
            <button type="button" onClick={() => setNotification('')} className="text-xs text-blue-600 font-bold ml-2">Dismiss</button>
          </div>
        )}
        {error && (
          <div role="alert" className="mx-6 mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Searchable Multi-Select Dropdown Component */}
          <div ref={dropdownRef} className="relative space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              Select Leads
            </label>

            {/* Dropdown Toggle / Input Box */}
            <div
              onClick={() => {
                setIsOpen(true);
                searchInputRef.current?.focus();
              }}
              className="flex min-h-[46px] w-full cursor-text items-center justify-between rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm shadow-xs transition hover:border-slate-400 focus-within:border-brand-teal focus-within:ring-2 focus-within:ring-brand-teal/20"
            >
              <div className="flex flex-1 items-center gap-2">
                <svg className="h-4 w-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (!isOpen) setIsOpen(true);
                  }}
                  onFocus={() => setIsOpen(true)}
                  placeholder={selectedIds.size > 0 ? "Search more leads by name, phone, or ID…" : "Search existing CRM leads by name, phone, or ID…"}
                  className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen((prev) => !prev);
                }}
                className="ml-2 text-slate-400 hover:text-slate-600 focus:outline-none"
              >
                <svg className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>

            {/* Dropdown Menu */}
            {isOpen && (
              <div className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                {searching || loading ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-teal border-t-transparent" />
                    <span>Searching CRM leads…</span>
                  </div>
                ) : dropdownOptions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    {search ? `No active leads matching "${search}".` : 'No available leads found.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 py-1">
                    {dropdownOptions.map((lead) => {
                      const leadId = String(lead._id);
                      const isChecked = selectedIds.has(leadId);
                      const category = getLeadCategory(lead);
                      const assigneeName = getAssigneeName(lead);
                      const isAssignedOther = category === 'assigned_to_other';
                      const isAssignedThis = category === 'assigned_to_this';

                      return (
                        <div
                          key={leadId}
                          onClick={() => handleSelectLead(lead)}
                          className={`flex items-start gap-3 px-3.5 py-2.5 cursor-pointer transition select-none hover:bg-slate-50 ${isChecked ? 'bg-teal-50/40' : ''
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleSelectLead(lead)}
                            onClick={(e) => e.stopPropagation()}
                            className={`mt-0.5 h-4 w-4 shrink-0 rounded cursor-pointer ${isAssignedOther
                              ? 'accent-rose-600'
                              : 'accent-brand-navy'
                              }`}
                          />

                          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-xs font-bold text-slate-900 break-words">{lead.name}</span>
                                <span className="font-mono text-[11px] text-slate-400 break-all">({lead.leadId})</span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 break-all mt-0.5">{lead.phone}</div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                              <LeadStatusBadge status={lead.status} />
                              {isAssignedThis ? (
                                <span className="text-[10px] font-bold text-brand-navy bg-cyan-100/70 px-2 py-0.5 rounded-full whitespace-nowrap">
                                  Currently assigned
                                </span>
                              ) : isAssignedOther ? (
                                <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-200 whitespace-nowrap">
                                  Assigned to {assigneeName}
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-slate-500 whitespace-nowrap">
                                  Unassigned
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {(search.trim() ? searchHasMore : poolHasMore) && (
                      <div className="px-3.5 py-2 text-center">
                        <button
                          type="button"
                          disabled={loadingMore}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setLoadingMore(true);
                            try {
                              const isSearching = Boolean(search.trim());
                              const nextPage = (isSearching ? searchPage : poolPage) + 1;
                              const res = await leadApi.list({
                                ...(isSearching ? { q: search.trim(), limit: 30 } : { limit: 50 }),
                                archived: 'false',
                                page: nextPage,
                              });
                              const eligible = (res.items || []).filter(
                                (l) => !l.isArchived && !TERMINAL_STATUSES.has(l.status)
                              );
                              setLeadsMap((prev) => {
                                const next = new Map(prev);
                                for (const l of eligible) next.set(String(l._id), l);
                                return next;
                              });
                              const hasMore = (res.pagination?.page || nextPage) < (res.pagination?.pages || 1);
                              if (isSearching) {
                                setSearchResults((prev) => {
                                  const seen = new Set(prev.map((l) => String(l._id)));
                                  return [...prev, ...eligible.filter((l) => !seen.has(String(l._id)))];
                                });
                                setSearchPage(nextPage);
                                setSearchHasMore(hasMore);
                              } else {
                                setPoolPage(nextPage);
                                setPoolHasMore(hasMore);
                              }
                            } catch (err) {
                              setNotification(err.response?.data?.error?.message || 'Could not load more leads');
                            } finally {
                              setLoadingMore(false);
                            }
                          }}
                          className="text-xs font-semibold text-brand-navy hover:underline disabled:opacity-50"
                        >
                          {loadingMore ? 'Loading more…' : 'Load more leads'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Selected Leads Section (Chips & Counter) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Selected Leads ({selectedIds.size})
              </span>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-rose-600 hover:underline font-semibold"
                >
                  Clear all
                </button>
              )}
            </div>

            {selectedIds.size === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center text-xs text-slate-500">
                No leads selected for {staff.name}. Use the dropdown above to search and select leads.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-2 rounded-xl border border-slate-200 bg-slate-50/30">
                {selectedLeads.map((lead) => {
                  const leadId = String(lead._id);
                  const isInitial = initialStaffLeadIds.has(leadId);
                  const isOther = getLeadCategory(lead) === 'assigned_to_other';

                  return (
                    <div
                      key={leadId}
                      className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs border shadow-2xs transition ${isOther
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : isInitial
                          ? 'bg-white border-slate-200 text-slate-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        }`}
                    >
                      <div className="flex flex-col">
                        <span className="font-bold leading-tight">{lead.name}</span>
                        <span className="text-[10px] text-slate-500 font-mono leading-tight">{lead.phone}</span>
                      </div>

                      {isOther && (
                        <span className="text-[9px] bg-rose-200 text-rose-800 px-1 py-0.2 rounded font-bold">
                          Reassigned
                        </span>
                      )}

                      {!isInitial && !isOther && (
                        <span className="text-[9px] bg-emerald-200 text-emerald-800 px-1 py-0.2 rounded font-bold">
                          New
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveLead(leadId)}
                        className="touch-target ml-1 rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        title="Remove from staff member"
                        aria-label={`Remove ${lead.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4 bg-slate-50/50">
          <div className="text-xs text-slate-600 font-medium">
            <span className="font-bold text-slate-900">{selectedIds.size}</span> lead(s) will be assigned to {staff.name}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="touch-target rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSave()}
              className="touch-target rounded-xl bg-brand-navy px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              {saving ? 'Saving Assignments…' : 'Save Assignments'}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Reassignment */}
      {pendingReassignLead && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-600 font-bold">
                ⚠️
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Confirm Lead Reassignment
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This lead is currently assigned to{' '}
              <strong className="text-slate-900">{getAssigneeName(pendingReassignLead)}</strong>.
              Do you want to reassign it to{' '}
              <strong className="text-brand-navy">{staff.name}</strong>?
            </p>
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 text-xs">
              <div className="font-bold text-slate-900">{pendingReassignLead.name}</div>
              <div className="text-slate-500 font-mono">{pendingReassignLead.phone}</div>
              <div className="text-[11px] text-slate-400 mt-1">Lead ID: {pendingReassignLead.leadId}</div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingReassignLead(null)}
                className="touch-target rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmReassignment}
                className="touch-target rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 shadow-sm"
              >
                Confirm Reassignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
