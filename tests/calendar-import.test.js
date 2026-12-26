// The events below copy the shape of a real Canvas feed, with made-up content.
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.TZ = 'America/Chicago';
const { parseICS } = await import('../src/lib/calendar.js');
const { courseCode, groupBySection, mergeEvents, sortEvents, splitCanvasTitle } =
  await import('../src/lib/calendar-import.js');

const TODAY = '2027-01-15';
const event = (uid, title, start, more = []) =>
  ['BEGIN:VEVENT', `UID:${uid}`, start, `SUMMARY:${title}`, ...more, 'END:VEVENT'].join('\n');
const day = (d) => `DTSTART;VALUE=DATE;VALUE=DATE:${d}`;
const link = (id) => `URL;VALUE=URI:https://canvas.example.edu/calendar?month=02#assignment_${id}`;
const read = (...events) =>
  sortEvents(parseICS(['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\n')).events);
const planner = (classes = [], tasks = []) => ({ classes, tasks });
const calc = { id: 'c1', name: 'MA 1713' };

const HOMEWORK = event(
  'event-assignment-11',
  'Homework 1 (2.1 & 2.2) [MA-1713-04-202710]',
  day('20270201'),
  [link(11)],
);
const lectures = ['20270118', '20270120', '20270122'].map((d, i) =>
  event(
    `event-calendar-event-${i}`,
    'MA-1713-04-202710 Calculus I (Spring 2027) [MA-1713-04-202710]',
    `DTSTART:${d}T170000Z`,
  ),
);

test('class meetings are left out, and one-off events are kept', () => {
  const { work, meetings } = read(
    HOMEWORK,
    ...lectures,
    event(
      'event-calendar-event-9',
      'Review session [MA-1713-04-202710]',
      'DTSTART:20270210T000000Z',
    ),
  );
  assert.equal(meetings.length, 3);
  assert.deepEqual(
    work.map((e) => e.title),
    ['Homework 1 (2.1 & 2.2)', 'Review session'],
  );
  assert.equal(work[1].date, '2027-02-09'); // Midnight UTC is 6 PM the day before in Mississippi.
  assert.equal(work[1].time, '18:00');
});

test('all-day Canvas work is due at 11:59 PM, but tests are left without a time', () => {
  const { work } = read(
    HOMEWORK,
    event('event-assignment-12', 'Exam 1 [MA-1713-04-202710]', day('20270212')),
  );
  assert.deepEqual(
    work.map((e) => e.time),
    ['23:59', ''],
  );
  const time = (title) => read(event('event-assignment-1', title, day('20270212'))).work[0].time;
  assert.deepEqual(['Test2', 'Final', 'Final Report', 'Latest news'].map(time), [
    '',
    '',
    '23:59',
    '23:59',
  ]);
});

test('section codes come off titles, and other brackets stay', () => {
  assert.equal(splitCanvasTitle('Lab [part 2] [CSE-1384-01]').title, 'Lab [part 2]');
  assert.deepEqual(
    splitCanvasTitle('Lab 5 (CSE-1384-01-202710 Data Structures (Spring 2027)) [-XL-ab1-99]'),
    {
      title: 'Lab 5',
      section: '-XL-ab1-99',
      sectionName: 'CSE-1384-01-202710 Data Structures (Spring 2027)',
    },
  );
  assert.equal(courseCode('-XL-jes256-1267055'), '');
  assert.equal(
    read(event('x@google.com', 'Party [bring food]', day('20270201'))).work[0].title,
    'Party [bring food]',
  );
});

test('Canvas classes are matched by code or name, and merged sections by what they mention', () => {
  const feed = read(
    HOMEWORK,
    ...lectures,
    event(
      'event-assignment-override-7',
      'Lab 5 (CSE-1384-01-202710 Data Structures (Spring 2027)) [-XL-ab1-99]',
      day('20270203'),
      [link(70)],
    ),
    event('event-assignment-21', 'Project 1 [-XL-zz9-55]', day('20270204')),
  );
  const classes = [
    { id: 'a', name: 'Calculus I' },
    { id: 'b', name: 'CSE 1384' },
  ];
  const groups = groupBySection(planner(classes), feed, TODAY);
  assert.deepEqual(
    groups.map((g) => [g.code, g.cid, g.known]),
    [
      ['MA 1713', 'a', false],
      ['CSE 1384', 'b', false],
      ['', '', false],
    ],
  );
});

