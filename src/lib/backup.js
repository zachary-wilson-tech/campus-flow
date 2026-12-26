// Checks a pasted backup before it replaces the planner. Someone could have edited the text, so
// every field is checked and copied across one at a time. Anything unknown is left behind.
import { parseDate, toISODate } from './dates.js';
import { isColor } from './text.js';

const KINDS = ['in', 'fix'];
const PAYDAYS = ['week', 'twoweeks', 'month', 'once'];
const MAX = { title: 200, name: 100, uid: 200 };

class BadBackup extends Error {}
const need = (ok) => {
  if (!ok) throw new BadBackup();
};

const id = (v) => {
  need(typeof v === 'string' && /^\w{1,40}$/.test(v));
  return v;
};
const text = (v, max) => {
  need(typeof v === 'string');
  return v.slice(0, max);
};
const optionalText = (v, max) => (v == null ? '' : text(v, max));
const number = (v) => {
  need(typeof v === 'number' && Number.isFinite(v));
  return v;
};
/** Weights and scores can be blank. */
const numberOrBlank = (v) => (v === '' || v == null ? '' : number(v));
const date = (v) => {
  need(typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && toISODate(parseDate(v)) === v);
  return v;
};
const time = (v) => {
  if (v === '' || v == null) return '';
  need(typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
  return v;
};
const list = (v, clean) => {
  need(Array.isArray(v));
  const items = v.map((item) => {
    need(item && typeof item === 'object');
    return clean(item);
  });
  need(new Set(items.map((item) => item.id)).size === items.length); // No two share an id.
  return items;
};

const cleanClass = (c) => {
  need(isColor(c.color));
  need(c.mode === undefined || c.mode === 'percent' || c.mode === 'points');
  return {
    id: id(c.id),
    name: text(c.name, MAX.name),
    color: c.color,
    target: number(c.target),
    parts: list(c.parts, (p) => ({
      id: id(p.id),
      n: text(p.n, MAX.name),
      w: numberOrBlank(p.w),
      s: numberOrBlank(p.s),
    })),
    ...(c.mode && { mode: c.mode }),
  };
};

const cleanTask = (t) => ({
  id: id(t.id),
  title: text(t.title, MAX.title),
  cid: t.cid ? id(t.cid) : '',
  date: date(t.date),
  time: time(t.time),
  done: t.done === true,
  ...(t.series && { series: id(t.series) }),
  ...(t.src && { src: text(t.src, MAX.title) }),
  ...(t.uid && { uid: text(t.uid, MAX.uid) }),
});

const cleanPayday = (p) => {
  if (p == null) return null;
  return {
    date: p.date ? date(p.date) : '',
    every: PAYDAYS.includes(p.every) ? p.every : 'once',
    aside: Math.max(0, number(p.aside ?? 0)),
  };
};

/** Returns a clean planner, or null if the text isn't a usable Campus Flow backup. */
export function readBackup(json, categories) {
  try {
    const d = JSON.parse(json);
    need(d?.v === 1);
    return {
      v: 1,
      sample: d.sample === true,
      classes: list(d.classes, cleanClass),
      tasks: list(d.tasks, cleanTask),
      limits: Object.fromEntries(
        categories.filter((c) => +d.limits?.[c] > 0).map((c) => [c, number(+d.limits[c])]),
      ),
      spend: list(d.spend, (s) => ({
        id: id(s.id),
        what: optionalText(s.what, MAX.name),
        amt: number(s.amt),
        cat: categories.includes(s.cat) ? s.cat : 'Other',
        date: date(s.date),
        ...(KINDS.includes(s.kind) && { kind: s.kind }),
      })),
      payday: cleanPayday(d.payday),
    };
  } catch (error) {
    if (error instanceof BadBackup || error instanceof SyntaxError) return null;
    throw error;
  }
}
