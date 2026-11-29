import { Lead } from '../models/Lead.js';
import { LeadEvent } from '../models/LeadEvent.js';
import { FollowUp } from '../models/FollowUp.js';
import { Payment } from '../models/Payment.js';
import { OfficeVisit } from '../models/OfficeVisit.js';
import { User } from '../models/User.js';
import { getZonedDateOnlyRange, getZonedDayRange, zonedLocalDate } from '../utils/zonedTime.js';
import { httpError } from '../utils/httpError.js';

export const REPORTING_TIME_ZONE = 'Asia/Kolkata';
export const ANALYTICS_STATUSES = [
  'NEW', 'ASSIGNED', 'CONTACTED', 'INTERESTED', 'VISIT_INTERESTED', 'FOLLOW_UP_SCHEDULED',
  'CONVERTED', 'NOT_INTERESTED', 'NO_RESPONSE', 'INVALID_NUMBER',
];
const CONTACT_OUTCOMES = ['CONTACTED', 'INTERESTED', 'VISIT_INTERESTED', 'NO_RESPONSE'];
const PERIOD_STATUSES = [...CONTACT_OUTCOMES, 'CONVERTED', 'NOT_INTERESTED'];
const LEAD_COLLECTION = Lead.collection.name;
const EVENT_COLLECTION = LeadEvent.collection.name;
const FOLLOWUP_COLLECTION = FollowUp.collection.name;
const emptyCount = (facet, key) => facet?.[key]?.[0]?.count || 0;

function shiftDate(dateString, offset) {
  const [year, month, day] = dateString.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offset, 12));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

export function conversionRate(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null;
}

export function resolveAnalyticsRange(query = {}, now = new Date()) {
  const period = query.period || '7d';
  const today = zonedLocalDate(now, REPORTING_TIME_ZONE);
  let from;
  let to = today;
  if (period === 'today') from = today;
  else if (period === '7d') from = shiftDate(today, -6);
  else if (period === '30d') from = shiftDate(today, -29);
  else if (period === 'custom') {
    from = query.startDate;
    to = query.endDate;
  } else throw httpError(400, 'INVALID_PERIOD', 'period must be today, 7d, 30d, or custom');

  let range;
  try {
    range = getZonedDateOnlyRange(from, to, REPORTING_TIME_ZONE);
  } catch {
    throw httpError(400, 'INVALID_DATE_RANGE', 'Provide valid startDate and endDate values using YYYY-MM-DD');
  }
  if (from > to) throw httpError(400, 'INVALID_DATE_RANGE', 'startDate must not be after endDate');
  if ((range.end.getTime() - range.start.getTime()) / 86_400_000 > 365) {
    throw httpError(400, 'DATE_RANGE_TOO_LARGE', 'Date ranges cannot exceed 366 days');
  }
  const inactivityDays = query.inactivityDays === undefined ? 7 : Number(query.inactivityDays);
  if (![7, 14, 30].includes(inactivityDays)) throw httpError(400, 'INVALID_INACTIVITY_DAYS', 'inactivityDays must be 7, 14, or 30');
  const todayRange = getZonedDayRange(now, REPORTING_TIME_ZONE);
  return {
    period, from, to, ...range, todayStart: todayRange.start, todayEnd: todayRange.end,
    inactivityDays, inactivityCutoff: new Date(now.getTime() - inactivityDays * 86_400_000),
  };
}

export function pipelineOverview(start, end) {
  return [
    { $match: { isArchived: false } },
    {
      $facet: {
        total: [{ $count: 'count' }],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        created: [{ $match: { createdAt: { $gte: start, $lt: end } } }, { $count: 'count' }],
        assigned: [{ $match: { assignedTo: { $ne: null } } }, { $count: 'count' }],
        unassigned: [{ $match: { assignedTo: null } }, { $count: 'count' }],
        converted: [{ $match: { status: 'CONVERTED' } }, { $count: 'count' }],
        notInterested: [{ $match: { status: 'NOT_INTERESTED' } }, { $count: 'count' }],
        invalid: [{ $match: { status: 'INVALID_NUMBER' } }, { $count: 'count' }],
        newOrAssignedWithoutContact: [
          { $match: { status: { $in: ['NEW', 'ASSIGNED'] }, lastContactedAt: null } }, { $count: 'count' },
        ],
      }
    },
  ];
}

