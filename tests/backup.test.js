import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBackup } from '../src/lib/backup.js';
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
  limits: { Food: 200 },
  spend: [
    { id: 's1', what: 'Gas', amt: 20.5, cat: 'Gas', date: '2027-01-02' },
    { id: 's2', what: 'Paycheck', amt: 210, cat: 'Other', date: '2027-01-01', kind: 'in' },
  ],
  payday: { date: '2027-01-15', every: 'twoweeks', aside: 60 },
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
    'money set aside as text': (d) => (d.payday = { date: '', every: 'once', aside: 'abc' }),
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
