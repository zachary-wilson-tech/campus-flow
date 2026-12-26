// Everything that draws the page from the planner data. Nothing here changes the data.
// Anything a user typed goes through escapeHtml before it reaches innerHTML.
import { $, escapeHtml, formatMoney } from './lib/text.js';
import {
  daysFromToday,
  formatDate,
  formatTime,
  parseDate,
  relativeDay,
  toISODate,
} from './lib/dates.js';
import { computeGrade, isScored, round2, toPercentParts } from './lib/grades.js';
import { byDueDate, CATEGORIES, classColor, findClass, state } from './state.js';

/** What the person is looking at. Not saved. */
export const view = { month: new Date(), pickedDay: null, editingTask: null };

const renderTask = (t) =>
  `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-done="${escapeHtml(t.id)}" ${t.done ? 'checked' : ''} aria-label="Done: ${escapeHtml(t.title)}"><span class="dot" style="--c:${escapeHtml(classColor(t))}"></span><span class="t">${escapeHtml(t.title)}<small>${escapeHtml([findClass(t.cid)?.name, formatTime(t.time)].filter(Boolean).join(', '))}</small></span><span class="when ${!t.done && t.date < daysFromToday(0) ? 'late' : ''}">${t.done ? 'Done' : relativeDay(t.date)}</span><button class="plain" data-edit="${escapeHtml(t.id)}" aria-label="Edit ${escapeHtml(t.title)}">Edit</button></div>`;

export function describeNeed(c) {
  const pts = c.mode === 'points',
    g = computeGrade(toPercentParts(c), +c.target || 0);
  if (!c.parts.length || !g.tot)
    return {
      big: '?',
      msg: pts ? 'Add the points each thing is worth.' : 'Add your grading weights.',
    };
  if (g.need === null)
    return { big: g.now.toFixed(1) + '%', msg: 'Final grade. Everything is graded.' };
  if (g.need <= 0) return { big: '0%', msg: `You already have ${c.target}% locked in.` };
  const left = c.parts.filter((p) => !isScored(p.s) && +p.w),
    on = left.length === 1 ? left[0].n || "what's left" : "average on what's left";
  return {
    pts: pts
      ? `${Math.ceil((g.need * g.rest) / 100 - 1e-9)} of the ${round2(g.rest)} points left`
      : '',
    big: (Math.ceil(g.need * 10 - 1e-9) / 10).toFixed(1) + '%',
    msg:
      g.need > 100
        ? `on ${on}. Out of reach for ${c.target}% without extra credit.`
        : `on ${on} to finish with ${c.target}%.`,
  };
}

export function renderAnswer(c) {
  const g = computeGrade(toPercentParts(c), +c.target || 0),
    n = describeNeed(c);
  return `<strong>${n.big}</strong>${n.pts ? `<p class="pts">${n.pts}</p>` : ''}<p>${escapeHtml(n.msg)}</p><p style="margin-top:12px">${g.now === null ? 'No scores yet.' : 'Grade so far: ' + g.now.toFixed(1) + '%'}</p>${c.mode !== 'points' && g.tot && Math.abs(g.tot - 100) > 0.01 ? `<p style="margin-top:8px;font-weight:600">Weights add up to ${+g.tot.toFixed(2)}%, not 100%. Check your syllabus.</p>` : ''}`;
}

export function drawNeeds() {
  $('needs').innerHTML =
    state.planner.classes
      .map((c) => {
        const n = describeNeed(c);
        return `<div class="need"><div class="row" style="align-items:center"><span class="dot" style="--c:${escapeHtml(c.color)}"></span><b>${escapeHtml(c.name)}</b></div><strong>${n.big}</strong><p class="soft">${escapeHtml(n.msg)}</p></div>`;
      })
      .join('') || '<p class="empty">Add a class under Grades to see this.</p>';
}

export function drawTasks() {
  const f = $('filter').value,
    q = $('q').value.toLowerCase();
  const l = state.planner.tasks
    .filter((t) => (!f || t.cid === f) && t.title.toLowerCase().includes(q))
    .sort((a, b) => a.done - b.done || byDueDate(a, b));
  $('tasks').innerHTML =
    l.map(renderTask).join('') ||
    `<p class="empty">${state.planner.tasks.length ? 'Nothing matches.' : 'Nothing due yet. Add a due date or import your calendar.'}</p>`;
}

