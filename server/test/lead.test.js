import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { Lead } from '../src/models/Lead.js';
import { LeadEvent } from '../src/models/LeadEvent.js';
import { LeadNote } from '../src/models/LeadNote.js';
import { FollowUp } from '../src/models/FollowUp.js';
import { User } from '../src/models/User.js';
import { Payment } from '../src/models/Payment.js';
import { OfficeVisit } from '../src/models/OfficeVisit.js';
import { normalizePhone } from '../src/utils/phone.js';
import {
  createLead, listLeads, getLead, assignLead, assignLeadsBatch, unassignLeadsBatch,
  changeLeadStatus, listLeadEvents, listLeadFollowUps, logCallAttempt, addLeadNote,
  createLeadFollowUp, completeFollowUp, scheduleOfficeVisit, updateOfficeVisit,
  listLeadOfficeVisits, recordAdvancePayment, listLeadPayments,
} from '../src/services/leadService.js';
import { listLeadNotes } from '../src/services/leadNoteService.js';

const idA = new mongoose.Types.ObjectId();
const idB = new mongoose.Types.ObjectId();
const admin = { _id: new mongoose.Types.ObjectId(), id: null, role: 'admin', name: 'Admin' };
admin.id = String(admin._id);
const salespersonA = { _id: idA, id: String(idA), role: 'salesperson', name: 'Alex' };
const salespersonB = { _id: idB, id: String(idB), role: 'salesperson', name: 'Blair' };
const founder = { _id: new mongoose.Types.ObjectId(), role: 'founder', name: 'Founder' };
founder.id = String(founder._id);
const store = { leads: [], events: [], notes: [], followUps: [], payments: [], officeVisits: [] };
const originals = {};
process.env.NODE_ENV = 'test';
process.env.PORT = '9000';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/edufinix_test';
process.env.JWT_ACCESS_SECRET = 'c'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'd'.repeat(48);
const [{ createApp }, { config }, { signAccessToken }] = await Promise.all([
  import('../src/app.js'), import('../src/config/env.js'), import('../src/utils/tokens.js'),
]);

function same(a, b) { return String(a) === String(b); }
function matchValue(actual, expected) {
  if (expected && typeof expected === 'object' && !(expected instanceof RegExp) && !(expected instanceof mongoose.Types.ObjectId) && !(expected instanceof Date)) {
    if ('$ne' in expected && same(actual, expected.$ne)) return false;
    if ('$regex' in expected && !(new RegExp(expected.$regex).test(String(actual || '')))) return false;
    return true;
  }
  if (expected instanceof RegExp) return expected.test(String(actual || ''));
  return same(actual ?? null, expected ?? null);
}
function matches(item, filter = {}) {
  if (filter.$or && !filter.$or.some((entry) => matches(item, entry))) return false;
  return Object.entries(filter).filter(([key]) => key !== '$or').every(([key, expected]) => matchValue(item[key], expected));
}

class Query {
  constructor(get) { this.get = get; this.skipCount = 0; this.limitCount = Infinity; this.sortSpec = null; }
  session() { return this; }
  select() { return this; }
  populate() { return this; }
  lean() { return this; }
  sort(spec) { this.sortSpec = spec; return this; }
  skip(value) { this.skipCount = value; return this; }
  limit(value) { this.limitCount = value; return this; }
  async then(resolve, reject) { try { return resolve(this.value()); } catch (error) { return reject(error); } }
  value() {
    const value = this.get();
    if (!Array.isArray(value)) return value;
    let items = [...value];
    if (this.sortSpec) {
      const [[key, direction]] = Object.entries(this.sortSpec);
      items.sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * direction);
    }
    return items.slice(this.skipCount, this.skipCount + this.limitCount);
  }
}

function setModelMock(model, name, fn) {
  originals[`${name}.${model.modelName}`] = model[name];
  model[name] = fn;
}

