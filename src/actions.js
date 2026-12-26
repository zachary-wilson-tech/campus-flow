// Every change to the planner ends here: save it, send it to sync, redraw.
import { $ } from './lib/text.js';
import { applyRecords, revertRecords, toRecords } from './lib/records.js';
import { saveLocal, state } from './state.js';
import { queueSync } from './cloud.js';
import { draw } from './views.js';

export function save() {
  saveLocal();
  queueSync();
}

export function commit() {
  save();
  draw();
}

let toastTimer;
/** Makes a change and offers to undo it for a few seconds. */
export function undoable(message, change) {
  const before = toRecords(state.planner);
  const { sample } = state.planner;
  change();
  state.undo = { before, after: toRecords(state.planner), sample };
  commit();
  $('toast').firstElementChild.textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 8000);
}

export function undoLast() {
  $('toast').hidden = true;
  if (!state.undo) return;
  const { before, after, sample } = state.undo;
  state.undo = null;
  applyRecords(state.planner, revertRecords(toRecords(state.planner), before, after));
  state.planner.sample = sample;
  commit();
}
