// Taking data out of the app and putting it back: a calendar file for reminders, and backups.
import { toICS } from './lib/calendar.js';
import { daysFromToday } from './lib/dates.js';
import { readBackup } from './lib/backup.js';
import { $, plural } from './lib/text.js';
import { undoable } from './actions.js';
import { byDueDate, CATEGORIES, findClass, state } from './state.js';

$('copy').onclick = async () => {
  const backup = JSON.stringify(state.planner);
  $('backup').value = backup;
  try {
    await navigator.clipboard.writeText(backup);
    $('bmsg').textContent = 'Copied. Paste it into a note or email to yourself.';
  } catch {
    $('backup').select();
    $('bmsg').textContent = 'Select the text above and copy it.';
  }
};

$('restore').onclick = () => {
  const planner = readBackup($('backup').value, CATEGORIES);
  if (!planner) {
    $('bmsg').textContent =
      "That isn't a complete Campus Flow backup. Copy the whole text and try again.";
    return;
  }
  undoable('Backup restored.', () => (state.planner = planner));
  $('bmsg').textContent = 'Restored.';
};

function download(text, type, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

$('export').onclick = () => {
  const tasks = state.planner.tasks
    .filter((t) => !t.done && t.date >= daysFromToday(0))
    .sort(byDueDate);
  if (!tasks.length) {
    $('exmsg').textContent = 'Nothing coming up to save.';
    return;
  }
  const className = (task) => findClass(task.cid)?.name || '';
  download(toICS(tasks, className, new Date()), 'text/calendar', 'campus-flow.ics');
  $('exmsg').textContent = `Saved ${plural(tasks.length, 'due date')}.`;
};