async function invokeApp(app, { method = 'GET', path, token, headers = {} }) {
  const req = Readable.from([]);
  const socket = { remoteAddress: '127.0.0.1' };
  Object.assign(req, { url: path, originalUrl: path, method, headers: { host: 'localhost', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, socket, connection: socket });
  Object.setPrototypeOf(req, app.request);
  const res = {
    statusCode: 200, headers: {}, writableEnded: false, headersSent: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    removeHeader(name) { delete this.headers[name.toLowerCase()]; },
    end(body) { this.body = body?.toString() || ''; this.writableEnded = true; this.headersSent = true; this.finished = true; return this; },
  };
  Object.setPrototypeOf(res, app.response);
  await new Promise((resolve, reject) => {
    res.end = (body) => { res.body = body?.toString() || ''; res.writableEnded = true; res.headersSent = true; res.finished = true; resolve(); return res; };
    try { app(req, res); } catch (error) { reject(error); }
    setTimeout(() => { if (!res.finished) reject(new Error(`No response for ${method} ${path}`)); }, 100);
  });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null, headers: res.headers };
}

beforeEach(() => {
  store.leads = []; store.events = []; store.notes = []; store.followUps = [];
  originals.startSession = mongoose.startSession;
  mongoose.startSession = async () => ({ withTransaction: async (callback) => callback(), endSession: async () => { } });
  originals['Lead.save'] = Lead.prototype.save;
  originals['Lead.populate'] = Lead.prototype.populate;
  Lead.prototype.populate = async function populateLead() { return this; };
  Lead.prototype.save = async function saveLead() {
    this.updatedAt = new Date(); this.createdAt ||= new Date();
    const index = store.leads.findIndex((item) => same(item._id, this._id));
    if (index < 0) store.leads.push(this); else store.leads[index] = this;
    return this;
  };
  originals['FollowUp.save'] = FollowUp.prototype.save;
  FollowUp.prototype.save = async function saveFollowUp() {
    this.updatedAt = new Date(); this.createdAt ||= new Date();
    const index = store.followUps.findIndex((item) => same(item._id, this._id));
    if (index < 0) store.followUps.push(this); else store.followUps[index] = this;
    return this;
  };
  setModelMock(Lead, 'find', (filter) => new Query(() => store.leads.filter((item) => matches(item, filter))));
  setModelMock(Lead, 'findOne', (filter) => new Query(() => store.leads.find((item) => matches(item, filter)) || null));
  setModelMock(Lead, 'countDocuments', async (filter) => store.leads.filter((item) => matches(item, filter)).length);
  setModelMock(LeadEvent, 'create', async (docs) => {
    const items = (Array.isArray(docs) ? docs : [docs]).map((doc) => ({ _id: new mongoose.Types.ObjectId(), timestamp: new Date(), ...doc }));
    store.events.push(...items); return items;
  });
  setModelMock(LeadEvent, 'find', (filter) => new Query(() => store.events.filter((item) => matches(item, filter))));
  setModelMock(LeadEvent, 'findOne', (filter) => new Query(() => store.events.find((item) => matches(item, filter)) || null));
  setModelMock(LeadEvent, 'countDocuments', async (filter) => store.events.filter((item) => matches(item, filter)).length);
  setModelMock(LeadNote, 'create', async (docs) => {
    const items = (Array.isArray(docs) ? docs : [docs]).map((doc) => ({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...doc }));
    store.notes.push(...items); return items;
  });
  setModelMock(LeadNote, 'find', (filter) => new Query(() => store.notes.filter((item) => matches(item, filter))));
  setModelMock(LeadNote, 'countDocuments', async (filter) => store.notes.filter((item) => matches(item, filter)).length);
  setModelMock(FollowUp, 'create', async (docs) => {
    const items = (Array.isArray(docs) ? docs : [docs]).map((doc) => new FollowUp({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...doc }));
    store.followUps.push(...items); return items;
  });
  setModelMock(FollowUp, 'find', (filter) => new Query(() => store.followUps.filter((item) => matches(item, filter))));
  setModelMock(FollowUp, 'findOne', (filter) => new Query(() => store.followUps.find((item) => matches(item, filter)) || null));
  setModelMock(FollowUp, 'countDocuments', (filter) => new Query(() => store.followUps.filter((item) => matches(item, filter)).length));
  setModelMock(FollowUp, 'updateMany', async (filter, update) => {
    const items = store.followUps.filter((item) => matches(item, filter));
    for (const item of items) Object.assign(item, update.$set);
    return { modifiedCount: items.length };
  });
  setModelMock(User, 'findOne', (filter) => new Query(() => {
    const users = [salespersonA, salespersonB, admin, founder];
    return users.find((item) => matches({ ...item, active: true }, filter)) || null;
  }));
  originals['Payment.save'] = Payment.prototype.save;
  Payment.prototype.save = async function savePayment() {
    this.updatedAt = new Date(); this.createdAt ||= new Date();
    const index = store.payments.findIndex((item) => same(item._id, this._id));
    if (index < 0) store.payments.push(this); else store.payments[index] = this;
    return this;
  };
  originals['OfficeVisit.save'] = OfficeVisit.prototype.save;
  OfficeVisit.prototype.save = async function saveVisit() {
    this.updatedAt = new Date(); this.createdAt ||= new Date();
    const index = store.officeVisits.findIndex((item) => same(item._id, this._id));
    if (index < 0) store.officeVisits.push(this); else store.officeVisits[index] = this;
    return this;
  };
  setModelMock(Payment, 'create', async (docs) => {
    const items = (Array.isArray(docs) ? docs : [docs]).map((doc) => new Payment({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...doc }));
    store.payments.push(...items); return items;
  });
  setModelMock(Payment, 'countDocuments', (filter) => new Query(() => store.payments.filter((item) => matches(item, filter)).length));
  setModelMock(Payment, 'find', (filter) => new Query(() => store.payments.filter((item) => matches(item, filter))));
  setModelMock(Payment, 'findOne', (filter) => new Query(() => store.payments.find((item) => matches(item, filter)) || null));

  setModelMock(OfficeVisit, 'create', async (docs) => {
    const items = (Array.isArray(docs) ? docs : [docs]).map((doc) => new OfficeVisit({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(), status: 'PLANNED', ...doc }));
    store.officeVisits.push(...items); return items;
  });
  setModelMock(OfficeVisit, 'countDocuments', (filter) => new Query(() => store.officeVisits.filter((item) => matches(item, filter)).length));
  setModelMock(OfficeVisit, 'find', (filter) => new Query(() => store.officeVisits.filter((item) => matches(item, filter))));
  setModelMock(OfficeVisit, 'findOne', (filter) => new Query(() => store.officeVisits.find((item) => matches(item, filter)) || null));
  setModelMock(OfficeVisit, 'updateMany', async (filter, update) => {
    const items = store.officeVisits.filter((item) => matches(item, filter));
    for (const item of items) Object.assign(item, update.$set);
    return { modifiedCount: items.length };
  });
});

