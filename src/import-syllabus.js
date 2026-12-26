// Importing a syllabus: reads it, shows what it found, and adds what the person approves.
import { daysFromToday } from './lib/dates.js';
import { readDocument } from './lib/documents.js';
import { addsUpTo100, setGradingMode } from './lib/grades.js';
import { firstWeekday, repeatDates } from './lib/repeat.js';
import { parseSyllabus } from './lib/syllabus.js';
import { $, escapeHtml, newId, plural } from './lib/text.js';
import { undoable } from './actions.js';
import { blankPlanner, findClass, newClass, state } from './state.js';

const SEMESTER = 7 * 15; // Days, for weekly work when the syllabus gives no last date.
const WEEKDAYS = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];
const READ_ERRORS = {
  type: 'Use a PDF, .docx or text file.',
  net: "Couldn't load the file reader. Check your connection, or paste the text instead.",
};

export async function importSyllabus(file) {
  $('sylmsg').textContent = 'Reading your syllabus.';
  try {
    startReview(await readDocument(file));
  } catch (error) {
    state.review = null;
    drawSyllabusReview();
    $('sylmsg').textContent =
      READ_ERRORS[error.message] || "Couldn't read that file. Paste the text instead.";
  }
}
$('sylgo').onclick = () => startReview($('syltext').value);

function startReview(text) {
  const found = parseSyllabus(text, daysFromToday(0));
  const isEmpty = !found.dates.length && !found.weights.length && !found.repeats.length;
  if (isEmpty) {
    state.review = null;
    $('sylmsg').textContent =
      text.trim().length < 40
        ? "There's no readable text in that. If it's a scan, copy the schedule in by hand."
        : 'No dates or weights found. Try pasting just the schedule and grading sections.';
  } else {
    // Weekly work runs from the first date in the syllabus to the last, but never in the past.
    const today = daysFromToday(0);
    const first = found.dates.at(0)?.date;
    const last = found.dates.at(-1)?.date;
    state.review = {
      ...found,
      name: found.code,
      from: first > today ? first : today,
      until: last > today ? last : daysFromToday(SEMESTER),
    };
    $('sylmsg').textContent = '';
  }
  drawSyllabusReview();
}

/** The "every week" rows as one item per week. */
function weeklyItems() {
  const { repeats, daysOff } = state.review;
  const from = $('rvfrom')?.value;
  const until = $('rvuntil')?.value;
  if (!from || !until) return [];
  return repeats
    .filter((repeat) => repeat.on && repeat.title.trim())
    .flatMap(({ title, time, day }) => {
      const series = newId();
      const dates = repeatDates(firstWeekday(+day, from), until, 1, daysOff);
      return dates.map((date) => ({ title, date, time, on: true, series }));
    });
}

/** One row of the review. `data-k` and `data-i` say which list and item its inputs change. */
const renderRow = (list, i, item, inputs, className = 'rv') => `
  <div class="${className}" data-k="${list}" data-i="${i}">
    <input type="checkbox" data-r="on" ${item.on ? 'checked' : ''} aria-label="Include">
    ${inputs}
  </div>`;

const renderTime = (item) =>
  `<input data-r="time" type="time" value="${escapeHtml(item.time)}" aria-label="Time">`;

const renderDate = ([item, i]) =>
  renderRow(
    'dates',
    i,
    item,
    `<input data-r="title" maxlength="200" value="${escapeHtml(item.title)}" aria-label="What's due">
    <input data-r="date" type="date" value="${escapeHtml(item.date)}" aria-label="Date">
    ${renderTime(item)}`,
  );

const renderWeight = (item, i) =>
  renderRow(
    'weights',
    i,
    item,
    `<input data-r="n" maxlength="100" value="${escapeHtml(item.n)}" aria-label="Name">
    <input data-r="w" type="number" min="0" step="any" value="${escapeHtml(item.w)}" aria-label="${state.review.mode === 'points' ? 'Points' : 'Weight percent'}">`,
    'rv w',
  );

function renderRepeat(item, i) {
  const days = WEEKDAYS.map(
    (name, day) => `<option value="${day}" ${day === +item.day ? 'selected' : ''}>${name}</option>`,
  );
  return renderRow(
    'repeats',
    i,
    item,
    `<input data-r="title" maxlength="200" value="${escapeHtml(item.title)}" aria-label="What repeats">
    <select data-r="day" aria-label="Day of the week">${days.join('')}</select>
    ${renderTime(item)}`,
  );
}

function renderWeights({ weights, mode }) {
  if (!weights.length) {
    return '<p class="soft" style="margin-top:16px">No grading weights or points found. Add them under Grades.</p>';
  }
  return `
    <h3>${mode === 'points' ? 'Points' : 'Grading weights'}</h3>
    <p id="rvsum" class="soft"></p>
    ${weights.map(renderWeight).join('')}`;
}

function renderDates({ dates }) {
  const rows = dates.map((item, i) => [item, i]);
  const likely = rows.filter(([item]) => item.on);
  const others = rows.filter(([item]) => !item.on);
  const main = `
    <h3>Due dates</h3>
    <p class="soft">Check these against your syllabus. Fix or untick anything wrong.</p>
    ${likely.map(renderDate).join('')}`;
  const extra = `
    <details ${likely.length ? '' : 'open'}>
      <summary>${plural(others.length, 'other date')} that may not be graded work</summary>
      ${others.map(renderDate).join('')}
    </details>`;
  return (likely.length ? main : '') + (others.length ? extra : '');
}

