// Everything that draws the page from the planner data. Nothing here changes the data.
// Anything a user typed goes through escapeHtml before it reaches innerHTML.
import { $, escapeHtml, formatMoney, plural, safeColor } from './lib/text.js';
import {
  daysFromToday,
  formatDate,
  formatTime,
  parseDate,
  relativeDay,
  toISODate,
} from './lib/dates.js';
import { addsUpTo100, computeGrade, isScored, round2, toPercentParts } from './lib/grades.js';
import { byDueDate, CATEGORIES, classColor, findClass, state } from './state.js';

/** What the person is looking at. Not saved. */
export const view = { month: new Date(), pickedDay: null, editingTask: null };

function renderTask(task) {
  const { id, title, done } = task;
  const details = [findClass(task.cid)?.name, formatTime(task.time)].filter(Boolean).join(', ');
  const isLate = !done && task.date < daysFromToday(0);
  return `
    <div class="task ${done ? 'done' : ''}">
      <input type="checkbox" data-done="${escapeHtml(id)}" ${done ? 'checked' : ''} aria-label="Done: ${escapeHtml(title)}">
      <span class="dot" style="--c:${classColor(task)}"></span>
      <span class="t">${escapeHtml(title)}<small>${escapeHtml(details)}</small></span>
      <span class="when ${isLate ? 'late' : ''}">${done ? 'Done' : relativeDay(task.date)}</span>
      <button class="plain" data-edit="${escapeHtml(id)}" aria-label="Edit ${escapeHtml(title)}">Edit</button>
    </div>`;
}

/** What to say about the score someone needs: a big number, and a sentence about it. */
export function describeNeed(course) {
  const isPoints = course.mode === 'points';
  const { total, rest, now, need } = computeGrade(toPercentParts(course), +course.target || 0);
  if (!total) {
    return {
      big: '?',
      message: isPoints ? 'Add the points each thing is worth.' : 'Add your grading weights.',
    };
  }
  if (need === null) {
    return { big: `${now.toFixed(1)}%`, message: 'Final grade. Everything is graded.' };
  }
  if (need <= 0) return { big: '0%', message: `You already have ${course.target}% locked in.` };

  const left = course.parts.filter((p) => !isScored(p.s) && +p.w);
  const on = left.length === 1 ? left[0].n || "what's left" : "average on what's left";
  // Rounded up, so doing exactly what it says is always enough.
  const roundUp = (n) => Math.ceil(n - 1e-9);
  return {
    big: `${(roundUp(need * 10) / 10).toFixed(1)}%`,
    points: isPoints ? `${roundUp((need * rest) / 100)} of the ${round2(rest)} points left` : '',
    message:
      need > 100
        ? `on ${on}. Out of reach for ${course.target}% without extra credit.`
        : `on ${on} to finish with ${course.target}%.`,
  };
}

export function renderAnswer(course) {
  const { total, now } = computeGrade(toPercentParts(course), +course.target || 0);
  const { big, points, message } = describeNeed(course);
  const isOff = course.mode !== 'points' && total && !addsUpTo100(total);
  return `
    <strong>${big}</strong>
    ${points ? `<p class="pts">${points}</p>` : ''}
    <p>${escapeHtml(message)}</p>
    <p class="more">${now === null ? 'No scores yet.' : `Grade so far: ${now.toFixed(1)}%`}</p>
    ${isOff ? `<p class="more"><b>Weights add up to ${round2(total)}%, not 100%. Check your syllabus.</b></p>` : ''}`;
}

export function drawNeeds() {
  const needs = state.planner.classes.map((course) => {
    const { big, message } = describeNeed(course);
    return `
      <div class="need">
        <div class="row middle">
          <span class="dot" style="--c:${safeColor(course.color)}"></span>
          <b>${escapeHtml(course.name)}</b>
        </div>
        <strong>${big}</strong>
        <p class="soft">${escapeHtml(message)}</p>
      </div>`;
  });
  $('needs').innerHTML =
    needs.join('') || '<p class="empty">Add a class under Grades to see this.</p>';
}

