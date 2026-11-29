import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import {
  generateSalesReportWorkbook,
  sanitizeCellValue,
  sanitizeSheetName,
  ALL_COLUMNS,
} from '../src/services/salesReportService.js';
import { getZonedMonthRange } from '../src/utils/zonedTime.js';
import { User } from '../src/models/User.js';
import { Lead } from '../src/models/Lead.js';
import { LeadEvent } from '../src/models/LeadEvent.js';
import { Payment } from '../src/models/Payment.js';
import { OfficeVisit } from '../src/models/OfficeVisit.js';
import { FollowUp } from '../src/models/FollowUp.js';

process.env.NODE_ENV = 'test';
process.env.PORT = '9000';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/edufinix_test';
process.env.JWT_ACCESS_SECRET = 'c'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'd'.repeat(48);

const [{ createApp }, { signAccessToken }] = await Promise.all([
  import('../src/app.js'),
  import('../src/utils/tokens.js'),
]);

const app = createApp({
  clientOrigin: 'http://localhost:5174',
  nodeEnv: 'test',
});

function invokeApp(app, { path, method = 'GET', token, body }) {
  const jsonPayload = body ? Buffer.from(JSON.stringify(body)) : Buffer.alloc(0);
  const req = Readable.from(jsonPayload.length ? [jsonPayload] : []);
  const socket = { remoteAddress: '127.0.0.1' };
  Object.assign(req, {
    url: path,
    originalUrl: path,
    method,
    headers: {
      host: 'localhost',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json', 'content-length': String(jsonPayload.length) } : {}),
    },
    socket,
    connection: socket,
  });
  Object.setPrototypeOf(req, app.request);

  const chunks = [];
  const res = {
    statusCode: 200,
    headers: {},
    writableEnded: false,
    headersSent: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    removeHeader(name) { delete this.headers[name.toLowerCase()]; },
    write(chunk) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
  };
  Object.setPrototypeOf(res, app.response);

  return new Promise((resolve, reject) => {
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      res.writableEnded = true;
      res.headersSent = true;
      res.finished = true;
      const buffer = Buffer.concat(chunks);
      let parsedJson = null;
      try {
        parsedJson = JSON.parse(buffer.toString('utf8'));
      } catch {
        parsedJson = null;
      }
      resolve({
        status: res.statusCode,
        headers: res.headers,
        body: parsedJson,
        buffer,
      });
      return res;
    };
    try {
      app(req, res);
    } catch (error) {
      reject(error);
    }
    setTimeout(() => {
      if (!res.finished) reject(new Error(`Timeout waiting for response to ${path}`));
    }, 1500);
  });
}

test('sanitizeCellValue escapes formula injection prefixes and keeps safe values', () => {
  assert.equal(sanitizeCellValue('=1+1'), "'=1+1");
  assert.equal(sanitizeCellValue('+919876543210'), "'+919876543210");
  assert.equal(sanitizeCellValue('-100'), "'-100");
  assert.equal(sanitizeCellValue('@cmd'), "'@cmd");
  assert.equal(sanitizeCellValue('Safe Text'), 'Safe Text');
  assert.equal(sanitizeCellValue(4500), 4500);
  assert.equal(sanitizeCellValue(null), '');
});

test('sanitizeSheetName limits length to 31 chars and removes forbidden characters', () => {
  const result = sanitizeSheetName('Sales/Rep: [John?*]');
  assert.ok(result.length <= 31);
  assert.ok(!/[\\/?*:[\]]/.test(result));
  assert.ok(result.includes('Sales Rep John'));
});

test('getZonedMonthRange calculates Asia/Kolkata boundary correctly', () => {
  const { start, end, timeZone } = getZonedMonthRange(2026, 11, 'Asia/Kolkata');
  assert.equal(timeZone, 'Asia/Kolkata');
  assert.equal(start.toISOString(), '2026-10-31T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-11-30T18:30:00.000Z');

  // Verify leap year / February boundary
  const feb = getZonedMonthRange(2028, 2, 'Asia/Kolkata');
  assert.equal(feb.start.toISOString(), '2028-01-31T18:30:00.000Z');
  assert.equal(feb.end.toISOString(), '2028-02-29T18:30:00.000Z');
});