afterEach(() => {
  mongoose.startSession = originals.startSession;
  Lead.prototype.save = originals['Lead.save'];
  Lead.prototype.populate = originals['Lead.populate'];
  FollowUp.prototype.save = originals['FollowUp.save'];
  Payment.prototype.save = originals['Payment.save'];
  OfficeVisit.prototype.save = originals['OfficeVisit.save'];
  for (const [key, original] of Object.entries(originals)) {
    const [name, modelName] = key.split('.');
    const model = { Lead, LeadEvent, LeadNote, FollowUp, User, Payment, OfficeVisit }[modelName];
    if (model && name !== 'save' && name !== 'startSession') model[name] = original;
  }
});

const leadInput = (phone, extras = {}) => ({ name: 'Taylor Student', phone, source: 'Website', ...extras });

test('creates leads with readable IDs and an immutable creation event', async () => {
  const lead = await createLead(admin, leadInput('+1 (415) 555-0198'));
  assert.match(lead.leadId, /^EFX-\d{4}-[A-F\d]{8}$/);
  assert.equal(lead.normalizedPhone, '+14155550198');
  assert.equal(store.events[0].eventType, 'LEAD_CREATED');
  assert.equal(String(store.events[0].actorId), admin.id);
  assert.equal(store.events[0].newValue.status, 'NEW');
});

