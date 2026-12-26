// Importing a calendar file: asks which class is which, then adds the due dates.
import { groupBySection, mergeEvents, sortEvents } from './lib/calendar-import.js';
import { parseICS } from './lib/calendar.js';
import { daysFromToday } from './lib/dates.js';
import { $, escapeHtml, plural } from './lib/text.js';
import { undoable } from './actions.js';
import { blankPlanner, findClass, newClass, state } from './state.js';

/** Reads an .ics file. Asks which class is which, unless an earlier import settled that. */
export async function importCalendar(file) {
  state.calendar = null;
  drawCalendarReview();
  let r;
  try {
    r = parseICS(await file.text());
  } catch {
    r = { events: [], repeat: 0 };
  }
  if (!r.events.length && !r.repeat) {
    $('icsmsg').textContent = 'No events found in that file. Make sure it ends in .ics.';
    return;
  }
  const planner = state.planner.sample ? blankPlanner() : state.planner;
  const sorted = sortEvents(r.events);
  const groups = groupBySection(planner, sorted, daysFromToday(0));
  state.calendar = { ...sorted, groups, repeat: r.repeat };
  // Only ask about classes the first time. After that, the same file updates in one step.
  if (groups.every((g) => g.known)) addCalendar((section) => groupClass(groups, section));
  else {
    $('icsmsg').textContent = '';
    drawCalendarReview();
  }
}
const groupClass = (groups, section) => groups.find((g) => g.section === section)?.cid || '';

function renderSection(group, i, classes) {
  const name = [group.code, group.called].filter(Boolean).join(', ');
  const examples = group.events.slice(0, 3).map((e) => e.title);
  const options = [
    ['new', 'New class'],
    ...classes.map((c) => [c.id, c.name]),
    ['skip', "Don't add these"],
  ].map(
    ([value, label]) =>
      `<option value="${escapeHtml(value)}" ${value === group.cid ? 'selected' : ''}>${escapeHtml(label)}</option>`,
  );
  return `
    <fieldset class="cal" data-i="${i}">
      <legend>${escapeHtml(name || "Canvas doesn't name this class")}</legend>
      <p class="soft">
        ${plural(group.events.length, 'due date')}: ${escapeHtml(examples.join(', '))}${group.events.length > examples.length ? ' and more' : ''}
      </p>
      <div class="row">
        <label>Class<select>${options.join('')}</select></label>
        <label class="newname" ${group.cid ? 'hidden' : ''}>
          Class name<input maxlength="100" value="${escapeHtml(group.code)}">
        </label>
      </div>
    </fieldset>`;
}

/** Asks which class each Canvas section is. */
export function drawCalendarReview() {
  const box = $('icsreview');
  box.hidden = !state.calendar;
  if (!state.calendar) return;
  const { groups } = state.calendar;
  const classes = state.planner.sample ? [] : state.planner.classes;
  box.innerHTML = `
    <h3>Which class is each of these?</h3>
    ${groups.map((group, i) => renderSection(group, i, classes)).join('')}
    <p id="icserr" role="alert" class="late"></p>
    <div class="row">
      <button id="icsadd" class="go">Add due dates</button>
      <button id="icsno">Cancel</button>
    </div>`;
  $('icsno').onclick = () => {
    state.calendar = null;
    drawCalendarReview();
  };
  $('icsadd').onclick = addReviewedCalendar;
  box.scrollIntoView({ block: 'nearest' });
}
$('icsreview').addEventListener('change', (e) => {
  if (e.target.tagName !== 'SELECT') return;
  e.target.closest('.cal').querySelector('.newname').hidden = e.target.value !== 'new';
});

function addReviewedCalendar() {
  const { groups } = state.calendar;
  const choices = {};
  for (const row of $('icsreview').querySelectorAll('.cal')) {
    const pick = row.querySelector('select').value;
    const input = row.querySelector('input');
    const name = input.value.trim();
    if (pick === 'new' && !name) {
      $('icserr').textContent = `Give every class a name, or choose "Don't add these."`;
      input.focus();
      return;
    }
    choices[groups[row.dataset.i].section] = pick === 'new' ? { name } : { pick };
  }
  addCalendar((section) => {
    const choice = choices[section];
    if (!choice) return ''; // Everything in it is in the past.
    if (choice.pick) return choice.pick === 'skip' ? null : findClass(choice.pick)?.id || '';
    const same = (c) => c.name.toLowerCase() === choice.name.toLowerCase();
    let c = state.planner.classes.find(same);
    if (!c) state.planner.classes.push((c = newClass(choice.name)));
    return c.id;
  });
}

function addCalendar(classFor) {
  const { work, meetings, repeat } = state.calendar;
  let n;
  undoable('Calendar imported.', () => {
    if (state.planner.sample) state.planner = blankPlanner();
    n = mergeEvents(state.planner, work, classFor, daysFromToday(0));
  });
  state.calendar = null;
  drawCalendarReview();
  const left = [
    meetings.length && plural(meetings.length, 'class meeting'),
    n.past && plural(n.past, 'past date'),
    repeat && plural(repeat, 'repeating event'),
  ].filter(Boolean);
  $('icsmsg').textContent =
    `${n.added} added, ${n.updated} updated.` +
    (left.length ? ` Left out: ${left.join(', ')}.` : '');
}
