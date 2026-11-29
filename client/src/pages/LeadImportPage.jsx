import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { importApi } from '../services/api/imports.js';

const emptyMap = { name: '', phone: '', email: '', source: '', priority: '' };
const statusLabel = (status) => ({
  PREVIEW: 'Preview ready',
  COMMITTING: 'Importing',
  COMPLETED: 'Completed',
  COMPLETED_WITH_ERRORS: 'Completed with errors',
  STAGE_FAILED: 'Staging failed'
}[status] || status);
const selectClass = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/20';

function findMatchingHeader(headers, regex) {
  return headers.find((h) => regex.test(String(h).trim())) || '';
}

export default function LeadImportPage() {
  const [file, setFile] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [sheetName, setSheetName] = useState('');
  const [mapping, setMapping] = useState(emptyMap);
  const [assignment, setAssignment] = useState({ type: 'unassigned', userIds: [] });
  const [additionalFields, setAdditionalFields] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [batch, setBatch] = useState(null);
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [confirmed, setConfirmed] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState('upload'); // 'upload' | 'mapping' | 'preview'
  const [rowPage, setRowPage] = useState(1);
  const [rowPages, setRowPages] = useState(1);

  const activeSheet = sheets.find((sheet) => sheet.name === sheetName);
  const fields = useMemo(() => activeSheet?.headers || [], [activeSheet]);

  const reloadHistory = useCallback(async () => {
    try {
      setHistory((await importApi.list({ limit: 20 })).items);
    } catch { }
  }, []);

  useEffect(() => {
    void reloadHistory();
    importApi.assignees().then(setAssignees).catch(() => { });
  }, [reloadHistory]);

  useEffect(() => {
    if (!batch?._id || !['COMMITTING'].includes(batch.status)) return undefined;
    const timer = setInterval(async () => {
      try {
        const value = await importApi.get(batch._id, { page: rowPage, limit: 100 });
        setBatch(value.batch);
        setRows(value.items);
        setRowPages(value.pagination.pages || 1);
        if (value.batch.status !== 'COMMITTING') void reloadHistory();
      } catch {
        setError('Could not refresh import status.');
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [batch, reloadHistory, rowPage]);

  async function inspect() {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const list = await importApi.inspect(file);
      setSheets(list);
      const firstSheet = list[0];
      const sheetHeaders = firstSheet?.headers || [];
      setSheetName(firstSheet?.name || '');

      // Common header patterns
      const detectedName = findMatchingHeader(sheetHeaders, /^(full\s*name|name|student\s*name|candidate\s*name|contact\s*name)$/i) ||
        sheetHeaders.find((h) => /name/i.test(h)) || '';

      const detectedPhone = findMatchingHeader(sheetHeaders, /^(phone\s*number|phone|mobile\s*number|mobile|contact\s*number|contact|cell)$/i) ||
        sheetHeaders.find((h) => /phone|mobile|contact/i.test(h)) || '';

      const detectedEmail = sheetHeaders.find((v) => /email/i.test(v)) || '';
      const detectedSource = sheetHeaders.find((v) => /source/i.test(v)) || '';
      const detectedPriority = sheetHeaders.find((v) => /priority/i.test(v)) || '';

      const autoMapping = {
        name: detectedName,
        phone: detectedPhone,
        email: detectedEmail,
        source: detectedSource,
        priority: detectedPriority,
      };
      setMapping(autoMapping);
      setAdditionalFields([]);

      // Requirement 3: If Name and Phone are both auto-recognized and there is only 1 sheet, skip manual mapping directly to preview!
      if (detectedName && detectedPhone && list.length <= 1) {
        try {
          const value = await importApi.stage(file, {
            sheetName: firstSheet.name,
            mapping: { ...autoMapping, additionalFields: [] },
            assignmentStrategy: assignment,
          });
          setBatch(value.batch);
          setRows(value.rows.items);
          setRowPage(1);
          setRowPages(value.rows.pagination.pages || 1);
          setConfirmed([]);
          setStep('preview');
          void reloadHistory();
          return;
        } catch (stageErr) {
          // If auto-stage encounters an issue, fallback to mapping step
          console.warn('Auto-stage failed, falling back to mapping:', stageErr);
        }
      }

      setStep('mapping');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not read this file.');
    } finally {
      setLoading(false);
    }
  }

  async function preview() {
    setLoading(true);
    setError('');
    try {
      const value = await importApi.stage(file, {
        sheetName,
        mapping: { ...mapping, additionalFields },
        assignmentStrategy: assignment
      });
      setBatch(value.batch);
      setRows(value.rows.items);
      setRowPage(1);
      setRowPages(value.rows.pagination.pages || 1);
      setConfirmed([]);
      setStep('preview');
      void reloadHistory();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not prepare import preview.');
    } finally {
      setLoading(false);
    }
  }

  async function commit() {
    if (!batch) return;
    setLoading(true);
    setError('');
    try {
      const value = await importApi.commit(batch._id, confirmed);
      setBatch(value);
      setStep('preview');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not start import.');
    } finally {
      setLoading(false);
    }
  }

  async function openHistory(id) {
    setLoading(true);
    setError('');
    try {
      const value = await importApi.get(id, { page: 1, limit: 100 });
      setBatch(value.batch);
      setRows(value.items);
      setRowPage(1);
      setRowPages(value.pagination.pages || 1);
      setConfirmed(value.batch.confirmedDuplicateRows || []);
      setStep('preview');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not load import history.');
    } finally {
      setLoading(false);
    }
  }

  async function downloadRejected() {
    try {
      const blob = await importApi.rejectedReport(batch._id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `import-${batch._id}-rejected.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download the rejected-row report.');
    }
  }

  function toggleAssignee(id) {
    setAssignment((value) => ({
      ...value,
      userIds: value.userIds.includes(id)
        ? value.userIds.filter((item) => item !== id)
        : [...value.userIds, id]
    }));
  }

  function toggleDuplicate(rowNumber) {
    setConfirmed((value) =>
      value.includes(rowNumber)
        ? value.filter((n) => n !== rowNumber)
        : [...value, rowNumber].sort((a, b) => a - b)
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/leads" className="text-xs font-semibold text-brand-blue hover:underline">
            ← Back to Leads
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Import leads</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Upload a spreadsheet, review matches, then commit verified rows.
          </p>
        </div>
        <span className="rounded-full bg-blue-50 border border-blue-200/60 px-3 py-1 text-xs font-bold text-brand-navy">
          Admin only
        </span>
      </header>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 border border-rose-200">
          {error}
        </div>
      )}

      {/* Main Upload / Mapping / Preview Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {/* Step Indicator */}
        <div className="mb-6 flex items-center gap-4 border-b border-slate-100 pb-4 text-xs font-bold">
          {[
            { id: 'upload', label: '1. Upload' },
            { id: 'mapping', label: '2. Column Mapping' },
            { id: 'preview', label: '3. Preview & Review' },
          ].map((item) => (
            <div
              key={item.id}
              className={`flex items-center gap-1.5 transition ${step === item.id
                  ? 'text-brand-navy font-extrabold border-b-2 border-brand-teal pb-1'
                  : 'text-slate-400'
                }`}
            >
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        {/* STEP 1: Upload */}
        {step === 'upload' && (
          <div className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Choose an Excel or CSV file
              </label>
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={(event) => {
                  setFile(event.target.files?.[0] || null);
                  setBatch(null);
                }}
                className="mt-2 block w-full cursor-pointer rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-sm text-slate-800 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-navy file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-brand-navyDark focus:outline-none"
              />
            </div>
            <p className="text-xs text-slate-500">
              Maximum file size 10 MB and 5,000 data rows. Only <strong>Name</strong> and <strong>Phone Number</strong> are required.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!file || loading}
                onClick={() => void inspect()}
                className="touch-target rounded-xl bg-brand-navy px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition"
              >
                {loading ? 'Inspecting file…' : 'Inspect file'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Column Mapping */}
        {step === 'mapping' && activeSheet && (
          <div className="space-y-6">
            <div className="rounded-xl bg-slate-50 p-4 border border-slate-200/80">
              <h2 className="text-sm font-bold text-slate-800">Map Columns to Lead Fields</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only <strong>Name</strong> and <strong>Phone</strong> are required. Other fields are optional.
              </p>
            </div>

            {sheets.length > 1 && (
              <label className="block max-w-sm text-xs font-bold uppercase text-slate-700">
                Worksheet
                <select value={sheetName} onChange={(e) => setSheetName(e.target.value)} className={selectClass}>
                  {sheets.map((sheet) => (
                    <option key={sheet.name}>{sheet.name}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Name <span className="text-rose-600">*</span>
                <select
                  value={mapping.name}
                  onChange={(e) => setMapping({ ...mapping, name: e.target.value })}
                  className={selectClass}
                >
                  <option value="">Choose name column</option>
                  {fields.map((header) => (
                    <option key={header}>{header}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Phone Number <span className="text-rose-600">*</span>
                <select
                  value={mapping.phone}
                  onChange={(e) => setMapping({ ...mapping, phone: e.target.value })}
                  className={selectClass}
                >
                  <option value="">Choose phone column</option>
                  {fields.map((header) => (
                    <option key={header}>{header}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Email (Optional)
                <select
                  value={mapping.email}
                  onChange={(e) => setMapping({ ...mapping, email: e.target.value })}
                  className={selectClass}
                >
                  <option value="">Not mapped</option>
                  {fields.map((header) => (
                    <option key={header}>{header}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Source (Optional)
                <select
                  value={mapping.source}
                  onChange={(e) => setMapping({ ...mapping, source: e.target.value })}
                  className={selectClass}
                >
                  <option value="">Default (Spreadsheet Import)</option>
                  {fields.map((header) => (
                    <option key={header}>{header}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Priority (Optional)
                <select
                  value={mapping.priority}
                  onChange={(e) => setMapping({ ...mapping, priority: e.target.value })}
                  className={selectClass}
                >
                  <option value="">Default (MEDIUM)</option>
                  {fields.map((header) => (
                    <option key={header}>{header}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Optional Additional Custom Fields */}
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800">Additional Custom Fields</p>
                  <p className="text-[11px] text-slate-500">Keep extra columns as lead custom fields (up to 10).</p>
                </div>
                <button
                  type="button"
                  disabled={additionalFields.length >= 10}
                  onClick={() => setAdditionalFields([...additionalFields, { key: '', header: '' }])}
                  className="touch-target rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  + Add field
                </button>
              </div>

              {additionalFields.map((field, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    aria-label="Custom field key"
                    placeholder="Field key, e.g. course"
                    value={field.key}
                    onChange={(e) =>
                      setAdditionalFields(
                        additionalFields.map((item, i) => (i === index ? { ...item, key: e.target.value } : item))
                      )
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-teal"
                  />
                  <select
                    aria-label="Custom field column"
                    value={field.header}
                    onChange={(e) =>
                      setAdditionalFields(
                        additionalFields.map((item, i) => (i === index ? { ...item, header: e.target.value } : item))
                      )
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Choose spreadsheet column</option>
                    {fields.map((header) => (
                      <option key={header}>{header}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setAdditionalFields(additionalFields.filter((_, i) => i !== index))}
                    className="touch-target rounded-xl border border-rose-200 text-rose-600 px-3 py-2 text-xs font-bold hover:bg-rose-50"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            {/* Assignment Strategy */}
            <div className="space-y-3">
              <label className="block max-w-md text-xs font-bold uppercase tracking-wider text-slate-700">
                Assignment strategy
                <select
                  value={assignment.type}
                  onChange={(e) => setAssignment({ type: e.target.value, userIds: [] })}
                  className={selectClass}
                >
                  <option value="unassigned">Leave unassigned</option>
                  <option value="single">Assign all to one salesperson</option>
                  <option value="equal">Distribute equally among team</option>
                </select>
              </label>

              {assignment.type !== 'unassigned' && (
                <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <p className="text-xs font-bold text-slate-800">
                    {assignment.type === 'single'
                      ? 'Select one salesperson'
                      : 'Select salespeople in distribution order'}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {assignees.map((person) => (
                      <label
                        key={person._id}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type={assignment.type === 'single' ? 'radio' : 'checkbox'}
                          checked={assignment.userIds.includes(person._id)}
                          onChange={() =>
                            assignment.type === 'single'
                              ? setAssignment({ ...assignment, userIds: [person._id] })
                              : toggleAssignee(person._id)
                          }
                        />
                        <div>
                          <p className="font-bold text-slate-900">{person.name}</p>
                          <p className="text-[11px] text-slate-500">{person.email}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* First rows preview from activeSheet */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                Sample preview from {sheetName}
              </p>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 font-bold text-slate-700">
                    <tr>
                      {fields.map((header) => (
                        <th key={header} className="px-3.5 py-2.5">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.preview.map((row) => (
                      <tr key={row.rowNumber} className="border-t">
                        {row.values.map((value, index) => (
                          <td key={index} className="max-w-48 truncate px-3.5 py-2 text-slate-600">
                            {value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="touch-target rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={loading || !mapping.name || !mapping.phone}
                onClick={() => void preview()}
                className="touch-target rounded-xl bg-brand-navy px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {loading ? 'Preparing…' : 'Prepare import preview'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Preview */}
        {step === 'preview' && batch && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">{batch.fileName}</h2>
                <p className="text-xs text-slate-500 font-medium">
                  {statusLabel(batch.status)} · {batch.sheetName}
                </p>
              </div>
              <div className="flex gap-2">
                {batch.status !== 'COMMITTING' && batch.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void commit()}
                    className="touch-target rounded-xl bg-brand-navy px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                  >
                    {loading
                      ? 'Starting…'
                      : batch.status === 'COMPLETED_WITH_ERRORS'
                        ? 'Retry failed rows'
                        : 'Commit import'}
                  </button>
                )}
                {batch.status !== 'PREVIEW' && (
                  <button
                    type="button"
                    onClick={() => void downloadRejected()}
                    className="touch-target rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Download rejected rows
                  </button>
                )}
              </div>
            </div>

            {/* Counts */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {[
                ['Total', batch.totalRows],
                ['Valid', batch.validRows],
                ['Invalid', batch.invalidRows],
                ['Duplicates', batch.duplicateRows],
                ['Imported', batch.importedRows],
                ['Failed', batch.failedRows],
                ['Skipped', batch.skippedRows],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
                  <p className="text-lg font-extrabold text-slate-900 mt-0.5">{value || 0}</p>
                </div>
              ))}
            </div>

            {batch.duplicateRows > 0 && batch.status === 'PREVIEW' && (
              <p className="rounded-xl bg-amber-50 p-3.5 text-xs font-semibold text-amber-900 border border-amber-200">
                Confirm a duplicate row only when it represents a separate lead. No records are merged. Unconfirmed duplicates are skipped.
              </p>
            )}

            {/* Row table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-[11px] font-bold text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Row</th>
                    <th className="px-3.5 py-2.5">Name / phone</th>
                    <th className="px-3.5 py-2.5">Review result</th>
                    <th className="px-3.5 py-2.5">Duplicate matches / errors</th>
                    <th className="px-3.5 py-2.5">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row._id} className="border-t align-top hover:bg-slate-50/50">
                      <td className="px-3.5 py-3 font-mono text-slate-500">{row.rowNumber}</td>
                      <td className="px-3.5 py-3">
                        <span className="font-bold text-slate-900">{row.candidate?.name || '—'}</span>
                        <div className="font-mono text-[11px] text-slate-500">{row.candidate?.phone || '—'}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${row.rowStatus === 'invalid'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : row.rowStatus === 'duplicate'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                        >
                          {row.rowStatus}
                        </span>
                        {row.rowStatus === 'duplicate' && batch.status === 'PREVIEW' && (
                          <label className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={confirmed.includes(row.rowNumber)}
                              onChange={() => toggleDuplicate(row.rowNumber)}
                            />
                            Separate lead
                          </label>
                        )}
                      </td>
                      <td className="max-w-sm px-3.5 py-3 text-xs text-slate-600">
                        {row.duplicateMatches?.map((match, index) => (
                          <div key={index} className="text-amber-800 font-medium">
                            {match.duplicateType} duplicate · {match.source === 'file' ? `Row ${match.rowNumber}` : `${match.name} (${match.leadId})`}
                          </div>
                        ))}
                        {row.issues?.map((issue) => (
                          <div key={issue.code} className="text-rose-700 font-medium">
                            {issue.field}: {issue.message}
                          </div>
                        ))}
                        {row.lastError && <div className="text-rose-700">{row.lastError}</div>}
                      </td>
                      <td className="px-3.5 py-3 font-semibold text-slate-700">{row.commitStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {rowPages > 1 && (
              <nav className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <button
                  type="button"
                  disabled={rowPage <= 1}
                  onClick={() => setRowPage(rowPage - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Previous rows
                </button>
                <span>
                  Rows page {rowPage} of {rowPages}
                </span>
                <button
                  type="button"
                  disabled={rowPage >= rowPages}
                  onClick={() => setRowPage(rowPage + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Next rows
                </button>
              </nav>
            )}

            <div>
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="touch-target rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Upload another file
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Import History Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">Import history</h2>
            <p className="text-xs text-slate-500">Recent staging and commit results</p>
          </div>
          <button
            type="button"
            onClick={() => void reloadHistory()}
            className="touch-target rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
        {history.length ? (
          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b bg-slate-50 uppercase text-[11px] font-bold text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">File</th>
                  <th className="py-2.5 px-3">Date / admin</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Imported / failed / duplicate</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item._id} className="border-b hover:bg-slate-50/50">
                    <td className="py-3 px-3 font-semibold text-slate-900">{item.fileName}</td>
                    <td className="py-3 px-3 text-slate-600">
                      {new Date(item.uploadedAt).toLocaleString()}
                      <div className="text-[11px] text-slate-400">{item.createdBy?.name}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {statusLabel(item.status)}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {item.importedRows} / {item.failedRows} / {item.duplicateRows}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void openHistory(item._id)}
                        className="touch-target font-bold text-brand-blue hover:underline"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500">
            No imports yet. A staged file will appear here.
          </div>
        )}
      </section>

      {/* SECTION 2: Sample Format Section at the Bottom */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span>Excel Import Format</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
              Only Name &amp; Phone Required
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Use this format to import leads. Only name and phone number are required. Download the sample file, add your leads, and upload it above.
          </p>
        </div>

        {/* Sample Table */}
        <div className="overflow-x-auto max-w-lg rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 font-bold text-slate-700 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Phone Number</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-800">Rahul K</td>
                <td className="px-4 py-2.5 font-mono text-slate-600">+919876543210</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-800">Anjali M</td>
                <td className="px-4 py-2.5 font-mono text-slate-600">+919876543211</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-800">Mohammed R</td>
                <td className="px-4 py-2.5 font-mono text-slate-600">+919876543212</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Real Download Links / Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href="/sample-leads.xlsx"
            download="edufinix-leads-sample.xlsx"
            className="touch-target inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Sample Excel (.xlsx)
          </a>

          <a
            href="/sample-leads.csv"
            download="edufinix-leads-sample.csv"
            className="touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 transition"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Sample CSV (.csv)
          </a>
        </div>
      </section>
    </main>
  );
}
