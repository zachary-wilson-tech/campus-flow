// Starts the app and connects the buttons and forms to the planner.
import { $, newId } from './lib/text.js';
import { daysFromToday } from './lib/dates.js';
import { correctionTo, isSpending } from './lib/budget.js';
import { setGradingMode } from './lib/grades.js';
import { repeatDates } from './lib/repeat.js';
import {
  blankPlanner,
  CATEGORIES,
  findClass,
  loadLocal,
  newClass,
  samplePlanner,
  state,
  STORAGE_KEY,
} from './state.js';
import { commit, save, undoable, undoLast } from './actions.js';
import { plannerChangedElsewhere } from './cloud.js';
import { startAccounts } from './account.js';
import './backup.js';
import './import.js';
import { drawPlan, startPlan } from './plan.js';
import {
  draw,
  drawBudget,
  drawMonth,
  drawNeeds,
  drawTasks,
  isTypingGrades,
  onDraw,
  openTaskDialog,
  renderAnswer,
  route,
  view,
} from './views.js';

$('add').onclick = () => openTaskDialog();
$('tcancel').onclick = () => $('dlg').close();
/** The other items in the same weekly series, from this one on. */
const laterInSeries = (task) =>
  state.planner.tasks.filter((t) => t.series === task.series && t.date >= task.date);

$('tevery').onchange = (e) => {
  const repeats = e.target.value !== '0';
  $('tuntilbox').hidden = !repeats;
  $('tuntil').required = repeats;
};

$('tform').onsubmit = (e) => {
  e.preventDefault();
  const { tasks } = state.planner;
  const values = {
    title: $('ttitle').value.trim(),
    cid: $('tclass').value,
    date: $('tdate').value,
    time: $('ttime').value,
  };
  if (!values.title) return;
  $('dlg').close();

  const editing = tasks.find((t) => t.id === view.editingTask);
  if (editing) {
    const { title, cid, time } = values; // Later ones keep their own dates.
    const others = $('tlaterbox').checked ? laterInSeries(editing) : [];
    for (const task of others) Object.assign(task, { title, cid, time });
    Object.assign(editing, values);
    commit();
    return;
  }

  const weeks = +$('tevery').value;
  const dates = weeks ? repeatDates(values.date, $('tuntil').value, weeks) : [values.date];
  if (dates.length < 2) {
    tasks.push({ id: newId(), done: false, ...values });
    commit();
    return;
  }
  const series = newId();
  undoable(`Added ${dates.length} dates.`, () => {
    for (const date of dates) tasks.push({ id: newId(), done: false, ...values, date, series });
  });
};
$('tdel').onclick = () => {
  $('dlg').close();
  undoable(
    'Deleted.',
    () => (state.planner.tasks = state.planner.tasks.filter((t) => t.id !== view.editingTask)),
  );
};
$('tdellater').onclick = () => {
  $('dlg').close();
  const task = state.planner.tasks.find((t) => t.id === view.editingTask);
  if (!task) return; // Another device deleted it while this was open.
  const gone = new Set(laterInSeries(task));
  undoable(`Deleted ${gone.size}.`, () => {
    state.planner.tasks = state.planner.tasks.filter((t) => !gone.has(t));
  });
};
$('undo').onclick = undoLast;
$('fresh').onclick = () => undoable('Sample cleared.', () => (state.planner = blankPlanner()));
$('wipe').onclick = () => undoable('Everything erased.', () => (state.planner = blankPlanner()));
$('filter').onchange = drawTasks;
$('q').oninput = drawTasks;

// Buttons drawn from the planner's data say what they do in a data attribute, such as data-edit.
// `course` is the class a button is in, if any.
const BUTTONS = {
  edit: (id) => openTaskDialog(state.planner.tasks.find((t) => t.id === id)),
  addon: (day) => openTaskDialog(null, day),
  day(day) {
    view.pickedDay = day;
    drawMonth();
    $('cal').querySelector(`[data-day="${day}"]`).focus(); // The one that was pressed was redrawn.
  },
  m(months) {
    const { month } = view;
    view.month =
      months === '0'
        ? new Date()
        : new Date(month.getFullYear(), month.getMonth() + Number(months), 1);
    drawMonth();
  },
  dels(id) {
    undoable('Removed.', () => {
      state.planner.spend = state.planner.spend.filter((s) => s.id !== id);
    });
  },
  delc(_, course) {
    undoable('Class removed. Its due dates are kept.', () => {
      state.planner.classes = state.planner.classes.filter((c) => c !== course);
      for (const task of state.planner.tasks) if (task.cid === course.id) task.cid = '';
    });
  },
  delp(_, course, button) {
    const { p: id } = button.closest('[data-p]').dataset;
    undoable('Removed.', () => {
      course.parts = course.parts.filter((p) => p.id !== id);
    });
  },
  addp(_, course) {
    course.parts.push({ id: newId(), n: '', w: '', s: '' });
    commit();
    $('classes').querySelector(`[data-c="${course.id}"] .part:last-of-type input`)?.focus();
  },
  t(target, course) {
    course.target = Number(target);
    commit();
  },
};
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const action = Object.keys(button.dataset).find((name) => Object.hasOwn(BUTTONS, name));
  const course = findClass(button.closest('[data-c]')?.dataset.c);
  if (action) BUTTONS[action](button.dataset[action], course, button);
});

