/**
 * Three-way merge, the same idea git uses.
 *
 *   local   what this device has now
 *   shadow  what this device and the server last agreed on
 *   remote  what the server has now
 *
 * Comparing against the shadow shows who changed a record. If only the server's copy changed,
 * take it. If this device's changed, send it, so when both changed the last device to sync wins.
 * Without the shadow, "deleted here" and "added on another device" would look the same.
 */
export function mergeChanges(local, shadow, remote) {
  const items = { ...local };
  const nextShadow = {};
  const writes = {};
  const ids = new Set([...Object.keys(local), ...Object.keys(shadow), ...Object.keys(remote)]);

  for (const id of ids) {
    const mine = local[id] ?? '';
    const agreed = shadow[id];
    const theirs = remote[id];

    if (theirs === undefined) {
      if (mine) writes[id] = mine; // The server has never seen it.
    } else if (mine === theirs) {
      nextShadow[id] = theirs;
    } else if (agreed === undefined || mine === agreed) {
      nextShadow[id] = theirs;
      if (theirs) items[id] = theirs;
      else delete items[id];
    } else {
      writes[id] = mine;
      nextShadow[id] = agreed;
    }
  }
  return { items, shadow: nextShadow, writes };
}

/** Thrown by `writeRecord` when the server will never accept the write, so don't retry. */
export class RefusedError extends Error {}

/** Thrown by `writeRecord` when the server won't take this one record, but others are fine. */
export class RecordRejectedError extends Error {}

/**
 * Keeps one signed-in user's planner in step with the server. It knows nothing about the page
 * or the database: everything comes in as functions, which is what makes it testable.
 *
 * @param {object}   o
 * @param {Function} o.readLocal     () => records on this device
 * @param {Function} o.applyLocal    (records) => save them to the planner and redraw
 * @param {Function} o.getShadow     () => records last agreed with the server
 * @param {Function} o.setShadow     (records) => remember them
 * @param {Function} o.fetchRemote   async () => every record on the server
 * @param {Function} o.writeRecord   async (id, value) => save one record
 * @param {Function} o.onStatus      ('synced' | 'partial' | 'saving' | 'offline' | 'refused') => void
 * @param {Function} [o.beforeMerge] (remote) => false to skip this round
 * @param {number}   [o.delay]       ms to wait after a change, so typing isn't sent letter by letter
 */
export function createSyncEngine(o) {
  const delay = o.delay ?? 700;
  let remote = null; // null until the first successful fetch: never write before reading.
  let busy = false;
  let stopped = false;
  let writeCount = 0;
  let failures = 0;
  let timer;
  // Records the server won't take, by id. Each is left alone until the person changes it.
  const rejected = new Map();

  function queue(ms = delay) {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(reconcile, ms);
  }

  async function pull() {
    if (stopped || busy) return;
    const writesBefore = writeCount;
    let records;
    try {
      records = await o.fetchRemote();
    } catch {
      if (!stopped) o.onStatus('offline');
      return;
    }
    if (stopped) return;
    // Something was written while this was loading, so what we fetched may already be old.
    if (busy || writesBefore !== writeCount) return queue();
    remote = records;
    await reconcile();
  }

  async function reconcile() {
    if (stopped || busy) return;
    if (!remote) return pull();
    if (o.beforeMerge?.(remote) === false) return;

    const local = o.readLocal();
    const merged = mergeChanges(local, o.getShadow(), remote);
    if (JSON.stringify(merged.items) !== JSON.stringify(local)) o.applyLocal(merged.items);
    o.setShadow(merged.shadow);

    const unsent = Object.entries(merged.writes);
    const changes = unsent.filter(([id, value]) => rejected.get(id) !== value);
    if (!changes.length) return o.onStatus(unsent.length ? 'partial' : 'synced');

    busy = true;
    o.onStatus('saving');
    let problem = null;
    for (const [id, value] of changes) {
      try {
        writeCount++;
        await o.writeRecord(id, value);
        writeCount++;
      } catch (error) {
        if (stopped) return;
        if (error instanceof RecordRejectedError) {
          rejected.set(id, value);
          continue;
        }
        problem = error;
        break;
      }
      // Signed out mid-save: this device's data now belongs to nobody, so leave it alone.
      if (stopped) return;
      o.setShadow({ ...o.getShadow(), [id]: value });
      if (remote) remote[id] = value; // Another tab may have asked for a refresh meanwhile.
      failures = 0;
    }
    busy = false;
    if (stopped) return;

    if (!problem) return queue(); // Go around again for anything changed while saving.
    if (problem instanceof RefusedError) {
      stop();
      return o.onStatus('refused');
    }
    o.onStatus('offline');
    queue(Math.min(60, 5 * 2 ** failures++) * 1000); // 5s, 10s, 20s, up to a minute.
  }

  /** Another tab changed the planner, so what this one knows about the server is out of date. */
  function refresh() {
    writeCount++; // Throws away any fetch already on its way.
    remote = null;
    queue();
  }

  function hasPendingChanges() {
    if (busy || !remote) return true;
    return Object.keys(mergeChanges(o.readLocal(), o.getShadow(), remote).writes).length > 0;
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  return { pull, queue, reconcile, refresh, hasPendingChanges, stop };
}
