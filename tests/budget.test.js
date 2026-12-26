import assert from 'node:assert/strict';
import { test } from 'node:test';
import { correctionTo, getBalance, paydayFrom, planSpending } from '../src/lib/budget.js';
import { applyRecords, toRecords } from '../src/lib/records.js';

const spent = (amt, date = '2027-01-04') => ({ amt, date, cat: 'Food' });
const received = (amt, date = '2027-01-01') => ({ amt, date, kind: 'in' });

test('the balance is everything in, less everything out', () => {
  const entries = [received(200), spent(45.1), spent(20.2), { amt: -5, kind: 'fix' }];
  assert.equal(getBalance(entries), 129.7);
  const fixed = [...entries, { amt: correctionTo(entries, 100), kind: 'fix' }];
  assert.equal(getBalance(fixed), 100);
});

test('paydays repeat, and the 31st becomes the last day of a short month', () => {
  const from = (every, day, date = '2027-01-08') => paydayFrom({ date, every }, day);
  assert.equal(from('twoweeks', '2027-01-08'), '2027-01-08');
  assert.equal(from('twoweeks', '2027-01-09'), '2027-01-22');
  assert.equal(from('week', '2027-03-15'), '2027-03-19'); // Past the clock change.
  assert.equal(from('once', '2027-01-09'), '');
  assert.equal(from('month', '2027-02-01', '2027-01-31'), '2027-02-28');
  assert.equal(from('month', '2027-03-01', '2027-01-31'), '2027-03-31');
  assert.equal(from('month', '2028-01-09', '2027-01-08'), '2028-02-08');
});

test('spending a day counts today, stops before payday, and leaves out what is set aside', () => {
  const payday = { date: '2027-01-08', every: 'twoweeks', aside: 60 };
  const plan = planSpending([received(100)], payday, '2027-01-04');
  assert.deepEqual([plan.next, plan.days, plan.canSpend, plan.perDay], ['2027-01-08', 4, 40, 10]);
});

test("buying something uses up today's share, and going over lowers the days after", () => {
  const payday = { date: '2027-01-08', every: 'once', aside: 0 };
  const under = planSpending([received(40), spent(4)], payday, '2027-01-04');
  assert.deepEqual([under.perDay, under.leftToday], [10, 6]);
  const over = planSpending([received(40), spent(16)], payday, '2027-01-04');
  assert.deepEqual([over.perDay, over.leftToday, over.perDayAfter], [10, -6, 8]);
});

test('payday itself points to the next one, and no payday means the end of the month', () => {
  const payday = { date: '2027-01-08', every: 'week', aside: 0 };
  const onPayday = planSpending([received(70)], payday, '2027-01-08');
  assert.deepEqual([onPayday.isPayday, onPayday.next, onPayday.perDay], [true, '2027-01-15', 10]);
  assert.equal(planSpending([received(40)], null, '2027-01-28').perDay, 10);
  assert.equal(planSpending([spent(5)], null, '2027-01-28').perDay, 0); // Never negative.
});

test('records from a newer version of the app are passed along, not deleted', () => {
  const planner = { classes: [], tasks: [], spend: [] };
  const records = { m_payday: '{"date":"","every":"once","aside":5}', x_new: '{"a":1}' };
  applyRecords(planner, records);
  assert.equal(planner.payday.aside, 5);
  assert.deepEqual(toRecords(planner), records);
});
