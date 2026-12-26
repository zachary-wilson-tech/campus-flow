import { parseDate, toISODate } from './dates.js';

// Words that mean a line is about graded work.
const WORK =
  /\b(exams?|midterms?|finals?|quiz(zes)?|tests?|due|projects?|home ?works?|hws?|assignments?|papers?|essays?|labs?|presentations?|reports?|problem sets?|psets?|drafts?|proposals?|portfolios?|discussion (?:posts?|boards?|forums?)|case stud(y|ies)|check-?offs?|(?:book|article|peer|film|literature) reviews?|reviews? (?:by|due)|speech(es)?|performances?|recitals?|practicals?|practicum|research credits?|submit|closes|deadline|(?:hw|quiz|exam|test|lab)\d[\w.]*)\b/i;
// Words that mean it probably isn't, even if a work word is there too.
const NOT_WORK =
  /\b(no (?:\w+ )?class(?:es)?|no (?:labs?|quiz(?:zes)?|homework|hw|exams?|assignments?|readings?)|optional|unit test\w*|(?:exam|test|midterm|quiz)s?(?: #?\d+)? (?:answer\w*|return\w*|results)|review (?:sessions?|day|class)|(?:review|study) for|(?:exam )?study day|nothing due|(?:exam|test|midterm|final|quiz)s?(?: #?\d+)? review|syllabus review|project help|(?:intro\w*|overview|begins?|starts?) (?:to|of) (?:the )?course|discussions? begins?|grades?\b.{0,30}\bposted|exams? begin\w*|tutoring|schedule changes?|graduation|cancel\w*|exam prep|break|holidays?|labor day|mlk|martin luther|thanksgiving|classes (begin|start|end)|first day|last day|withdraw|drop|office hours|q ?& ?a|(?:exam|test)s? \d+ in[- ]class review|exam (?:schedule )?link|updated|revised|phone)\b/i;
// The start of a cell that says what class is about, not what's due.
const LABEL =
  /^\W*(?:(?:topics?|(?:assigned |required )?readings?|lecture|in[- ]class|discuss)\b\s*:?|ch\.? ?\d+\s*\/)/i;
// Class meeting days in parentheses, such as "(TTH 11:00 am)". Those aren't when it's due.
const MEETS = /\(\s*(?:mwf|mw|wf|tth|tr|m|t|w|th|r|f)\b[^)]*\)/gi;

/** "Quizzes" is a fine heading, but each week's item is one quiz. */
const oneOf = (title) =>
  title
    .replace(/\b(quiz)zes$/i, '$1')
    .replace(
      /\b(homework|assignment|discussion|post|lab|report|journal|problem set|test)s$/i,
      '$1',
    );

/**
 * Reads syllabus text and pulls out what a planner needs.
 *
 * There is no AI here: it's pattern matching, and it will get some things wrong,
 * so the app always shows the results for review before saving anything.
 *
 * Table cells in `text` are separated by "|" (see documents.js).
 *
 * @param {string} text   the syllabus as plain text
 * @param {string} today  YYYY-MM-DD, used to guess the year when one isn't written
 * @returns {{code: string, dates: object[], weights: object[], mode: string, repeats: object[],
 *   daysOff: object[]}}
 */
export function parseSyllabus(text, today) {
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '),
    MONTH =
      '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
  const WEEKDAY =
    '(?:\\b(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+|(?:mw?f?|tu?|w|th|r|f|sa|su)\\s+(?=\\d+\\/)))?';

  // Matches "Feb. 11th", "11 February", "11-Feb", "2/11/27", "2-11-27" and "2027-02-11".
  const DATE = new RegExp(
    WEEKDAY +
      '(?:\\b' +
      MONTH +
      '\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*%|:\\d)(?:,?\\s+(20\\d\\d)\\b)?|\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(?:of\\s+)?|-)' +
      MONTH +
      '(?!\\s*\\d{1,2}(?![\\d:]))(?:,?\\s+(20\\d\\d)\\b)?|(?<![\\d\\/.])(\\d{1,2})\\/(\\d{1,2})(?:\\/(20\\d\\d|\\d\\d))?(?![\\d\\/])(?!\\s*(?:%|credit|page|hour|point|letter|cup|of\\b))|(?<![\\d-])(\\d{1,2})-(\\d{1,2})-(20\\d\\d|\\d\\d)(?![\\d-])|\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b)',
    'gi',
  );
  const TIME =
    /\b(\d{1,2})(?::(\d\d))?\s*(?:([ap])\.?\s?m\b\.?)?(?:\s*(?:-|–|—|to)\s*(\d{1,2})(?::\d\d)?)?\s*(?:([ap])\.?\s?m\b\.?)/i;
  const NUMBER_WORDS = {
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  const base = parseDate(today),
    monthNumber = (m) => MONTHS.indexOf(m.slice(0, 3).toLowerCase());

  // "Fall 2026" settles the year. The value is roughly the middle of that term.
  const named = text.match(
    /\b(spring|summer|fall|autumn|winter)\s+(?:semester\s+|term\s+)?(20\d\d)\b/i,
  );
  const MIDDLE_MONTH = { spring: 2, summer: 6, fall: 9, autumn: 9, winter: 0 };
  const term = named && +new Date(+named[2], MIDDLE_MONTH[named[1].toLowerCase()], 15);

  // With no year written, pick the one that lands closest to the middle of the semester.
  const resolveDate = (mo, d, y) => {
    d = +d;
    if (mo < 0 || mo > 11 || d < 1 || d > 31) return '';
    if (y) y = +y < 100 ? 2000 + +y : +y;
    else {
      let best = 1 / 0;
      const aim = term || +base + 45 * 864e5;
      const middle = new Date(aim).getFullYear();
      for (const c of [-1, 0, 1]) {
        const t = Math.abs(new Date(middle + c, mo, d) - aim);
        if (t < best) {
          best = t;
          y = middle + c;
        }
      }
    }
    const x = new Date(y, mo, d);
    return x.getMonth() === mo ? toISODate(x) : '';
  };
  // "10 may" in lower case is a number and a verb.
  const readDateMatch = (x) =>
    x[5] === 'may'
      ? ''
      : x[1]
        ? resolveDate(monthNumber(x[1]), x[2], x[3])
        : x[5]
          ? resolveDate(monthNumber(x[5]), x[4], x[6])
          : x[7]
            ? resolveDate(x[7] - 1, x[8], x[9])
            : x[10]
              ? resolveDate(x[10] - 1, x[11], x[12])
              : resolveDate(x[14] - 1, x[15], x[13]);

  // "8-11 AM" and "3-6pm" give the start time.
  const timeIn = (s) => {
    const t = s.match(TIME);
    if (!t && /\bmidnight\b/i.test(s)) return '23:59';
    if (!t || +t[1] > 12 || t[1] === '0') return '';
    let ap = (t[3] || t[5]).toLowerCase();
    if (!t[3] && t[4] && ap === 'p' && +t[1] % 12 > +t[4] % 12) ap = 'a';
    return String((+t[1] % 12) + (ap === 'p' ? 12 : 0)).padStart(2, '0') + ':' + (t[2] || '00');
  };
  const trim = (s) => s.replace(/^[\s,;:.)\-–—•*|]+|[\s,;:(\-–—•*|@]+$/g, '');
  const cleanTitle = (s) => {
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
        .replace(new RegExp('(?:\\b(?:at|by|from|@)\\s*|@\\s*)?' + TIME.source, 'gi'), ' ')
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
  // Undo wrapped paragraphs, then put each sentence on its own line.
  const raw = text
      .replace(/\u00a0/g, ' ')
      // Web addresses are full of numbers that look like dates.
      .replace(/https?:\/\/[^\s)]*/g, ' ')
      .replace(/\(\s*\)/g, ' ')
      // "Half credit (5/10)" is a score.
      .replace(/\(\d+\/(?:5|10|20|100)\)/g, ' ')
      .replace(/[\u2010\u2011]/g, '-')
      .replace(/(\d)\s*percent\b/gi, '$1%')
      .split(/\r?\n/)
      .map((l) =>
        l
          .replace(/\s+/g, ' ')
          .replace(/[\p{Cc}\p{Co}●▪◦➢]/gu, '•')
          .trim()
          .slice(0, 1000),
      ) // Longer isn't a real line, and would be slow.
      .filter(Boolean),
    joined = [];
  // A short line with a date that keeps coming back is a page header, not something due.
  const count = {};
  for (const l of raw) count[l] = (count[l] || 0) + 1;
  for (const l of raw) {
    if (count[l] > 2 && l.length < 60 && !l.includes('|') && new RegExp(DATE.source, 'i').test(l)) {
      continue;
    }
    const p = joined.at(-1);
    if (
      p &&
      !p.includes('|') &&
      !l.includes('|') &&
      // The sentence clearly isn't over, or a full-width line carries on in lower case.
      (/\b(and|the|of|on|by|is|due|for|to)$|,$/i.test(p) ||
        (p.length > 60 && !/[.!?:;]$/.test(p) && /^[a-z(]/.test(l)))
    )
      joined[joined.length - 1] = p + ' ' + l;
    else joined.push(l);
  }
  // Side-by-side paragraphs look like a table row. Real cells are short.
  const isProse = (l) => l.split('|').some((c) => c.length > 200 && /[.!?] [A-Z]/.test(c));
  const lines = joined
    .flatMap((l) => (l.includes('|') && isProse(l) ? l.split('|').map((c) => c.trim()) : [l]))
    .filter(Boolean)
    .flatMap((l) =>
      l.includes('|')
        ? [l]
        : l
            .replace(
              /(\b(?:ch|no|dr|prof|sec|vs|pp?|mr|mrs|ms|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thurs?|fri|sat|sun|[ap]\.m|st))\.\s/gi,
              '$1.\uE000',
            )
            .split(/(?<=[.!?])\s+(?=[A-Z])/)
            .map((s) => s.replace(/\uE000/g, ' ')),
    );
  const dates = [],
    weights = [],
    repeats = [],
    daysOff = [],
    seen = {};

  // The first thing that looks like a course code, such as "CSE 2383".
  // Capitals count for more, because "Main 3320" is a building and a room.
  const codes = [
    ...text.matchAll(/\b([A-Z]{2,5})[ -]?(\d{3,4})[A-Z]?\b|\b([A-Z][a-z]{3,}) (\d{4})\b/g),
  ]
    .filter(
      (m) =>
        !/^(fall|spring|summer|winter|hall|room|since|rm|po|box|co|apt|suite|bldg|page|jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|copyright)/i.test(
          m[0],
        ),
    )
    .map((m) => m[0]);
  const code = codes.find((c) => /^[A-Z]{2}/.test(c)) || codes[0] || '';
  const addDate = (t, d, time, on) => {
    if (!d || !/[a-z]{2}/i.test(t)) return;
    // The same thing often appears twice: once in a paragraph and again in the schedule.
    const same = (seen[d] ||= []);
    const key = t.toLowerCase();
    if (
      same.some((k) => k === key || (on && WORK.test(k) && (k.includes(key) || key.includes(k))))
    ) {
      return;
    }
    same.push(key);
    dates.push({ title: t, date: d, time, on });
  };
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const addRepeat = (l) => {
    const day = l.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*days?\b/i);
    if (!day) return; // "Weekly quizzes" doesn't say when, so there's nothing to add.
    const heading = cleanTitle(
      l.replace(
        /\s+(?:(?:is|are|will be)\s+)?(?:given|posted|held|due|every|each|weekly)\b.*$/i,
        '',
      ),
    );
    const title = oneOf(heading);
    if (title.length < 3 || title.length > 60 || !WORK.test(title)) return;
    if (repeats.some((x) => x.title.toLowerCase() === title.toLowerCase())) return;
    repeats.push({ title, day: DAYS.indexOf(day[1].toLowerCase()), time: timeIn(l), on: true });
  };
  let lastDate = '';
  let rowDate = ''; // The date of the table row we're in, or '' outside a table.
  const DATE_ONLY = new RegExp(`^\\W*${DATE.source}\\W*$`, 'i');

  // A table row's cell can wrap, leaving "Due by 2:30: Quiz 3" on a line with no date of its own.
  const readWrappedCell = (l, i) => {
    if (!rowDate || !/\bdue (?:by|at)\b/i.test(l) || !(l.includes('|') || /^\W*due\b/i.test(l)))
      return;
    const [, named] =
      l.match(/\bdue (?:by|at)\b[^|]*?\d ?[ap]\.?m\.?[^:|]{0,20}:\s*([^|]+)/i) || [];
    const cell = l.split('|').find((c) => WORK.test(c) && !/\bdue (?:by|at)\b/i.test(c));
    // When a date is centered beside several lines, the line just above it belongs to it too.
    const next = lines[i + 1] || '';
    const [below] = DATE_ONLY.test(next) ? [...next.matchAll(DATE)].map(readDateMatch) : [];
    const title = cleanTitle(named || cell || '');
    if (title && title.length <= 80) addDate(title, below || rowDate, timeIn(l), true);
  };

  // "HW 3 | 27-Jan | 29-Jan 8:00 PM": covered on the first date and due on the one with a time.
  // Takes those out of the row and returns what's left.
  const STARTS_WITH_DATE = new RegExp(`^\\W*${DATE.source}`, 'i');
  const dateAtStart = (c) => {
    const x = STARTS_WITH_DATE.test(c || '') && [...c.matchAll(DATE)][0];
    return x ? readDateMatch(x) : '';
  };
  const readDueCells = (l) => {
    const cells = l.split('|').map((c) => c.trim());
    for (let i = 0; i < cells.length; i++) {
      if (!/\b(?:hw|home ?work)\b|\bhw\d/i.test(cells[i]) || cells[i].length > 60) continue;
      if (new RegExp(DATE.source, 'i').test(cells[i])) continue;
      const first = dateAtStart(cells[i + 1]);
      if (!first) continue;
      const second = dateAtStart(cells[i + 2]);
      const at = second && timeIn(cells[i + 2]) ? 2 : timeIn(cells[i + 1]) ? 1 : 0;
      if (!at) continue;
      addDate(cleanTitle(cells[i]), at === 2 ? second : first, timeIn(cells[i + at]), true);
      cells.splice(i, at + 1);
      i--;
    }
    return cells.join(' | ');
  };

  // "Week 13 | 7-Apr | 9-Apr" with "Exam 2 | HW 5" on the next line: the row was split in two.
  const readSplitRow = (l, above = '') => {
    const found = [...above.matchAll(DATE)].map(readDateMatch).filter(Boolean);
    if (!found.length || !/^\W*(?:w(?:ee)?k?\W*\d+)?\W*$/i.test(above.replace(DATE, ' '))) return;
    for (const c of l.split('|')) {
      if (WORK.test(c) && !NOT_WORK.test(c) && !LABEL.test(c)) {
        addDate(cleanTitle(c), found[0], timeIn(c), true);
      }
    }
  };

  let topic = ''; // The last "Reading Quizzes: ..." heading, for "These are due on Friday".
  let dueTable = null; // Set inside a table with a "Due date" column.
  lines.forEach((l, i) => {
    const hasDate = new RegExp(DATE.source, 'i').test(l);
    topic = l.match(/^\W*([A-Z][^.:|!?]{3,50}):(?:\s|$)/)?.[1] || topic;
    if (l.includes('|') && !hasDate) {
      const heads = l.split('|').map((c) => c.trim());
      dueTable =
        heads.some((c) => /^due(?: dates?)?$/i.test(c)) && !/^(?:week|wk|date)\b/i.test(heads[0])
          ? { work: (heads[0].match(/^(?!assignment)\w/i) && heads[0].match(WORK)?.[0]) || '' }
          : null;
    } else if (!l.includes('|')) dueTable = null;
    if (hasDate && l.includes('|')) {
      const rest = readDueCells(l);
      if (
        rest !==
        l
          .split('|')
          .map((c) => c.trim())
          .join(' | ')
      ) {
        l = rest;
        if (!new RegExp(DATE.source, 'i').test(l)) {
          readSplitRow(l, lines[i - 1]);
          return;
        }
      }
    }
    if (
      /\b(every|each|weekly)\b/i.test(l) &&
      WORK.test(l) &&
      /\b(mon|tues|wednes|thurs|fri|satur|sun)days?\b|\bweek/i.test(l) &&
      !/%/.test(l) &&
      l.length < 160
    )
      addRepeat(l);
    let g = [];
    const m = [...l.matchAll(DATE)]
      .map((x) => ({ i: x.index, e: x.index + x[0].length, d: readDateMatch(x), md: !!x[1] }))
      .filter((x) => x.d);
    for (const x of m) {
      const p = g.at(-1),
        gap = p && l.slice(p.e, x.i);
      if (p && /^\s*(-|–|—|to|through|thru|until\b[^|•]{0,24})\s*$/i.test(gap)) {
        p.end = x.d;
        p.e = x.e;
      } else if (p && /^\s*(,|&|and|or|,\s*and|\/)\s*$/i.test(gap)) {
        p.ds.push(x.d);
        p.e = x.e;
      } else g.push({ i: x.i, e: x.e, ds: [x.d] });
      const q = g.at(-1),
        r =
          x.md &&
          l.slice(q.e).match(/^\s*[-–—]\s*(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?::|[ap]\.?m|%))/i);
      if (r && +r[1] > +q.ds.at(-1).slice(8) && +r[1] < 32) {
        q.end = q.ds.at(-1).slice(0, 8) + r[1].padStart(2, '0');
        q.e += r[0].length;
      }
    }
    if (!g.length) {
      // "Week 3 assignment due" on a line of its own belongs to the row above it.
      if (lastDate && l.length < 50 && WORK.test(l) && /^\W*week \d+.*\bdue\W*$/i.test(l)) {
        addDate(l.replace(/\W*\bdue\W*$/i, '').replace(/^\W+/, ''), lastDate, '', true);
      } else readWrappedCell(l, i);
      return;
    }
    const lastDateAbove = lastDate;
    lastDate = g.at(-1).end || g.at(-1).ds.at(-1);
    // Is the date a label at the start of the line, with the work after it?
    const lead = /^\W*(?:(?:week|wk|due(?: date)?|date)?\W*\d{0,2}\W*)$/i.test(l.slice(0, g[0].i));
    // "Week 2 | 9/1, 9/3 | Quiz 1 | 9/1": the class meets on the first dates, and the last is when
    // it's due.
    const last = g.at(-1);
    if (
      lead &&
      g.length > 1 &&
      !l.slice(last.e).trim() &&
      /\|[^|]*[a-z][^|]*\|/i.test(l.slice(g[0].e, last.i))
    ) {
      l = l.slice(0, last.i);
      g = [{ i: g[0].i, e: g[0].e, ds: last.ds, end: last.end }];
    }
    rowDate = lead ? g[0].end || g[0].ds.at(-1) : '';
    g.forEach((x, k) => {
      const near = lead
        ? l.slice(x.e, g[k + 1]?.i ?? l.length)
        : g.length > 1
          ? l.slice(k ? g[k - 1].e : 0, x.i)
          : l;
      // In "10/6 | Ch. 5 | No class", only part of that week is off.
      const cell = lead ? near.split('|').find((c) => /\w/.test(c)) || '' : near;
      if (/\b(no (?:\w+ )?class|break|holiday|recess)/i.test(cell)) {
        daysOff.push({ from: x.ds[0], to: x.end || x.ds.at(-1) });
      }
    });
    g.forEach((x, k) => {
      const next = g[k + 1]?.i ?? l.length,
        after = l.slice(x.e, next),
        before = l.slice(k ? g[k - 1].e : 0, x.i);
      let seg = lead ? after : before;
      if (!lead) {
        const parts = seg.split(/,\s*(?:and|while|but)\s+|;\s+(?!\s*$)/i);
        if (parts.length > 1 && WORK.test(parts.at(-1))) seg = parts.at(-1);
        if (k === g.length - 1 && (!cleanTitle(seg) || (WORK.test(after) && !WORK.test(seg))))
          seg = after;
      }
      const only = g.length === 1;
      const bare = (t) => t.replace(MEETS, ' ');
      const time =
        timeIn(bare(after).slice(0, 40)) ||
        timeIn(after.slice(0, 40)) ||
        (only ? timeIn(bare(l)) || timeIn(l) : '');
      if (lead && only && !l.includes('|') && !cleanTitle(seg)) {
        const p = lines[i - 1] || '',
          n = lines[i + 1] || '',
          has = (s) => s.search(new RegExp(DATE.source, 'i')) >= 0;
        if (/\b(due|on|by)\W*$|:$/i.test(p) && !has(p)) seg = p;
        else if (n && !has(n) && !n.includes('|')) seg = n;
      }
      const cells = seg
          .split(/[|•]/)
          .map((s) => s.trim())
          .filter((s, n, all) => s && !(all.length > 1 && /^week \d+\s*:/i.test(s))),
        work = cells.filter((c) => WORK.test(c) && !NOT_WORK.test(c));
      let items = [seg];
      if (cells.length > 1 && work.length) {
        // A cell that only says "due by 5pm" is about the cell next to it.
        const rest = cells.filter((c) => !work.includes(c)).join(', ');
        items = work.map((c) => (cleanTitle(c) ? c : `${rest} due`));
      }
      items = items.flatMap((s) => {
        const p = s.split(/;\s*/).filter(Boolean);
        return p.length > 1 && p.every((q) => WORK.test(q)) ? p : [s];
      });
      for (let s of items) {
        // "No class: Test 2 opens 10/3" is still a test.
        if (g.length > 1 || /\bopens?\b/i.test(l)) {
          s = s.replace(/^\W*no class\W+(?=(?:exam|test|midterm|quiz)\b)/i, '');
        }
        const due = s.match(/^.*\b(?:assignments?|work|items?) due\s*:\s*(.*)$/i);
        if (due) s = due[1];
        if (/^\W*(n\/a|none|tb[ad])\b/i.test(s)) continue;
        const on =
          Boolean(dueTable) ||
          (WORK.test(s) && !NOT_WORK.test(s) && !(LABEL.test(s) && !/\bdue\b/i.test(s)));
        let t = cleanTitle(s);
        if (dueTable?.work && t && !WORK.test(t)) t = `${dueTable.work}: ${t}`;
        // "These assignments are due Friday" is about whatever the paragraph is about.
        if (/^(?:these|this|those|they|it|all)\b(?:\s\w+)?$/i.test(t) && topic)
          t = cleanTitle(topic);
        const week = s.match(/\bweek \d+/i);
        if (week && /^(assignments?|home ?work|quiz|discussion)$/i.test(t)) {
          t = `${week[0]} ${t.toLowerCase()}`;
        }
        // Weekly work is due when the week ends. So is anything if the line above gives that date.
        const isWeek = x.end && parseDate(x.end) - parseDate(x.ds[0]) >= 4 * 864e5;
        const dueAtEnd =
          /\b(due|hws?|home ?work|assignments?|available)\b/i.test(s) ||
          (isWeek && /\b(quiz|discussion)/i.test(s)) ||
          (isWeek && lastDateAbove === x.end);
        const ds = x.end && dueAtEnd ? [x.end] : x.ds;
        for (const d of ds) addDate(t, d, time, on);
      }
    });
  });
  // "Your grade consists of homework (25%)" is about homework.
  const LIST_INTRO =
    /^.*(?::\s+|\b(?:consists? of|based on|composed of|made up of|includes?)\s+)(?=\S*[a-z])/i;
  let line = 0; // Where the weight being added was found.
  const addWeight = (n, w, fromTable) => {
    n = cleanTitle(
      (fromTable ? n : n.replace(LIST_INTRO, ''))
        .replace(/^\W*(?:these|those)\s+(?=[a-z])/i, '')
        .replace(/^\W*(?:of|toward) (?:your|the) (?:\w+ )?grade\b\W*/i, '')
        .replace(
          /\s+(?:will\s+)?(?:counts?|(?:is|are|be) worth|worth|makes? up|accounts?|is|are)(?:\s+(?:for|as|toward))?\W*$/i,
          '',
        )
        .replace(/\s+(?:that|which)\W*$/i, ''),
    );
    n = n[0] ? n[0].toUpperCase() + n.slice(1) : '';
    if (
      n.length < 2 ||
      n.length > 60 ||
      /^(?:[A-DF][+-]?|each)$/i.test(n) ||
      /^(?:you|these|this|that|therefore|it|we|in total|as a result)\b/i.test(n) ||
      !(w > 0) ||
      // The same name can be in a paragraph and again in the grading table.
      weights.some((z) => z.n.toLowerCase() === n.toLowerCase() && line - z.line <= 6)
    )
      return;
    weights.push({ n, w, on: true, line, fromTable });
  };

  // Lines with a percentage that is a rule, not a weight: "late work loses 10% per day".
  const NOT_A_WEIGHT =
    /\b(late|penalt\w*|deduct\w*|loses?|per day|each day|above|below|at least|minimum|curve[ds]?|extra credit|bonus|total|or (?:higher|better|more|above)|to pass|absen\w*|missing|drops?|lowers?|reduc\w*|must|up to)\b/i;
  for (let l of lines) {
    line++;
    // A table row is a name in one cell and a percentage in another.
    const cells = l.split('|').map((c) => c.trim());
    const value = cells.findIndex((c) => /\d\s*%/.test(c));
    if (cells.length > 1 && value >= 0) {
      const name = value ? cells[0] : /^\W*[\d.]+\s*%\W*$/.test(cells[0]) ? cells[1] : '';
      const percents = cells[value].match(/\d+(?:\.\d+)?\s*%/g);
      const isRange = /\d\s*%?\s*[-–]\s*\d+(\.\d+)?\s*%/.test(cells[value]);
      if (/[a-z]{2}/i.test(name) && percents.length === 1 && !isRange) {
        const isDate = new RegExp(DATE.source, 'i').test(name);
        if (!NOT_A_WEIGHT.test(name) && !isDate)
          addWeight(name.slice(0, 60), parseFloat(percents[0]), true);
        continue;
      }
    }
    // "25% x 3 = 75%" is 75%.
    l = l.replace(
      /\(?\s*\d+(?:\.\d+)?\s*%?\s*[x×*]\s*\d+(?:\.\d+)?\s*%?\s*=\s*(\d+(?:\.\d+)?\s*%)/i,
      ' ($1',
    );
    l = l.replace(/[;,]?\s*\beach\s+(?:worth\s+)?\d+(?:\.\d+)?\s*%/i, '');
    if (NOT_A_WEIGHT.test(l) || /\d\s*%?\s*(-|–|to)\s*\d+(\.\d+)?\s*%/.test(l)) continue;
    const each = l.match(/[@(,x]?\s*(\d+(?:\.\d+)?)\s*%\s*(?:each|apiece)\)?/i);
    if (each) {
      const rest = l.replace(each[0], ' ');
      if (/\d\s*%/.test(rest)) l = rest;
      else {
        const n = rest.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\b/i);
        if (n) {
          addWeight(rest, (NUMBER_WORDS[n[1].toLowerCase()] || +n[1]) * each[1]);
          continue;
        }
      }
    }
    const a = [...l.matchAll(/([a-z][^%|]*?)[\s:|.\-–—=(,]*?(\d{1,3}(?:\.\d+)?)\s*%/gi)].map(
        (x) => [x[1], +x[2]],
      ),
      b = /^\W*\d+(\.\d+)?\s*%/.test(l)
        ? [
            ...l.matchAll(
              /(\d{1,3}(?:\.\d+)?)\s*%[\s:|\-–—)]*(?:of\s+)?([a-z](?:[^%|;,\d]|\d(?![\d.]*\s*%))*)/gi,
            ),
          ].map((x) => [x[2], +x[1]])
        : [];
    if (l.length > 130 && a.length < 2) continue;
    for (const [n, w] of b.length ? b : a) if (w <= 100) addWeight(n, w);
  }

  // A real grading table adds up to 100. If one does, percentages elsewhere are only commentary.
  const total = (list) => list.reduce((sum, x) => sum + x.w, 0);
  const tables = [];
  for (const weight of weights) {
    const last = tables.at(-1);
    if (last && weight.line - last.at(-1).line <= 6) last.push(weight);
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
  if (best.length > 1) weights.splice(0, weights.length, ...best);
  else if (weights.filter((x) => x.fromTable).length > 1) {
    weights.splice(0, weights.length, ...weights.filter((x) => x.fromTable));
  }

  const names = new Set();
  const unique = weights.filter((x) => {
    const name = x.n.toLowerCase();
    return !names.has(name) && names.add(name);
  });
  weights.splice(0, weights.length, ...unique);

  // No percentages found, so look for points instead.
  let mode = 'percent';
  const percents = weights.splice(0, best.length > 1 ? 0 : weights.length);
  if (!weights.length) {
    let table = false;
    for (const l of lines) {
      if (!/\d/.test(l) && /\b(points?|pts)\b/i.test(l) && l.length < 80) {
        table = true;
        continue;
      }
      if (NOT_A_WEIGHT.test(l) || /\d\s*(-|–|to)\s*\d+\s*(points?|pts?)/i.test(l)) {
        table = table && !/\btotal\b/i.test(l);
        continue;
      }
      const row = table && l.match(/^(.*[a-z].*?)[\s|:.\-–]+(\d{1,4})$/i);
      if (row && l.search(new RegExp(DATE.source, 'i')) < 0) {
        addWeight(row[1], +row[2]);
        continue;
      }
      if (table && !/\d/.test(l)) table = false;
      if (l.length <= 130)
        for (const x of (/(points?|pts?)\b.*\b(points?|pts?)\b/i.test(l)
          ? l.replace(/\(?\s*\d+\s*(?:x|×|@|at)\s*\d+\s*(?:points?|pts?)(?:\s*each)?\s*\)?/i, ' ')
          : l
        ).matchAll(/([a-z][^|;]*?)[\s:|,.\-–—=(]*?(\d{1,4})\s*(?:points?|pts?)\b(?!\s*each)/gi))
          addWeight(x[1].replace(DATE, ' '), +x[2]);
    }
    // Stray percentages in the rules are weaker evidence than a table of points.
    if (weights.length > (percents.length > 1 ? 2 : 1) && !percents.some((x) => x.fromTable)) {
      mode = 'points';
    } else weights.splice(0, weights.length, ...percents);
  }
  dates.sort((a, b) => a.date.localeCompare(b.date));
  return {
    code,
    dates,
    weights: weights.map(({ n, w, on }) => ({ n, w, on })),
    mode,
    repeats: repeats.slice(0, 8),
    daysOff,
  };
}
