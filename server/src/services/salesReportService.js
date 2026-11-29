import ExcelJS from 'exceljs';
import { Lead, LEAD_STATUSES } from '../models/Lead.js';
import { LeadEvent } from '../models/LeadEvent.js';
import { User } from '../models/User.js';
import { Payment } from '../models/Payment.js';
import { FollowUp } from '../models/FollowUp.js';
import { OfficeVisit } from '../models/OfficeVisit.js';
import { getZonedMonthRange } from '../utils/zonedTime.js';

export const ALL_COLUMNS = [
  { key: 'leadId', label: 'Lead ID', default: true },
  { key: 'name', label: 'Lead Name', default: true },
  { key: 'phone', label: 'Phone Number', default: true },
  { key: 'email', label: 'Email', default: true },
  { key: 'status', label: 'Status', default: true },
  { key: 'priority', label: 'Priority', default: true },
  { key: 'source', label: 'Source', default: true },
  { key: 'assignedToName', label: 'Assigned Staff', default: true },
  { key: 'createdAt', label: 'Created Date', default: true },
  { key: 'lastContactedAt', label: 'Last Contacted', default: true },
  { key: 'nextFollowUpAt', label: 'Next Follow-up', default: true },
  { key: 'latestVisit', label: 'Latest Office Visit', default: true },
  { key: 'advancePayment', label: 'Advance Payment', default: true },
  { key: 'paymentDate', label: 'Payment Date', default: true },
  { key: 'paymentReference', label: 'Payment Ref', default: true },
];

/**
 * Formula injection protection: prepends a single quote if string starts with dangerous characters.
 */