test('detects exact and possible duplicate phones without merging records', async () => {
  const first = await createLead(admin, leadInput('+1 415 555 0198'));
  await assert.rejects(() => createLead(admin, leadInput('+14155550198')), (error) => error.code === 'DUPLICATE_LEAD' && error.details.duplicates[0].duplicateType === 'exact');
  const explicitlyConfirmed = await createLead(admin, leadInput('+14155550198', { confirmDuplicate: true }));
  assert.notEqual(first.leadId, explicitlyConfirmed.leadId);
  await assert.rejects(() => createLead(admin, leadInput('+44 415 555 0198')), (error) => error.code === 'DUPLICATE_LEAD' && error.details.duplicates.some((item) => item.duplicateType === 'possible'));
  const possible = await createLead(admin, leadInput('+44 415 555 0198', { confirmDuplicate: true }));
  assert.equal(possible.status, 'NEW');
  assert.equal(store.leads.length, 3);
  assert.equal(store.events.length, 3);
});

test('enforces role permissions and salesperson lead scope', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  await assert.rejects(() => createLead(founder, leadInput('+1 202 555 0134')), (error) => error.status === 403);
  assert.equal((await getLead(salespersonA, lead.leadId)).leadId, lead.leadId);
  await assert.rejects(() => getLead(salespersonB, lead.leadId), (error) => error.status === 404);
  await assert.rejects(() => changeLeadStatus(founder, lead.leadId, 'CONTACTED'), (error) => error.status === 403);
});

test('salesperson lead listing is scoped server-side despite owner filter and search; Admin listing remains global', async () => {
  const own = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  await createLead(admin, leadInput('+1 202 555 0134', { assignedTo: salespersonB.id }));
  const scoped = await listLeads(salespersonA, { assignedTo: salespersonB.id, q: 'Taylor', page: '1', limit: '20' });
  assert.equal(scoped.pagination.total, 1);
  assert.equal(String(scoped.items[0]._id), String(own._id));
  const all = await listLeads(admin, { q: 'Taylor', page: '1', limit: '20' });
  assert.equal(all.pagination.total, 2);
});

test('salesperson cannot access another owner\'s follow-ups, notes, or event history by direct lead ID', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  await addLeadNote(salespersonA, lead.leadId, 'Private assigned-lead note');
  const followUp = await createLeadFollowUp(salespersonA, lead.leadId, { scheduledAt: new Date(Date.now() + 3_600_000).toISOString(), notes: 'Assigned follow-up' });
  for (const action of [
    () => listLeadEvents(salespersonB, lead.leadId, { page: 1, limit: 20 }),
    () => listLeadFollowUps(salespersonB, lead.leadId, { page: 1, limit: 20 }),
    () => listLeadNotes(salespersonB, lead.leadId, { page: 1, limit: 20 }),
    () => completeFollowUp(salespersonB, String(followUp._id)),
  ]) await assert.rejects(action, (error) => error.status === 404);
  assert.equal((await listLeadEvents(salespersonA, lead.leadId, { page: 1, limit: 20 })).pagination.total, 5);
  assert.equal((await listLeadFollowUps(salespersonA, lead.leadId, { page: 1, limit: 20 })).pagination.total, 1);
  assert.equal((await listLeadNotes(salespersonA, lead.leadId, { page: 1, limit: 20 })).pagination.total, 1);
});

