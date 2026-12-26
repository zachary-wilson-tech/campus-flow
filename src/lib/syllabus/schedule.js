// Finds what's due and when: single dates, weekly work and days off.
import { parseDate } from '../dates.js';
import { DATE, hasDate, isOnlyDate, startsWithDate, timeIn } from './read-dates.js';
import { cleanTitle, oneOf } from './titles.js';
import { LABEL, MEETS, NOT_WORK, WORK } from './words.js';

const DAY = 864e5;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MOST_REPEATS = 8;

const splitCells = (line) => line.split('|').map((c) => c.trim());
const isTableRow = (line) => line.includes('|');
const isWork = (text) => WORK.test(text) && !NOT_WORK.test(text);
const withoutMeetings = (text) => text.replace(MEETS, ' ');

/** Collects due dates, leaving out ones already found. */
function createDateList() {
  const dates = [];
  const seen = {};
  const add = (title, date, time, on) => {
    if (!date || !/[a-z]{2}/i.test(title)) return;
    // The same thing often appears twice: once in a paragraph and again in the schedule.
    const sameDay = (seen[date] ||= []);
    const key = title.toLowerCase();
    const isRepeat = sameDay.some(
      (k) => k === key || (on && WORK.test(k) && (k.includes(key) || key.includes(k))),
    );
    if (isRepeat) return;
    sameDay.push(key);
    dates.push({ title, date, time, on });
  };
  return { dates, add };
}

/** "Quizzes are due every Friday at 5pm". Returns null if it doesn't name a day. */
function readWeekly(line) {
  const saysWeekly =
    /\b(every|each|weekly)\b/i.test(line) &&
    WORK.test(line) &&
    /\b(mon|tues|wednes|thurs|fri|satur|sun)days?\b|\bweek/i.test(line) &&
    !/%/.test(line) &&
    line.length < 160;
  const day = saysWeekly && line.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*days?\b/i);
  if (!day) return null; // "Weekly quizzes" doesn't say when, so there's nothing to add.
  const title = oneOf(
    cleanTitle(
      line.replace(
        /\s+(?:(?:is|are|will be)\s+)?(?:given|posted|held|due|every|each|weekly)\b.*$/i,
        '',
      ),
    ),
  );
  if (title.length < 3 || title.length > 60 || !WORK.test(title)) return null;
  return { title, day: WEEKDAYS.indexOf(day[1].toLowerCase()), time: timeIn(line), on: true };
}

/**
 * Finds the dates in a line. Ones that belong together become one group:
 * "3/1, 3/3" is {dates: [a, b]} and "March 1-5" is {dates: [a], end: b}.
 * `from` and `to` are where the group's text starts and stops.
 */
function groupDates(line, readDate) {
  const groups = [];
  for (const match of line.matchAll(DATE)) {
    const date = readDate(match);
    if (!date) continue;
    const from = match.index;
    const to = from + match[0].length;
    let group = groups.at(-1);
    const between = group && line.slice(group.to, from);
    if (group && /^\s*(-|–|—|to|through|thru|until\b[^|•]{0,24})\s*$/i.test(between)) {
      Object.assign(group, { end: date, to });
    } else if (group && /^\s*(,|&|and|or|,\s*and|\/)\s*$/i.test(between)) {
      group.dates.push(date);
      group.to = to;
    } else {
      group = { from, to, dates: [date] };
      groups.push(group);
    }

    // "March 1-5" ends in a bare day number.
    const isMonthName = Boolean(match[1]);
    const lastDay =
      isMonthName &&
      line.slice(group.to).match(/^\s*[-–—]\s*(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?::|[ap]\.?m|%))/i);
    const start = group.dates.at(-1);
    if (lastDay && +lastDay[1] > +start.slice(8) && +lastDay[1] < 32) {
      group.end = start.slice(0, 8) + lastDay[1].padStart(2, '0');
      group.to += lastDay[0].length;
    }
  }
  return groups;
}

/** In "10/6 | Ch. 5 | No class", only part of that week is off. */
function readDaysOff(line, groups, dateFirst) {
  const daysOff = [];
  groups.forEach((group, k) => {
    const nearby = dateFirst
      ? line.slice(group.to, groups[k + 1]?.from ?? line.length)
      : groups.length > 1
        ? line.slice(k ? groups[k - 1].to : 0, group.from)
        : line;
    const text = dateFirst ? nearby.split('|').find((c) => /\w/.test(c)) || '' : nearby;
    if (/\b(no (?:\w+ )?class|break|holiday|recess)/i.test(text)) {
      daysOff.push({ from: group.dates[0], to: group.end || group.dates.at(-1) });
    }
  });
  return daysOff;
}

/** Splits the text beside a date into the separate things that are due then. */
function splitItems(text) {
  const cells = text
    .split(/[|•]/)
    .map((c) => c.trim())
    .filter((c, _, all) => c && !(all.length > 1 && /^week \d+\s*:/i.test(c)));
  const work = cells.filter(isWork);
  let items = [text];
  if (cells.length > 1 && work.length) {
    // A cell that only says "due by 5pm" is about the cell next to it.
    const rest = cells.filter((c) => !work.includes(c)).join(', ');
    items = work.map((c) => (cleanTitle(c) ? c : `${rest} due`));
  }
  return items.flatMap((item) => {
    const parts = item.split(/;\s*/).filter(Boolean);
    return parts.length > 1 && parts.every((p) => WORK.test(p)) ? parts : [item];
  });
}

