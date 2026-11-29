import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo.jsx';
import AssignLeadsModal from '../components/AssignLeadsModal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { staffApi } from '../services/api/staff.js';

export default function StaffManagementPage() {
  const { user, logout } = useAuth();
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Filter / Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createModalError, setCreateModalError] = useState('');
  const [editingStaff, setEditingStaff] = useState(null);
  const [editModalError, setEditModalError] = useState('');
  const [resettingStaff, setResettingStaff] = useState(null);
  const [resetModalError, setResetModalError] = useState('');
  const [assigningStaff, setAssigningStaff] = useState(null);

  // Form states: Create
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'salesperson',
    requirePasswordChange: true,
  });

  // Form states: Edit
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'salesperson',
  });

  // Form states: Reset Password
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetRequireChange, setResetRequireChange] = useState(true);

  const [submitting, setSubmitting] = useState(false);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await staffApi.list();
      setStaffList(data.items || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not load staff members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  function notify(msg) {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4000);
  }

  // Create Staff
  async function handleCreateSubmit(e) {
    e.preventDefault();
    setCreateModalError('');
    setSubmitting(true);
    try {
      await staffApi.create(createForm);
      setShowCreateModal(false);
      setCreateModalError('');
      setCreateForm({
        name: '',
        email: '',
        phone: '',
        password: '',
        role: 'salesperson',
        requirePasswordChange: true,
      });
      notify('Staff member account created successfully.');
      await loadStaff();
    } catch (err) {
      setCreateModalError(err.response?.data?.error?.message || 'Failed to create staff member.');
    } finally {
      setSubmitting(false);
    }
  }

  // Edit Staff
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editingStaff) return;
    setEditModalError('');
    setSubmitting(true);
    try {
      await staffApi.update(editingStaff.id, editForm);
      setEditingStaff(null);
      setEditModalError('');
      notify('Staff member updated successfully.');
      await loadStaff();
    } catch (err) {
      setEditModalError(err.response?.data?.error?.message || 'Failed to update staff member.');
    } finally {
      setSubmitting(false);
    }
  }

  // Toggle Active/Inactive
  async function handleToggleActive(staff) {
    const actionLabel = staff.active ? 'deactivate' : 'reactivate';
    if (!window.confirm(`Are you sure you want to ${actionLabel} ${staff.name}'s account?`)) return;
    setError('');
    try {
      await staffApi.setActive(staff.id, !staff.active);
      notify(`${staff.name} is now ${!staff.active ? 'active' : 'deactivated'}.`);
      await loadStaff();
    } catch (err) {
      setError(err.response?.data?.error?.message || `Could not ${actionLabel} staff member.`);
    }
  }

  // Reset Password
  async function handleResetPasswordSubmit(e) {
    e.preventDefault();
    if (!resettingStaff) return;
    setResetModalError('');
    setSubmitting(true);
    try {
      await staffApi.resetPassword(resettingStaff.id, resetPasswordValue, resetRequireChange);
      setResettingStaff(null);
      setResetModalError('');
      setResetPasswordValue('');
      notify(`Password reset for ${resettingStaff.name}. Existing sessions revoked.`);
      await loadStaff();
    } catch (err) {
      setResetModalError(err.response?.data?.error?.message || 'Failed to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  // Filtered staff items
  const filteredStaff = staffList.filter((s) => {
    if (roleFilter !== 'all' && s.role !== roleFilter) return false;
    if (activeFilter === 'active' && !s.active) return false;
    if (activeFilter === 'inactive' && s.active) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        s.name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.phone?.includes(q)
      );
    }
    return true;
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Title & Action Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff Accounts</h1>
          <p className="text-sm text-slate-500">
            Manage sales representatives and administrative accounts with RBAC controls.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-brand-teal px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-95 transition"
        >
          <span>+ Add Staff Member</span>
        </button>
      </div>

      {/* Notifications */}
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl bg-rose-50 p-4 text-xs font-semibold text-rose-800 border border-rose-200">
          <span>{error}</span>
          <button onClick={() => setError('')} className="underline ml-2">Dismiss</button>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 border border-emerald-200 animate-in fade-in">
          ✓ {successMsg}
        </div>
      )}

      {/* Filters and Search Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-4">
        <div className="flex-1">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search staff by name, email, or phone…"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 bg-white"
          >
            <option value="all">All Roles</option>
            <option value="salesperson">Sales Staff</option>
            <option value="admin">Admin</option>
          </select>
          <select
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
          <button
            onClick={() => void loadStaff()}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Staff Table / Responsive Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-3 border-brand-teal border-t-transparent mb-2" />
          Loading staff accounts…
        </div>
      ) : filteredStaff.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          No staff accounts found matching your filters.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Staff Member</th>
                  <th className="px-5 py-3.5">Contact</th>
                  <th className="px-5 py-3.5 text-center">Role</th>
                  <th className="px-5 py-3.5 text-center">Status</th>
                  <th className="px-5 py-3.5">Last Login</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStaff.map((staff) => (
                  <tr key={staff.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{staff.name}</div>
                      <div className="text-xs text-slate-400 font-mono">ID: {staff.id.slice(-6)}</div>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">
                      <div>{staff.email}</div>
                      <div className="font-mono text-slate-500">{staff.phone || '—'}</div>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${staff.role === 'admin'
                        ? 'bg-purple-100 text-purple-900 border border-purple-200'
                        : 'bg-blue-100 text-blue-900 border border-blue-200'
                        }`}>
                        {staff.role}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${staff.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                        }`}>
                        {staff.active ? 'Active' : 'Deactivated'}
                      </span>
                      {staff.requirePasswordChange && (
                        <div className="text-[10px] text-amber-600 font-semibold mt-0.5">Password change required</div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-500">
                      {staff.lastLoginAt
                        ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(staff.lastLoginAt))
                        : 'Never'}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {staff.role === 'salesperson' && staff.active && (
                          <button
                            type="button"
                            onClick={() => setAssigningStaff(staff)}
                            className="rounded-lg border border-brand-teal bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-900 hover:bg-teal-100 transition"
                          >
                            Assign Leads
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaff(staff);
                            setEditForm({ name: staff.name, email: staff.email, phone: staff.phone || '', role: staff.role });
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResettingStaff(staff);
                            setResetPasswordValue('');
                            setResetRequireChange(true);
                          }}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          Reset Password
                        </button>
                        {staff.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(staff)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${staff.active
                              ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                          >
                            {staff.active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< 768px) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredStaff.map((staff) => (
              <div key={staff.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">{staff.name}</h3>
                    <p className="text-xs text-slate-500">{staff.email}</p>
                    {staff.phone && <p className="text-xs font-mono text-slate-600 mt-0.5">{staff.phone}</p>}
                  </div>
                  <div className="text-right">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${staff.role === 'admin' ? 'bg-purple-100 text-purple-900' : 'bg-blue-100 text-blue-900'
                      }`}>
                      {staff.role}
                    </span>
                    <div className="mt-1">
                      <span className={`text-[11px] font-semibold ${staff.active ? 'text-emerald-700' : 'text-slate-500'}`}>
                        ● {staff.active ? 'Active' : 'Deactivated'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 flex justify-between border-t border-slate-100 pt-2">
                  <span>Last Login:</span>
                  <span className="font-medium text-slate-700">
                    {staff.lastLoginAt
                      ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(staff.lastLoginAt))
                      : 'Never'}
                  </span>
                </div>

                {staff.role === 'salesperson' && staff.active && (
                  <button
                    type="button"
                    onClick={() => setAssigningStaff(staff)}
                    className="touch-target w-full rounded-xl border border-brand-teal bg-teal-50 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100 text-center"
                  >
                    Assign Leads
                  </button>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStaff(staff);
                      setEditForm({ name: staff.name, email: staff.email, phone: staff.phone || '', role: staff.role });
                    }}
                    className="touch-target rounded-xl border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 text-center"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResettingStaff(staff);
                      setResetPasswordValue('');
                      setResetRequireChange(true);
                    }}
                    className="touch-target rounded-xl border border-amber-200 bg-amber-50 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 text-center"
                  >
                    Reset Pass
                  </button>
                  {staff.id !== user.id ? (
                    <button
                      type="button"
                      onClick={() => handleToggleActive(staff)}
                      className={`touch-target rounded-xl py-1.5 text-xs font-semibold text-center ${staff.active
                        ? 'border border-rose-200 bg-rose-50 text-rose-700'
                        : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                    >
                      {staff.active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  ) : (
                    <div className="py-1.5 text-[11px] text-slate-400 text-center flex items-center justify-center">Self</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL 1: Create Staff Member */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <h2 className="text-base font-bold text-slate-900">Add New Staff Account</h2>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateModalError('');
                }}
                className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                ✕
              </button>
            </header>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => {
                    setCreateForm({ ...createForm, name: e.target.value });
                    if (createModalError) setCreateModalError('');
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                  placeholder="e.g. Rahul Sharma"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => {
                    setCreateForm({ ...createForm, email: e.target.value });
                    if (createModalError) setCreateModalError('');
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                  placeholder="e.g. rahul@edufinix.com"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Phone Number (with country code)</label>
                <input
                  type="text"
                  value={createForm.phone}
                  onChange={(e) => {
                    setCreateForm({ ...createForm, phone: e.target.value });
                    if (createModalError) setCreateModalError('');
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                  placeholder="e.g. +91 98765 43210"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Role</label>
                <select
                  value={createForm.role}
                  onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20 bg-white"
                >
                  <option value="salesperson">Salesperson (Assigned Leads Only)</option>
                  <option value="admin">Admin (Full CRM Management)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">Temporary Password *</label>
                  <span className="text-[11px] text-slate-400 font-normal">Phone or email allowed</span>
                </div>
                <input
                  type="password"
                  required
                  value={createForm.password}
                  onChange={(e) => {
                    setCreateForm({ ...createForm, password: e.target.value });
                    if (createModalError) setCreateModalError('');
                  }}
                  className={`w-full rounded-xl border px-3.5 py-2 text-sm focus:outline-none focus:ring-2 ${createModalError && /password/i.test(createModalError)
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/30'
                    : 'border-slate-300 focus:border-brand-teal focus:ring-brand-teal/20'
                    }`}
                  placeholder="e.g. staff phone number or email"
                />
                {createModalError && /password/i.test(createModalError) && (
                  <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <span>⚠️</span>
                    <span>{createModalError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="requirePassChangeCreate"
                  checked={true}
                  disabled={true}
                  readOnly={true}
                  className="rounded text-brand-teal focus:ring-brand-teal h-4 w-4 opacity-80 cursor-not-allowed"
                />
                <label htmlFor="requirePassChangeCreate" className="text-xs font-medium text-slate-700 cursor-not-allowed">
                  Force password change upon first login (enforced for temporary credentials)
                </label>
              </div>

              {createModalError && !/password/i.test(createModalError) && (
                <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800 border border-rose-200">
                  {createModalError}
                </div>
              )}

              <div className="flex gap-2 justify-end pt-3 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setCreateModalError('');
                  }}
                  className="touch-target rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target rounded-xl bg-brand-teal px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? 'Creating…' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Staff Member */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <h2 className="text-base font-bold text-slate-900">Edit Staff: {editingStaff.name}</h2>
              <button onClick={() => setEditingStaff(null)} className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg">✕</button>
            </header>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20 bg-white"
                >
                  <option value="salesperson">Salesperson</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div className="flex gap-2 justify-end pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="touch-target rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target rounded-xl bg-brand-navy px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Reset Staff Password */}
      {resettingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <header className="flex items-center justify-between border-b pb-3 mb-4">
              <h2 className="text-base font-bold text-slate-900">Reset Password: {resettingStaff.name}</h2>
              <button
                onClick={() => {
                  setResettingStaff(null);
                  setResetModalError('');
                }}
                className="touch-target p-2 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                ✕
              </button>
            </header>

            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <p className="text-xs text-slate-500">
                Setting a new temporary password will immediately revoke all of {resettingStaff.name}'s active sessions.
              </p>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                  New Temporary Password *
                </label>
                <input
                  type="password"
                  required
                  value={resetPasswordValue}
                  onChange={(e) => {
                    setResetPasswordValue(e.target.value);
                    if (resetModalError) setResetModalError('');
                  }}
                  className={`w-full rounded-xl border px-3.5 py-2 text-sm focus:outline-none focus:ring-2 ${resetModalError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/30'
                    : 'border-slate-300 focus:border-brand-teal focus:ring-brand-teal/20'
                    }`}
                  placeholder="e.g. staff phone number or email"
                />
                {resetModalError && (
                  <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <span>⚠️</span>
                    <span>{resetModalError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="resetRequirePassChange"
                  checked={true}
                  disabled={true}
                  readOnly={true}
                  className="rounded text-brand-teal focus:ring-brand-teal h-4 w-4 opacity-80 cursor-not-allowed"
                />
                <label htmlFor="resetRequirePassChange" className="text-xs font-medium text-slate-700 cursor-not-allowed">
                  Force password change upon next login (enforced for temporary credentials)
                </label>
              </div>

              <div className="flex gap-2 justify-end pt-3 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setResettingStaff(null);
                    setResetModalError('');
                  }}
                  className="touch-target rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? 'Resetting…' : 'Reset Password & Invalidate Sessions'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Assign Leads to Staff Member */}
      {assigningStaff && (
        <AssignLeadsModal
          staff={assigningStaff}
          onClose={() => setAssigningStaff(null)}
          onSuccess={(msg) => {
            notify(msg);
            void loadStaff();
          }}
        />
      )}
    </div>
  );
}
