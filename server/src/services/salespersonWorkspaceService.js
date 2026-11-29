import mongoose from 'mongoose';
import { Lead } from '../models/Lead.js';
import { LeadEvent } from '../models/LeadEvent.js';
import { FollowUp } from '../models/FollowUp.js';
import { OfficeVisit } from '../models/OfficeVisit.js';
import { Payment } from '../models/Payment.js';
import { httpError } from '../utils/httpError.js';
import { getZonedDayRange } from '../utils/zonedTime.js';

const TIME_ZONE = 'Asia/Kolkata';
const CONTACT_OUTCOME_STATUSES = ['CONTACTED', 'INTERESTED', 'VISIT_INTERESTED', 'NO_RESPONSE'];
const LEAD_COLLECTION = Lead.collection.name;
const EVENT_COLLECTION = LeadEvent.collection.name;
const FOLLOWUP_COLLECTION = FollowUp.collection.name;
const VISIT_COLLECTION = OfficeVisit.collection.name;
const ownLeadMatch = (userId) => ({ 'lead.assignedTo': userId, 'lead.isArchived': false });
const countOf = (facet, name) => facet?.[name]?.[0]?.count || 0;

export function buildStatusActivityPipeline(userId, start, end) {
  return [
    { $match: { actorId: userId, eventType: 'STATUS_CHANGED', timestamp: { $gte: start, $lt: end } } },
    { $lookup: { from: LEAD_COLLECTION, localField: 'leadId', foreignField: '_id', as: 'lead' } },
    { $unwind: '$lead' },
    { $match: ownLeadMatch(userId) },
    {
      $facet: {
        statusChanges: [{ $count: 'count' }],
        contactStatusUpdates: [{ $match: { newValue: { $in: CONTACT_OUTCOME_STATUSES } } }, { $count: 'count' }],
        contactedLeads: [{ $match: { newValue: { $in: CONTACT_OUTCOME_STATUSES } } }, { $group: { _id: '$leadId' } }, { $count: 'count' }],
        conversions: [{ $match: { newValue: 'CONVERTED' } }, { $group: { _id: '$leadId' } }, { $count: 'count' }],
      }
    },
  ];
}

function followUpBucketPipeline(userId, start, end) {
  const projectLead = {
    _id: 1,
    leadId: 1,
    assignedTo: 1,
    scheduledAt: 1,
    notes: 1,
    status: 1,
    lead: {
      _id: '$lead._id',
      leadId: '$lead.leadId',
      name: '$lead.name',
      phone: '$lead.phone',
      status: '$lead.status'
    }
  };

  return [
    { $match: { assignedTo: userId, status: 'pending' } },
    { $lookup: { from: LEAD_COLLECTION, localField: 'leadId', foreignField: '_id', as: 'lead' } },
    { $unwind: '$lead' },
    { $match: ownLeadMatch(userId) },
    { $sort: { scheduledAt: 1, _id: 1 } },
    {
      $facet: {
        overdueItems: [
          { $match: { scheduledAt: { $lt: start } } },
          { $limit: 10 },
          { $project: projectLead }
        ],
        overdueCount: [
          { $match: { scheduledAt: { $lt: start } } },
          { $count: 'count' }
        ],
        dueTodayItems: [
          { $match: { scheduledAt: { $gte: start, $lt: end } } },
          { $limit: 10 },
          { $project: projectLead }
        ],
        dueTodayCount: [
          { $match: { scheduledAt: { $gte: start, $lt: end } } },
          { $count: 'count' }
        ],
        upcomingItems: [
          { $match: { scheduledAt: { $gte: end } } },
          { $limit: 10 },
          { $project: projectLead }
        ],
        upcomingCount: [
          { $match: { scheduledAt: { $gte: end } } },
          { $count: 'count' }
        ]
      }
    }
  ];
}

function officeVisitBucketPipeline(userId, start, end) {
  const projectLead = {
    _id: 1,
    leadId: 1,
    assignedTo: 1,
    visitDate: 1,
    status: 1,
    remarks: 1,
    outcome: 1,
    lead: {
      _id: '$lead._id',
      leadId: '$lead.leadId',
      name: '$lead.name',
      phone: '$lead.phone',
      status: '$lead.status'
    }
  };

  return [
    { $match: { assignedTo: userId } },
    { $lookup: { from: LEAD_COLLECTION, localField: 'leadId', foreignField: '_id', as: 'lead' } },
    { $unwind: '$lead' },
    { $match: ownLeadMatch(userId) },
    { $sort: { visitDate: 1, _id: 1 } },
    {
      $facet: {
        visitsToday: [
          { $match: { visitDate: { $gte: start, $lt: end } } },
          { $limit: 10 },
          { $project: projectLead }
        ],
        visitsTodayCount: [
          { $match: { visitDate: { $gte: start, $lt: end } } },
          { $count: 'count' }
        ],
        upcomingVisits: [
          { $match: { visitDate: { $gte: end } } },
          { $limit: 10 },
          { $project: projectLead }
        ],
        upcomingVisitsCount: [
          { $match: { visitDate: { $gte: end } } },
          { $count: 'count' }
        ]
      }
    }
  ];
}