export function drawTasks() {
  const classId = $('filter').value;
  const search = $('q').value.trim().toLowerCase();
  const tasks = state.planner.tasks
    .filter((t) => (!classId || t.cid === classId) && t.title.toLowerCase().includes(search))
    .sort((a, b) => a.done - b.done || byDueDate(a, b));
  const empty = state.planner.tasks.length
    ? 'Nothing matches.'
    : 'Nothing due yet. Add a due date or import your calendar.';
  $('tasks').innerHTML = tasks.map(renderTask).join('') || `<p class="empty">${empty}</p>`;
}

function renderPart(part, isPoints) {
  const number = (field, label) =>
    `<input data-f="${field}" type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(part[field])}" aria-label="${label}">`;
  return `
    <div class="part" data-p="${escapeHtml(part.id)}">
      <input data-f="n" maxlength="100" value="${escapeHtml(part.n)}" aria-label="Name">
      ${number('w', isPoints ? 'Points possible' : 'Weight percent')}
      ${number('s', isPoints ? 'Points earned' : 'Score percent')}
      <button class="plain" data-delp aria-label="Remove ${escapeHtml(part.n)}">✕</button>
    </div>`;
}

function renderClass(course) {
  const isPoints = course.mode === 'points';
  return `
    <div class="cls" data-c="${escapeHtml(course.id)}">
      <div class="work">
        <div class="row between top">
          <h3 class="name">
            <span class="dot" style="--c:${safeColor(course.color)}"></span>
            <input data-rename maxlength="100" value="${escapeHtml(course.name)}" aria-label="Class name">
          </h3>
          <button class="plain" data-delc aria-label="Remove ${escapeHtml(course.name)}">Remove</button>
        </div>
        <div class="parts">
          <label class="mode">
            Graded by<select data-mode>
              <option value="percent">Percent weights</option>
              <option value="points" ${isPoints ? 'selected' : ''}>Points</option>
            </select>
          </label>
          <div class="part soft">
            <span>Graded work</span>
            <span>${isPoints ? 'Out of' : 'Weight %'}</span>
            <span>${isPoints ? 'You got' : 'Score %'}</span>
            <span></span>
          </div>
          ${course.parts.map((part) => renderPart(part, isPoints)).join('')}
          <button data-addp>Add graded work</button>
        </div>
      </div>
      <div class="ans">
        <p>You need</p>
        <div class="out">${renderAnswer(course)}</div>
        <label>
          Target grade %<input data-target type="number" min="0" inputmode="decimal" value="${escapeHtml(course.target)}">
        </label>
        <div class="row">
          <button data-t="90">A 90</button>
          <button data-t="80">B 80</button>
          <button data-t="70">C 70</button>
        </div>
      </div>
    </div>`;
}

function drawClasses() {
  $('classes').innerHTML =
    state.planner.classes.map(renderClass).join('') ||
    '<p class="empty">Add your first class below.</p>';
}

const MOST_IN_CELL = 3;
function renderMonthDay(date, month) {
  const day = toISODate(date);
  const tasks = state.planner.tasks.filter((t) => t.date === day).sort(byDueDate);
  const extra = tasks.length - MOST_IN_CELL;
  const spoken = [
    formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' }),
    tasks.length ? `${tasks.length} due: ${tasks.map((t) => t.title).join(', ')}` : 'nothing due',
  ].join(', ');
  const classes = [
    'cell',
    date.getMonth() !== month && 'off',
    day === daysFromToday(0) && 'now',
  ].filter(Boolean);
  return `
    <button class="${classes.join(' ')}" data-day="${day}" aria-pressed="${day === view.pickedDay}" aria-label="${escapeHtml(spoken)}">
      <b>${date.getDate()}</b>
      ${tasks
        .slice(0, MOST_IN_CELL)
        .map((t) => `<i style="--c:${classColor(t)}">${escapeHtml(t.title)}</i>`)
        .join('')}
      ${extra > 0 ? `<small>+${extra}</small>` : ''}
    </button>`;
}

