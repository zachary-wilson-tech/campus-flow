import { parseDate, toISODate } from './dates.js';

const DAY = 864e5;
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / DAY);
const daysBefore = (iso, n) => {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n));
};

/**
 * Suggests study sessions before something is due.
 *
 * Spreads them out, because studying in short sessions over several days beats one long night,
 * and keeps the last one for the day before. Each session can shift a day either way to land on
 * the day with the least already due.
 *
 * @returns {{title: string, date: string, cid: string}[]}
 */
export function planStudy(tasks, target, { sessions = 3, today }) {
  const available = daysBetween(today, target.date); // Days before it, counting today.
  if (available < 1) return [];
  const count = Math.min(sessions, available);
  const window = Math.min(available, Math.max(count * 2, count + 2));

  const load = {};
  for (const task of tasks) if (!task.done) load[task.date] = (load[task.date] || 0) + 1;

  const taken = new Set([1]);
  for (let i = 1; i < count; i++) {
    const ideal = 1 + Math.round((i * (window - 1)) / (count - 1 || 1));
    const choices = [ideal, ideal + 1, ideal - 1]
      .concat(Array.from({ length: available }, (_, n) => n + 1)) // Anything free, as a last resort.
      .filter((n) => n >= 1 && n <= available && !taken.has(n));
    const near = choices.filter((n) => Math.abs(n - ideal) <= 1);
    const pool = near.length ? near : choices.slice(0, 1);
    const busy = (n) => load[daysBefore(target.date, n)] || 0;
    taken.add(pool.reduce((best, n) => (busy(n) < busy(best) ? n : best)));
  }

  return [...taken]
    .sort((a, b) => b - a)
    .map((n, i, all) => ({
      title: `${i === all.length - 1 && all.length > 1 ? 'Review' : 'Study'} for ${target.title}`,
      date: daysBefore(target.date, n),
      cid: target.cid,
    }));
}
