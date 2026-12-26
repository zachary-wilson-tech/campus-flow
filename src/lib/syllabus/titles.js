// Turning part of a line, like "The Unit 1 Exam is due on", into a short title, "Unit 1 Exam".
import { TIME } from './read-dates.js';
import { MEETS, WORK } from './words.js';

const TIME_WITH_AT = new RegExp(`(?:\\b(?:at|by|from|@)\\s*|@\\s*)?${TIME.source}`, 'gi');

/** "Quizzes" is a fine heading, but each week's item is one quiz. */
export const oneOf = (title) =>
  title
    .replace(/\b(quiz)zes$/i, '$1')
    .replace(
      /\b(homework|assignment|discussion|post|lab|report|journal|problem set|test)s$/i,
      '$1',
    );

const trim = (s) => s.replace(/^[\s,;:.)\-–—•*|]+|[\s,;:(\-–—•*|@]+$/g, '');
/** Turns a piece of a line into a name for the work, without dates, times and filler. */
export const cleanTitle = (s) => {
  s = s
    .replace(MEETS, ' ')
    .replace(/^\W*o\s+(?=[A-Z(])/, '') // Word's hollow bullet arrives as a letter.
    .replace(/^(.*[a-z0-9)].*?)\s+(?:(?:is|are|will be)\s+)?due\b.*$/i, (a, b) =>
      /[a-z]{2}/i.test(b) ? b : a,
    )
    .replace(
      /\s+(?:is|are|will be)\s+(?:tentatively\s+)?(?:scheduled|given|held|administered)\b.*$/i,
      '',
    )
    .replace(
      /^(\W*(?:.*\bfinal )?(?:exam|test|midterm|quiz)\b(?: #?\d+)?)\s+(?:covering|covers|window)\b.*$/i,
      '$1',
    )
    .replace(/\s+(?:is )?available\b.*$/i, '');
  s = trim(
    s
      .replace(/^\s*\(?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\)?(?=[\s|]|$)/i, ' ')
      .replace(TIME_WITH_AT, ' ')
      // "[Lectures 1-6]", "(at TBA)" and "opens 14:00" are details, not part of the name.
      .replace(/\[[^\]]*\]|\(\s*(?:at\s*)?tb[ad]\s*\)|,\s*(?:opens?|closes?)\b.*$/gi, ' ')
      .replace(/\(\d+\)\s*$/, '')
      .replace(/:\s*(?:mon|tues|wednes|thurs|fri|satur|sun)day\s*$/i, '')
      .replace(/\s*\|\s*/g, ', ')
      .replace(/\s+/g, ' '),
  );
  for (let was = ''; was !== s;) {
    was = s;
    s = trim(
      s
        .replace(/^(?:and|the|a|an|your|on canvas|in class|week \d+|wk \d+)\b\s*/i, '')
        .replace(
          /(?:^|\s+)(?:(?:is|are|will be)\s+)?(?:due(?: date)?|on|by|is|are|at|and|in class|of|week|will be|opens?)$/i,
          '',
        ),
    );
  }
  // "Students will submit their final paper" is about the final paper.
  if (s.length > 50 || /^(students|you|we|everyone)\b/i.test(s)) {
    const thing = s.match(
      /\b(?:submit|turn in|upload|hand in)\s+(?:(?:a|an|the|their|your)\s+)?(.+)$/i,
    );
    if (thing && WORK.test(thing[1])) s = thing[1];
  }
  s = s.replace(/\.$/, '');
  // "Final Exam: Our Final Exam" says it twice.
  s = s.replace(/^([^:|]{4,40}):\s*(?:(?:the|our|your)\s+)?\1$/i, '$1');
  if (s.length > 80) s = s.slice(0, 80).replace(/\s+\S*$/, '');
  if ((s.match(/\)/g) || []).length < (s.match(/\(/g) || []).length && s.length < 90) s += ')';
  return s && s[0].toUpperCase() + s.slice(1);
};
