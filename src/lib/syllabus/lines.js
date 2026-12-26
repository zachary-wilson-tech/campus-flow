// Splits syllabus text into lines worth reading one at a time: one table row or one sentence each.
import { hasDate } from './read-dates.js';

const LONGEST_LINE = 1000; // Longer isn't a real line, and would be slow.
const ABBREVIATION =
  /(\b(?:ch|no|dr|prof|sec|vs|pp?|mr|mrs|ms|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thurs?|fri|sat|sun|[ap]\.m|st))\.\s/gi;
const NOT_A_SENTENCE_END = '\uE000'; // A private character, so it can't already be in the text.

const isTableRow = (line) => line.includes('|');

function tidy(text) {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/https?:\/\/[^\s)]*/g, ' ') // Web addresses are full of numbers that look like dates.
    .replace(/\(\s*\)/g, ' ')
    .replace(/\(\d+\/(?:5|10|20|100)\)/g, ' ') // "Half credit (5/10)" is a score.
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/(\d)\s*percent\b/gi, '$1%')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/\s+/g, ' ')
        .replace(/[\p{Cc}\p{Co}●▪◦➢]/gu, '•')
        .trim()
        .slice(0, LONGEST_LINE),
    )
    .filter(Boolean);
}

/** A short line with a date that keeps coming back is a page header, not something due. */
function dropPageHeaders(lines) {
  const count = {};
  for (const line of lines) count[line] = (count[line] || 0) + 1;
  return lines.filter(
    (line) => !(count[line] > 2 && line.length < 60 && !isTableRow(line) && hasDate(line)),
  );
}

/** Puts paragraphs that wrapped over several lines back together. */
function joinWrapped(lines) {
  const joined = [];
  for (const line of lines) {
    const above = joined.at(-1);
    const isUnfinished =
      above &&
      !isTableRow(above) &&
      !isTableRow(line) &&
      // The sentence clearly isn't over, or a full-width line carries on in lower case.
      (/\b(and|the|of|on|by|is|due|for|to)$|,$/i.test(above) ||
        (above.length > 60 && !/[.!?:;]$/.test(above) && /^[a-z(]/.test(line)));
    if (isUnfinished) joined[joined.length - 1] = `${above} ${line}`;
    else joined.push(line);
  }
  return joined;
}

/** Side-by-side paragraphs arrive looking like a table row. Real cells are short. */
function splitColumns(line) {
  const cells = line.split('|');
  const isProse = cells.length > 1 && cells.some((c) => c.length > 200 && /[.!?] [A-Z]/.test(c));
  return isProse ? cells.map((c) => c.trim()).filter(Boolean) : [line];
}

function splitSentences(line) {
  if (isTableRow(line)) return [line];
  return line
    .replace(ABBREVIATION, `$1.${NOT_A_SENTENCE_END}`)
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((sentence) => sentence.replaceAll(NOT_A_SENTENCE_END, ' '));
}

export function splitLines(text) {
  return joinWrapped(dropPageHeaders(tidy(text)))
    .flatMap(splitColumns)
    .flatMap(splitSentences);
}