export function drawMonth() {
  const year = view.month.getFullYear();
  const month = view.month.getMonth();
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((first.getDay() + daysInMonth) / 7) * 7;

  $('mname').textContent = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  $('cal').innerHTML =
    ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map((name) => `<div class="h">${name}</div>`)
      .join('') +
    Array.from({ length: cells }, (_, i) =>
      renderMonthDay(new Date(year, month, 1 - first.getDay() + i), month),
    ).join('');
  drawPickedDay();
}

function drawPickedDay() {
  const day = view.pickedDay;
  if (!day) {
    $('picked').innerHTML = '<p class="soft">Pick a day to see or add due dates.</p>';
    return;
  }
  const tasks = state.planner.tasks.filter((t) => t.date === day).sort(byDueDate);
  $('picked').innerHTML = `
    <div class="row between">
      <h3>${formatDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
      <button data-addon="${day}">Add due date</button>
    </div>
    ${tasks.map(renderTask).join('') || '<p class="empty">Nothing due.</p>'}`;
}

const renderSpending = (item) => `
  <div class="task">
    <span class="t">
      ${escapeHtml(item.what)}
      <small>${escapeHtml(item.cat)}, ${formatDate(item.date, { month: 'short', day: 'numeric' })}</small>
    </span>
    <b>${formatMoney(item.amt)}</b>
    <button class="plain" data-dels="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.what)}">✕</button>
  </div>`;

const sum = (numbers) => round2(numbers.reduce((total, n) => total + n, 0));

export function drawBudget() {
  const { income, spend, limits = {} } = state.planner;
  const thisMonth = daysFromToday(0).slice(0, 7);
  const spent = spend.filter((s) => s.date.startsWith(thisMonth)).reverse(); // Newest first.
  const left = round2(income - sum(spent.map((s) => s.amt)));
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const perDay = `About ${formatMoney(left / daysLeft)} a day`;
  const isOver = left < 0;

  $('left').textContent = formatMoney(left);
  $('left').classList.toggle('over', isOver);
  if (left > 0) $('daily').textContent = `${perDay} for the ${plural(daysLeft, 'day')} left.`;
  else if (income) $('daily').textContent = "You've spent this month's money.";
  else $('daily').textContent = 'Set your monthly amount to start.';

  $('cash').hidden = !income;
  $('cash').innerHTML = `
    Left to spend this month
    <strong class="${isOver ? 'over' : ''}">${formatMoney(left)}</strong>
    <span class="soft">${left > 0 ? perDay : "You've spent this month's money"}</span>`;

  if (document.activeElement !== $('income')) $('income').value = income || '';
  $('spent').innerHTML =
    spent.map(renderSpending).join('') || '<p class="empty">No spending logged this month.</p>';

  drawLimits(spent, limits);
  const totalLimits = sum(CATEGORIES.map((c) => +limits[c] || 0));
  $('limsum').textContent =
    income && totalLimits > income
      ? `Your limits add up to ${formatMoney(totalLimits)}, which is more than the ${formatMoney(income)} you have.`
      : '';
}

const renderLimit = (category) => `
  <div class="cat" data-cat="${category}">
    <div class="row">
      <span><b>${category}</b> <span class="amt"></span></span>
      <label>
        of $<input type="number" min="0" step="1" inputmode="decimal" placeholder="none" aria-label="${category} limit for the month">
      </label>
    </div>
    <div class="bar"><div></div></div>
  </div>`;

function drawLimits(spent, limits) {
  // Built once and then updated in place, so typing a limit doesn't lose the box.
  if (!$('cats').firstElementChild) $('cats').innerHTML = CATEGORIES.map(renderLimit).join('');
  for (const row of $('cats').children) {
    const category = row.dataset.cat;
    const used = sum(spent.filter((s) => s.cat === category).map((s) => s.amt));
    const limit = +limits[category] || 0;
    const isOver = limit > 0 && used > limit;
    const amount = row.querySelector('.amt');
    const input = row.querySelector('input');
    const bar = row.querySelector('.bar');

    amount.textContent = formatMoney(used) + (isOver ? `, ${formatMoney(used - limit)} over` : '');
    amount.classList.toggle('over', isOver);
    if (document.activeElement !== input) input.value = limit || '';
    bar.hidden = !limit;
    bar.classList.toggle('full', isOver);
    bar.firstElementChild.style.width = `${limit ? Math.min(100, (used / limit) * 100) : 0}%`;
  }
}

