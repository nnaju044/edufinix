import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { Lead } from '../src/models/Lead.js';
import { LeadEvent } from '../src/models/LeadEvent.js';
import { FollowUp } from '../src/models/FollowUp.js';
import { User } from '../src/models/User.js';
import { Payment } from '../src/models/Payment.js';
import { OfficeVisit } from '../src/models/OfficeVisit.js';
import {
  conversionRate, getAnalyticsDashboard, pipelineCurrentHealth, pipelineHistoricalLeakage,
  pipelineHistoricalPerformance, pipelineOverview, pipelineCallAttempts, resolveAnalyticsRange,
} from '../src/services/analyticsService.js';

process.env.NODE_ENV = 'test';
process.env.PORT = '9000';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/edufinix_test';
process.env.JWT_ACCESS_SECRET = 'c'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'd'.repeat(48);
const [{ createApp }, { config }, { signAccessToken, verifyAccessToken }] = await Promise.all([
  import('../src/app.js'), import('../src/config/env.js'), import('../src/utils/tokens.js'),
]);

const admin = { _id: new mongoose.Types.ObjectId(), id: null, role: 'admin', name: 'Admin', active: true };
const founder = { _id: new mongoose.Types.ObjectId(), id: null, role: 'founder', name: 'Founder', active: true };
const salesperson = { _id: new mongoose.Types.ObjectId(), id: null, role: 'salesperson', name: 'Salesperson', active: true };
for (const user of [admin, founder, salesperson]) user.id = String(user._id);

function invokeApp(app, { path, token }) {
  const req = Readable.from([]);
  const socket = { remoteAddress: '127.0.0.1' };
  Object.assign(req, { url: path, originalUrl: path, method: 'GET', headers: { host: 'localhost', ...(token ? { authorization: `Bearer ${token}` } : {}) }, socket, connection: socket });
  Object.setPrototypeOf(req, app.request);
  const res = { statusCode: 200, headers: {}, writableEnded: false, headersSent: false, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, getHeader(name) { return this.headers[name.toLowerCase()]; }, removeHeader(name) { delete this.headers[name.toLowerCase()]; } };
  Object.setPrototypeOf(res, app.response);
  return new Promise((resolve, reject) => {
    res.end = (body) => { res.body = body?.toString() || ''; res.writableEnded = true; res.headersSent = true; res.finished = true; resolve({ status: res.statusCode, body: res.body ? JSON.parse(res.body) : null }); return res; };
    try { app(req, res); } catch (error) { reject(error); }
    setTimeout(() => { if (!res.finished) reject(new Error(`No response for ${req.url}`)); }, 100);
  });
}

test('date presets and custom ranges use Asia/Kolkata half-open day boundaries', () => {
  const now = new Date('2026-11-26T12:00:00.000Z');
  const today = resolveAnalyticsRange({ period: 'today' }, now);
  assert.equal(today.start.toISOString(), '2026-11-25T18:30:00.000Z');
  assert.equal(today.end.toISOString(), '2026-11-26T18:30:00.000Z');
  const seven = resolveAnalyticsRange({ period: '7d' }, now);
  assert.equal(seven.from, '2026-11-20');
  assert.equal(seven.to, '2026-11-26');
  assert.equal(seven.start.toISOString(), '2026-11-19T18:30:00.000Z');
  const custom = resolveAnalyticsRange({ period: 'custom', startDate: '2026-03-01', endDate: '2026-03-03' }, now);
  assert.equal(custom.start.toISOString(), '2026-02-28T18:30:00.000Z');
  assert.equal(custom.end.toISOString(), '2026-03-03T18:30:00.000Z');
  assert.throws(() => resolveAnalyticsRange({ period: 'custom', startDate: '2026-02-31', endDate: '2026-03-03' }, now), (error) => error.code === 'INVALID_DATE_RANGE');
  assert.throws(() => resolveAnalyticsRange({ period: 'custom', startDate: '2025-01-01', endDate: '2026-12-31' }, now), (error) => error.code === 'DATE_RANGE_TOO_LARGE');
});