test('lead endpoints reject anonymous requests and deny Founder write access', async () => {
  const app = createApp(config);
  const preflight = await invokeApp(app, { method: 'OPTIONS', path: '/api/v1/leads/lead-1/status', headers: { origin: config.clientOrigin, 'access-control-request-method': 'PATCH', 'access-control-request-headers': 'authorization,content-type,x-edufinix-request' } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers['access-control-allow-methods'], /PATCH/);
  const anonymous = await invokeApp(app, { path: '/api/v1/leads' });
  assert.equal(anonymous.status, 401);
  const founderWrite = await invokeApp(app, { method: 'POST', path: '/api/v1/leads', token: signAccessToken(founder) });
  assert.equal(founderWrite.status, 403);
});

test('salesperson workspace endpoint is unavailable to anonymous, Admin, and Founder principals', async () => {
  const app = createApp(config);
  assert.equal((await invokeApp(app, { path: '/api/v1/workspace/salesperson' })).status, 401);
  assert.equal((await invokeApp(app, { path: '/api/v1/workspace/salesperson', token: signAccessToken(admin) })).status, 403);
  assert.equal((await invokeApp(app, { path: '/api/v1/workspace/salesperson', token: signAccessToken(founder) })).status, 403);
});

test('assigns and reassigns leads while preserving actor-stamped history and transferring pending follow-ups', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  const followUp = await createLeadFollowUp(salespersonA, lead.leadId, { scheduledAt: new Date(Date.now() + 3_600_000).toISOString(), notes: 'Call tomorrow' });
  const result = await assignLead(admin, lead.leadId, salespersonB.id);
  assert.equal(result.transferredFollowUps, 1);
  assert.equal(String(followUp.assignedTo), salespersonB.id);
  assert.ok(store.events.some((item) => item.eventType === 'LEAD_REASSIGNED' && String(item.actorId) === admin.id));
  assert.ok(store.events.some((item) => item.eventType === 'FOLLOWUP_TRANSFERRED'));
  assert.equal(store.events.filter((item) => item.eventType === 'LEAD_REASSIGNED').length, 1);
});

test('first assignment moves NEW to ASSIGNED and records both changes', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198'));
  const result = await assignLead(admin, lead.leadId, salespersonA.id);
  assert.equal(result.lead.status, 'ASSIGNED');
  assert.ok(store.events.some((item) => item.eventType === 'LEAD_ASSIGNED'));
  assert.ok(store.events.some((item) => item.eventType === 'STATUS_CHANGED' && item.previousValue === 'NEW' && item.newValue === 'ASSIGNED'));
});

test('validates status transitions and records every successful status update', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  // Feedback / Remarks is optional for normal status updates
  const noRemarksUpdate = await changeLeadStatus(salespersonA, lead.leadId, 'CONTACTED');
  assert.equal(noRemarksUpdate.lead.status, 'CONTACTED');
  assert.ok(noRemarksUpdate.lead.lastContactedAt instanceof Date);
  assert.equal(store.events.at(-1).eventType, 'STATUS_CHANGED');

  const withRemarks = await changeLeadStatus(salespersonA, lead.leadId, 'INTERESTED', 'Initial discussion went well');
  assert.equal(withRemarks.lead.status, 'INTERESTED');
  assert.equal(store.events.at(-2).eventType, 'STATUS_CHANGED');
  assert.equal(store.events.at(-1).eventType, 'NOTE_ADDED');

  // Direct conversion without advance payment is forbidden
  await assert.rejects(
    () => changeLeadStatus(salespersonA, lead.leadId, 'CONVERTED'),
    (error) => error.code === 'ADVANCE_PAYMENT_REQUIRED'
  );

  await assert.rejects(() => changeLeadStatus(salespersonA, lead.leadId, 'NEW', 'Remarks'), (error) => error.code === 'INVALID_STATUS_TRANSITION');
  const history = await listLeadEvents(salespersonA, lead.leadId, { page: 1, limit: 20 });
  assert.equal(history.pagination.total, 5);
});

test('stores internal notes separately and records note/follow-up completion events', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  await addLeadNote(salespersonA, lead.leadId, 'Discussed course options');
  const founderNotes = await listLeadNotes(founder, lead.leadId, { page: 1, limit: 20 });
  assert.equal(founderNotes.items[0].body, 'Discussed course options');
  const followUp = await createLeadFollowUp(salespersonA, lead.leadId, { scheduledAt: new Date(Date.now() + 3_600_000).toISOString() });
  await completeFollowUp(salespersonA, String(followUp._id));
  assert.equal(store.notes.length, 1);
  assert.equal(store.notes[0].body, 'Discussed course options');
  assert.ok(store.events.some((item) => item.eventType === 'NOTE_ADDED'));
  assert.ok(store.events.some((item) => item.eventType === 'FOLLOWUP_CREATED'));
  assert.ok(store.events.some((item) => item.eventType === 'FOLLOWUP_COMPLETED'));
  assert.equal(followUp.status, 'completed');
  assert.equal(lead.status, 'CONTACTED');
});

