// The Plan tab: suggests study sessions, and adds the ones the person approves.
import { daysFromToday, formatDate } from './lib/dates.js';
import { planStudy } from './lib/study-plan.js';
import { $, escapeHtml, newId, TEST } from './lib/text.js';
import { byDueDate, classColor, findClass, state } from './state.js';
import { undoable } from './actions.js';

let suggestions = []; // Waiting for the person to approve.

const shortDate = (date) => formatDate(date, { month: 'short', day: 'numeric' });

function drawSuggestions() {
  $('suggest').hidden = !suggestions.length;
  if (!suggestions.length) return;
  const rows = suggestions.map((s, i) => {
    const day = formatDate(s.date, { weekday: 'short', month: 'short', day: 'numeric' });
    const details = [day, findClass(s.cid)?.name].filter(Boolean).join(' · ');
    return `<label class="pick"><input type="checkbox" data-pick="${i}" ${s.on ? 'checked' : ''}><span class="dot" style="--c:${classColor(s)}"></span><span>${escapeHtml(s.title)}<small>${escapeHtml(details)}</small></span></label>`;
  });
  const count = suggestions.filter((s) => s.on).length;
  $('suggest').innerHTML =
    `<h3>Suggested sessions</h3><p class="soft">Nothing is saved until you add it.</p>${rows.join('')}<div class="row" style="margin-top:16px"><button id="sugadd" class="go" ${count ? '' : 'disabled'}>${count === 1 ? 'Add 1 session' : `Add ${count} sessions`}</button><button id="sugno">No thanks</button></div>`;
}

function suggest(sessions) {
  suggestions = sessions.map((s) => ({ ...s, on: true }));
  drawSuggestions();
}

/** Fills in the list of things worth studying for. Called whenever the page is redrawn. */
export function drawPlan() {
  const today = daysFromToday(0);
  const chosen = $('stfor').value;
  const coming = state.planner.tasks.filter((t) => !t.done && t.date > today).sort(byDueDate);
  const isTest = (t) => TEST.test(t.title) || /\bquiz(zes)?\s?\d*\b/i.test(t.title);
  const group = (label, tasks) => {
    if (!tasks.length) return '';
    const options = tasks.map((t) => {
      const name = [t.title, findClass(t.cid)?.name].filter(Boolean).join(', ');
      return `<option value="${escapeHtml(t.id)}">${escapeHtml(name)} (${shortDate(t.date)})</option>`;
    });
    return `<optgroup label="${label}">${options.join('')}</optgroup>`;
  };
  $('stfor').innerHTML =
    group('Tests', coming.filter(isTest)) +
    group(
      'Everything else',
      coming.filter((t) => !isTest(t)),
    );
  if (coming.some((t) => t.id === chosen)) $('stfor').value = chosen;
  $('study').hidden = !coming.length;
  $('stnone').hidden = Boolean(coming.length);
}

export function startPlan() {
  $('study').onsubmit = (e) => {
    e.preventDefault();
    const { tasks } = state.planner;
    const target = tasks.find((t) => t.id === $('stfor').value);
    if (!target) return;
    // Sessions already planned for this don't count as busy days, or asking twice would suggest a
    // second set beside the first.
    const others = tasks.filter(
      (t) =>
        !(
          t.cid === target.cid &&
          /^(Study|Review) for /.test(t.title) &&
          t.title.endsWith(` for ${target.title}`)
        ),
    );
    const sessions = planStudy(others, target, {
      sessions: +$('stcount').value,
      today: daysFromToday(0),
    });
    const isNew = (s) =>
      !tasks.some((t) => t.date === s.date && t.title === s.title && t.cid === s.cid);
    suggest(sessions.filter(isNew));
    $('stmsg').textContent = suggestions.length
      ? ''
      : 'Those sessions are already in your planner.';
    $('suggest').scrollIntoView({ block: 'nearest' });
  };
  $('suggest').addEventListener('change', (e) => {
    const { pick } = e.target.dataset;
    if (!pick) return;
    suggestions[pick].on = e.target.checked;
    drawSuggestions();
    $('suggest').querySelector(`[data-pick="${pick}"]`).focus();
  });
  $('suggest').addEventListener('click', (e) => {
    if (e.target.id === 'sugno') clearPlan();
    if (e.target.id !== 'sugadd') return;
    const chosen = suggestions.filter((s) => s.on);
    undoable(`Added ${chosen.length} to your planner.`, () => {
      for (const { title, date, cid } of chosen) {
        state.planner.tasks.push({ id: newId(), title, cid, date, time: '', done: false });
      }
    });
    clearPlan();
  });
}

/** Clears the suggestions, so the next person to sign in here can't see them. */
export function clearPlan() {
  suggest([]);
}
