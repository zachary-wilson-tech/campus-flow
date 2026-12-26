// Starts the app and connects the buttons and forms to the planner.
import { $, newId } from './lib/text.js';
import { daysFromToday } from './lib/dates.js';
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
import { drawPlan, startPlan } from './plan.js';
import {
  draw,
  drawBudget,
  drawClasses,
  drawMonth,
  drawNeeds,
  drawTasks,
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
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset,
    c = findClass(b.closest('[data-c]')?.dataset.c);
  if (d.edit) openTaskDialog(state.planner.tasks.find((t) => t.id === d.edit));
  else if (d.addon) openTaskDialog(null, d.addon);
  else if (d.day) {
    view.pickedDay = d.day;
    drawMonth();
  } else if (d.m) {
    view.month =
      d.m === '0'
        ? new Date()
        : new Date(view.month.getFullYear(), view.month.getMonth() + +d.m, 1);
    drawMonth();
  } else if (d.dels)
    undoable(
      'Removed.',
      () => (state.planner.spend = state.planner.spend.filter((s) => s.id !== d.dels)),
    );
  else if (c && 'delc' in d)
    undoable('Class removed. Its due dates are kept.', () => {
      state.planner.classes = state.planner.classes.filter((x) => x !== c);
      state.planner.tasks.forEach((t) => {
        if (t.cid === c.id) t.cid = '';
      });
    });
  else if (c && 'delp' in d)
    undoable(
      'Removed.',
      () => (c.parts = c.parts.filter((p) => p.id !== b.closest('[data-p]').dataset.p)),
    );
  else if (c && 'addp' in d) {
    c.parts.push({ id: newId(), n: '', w: '', s: '' });
    commit();
  } else if (c && d.t) {
    c.target = +d.t;
    commit();
  }
});
document.addEventListener('change', (e) => {
  if ('mode' in e.target.dataset) {
    setGradingMode(findClass(e.target.closest('[data-c]').dataset.c), e.target.value);
    commit();
    return;
  }
  const i = e.target.dataset.done;
  if (i) {
    state.planner.tasks.find((t) => t.id === i).done = e.target.checked;
    commit();
  }
});
$('classes').addEventListener('input', (e) => {
  const box = e.target.closest('[data-c]'),
    c = findClass(box.dataset.c),
    v = e.target.value,
    f = e.target.dataset.f;
  if (c && 'rename' in e.target.dataset) {
    if (v.trim()) c.name = v.trim(); // Never leave a class without a name.
    save();
    drawNeeds();
    return;
  }
  if (!c || (!f && !('target' in e.target.dataset))) return;
  if (f) {
    const p = c.parts.find((p) => p.id === e.target.closest('[data-p]').dataset.p);
    if (!p) return;
    p[f] = f === 'n' || v === '' ? v : +v;
  } else c.target = +v;
  save();
  box.querySelector('.out').innerHTML = renderAnswer(c);
  drawNeeds();
});
$('newclass').onsubmit = (e) => {
  e.preventDefault();
  const n = $('cname').value.trim();
  if (!n) return;
  state.planner.classes.push(newClass(n));
  $('cname').value = '';
  commit();
};
$('income').oninput = (e) => {
  state.planner.income = +e.target.value || 0;
  save();
  drawBudget();
};
$('cats').addEventListener('input', (e) => {
  const c = e.target.closest('[data-cat]')?.dataset.cat;
  if (!c) return;
  const v = +e.target.value,
    o = { ...(state.planner.limits || {}) };
  if (v > 0) o[c] = v;
  else delete o[c];
  state.planner.limits = Object.fromEntries(CATEGORIES.filter((k) => o[k]).map((k) => [k, o[k]]));
  save();
  drawBudget();
});
$('spend').onsubmit = (e) => {
  e.preventDefault();
  const a = +$('samt').value;
  if (!(a > 0)) return;
  state.planner.spend.push({
    id: newId(),
    what: $('swhat').value.trim() || 'Spending',
    amt: a,
    cat: $('scat').value,
    date: daysFromToday(0),
  });
  $('swhat').value = $('samt').value = '';
  commit();
};
// Redraws were held back while someone typed in Grades, so catch up when they leave.
$('classes').addEventListener('focusout', () =>
  setTimeout(() => {
    if (!$('classes').contains(document.activeElement)) drawClasses();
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden || daysFromToday(0) === lastDrawn) return;
  lastDrawn = daysFromToday(0);
  draw();
});

// Two tabs share one saved planner. Without this, each would save over the other's changes.
addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  loadLocal();
  plannerChangedElsewhere();
  const typing = document.activeElement;
  draw({ keepGrades: typing?.tagName === 'INPUT' && $('classes').contains(typing) });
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
