// Dates are stored as local "YYYY-MM-DD" strings, so a due date never shifts with the time zone.
const pad = (n) => String(n).padStart(2, '0');

export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function daysFromToday(n) {
  const now = new Date();
  return toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
}

export function addDays(iso, days) {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

export const formatDate = (iso, options) => parseDate(iso).toLocaleDateString('en-US', options);

/** "23:59" becomes "11:59 PM". */
export function formatTime(time) {
  if (!time) return '';
  const [hours, minutes] = time.split(':');
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** "2 days late", "Today", "Tomorrow", "Friday" or "Mar 5". */
export function relativeDay(iso, today = daysFromToday(0)) {
  // Rounding absorbs the hour that daylight saving adds or removes.
  const days = Math.round((parseDate(iso) - parseDate(today)) / 864e5);
  if (days === -1) return '1 day late';
  if (days < 0) return `${-days} days late`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return formatDate(iso, { weekday: 'long' });
  return formatDate(iso, { month: 'short', day: 'numeric' });
}