export function drawClasses() {
  $('classes').innerHTML =
    state.planner.classes
      .map(
        (c) =>
          `<div class="cls" data-c="${escapeHtml(c.id)}"><div class="work"><div class="row between top"><h3 class="name"><span class="dot" style="--c:${escapeHtml(c.color)}"></span><input data-rename maxlength="100" value="${escapeHtml(c.name)}" aria-label="Class name"></h3><button class="plain" data-delc>Remove class</button></div><div class="parts"><label style="max-width:260px;margin:0 0 10px">Graded by<select data-mode><option value="percent">Percent weights</option><option value="points" ${c.mode === 'points' ? 'selected' : ''}>Points</option></select></label><div class="part soft"><span>Graded work</span><span>${c.mode === 'points' ? 'Out of' : 'Weight %'}</span><span>${c.mode === 'points' ? 'You got' : 'Score %'}</span><span></span></div>${c.parts.map((p) => `<div class="part" data-p="${escapeHtml(p.id)}"><input data-f="n" maxlength="100" value="${escapeHtml(p.n)}" aria-label="Name"><input data-f="w" type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(p.w)}" aria-label="${c.mode === 'points' ? 'Points possible' : 'Weight percent'}"><input data-f="s" type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(p.s)}" aria-label="${c.mode === 'points' ? 'Points earned' : 'Score percent'}"><button class="plain" data-delp aria-label="Remove ${escapeHtml(p.n)}">✕</button></div>`).join('')}<button data-addp style="margin-top:12px">Add graded work</button></div></div><div class="ans"><p>You need</p><div class="out">${renderAnswer(c)}</div><label style="margin-top:16px">Target grade %<input data-target type="number" min="0" inputmode="decimal" value="${escapeHtml(c.target)}"></label><div class="row" style="margin-top:10px"><button data-t="90">A 90</button><button data-t="80">B 80</button><button data-t="70">C 70</button></div></div></div>`,
      )
      .join('') || '<p class="empty">Add your first class below.</p>';
}

export function drawMonth() {
  const y = view.month.getFullYear(),
    m = view.month.getMonth(),
    st = new Date(y, m, 1);
  $('mname').textContent = st.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  let h = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    .map((d) => `<div class="h">${d}</div>`)
    .join('');
  const n = Math.ceil((st.getDay() + new Date(y, m + 1, 0).getDate()) / 7) * 7;
  for (let i = 0; i < n; i++) {
    const d = new Date(y, m, 1 - st.getDay() + i),
      k = toISODate(d),
      l = state.planner.tasks.filter((t) => t.date === k).sort(byDueDate);
    h += `<button class="cell ${d.getMonth() !== m ? 'off' : ''} ${k === daysFromToday(0) ? 'now' : ''}" data-day="${k}"><b>${d.getDate()}</b>${l
      .slice(0, 3)
      .map((t) => `<i style="--c:${escapeHtml(classColor(t))}">${escapeHtml(t.title)}</i>`)
      .join('')}${l.length > 3 ? `<small>+${l.length - 3}</small>` : ''}</button>`;
  }
  $('cal').innerHTML = h;
  $('picked').innerHTML = view.pickedDay
    ? `<div class="row between"><h3>${formatDate(view.pickedDay, { weekday: 'long', month: 'long', day: 'numeric' })}</h3><button data-addon="${view.pickedDay}">Add due date</button></div>` +
      (state.planner.tasks
        .filter((t) => t.date === view.pickedDay)
        .sort(byDueDate)
        .map(renderTask)
        .join('') || '<p class="empty">Nothing due.</p>')
    : '<p class="soft">Pick a day to see or add due dates.</p>';
}

