export const $ = (id) => document.getElementById(id);

/** Makes user text safe to put inside HTML or an attribute. */
export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const formatMoney = (n) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

let sequence = 0;
/** A unique id that also sorts by creation time, so lists keep their order on every device. */
export const newId = () =>
  Date.now().toString(36) +
  (sequence++ % 1296).toString(36).padStart(2, '0') +
  Math.random().toString(36).slice(2, 6);
