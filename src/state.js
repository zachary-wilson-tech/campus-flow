// The planner's data, and saving it in this browser.
import { daysFromToday } from './lib/dates.js';
import { newId, safeColor } from './lib/text.js';

export const STORAGE_KEY = 'campus-flow-v1';
const CLASS_COLORS = ['#A8B8A2', '#E8B96A', '#8FB9C9', '#D99A86', '#B9A6CC', '#C9C46F'];
export const CATEGORIES = ['Food', 'Gas', 'Bills', 'School', 'Fun', 'Other'];

export const blankPlanner = () => ({
  v: 1,
  sample: false,
  classes: [],
  tasks: [],
  spend: [],
  limits: {},
  payday: null,
});

export const state = {
  planner: blankPlanner(),
  /** Results of a syllabus import, waiting for the person to check them. */
  review: null,
  /** A calendar import, waiting for the person to say which class is which. */
  calendar: null,
  /** The records before and after the last change that can be undone. See actions.js. */
  undo: null,
  /** What sync last agreed with the server, and whose planner this is. See sync-engine.js. */
  shadow: {},
  owner: '',
};

export function loadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return;
    const { _sh: shadow, _u: owner, ...planner } = saved;
    Object.assign(state, { planner, shadow: shadow || {}, owner: owner || '' });
  } catch {
    // Storage is blocked or damaged. Start empty rather than fail to open.
  }
}

export function saveLocal() {
  try {
    const { planner, shadow, owner } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...planner, _sh: shadow, _u: owner }));
  } catch {
    // Private browsing can refuse storage. The planner still works until the tab closes.
  }
}

/** Forgets everything on this device, so the next person to sign in here can't see it. */
export function clearLocal() {
  Object.assign(state, {
    planner: blankPlanner(),
    review: null,
    calendar: null,
    undo: null,
    shadow: {},
    owner: '',
  });
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was stored.
  }
}

export const findClass = (id) => state.planner.classes.find((c) => c.id === id);
export const classColor = (task) => safeColor(findClass(task.cid)?.color);
/** Sorts by date, then time, with untimed items last in their day. */
export const byDueDate = (a, b) =>
  (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));

export function newClass(name, parts) {
  const { classes } = state.planner;
  const used = classes.map((c) => c.color);
  return {
    id: newId(),
    name,
    color:
      CLASS_COLORS.find((c) => !used.includes(c)) ||
      CLASS_COLORS[classes.length % CLASS_COLORS.length],
    target: 90,
    parts: parts || ['Homework', 'Midterm', 'Final'].map((n) => ({ id: newId(), n, w: '', s: '' })),
  };
}

/** Made-up classes and dates, always set around today, for "See a sample". */
export function samplePlanner() {
  const course = (id, name, color, target, parts) => ({
    id,
    name,
    color,
    target,
    parts: parts.map(([n, w, s]) => ({ id: newId(), n, w, s })),
  });
  const task = (title, cid, daysAway, time = '') => ({
    id: newId(),
    title,
    cid,
    date: daysFromToday(daysAway),
    time,
    done: false,
  });
  const spent = (what, amt, cat, daysAgo) => ({
    id: newId(),
    what,
    amt,
    cat,
    date: daysFromToday(-daysAgo),
  });
  const received = (what, amt, daysAgo) => ({ ...spent(what, amt, 'Other', daysAgo), kind: 'in' });
  const [sage, gold, blue, coral, violet] = CLASS_COLORS;
  return {
    v: 1,
    sample: true,
    classes: [
      course('c0', 'Data Structures', sage, 90, [
        ['Homework', 30, 94],
        ['Midterm', 30, 86],
        ['Final', 40, ''],
      ]),
      course('c1', 'Calculus III', gold, 80, [
        ['Quizzes', 20, 78],
        ['Exams 1 and 2', 50, 81],
        ['Final', 30, ''],
      ]),
      course('c2', 'Astronomy', blue, 90, [
        ['Labs', 40, 97],
        ['Midterm', 30, 91],
        ['Final', 30, ''],
      ]),
      course('c3', 'English Comp II', coral, 90, [
        ['Reading responses', 25, 95],
        ['Papers 1 and 2', 45, 88],
        ['Portfolio', 30, ''],
      ]),
      course('c4', 'US History', violet, 80, [
        ['Discussion posts', 20, 90],
        ['Exams 1 and 2', 50, 74],
        ['Final', 30, ''],
      ]),
    ],
    tasks: [
      task('Read chapter 4', 'c2', -1),
      task('Quiz 5', 'c1', 0, '14:00'),
      task('Discussion post', 'c4', 0, '23:59'),
      task('Linked list lab', 'c0', 1, '23:59'),
      task('Moon phase log', 'c2', 2),
      task('Paper 2 draft', 'c3', 2, '17:00'),
      task('Problem set 6', 'c1', 3, '23:59'),
      task('Chapter 9 reading', 'c4', 4),
      task('Hash table project', 'c0', 5, '23:59'),
      task('Reading response 6', 'c3', 6, '23:59'),
      task('Exam 2', 'c1', 9, '10:00'),
      task('Exam 2', 'c4', 10, '09:00'),
      task('Observation report', 'c2', 12),
      task('Paper 2 final', 'c3', 13, '23:59'),
    ],
    limits: { Food: 200, Gas: 75, Bills: 50, Fun: 60, Other: 20 },
    payday: { date: daysFromToday(9), every: 'twoweeks', aside: 60 },
    spend: [
      received('Paycheck', 260, 21),
      spent('Phone bill', 45, 'Bills', 20),
      spent('Lab notebook', 18.5, 'School', 17),
      spent('Groceries', 62.35, 'Food', 14),
      spent('Gas', 38, 'Gas', 12),
      spent('Movie night', 16, 'Fun', 9),
      spent('Pizza', 14.25, 'Food', 7),
      received('Paycheck', 260, 6),
      spent('Groceries', 54.8, 'Food', 5),
      spent('Gas', 35.5, 'Gas', 3),
      spent('Haircut', 25, 'Other', 2),
      received('Sold a textbook', 30, 1),
      spent('Coffee', 5.75, 'Food', 0),
    ],
  };
}
