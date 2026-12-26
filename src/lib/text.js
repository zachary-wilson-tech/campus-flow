export const $ = (id) => document.getElementById(id);

/** Makes user text safe to put inside HTML or an attribute. */
export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Only plain #rrggbb colors may go into a style attribute, so nothing else can ride along. */
export const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value);
export const safeColor = (value) => (isColor(value) ? value : '#cfd3c9');

export const formatMoney = (n) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

/** "1 due date", "2 due dates". */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

let sequence = 0;
/** A unique id that also sorts by creation time, so lists keep their order on every device. */
export const newId = () =>
  Date.now().toString(36) +
  (sequence++ % 1296).toString(36).padStart(2, '0') +
  Math.random().toString(36).slice(2, 6);

/** Titles of tests, like "Exam 1" or "Test2", but not "Final report". */
export const TEST =
  /\b(exams?|tests?|mid-?terms?|finals?(?!\s+(report|project|paper|draft|essay|presentation)))\s?\d*\b/i;