test('conversion yield exposes its defined same-period denominator and handles zero denominator', () => {
  assert.equal(conversionRate(3, 6), 0.5);
  assert.equal(conversionRate(0, 0), null);
});

test('current snapshots exclude archived leads and count each lead once', () => {
  const { start, end, todayStart, todayEnd, inactivityCutoff } = resolveAnalyticsRange({ period: '7d' }, new Date('2026-11-26T12:00:00.000Z'));
  const overview = pipelineOverview(start, end);
  assert.deepEqual(overview[0].$match, { isArchived: false });
  assert.deepEqual(overview[1].$facet.assigned[0].$match, { assignedTo: { $ne: null } });
  const health = pipelineCurrentHealth(todayStart, todayEnd, inactivityCutoff);
  assert.deepEqual(health[0].$match, { isArchived: false });
  assert.ok(health[4].$facet.organization[0].$group);
  assert.ok(health[4].$facet.byOwner[1].$group);
});

test('historical salesperson activity resolves owner at event time and deduplicates by lead', () => {
  const { start, end } = resolveAnalyticsRange({ period: '7d' }, new Date('2026-11-26T12:00:00.000Z'));
  const performance = pipelineHistoricalPerformance(start, end);
  const ownerLookup = performance.find((stage) => stage.$lookup)?.$lookup;
  assert.ok(ownerLookup);
  assert.ok(ownerLookup.pipeline[0].$match.$expr.$and.some((condition) => condition.$lte?.[0] === '$timestamp' && condition.$lte?.[1] === '$$eventAt'));
  assert.deepEqual(performance[4].$group._id, { owner: '$historicalOwner', lead: '$leadId' });
  const leakage = pipelineHistoricalLeakage(start, end);
  assert.deepEqual(leakage[1].$group._id, { status: '$newValue', leadId: '$leadId' });
});

test('analytics endpoint is Founder/Admin only and returns valid zeros for an empty lead dataset', async () => {
  const originals = {
    leadAggregate: Lead.aggregate,
    eventAggregate: LeadEvent.aggregate,
    followUpAggregate: FollowUp.aggregate,
    userFind: User.find,
    userFindOne: User.findOne,
    paymentAggregate: Payment.aggregate,
    officeVisitAggregate: OfficeVisit.aggregate,
  };
  Lead.aggregate = async (pipeline) => pipeline.length === 2
    ? [{ total: [], byStatus: [], created: [], assigned: [], unassigned: [], converted: [], notInterested: [], invalid: [], newOrAssignedWithoutContact: [] }]
    : [{ organization: [], byOwner: [] }];
  LeadEvent.aggregate = async () => [];
  FollowUp.aggregate = async () => [];
  Payment.aggregate = async () => [];
  OfficeVisit.aggregate = async () => [];
  User.find = () => ({ select() { return this; }, sort() { return this; }, lean: async () => [] });
  User.findOne = (filter) => {
    const user = [admin, founder, salesperson].find((candidate) => String(candidate._id) === String(filter._id));
    assert.ok(user, `test auth user lookup failed for ${String(filter._id)}`);
    assert.ok(['admin', 'founder', 'salesperson'].includes(user.role));
    return { select() { return this; }, then(resolve, reject) { return Promise.resolve(user || null).then(resolve, reject); } };
  };
  try {
    const app = createApp(config);
    assert.equal((await invokeApp(app, { path: '/api/v1/analytics/overview' })).status, 401);
    const denied = await invokeApp(app, { path: '/api/v1/analytics/overview', token: signAccessToken(salesperson) });
    assert.equal(denied.status, 403);
    assert.equal(verifyAccessToken(signAccessToken(founder)).role, 'founder');
    assert.equal(founder.role, 'founder');
    for (const user of [admin, founder]) {
      const response = await invokeApp(app, { path: '/api/v1/analytics/overview?period=today', token: signAccessToken(user) });
      assert.equal(response.status, 200, `${user.role} response: ${JSON.stringify(response.body)}`);
      assert.equal(response.body.pipeline.totalActiveLeads, 0);
      assert.equal(response.body.pipeline.byStatus.NEW, 0);
      assert.equal(response.body.followUpHealth.leadsWithNoScheduledFollowUp, 0);
      assert.deepEqual(response.body.salespeople, []);
      assert.equal(JSON.stringify(response.body).includes('phone'), false);
    }
  } finally {
    Lead.aggregate = originals.leadAggregate;
    LeadEvent.aggregate = originals.eventAggregate;
    FollowUp.aggregate = originals.followUpAggregate;
    User.find = originals.userFind;
    User.findOne = originals.userFindOne;
    Payment.aggregate = originals.paymentAggregate;
    OfficeVisit.aggregate = originals.officeVisitAggregate;
  }
});

