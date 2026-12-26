// The Import tab: syllabus review, calendar files, reminders export and backups.
import { $, escapeHtml, newId } from './lib/text.js';
import { daysFromToday } from './lib/dates.js';
import { setGradingMode } from './lib/grades.js';
import { firstWeekday, repeatDates } from './lib/repeat.js';
import { parseICS, toICS } from './lib/calendar.js';
import { parseSyllabus } from './lib/syllabus.js';
import { readDocument } from './lib/documents.js';
import { blankPlanner, byDueDate, CATEGORIES, findClass, newClass, state } from './state.js';
import { undoable } from './actions.js';

function readSyllabusText(text) {
  state.review = parseSyllabus(text, daysFromToday(0));
  if (!state.review.dates.length && !state.review.weights.length && !state.review.repeats.length) {
    state.review = null;
    $('sylmsg').textContent =
      text.trim().length < 40
        ? "There's no readable text in that. If it's a scan, copy the schedule in by hand."
        : 'No dates or weights found. Try pasting just the schedule and grading sections.';
  } else $('sylmsg').textContent = '';
  if (state.review) {
    // Weekly work runs from the first date in the syllabus to the last, but never in the past.
    const found = state.review.dates.map((d) => d.date);
    const today = daysFromToday(0);
    const last = found.at(-1) > today ? found.at(-1) : daysFromToday(7 * 15);
    Object.assign(state.review, {
      name: state.review.code,
      from: found[0] > today ? found[0] : today,
      until: last,
    });
  }
  drawReview();
}

function updateReviewTotals() {
  const weekly = weeklyTasks();
  const n = state.review.dates.filter((d) => d.on).length + weekly.length,
    w = state.review.weights.filter((d) => d.on),
    t = w.reduce((a, x) => a + (+x.w || 0), 0);
  const pt = state.review.mode === 'points';
  $('rvadd').textContent =
    `Add ${n} date${n === 1 ? '' : 's'}` +
    (w.length
      ? ` and ${w.length} ${pt ? 'graded item' : 'weight'}${w.length === 1 ? '' : 's'}`
      : '');
  const s = $('rvsum');
  if (s) {
    s.textContent =
      `Adds up to ${+t.toFixed(2)}${pt ? ' points' : '%'}.` +
      (!pt && Math.abs(t - 100) > 0.01
        ? ' It should be 100%, so check these against your syllabus.'
        : '');
    s.classList.toggle('late', !pt && Math.abs(t - 100) > 0.01);
  }
}

const WEEKDAYS = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];

/** The "every week" rows as one item per week. */
function weeklyTasks() {
  const { repeats, daysOff } = state.review;
  const from = $('rvfrom')?.value;
  const until = $('rvuntil')?.value;
  if (!from || !until) return [];
  return repeats
    .filter((x) => x.on && x.title.trim())
    .flatMap((x) => {
      const series = newId();
      return repeatDates(firstWeekday(+x.day, from), until, 1, daysOff).map((date) => ({
        title: x.title,
        date,
        time: x.time,
        on: true,
        series,
      }));
    });
}

