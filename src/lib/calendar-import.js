// Turns calendar events into due dates. Most of this is about Canvas, whose calendar feed has some
// habits a plain import gets wrong:
//  - Every lecture is an event, so a feed can be mostly class meetings.
//  - Titles end in a section code like "[MA-1713-04-202630]". Sections that were merged get a code
//    that says nothing about the class, like "[-XL-abc12-1265577]".
//  - Work due at 11:59 PM is written as an all-day event, with no time.
import { parseDate } from './dates.js';
import { newId, TEST } from './text.js';

const MAX_TITLE = 200;
const SECTION = /\s*\[([^[\]]+)\]\s*$/;
const COURSE_CODE = /\b([A-Z]{2,5})[-_ ]?(\d{3,4}[A-Z]?)\b/;

/** "MA-1713-04-202630" becomes "MA 1713". Codes that don't name a class give "". */
export function courseCode(text) {
  const m = text.startsWith('-XL-') ? null : text.match(COURSE_CODE);
  return m ? `${m[1]} ${m[2]}` : '';
}

/** Splits "Quiz 1 (CSE-1384-01 Data Structures (Fall 2026)) [CSE-1384-01]" into its pieces. */
export function splitCanvasTitle(raw) {
  const section = raw.match(SECTION)?.[1] || '';
  let title = raw.replace(SECTION, '').trim();
  // When a section has its own due date, Canvas adds the section's name to the title.
  const own = title.match(/^(.*\S)\s*\(([A-Z]{2,5}[-_ ]\d{3,4}\b.*)\)$/);
  if (own) title = own[1];
  return { title: title || raw, section, sectionName: own?.[2] || '' };
}

const isCanvas = (event) => /^event-(assignment|calendar-event)-/.test(event.uid || '');

/** Sorts events into work to add, by class, and class meetings to leave out. */
export function sortEvents(events) {
  const work = [];
  const meetings = [];
  const seen = {};
  const parsed = events.map((event) => {
    const src = event.title.slice(0, MAX_TITLE);
    if (!isCanvas(event)) return { ...event, src, title: src, section: '', names: '' };
    const { title, section, sectionName } = splitCanvasTitle(event.title);
    const lecture = event.uid.startsWith('event-calendar-event-');
    if (lecture) seen[section + title] = (seen[section + title] || 0) + 1;
    // The same assignment gets a new id if a section's date changes. The link keeps the real one.
    const assignment = event.url?.match(/#assignment_(\d+)/)?.[1];
    // A test marked 11:59 PM is often given in class, so its time is left for the student to add.
    const lateNight = !lecture && !event.time && !TEST.test(title);
    return {
      ...event,
      src,
      title: title.slice(0, MAX_TITLE),
      section: section || 'Canvas',
      names: sectionName || (lecture && courseCode(title) ? title : ''),
      lecture,
      time: lateNight ? '23:59' : event.time,
      guessedTime: lateNight,
      otherUid: assignment && `event-assignment-${assignment}`,
    };
  });
  for (const event of parsed) {
    // A meeting is named after the class or shows up week after week. One-off events, like a
    // review session, are kept.
    const meeting =
      event.lecture && (COURSE_CODE.test(event.title) || seen[event.section + event.title] > 3);
    (meeting ? meetings : work).push(event);
  }
  return { work, meetings };
}

const findTask = (tasks, event) =>
  event.uid &&
  tasks.find(
    (t) =>
      t.uid === event.uid ||
      (event.otherUid && t.uid === event.otherUid) ||
      `${t.id}@campusflow` === event.uid,
  );

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * One entry per Canvas class with something to add or update, each with a best guess at which of
 * the planner's classes it is. `known` means an earlier import already settled that.
 */
export function groupBySection(planner, { work, meetings }, today) {
  const groups = new Map();
  for (const event of work) {
    if (!event.section) continue;
    if (event.date < today && !findTask(planner.tasks, event)) continue;
    if (!groups.has(event.section)) groups.set(event.section, []);
    groups.get(event.section).push(event);
  }
  return [...groups].map(([section, events]) => {
    const names = [...work, ...meetings].find((e) => e.section === section && e.names)?.names || '';
    const code = courseCode(section) || courseCode(names);
    // "CSE-1384-01-202630 Data Structures (Fall 2026)" is called "Data Structures".
    const called = names
      .replace(/^\S+\s*/, '')
      .replace(/\s*\([^()]*\)\s*$/, '')
      .trim();
    const before = planner.tasks.find(
      (t) =>
        t.cid &&
        planner.classes.some((c) => c.id === t.cid) &&
        (t.src?.endsWith(`[${section}]`) || events.some((e) => findTask([t], e))),
    );
    const match = planner.classes.find((c) => {
      const name = squash(c.name);
      return (code && name.includes(squash(code))) || (called && name && name === squash(called));
    });
    return {
      section,
      events,
      code,
      called,
      known: !!before,
      cid: before?.cid || match?.id || '',
    };
  });
}

const DAYS_APART = 14;
/** The same work already added from a syllabus, if there is exactly one that fits. */
function sameWork(tasks, event, cid) {
  const names = [event.title, event.title.replace(/\s*\([^()]*\)$/, '')].map(squash);
  const found = tasks.filter(
    (t) =>
      cid &&
      t.cid === cid &&
      !t.uid &&
      names.includes(squash(t.title)) &&
      Math.abs(parseDate(t.date) - parseDate(event.date)) <= DAYS_APART * 864e5,
  );
  return found.length === 1 ? found[0] : null;
}

/**
 * Adds events to the planner, or updates the ones it already has. `classFor` gives the class id for
 * a Canvas section, or null to leave that section out.
 */
export function mergeEvents(planner, work, classFor, today) {
  const count = { added: 0, updated: 0, past: 0 };
  for (const event of work) {
    let cid;
    if (event.section) cid = classFor(event.section);
    else {
      const title = event.title.toLowerCase();
      cid = planner.classes.find((c) => c.name && title.includes(c.name.toLowerCase()))?.id || '';
    }
    if (cid === null) continue;

    const task = findTask(planner.tasks, event) || sameWork(planner.tasks, event, cid);
    if (!task) {
      if (event.date < today) {
        count.past++;
        continue;
      }
      planner.tasks.push({
        id: newId(),
        title: event.title,
        src: event.src,
        cid: cid || '',
        date: event.date,
        time: event.time,
        done: false,
        uid: event.uid || '',
      });
      count.added++;
      continue;
    }

    const before = JSON.stringify(task);
    // Keep a title the student has changed. One that still matches the calendar follows it.
    if (task.src && (task.title === task.src || task.title === splitCanvasTitle(task.src).title)) {
      task.title = event.title;
    }
    // Keep a time the student filled in, unless the calendar gives a real one or the day moved.
    const vague = !event.time || event.guessedTime;
    if (!(vague && task.time && task.date === event.date)) task.time = event.time;
    task.date = event.date;
    if (!task.cid && cid) task.cid = cid;
    if (event.uid && event.uid !== `${task.id}@campusflow`) {
      task.uid = event.uid;
      task.src = event.src;
    }
    if (JSON.stringify(task) !== before) count.updated++;
  }
  return count;
}