export function pipelineCurrentHealth(todayStart, todayEnd, inactivityCutoff) {
  return [
    { $match: { isArchived: false } },
    {
      $lookup: {
        from: FOLLOWUP_COLLECTION, let: { currentLeadId: '$_id', currentOwner: '$assignedTo' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$currentLeadId'] }, { $eq: ['$assignedTo', '$$currentOwner'] }, { $eq: ['$status', 'pending'] }] } } },
          { $sort: { scheduledAt: 1, _id: 1 } }, { $limit: 1 }, { $project: { _id: 0, scheduledAt: 1 } },
        ], as: 'nextPendingFollowUp',
      }
    },
    {
      $lookup: {
        from: EVENT_COLLECTION, let: { currentLeadId: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$currentLeadId'] }, { $gte: ['$timestamp', inactivityCutoff] }] } } },
          { $limit: 1 }, { $project: { _id: 1 } },
        ], as: 'recentActivity',
      }
    },
    {
      $set: {
        pendingScheduledAt: { $arrayElemAt: ['$nextPendingFollowUp.scheduledAt', 0] },
        hasPendingFollowUp: { $gt: [{ $size: '$nextPendingFollowUp' }, 0] },
        hasRecentActivity: { $gt: [{ $size: '$recentActivity' }, 0] },
      }
    },
    {
      $facet: {
        organization: [{
          $group: {
            _id: null,
            overdue: { $sum: { $cond: [{ $and: [{ $eq: ['$hasPendingFollowUp', true] }, { $lt: ['$pendingScheduledAt', todayStart] }] }, 1, 0] } },
            dueToday: { $sum: { $cond: [{ $and: [{ $eq: ['$hasPendingFollowUp', true] }, { $gte: ['$pendingScheduledAt', todayStart] }, { $lt: ['$pendingScheduledAt', todayEnd] }] }, 1, 0] } },
            noScheduledFollowUp: { $sum: { $cond: [{ $eq: ['$hasPendingFollowUp', false] }, 1, 0] } },
            noRecentActivity: { $sum: { $cond: [{ $eq: ['$hasRecentActivity', false] }, 1, 0] } },
            interestedWithoutFollowUp: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'INTERESTED'] }, { $eq: ['$hasPendingFollowUp', false] }] }, 1, 0] } },
            contactedWithoutFollowUp: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'CONTACTED'] }, { $eq: ['$hasPendingFollowUp', false] }] }, 1, 0] } },
          }
        }, { $project: { _id: 0 } }],
        byOwner: [
          { $match: { assignedTo: { $ne: null } } },
          {
            $group: {
              _id: '$assignedTo',
              currentActiveLeads: { $sum: 1 },
              overdueFollowUps: { $sum: { $cond: [{ $and: [{ $eq: ['$hasPendingFollowUp', true] }, { $lt: ['$pendingScheduledAt', todayStart] }] }, 1, 0] } },
              noRecentActivityLeads: { $sum: { $cond: [{ $eq: ['$hasRecentActivity', false] }, 1, 0] } },
            }
          },
        ],
      }
    },
  ];
}

function historicalOwnerLookup() {
  return {
    $lookup: {
      from: EVENT_COLLECTION,
      let: { targetLeadId: '$leadId', eventAt: '$timestamp' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$leadId', '$$targetLeadId'] },
                { $in: ['$eventType', ['LEAD_ASSIGNED', 'LEAD_REASSIGNED']] },
                { $lte: ['$timestamp', '$$eventAt'] },
                { $ne: ['$newValue.assignedTo', null] },
              ]
            }
          }
        },
        { $sort: { timestamp: -1, _id: -1 } }, { $limit: 1 },
        { $project: { _id: 0, assignedTo: '$newValue.assignedTo' } },
      ],
      as: 'ownerHistory',
    },
  };
}