test('paginates and filters lead lists and rejects unsafe page sizes', async () => {
  await createLead(admin, leadInput('+1 415 555 0198', { source: 'Referral' }));
  await createLead(admin, leadInput('+1 202 555 0134', { source: 'Website' }));
  await createLead(admin, leadInput('+1 303 555 0100', { source: 'Referral' }));
  const filtered = await listLeads(admin, { q: 'Taylor', source: 'Referral', page: '2', limit: '1' });
  assert.equal(filtered.pagination.total, 2);
  assert.equal(filtered.pagination.pages, 2);
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].source, 'Referral');
  await assert.rejects(() => listLeads(admin, { limit: '101' }), (error) => error.code === 'INVALID_PAGINATION');
  assert.equal(normalizePhone('4155550198'), null);
});

test('call attempts are logged separately from status updates and prevent accidental double-taps', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  const first = await logCallAttempt(salespersonA, lead.leadId, 'Rang twice, no answer');
  assert.equal(first.logged, true);
  assert.ok(first.callAttemptedAt instanceof Date);

  // Second immediate attempt within 15 seconds returns duplicateIgnored
  const second = await logCallAttempt(salespersonA, lead.leadId, 'Repeated tap');
  assert.equal(second.logged, false);
  assert.equal(second.duplicateIgnored, true);

  // Verify stored event and remarks note
  const callEvents = store.events.filter((e) => e.eventType === 'CALL_ATTEMPTED');
  assert.equal(callEvents.length, 1);
  assert.equal(callEvents[0].description, `Call attempted to ${lead.phone}: Rang twice, no answer`);
  assert.ok(store.notes.some((n) => n.body === 'Call Attempt: Rang twice, no answer'));
});

test('supports VISIT_INTERESTED status and valid status transitions', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 0198', { assignedTo: salespersonA.id }));
  const changed = await changeLeadStatus(salespersonA, lead.leadId, 'VISIT_INTERESTED', 'Customer wants campus visit this Saturday');
  assert.equal(changed.lead.status, 'VISIT_INTERESTED');
  assert.ok(changed.lead.lastContactedAt instanceof Date);
  assert.ok(store.events.some((e) => e.eventType === 'STATUS_CHANGED' && e.newValue === 'VISIT_INTERESTED'));
});

test('LeadEvent.create and Model.create pass ordered: true with session when inserting multiple documents', async () => {
  let capturedOptions = null;
  const originalCreate = LeadEvent.create;
  LeadEvent.create = async (docs, options) => {
    capturedOptions = options;
    return originalCreate.call(LeadEvent, docs, options);
  };
  try {
    const lead = await createLead(admin, leadInput('+1 415 555 0199', { assignedTo: salespersonA.id }));
    assert.ok(capturedOptions, 'LeadEvent.create should receive options');
    assert.equal(capturedOptions.ordered, true, 'ordered must be true when calling create with session');
    assert.ok(capturedOptions.session, 'session must be present');
  } finally {
    LeadEvent.create = originalCreate;
  }
});

