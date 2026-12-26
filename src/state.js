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
  income: 0,
  spend: [],
});

export const state = {
  planner: blankPlanner(),
  /** Results of a syllabus import, waiting for the person to check them. */
  review: null,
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

export function samplePlanner() {
  const c = (n, i, target, p) => ({
      id: 'c' + i,
      name: n,
      color: CLASS_COLORS[i],
      target,
      parts: p.map(([n, w, s]) => ({ id: newId(), n, w, s })),
    }),
    t = (title, cid, n, time = '') => ({
      id: newId(),
      title,
      cid,
      date: daysFromToday(n),
      time,
      done: false,
    });
  return {
    v: 1,
    sample: true,
    classes: [
      c('Data Structures', 0, 90, [
        ['Homework', 30, 94],
        ['Midterm', 30, 86],
        ['Final', 40, ''],
      ]),
      c('Calculus III', 1, 80, [
        ['Quizzes', 20, 78],
        ['Exams 1 and 2', 50, 81],
        ['Final', 30, ''],
      ]),
      c('Astronomy', 2, 90, [
        ['Labs', 40, 97],
        ['Midterm', 30, 91],
        ['Final', 30, ''],
      ]),
      c('English Comp II', 3, 90, [
        ['Reading responses', 25, 95],
        ['Papers 1 and 2', 45, 88],
        ['Portfolio', 30, ''],
      ]),
      c('US History', 4, 80, [
        ['Discussion posts', 20, 90],
        ['Exams 1 and 2', 50, 74],
        ['Final', 30, ''],
      ]),
    ],
    tasks: [
      t('Read chapter 4', 'c2', -1),
      t('Quiz 5', 'c1', 0, '14:00'),
      t('Linked list lab', 'c0', 1, '23:59'),
      t('Moon phase log', 'c2', 2),
      t('Problem set 6', 'c1', 3, '23:59'),
      t('Hash table project', 'c0', 5, '23:59'),
      t('Exam 2', 'c1', 9, '10:00'),
      t('Observation report', 'c2', 12),
      t('Discussion post', 'c4', 0, '23:59'),
      t('Paper 2 draft', 'c3', 2, '17:00'),
      t('Chapter 9 reading', 'c4', 4),
      t('Reading response 6', 'c3', 6, '23:59'),
      t('Exam 2', 'c4', 10, '09:00'),
      t('Paper 2 final', 'c3', 13, '23:59'),
    ],
    income: 600,
    limits: { Food: 200, Gas: 75, Bills: 50, Fun: 60, Other: 20 },
    spend: [
      ['Phone bill', 45, 'Bills', 20],
      ['Lab notebook', 18.5, 'School', 17],
      ['Groceries', 62.35, 'Food', 14],
      ['Gas', 38, 'Gas', 12],
      ['Movie night', 16, 'Fun', 9],
      ['Pizza', 14.25, 'Food', 7],
      ['Groceries', 54.8, 'Food', 5],
      ['Gas', 35.5, 'Gas', 3],
      ['Haircut', 25, 'Other', 2],
      ['Coffee', 5.75, 'Food', 0],
    ].map(([what, amt, cat, n]) => ({
      id: newId(),
      what,
      amt,
      cat,
      date:
        daysFromToday(-n).slice(0, 7) === daysFromToday(0).slice(0, 7)
          ? daysFromToday(-n)
          : daysFromToday(0),
    })),
  };
}
