import { parseDate, toISODate } from './dates.js';

const MOST = 60; // A year of weekly items, so a mistyped end date can't create thousands.

const addDays = (iso, days) => {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
};

/**
 * Every date from `from` to `until`, a number of weeks apart.
 * Skips days off, such as spring break, given as [{from, to}].
 */
export function repeatDates(from, until, weeks = 1, daysOff = []) {
  const dates = [];
  for (let date = from; date <= until && dates.length < MOST; date = addDays(date, weeks * 7)) {
    if (!daysOff.some((off) => date >= off.from && date <= off.to)) dates.push(date);
  }
  return dates;
}

/** The first given weekday (0 is Sunday) on or after a date. */
export const firstWeekday = (day, from) => addDays(from, (day - parseDate(from).getDay() + 7) % 7);
