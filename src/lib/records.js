// For syncing, the planner is broken into small records: one per class, due date and budget entry.
// Two devices can then change different things at once without overwriting each other.
// A record is an id and a string of JSON. An empty string means "deleted".
const LISTS = { c: 'classes', t: 'tasks', s: 'spend' };
const SETTINGS = ['m_limits', 'm_payday'];
const isKnown = (id) => SETTINGS.includes(id) || Object.hasOwn(LISTS, id.split('_')[0]);

export function toRecords(planner) {
  const records = { ...planner.unknown };
  for (const [prefix, list] of Object.entries(LISTS)) {
    for (const item of planner[list]) records[`${prefix}_${item.id}`] = JSON.stringify(item);
  }
  if (planner.limits && Object.keys(planner.limits).length) {
    records.m_limits = JSON.stringify(planner.limits);
  }
  if (planner.payday) records.m_payday = JSON.stringify(planner.payday);
  return records;
}

/** Puts records back into the planner. Keeps the current order and adds new items by age. */
export function applyRecords(planner, records) {
  for (const [prefix, list] of Object.entries(LISTS)) {
    const position = new Map(planner[list].map((item, i) => [item.id, i]));
    const at = (item) => position.get(item.id) ?? Infinity;
    planner[list] = Object.keys(records)
      .filter((id) => id.startsWith(`${prefix}_`) && records[id])
      .map((id) => JSON.parse(records[id]))
      .sort((a, b) => (at(a) === at(b) ? (a.id < b.id ? -1 : 1) : at(a) - at(b)));
  }
  planner.limits = records.m_limits ? JSON.parse(records.m_limits) : {};
  planner.payday = records.m_payday ? JSON.parse(records.m_payday) : null;
  // A newer version of the app on another device may save things this one hasn't heard of. Leaving
  // them out would look like deleting them, so they're kept and passed along.
  planner.unknown = Object.fromEntries(
    Object.entries(records).filter(([id, value]) => value && !isKnown(id)),
  );
}

/**
 * Undoes one change and nothing else. Only records that differ between `before` and `after` are
 * put back, so anything that arrived from another device in the meantime stays.
 */
export function revertRecords(current, before, after) {
  const result = { ...current };
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[id] === after[id]) continue;
    if (before[id]) result[id] = before[id];
    else delete result[id];
  }
  return result;
}
