import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addsUpTo100, computeGrade, setGradingMode, toPercentParts } from '../src/lib/grades.js';

const part = (w, s = '') => ({ w, s });

test('the score needed on what is left', () => {
  // 30% at 94 and 30% at 86 is 54 points, so a 90 needs 36 more from the last 40.
  const { now, need, rest } = computeGrade([part(30, 94), part(30, 86), part(40)], 90);
  assert.equal(now, 90);
  assert.equal(need, 90);
  assert.equal(rest, 40);
});

test('getting exactly the needed score reaches the target', () => {
  const parts = [part(20, 71.5), part(35, 88), part(45)];
  const { need } = computeGrade(parts, 85);
  const { now } = computeGrade([...parts.slice(0, 2), part(45, need)], 85);
  assert.ok(Math.abs(now - 85) < 1e-9);
});

test('a zero counts as a score, and a blank does not', () => {
  assert.equal(computeGrade([part(50, 0), part(50)], 90).now, 0);
  assert.equal(computeGrade([part(50), part(50)], 90).now, null);
  assert.equal(computeGrade([part(100, 80)], 90).need, null); // Nothing is left.
});

test('points work like weights', () => {
  const course = { mode: 'points', parts: [part(200, 150), part(300)] };
  const { now, need } = computeGrade(toPercentParts(course), 81);
  assert.equal(now, 75);
  assert.equal(need, 85); // 405 of 500 points, less the 150 earned, from 300.
});

test('switching between points and percent keeps the grade', () => {
  const course = { mode: 'points', parts: [part(50, 45), part(150, 120)] };
  setGradingMode(course, 'percent');
  assert.deepEqual(course.parts, [part(25, 90), part(75, 80)]);
  assert.equal(computeGrade(toPercentParts(course), 90).now, 82.5);
});

test('three equal parts turned into percents do not raise the 100% warning', () => {
  const course = { mode: 'points', parts: [1, 2, 3].map((n) => ({ n, w: 50, s: '' })) };
  setGradingMode(course, 'percent');
  const total = course.parts.reduce((sum, p) => sum + p.w, 0);
  assert.notEqual(total, 100);
  assert.ok(addsUpTo100(total));
  assert.ok(!addsUpTo100(99.9) && !addsUpTo100(95));
});
