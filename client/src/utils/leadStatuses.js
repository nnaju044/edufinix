export const LEAD_STATUSES = [
  'NEW', 'ASSIGNED', 'CONTACTED', 'INTERESTED', 'VISIT_INTERESTED', 'FOLLOW_UP_SCHEDULED',
  'CONVERTED', 'NOT_INTERESTED', 'NO_RESPONSE', 'INVALID_NUMBER',
];

/**
 * Staff-facing workflow status options mapped to their canonical backend representations.
 */
export const STAFF_STATUS_OPTIONS = [
  { label: 'Not Reached', value: 'NO_RESPONSE', color: 'bg-amber-100 text-amber-900 border-amber-200' },
  { label: 'Follow Up', value: 'FOLLOW_UP_SCHEDULED', color: 'bg-blue-100 text-blue-900 border-blue-200' },
  { label: 'Not Interested', value: 'NOT_INTERESTED', color: 'bg-rose-100 text-rose-900 border-rose-200' },
  { label: 'Visit Interested', value: 'VISIT_INTERESTED', color: 'bg-purple-100 text-purple-900 border-purple-200' },
  { label: 'Interested', value: 'INTERESTED', color: 'bg-teal-100 text-teal-900 border-teal-200' },
  { label: 'Contacted', value: 'CONTACTED', color: 'bg-slate-100 text-slate-900 border-slate-200' },
];

export function getStatusBadgeLabel(status) {
  switch (status) {
    case 'NO_RESPONSE': return 'Not Reached';
    case 'FOLLOW_UP_SCHEDULED': return 'Follow Scheduled';
    case 'NOT_INTERESTED': return 'Not Interested';
    case 'VISIT_INTERESTED': return 'Visit Interested';
    case 'CONVERTED': return 'Closed';
    case 'INTERESTED': return 'Interested';
    case 'CONTACTED': return 'Contacted';
    case 'ASSIGNED': return 'Assigned';
    case 'NEW': return 'New';
    case 'INVALID_NUMBER': return 'Invalid Number';
    default: return String(status || '').replaceAll('_', ' ');
  }
}

