// Turns an uploaded PDF, Word or text file into plain text, in the browser.
// The PDF and Word readers are large, so they load only when someone needs them.
/* global pdfjsLib, mammoth */

function loadScript(name) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `vendor/${name}`;
    script.onload = resolve;
    script.onerror = () => {
      script.remove(); // So the next try starts fresh.
      reject(Error('net'));
    };
    document.head.append(script);
  });
}

const HAS_DATE =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d|\d\/\d|\d-\d+-\d/i;
const HAS_PERCENT = /\d\s*%/;
const HAS_VALUE = /\d\s*%|\d\s*(pts|points)|\|?\s\d+$/i;
const SAME_COLUMN = 8; // How far apart, in points, the starts of two cells in a column can be.
const COLUMN_GAP = 14; // A wider gap than this between words starts a new cell.

const isSameColumn = (a, b) => Math.abs(a - b) < SAME_COLUMN;
const rowText = (row) => row.cells.map((c) => c.text).join(' ');

/** Rows close enough together to be one paragraph or table. */
function groupIntoBlocks(rows) {
  const blocks = [];
  for (const row of rows) {
    const above = blocks.at(-1)?.at(-1);
    const isClose = above && above.y - row.y <= 1.35 * Math.max(above.height, row.height);
    if (isClose) blocks.at(-1).push(row);
    else blocks.push([row]);
  }
  return blocks;
}

/** Joins several rows into one, matching their cells up by column. */
function mergeRows(rows) {
  const cells = [];
  for (const cell of rows.flatMap((row) => row.cells)) {
    const column = cells.find((c) => isSameColumn(c.x, cell.x));
    if (column) column.text += ` ${cell.text}`;
    else cells.push({ ...cell });
  }
  return { cells: cells.sort((a, b) => a.x - b.x) };
}

/**
 * A table cell that wraps in a PDF arrives as several separate lines.
 * This puts each table row back together, using the x position of each cell.
 * Rows are {y, height, cells: [{x, text}]}.
 */
export function joinRows(rows) {
  return groupIntoBlocks(rows).flatMap((block) => {
    const left = Math.min(...block.map((row) => row.cells[0].x));
    const isParagraph = block.every(
      (row) => row.cells.length === 1 && isSameColumn(row.cells[0].x, block[0].cells[0].x),
    );
    if (block.length < 2 || isParagraph) return block;

    const countMatching = (pattern) => block.filter((row) => pattern.test(rowText(row))).length;
    if (countMatching(HAS_DATE) < 2 && countMatching(HAS_VALUE) < 2) return [mergeRows(block)];

    // A line starts a new row if it begins at the left edge, or has a second date or a percentage.
    const tableRows = [];
    for (const row of block) {
      const current = tableRows.at(-1);
      const text = rowText(row);
      const startsRow =
        row.cells[0].x - left < SAME_COLUMN ||
        HAS_PERCENT.test(text) ||
        (HAS_DATE.test(text) && current?.some((r) => HAS_DATE.test(rowText(r))));
      if (startsRow || !current) tableRows.push([row]);
      else current.push(row);
    }
    return tableRows.map(mergeRows);
  });
}

/** A PDF only says where each bit of text goes, so rows and cells are worked out from positions. */
function readPageRows(items) {
  const rows = [];
  for (const { str: text, transform, width } of items) {
    if (!text.trim()) continue;
    const [, , , height, x, y] = transform;
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) rows.push((row = { y, height: 0, words: [] }));
    row.height = Math.max(row.height, Math.abs(height) || 10);
    row.words.push({ x, text, end: x + width });
  }
  rows.sort((a, b) => b.y - a.y); // PDFs measure up from the bottom of the page.

  return rows.map(({ y, height, words }) => {
    words.sort((a, b) => a.x - b.x);
    const cells = [];
    let end = -Infinity;
    for (const word of words) {
      const gap = word.x - end;
      if (gap > COLUMN_GAP) cells.push({ x: word.x, text: word.text });
      else cells.at(-1).text += (gap > 1 ? ' ' : '') + word.text;
      end = word.end;
    }
    return { y, height, cells };
  });
}

async function readPDF(file) {
  if (!window.pdfjsLib) await loadScript('pdf.min.js');
  if (!window.pdfjsWorker) await loadScript('pdf.worker.min.js');
  const data = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  const lines = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { items } = await page.getTextContent();
    for (const row of joinRows(readPageRows(items))) {
      lines.push(row.cells.map((c) => c.text).join(' | '));
    }
  }
  return lines.join('\n');
}

async function readWord(file) {
  if (!window.mammoth) await loadScript('mammoth.browser.min.js');
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  // Parsed on its own and only read as text, so nothing in the file can run or reach the page.
  const doc = new DOMParser().parseFromString(value.replace(/<br ?\/?>/g, ' '), 'text/html');
  const cellText = (cell) => [...cell.childNodes].map((node) => node.textContent).join(' ');
  return [...doc.querySelectorAll('tr, p, li, h1, h2, h3, h4')]
    .filter((el) => el.matches('tr') || !el.closest('tr'))
    .map((el) => (el.matches('tr') ? [...el.cells].map(cellText).join(' | ') : el.textContent))
    .join('\n');
}

/** The text of a file. Throws "type" for other kinds, or "net" if a reader couldn't load. */
export async function readDocument(file) {
  if (/\.pdf$/i.test(file.name)) return readPDF(file);
  if (/\.docx$/i.test(file.name)) return readWord(file);
  if (/\.(txt|md)$/i.test(file.name)) return file.text();
  throw Error('type');
}