export function drawReview() {
  $('review').hidden = !state.review;
  if (!state.review) return;
  const classes = state.planner.sample ? [] : state.planner.classes,
    row = (d, i) =>
      `<div class="rv" data-k="dates" data-i="${i}"><input type="checkbox" data-r="on" ${d.on ? 'checked' : ''} aria-label="Include"><input data-r="title" maxlength="200" value="${escapeHtml(d.title)}" aria-label="What's due"><input data-r="date" type="date" value="${d.date}" aria-label="Date"></div>`,
    all = state.review.dates.map((d, i) => [d, i, d.on]),
    yes = all.filter((x) => x[2]),
    no = all.filter((x) => !x[2]);
  $('review').innerHTML =
    `<div class="row"><label style="flex:1 1 200px">Class<select id="rvclass"><option value="">New class</option>${classes.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}</select></label><label id="rvnew" style="flex:2 1 220px">Class name<input id="rvname" maxlength="100" value="${escapeHtml(state.review.name)}" placeholder="Data Structures"></label></div>` +
    (state.review.weights.length
      ? `<h3>${state.review.mode === 'points' ? 'Points' : 'Grading weights'}</h3><p id="rvsum" class="soft"></p>${state.review.weights.map((w, i) => `<div class="rv w" data-k="weights" data-i="${i}"><input type="checkbox" data-r="on" ${w.on ? 'checked' : ''} aria-label="Include"><input data-r="n" maxlength="100" value="${escapeHtml(w.n)}" aria-label="Name"><input data-r="w" type="number" min="0" value="${w.w}" aria-label="Weight percent"></div>`).join('')}`
      : '<p class="soft" style="margin-top:16px">No grading weights or points found. Add them under Grades.</p>') +
    (yes.length
      ? `<h3>Due dates</h3><p class="soft">Check these against your syllabus. Fix or untick anything wrong.</p>${yes.map((x) => row(x[0], x[1])).join('')}`
      : '') +
    (no.length
      ? `<details ${yes.length ? '' : 'open'}><summary>${no.length} other date${no.length > 1 ? 's' : ''} that may not be graded work</summary>${no.map((x) => row(x[0], x[1])).join('')}</details>`
      : '') +
    (state.review.repeats.length
      ? `<h3>Every week</h3><p class="soft">Adds one for each week, skipping days off like spring break.</p>${state.review.repeats
          .map(
            (x, i) =>
              `<div class="rv" data-k="repeats" data-i="${i}"><input type="checkbox" data-r="on" ${x.on ? 'checked' : ''} aria-label="Include"><input data-r="title" maxlength="200" value="${escapeHtml(x.title)}" aria-label="What repeats"><select data-r="day" aria-label="Day of the week">${WEEKDAYS.map((d, n) => `<option value="${n}" ${n === x.day ? 'selected' : ''}>${d}</option>`).join('')}</select></div>`,
          )
          .join(
            '',
          )}<div class="row" style="margin-top:12px"><label>First week<input type="date" id="rvfrom" value="${state.review.from}"></label><label>Last week<input type="date" id="rvuntil" value="${state.review.until}"></label></div>`
      : '') +
    `<div class="row" style="margin-top:22px"><button id="rvadd" class="go"></button><button id="rvno">Cancel</button></div>`;
  const m = classes.find(
    (c) => state.review.code && c.name.toLowerCase().includes(state.review.code.toLowerCase()),
  );
  if (m) {
    $('rvclass').value = m.id;
    $('rvnew').hidden = true;
  }
  $('rvclass').onchange = (e) => ($('rvnew').hidden = !!e.target.value);
  $('rvno').onclick = () => {
    state.review = null;
    drawReview();
  };
  $('rvadd').onclick = addReview;
  updateReviewTotals();
}

$('review').addEventListener('input', (e) => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const f = e.target.dataset.r;
  state.review[b.dataset.k][b.dataset.i][f] = f === 'on' ? e.target.checked : e.target.value;
  updateReviewTotals();
});

function addReview() {
  const pickd = $('rvclass').value,
    nm = $('rvname').value.trim();
  if (!pickd && !nm) {
    $('sylmsg').textContent = 'Give the class a name first.';
    $('rvname').focus();
    return;
  }
  let n = 0,
    same = 0;
  undoable('Syllabus added.', () => {
    if (state.planner.sample) state.planner = blankPlanner();
    let c = findClass(pickd);
    if (!c) {
      c = newClass(nm, []);
      state.planner.classes.push(c);
    }
    const w = state.review.weights.filter((x) => x.on && x.n.trim());
    if (w.length) {
      c.parts = c.parts.filter((p) => p.w !== '' || p.s !== '');
      if (c.parts.length) setGradingMode(c, state.review.mode);
      else c.mode = state.review.mode;
      for (const x of w) {
        const p = c.parts.find((p) => p.n.toLowerCase() === x.n.trim().toLowerCase());
        p ? (p.w = +x.w || 0) : c.parts.push({ id: newId(), n: x.n.trim(), w: +x.w || 0, s: '' });
      }
    }
    if (!c.parts.length) c.parts = newClass('').parts;
    for (const d of [...state.review.dates, ...weeklyTasks()]) {
      if (!d.on || !d.title.trim() || !d.date) continue;
      if (
        state.planner.tasks.some(
          (t) => t.cid === c.id && t.date === d.date && t.title === d.title.trim(),
        )
      ) {
        same++;
        continue;
      }
      state.planner.tasks.push({
        id: newId(),
        title: d.title.trim(),
        cid: c.id,
        date: d.date,
        time: d.time,
        done: false,
        ...(d.series && { series: d.series }),
      });
      n++;
    }
  });
  state.review = null;
  drawReview();
  $('syltext').value = '';
  $('sylmsg').innerHTML =
    `Added ${n} due date${n === 1 ? '' : 's'}.` +
    (same ? ` ${same} already there.` : '') +
    ' Add your next syllabus, or <a href="#week" style="color:inherit;font-weight:600">see your week</a>.';
  $('syl').scrollIntoView();
}

