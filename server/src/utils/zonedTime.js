function partsAt(date, timeZone) {
  const values = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(values.filter((part) => part.type !== 'literal').map(({ type, value }) => [type, Number(value)]));
}

function zonedMidnightUtc(year, month, day, timeZone) {
  const localMidnight = Date.UTC(year, month - 1, day);
  let candidate = localMidnight;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = partsAt(new Date(candidate), timeZone);
    const represented = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    candidate += localMidnight - represented;
  }
  return new Date(candidate);
}

export function getZonedDayRange(date = new Date(), timeZone = 'Asia/Kolkata') {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new TypeError('date must be a valid Date');
  const local = partsAt(date, timeZone);
  const start = zonedMidnightUtc(local.year, local.month, local.day, timeZone);
  const nextDay = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
  const end = zonedMidnightUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), timeZone);
  return { start, end, timeZone };
}

export function zonedLocalDate(date = new Date(), timeZone = 'Asia/Kolkata') {
  const local = partsAt(date, timeZone);
  return `${String(local.year).padStart(4, '0')}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
}

export function getZonedDateOnlyRange(startDate, endDate, timeZone = 'Asia/Kolkata') {
  const parse = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('date must use YYYY-MM-DD format');
    const [year, month, day] = value.split('-').map(Number);
    const utcMidday = new Date(Date.UTC(year, month - 1, day, 12));
    if (zonedLocalDate(utcMidday, timeZone) !== value) throw new TypeError('date is not a valid calendar date');
    return getZonedDayRange(utcMidday, timeZone);
  };
  const start = parse(startDate);
  const end = parse(endDate);
  return { start: start.start, end: end.end, timeZone };
}

export function getZonedMonthRange(year, month, timeZone = 'Asia/Kolkata') {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new TypeError('year must be an integer between 2000 and 2100');
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new TypeError('month must be an integer between 1 and 12');
  const start = zonedMidnightUtc(y, m, 1, timeZone);
  const nextMonthYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const end = zonedMidnightUtc(nextMonthYear, nextMonth, 1, timeZone);
  return { start, end, timeZone };
}

export function classifyPendingFollowUp(scheduledAt, { start, end }) {
  const value = new Date(scheduledAt).getTime();
  if (!Number.isFinite(value)) throw new TypeError('scheduledAt must be a valid date');
  if (value < start.getTime()) return 'overdue';
  if (value < end.getTime()) return 'dueToday';
  return 'upcoming';
}
