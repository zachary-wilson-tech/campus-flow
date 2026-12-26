import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBackup } from '../src/lib/backup.js';
import { parseICS, shortUid, toICS } from '../src/lib/calendar.js';
import { addsUpTo100, setGradingMode } from '../src/lib/grades.js';
import { createSyncEngine, RecordRejectedError, RefusedError } from '../src/lib/sync-engine.js';
import { safeColor } from '../src/lib/text.js';

const CATEGORIES = ['Food', 'Gas', 'Bills', 'School', 'Fun', 'Other'];
const planner = () => ({
  v: 1,
  sample: false,
  classes: [
    {
      id: 'c1',
      name: 'Calc',
      color: '#A8B8A2',
      target: 90,
      parts: [{ id: 'p1', n: 'Final', w: 40, s: '' }],
      mode: 'points',
    },
  ],
  tasks: [
    {
      id: 't1',
      title: 'Quiz',
      cid: 'c1',
      date: '2027-01-20',
      time: '23:59',
      done: true,
      uid: 'a@b',
      src: 'Quiz',
    },
    { id: 't2', title: 'Lab', cid: '', date: '2027-01-21', time: '', done: false, series: 's1' },
  ],
  income: 600,
  limits: { Food: 200 },
  spend: [{ id: 's1', what: 'Gas', amt: 20.5, cat: 'Gas', date: '2027-01-02' }],
});
const read = (d) => readBackup(JSON.stringify(d), CATEGORIES);
const changed = (change) => {
  const d = planner();
  change(d);
  return read(d);
};

test('a real backup comes back exactly the same', () => {
  assert.deepEqual(read(planner()), planner());
});

test('backups with bad values are turned away', () => {
  const bad = {
    'color with css in it': (d) => (d.classes[0].color = 'red;background:url(https://evil.test)'),
    'income as text': (d) => (d.income = 'abc'),
    'time as text': (d) => (d.tasks[0].time = 'noonish'),
    'date that does not exist': (d) => (d.tasks[0].date = '2027-02-31'),
    'spending on a bad date': (d) => (d.spend[0].date = '<b>'),
    'title that is not text': (d) => (d.tasks[0].title = { x: 1 }),
    'weight that is not a number': (d) => (d.classes[0].parts[0].w = '40"'),
    'id with markup': (d) => (d.tasks[0].id = '"><img>'),
    'two items with one id': (d) => (d.tasks[1].id = 't1'),
    'no classes list': (d) => delete d.classes,
    'an empty item': (d) => d.tasks.push(null),
    'another version': (d) => (d.v = 2),
  };
  for (const [name, change] of Object.entries(bad)) assert.equal(changed(change), null, name);
  assert.equal(readBackup('{"v":1,"clas', CATEGORIES), null, 'cut-off text');
  assert.equal(readBackup('null', CATEGORIES), null);
  assert.equal(readBackup('', CATEGORIES), null);
});

test('long text is trimmed, and unknown fields and spending types are dropped', () => {
  const d = changed((x) => {
    x.tasks[0].title = 'a'.repeat(5000);
    x.tasks[0].extra = 'hello';
    x.spend[0].cat = '<b>';
  });
  assert.equal(d.tasks[0].title.length, 200);
  assert.ok(!('extra' in d.tasks[0]));
  assert.equal(d.spend[0].cat, 'Other');
});

test('only #rrggbb gets into a style', () => {
  assert.equal(safeColor('#A8B8A2'), '#A8B8A2');
  for (const c of ['red', '#fff', '#A8B8A2;x:y', undefined, null])
    assert.equal(safeColor(c), '#cfd3c9');
});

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

test('three equal parts turned into percents do not raise the 100% warning', () => {
  const course = { mode: 'points', parts: [1, 2, 3].map((n) => ({ n, w: 50, s: '' })) };
  setGradingMode(course, 'percent');
  const total = course.parts.reduce((sum, p) => sum + p.w, 0);
  assert.notEqual(total, 100);
  assert.ok(addsUpTo100(total));
  assert.ok(!addsUpTo100(99.9) && !addsUpTo100(95));
});

function engineWith(local, writeRecord) {
  const seen = { status: [], tries: [], shadow: {} };
  const engine = createSyncEngine({
    readLocal: () => local,
    applyLocal: () => {},
    getShadow: () => seen.shadow,
    setShadow: (s) => (seen.shadow = s),
    fetchRemote: async () => ({}),
    writeRecord: async (id, value) => {
      seen.tries.push(id);
      return writeRecord(id, value);
    },
    onStatus: (s) => seen.status.push(s),
    delay: 1,
  });
  return { engine, seen };
}
const pause = () => new Promise((r) => setTimeout(r, 40));

test('one record the server rejects does not stop the others, and is retried once shortened', async () => {
  const local = { t_a: 'ok', t_b: 'too long', t_c: 'ok' };
  const { engine, seen } = engineWith(local, (id, value) => {
    if (value === 'too long') throw new RecordRejectedError();
  });
  await engine.pull();
  await pause();
  assert.deepEqual(Object.keys(seen.shadow).sort(), ['t_a', 't_c']);
  assert.equal(seen.status.at(-1), 'partial');
  assert.ok(engine.hasPendingChanges()); // So signing out still warns.
  assert.equal(seen.tries.filter((id) => id === 't_b').length, 1); // No endless retries.
  local.t_b = 'short';
  await engine.reconcile();
  await pause();
  assert.equal(seen.shadow.t_b, 'short');
  assert.equal(seen.status.at(-1), 'synced');
  engine.stop();
});

test('a security refusal still stops sync', async () => {
  const { engine, seen } = engineWith({ t_a: 'x', t_b: 'y' }, () => {
    throw new RefusedError();
  });
  await engine.pull();
  await pause();
  assert.deepEqual(seen.tries, ['t_a']);
  assert.equal(seen.status.at(-1), 'refused');
});
