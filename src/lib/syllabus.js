import { splitLines } from './syllabus/lines.js';
import { createDateReader } from './syllabus/read-dates.js';
import { readSchedule } from './syllabus/schedule.js';
import { readWeights } from './syllabus/weights.js';

const NOT_A_COURSE =
  /^(fall|spring|summer|winter|hall|room|since|rm|po|box|co|apt|suite|bldg|page|jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|copyright)/i;

/** The first thing that looks like a course code, such as "CSE 2383". */
function findCourseCode(text) {
  const codes = (
    text.match(/\b[A-Z]{2,5}[ -]?\d{3,4}[A-Z]?\b|\b[A-Z][a-z]{3,} \d{4}\b/g) || []
  ).filter((code) => !NOT_A_COURSE.test(code));
  // Capitals count for more, because "Main 3320" is a building and a room.
  return codes.find((code) => /^[A-Z]{2}/.test(code)) || codes[0] || '';
}

/**
 * Reads syllabus text and pulls out what a planner needs.
 *
 * There is no AI here: it's pattern matching, and it will get some things wrong,
 * so the app always shows the results for review before saving anything.
 *
 * Table cells in `text` are separated by "|" (see documents.js). `on` is whether something is
 * likely enough to be right that it starts out ticked.
 *
 * @param {string} text   the syllabus as plain text
 * @param {string} today  YYYY-MM-DD, used to guess the year when one isn't written
 * @returns {{
 *   code: string,
 *   dates: {title: string, date: string, time: string, on: boolean}[],
 *   weights: {n: string, w: number, on: boolean}[],
 *   mode: 'percent' | 'points',
 *   repeats: {title: string, day: number, time: string, on: boolean}[],
 *   daysOff: {from: string, to: string}[],
 * }}
 */
export function parseSyllabus(text, today) {
  const lines = splitLines(text);
  return {
    code: findCourseCode(text),
    ...readSchedule(lines, createDateReader(text, today)),
    ...readWeights(lines),
  };
}
