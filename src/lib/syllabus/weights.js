// Finds what each kind of work is worth, as percentages or points.
import { DATE, hasDate } from './read-dates.js';
import { cleanTitle } from './titles.js';

const NUMBER_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const HOW_MANY = new RegExp(`\\b(\\d{1,2}|${NUMBER_WORDS.join('|')})\\b`, 'i');
const toNumber = (word) => +word || NUMBER_WORDS.indexOf(word.toLowerCase()) + 2;

// Percentages that are a rule, not a weight: "late work loses 10% per day".
const NOT_A_WEIGHT =
  /\b(late|penalt\w*|deduct\w*|loses?|per day|each day|above|below|at least|minimum|curve[ds]?|extra credit|bonus|total|or (?:higher|better|more|above)|to pass|absen\w*|missing|drops?|lowers?|reduc\w*|must|up to)\b/i;
const PERCENT_RANGE = /\d\s*%?\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*%/;
// "Your grade consists of homework (25%)" is about homework.
const LIST_INTRO =
  /^.*(?::\s+|\b(?:consists? of|based on|composed of|made up of|includes?)\s+)(?=\S*[a-z])/i;
const NEARBY = 6; // Weights this many lines apart or less belong to the same table.

const total = (list) => list.reduce((sum, x) => sum + x.w, 0);

function cleanName(text, fromTable) {
  const name = cleanTitle(
    (fromTable ? text : text.replace(LIST_INTRO, ''))
      .replace(/^\W*(?:these|those)\s+(?=[a-z])/i, '')
      .replace(/^\W*(?:of|toward) (?:your|the) (?:\w+ )?grade\b\W*/i, '')
      .replace(
        /\s+(?:will\s+)?(?:counts?|(?:is|are|be) worth|worth|makes? up|accounts?|is|are)(?:\s+(?:for|as|toward))?\W*$/i,
        '',
      )
      .replace(/\s+(?:that|which)\W*$/i, ''),
  );
  return name && name[0].toUpperCase() + name.slice(1);
}

const isName = (name) =>
  name.length >= 2 &&
  name.length <= 60 &&
  !/^(?:[A-DF][+-]?|each)$/i.test(name) && // A grading scale, not a kind of work.
  !/^(?:you|these|this|that|therefore|it|we|in total|as a result)\b/i.test(name);

/** Collects weights along with the line each was found on. */
function createList() {
  const list = [];
  const add = (line, text, w, fromTable = false) => {
    const n = cleanName(text, fromTable);
    // The same name can be in a paragraph and again in the grading table.
    const isRepeat = list.some(
      (x) => x.n.toLowerCase() === n.toLowerCase() && line - x.line <= NEARBY,
    );
    if (isName(n) && w > 0 && !isRepeat) list.push({ n, w, line, fromTable });
  };
  return { list, add };
}

/** A table row is a name in one cell and a percentage in another. Returns null for other lines. */
function readTableRow(text) {
  const cells = text.split('|').map((c) => c.trim());
  const at = cells.findIndex((c) => /\d\s*%/.test(c));
  if (cells.length < 2 || at < 0) return null;
  const percentFirst = at === 0 && /^\W*[\d.]+\s*%\W*$/.test(cells[0]);
  const name = percentFirst ? cells[1] : at > 0 ? cells[0] : '';
  const percents = cells[at].match(/\d+(?:\.\d+)?\s*%/g);
  const isRange = /\d\s*%?\s*[-–]\s*\d+(\.\d+)?\s*%/.test(cells[at]);
  if (!/[a-z]{2}/i.test(name) || percents.length !== 1 || isRange) return null;
  return { name, percent: parseFloat(percents[0]) };
}

/** "Homework 30%, quizzes 20%" or "30% homework, 20% quizzes" as [name, percent] pairs. */
function readPairs(text) {
  if (/^\W*\d+(\.\d+)?\s*%/.test(text)) {
    const pairs = [
      ...text.matchAll(
        /(\d{1,3}(?:\.\d+)?)\s*%[\s:|\-–—)]*(?:of\s+)?([a-z](?:[^%|;,\d]|\d(?![\d.]*\s*%))*)/gi,
      ),
    ].map(([, percent, name]) => [name, +percent]);
    if (pairs.length) return pairs;
  }
  return [...text.matchAll(/([a-z][^%|]*?)[\s:|.\-–—=(,]*?(\d{1,3}(?:\.\d+)?)\s*%/gi)].map(
    ([, name, percent]) => [name, +percent],
  );
}