export function pipelineHistoricalPerformance(start, end) {
  return [
    { $match: { eventType: 'STATUS_CHANGED', timestamp: { $gte: start, $lt: end }, newValue: { $in: PERIOD_STATUSES } } },
    historicalOwnerLookup(),
    { $set: { historicalOwner: { $arrayElemAt: ['$ownerHistory.assignedTo', 0] } } },
    { $match: { historicalOwner: { $ne: null } } },
    {
      $group: {
        _id: { owner: '$historicalOwner', lead: '$leadId' },
        contacted: { $max: { $cond: [{ $in: ['$newValue', CONTACT_OUTCOMES] }, 1, 0] } },
        converted: { $max: { $cond: [{ $eq: ['$newValue', 'CONVERTED'] }, 1, 0] } },
        interested: { $max: { $cond: [{ $eq: ['$newValue', 'INTERESTED'] }, 1, 0] } },
        visitInterested: { $max: { $cond: [{ $eq: ['$newValue', 'VISIT_INTERESTED'] }, 1, 0] } },
      }
    },
    {
      $group: {
        _id: '$_id.owner',
        leadsContactedDuringPeriod: { $sum: '$contacted' },
        conversionsDuringPeriod: { $sum: '$converted' },
        interestedDuringPeriod: { $sum: '$interested' },
        visitInterestedDuringPeriod: { $sum: '$visitInterested' },
        conversionRateNumerator: { $sum: { $cond: [{ $and: [{ $eq: ['$contacted', 1] }, { $eq: ['$converted', 1] }] }, 1, 0] } },
      }
    },
  ];
}

export function pipelineCallAttempts(start, end) {
  return [
    { $match: { eventType: 'CALL_ATTEMPTED', timestamp: { $gte: start, $lt: end } } },
    { $group: { _id: '$actorId', callAttemptsDuringPeriod: { $sum: 1 } } },
  ];
}

export function pipelineHistoricalLeakage(start, end) {
  return [
    { $match: { eventType: 'STATUS_CHANGED', timestamp: { $gte: start, $lt: end }, newValue: { $in: ['NOT_INTERESTED', 'NO_RESPONSE'] } } },
    { $group: { _id: { status: '$newValue', leadId: '$leadId' } } },
    { $group: { _id: '$_id.status', count: { $sum: 1 } } },
  ];
}

export function pipelineCompletedFollowUps(start, end) {
  return [
    { $match: { status: 'completed', completedAt: { $gte: start, $lt: end } } },
    { $group: { _id: '$assignedTo', completedFollowUpsDuringPeriod: { $sum: 1 } } },
  ];
}