function renderWeekDay(n) {
  const day = daysFromToday(n);
  const tasks = state.planner.tasks.filter((t) => t.date === day).sort(byDueDate);
  const chips = tasks.map(
    (t) =>
      `<button class="chip ${t.done ? 'done' : ''}" style="--c:${classColor(t)}" data-edit="${escapeHtml(t.id)}">${escapeHtml(t.title)}</button>`,
  );
  return `
    <div class="day ${n ? '' : 'now'}">
      <span>${n ? formatDate(day, { weekday: 'short' }) : 'Today'}</span>
      <b>${parseDate(day).getDate()}</b>
      <div class="list">${chips.join('')}</div>
    </div>`;
}

function drawWeek() {
  const today = daysFromToday(0);
  const open = state.planner.tasks.filter((t) => !t.done);
  const soon = open.filter((t) => t.date >= today && t.date <= daysFromToday(6)).length;
  const late = open.filter((t) => t.date < today).length;
  $('headline').textContent =
    `${soon ? plural(soon, 'thing') : 'Nothing'} due in the next 7 days` +
    (late ? `, ${late} late` : '');
  $('days').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(renderWeekDay).join('');
}

/** Refills a list of classes without losing what was picked. */
function drawClassOptions(select, firstOption) {
  const picked = select.value;
  const options = state.planner.classes.map(
    (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`,
  );
  select.innerHTML = `<option value="">${firstOption}</option>${options.join('')}`;
  select.value = findClass(picked) ? picked : '';
}

/** True while someone is typing in Grades, when a redraw would take the box away from them. */
export const isTypingGrades = () => {
  const box = document.activeElement;
  return box?.tagName === 'INPUT' && $('classes').contains(box);
};

const listeners = [];
/** Runs a function after every redraw, for parts of the page that draw themselves. */
export const onDraw = (listener) => listeners.push(listener);

/** Redraws everything. `keepGrades` leaves the Grades inputs alone while someone is typing in them. */
export function draw({ keepGrades = false } = {}) {
  const { sample, classes, tasks } = state.planner;
  const isEmpty = !sample && !classes.length && !tasks.length;
  $('sample').hidden = !sample;
  $('start').parentNode.hidden = !isEmpty;
  $('full').hidden = isEmpty;
  drawClassOptions($('filter'), 'All');
  drawClassOptions($('tclass'), 'No class');
  drawWeek();
  drawTasks();
  drawNeeds();
  if (!keepGrades) drawClasses();
  drawMonth();
  drawBudget();
  for (const listener of listeners) listener();
}

const VIEWS = ['week', 'month', 'plan', 'grades', 'budget', 'data'];

/** Shows the section named in the address, such as #grades. */
export function route() {
  const asked = location.hash.slice(1);
  const name = VIEWS.includes(asked) ? asked : 'week';
  for (const section of document.querySelectorAll('main > section')) {
    section.hidden = section.id !== `v-${name}`;
  }
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash !== `#${name}`) {
      link.removeAttribute('aria-current');
      continue;
    }
    link.setAttribute('aria-current', 'page');
    const nav = link.parentNode;
    nav.scrollLeft = link.offsetLeft - nav.offsetLeft - 60; // On a phone, not every tab fits.
  }
}

export function openTaskDialog(t, date) {
  view.editingTask = t?.id || null;
  $('dtitle').textContent = t ? 'Edit due date' : 'Add due date';
  $('ttitle').value = t?.title || '';
  $('tclass').value = t?.cid || '';
  $('tdate').value = t?.date || date || daysFromToday(0);
  $('ttime').value = t?.time || '';
  $('tdel').hidden = !t;
  // A new item can repeat. One that already does can be changed or deleted along with later ones.
  $('trepeat').hidden = Boolean(t);
  $('tevery').value = '0';
  $('tuntil').value = '';
  $('tuntilbox').hidden = true;
  $('tuntil').required = false;
  $('tlater').hidden = !t?.series;
  $('tdellater').hidden = !t?.series;
  $('tlaterbox').checked = false;
  $('dlg').showModal();
}