/**
 * @param {string[]} lines
 * @param {Function} readDate  from createDateReader
 */
export function readSchedule(lines, readDate) {
  const { dates, add } = createDateList();
  const repeats = [];
  const daysOff = [];
  // Lines often depend on the ones above them, so these carry over from one to the next.
  let topic = ''; // The last "Reading Quizzes: ..." heading, for "These are due on Friday".
  let dueTable = null; // Set inside a table with a "Due date" column.
  let lastDate = ''; // The last date found anywhere.
  let rowDate = ''; // The date of the table row we're in, or '' outside a table.

  const datesIn = (text) => [...text.matchAll(DATE)].map(readDate);
  const firstDate = (cell = '') => (startsWithDate(cell) ? datesIn(cell)[0] : '');

  function noteTable(line) {
    if (!isTableRow(line)) dueTable = null;
    else if (!hasDate(line)) {
      const heads = splitCells(line);
      const hasDueColumn =
        heads.some((c) => /^due(?: dates?)?$/i.test(c)) && !/^(?:week|wk|date)\b/i.test(heads[0]);
      const names = /^(?!assignment)\w/i.test(heads[0]) ? heads[0].match(WORK)?.[0] : '';
      dueTable = hasDueColumn ? { work: names || '' } : null;
    }
  }

  /**
   * "HW 3 | 27-Jan | 29-Jan 8:00 PM": covered on the first date and due on the one with a time.
   * Adds those, and returns the rest of the row.
   */
  function takeDueCells(line) {
    const cells = splitCells(line);
    for (let i = 0; i < cells.length; i++) {
      const isHomework = /\b(?:hw|home ?work)\b|\bhw\d/i.test(cells[i]) && cells[i].length <= 60;
      if (!isHomework || hasDate(cells[i])) continue;
      const covered = firstDate(cells[i + 1]);
      if (!covered) continue;
      const due = firstDate(cells[i + 2]);
      const at = due && timeIn(cells[i + 2]) ? 2 : timeIn(cells[i + 1]) ? 1 : 0;
      if (!at) continue;
      add(cleanTitle(cells[i]), at === 2 ? due : covered, timeIn(cells[i + at]), true);
      cells.splice(i, at + 1);
      i--;
    }
    return cells.join(' | ');
  }

  /** "Week 13 | 7-Apr | 9-Apr" with "Exam 2 | HW 5" on the next line: the row was split in two. */
  function readSplitRow(line, above = '') {
    const [date] = datesIn(above).filter(Boolean);
    if (!date || !/^\W*(?:w(?:ee)?k?\W*\d+)?\W*$/i.test(above.replace(DATE, ' '))) return;
    for (const cell of line.split('|')) {
      if (isWork(cell) && !LABEL.test(cell)) add(cleanTitle(cell), date, timeIn(cell), true);
    }
  }

  /** A row's cell can wrap, leaving "Due by 2:30: Quiz 3" on a line with no date of its own. */
  function readWrappedCell(line, below = '') {
    const saysDue = /\bdue (?:by|at)\b/i;
    if (!rowDate || !saysDue.test(line)) return;
    if (!isTableRow(line) && !/^\W*due\b/i.test(line)) return;
    const [, named] =
      line.match(/\bdue (?:by|at)\b[^|]*?\d ?[ap]\.?m\.?[^:|]{0,20}:\s*([^|]+)/i) || [];
    const cell = line.split('|').find((c) => WORK.test(c) && !saysDue.test(c));
    // When a date is centered beside several lines, the line just above it belongs to it too.
    const dateBelow = isOnlyDate(below) ? datesIn(below)[0] : '';
    const title = cleanTitle(named || cell || '');
    if (title && title.length <= 80) add(title, dateBelow || rowDate, timeIn(line), true);
  }

  function readUndatedLine(line, below) {
    // "Week 3 assignment due" on a line of its own belongs to the row above it.
    if (lastDate && line.length < 50 && WORK.test(line) && /^\W*week \d+.*\bdue\W*$/i.test(line)) {
      add(line.replace(/\W*\bdue\W*$/i, '').replace(/^\W+/, ''), lastDate, '', true);
    } else readWrappedCell(line, below);
  }

  /** The text that says what a date is for: after it if the line starts with dates, or before. */
  function textFor(line, groups, k, dateFirst) {
    const after = line.slice(groups[k].to, groups[k + 1]?.from ?? line.length);
    if (dateFirst) return after;
    let before = line.slice(k ? groups[k - 1].to : 0, groups[k].from);
    const clauses = before.split(/,\s*(?:and|while|but)\s+|;\s+(?!\s*$)/i);
    if (clauses.length > 1 && WORK.test(clauses.at(-1))) before = clauses.at(-1);
    const isLast = k === groups.length - 1;
    const workIsAfter = WORK.test(after) && !WORK.test(before);
    return isLast && (!cleanTitle(before) || workIsAfter) ? after : before;
  }

  function readItem(item, group, { line, groups, time, dateAbove }) {
    let text = item;
    // "No class: Test 2 opens 10/3" is still a test.
    if (groups.length > 1 || /\bopens?\b/i.test(line)) {
      text = text.replace(/^\W*no class\W+(?=(?:exam|test|midterm|quiz)\b)/i, '');
    }
    text = text.match(/^.*\b(?:assignments?|work|items?) due\s*:\s*(.*)$/i)?.[1] ?? text;
    if (/^\W*(n\/a|none|tb[ad])\b/i.test(text)) return;

    let title = cleanTitle(text);
    if (dueTable?.work && title && !WORK.test(title)) title = `${dueTable.work}: ${title}`;
    // "These assignments are due Friday" is about whatever the paragraph is about.
    if (topic && /^(?:these|this|those|they|it|all)\b(?:\s\w+)?$/i.test(title)) {
      title = cleanTitle(topic);
    }
    const week = text.match(/\bweek \d+/i);
    if (week && /^(assignments?|home ?work|quiz|discussion)$/i.test(title)) {
      title = `${week[0]} ${title.toLowerCase()}`;
    }

    // Weekly work is due when the week ends. So is anything if the line above gives that date.
    const isWeek = group.end && parseDate(group.end) - parseDate(group.dates[0]) >= 4 * DAY;
    const dueAtEnd =
      /\b(due|hws?|home ?work|assignments?|available)\b/i.test(text) ||
      (isWeek && (/\b(quiz|discussion)/i.test(text) || dateAbove === group.end));
    const isTopic = LABEL.test(text) && !/\bdue\b/i.test(text);
    const on = Boolean(dueTable) || (isWork(text) && !isTopic);
    const due = group.end && dueAtEnd ? [group.end] : group.dates;
    for (const date of due) add(title, date, time, on);
  }

  function readDatedLine(original, groups, i) {
    let line = original;
    const dateAbove = lastDate;
    const last = groups.at(-1);
    lastDate = last.end || last.dates.at(-1);
    // Is the date a label at the start of the line, with the work after it?
    const dateFirst = /^\W*(?:(?:week|wk|due(?: date)?|date)?\W*\d{0,2}\W*)$/i.test(
      line.slice(0, groups[0].from),
    );
    // "Week 2 | 9/1, 9/3 | Quiz 1 | 9/1": the class meets on the first dates, and the last is when
    // it's due.
    const endsWithDue =
      dateFirst &&
      groups.length > 1 &&
      !line.slice(last.to).trim() &&
      /\|[^|]*[a-z][^|]*\|/i.test(line.slice(groups[0].to, last.from));
    if (endsWithDue) {
      line = line.slice(0, last.from);
      groups = [{ ...groups[0], dates: last.dates, end: last.end }];
    }
    rowDate = dateFirst ? groups[0].end || groups[0].dates.at(-1) : '';
    daysOff.push(...readDaysOff(line, groups, dateFirst));

    const isOnlyGroup = groups.length === 1;
    groups.forEach((group, k) => {
      const after = line.slice(group.to, groups[k + 1]?.from ?? line.length);
      let text = textFor(line, groups, k, dateFirst);
      const time =
        timeIn(withoutMeetings(after).slice(0, 40)) ||
        timeIn(after.slice(0, 40)) ||
        (isOnlyGroup ? timeIn(withoutMeetings(line)) || timeIn(line) : '');

      // A date on a line of its own goes with the line above it or below it.
      if (dateFirst && isOnlyGroup && !isTableRow(line) && !cleanTitle(text)) {
        const above = lines[i - 1] || '';
        const below = lines[i + 1] || '';
        if (/\b(due|on|by)\W*$|:$/i.test(above) && !hasDate(above)) text = above;
        else if (below && !hasDate(below) && !isTableRow(below)) text = below;
      }
      for (const item of splitItems(text)) readItem(item, group, { line, groups, time, dateAbove });
    });
  }

  lines.forEach((original, i) => {
    let line = original;
    topic = line.match(/^\W*([A-Z][^.:|!?]{3,50}):(?:\s|$)/)?.[1] || topic;
    noteTable(line);
    if (isTableRow(line) && hasDate(line)) {
      const rest = takeDueCells(line);
      if (rest !== splitCells(line).join(' | ')) {
        line = rest;
        if (!hasDate(line)) {
          readSplitRow(line, lines[i - 1]);
          return;
        }
      }
    }
    const weekly = readWeekly(line);
    if (weekly && !repeats.some((x) => x.title.toLowerCase() === weekly.title.toLowerCase())) {
      repeats.push(weekly);
    }
    const groups = groupDates(line, readDate);
    if (groups.length) readDatedLine(line, groups, i);
    else readUndatedLine(line, lines[i + 1]);
  });

  dates.sort((a, b) => a.date.localeCompare(b.date));
  return { dates, repeats: repeats.slice(0, MOST_REPEATS), daysOff };
}