export async function getAnalyticsDashboard(query = {}, now = new Date()) {
  const range = resolveAnalyticsRange(query, now);
  const [
    overviewRows, healthRows, statusPerformance, lostStatusRows,
    completedFollowUps, callAttemptsRows, users,
    paymentStatsRows, officeVisitStatsRows
  ] = await Promise.all([
    Lead.aggregate(pipelineOverview(range.start, range.end)),
    Lead.aggregate(pipelineCurrentHealth(range.todayStart, range.todayEnd, range.inactivityCutoff)),
    LeadEvent.aggregate(pipelineHistoricalPerformance(range.start, range.end)),
    LeadEvent.aggregate(pipelineHistoricalLeakage(range.start, range.end)),
    FollowUp.aggregate(pipelineCompletedFollowUps(range.start, range.end)),
    LeadEvent.aggregate(pipelineCallAttempts(range.start, range.end)),
    User.find({ role: 'salesperson' }).select('_id name active').sort({ name: 1 }).lean(),
    Payment.aggregate([
      { $match: { paymentDate: { $gte: range.start, $lt: range.end } } },
      { $group: { _id: null, totalAdvanceAmount: { $sum: '$amount' }, paymentCount: { $sum: 1 } } }
    ]),
    OfficeVisit.aggregate([
      { $match: { visitDate: { $gte: range.start, $lt: range.end } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
  ]);
  const overview = overviewRows[0] || {};
  const health = healthRows[0] || {};
  const healthTotals = health.organization?.[0] || {};
  const paymentStats = paymentStatsRows[0] || { totalAdvanceAmount: 0, paymentCount: 0 };
  const visitStatsMap = new Map((officeVisitStatsRows || []).map((v) => [v._id, v.count]));
  const currentOwners = new Map((health.byOwner || []).map((item) => [String(item._id), item]));
  const performanceByOwner = new Map((statusPerformance || []).map((item) => [String(item._id), item]));
  const completedByOwner = new Map((completedFollowUps || []).map((item) => [String(item._id), item.completedFollowUpsDuringPeriod]));
  const callAttemptsByActor = new Map((callAttemptsRows || []).map((item) => [String(item._id), item.callAttemptsDuringPeriod]));
  const statusLost = new Map((lostStatusRows || []).map((item) => [item._id, item.count]));
  const statuses = Object.fromEntries(ANALYTICS_STATUSES.map((status) => [status, 0]));
  for (const item of overview.byStatus || []) statuses[item._id] = item.count;
  const salespeople = users.map((user) => {
    const id = String(user._id);
    const workload = currentOwners.get(id) || {};
    const performance = performanceByOwner.get(id) || {};
    const contacted = performance.leadsContactedDuringPeriod || 0;
    const rateNumerator = performance.conversionRateNumerator || 0;
    return {
      userId: id, name: user.name, active: user.active,
      currentlyAssignedActiveLeads: workload.currentActiveLeads || 0,
      callAttemptsDuringPeriod: callAttemptsByActor.get(id) || 0,
      leadsContactedDuringPeriod: contacted,
      interestedDuringPeriod: performance.interestedDuringPeriod || 0,
      visitInterestedDuringPeriod: performance.visitInterestedDuringPeriod || 0,
      conversionsDuringPeriod: performance.conversionsDuringPeriod || 0,
      followUpsCompletedDuringPeriod: completedByOwner.get(id) || 0,
      conversionRateNumerator: rateNumerator,
      conversionRateDenominator: contacted,
      conversionRate: conversionRate(rateNumerator, contacted),
      overdueFollowUpCount: workload.overdueFollowUps || 0,
      leadsWithNoRecentActivity: workload.noRecentActivityLeads || 0,
    };
  });
  const totals = (health.organization?.length ? healthTotals : {});
  return {
    reportingTimeZone: REPORTING_TIME_ZONE,
    period: { key: range.period, from: range.from, to: range.to, start: range.start.toISOString(), end: range.end.toISOString(), inactivityDays: range.inactivityDays },
    pipeline: {
      totalActiveLeads: emptyCount(overview, 'total'),
      byStatus: statuses,
      newlyCreatedInPeriod: emptyCount(overview, 'created'),
      assignedActiveLeads: emptyCount(overview, 'assigned'),
      unassignedActiveLeads: emptyCount(overview, 'unassigned'),
      convertedActiveLeads: emptyCount(overview, 'converted'),
      notInterestedActiveLeads: emptyCount(overview, 'notInterested'),
      invalidNumberActiveLeads: emptyCount(overview, 'invalid'),
    },
    advancePayments: {
      totalAmount: paymentStats.totalAdvanceAmount || 0,
      count: paymentStats.paymentCount || 0,
    },
    officeVisits: {
      completed: visitStatsMap.get('COMPLETED') || 0,
      noShow: visitStatsMap.get('NO_SHOW') || 0,
      cancelled: visitStatsMap.get('CANCELLED') || 0,
      rescheduled: visitStatsMap.get('RESCHEDULED') || 0,
      planned: (visitStatsMap.get('PLANNED') || 0) + (visitStatsMap.get('CONFIRMED') || 0),
    },
    followUpHealth: {
      leadsWithOverdueFollowUps: totals.overdue || 0,
      leadsWithFollowUpsDueToday: totals.dueToday || 0,
      leadsWithNoScheduledFollowUp: totals.noScheduledFollowUp || 0,
      leadsWithNoRecentActivity: totals.noRecentActivity || 0,
      interestedLeadsWithoutFollowUp: totals.interestedWithoutFollowUp || 0,
    },
    salespeople,
    leakage: {
      newOrAssignedWithoutContact: emptyCount(overview, 'newOrAssignedWithoutContact'),
      contactedWithoutPendingFollowUp: totals.contactedWithoutFollowUp || 0,
      interestedWithoutPendingFollowUp: totals.interestedWithoutFollowUp || 0,
      becameNotInterestedDuringPeriod: statusLost.get('NOT_INTERESTED') || 0,
      becameNoResponseDuringPeriod: statusLost.get('NO_RESPONSE') || 0,
    },
  };
}

