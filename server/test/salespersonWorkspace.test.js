import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { getZonedDayRange, classifyPendingFollowUp } from '../src/utils/zonedTime.js';
import {
  buildStatusActivityPipeline, followUpBucketPipeline, getSalespersonWorkspace,
  priorityPipelines, recentAssignmentPipeline,
} from '../src/services/salespersonWorkspaceService.js';

test('Asia/Kolkata reporting day uses local midnight with an exclusive next-day boundary', () => {
  const { start, end } = getZonedDayRange(new Date('2026-11-26T12:00:00.000Z'));
  assert.equal(start.toISOString(), '2026-11-25T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-11-26T18:30:00.000Z');
});

test('follow-up classification separates overdue, due today, and upcoming at IST boundaries', () => {
  const range = getZonedDayRange(new Date('2026-11-26T12:00:00.000Z'));
  assert.equal(classifyPendingFollowUp('2026-11-25T18:29:59.999Z', range), 'overdue');
  assert.equal(classifyPendingFollowUp(range.start, range), 'dueToday');
  assert.equal(classifyPendingFollowUp(new Date(range.end.getTime() - 1), range), 'dueToday');
  assert.equal(classifyPendingFollowUp(range.end, range), 'upcoming');
});

test('workspace rejects non-salesperson roles before running data queries', async () => {
  await assert.rejects(() => getSalespersonWorkspace({ _id: new mongoose.Types.ObjectId(), role: 'admin' }), (error) => error.status === 403);
  await assert.rejects(() => getSalespersonWorkspace({ _id: new mongoose.Types.ObjectId(), role: 'founder' }), (error) => error.status === 403);
});

test('workspace aggregation scopes current owner and uses persisted actor-stamped events', () => {
  const userId = new mongoose.Types.ObjectId();
  const range = getZonedDayRange(new Date('2026-11-26T12:00:00.000Z'));
  const status = buildStatusActivityPipeline(userId, range.start, range.end);
  assert.deepEqual(status[0].$match, { actorId: userId, eventType: 'STATUS_CHANGED', timestamp: { $gte: range.start, $lt: range.end } });
  assert.ok(status[3].$match['lead.assignedTo'].equals(userId));
  const groups = status[4].$facet.contactedLeads.find((stage) => stage.$group)?.$group;
  assert.deepEqual(groups, { _id: '$leadId' });
  const followUps = followUpBucketPipeline(userId, range.start, range.end);
  assert.deepEqual(followUps[0].$match, { assignedTo: userId, status: 'pending' });
  assert.ok(followUps[3].$match['lead.assignedTo'].equals(userId));
  // Assert flat facet stages: overdueItems, overdueCount, dueTodayItems, dueTodayCount, upcomingItems, upcomingCount
  const facetKeys = Object.keys(followUps[5].$facet).sort();
  assert.deepEqual(facetKeys, [
    'dueTodayCount', 'dueTodayItems',
    'overdueCount', 'overdueItems',
    'upcomingCount', 'upcomingItems'
  ]);
  // Verify none of the facets contain nested $facet stages (preventing MongoServerError Location40600)
  for (const key of facetKeys) {
    const hasNestedFacet = followUps[5].$facet[key].some((stage) => stage.$facet);
    assert.equal(hasNestedFacet, false, `Stage ${key} must not contain a nested $facet`);
  }
  const priorities = priorityPipelines(userId, new Date('2026-11-19T12:00:00.000Z'));
  assert.deepEqual(priorities.inactive[0].$match, { assignedTo: userId, isArchived: false });
  assert.equal(recentAssignmentPipeline(userId, range.start)[0].$match['newValue.assignedTo'], userId);
});

test('daily conversions and contacted-lead metrics deduplicate leads after matching real status events', () => {
  const userId = new mongoose.Types.ObjectId();
  const { start, end } = getZonedDayRange(new Date('2026-11-26T12:00:00.000Z'));
  const facets = buildStatusActivityPipeline(userId, start, end)[4].$facet;
  for (const metric of ['contactedLeads', 'conversions']) {
    assert.deepEqual(facets[metric][1].$group, { _id: '$leadId' });
    assert.deepEqual(facets[metric][2], { $count: 'count' });
  }
  assert.deepEqual(facets.contactStatusUpdates[0].$match.newValue, { $in: ['CONTACTED', 'INTERESTED', 'VISIT_INTERESTED', 'NO_RESPONSE'] });
  assert.deepEqual(facets.conversions[0].$match.newValue, 'CONVERTED');
});
