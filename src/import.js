// Sends a chosen or dropped file to the right importer.
import { $ } from './lib/text.js';
import { importCalendar } from './import-calendar.js';
import { importSyllabus } from './import-syllabus.js';

function importFile(file) {
  location.hash = 'data';
  return /\.ics$/i.test(file.name) ? importCalendar(file) : importSyllabus(file);
}

for (const [id, handle] of [
  ['startfile', importFile],
  ['sylfile', importFile],
  ['ics', importCalendar],
]) {
  $(id).onchange = async ({ target }) => {
    const [file] = target.files;
    if (file) await handle(file);
    target.value = ''; // So choosing the same file again still counts as a change.
  };
}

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
  const [file] = e.dataTransfer.files;
  if (file) importFile(file);
});