test('assignLeadsBatch assigns multiple leads, transfers follow-ups, and records events', async () => {
  const lead1 = await createLead(admin, leadInput('+1 415 555 1111'));
  const lead2 = await createLead(admin, leadInput('+1 415 555 2222', { assignedTo: salespersonA.id }));
  const followUp = await createLeadFollowUp(salespersonA, lead2.leadId, { scheduledAt: new Date(Date.now() + 3_600_000).toISOString(), notes: 'Transfer test' });

  // Batch assign both to salespersonB
  const result = await assignLeadsBatch(admin, [lead1.leadId, lead2.leadId], salespersonB.id);
  assert.equal(result.count, 2);
  assert.equal(result.assignee.name, 'Blair');
  assert.equal(String(lead1.assignedTo), salespersonB.id);
  assert.equal(String(lead2.assignedTo), salespersonB.id);
  assert.equal(String(followUp.assignedTo), salespersonB.id);

  // Assert RBAC: Salesperson and Founder cannot batch assign
  await assert.rejects(() => assignLeadsBatch(salespersonA, [lead1.leadId], salespersonB.id), (err) => err.status === 403);
  await assert.rejects(() => assignLeadsBatch(founder, [lead1.leadId], salespersonB.id), (err) => err.status === 403);

  // Assert validation: Inactive staff cannot be assigned
  await assert.rejects(() => assignLeadsBatch(admin, [lead1.leadId], new mongoose.Types.ObjectId()), (err) => err.status === 400);

  // Assert terminal lead cannot be assigned
  lead1.status = 'CONVERTED';
  await assert.rejects(() => assignLeadsBatch(admin, [lead1.leadId], salespersonA.id), (err) => err.status === 400 && err.code === 'TERMINAL_LEAD');
});

test('unassignLeadsBatch unassigns leads and reverts ASSIGNED status to NEW', async () => {
  const lead1 = await createLead(admin, leadInput('+1 415 555 3333', { assignedTo: salespersonA.id }));
  assert.equal(lead1.status, 'ASSIGNED');
  assert.equal(String(lead1.assignedTo), salespersonA.id);

  const unassignResult = await unassignLeadsBatch(admin, [lead1.leadId]);
  assert.equal(unassignResult.count, 1);
  assert.equal(lead1.assignedTo, null);
  assert.equal(lead1.status, 'NEW');

  // Verify stored events
  assert.ok(store.events.some((e) => e.eventType === 'LEAD_UPDATED' && e.description.includes('Unassigned lead')));
  assert.ok(store.events.some((e) => e.eventType === 'STATUS_CHANGED' && e.previousValue === 'ASSIGNED' && e.newValue === 'NEW'));

  // Salesperson and Founder cannot unassign
  await assert.rejects(() => unassignLeadsBatch(salespersonA, [lead1.leadId]), (err) => err.status === 403);
  await assert.rejects(() => unassignLeadsBatch(founder, [lead1.leadId]), (err) => err.status === 403);
});

test('office visit tracking: schedule, confirm, reschedule, complete, and history', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 4444', { assignedTo: salespersonA.id }));

  // 1. Schedule visit
  const visit = await scheduleOfficeVisit(salespersonA, lead.leadId, {
    visitDate: new Date('2026-12-01T10:00:00.000Z').toISOString(),
    remarks: 'Parent accompanying',
  });
  assert.equal(visit.status, 'PLANNED');
  assert.equal(String(visit.assignedTo), salespersonA.id);

  // 2. Confirm visit
  const confirmed = await updateOfficeVisit(salespersonA, visit._id, { status: 'CONFIRMED' });
  assert.equal(confirmed.status, 'CONFIRMED');

  // 3. Reschedule visit
  const rescheduled = await updateOfficeVisit(salespersonA, visit._id, {
    rescheduledDate: new Date('2026-12-03T11:00:00.000Z').toISOString(),
    remarks: 'Candidate requested postponement',
  });
  assert.equal(rescheduled.status, 'RESCHEDULED');

  // 4. Complete visit with outcome
  const completed = await updateOfficeVisit(salespersonA, visit._id, {
    status: 'COMPLETED',
    outcome: 'Campus visit successful. Advance planned.',
  });
  assert.equal(completed.status, 'COMPLETED');
  assert.ok(completed.completedAt instanceof Date);

  // Lead remains in non-converted status; visit does not convert lead
  assert.notEqual(lead.status, 'CONVERTED');

  // Verify listLeadOfficeVisits
  const visitList = await listLeadOfficeVisits(salespersonA, lead.leadId);
  assert.equal(visitList.items.length, 1);
  assert.equal(visitList.items[0].status, 'COMPLETED');
});