test('Admin-only import guards do not block authenticated salesperson workspace requests', async () => {
  const originals = {
    leadFind: Lead.find,
    leadAggregate: Lead.aggregate,
    leadCount: Lead.countDocuments,
    eventAggregate: LeadEvent.aggregate,
    eventCount: LeadEvent.countDocuments,
    followUpAggregate: FollowUp.aggregate,
    userFindOne: User.findOne,
    officeVisitAggregate: OfficeVisit.aggregate,
  };
  Lead.find = () => ({ sort() { return this; }, limit() { return this; }, lean: async () => [] });
  Lead.aggregate = async () => [{}];
  Lead.countDocuments = async () => 0;
  LeadEvent.aggregate = async () => [];
  LeadEvent.countDocuments = async () => 0;
  FollowUp.aggregate = async () => [{}];
  OfficeVisit.aggregate = async () => [{}];
  User.findOne = (filter) => {
    const user = [admin, founder, salesperson].find((candidate) => String(candidate._id) === String(filter._id));
    return { select() { return this; }, then(resolve, reject) { return Promise.resolve(user || null).then(resolve, reject); } };
  };
  try {
    const app = createApp(config);
    const response = await invokeApp(app, { path: '/api/v1/workspace/salesperson', token: signAccessToken(salesperson) });
    assert.equal(response.status, 200);
  } finally {
    Lead.find = originals.leadFind;
    Lead.aggregate = originals.leadAggregate;
    Lead.countDocuments = originals.leadCount;
    LeadEvent.aggregate = originals.eventAggregate;
    LeadEvent.countDocuments = originals.eventCount;
    FollowUp.aggregate = originals.followUpAggregate;
    User.findOne = originals.userFindOne;
    OfficeVisit.aggregate = originals.officeVisitAggregate;
  }
});

test('leaderboard metric definitions and deduplication pipelines handle call attempts and status outcomes', () => {
  const { start, end } = resolveAnalyticsRange({ period: '7d' }, new Date('2026-11-26T12:00:00.000Z'));
  const performanceStages = pipelineHistoricalPerformance(start, end);

  // Group by owner and lead to deduplicate multiple status changes to the same lead
  const leadDedupeGroup = performanceStages.find(
    (stage) => stage.$group && stage.$group._id?.owner && stage.$group._id?.lead
  );
  assert.ok(leadDedupeGroup, 'Historical performance must group by {owner, lead} to deduplicate repeat transitions');
  assert.ok(leadDedupeGroup.$group.interested, 'Must track distinct interested leads');
  assert.ok(leadDedupeGroup.$group.visitInterested, 'Must track distinct visit-interested leads');
  assert.ok(leadDedupeGroup.$group.converted, 'Must track distinct converted leads');

  // Second group aggregates per salesperson
  const ownerRollupGroup = performanceStages.find(
    (stage) => stage.$group && stage.$group._id === '$_id.owner'
  );
  assert.ok(ownerRollupGroup, 'Historical performance must roll up deduplicated counts by owner');

  // Verify call attempts pipeline counts valid logged call attempts per actor
  const callStages = pipelineCallAttempts(start, end);
  assert.deepEqual(callStages[0].$match, { eventType: 'CALL_ATTEMPTED', timestamp: { $gte: start, $lt: end } });
  assert.deepEqual(callStages[1].$group, { _id: '$actorId', callAttemptsDuringPeriod: { $sum: 1 } });
});

