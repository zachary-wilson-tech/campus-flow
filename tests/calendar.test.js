import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseICS, shortUid, toICS } from '../src/lib/calendar.js';

const event = (uid) =>
  `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:Exam\r\nDTSTART;VALUE=DATE:20270120\r\nEND:VEVENT\r\nEND:VCALENDAR`;
test('long calendar ids are shortened the same way every time, and stay distinct', () => {
  const long = 'x'.repeat(5000);
  const uid = parseICS(event(long)).events[0].uid;
  assert.equal(uid.length, 200);
  assert.equal(uid, parseICS(event(long)).events[0].uid);
  assert.notEqual(uid, shortUid(`${long}y`));
  assert.equal(parseICS(event('abc@canvas')).events[0].uid, 'abc@canvas');
});

test('reminders match what the page says', () => {
  const task = (time) => [{ id: 'a', title: 'x', date: '2027-01-20', time }];
  const name = () => '';
  assert.match(toICS(task('10:00'), name, new Date()), /TRIGGER:-P1D/);
  assert.match(toICS(task(''), name, new Date()), /TRIGGER:-PT6H/); // Midnight less 6 hours.
});

test('a saved calendar reads back the same, with commas, long titles and accents', () => {
  const tasks = [
    {
      id: 'a',
      title: `Read Más, chapters 1; 2 \\ 3 ${'and more '.repeat(20)}end`,
      date: '2027-01-20',
      time: '',
    },
    { id: 'b', title: 'Exam 1', date: '2027-03-14', time: '23:59' }, // The day the clocks change.
  ];
  const text = toICS(tasks, () => '', new Date());
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  assert.deepEqual(
    parseICS(text).events.map(({ title, date, time }) => ({ title, date, time })),
    tasks.map(({ title, date, time }) => ({ title, date, time })),
  );
});

test('an event with an impossible date or time is left out', () => {
  const at = (start) =>
    parseICS(event('a').replace('DTSTART;VALUE=DATE:20270120', `DTSTART${start}`)).events;
  assert.equal(at(';VALUE=DATE:20271399').length, 0);
  assert.equal(at(';VALUE=DATE:20270231').length, 0);
  assert.equal(at(':20270120T996000').length, 0);
  assert.equal(at(':20270120T235900').length, 1);
});