function recentAssignmentPipeline(userId, recentAssignmentCutoff) {
  return [
    { $match: { eventType: { $in: ['LEAD_ASSIGNED', 'LEAD_REASSIGNED'] }, 'newValue.assignedTo': userId, timestamp: { $gte: recentAssignmentCutoff } } },
    { $sort: { timestamp: -1 } },
    { $group: { _id: '$leadId', assignedAt: { $first: '$timestamp' } } },
    { $lookup: { from: LEAD_COLLECTION, localField: '_id', foreignField: '_id', as: 'lead' } },
    { $unwind: '$lead' },
    { $match: { 'lead.assignedTo': userId, 'lead.isArchived': false, 'lead.lastContactedAt': null } },
    { $sort: { assignedAt: -1 } }, { $limit: 8 },
    { $project: { _id: '$lead._id', leadId: '$lead.leadId', name: '$lead.name', phone: '$lead.phone', status: '$lead.status', priority: '$lead.priority', assignedAt: 1 } },
  ];
}

function priorityPipelines(userId, inactivityCutoff) {
  const leadMatch = { assignedTo: userId, isArchived: false };
  const lookupPendingFollowUps = {
    $lookup: {
      from: FOLLOWUP_COLLECTION,
      let: { currentLeadId: '$_id' },
      pipeline: [
        { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$currentLeadId'] }, { $eq: ['$status', 'pending'] }] } } },
        { $sort: { scheduledAt: 1 } },
        { $limit: 1 },
      ],
      as: 'pendingFollowUps',
    },
  };
  const projectLead = { _id: 1, leadId: 1, name: 1, phone: 1, status: 1, priority: 1, lastContactedAt: 1, nextFollowUpAt: 1, updatedAt: 1 };
  return {
    interestedNeedsFollowUp: [
      { $match: { ...leadMatch, status: 'INTERESTED' } }, lookupPendingFollowUps,
      { $match: { pendingFollowUps: { $size: 0 } } }, { $sort: { updatedAt: -1, _id: 1 } }, { $limit: 8 },
      { $project: projectLead },
    ],
    inactive: [
      { $match: leadMatch },
      {
        $lookup: {
          from: EVENT_COLLECTION,
          let: { currentLeadId: '$_id' },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$currentLeadId'] }, { $gte: ['$timestamp', inactivityCutoff] }] } } },
            { $limit: 1 },
          ],
          as: 'recentActivity',
        }
      },
      { $match: { recentActivity: { $size: 0 } } }, { $sort: { updatedAt: 1, _id: 1 } }, { $limit: 8 },
      { $project: projectLead },
    ],
    scheduled: [
      { $match: leadMatch }, lookupPendingFollowUps,
      { $match: { 'pendingFollowUps.0': { $exists: true } } },
      { $set: { nextPendingFollowUpAt: { $arrayElemAt: ['$pendingFollowUps.scheduledAt', 0] } } },
      { $sort: { nextPendingFollowUpAt: 1, _id: 1 } }, { $limit: 8 },
      { $project: { ...projectLead, nextPendingFollowUpAt: 1 } },
    ],
  };
}

function completedFollowUpsPipeline(userId, start, end) {
  return [
    { $match: { assignedTo: userId, status: 'completed', completedAt: { $gte: start, $lt: end } } },
    { $lookup: { from: LEAD_COLLECTION, localField: 'leadId', foreignField: '_id', as: 'lead' } },
    { $unwind: '$lead' }, { $match: ownLeadMatch(userId) }, { $count: 'count' },
  ];
}

