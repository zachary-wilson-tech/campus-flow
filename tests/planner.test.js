import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRecords, revertRecords, toRecords } from '../src/lib/records.js';
import { firstWeekday, repeatDates } from '../src/lib/repeat.js';
import { planStudy } from '../src/lib/study-plan.js';

test('weekly dates skip spring break and cross the clock change', () => {
  const springBreak = [{ from: '2027-03-15', to: '2027-03-19' }];
  assert.deepEqual(repeatDates('2027-03-05', '2027-03-26', 1, springBreak), [
    '2027-03-05',
    '2027-03-12',
    '2027-03-26',
  ]);
  assert.equal(firstWeekday(5, '2027-01-20'), '2027-01-22');
  assert.equal(repeatDates('2027-01-01', '2099-01-01').length, 60); // A mistyped year is capped.
});

test('study sessions are spread out, end the day before, and avoid busy days', () => {
  const exam = { title: 'Exam 1', cid: 'c1', date: '2027-02-11' };
  const plan = (tasks) => planStudy(tasks, exam, { sessions: 3, today: '2027-02-01' });
  const quiet = plan([]);
  assert.deepEqual(
    quiet.map((s) => s.title),
    ['Study for Exam 1', 'Study for Exam 1', 'Review for Exam 1'],
  );
  assert.equal(quiet.at(-1).date, '2027-02-10');

  const busy = plan([{ date: quiet[0].date, done: false }]);
  assert.notEqual(busy[0].date, quiet[0].date);
});

test('study sessions never land in the past or on the day itself', () => {
  const exam = { title: 'Quiz', cid: '', date: '2027-02-03' };
  const dates = planStudy([], exam, { sessions: 6, today: '2027-02-01' }).map((s) => s.date);
  assert.deepEqual(dates, ['2027-02-01', '2027-02-02']);
  assert.deepEqual(planStudy([], exam, { today: '2027-02-03' }), []);
});

test('undo takes back one change, and keeps what arrived from another device since', () => {
  const planner = {
    classes: [],
    tasks: [{ id: 'a', title: 'Lab' }],
    spend: [],
    income: 100,
    limits: {},
  };
  const before = toRecords(planner);
  const after = { ...before };
  delete after.t_a; // Deleted here.
  const now = { ...after, t_b: '{"id":"b","title":"From my phone"}' };
  applyRecords(planner, revertRecords(now, before, after));
  assert.deepEqual(
    planner.tasks.map((t) => t.title),
    ['Lab', 'From my phone'],
  );
});