test('importing again remembers the class, moves dates and makes no copies', () => {
  const p = planner([{ id: 'x', name: 'Architecture' }]);
  const first = read(
    event('event-assignment-21', 'Project 1 [-XL-zz9-55]', day('20270204'), [link(21)]),
  );
  mergeEvents(p, first.work, () => 'x', TODAY);
  p.tasks[0].done = true;

  const again = read(
    // The section got its own date, so Canvas gave the same assignment a new id.
    event('event-assignment-override-3', 'Project 1 [-XL-zz9-55]', day('20270206'), [link(21)]),
    event('event-assignment-22', 'Project 2 [-XL-zz9-55]', day('20270218'), [link(22)]),
  );
  const [group] = groupBySection(p, again, TODAY);
  assert.equal(group.known, true);
  assert.equal(group.cid, 'x');
  assert.deepEqual(
    mergeEvents(p, again.work, () => group.cid, TODAY),
    { added: 1, updated: 1, past: 0 },
  );
  assert.deepEqual(
    p.tasks.map((t) => [t.title, t.date, t.done]),
    [
      ['Project 1', '2027-02-06', true],
      ['Project 2', '2027-02-18', false],
    ],
  );
  assert.deepEqual(
    mergeEvents(p, again.work, () => 'x', TODAY),
    { added: 0, updated: 0, past: 0 },
  );
});

test("work already added from a syllabus isn't added twice", () => {
  const task = {
    id: 't1',
    title: 'Homework 1',
    cid: 'c1',
    date: '2027-02-02',
    time: '',
    done: false,
  };
  const p = planner([calc], [task]);
  assert.deepEqual(
    mergeEvents(p, read(HOMEWORK).work, () => 'c1', TODAY),
    { added: 0, updated: 1, past: 0 },
  );
  assert.equal(p.tasks.length, 1);
  assert.equal(p.tasks[0].date, '2027-02-01');
  assert.equal(p.tasks[0].title, 'Homework 1'); // The student's own wording stays.
});

test("a student's own title and time are kept", () => {
  const p = planner([calc]);
  const exam = read(event('event-assignment-12', 'Exam 1 [MA-1713-04-202710]', day('20270212')));
  mergeEvents(p, exam.work, () => 'c1', TODAY);
  Object.assign(p.tasks[0], { title: 'Exam 1, bring calculator', time: '12:00' });
  mergeEvents(p, exam.work, () => 'c1', TODAY);
  assert.deepEqual([p.tasks[0].title, p.tasks[0].time], ['Exam 1, bring calculator', '12:00']);
});

test('due dates imported before titles were cleaned up are tidied, not copied', () => {
  const raw = 'Homework 1 (2.1 & 2.2) [MA-1713-04-202710]';
  const p = planner(
    [calc],
    [
      {
        id: 't1',
        title: raw,
        src: raw,
        cid: '',
        date: '2027-02-01',
        time: '',
        done: false,
        uid: 'event-assignment-11',
      },
    ],
  );
  mergeEvents(p, read(HOMEWORK).work, () => 'c1', TODAY);
  assert.deepEqual(
    [p.tasks.length, p.tasks[0].title, p.tasks[0].cid],
    [1, 'Homework 1 (2.1 & 2.2)', 'c1'],
  );
});

test('a class can be left out, and past work is counted', () => {
  const p = planner();
  const feed = read(HOMEWORK, event('event-assignment-1', 'Quiz 0 [CSE-1384-01]', day('20270110')));
  const count = mergeEvents(p, feed.work, (s) => (s.startsWith('MA') ? null : ''), TODAY);
  assert.deepEqual(count, { added: 0, updated: 0, past: 1 });
});

test('other calendars: time zones, canceled events and changed repeats', () => {
  const { events, repeat } = parseICS(
    [
      event('1', 'New York', 'DTSTART;TZID=America/New_York:20270201T100000'),
      event('2', 'Outlook', 'DTSTART;TZID="Central Standard Time":20270201T100000'),
      event('3', 'Canceled', day('20270201'), ['STATUS:CANCELLED']),
      event('4', 'Weekly', 'DTSTART:20270201T160000Z', ['RRULE:FREQ=WEEKLY']),
      event('4', 'Weekly', 'DTSTART:20270208T170000Z', ['RECURRENCE-ID:20270208T160000Z']),
      event('5', 'Old Canvas', 'DTSTART;VALUE=DATE:20270201T000000'),
    ].join('\n'),
  );
  assert.equal(repeat, 1);
  assert.deepEqual(
    events.map((e) => [e.title, e.time]),
    [
      ['New York', '09:00'],
      ['Outlook', '10:00'],
      ['Old Canvas', ''],
    ],
  );
});
