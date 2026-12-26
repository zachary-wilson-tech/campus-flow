// Finding dates and times written the many ways syllabi write them.
import { parseDate, toISODate } from '../dates.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
const WEEKDAY =
  '(?:\\b(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+|(?:mw?f?|tu?|w|th|r|f|sa|su)\\s+(?=\\d+\\/)))?';

// Matches "Feb. 11th", "11 February", "11-Feb", "2/11/27", "2-11-27" and "2027-02-11".
export const DATE = new RegExp(
  WEEKDAY +
    '(?:\\b' +
    MONTH +
    '\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*%|:\\d)(?:,?\\s+(20\\d\\d)\\b)?|\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(?:of\\s+)?|-)' +
    MONTH +
    '(?!\\s*\\d{1,2}(?![\\d:]))(?:,?\\s+(20\\d\\d)\\b)?|(?<![\\d\\/.])(\\d{1,2})\\/(\\d{1,2})(?:\\/(20\\d\\d|\\d\\d))?(?![\\d\\/])(?!\\s*(?:%|credit|page|hour|point|letter|cup|of\\b))|(?<![\\d-])(\\d{1,2})-(\\d{1,2})-(20\\d\\d|\\d\\d)(?![\\d-])|\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b)',
  'gi',
);
const ONE_DATE = new RegExp(DATE.source, 'i');
const DATE_FIRST = new RegExp(`^\\W*${DATE.source}`, 'i');
const DATE_ONLY = new RegExp(`^\\W*${DATE.source}\\W*$`, 'i');

export const hasDate = (text) => ONE_DATE.test(text);
export const startsWithDate = (text) => DATE_FIRST.test(text);
export const isOnlyDate = (text) => DATE_ONLY.test(text);

export const TIME =
  /\b(\d{1,2})(?::(\d\d))?\s*(?:([ap])\.?\s?m\b\.?)?(?:\s*(?:-|–|—|to)\s*(\d{1,2})(?::\d\d)?)?\s*(?:([ap])\.?\s?m\b\.?)/i;

/** The time in some text as "HH:MM", or "". "8-11 AM" and "3-6pm" give the start time. */
export function timeIn(text) {
  const found = text.match(TIME);
  if (!found) return /\bmidnight\b/i.test(text) ? '23:59' : '';
  const [, hour, minutes, firstHalf, endHour, lastHalf] = found;
  if (+hour > 12 || hour === '0') return '';
  let half = (firstHalf || lastHalf).toLowerCase();
  // "11-1 PM" starts in the morning.
  if (!firstHalf && endHour && half === 'p' && +hour % 12 > +endHour % 12) half = 'a';
  return `${String((+hour % 12) + (half === 'p' ? 12 : 0)).padStart(2, '0')}:${minutes || '00'}`;
}

const DAY = 864e5;
const TERM = /\b(spring|summer|fall|autumn|winter)\s+(?:semester\s+|term\s+)?(20\d\d)\b/i;
const MIDDLE_MONTH = { spring: 2, summer: 6, fall: 9, autumn: 9, winter: 0 };

/** Roughly the middle of the semester: the one the syllabus names, or the one coming up. */
function middleOfTerm(text, today) {
  const [, season, year] = text.match(TERM) || [];
  if (year) return new Date(+year, MIDDLE_MONTH[season.toLowerCase()], 15);
  return new Date(+parseDate(today) + 45 * DAY);
}

/**
 * Returns a function that turns one match of DATE into "YYYY-MM-DD", or "" if it isn't a real date.
 * When no year is written, it picks the one that lands closest to the middle of the semester.
 */
export function createDateReader(text, today) {
  const middle = middleOfTerm(text, today);

  const guessYear = (month, day) => {
    const distance = (year) => Math.abs(new Date(year, month, day) - middle);
    const year = middle.getFullYear();
    return [year - 1, year, year + 1].reduce((a, b) => (distance(b) < distance(a) ? b : a));
  };
  const resolve = (month, day, writtenYear) => {
    if (month < 0 || month > 11 || day < 1 || day > 31) return '';
    const year = !writtenYear
      ? guessYear(month, day)
      : +writtenYear < 100
        ? 2000 + +writtenYear
        : +writtenYear;
    const date = new Date(year, month, day);
    return date.getMonth() === month ? toISODate(date) : ''; // February 30 turns into March.
  };
  const monthNumber = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

  return (match) => {
    const [
      ,
      monthA,
      dayA,
      yearA, // February 11, 2027
      dayB,
      monthB,
      yearB, // 11 February 2027
      monthC,
      dayC,
      yearC, // 2/11/27
      monthD,
      dayD,
      yearD, // 2-11-27
      yearE,
      monthE,
      dayE, // 2027-02-11
    ] = match;
    if (monthB === 'may') return ''; // "10 may" in lower case is a number and a verb.
    if (monthA) return resolve(monthNumber(monthA), +dayA, yearA);
    if (monthB) return resolve(monthNumber(monthB), +dayB, yearB);
    if (monthC) return resolve(monthC - 1, +dayC, yearC);
    if (monthD) return resolve(monthD - 1, +dayD, yearD);
    return resolve(monthE - 1, +dayE, yearE);
  };
}