document.addEventListener('change', ({ target }) => {
  if ('mode' in target.dataset) {
    setGradingMode(findClass(target.closest('[data-c]').dataset.c), target.value);
    commit();
  } else if (target.dataset.done) {
    const task = state.planner.tasks.find((t) => t.id === target.dataset.done);
    if (task) task.done = target.checked;
    commit();
  }
});

// Typing in Grades saves as it goes, and redraws only the answer beside it.
$('classes').addEventListener('input', ({ target }) => {
  const card = target.closest('[data-c]');
  const course = findClass(card.dataset.c);
  if (!course) return;
  const { value } = target;
  const field = target.dataset.f;
  if ('rename' in target.dataset) {
    if (value.trim()) course.name = value.trim(); // Never leave a class without a name.
  } else if ('target' in target.dataset) {
    course.target = Number(value);
  } else if (field) {
    const part = course.parts.find((p) => p.id === target.closest('[data-p]').dataset.p);
    if (!part) return;
    part[field] = field === 'n' || value === '' ? value : Number(value);
  } else return;
  save();
  card.querySelector('.out').innerHTML = renderAnswer(course);
  drawNeeds();
});
$('newclass').onsubmit = (e) => {
  e.preventDefault();
  const name = $('cname').value.trim();
  if (!name) return;
  state.planner.classes.push(newClass(name));
  $('cname').value = '';
  commit();
};
function setPayday(change) {
  const payday = { date: '', every: 'twoweeks', aside: 0, ...state.planner.payday, ...change };
  state.planner.payday = payday.date || payday.aside ? payday : null;
  save();
  drawBudget();
}
$('pdate').onchange = (e) => setPayday({ date: e.target.value, every: $('pevery').value });
$('pevery').onchange = (e) => setPayday({ every: e.target.value });
$('paside').oninput = (e) => setPayday({ aside: Math.max(0, Number(e.target.value)) });

const addEntry = (entry) =>
  state.planner.spend.push({ id: newId(), date: daysFromToday(0), cat: 'Other', ...entry });

$('fix').onsubmit = (e) => {
  e.preventDefault();
  const isFirst = state.planner.spend.every(isSpending);
  const amt = correctionTo(state.planner.spend, Number($('fixamt').value));
  $('fixamt').value = '';
  if (!amt && !isFirst) return; // It already matches.
  undoable('Balance updated.', () =>
    addEntry({ what: isFirst ? 'Starting money' : 'Balance update', amt, kind: 'fix' }),
  );
};
$('cats').addEventListener('input', ({ target }) => {
  const limits = {
    ...state.planner.limits,
    [target.closest('[data-cat]').dataset.cat]: +target.value,
  };
  // Always in the same order, so sync doesn't see a change where there isn't one.
  state.planner.limits = Object.fromEntries(
    CATEGORIES.filter((c) => limits[c] > 0).map((c) => [c, limits[c]]),
  );
  save();
  drawBudget();
});
const isMoneyIn = () => new FormData($('spend')).get('kind') === 'in';
$('spend').onchange = () => {
  $('scatl').hidden = isMoneyIn();
  $('swhat').placeholder = isMoneyIn() ? 'Paycheck' : 'Groceries';
};
$('spend').onsubmit = (e) => {
  e.preventDefault();
  const amt = Number($('samt').value);
  if (!(amt > 0)) return;
  const what = $('swhat').value.trim();
  if (isMoneyIn()) addEntry({ what: what || 'Money in', amt, kind: 'in' });
  else addEntry({ what: what || 'Spending', amt, cat: $('scat').value });
  $('swhat').value = $('samt').value = '';
  $('swhat').focus();
  commit();
};
// Redraws were held back while someone typed in Grades, so catch up when they leave.
$('classes').addEventListener('focusout', () =>
  setTimeout(() => {
    if (!$('classes').contains(document.activeElement)) draw(); // A new name shows everywhere.
  }, 0),
);

$('demo').onclick = () => {
  state.planner = samplePlanner();
  commit();
};
$('byhand').onclick = () => {
  location.hash = 'grades';
  setTimeout(() => $('cname').focus(), 60);
};

addEventListener('hashchange', route);

// A tab left open overnight still says "Today" for yesterday until it's redrawn.
let lastDrawn = daysFromToday(0);
const redrawOnNewDay = () => {
  if (document.hidden || daysFromToday(0) === lastDrawn) return;
  lastDrawn = daysFromToday(0);
  draw({ keepGrades: isTypingGrades() });
};
document.addEventListener('visibilitychange', redrawOnNewDay);
setInterval(redrawOnNewDay, 60_000);

// Two tabs share one saved planner. Without this, each would save over the other's changes.
addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  loadLocal();
  plannerChangedElsewhere();
  draw({ keepGrades: isTypingGrades() });
});

// Keeps a copy of the app on the device, so it opens without a connection. See sw.js.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {}); // It still works online without it.
}

onDraw(drawPlan);
startPlan();
loadLocal();
route();
draw();
startAccounts();
