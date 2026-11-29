import { useState, useEffect } from 'react';
import { reportApi } from '../services/api/reports.js';
import { LEAD_STATUSES } from '../utils/leadStatuses.js';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 6 }, (_, i) => currentYear - i);

export default function AdminSalesReportPage() {
  const [period, setPeriod] = useState('monthly'); // 'all_time' | 'monthly'
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [dateBasis, setDateBasis] = useState('created'); // 'created' | 'assigned' | 'activity'
  const [staffId, setStaffId] = useState('all');
  const [selectedStatuses, setSelectedStatuses] = useState([...LEAD_STATUSES]);
  const [columns, setColumns] = useState([]);
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    async function loadMeta() {
      try {
        setFetchingMeta(true);
        const data = await reportApi.getSalesMetadata();
        setColumns(data.columns || []);
        setSelectedColumns((data.columns || []).map((c) => c.key));
        setStaffList(data.staff || []);
      } catch (err) {
        setError(err.response?.data?.error?.message || 'Could not load report options.');
      } finally {
        setFetchingMeta(false);
      }
    }
    void loadMeta();
  }, []);

  function toggleStatus(st) {
    setSelectedStatuses((prev) =>
      prev.includes(st) ? prev.filter((item) => item !== st) : [...prev, st]
    );
  }

  function toggleAllStatuses() {
    if (selectedStatuses.length === LEAD_STATUSES.length) {
      setSelectedStatuses([]);
    } else {
      setSelectedStatuses([...LEAD_STATUSES]);
    }
  }

  function toggleColumn(key) {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }

  function selectAllColumns() {
    setSelectedColumns(columns.map((c) => c.key));
  }

  function clearAllColumns() {
    setSelectedColumns([]);
  }

  async function handleDownload() {
    if (selectedColumns.length === 0) {
      setError('Please select at least one column to export.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccessMessage('');

    try {
      const payload = {
        period,
        year: period === 'monthly' ? Number(year) : undefined,
        month: period === 'monthly' ? Number(month) : undefined,
        dateBasis,
        staffId,
        statuses: selectedStatuses.length === LEAD_STATUSES.length ? [] : selectedStatuses,
        columns: selectedColumns,
      };

      const response = await reportApi.exportSalesReport(payload);

      // Extract filename from header or fallback
      let filename = 'EduFinix_Sales_Report.xlsx';
      const disposition = response.headers['content-disposition'];
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match && match[1]) filename = match[1];
      }

      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);

      setSuccessMessage(`Successfully downloaded ${filename}`);
    } catch (err) {
      // If error response is a blob, decode it
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          setError(parsed.error?.message || 'Failed to generate sales report.');
        } catch {
          setError('Failed to generate sales report.');
        }
      } else {
        setError(err.response?.data?.error?.message || 'Failed to generate sales report.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sales Reports</h1>
        <p className="mt-1 text-xs text-slate-500">
          Generate comprehensive Excel (.xlsx) workbooks containing sales team performance, conversion rates, and assigned lead pipelines.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {successMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          {successMessage}
        </div>
      )}

      {fetchingMeta ? (
        <div className="flex h-48 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <p className="text-xs font-semibold text-slate-500">Loading report settings…</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Card 1: Time Period & Date Basis */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">1. Report Period &amp; Date Basis</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Select whether to report all-time records or filter by specific month in Asia/Kolkata timezone.
            </p>

            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {/* Period Type */}
              <div>
                <label className="block text-xs font-bold text-slate-700">Period</label>
                <div className="mt-2 flex gap-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="period"
                      value="monthly"
                      checked={period === 'monthly'}
                      onChange={() => setPeriod('monthly')}
                    />
                    Monthly
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="period"
                      value="all_time"
                      checked={period === 'all_time'}
                      onChange={() => setPeriod('all_time')}
                    />
                    All Time
                  </label>
                </div>
              </div>

              {/* Month & Year Selectors (if monthly) */}
              {period === 'monthly' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">Month</label>
                    <select
                      value={month}
                      onChange={(e) => setMonth(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal"
                    >
                      {MONTHS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Year</label>
                    <select
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal"
                    >
                      {YEARS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* Date Basis */}
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-bold text-slate-700">Date Basis</label>
                <p className="text-[11px] text-slate-500 mb-2">Controls how leads are matched against the selected period.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { id: 'created', label: 'Lead Created Date', desc: 'When the lead was registered in EduFinix' },
                    { id: 'assigned', label: 'Lead Assigned Date', desc: 'When the lead was assigned to the salesperson' },
                    { id: 'activity', label: 'Sales Activity Date', desc: 'When salesperson had events, calls, visits or status changes' },
                  ].map((basis) => (
                    <label
                      key={basis.id}
                      className={`flex flex-col rounded-xl border p-3.5 cursor-pointer transition ${dateBasis === basis.id
                        ? 'border-brand-teal bg-teal-50/20 ring-1 ring-brand-teal'
                        : 'border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="dateBasis"
                          value={basis.id}
                          checked={dateBasis === basis.id}
                          onChange={() => setDateBasis(basis.id)}
                        />
                        <span className="text-xs font-bold text-slate-900">{basis.label}</span>
                      </div>
                      <span className="mt-1 text-[11px] text-slate-500 ml-5">{basis.desc}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Staff & Status Filters */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">2. Staff &amp; Lead Status Filters</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Filter the report by specific team members and statuses.
            </p>

            <div className="mt-4 space-y-5">
              {/* Staff Select */}
              <div className="max-w-md">
                <label className="block text-xs font-bold text-slate-700">Salesperson</label>
                <select
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 focus:border-brand-teal focus:outline-none focus:ring-1 focus:ring-brand-teal"
                >
                  <option value="all">All Sales Staff (Separate sheet per staff)</option>
                  {staffList.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Multi-select */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700">Lead Statuses</label>
                  <button
                    type="button"
                    onClick={toggleAllStatuses}
                    className="text-xs font-bold text-brand-blue hover:underline"
                  >
                    {selectedStatuses.length === LEAD_STATUSES.length ? 'Clear All' : 'Select All'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {LEAD_STATUSES.map((st) => (
                    <label
                      key={st}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedStatuses.includes(st)}
                        onChange={() => toggleStatus(st)}
                      />
                      <span>{st}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Column Selection */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">3. Select Excel Columns</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Choose which lead attributes to include in the individual salesperson sheets.
                </p>
              </div>
              <div className="flex gap-3 text-xs font-bold text-brand-blue">
                <button type="button" onClick={selectAllColumns} className="hover:underline">
                  Select All
                </button>
                <span>·</span>
                <button type="button" onClick={clearAllColumns} className="hover:underline">
                  Clear All
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {columns.map((col) => (
                <label
                  key={col.key}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedColumns.includes(col.key)}
                    onChange={() => toggleColumn(col.key)}
                  />
                  <span>{col.label}</span>
                </label>
              ))}
            </div>
            {selectedColumns.length === 0 && (
              <p className="mt-2 text-xs font-bold text-rose-600">
                At least one column must be selected.
              </p>
            )}
          </div>

          {/* Download Action Section */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs font-bold text-slate-800">Ready to export</p>
              <p className="text-[11px] text-slate-500">
                Excel workbook includes Sheet 1 (Sales Summary &amp; Totals) and individual sheets for each salesperson.
              </p>
            </div>

            <button
              type="button"
              disabled={loading || selectedColumns.length === 0}
              onClick={() => void handleDownload()}
              className="touch-target inline-flex items-center gap-2 rounded-xl bg-brand-navy px-6 py-3 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              {loading ? (
                <>
                  <svg className="h-4 w-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Generating Excel Report…</span>
                </>
              ) : (
                <>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Download Excel Report (.xlsx)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
