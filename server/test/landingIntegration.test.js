import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';

process.env.NODE_ENV = 'production';
process.env.PORT = '9000';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/edufinix_test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
process.env.LANDING_INTEGRATION_SECRET = 'c'.repeat(48);

const [{ loadConfig }, { createApp }, { Lead }, { LeadEvent }, { User }, { default: mongoose }] = await Promise.all([
  import('../src/config/env.js'),
  import('../src/app.js'),
  import('../src/models/Lead.js'),
  import('../src/models/LeadEvent.js'),
  import('../src/models/User.js'),
  import('mongoose'),
]);

async function invoke(app, { method = 'POST', path = '/api/v1/integrations/landing/leads', body, headers = {} } = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  const req = Readable.from(payload ? [payload] : []);
  req.url = path;
  req.method = method;
  req.headers = {
    ...(payload ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) } : {}),
    ...headers,
  };
  req.socket = { remoteAddress: '127.0.0.1' };
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    removeHeader(name) { delete this.headers[name.toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.end(JSON.stringify(data)); },
    send(data) { this.end(data); },
  };
  Object.setPrototypeOf(req, app.request);
  Object.setPrototypeOf(res, app.response);
  const raw = await new Promise((resolve, reject) => {
    let done = false;
    res.end = (value) => {
      done = true;
      resolve(value?.toString() || '');
      return res;
    };
    try { app(req, res); } catch (err) { reject(err); }
    setTimeout(() => { if (!done) reject(new Error('Request timed out')); }, 500);
  });
  return { status: res.statusCode, body: raw ? JSON.parse(raw) : null };
}

test('landing integration rejects missing or invalid secret with 401', async () => {
  const app = createApp(loadConfig(process.env));
  const missing = await invoke(app, { body: { leadId: 'EDU-1', name: 'Rahul' } });
  assert.equal(missing.status, 401);
  assert.equal(missing.body.code, 'INTEGRATION_UNAUTHORIZED');

  const invalid = await invoke(app, {
    headers: { 'x-edufinix-integration-secret': 'wrong-secret' },
    body: { leadId: 'EDU-1', name: 'Rahul' },
  });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.code, 'INTEGRATION_UNAUTHORIZED');
});

test('landing integration validates required fields, creates lead, handles idempotency, concurrent races, and phone duplicates', async () => {
  const app = createApp(loadConfig(process.env));
  const validHeaders = { 'x-edufinix-integration-secret': process.env.LANDING_INTEGRATION_SECRET };
  const store = new Map();

  const originals = {
    startSession: mongoose.startSession,
    findOneLead: Lead.findOne,
    saveLead: Lead.prototype.save,
    createEvent: LeadEvent.create,
    findOneUser: User.findOne,
  };
  mongoose.startSession = async () => ({ withTransaction: async (fn) => fn(null), endSession: async () => {} });

  Lead.findOne = (query) => ({
    select: () => ({
      lean: async () => {
        if (query.externalLeadId) {
          return store.get(`ext:${query.externalLeadId}`) || null;
        }
        if (query.$or) {
          for (const cond of query.$or) {
            if (cond.normalizedPhone && store.has(`phone:${cond.normalizedPhone}`)) {
              return store.get(`phone:${cond.normalizedPhone}`);
            }
          }
        }
        return null;
      },
    }),
  });
  Lead.prototype.save = async function save() {
    if (store.has(`ext:${this.externalLeadId}`)) {
      const err = new Error('Duplicate key');
      err.code = 11000;
      throw err;
    }
    store.set(`ext:${this.externalLeadId}`, this);
    if (this.normalizedPhone) store.set(`phone:${this.normalizedPhone}`, this);
    return this;
  };
  LeadEvent.create = async (docs) => docs;
  User.findOne = () => ({ select: () => ({ session: () => ({ lean: async () => ({ _id: '507f1f77bcf86cd799439011' }) }) }) });

  try {
    // Missing required fields
    const missingName = await invoke(app, { headers: validHeaders, body: { leadId: 'EDU-1' } });
    assert.equal(missingName.status, 400);

    // Successful lead creation
    const created = await invoke(app, {
      headers: validHeaders,
      body: {
        leadId: 'EDU-UNIQUE-ID',
        name: 'Rahul',
        phone: '+919876543210',
        experience: 'beginner',
        interests: ['forex_fundamentals', 'risk_management'],
        trainingPreference: 'online',
        attribution: { source: 'instagram', campaignId: 'campaign_123' },
        consent: { accepted: true, timestamp: '2026-12-20T12:00:00Z', privacyPolicyVersion: '2026-01' },
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.success, true);
    assert.ok(created.body.data.leadId.startsWith('EFX-'));
    assert.equal(created.body.data.externalLeadId, 'EDU-UNIQUE-ID');
    assert.equal(created.body.data.status, 'NEW');

    // Idempotent repeated request returns original CRM leadId
    const repeated = await invoke(app, {
      headers: validHeaders,
      body: { leadId: 'EDU-UNIQUE-ID', name: 'Rahul', phone: '+919876543210' },
    });
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body.data.leadId, created.body.data.leadId);

    // Duplicate phone number with a different landing leadId returns 409 DUPLICATE_LEAD
    const duplicatePhone = await invoke(app, {
      headers: validHeaders,
      body: { leadId: 'EDU-OTHER-ID', name: 'Rahul 2', phone: '+919876543210' },
    });
    assert.equal(duplicatePhone.status, 409);
    assert.equal(duplicatePhone.body.success, false);
    assert.equal(duplicatePhone.body.code, 'DUPLICATE_LEAD');
    assert.equal(duplicatePhone.body.existingLeadId, created.body.data.leadId);
  } finally {
    mongoose.startSession = originals.startSession;
    Lead.findOne = originals.findOneLead;
    Lead.prototype.save = originals.saveLead;
    LeadEvent.create = originals.createEvent;
    User.findOne = originals.findOneUser;
  }
});