export async function getSalespersonWorkspace(user, now = new Date()) {
  if (user?.role !== 'salesperson') throw httpError(403, 'FORBIDDEN', 'Salesperson workspace is only available to salespeople');
  const userId = user._id || user.id;
  if (!mongoose.Types.ObjectId.isValid(userId)) throw httpError(401, 'INVALID_USER', 'Authenticated salesperson ID is invalid');
  const { start, end } = getZonedDayRange(now, TIME_ZONE);
  const inactivityCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const recentAssignmentCutoff = inactivityCutoff;
  const leadFilter = { assignedTo: userId, isArchived: false };
  const leadPriorityPipelines = priorityPipelines(userId, inactivityCutoff);
  const [
    assignedLeads, interestedLeads, closedLeads, callAttemptsCount,
    followUpFacets, eventFacets, completedFacets, priorityRows,
    recentAssigned, recentlyUpdated, officeVisitFacets, awaitingAdvanceLeads
  ] = await Promise.all([
    Lead.countDocuments(leadFilter),
    Lead.countDocuments({ ...leadFilter, status: { $in: ['INTERESTED', 'VISIT_INTERESTED'] } }),
    Lead.countDocuments({ ...leadFilter, status: 'CONVERTED' }),
    LeadEvent.countDocuments({ actorId: userId, eventType: 'CALL_ATTEMPTED', timestamp: { $gte: start, $lt: end } }),
    FollowUp.aggregate(followUpBucketPipeline(userId, start, end)),
    LeadEvent.aggregate(buildStatusActivityPipeline(userId, start, end)),
    FollowUp.aggregate(completedFollowUpsPipeline(userId, start, end)),
    Lead.aggregate([{ $match: leadFilter }, { $facet: leadPriorityPipelines }]),
    LeadEvent.aggregate(recentAssignmentPipeline(userId, recentAssignmentCutoff)),
    Lead.find(leadFilter).sort({ updatedAt: -1, _id: -1 }).limit(10).lean(),
    OfficeVisit.aggregate(officeVisitBucketPipeline(userId, start, end)),
    Lead.find({ ...leadFilter, status: { $in: ['INTERESTED', 'VISIT_INTERESTED'] } }).sort({ updatedAt: -1 }).limit(15).lean(),
  ]);
  const followUps = followUpFacets[0] || {};
  const activity = eventFacets[0] || {};
  const priorities = priorityRows[0] || {};
  const visits = officeVisitFacets[0] || {};
  const overdueCount = followUps.overdueCount?.[0]?.count || 0;
  const dueTodayCount = followUps.dueTodayCount?.[0]?.count || 0;
  const upcomingCount = followUps.upcomingCount?.[0]?.count || 0;
  const visitsTodayCount = visits.visitsTodayCount?.[0]?.count || 0;
  const upcomingVisitsCount = visits.upcomingVisitsCount?.[0]?.count || 0;

  return {
    reportingTimeZone: TIME_ZONE,
    reportingDay: { start: start.toISOString(), end: end.toISOString() },
    overview: {
      assignedLeads,
      followUpsDueToday: dueTodayCount,
      overdueFollowUps: overdueCount,
      officeVisitsToday: visitsTodayCount,
      upcomingOfficeVisits: upcomingVisitsCount,
      leadsAwaitingAdvance: awaitingAdvanceLeads.length,
      leadsContactedToday: countOf(activity, 'contactedLeads'),
      interestedLeads,
      closedLeads,
      callAttemptsToday: callAttemptsCount,
      conversionsToday: countOf(activity, 'conversions'),
    },
    activity: {
      contactStatusUpdates: countOf(activity, 'contactStatusUpdates'),
      followUpsCompletedToday: completedFacets[0]?.count || 0,
      statusChangesToday: countOf(activity, 'statusChanges'),
      conversionsToday: countOf(activity, 'conversions'),
    },
    followUps: {
      overdue: followUps.overdueItems || [],
      dueToday: followUps.dueTodayItems || [],
      upcoming: followUps.upcomingItems || [],
      totals: { overdue: overdueCount, dueToday: dueTodayCount, upcoming: upcomingCount },
    },
    officeVisits: {
      today: visits.visitsToday || [],
      upcoming: visits.upcomingVisits || [],
      totals: { today: visitsTodayCount, upcoming: upcomingVisitsCount },
    },
    leadsAwaitingAdvance: awaitingAdvanceLeads || [],
    priorities: {
      recentlyAssignedNotContacted: recentAssigned || [],
      interestedNeedingFollowUp: priorities.interestedNeedsFollowUp || [],
      noRecentActivity: priorities.inactive || [],
      scheduledFollowUp: priorities.scheduled || [],
    },
    recentlyUpdatedLeads: recentlyUpdated || [],
  };
}

export { TIME_ZONE, followUpBucketPipeline, completedFollowUpsPipeline, priorityPipelines, recentAssignmentPipeline };