function renderRepeats({ repeats, from, until }) {
  if (!repeats.length) return '';
  return `
    <h3>Every week</h3>
    <p class="soft">Adds one for each week, skipping days off like spring break.</p>
    ${repeats.map(renderRepeat).join('')}
    <div class="row" style="margin-top:12px">
      <label>First week<input type="date" id="rvfrom" value="${from}"></label>
      <label>Last week<input type="date" id="rvuntil" value="${until}"></label>
    </div>`;
}

export function drawSyllabusReview() {
  const { review } = state;
  $('review').hidden = !review;
  if (!review) return;
  const classes = state.planner.sample ? [] : state.planner.classes;
  const code = review.code.toLowerCase();
  const match = classes.find((c) => code && c.name.toLowerCase().includes(code));
  const options = classes.map(
    (c) =>
      `<option value="${escapeHtml(c.id)}" ${c === match ? 'selected' : ''}>${escapeHtml(c.name)}</option>`,
  );
  $('review').innerHTML = `
    <div class="row">
      <label style="flex:1 1 200px">
        Class<select id="rvclass"><option value="">New class</option>${options.join('')}</select>
      </label>
      <label id="rvnew" style="flex:2 1 220px" ${match ? 'hidden' : ''}>
        Class name<input id="rvname" maxlength="100" value="${escapeHtml(review.name)}" placeholder="Data Structures">
      </label>
    </div>
    ${renderWeights(review)}
    ${renderDates(review)}
    ${renderRepeats(review)}
    <div class="row" style="margin-top:22px">
      <button id="rvadd" class="go"></button>
      <button id="rvno">Cancel</button>
    </div>`;
  $('rvclass').onchange = (e) => ($('rvnew').hidden = Boolean(e.target.value));
  $('rvno').onclick = closeReview;
  $('rvadd').onclick = addReviewed;
  drawTotals();
}

function closeReview() {
  state.review = null;
  drawSyllabusReview();
}

/** Keeps the button and the weight total right as things are ticked and changed. */
function drawTotals() {
  const { dates, weights, mode } = state.review;
  const isPoints = mode === 'points';
  const chosen = weights.filter((x) => x.on);
  const count = dates.filter((x) => x.on).length + weeklyItems().length;
  const extra = chosen.length
    ? ` and ${plural(chosen.length, isPoints ? 'graded item' : 'weight')}`
    : '';
  $('rvadd').textContent = `Add ${plural(count, 'date')}${extra}`;

  const summary = $('rvsum');
  if (!summary) return;
  const total = chosen.reduce((sum, x) => sum + (+x.w || 0), 0);
  const isOff = !isPoints && !addsUpTo100(total);
  summary.textContent =
    `Adds up to ${+total.toFixed(2)}${isPoints ? ' points' : '%'}.` +
    (isOff ? ' It should be 100%, so check these against your syllabus.' : '');
  summary.classList.toggle('late', isOff);
}

$('review').addEventListener('input', ({ target }) => {
  const row = target.closest('[data-k]');
  if (row) {
    const field = target.dataset.r;
    const item = state.review[row.dataset.k][row.dataset.i];
    item[field] = field === 'on' ? target.checked : target.value;
  }
  drawTotals(); // Changing the weeks changes how many weekly items there are, too.
});

/** Adds weights to a class. A name it already has gets the new weight and keeps its score. */
function addWeights(course, weights, mode) {
  course.parts = course.parts.filter((p) => p.w !== '' || p.s !== '');
  if (course.parts.length) setGradingMode(course, mode);
  else course.mode = mode;
  for (const weight of weights) {
    const name = weight.n.trim();
    const part = course.parts.find((p) => p.n.toLowerCase() === name.toLowerCase());
    if (part) part.w = +weight.w || 0;
    else course.parts.push({ id: newId(), n: name, w: +weight.w || 0, s: '' });
  }
}

function addReviewed() {
  const { review } = state;
  const classId = $('rvclass').value;
  const name = $('rvname').value.trim();
  if (!classId && !name) {
    $('sylmsg').textContent = 'Give the class a name first.';
    $('rvname').focus();
    return;
  }
  const items = [...review.dates, ...weeklyItems()].filter((x) => x.on && x.title.trim() && x.date);
  const weights = review.weights.filter((x) => x.on && x.n.trim());
  let added = 0;

  undoable('Syllabus added.', () => {
    if (state.planner.sample) state.planner = blankPlanner();
    let course = findClass(classId);
    if (!course) {
      course = newClass(name || 'New class', weights.length ? [] : undefined);
      state.planner.classes.push(course);
    }
    if (weights.length) addWeights(course, weights, review.mode);

    for (const { title: typed, date, time, series } of items) {
      const title = typed.trim();
      const isCopy = state.planner.tasks.some(
        (t) => t.cid === course.id && t.date === date && t.title === title,
      );
      if (isCopy) continue;
      state.planner.tasks.push({
        id: newId(),
        title,
        cid: course.id,
        date,
        time,
        done: false,
        ...(series && { series }),
      });
      added++;
    }
  });

  const copies = items.length - added;
  closeReview();
  $('syltext').value = '';
  $('sylmsg').innerHTML =
    `Added ${plural(added, 'due date')}.` +
    (copies ? ` ${copies} already there.` : '') +
    ' Add your next syllabus, or <a href="#week">see your week</a>.';
  $('syl').scrollIntoView();
}