function readPercents(lines) {
  const { list, add } = createList();
  lines.forEach((original, i) => {
    const row = readTableRow(original);
    if (row) {
      // "Homework (6 total, lowest dropped)" is still homework, so skip the part in brackets.
      const name = row.name.replace(/\([^()]*\)/g, ' ');
      if (!NOT_A_WEIGHT.test(name) && !hasDate(row.name)) {
        add(i, row.name.slice(0, 60), row.percent, true);
      }
      return;
    }

    let text = original
      // "25% x 3 = 75%" is 75%.
      .replace(
        /\(?\s*\d+(?:\.\d+)?\s*%?\s*[x×*]\s*\d+(?:\.\d+)?\s*%?\s*=\s*(\d+(?:\.\d+)?\s*%)/i,
        ' ($1',
      )
      .replace(/[;,]?\s*\beach\s+(?:worth\s+)?\d+(?:\.\d+)?\s*%/i, '');
    if (NOT_A_WEIGHT.test(text) || PERCENT_RANGE.test(text)) return;

    // "Three exams, 20% each" is 60%. "Exams 60% (20% each)" already says so.
    const each = text.match(/[@(,x]?\s*(\d+(?:\.\d+)?)\s*%\s*(?:each|apiece)\)?/i);
    if (each) {
      const rest = text.replace(each[0], ' ');
      const [, howMany] = rest.match(HOW_MANY) || [];
      if (/\d\s*%/.test(rest)) text = rest;
      else if (howMany) {
        add(i, rest, toNumber(howMany) * each[1]);
        return;
      }
    }

    const pairs = readPairs(text);
    if (text.length > 130 && pairs.length < 2) return; // A sentence that mentions a percentage.
    for (const [name, percent] of pairs) if (percent <= 100) add(i, name, percent);
  });
  return list;
}

/** The longest run of nearby weights that adds up to 100, as a real grading table does. */
function findFullTable(weights) {
  const tables = [];
  for (const weight of weights) {
    const last = tables.at(-1);
    if (last && weight.line - last.at(-1).line <= NEARBY) last.push(weight);
    else tables.push([weight]);
  }
  let best = [];
  for (const table of tables) {
    for (let from = 0; from < table.length - 1; from++) {
      const run = table.slice(from);
      while (run.length > 1 && total(run) > 101) run.pop();
      if (Math.abs(total(run) - 100) <= 1 && run.length > best.length) best = run;
    }
  }
  return best.length > 1 ? best : null;
}

function readPoints(lines) {
  const { list, add } = createList();
  let inTable = false;
  for (const line of lines) {
    if (!/\d/.test(line) && /\b(points?|pts)\b/i.test(line) && line.length < 80) {
      inTable = true; // A heading, like "Assignment | Points".
      continue;
    }
    if (NOT_A_WEIGHT.test(line) || /\d\s*(-|–|to)\s*\d+\s*(points?|pts?)/i.test(line)) {
      inTable = inTable && !/\btotal\b/i.test(line);
      continue;
    }
    const row = inTable && line.match(/^(.*[a-z].*?)[\s|:.\-–]+(\d{1,4})$/i);
    if (row && !hasDate(line)) {
      add(0, row[1], +row[2]);
      continue;
    }
    if (!/\d/.test(line)) inTable = false;
    if (line.length > 130) continue;
    // "Homework (10 x 20 points) 200 points" is 200.
    const text = /(points?|pts?)\b.*\b(points?|pts?)\b/i.test(line)
      ? line.replace(/\(?\s*\d+\s*(?:x|×|@|at)\s*\d+\s*(?:points?|pts?)(?:\s*each)?\s*\)?/i, ' ')
      : line;
    const found = text.matchAll(
      /([a-z][^|;]*?)[\s:|,.\-–—=(]*?(\d{1,4})\s*(?:points?|pts?)\b(?!\s*each)/gi,
    );
    for (const [, name, points] of found) add(0, name.replace(DATE, ' '), +points);
  }
  return list;
}

function uniqueByName(weights) {
  const names = new Set();
  return weights.filter(({ n }) => {
    const name = n.toLowerCase();
    return !names.has(name) && names.add(name);
  });
}

/** @returns {{mode: 'percent' | 'points', weights: {n: string, w: number, on: boolean}[]}} */
export function readWeights(lines) {
  const found = readPercents(lines);
  const fullTable = findFullTable(found);
  const fromTables = found.filter((x) => x.fromTable);
  // If one table adds up to 100, percentages elsewhere are only commentary.
  let weights = uniqueByName(fullTable || (fromTables.length > 1 ? fromTables : found));
  let mode = 'percent';

  if (!fullTable) {
    // Stray percentages in the rules are weaker evidence than a list of points.
    const points = readPoints(lines);
    const enough = weights.length > 1 ? 3 : 2;
    if (points.length >= enough && !weights.some((x) => x.fromTable)) {
      weights = points;
      mode = 'points';
    }
  }
  return { mode, weights: weights.map(({ n, w }) => ({ n, w, on: true })) };
}