test('RBAC: Only Admin can access sales reports endpoints', async () => {
  const adminId = new mongoose.Types.ObjectId();
  const founderId = new mongoose.Types.ObjectId();
  const salesId = new mongoose.Types.ObjectId();

  const users = new Map([
    [String(adminId), { _id: adminId, id: String(adminId), role: 'admin', name: 'Admin', active: true, tokenVersion: 0 }],
    [String(founderId), { _id: founderId, id: String(founderId), role: 'founder', name: 'Founder', active: true, tokenVersion: 0 }],
    [String(salesId), { _id: salesId, id: String(salesId), role: 'salesperson', name: 'Salesperson', active: true, tokenVersion: 0 }],
  ]);

  const origFindOne = User.findOne;
  User.findOne = (query) => ({
    select: async () => users.get(String(query?._id)) || null,
  });

  try {
    const adminToken = signAccessToken(users.get(String(adminId)));
    const founderToken = signAccessToken(users.get(String(founderId)));
    const salesToken = signAccessToken(users.get(String(salesId)));

    // 1. Unauthenticated -> 401
    const resUnauth = await invokeApp(app, { path: '/api/v1/reports/sales/metadata' });
    assert.equal(resUnauth.status, 401);

    // 2. Salesperson -> 403
    const resSales = await invokeApp(app, {
      path: '/api/v1/reports/sales/metadata',
      token: salesToken,
    });
    assert.equal(resSales.status, 403);

    // 3. Founder -> 403
    const resFounder = await invokeApp(app, {
      path: '/api/v1/reports/sales/metadata',
      token: founderToken,
    });
    assert.equal(resFounder.status, 403);

    // 4. Admin export without columns -> 400
    const resEmptyCol = await invokeApp(app, {
      path: '/api/v1/reports/sales/export',
      method: 'POST',
      token: adminToken,
      body: { columns: [] },
    });
    assert.equal(resEmptyCol.status, 400);
  } finally {
    User.findOne = origFindOne;
  }
});

test('generateSalesReportWorkbook correctly builds summary sheet and individual staff sheets from mocks', async () => {
  const staff1Id = new mongoose.Types.ObjectId();
  const staff2Id = new mongoose.Types.ObjectId();
  const lead1Id = new mongoose.Types.ObjectId();
  const lead2Id = new mongoose.Types.ObjectId();

  const mockStaff = [
    { _id: staff1Id, name: 'Alice Sharma', email: 'alice@test.com', phone: '+919876543201', role: 'salesperson' },
    { _id: staff2Id, name: 'Bob Verma', email: 'bob@test.com', phone: '+919876543202', role: 'salesperson' },
  ];

  const mockLeads = [
    {
      _id: lead1Id,
      leadId: 'EDF-202611-0001',
      name: 'Rahul K',
      phone: '+919876543210',
      source: 'Website',
      status: 'CONVERTED',
      priority: 'HIGH',
      assignedTo: staff1Id,
      createdAt: new Date('2026-11-10T10:00:00Z'),
    },
    {
      _id: lead2Id,
      leadId: 'EDF-202611-0002',
      name: 'Anjali M',
      phone: '+919876543211',
      source: 'Referral',
      status: 'CONTACTED',
      priority: 'MEDIUM',
      assignedTo: staff1Id,
      createdAt: new Date('2026-11-12T10:00:00Z'),
    },
  ];

  const mockPayments = [
    {
      _id: new mongoose.Types.ObjectId(),
      leadId: lead1Id,
      amount: 5000,
      paymentType: 'ADVANCE',
      paymentDate: new Date('2026-11-15T10:00:00Z'),
      reference: 'REF-5000',
    },
  ];

  // Temporarily stub models
  const origUserFind = User.find;
  const origLeadFind = Lead.find;
  const origPaymentFind = Payment.find;
  const origVisitFind = OfficeVisit.find;
  const origFollowUpFind = FollowUp.find;

  User.find = () => ({ sort: () => ({ lean: async () => mockStaff }) });
  Lead.find = () => ({ sort: () => ({ lean: async () => mockLeads }) });
  Payment.find = () => ({ sort: () => ({ lean: async () => mockPayments }) });
  OfficeVisit.find = () => ({ sort: () => ({ lean: async () => [] }) });
  FollowUp.find = () => ({ sort: () => ({ lean: async () => [] }) });

  try {
    const workbook = await generateSalesReportWorkbook({
      period: 'all_time',
      staffId: 'all',
      columns: ['leadId', 'name', 'phone', 'status', 'advancePayment'],
    });

    assert.ok(workbook instanceof ExcelJS.Workbook);
    const summarySheet = workbook.getWorksheet('Sales Summary');
    assert.ok(summarySheet);

    // Verify banner rows
    assert.ok(summarySheet.getCell('A1').value.includes('EduFinix CRM'));
    assert.ok(summarySheet.getCell('A2').value.includes('All Time'));

    // Check Alice Sharma row
    let aliceRow = null;
    summarySheet.eachRow((row, rowNumber) => {
      if (rowNumber > 4 && row.getCell(1).value === 'Alice Sharma') {
        aliceRow = row;
      }
    });

    assert.ok(aliceRow, 'Alice row exists in summary');
    assert.equal(aliceRow.getCell(4).value, 2); // 2 total leads
    assert.equal(aliceRow.getCell(15).value, 1); // 1 CONVERTED
    assert.equal(aliceRow.getCell(16).value, 5000); // 5000 advance
    assert.equal(aliceRow.getCell(17).value, '50%'); // 50% rate

    // Verify Bob Verma row (0 leads)
    let bobRow = null;
    summarySheet.eachRow((row, rowNumber) => {
      if (rowNumber > 4 && row.getCell(1).value === 'Bob Verma') {
        bobRow = row;
      }
    });
    assert.ok(bobRow);
    assert.equal(bobRow.getCell(4).value, 0);
    assert.equal(bobRow.getCell(17).value, '0%');

    // Check Alice's dedicated sheet (3 banner rows + 1 blank row + 1 header row + 2 lead rows = 7 rows)
    const aliceSheet = workbook.worksheets.find((ws) => ws.name.includes('Alice Sharma'));
    assert.ok(aliceSheet);
    assert.equal(aliceSheet.rowCount, 7); // 3 banner rows + 1 blank + 1 header + 2 lead rows = 7

    // Check that phone is formatted as Text on lead rows (row 6)
    const phoneCell = aliceSheet.getRow(6).getCell(3);
    assert.equal(phoneCell.numFmt, '@');
  } finally {
    User.find = origUserFind;
    Lead.find = origLeadFind;
    Payment.find = origPaymentFind;
    OfficeVisit.find = origVisitFind;
    FollowUp.find = origFollowUpFind;
  }
});