$('sylgo').onclick = () => readSyllabusText($('syltext').value);
const importSyllabusFile = async (f) => {
  location.hash = 'data';
  $('sylmsg').textContent = 'Reading your syllabus.';
  try {
    readSyllabusText(await readDocument(f));
  } catch (x) {
    state.review = null;
    drawReview();
    $('sylmsg').textContent =
      x.message === 'type'
        ? 'Use a PDF, .docx or text file.'
        : x.message === 'net'
          ? "Couldn't load the file reader. Check your connection, or paste the text instead."
          : "Couldn't read that file. Paste the text instead.";
  }
};
for (const i of ['sylfile', 'startfile'])
  $(i).onchange = async (e) => {
    const f = e.target.files[0];
    if (f) await importSyllabusFile(f);
    e.target.value = '';
  };
// Only files: dragging text into a box should still work normally.
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  $('start').classList.add('over');
});
addEventListener('dragleave', () => $('start').classList.remove('over'));
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  $('start').classList.remove('over');
  const f = e.dataTransfer.files[0];
  if (!f) return;
  if (/\.ics$/i.test(f.name)) {
    location.hash = 'data';
    importCalendar(f);
  } else importSyllabusFile(f);
});

$('ics').onchange = async (e) => {
  const f = e.target.files[0];
  if (f) await importCalendar(f);
  e.target.value = '';
};
const importCalendar = async (f) => {
  let r;
  try {
    r = parseICS(await f.text());
  } catch {
    r = { events: [], repeat: 0 };
  }
  if (!r.events.length && !r.repeat) {
    $('icsmsg').textContent = 'No events found in that file. Make sure it ends in .ics.';
    return;
  }
  let add = 0,
    upd = 0,
    old = 0;
  undoable('Calendar imported.', () => {
    if (state.planner.sample) state.planner = blankPlanner();
    for (const v of r.events) {
      const title = v.title.slice(0, 200);
      const t =
        v.uid && state.planner.tasks.find((t) => t.uid === v.uid || t.id + '@campusflow' === v.uid);
      if (t) {
        if (t.date !== v.date || t.time !== v.time || (t.src && t.src !== title)) {
          if (t.title === t.src) t.title = title;
          t.date = v.date;
          t.time = v.time;
          if (t.src) t.src = title;
          upd++;
        }
      } else if (v.date < daysFromToday(0)) old++;
      else {
        const c = state.planner.classes.find((c) =>
          title.toLowerCase().includes(c.name.toLowerCase()),
        );
        state.planner.tasks.push({
          id: newId(),
          title,
          src: title,
          cid: c?.id || '',
          date: v.date,
          time: v.time,
          done: false,
          uid: v.uid || '',
        });
        add++;
      }
    }
  });
  $('icsmsg').textContent =
    `${add} added, ${upd} updated.` +
    (old ? ` ${old} in the past skipped.` : '') +
    (r.repeat ? ` ${r.repeat} repeating skipped.` : '');
};

$('copy').onclick = async () => {
  const x = JSON.stringify(state.planner);
  $('backup').value = x;
  try {
    await navigator.clipboard.writeText(x);
    $('bmsg').textContent = 'Copied. Paste it into a note or email to yourself.';
  } catch {
    $('backup').select();
    $('bmsg').textContent = 'Select the text above and copy it.';
  }
};
$('restore').onclick = () => {
  try {
    const d = JSON.parse($('backup').value);
    if (
      d.v !== 1 ||
      ![d.classes, d.tasks, d.spend].every(Array.isArray) ||
      !d.classes.every((c) => Array.isArray(c.parts)) ||
      !d.tasks.every((t) => /^\d{4}-\d\d-\d\d$/.test(t.date) && typeof t.title === 'string') ||
      !d.spend.every((s) => typeof s.amt === 'number' && typeof s.date === 'string') ||
      ![...d.classes, ...d.tasks, ...d.spend].every((x) => /^\w+$/.test(x.id))
    )
      throw 0;
    d.limits = Object.fromEntries(
      CATEGORIES.filter((c) => +d.limits?.[c] > 0).map((c) => [c, +d.limits[c]]),
    );
    undoable('Backup restored.', () => (state.planner = d));
    $('bmsg').textContent = 'Restored.';
  } catch {
    $('bmsg').textContent = "That isn't a Campus Flow backup. Paste the whole text.";
  }
};

$('export').onclick = async () => {
  const l = state.planner.tasks
    .filter((t) => !t.done && t.date >= daysFromToday(0))
    .sort(byDueDate);
  if (!l.length) {
    $('exmsg').textContent = 'Nothing coming up to save.';
    return;
  }
  const data = toICS(l, (t) => findClass(t.cid)?.name || '', new Date()),
    filename = 'campus-flow.ics';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $('exmsg').textContent = `Saved ${l.length} due date${l.length === 1 ? '' : 's'}.`;
};