test('advance payment and lead closure: required amount/date, duplicate guard, closes lead', async () => {
  const lead = await createLead(admin, leadInput('+1 415 555 5555', { assignedTo: salespersonA.id }));
  assert.equal(lead.status, 'ASSIGNED');

  // Invalid amounts rejected
  await assert.rejects(
    () => recordAdvancePayment(salespersonA, lead.leadId, { amount: 0, paymentDate: '2026-11-28' }),
    (err) => err.status === 400
  );

  // Valid advance payment
  const result = await recordAdvancePayment(salespersonA, lead.leadId, {
    amount: 15000,
    paymentDate: '2026-11-28',
    reference: 'TXN-ACCEPTANCE-123',
    remarks: 'Seat reservation advance',
  });
  assert.equal(result.payment.amount, 15000);
  assert.equal(result.payment.reference, 'TXN-ACCEPTANCE-123');

  // Lead is closed/converted
  assert.equal(lead.status, 'CONVERTED');

  // Duplicate submission within 15 seconds is rejected
  await assert.rejects(
    () => recordAdvancePayment(salespersonA, lead.leadId, { amount: 15000, paymentDate: '2026-11-28' }),
    (err) => err.status === 409 && err.code === 'DUPLICATE_PAYMENT'
  );

  // Payment record is listed
  const paymentList = await listLeadPayments(admin, lead.leadId);
  assert.equal(paymentList.items.length, 1);
  assert.equal(paymentList.items[0].amount, 15000);
});

test('createLead allows email and source to be optional while still validating email format when provided', async () => {
  const originalFind = Lead.find;
  const originalSave = Lead.prototype.save;
  const originalEventCreate = LeadEvent.create;
  Lead.find = () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) });
  Lead.prototype.save = async function save() { return this; };
  LeadEvent.create = async (docs) => docs;

  const admin = { _id: new mongoose.Types.ObjectId(), id: 'admin1', role: 'admin', name: 'Admin' };
  try {
    const bothOmitted = await createLead(admin, { name: 'Riya', phone: '+91 9876543210' });
    assert.equal(bothOmitted.email, null);
    assert.equal(bothOmitted.source, null);
    assert.ok(bothOmitted.leadId.startsWith('EFX-'));

    const emailOmitted = await createLead(admin, { name: 'Riya', phone: '+91 9876543210', source: 'Walk-in' });
    assert.equal(emailOmitted.email, null);
    assert.equal(emailOmitted.source, 'Walk-in');

    const sourceOmitted = await createLead(admin, { name: 'Riya', phone: '+91 9876543210', email: 'riya@example.com' });
    assert.equal(sourceOmitted.email, 'riya@example.com');
    assert.equal(sourceOmitted.source, null);

    await assert.rejects(
      () => createLead(admin, { name: 'Riya', phone: '+91 9876543210', email: 'not-an-email' }),
      (err) => err.code === 'INVALID_EMAIL',
    );
  } finally {
    Lead.find = originalFind;
    Lead.prototype.save = originalSave;
    LeadEvent.create = originalEventCreate;
  }
});

test('createLead requires only name and allows phone, email, and source to be omitted', async () => {
  const originalFind = Lead.find;
  const originalSave = Lead.prototype.save;
  const originalEventCreate = LeadEvent.create;
  Lead.find = () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) });
  Lead.prototype.save = async function save() { return this; };
  LeadEvent.create = async (docs) => docs;

  const admin = { _id: new mongoose.Types.ObjectId(), id: 'admin1', role: 'admin', name: 'Admin' };
  try {
    const nameOnly = await createLead(admin, { name: '  Priya Sharma  ' });
    assert.equal(nameOnly.name, 'Priya Sharma');
    assert.equal(nameOnly.phone, null);
    assert.equal(nameOnly.normalizedPhone, null);
    assert.equal(nameOnly.email, null);
    assert.equal(nameOnly.source, null);

    await assert.rejects(() => createLead(admin, { name: '   ' }), (err) => err.status === 400);
    await assert.rejects(() => createLead(admin, {}), (err) => err.status === 400);
  } finally {
    Lead.find = originalFind;
    Lead.prototype.save = originalSave;
    LeadEvent.create = originalEventCreate;
  }
});