test('generateSalesReportWorkbook filters leads by monthly window and date basis (created vs activity)', async () => {
  const staffId = new mongoose.Types.ObjectId();
  const lead1Id = new mongoose.Types.ObjectId();
  const lead2Id = new mongoose.Types.ObjectId();

  const mockStaff = [
    { _id: staffId, name: 'Deepak Rao', email: 'deepak@test.com', phone: '+919876543220', role: 'salesperson' },
  ];

  // Lead 1: Created Nov 2026
  // Lead 2: Created Oct 2026
  let capturedLeadFilter = null;
  let capturedEventQuery = null;

  const origUserFind = User.find;
  const origLeadFind = Lead.find;
  const origEventFind = LeadEvent.find;
  const origPaymentFind = Payment.find;
  const origVisitFind = OfficeVisit.find;
  const origFollowUpFind = FollowUp.find;

  User.find = () => ({ sort: () => ({ lean: async () => mockStaff }) });
  Lead.find = (filter) => {
    capturedLeadFilter = filter;
    return { sort: () => ({ lean: async () => [] }) };
  };
  LeadEvent.find = (filter) => {
    capturedEventQuery = filter;
    return {
      select: () => ({
        lean: async () => [{ leadId: lead2Id }],
      }),
    };
  };
  Payment.find = () => ({ sort: () => ({ lean: async () => [] }) });
  OfficeVisit.find = () => ({ sort: () => ({ lean: async () => [] }) });
  FollowUp.find = () => ({ sort: () => ({ lean: async () => [] }) });

  try {
    // 1. Monthly with 'created'
    await generateSalesReportWorkbook({
      period: 'monthly',
      year: 2026,
      month: 11,
      dateBasis: 'created',
      staffId: staffId.toString(),
      columns: ['leadId', 'name'],
    });

    assert.ok(capturedLeadFilter.createdAt);
    assert.equal(capturedLeadFilter.createdAt.$gte.toISOString(), '2026-10-31T18:30:00.000Z');
    assert.equal(capturedLeadFilter.createdAt.$lt.toISOString(), '2026-11-30T18:30:00.000Z');
    assert.equal(capturedLeadFilter.assignedTo, staffId.toString());

    // 2. Monthly with 'activity'
    await generateSalesReportWorkbook({
      period: 'monthly',
      year: 2026,
      month: 11,
      dateBasis: 'activity',
      staffId: staffId.toString(),
      columns: ['leadId', 'name'],
    });

    assert.ok(capturedEventQuery.timestamp);
    assert.equal(capturedEventQuery.timestamp.$gte.toISOString(), '2026-10-31T18:30:00.000Z');
    assert.equal(capturedEventQuery.timestamp.$lt.toISOString(), '2026-11-30T18:30:00.000Z');
    assert.equal(capturedEventQuery.actorId, staffId.toString());
    assert.deepEqual(capturedLeadFilter._id, { $in: [lead2Id.toString()] });
  } finally {
    User.find = origUserFind;
    Lead.find = origLeadFind;
    LeadEvent.find = origEventFind;
    Payment.find = origPaymentFind;
    OfficeVisit.find = origVisitFind;
    FollowUp.find = origFollowUpFind;
  }
});