export function sanitizeCellValue(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Sanitizes worksheet name according to Excel rules:
 * - Max length 31 chars
 * - Cannot contain \ / ? * : [ ]
 */
export function sanitizeSheetName(name, index = 1) {
  const cleaned = (name || 'Staff').replace(/[\\/?*:[\]]/g, ' ').trim().replace(/\s+/g, ' ');
  const truncated = cleaned.slice(0, 26);
  return truncated ? `${truncated}_${index}`.slice(0, 31) : `Staff_${index}`;
}

export function formatDateTimeIST(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Build Sales Report Data & Workbook
 */
export async function generateSalesReportWorkbook(options = {}) {
  const {
    period = 'all_time', // 'all_time' | 'monthly'
    year,
    month,
    dateBasis = 'created', // 'created' | 'assigned' | 'activity'
    staffId = 'all', // 'all' or userId
    statuses = [], // array of statuses or empty for all
    columns = ALL_COLUMNS.map((c) => c.key),
  } = options;

  if (!Array.isArray(columns) || columns.length === 0) {
    const error = new Error('At least one column must be selected for export');
    error.status = 400;
    throw error;
  }

  // 1. Determine Date Range
  let dateRange = null;
  if (period === 'monthly') {
    if (!year || !month) {
      const error = new Error('Year and month are required for monthly reports');
      error.status = 400;
      throw error;
    }
    dateRange = getZonedMonthRange(Number(year), Number(month), 'Asia/Kolkata');
  }

  // 2. Fetch staff members
  let staffQuery = { role: 'salesperson' };
  if (staffId && staffId !== 'all') {
    staffQuery._id = staffId;
  }
  const staffMembers = await User.find(staffQuery).sort({ name: 1 }).lean();
  const staffMap = new Map(staffMembers.map((s) => [String(s._id), s]));

  // 3. Resolve matching lead IDs based on dateBasis & period
  let leadFilter = { isArchived: false };

  // Status filter (current status filter)
  if (Array.isArray(statuses) && statuses.length > 0) {
    leadFilter.status = { $in: statuses };
  }

  // Specific staff filter
  if (staffId && staffId !== 'all') {
    leadFilter.assignedTo = staffId;
  } else {
    // If "all" staff, include assigned leads to salespeople or unassigned if requested
    // By default all salesperson sheets
  }

  if (period === 'monthly' && dateRange) {
    const { start, end } = dateRange;
    if (dateBasis === 'created') {
      leadFilter.createdAt = { $gte: start, $lt: end };
    } else if (dateBasis === 'assigned') {
      // Find leads assigned during this window from LeadEvent
      const assignEvents = await LeadEvent.find({
        eventType: { $in: ['LEAD_ASSIGNED', 'LEAD_REASSIGNED'] },
        timestamp: { $gte: start, $lt: end },
        ...(staffId && staffId !== 'all' ? { 'newValue.assignedTo': staffId } : {}),
      }).select('leadId').lean();
      const assignedLeadIds = [...new Set(assignEvents.map((e) => String(e.leadId)))];
      leadFilter._id = { $in: assignedLeadIds };
    } else if (dateBasis === 'activity') {
      // Find distinct leads where sales activity occurred in [start, end)
      const eventQuery = {
        timestamp: { $gte: start, $lt: end },
        ...(staffId && staffId !== 'all' ? { actorId: staffId } : {}),
      };
      const activityEvents = await LeadEvent.find(eventQuery).select('leadId').lean();
      const activeLeadIds = [...new Set(activityEvents.map((e) => String(e.leadId)))];
      leadFilter._id = { $in: activeLeadIds };
    }
  }

  const leads = await Lead.find(leadFilter).sort({ createdAt: -1 }).lean();
  const leadIds = leads.map((l) => l._id);

  // 4. Batch fetch payments, visits, and follow-ups for leads
  const [payments, visits, followUps] = await Promise.all([
    Payment.find({ leadId: { $in: leadIds } }).sort({ paymentDate: -1 }).lean(),
    OfficeVisit.find({ leadId: { $in: leadIds } }).sort({ visitDate: -1 }).lean(),
    FollowUp.find({ leadId: { $in: leadIds } }).sort({ scheduledAt: -1 }).lean(),
  ]);

  // Index auxiliary data by leadId
  const paymentsByLead = new Map();
  for (const p of payments) {
    const lid = String(p.leadId);
    if (!paymentsByLead.has(lid)) paymentsByLead.set(lid, []);
    paymentsByLead.get(lid).push(p);
  }

  const visitsByLead = new Map();
  for (const v of visits) {
    const lid = String(v.leadId);
    if (!visitsByLead.has(lid)) visitsByLead.set(lid, []);
    visitsByLead.get(lid).push(v);
  }

  const followUpsByLead = new Map();
  for (const f of followUps) {
    const lid = String(f.leadId);
    if (!followUpsByLead.has(lid)) followUpsByLead.set(lid, []);
    followUpsByLead.get(lid).push(f);
  }

  // Group leads by assigned salesperson
  const leadsByStaff = new Map();
  for (const staff of staffMembers) {
    leadsByStaff.set(String(staff._id), []);
  }
  const unassignedLeads = [];

  for (const lead of leads) {
    const sid = lead.assignedTo ? String(lead.assignedTo) : null;
    if (sid && leadsByStaff.has(sid)) {
      leadsByStaff.get(sid).push(lead);
    } else if (sid && staffMap.has(sid)) {
      // In case dynamic staff found
      if (!leadsByStaff.has(sid)) leadsByStaff.set(sid, []);
      leadsByStaff.get(sid).push(lead);
    } else {
      unassignedLeads.push(lead);
    }
  }

  // 5. Construct Excel Workbook
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'EduFinix CRM';
  workbook.created = new Date();

  // STYLES
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' }, // slate-800
  };
  const headerFont = {
    name: 'Calibri',
    size: 11,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  const summaryFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' }, // slate-100
  };

  // -------------------------------------------------------------
  // SHEET 1: Sales Summary
  // -------------------------------------------------------------
  const summarySheet = workbook.addWorksheet('Sales Summary', {
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  // Report Banner Info
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const periodLabel = period === 'monthly' ? `${monthNames[Number(month) - 1]} ${year}` : 'All Time';
  const basisLabel = {
    created: 'Lead Created Date',
    assigned: 'Lead Assigned Date',
    activity: 'Sales Activity Date',
  }[dateBasis] || dateBasis;

  summarySheet.addRow(['EduFinix CRM — Sales Performance Report']);
  summarySheet.addRow([`Period: ${periodLabel} | Date Basis: ${basisLabel} | Timezone: Asia/Kolkata`]);
  summarySheet.addRow([`Generated: ${formatDateTimeIST(new Date())} | Filter: ${staffId === 'all' ? 'All Sales Staff' : 'Selected Staff'}`]);
  summarySheet.addRow([]); // Blank spacer

  // Summary Table Header
  const summaryHeaders = [
    'Staff Name',
    'Email',
    'Phone',
    'Total Leads',
    ...LEAD_STATUSES,
    'Converted Leads',
    'Total Advance (₹)',
    'Conversion Rate (%)',
  ];

  const summaryHeaderRow = summarySheet.addRow(summaryHeaders);
  summaryHeaderRow.font = headerFont;
  summaryHeaderRow.fill = headerFill;
  summaryHeaderRow.alignment = { horizontal: 'center', vertical: 'middle' };

  let totalAllLeads = 0;
  let totalAllConverted = 0;
  let totalAllAdvance = 0;
  const totalStatusCounts = Object.fromEntries(LEAD_STATUSES.map((st) => [st, 0]));

  for (const staff of staffMembers) {
    const sid = String(staff._id);
    const staffLeads = leadsByStaff.get(sid) || [];

    const statusCounts = Object.fromEntries(LEAD_STATUSES.map((st) => [st, 0]));
    let staffAdvance = 0;

    for (const lead of staffLeads) {
      if (statusCounts[lead.status] !== undefined) {
        statusCounts[lead.status] += 1;
        totalStatusCounts[lead.status] += 1;
      }
      const leadPayments = paymentsByLead.get(String(lead._id)) || [];
      for (const p of leadPayments) {
        if (p.paymentType === 'ADVANCE' || !p.paymentType) {
          staffAdvance += (p.amount || 0);
        }
      }
    }

    const leadCount = staffLeads.length;
    const convertedCount = statusCounts.CONVERTED || 0;
    const conversionRate = leadCount > 0 ? Number(((convertedCount / leadCount) * 100).toFixed(2)) : 0;

    totalAllLeads += leadCount;
    totalAllConverted += convertedCount;
    totalAllAdvance += staffAdvance;

    const rowValues = [
      sanitizeCellValue(staff.name),
      sanitizeCellValue(staff.email),
      sanitizeCellValue(staff.phone || '—'),
      leadCount,
      ...LEAD_STATUSES.map((st) => statusCounts[st]),
      convertedCount,
      staffAdvance,
      `${conversionRate}%`,
    ];

    const dataRow = summarySheet.addRow(rowValues);
    // Keep phone as text
    const phoneCell = dataRow.getCell(3);
    phoneCell.numFmt = '@';
  }

  // Add Grand Total Row
  const totalConversionRate = totalAllLeads > 0 ? Number(((totalAllConverted / totalAllLeads) * 100).toFixed(2)) : 0;
  const totalRow = summarySheet.addRow([
    'TOTAL / AVERAGE',
    '—',
    '—',
    totalAllLeads,
    ...LEAD_STATUSES.map((st) => totalStatusCounts[st]),
    totalAllConverted,
    totalAllAdvance,
    `${totalConversionRate}%`,
  ]);
  totalRow.font = { bold: true };
  totalRow.fill = summaryFill;

  // Auto-fit summary columns
  summarySheet.columns.forEach((col, idx) => {
    col.width = idx === 0 ? 24 : idx === 1 ? 28 : idx === 2 ? 18 : 14;
  });

  // Style Title
  summarySheet.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  summarySheet.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
  summarySheet.getCell('A3').font = { name: 'Calibri', size: 10, color: { argb: 'FF64748B' } };

  // Enable autoFilter for summary data starting at row 5
  summarySheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5 + staffMembers.length, column: summaryHeaders.length },
  };

  // -------------------------------------------------------------
  // INDIVIDUAL STAFF SHEETS
  // -------------------------------------------------------------
  const selectedColumnDefs = ALL_COLUMNS.filter((c) => columns.includes(c.key));
  let sheetIndex = 1;

  for (const staff of staffMembers) {
    const sid = String(staff._id);
    const staffLeads = leadsByStaff.get(sid) || [];
    const validSheetName = sanitizeSheetName(staff.name, sheetIndex++);

    const staffSheet = workbook.addWorksheet(validSheetName, {
      views: [{ state: 'frozen', ySplit: 5 }],
    });

    // Staff Header Banner
    staffSheet.addRow([`Salesperson: ${staff.name} (${staff.email})`]);
    staffSheet.addRow([`Assigned Leads Report | Period: ${periodLabel} | Date Basis: ${basisLabel}`]);
    staffSheet.addRow([`Total Leads: ${staffLeads.length} | Generated: ${formatDateTimeIST(new Date())}`]);
    staffSheet.addRow([]); // Blank line

    staffSheet.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    staffSheet.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    staffSheet.getCell('A3').font = { name: 'Calibri', size: 10, color: { argb: 'FF64748B' } };

    // Columns Header
    const colLabels = selectedColumnDefs.map((c) => c.label);
    const tableHeaderRow = staffSheet.addRow(colLabels);
    tableHeaderRow.font = headerFont;
    tableHeaderRow.fill = headerFill;

    // Rows
    for (const lead of staffLeads) {
      const leadPayments = paymentsByLead.get(String(lead._id)) || [];
      const leadVisits = visitsByLead.get(String(lead._id)) || [];
      const latestPayment = leadPayments[0] || null;
      const latestVisit = leadVisits[0] || null;

      const rowData = selectedColumnDefs.map((colDef) => {
        switch (colDef.key) {
          case 'leadId':
            return sanitizeCellValue(lead.leadId);
          case 'name':
            return sanitizeCellValue(lead.name);
          case 'phone':
            return sanitizeCellValue(lead.phone);
          case 'email':
            return sanitizeCellValue(lead.email || '—');
          case 'status':
            return sanitizeCellValue(lead.status);
          case 'priority':
            return sanitizeCellValue(lead.priority);
          case 'source':
            return sanitizeCellValue(lead.source);
          case 'assignedToName':
            return sanitizeCellValue(staff.name);
          case 'createdAt':
            return formatDateTimeIST(lead.createdAt);
          case 'lastContactedAt':
            return formatDateTimeIST(lead.lastContactedAt);
          case 'nextFollowUpAt':
            return formatDateTimeIST(lead.nextFollowUpAt);
          case 'latestVisit':
            return latestVisit ? `${latestVisit.status} on ${formatDateTimeIST(latestVisit.visitDate)}` : 'None';
          case 'advancePayment':
            return latestPayment ? `₹${latestPayment.amount}` : '—';
          case 'paymentDate':
            return latestPayment ? formatDateTimeIST(latestPayment.paymentDate) : '—';
          case 'paymentReference':
            return latestPayment?.reference ? sanitizeCellValue(latestPayment.reference) : '—';
          default:
            return '';
        }
      });

      const row = staffSheet.addRow(rowData);

      // Explicitly set phone cell format to Text '@' to preserve leading zeros / '+'
      const phoneColIdx = selectedColumnDefs.findIndex((c) => c.key === 'phone');
      if (phoneColIdx !== -1) {
        const cell = row.getCell(phoneColIdx + 1);
        cell.numFmt = '@';
      }
    }

    // Set auto-width on staff sheet
    staffSheet.columns.forEach((col, idx) => {
      const def = selectedColumnDefs[idx];
      if (def?.key === 'email' || def?.key === 'latestVisit') {
        col.width = 26;
      } else if (def?.key === 'createdAt' || def?.key === 'lastContactedAt' || def?.key === 'paymentDate') {
        col.width = 20;
      } else if (def?.key === 'phone') {
        col.width = 18;
      } else {
        col.width = 16;
      }
    });

    if (staffLeads.length > 0) {
      staffSheet.autoFilter = {
        from: { row: 5, column: 1 },
        to: { row: 5 + staffLeads.length, column: colLabels.length },
      };
    }
  }

  // Also include Unassigned Leads sheet if there are any and staffId was 'all'
  if (unassignedLeads.length > 0 && staffId === 'all') {
    const unassignedSheet = workbook.addWorksheet('Unassigned Leads', {
      views: [{ state: 'frozen', ySplit: 5 }],
    });

    unassignedSheet.addRow(['Unassigned Leads Report']);
    unassignedSheet.addRow([`Period: ${periodLabel} | Date Basis: ${basisLabel}`]);
    unassignedSheet.addRow([`Total Leads: ${unassignedLeads.length} | Generated: ${formatDateTimeIST(new Date())}`]);
    unassignedSheet.addRow([]);

    unassignedSheet.getCell('A1').font = { name: 'Calibri', size: 13, bold: true };
    const colLabels = selectedColumnDefs.map((c) => c.label);
    const tableHeaderRow = unassignedSheet.addRow(colLabels);
    tableHeaderRow.font = headerFont;
    tableHeaderRow.fill = headerFill;

    for (const lead of unassignedLeads) {
      const rowData = selectedColumnDefs.map((colDef) => {
        switch (colDef.key) {
          case 'leadId': return sanitizeCellValue(lead.leadId);
          case 'name': return sanitizeCellValue(lead.name);
          case 'phone': return sanitizeCellValue(lead.phone);
          case 'email': return sanitizeCellValue(lead.email || '—');
          case 'status': return sanitizeCellValue(lead.status);
          case 'priority': return sanitizeCellValue(lead.priority);
          case 'source': return sanitizeCellValue(lead.source);
          case 'assignedToName': return 'Unassigned';
          case 'createdAt': return formatDateTimeIST(lead.createdAt);
          default: return '';
        }
      });
      const row = unassignedSheet.addRow(rowData);
      const phoneColIdx = selectedColumnDefs.findIndex((c) => c.key === 'phone');
      if (phoneColIdx !== -1) {
        row.getCell(phoneColIdx + 1).numFmt = '@';
      }
    }

    unassignedSheet.columns.forEach((col) => { col.width = 18; });
  }

  return workbook;
}
