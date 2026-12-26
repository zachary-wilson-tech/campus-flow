// Made-up syllabi, each copying the layout of a real one that was once read wrong.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSyllabus } from '../src/lib/syllabus.js';

const read = (text, today = '2027-01-13') => {
  const r = parseSyllabus(text, today);
  return {
    ...r,
    due: r.dates.filter((d) => d.on).map((d) => [d.date, d.time, d.title].join(' ').trim()),
    parts: r.weights.map((w) => `${w.n} ${w.w}`),
  };
};

test('plain sentences', () => {
  const r = read(`CSE 2383 Spring 2027
Homework 30%
Midterm 30%
Final exam 40%
Homework 1 is due February 5 at 11:59 PM.
Final Exam: Our Final Exam is Thursday, May 6 from 7pm-10pm.`);
  assert.equal(r.code, 'CSE 2383');
  assert.deepEqual(r.parts, ['Homework 30', 'Midterm 30', 'Final exam 40']);
  assert.deepEqual(r.due, ['2027-02-05 23:59 Homework 1', '2027-05-06 19:00 Final Exam']);
});

test('a building and room is not the course code', () => {
  assert.equal(read('Tuesday 12:30pm in Old Main 3320 | MA 1723-07 Calculus II').code, 'MA 1723');
});

test('a table with a due date column', () => {
  const r = read(`Homework Chapter | Due Date | Due Time
Chapter 1 | 02/01/2027 | 11:59 PM (CST)
Chapter 2 | 02/15/2027 | 11:59 PM (CST)
Week Starting | M | W | F
02/22 | Ch. 3 | Ch. 3/Exam 1 | No Class`);
  assert.deepEqual(r.due, [
    '2027-02-01 23:59 Homework: Chapter 1',
    '2027-02-15 23:59 Homework: Chapter 2',
  ]);
  assert.deepEqual(r.daysOff, []); // Only part of that week is off.
});

test('separate class and due dates in one row', () => {
  const r =
    read(`W3 | o (1.2) Graphs | HW1.2 | 27-Jan | 29-Jan 8:00 PM | o (2.1) Measures | HW2.1 | 29-Jan | 3-Feb 8:00 PM
W5 | o (2.3) Measures | HW2.3 | 10-Feb | 12-Feb o Exam 1 in class Review 8:00 PM | Exam 1 Review HW | 12-Feb | 18-Feb Midnight
W6 | Q&A for Exam 1 | 17-Feb | Exam 1 (Chapters 1 and 2) in class | 19-Feb
W8 | o (4.1) Variables | HW4.1 | 5-Mar 8:00 PM`);
  assert.deepEqual(r.due, [
    '2027-01-29 20:00 HW1.2',
    '2027-02-03 20:00 HW2.1',
    '2027-02-12 20:00 HW2.3',
    '2027-02-18 23:59 Exam 1 Review HW',
    '2027-02-19  Exam 1 (Chapters 1 and 2)',
    '2027-03-05 20:00 HW4.1', // Not March 8.
  ]);
});

test('a row split over two lines', () => {
  const r = read(`W13 | 6-Apr | 8-Apr
o Exam 2 (Chapters 3 and 4) in class | o (5.1) Sampling | HW5.1 | 13-Apr 8:00 PM`);
  assert.deepEqual(r.due, ['2027-04-06  Exam 2 (Chapters 3 and 4)', '2027-04-13 20:00 HW5.1']);
});

test('"these assignments" takes the name of its paragraph', () => {
  const filler = 'These exercises help you review the skills you need before the course begins. ';
  const r = read(
    `Skills Review Assignments: ${filler.repeat(4)}These assignments are due on Saturday, February 6 by 11:59 p.m. | Course Work:`,
  );
  assert.deepEqual(r.due, ['2027-02-06 23:59 Skills Review Assignments']);
});

test('class meeting times are not the exam time', () => {
  const r = read('May 7 | (TTH 11:00 am) Final Exam: Friday 12:00 to 3:00 pm');
  assert.deepEqual(r.due, ['2027-05-07 12:00 Final Exam']);
});

test('weights written as sentences', () => {
  const r = read(`These tests make up 55% of the final grade (18.33% for each test).
11 homework assignments that are worth 15% of your final grade
Test review assignments that are worth 5% of your final grade
A Final Exam that is worth 25% of grade.`);
  assert.deepEqual(r.parts, [
    'Tests 55',
    'Homework assignments 15',
    'Test review assignments 5',
    'Final Exam 25',
  ]);
});

test('a grading table wins over the paragraphs above it', () => {
  const r = read(`Homework (25%) - see the schedule.
Exams (25% x 3 = 75%) - there will be three.
Bring a calculator.
Bring a pencil.
Use the tables.
No phones.
No talking.
Be on time.
Assessment | Weight
Exam 1 | 25%
Exam 2 | 25%
Exam 3 | 25%
Homework | 25%`);
  assert.deepEqual(r.parts, ['Exam 1 25', 'Exam 2 25', 'Exam 3 25', 'Homework 25']);
});

test('days off and weekly work', () => {
  const r = read(`Reading quizzes are due every Monday.
No class on March 15-19 for spring break.`);
  assert.deepEqual(r.daysOff, [{ from: '2027-03-15', to: '2027-03-19' }]);
  assert.deepEqual([r.repeats[0].title, r.repeats[0].day], ['Reading quiz', 1]);
});

test('a note in brackets does not hide a weight, and a total row is still skipped', () => {
  const r = read(`Homework (6 total, lowest dropped) | 25%
Labs | 15%
Midterm exams (2) | 30%
Final Exam | 30%
Total | 100%`);
  assert.deepEqual(r.parts, [
    'Homework (6 total, lowest dropped) 25',
    'Labs 15',
    'Midterm exams 30',
    'Final Exam 30',
  ]);
});