export function drawBudget() {
  const mk = daysFromToday(0).slice(0, 7),
    l = state.planner.spend.filter((s) => s.date.startsWith(mk)).reverse(),
    sum = l.reduce((a, s) => a + s.amt, 0),
    left = state.planner.income - sum,
    d = new Date(),
    days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
  $('left').textContent = formatMoney(left);
  $('left').classList.toggle('over', left < 0);
  $('daily').textContent =
    left > 0
      ? `About ${formatMoney(left / days)} a day for the ${days} day${days > 1 ? 's' : ''} left.`
      : state.planner.income
        ? "You've spent this month's money."
        : 'Set your monthly amount to start.';
  $('cash').hidden = !state.planner.income;
  $('cash').innerHTML =
    `Left to spend this month<strong class="${left < 0 ? 'over' : ''}">${formatMoney(left)}</strong><span class="soft">${left > 0 ? 'About ' + formatMoney(left / days) + ' a day' : "You've spent this month's money"}</span>`;
  if (document.activeElement !== $('income')) $('income').value = state.planner.income || '';
  $('spent').innerHTML =
    l
      .map(
        (s) =>
          `<div class="task"><span class="t">${escapeHtml(s.what)}<small>${escapeHtml(s.cat)}, ${formatDate(s.date, { month: 'short', day: 'numeric' })}</small></span><b>${formatMoney(s.amt)}</b><button class="plain" data-dels="${escapeHtml(s.id)}" aria-label="Remove ${escapeHtml(s.what)}">✕</button></div>`,
      )
      .join('') || '<p class="empty">No spending logged this month.</p>';
  const by = {},
    lim = state.planner.limits || {};
  l.forEach((s) => (by[s.cat] = (by[s.cat] || 0) + s.amt));
  if (!$('cats').firstChild)
    $('cats').innerHTML = CATEGORIES.map(
      (c) =>
        `<div class="cat" data-cat="${c}"><div class="row"><span><b>${c}</b> <span class="amt"></span></span><label>of $<input id="lim-${c}" type="number" min="0" step="1" inputmode="decimal" placeholder="none" aria-label="${c} limit for the month"></label></div><div class="bar"><div></div></div></div>`,
    ).join('');
  for (const e of $('cats').children) {
    const c = e.dataset.cat,
      v = by[c] || 0,
      m = +lim[c] || 0,
      i = e.querySelector('input'),
      bar = e.querySelector('.bar'),
      amt = e.querySelector('.amt');
    amt.textContent = formatMoney(v) + (m && v > m ? `, ${formatMoney(v - m)} over` : '');
    amt.classList.toggle('over', m > 0 && v > m);
    if (document.activeElement !== i) i.value = m || '';
    bar.hidden = !m;
    bar.classList.toggle('full', v > m);
    bar.firstChild.style.width = (m ? Math.min(100, (v / m) * 100) : 0) + '%';
  }
  const tot = CATEGORIES.reduce((a, c) => a + (+lim[c] || 0), 0);
  $('limsum').textContent =
    tot && state.planner.income && tot > state.planner.income
      ? `Your limits add up to ${formatMoney(tot)}, which is more than the ${formatMoney(state.planner.income)} you have.`
      : '';
}

const listeners = [];
/** Runs a function after every redraw, for parts of the page that draw themselves. */
export const onDraw = (listener) => listeners.push(listener);

/** Redraws everything. `keepGrades` leaves the Grades inputs alone while someone is typing in them. */
export function draw({ keepGrades = false } = {}) {
  const t0 = daysFromToday(0),
    wk = state.planner.tasks.filter(
      (t) => !t.done && t.date >= t0 && t.date <= daysFromToday(6),
    ).length,
    late = state.planner.tasks.filter((t) => !t.done && t.date < t0).length;
  $('sample').hidden = !state.planner.sample;
  const none =
    !state.planner.sample && !state.planner.classes.length && !state.planner.tasks.length;
  $('start').parentNode.hidden = !none;
  $('full').hidden = none;
  const tc = $('tclass').value;
  $('headline').textContent =
    (wk
      ? `${wk} thing${wk > 1 ? 's' : ''} due in the next 7 days`
      : 'Nothing due in the next 7 days') + (late ? `, ${late} late` : '');
  $('days').innerHTML = [0, 1, 2, 3, 4, 5, 6]
    .map((n) => {
      const k = daysFromToday(n);
      return `<div class="day ${n ? '' : 'now'}"><span>${n ? formatDate(k, { weekday: 'short' }) : 'Today'}</span><b>${parseDate(k).getDate()}</b><div class="list">${state.planner.tasks
        .filter((t) => t.date === k)
        .sort(byDueDate)
        .map(
          (t) =>
            `<button class="chip ${t.done ? 'done' : ''}" style="--c:${escapeHtml(classColor(t))}" data-edit="${escapeHtml(t.id)}">${escapeHtml(t.title)}</button>`,
        )
        .join('')}</div></div>`;
    })
    .join('');
  const f = $('filter').value,
    o = state.planner.classes
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
      .join('');
  $('filter').innerHTML = '<option value="">All</option>' + o;
  $('filter').value = findClass(f) ? f : '';
  $('tclass').innerHTML = '<option value="">No class</option>' + o;
  $('tclass').value = findClass(tc) ? tc : '';
  drawTasks();
  drawNeeds();
  if (!keepGrades) drawClasses();
  drawMonth();
  drawBudget();
  for (const listener of listeners) listener();
}

export function route() {
  const v = ['week', 'month', 'plan', 'grades', 'budget', 'data'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'week';
  for (const s of document.querySelectorAll('main>section')) s.hidden = s.id !== 'v-' + v;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + v) {
      a.setAttribute('aria-current', 'page');
      a.parentNode.scrollLeft = a.offsetLeft - a.parentNode.offsetLeft - 60;
    } else a.removeAttribute('aria-current');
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
