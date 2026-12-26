// The money math: what someone has, when payday is, and what they can spend a day until then.
//
// Everything is one list of entries. The balance is never stored, only added up, so entries added
// on two devices can't overwrite each other's total. An entry's `kind` is:
//   (none)  spending
//   'in'    money received
//   'fix'   a correction, up or down, from someone saying what they really have
import { addDays, parseDate, toISODate } from './dates.js';
import { round2 } from './grades.js';

export const isSpending = (entry) => !entry.kind;
const effect = (entry) => (isSpending(entry) ? -entry.amt : entry.amt);
export const total = (numbers) => round2(numbers.reduce((sum, n) => sum + n, 0));

export const getBalance = (entries) => total(entries.map(effect));

/** The correction that makes the balance match what someone says they have. */
export const correctionTo = (entries, amount) => round2(amount - getBalance(entries));

const DAY = 864e5;
const daysBetween = (from, to) => Math.round((parseDate(to) - parseDate(from)) / DAY);

/** The first payday on or after a day, or '' if there isn't one. `every` is 'once' or how often. */
export function paydayFrom({ date, every }, day) {
  if (date >= day) return date;
  if (every === 'month') {
    const first = parseDate(date);
    const from = parseDate(day);
    const months = (from.getFullYear() - first.getFullYear()) * 12;
    for (let n = months + from.getMonth() - first.getMonth(); ; n++) {
      // Payday on the 31st is the 30th in April. Day 0 is the last day of the month before.
      const lastDay = new Date(first.getFullYear(), first.getMonth() + n + 1, 0);
      const lands = Math.min(first.getDate(), lastDay.getDate());
      const payday = toISODate(new Date(lastDay.getFullYear(), lastDay.getMonth(), lands));
      if (payday >= day) return payday;
    }
  }
  const gap = { week: 7, twoweeks: 14 }[every];
  return gap ? addDays(date, Math.ceil(daysBetween(date, day) / gap) * gap) : '';
}

function firstOfNextMonth(day) {
  const d = parseDate(day);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 1));
}

/**
 * @param {object[]} entries
 * @param {{date: string, every: string, aside: number} | null} payday
 * @param {string} today  YYYY-MM-DD
 */
export function planSpending(entries, payday, today) {
  const balance = getBalance(entries);
  const aside = payday?.aside || 0;
  const next = payday?.date ? paydayFrom(payday, addDays(today, 1)) : '';
  // With no payday set, make the money last the month.
  const until = next || firstOfNextMonth(today);
  const days = daysBetween(today, until); // Counts today, but not payday.
  const spentToday = total(
    entries.filter((e) => isSpending(e) && e.date === today).map((e) => e.amt),
  );
  // Worked out from what they started today with. Otherwise it would shrink with every purchase,
  // and still say there was money for today after today's share was gone.
  const perDay = Math.max(0, round2((balance + spentToday - aside) / days));
  const canSpend = round2(balance - aside);
  return {
    balance,
    aside,
    next,
    days,
    canSpend,
    perDay,
    spentToday,
    leftToday: round2(perDay - spentToday),
    perDayAfter: days > 1 ? Math.max(0, round2(canSpend / (days - 1))) : 0,
    isPayday: Boolean(payday?.date) && paydayFrom(payday, today) === today,
  };
}
