// Connects the sync engine to Supabase and to the page.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';
import { $ } from './lib/text.js';
import { applyRecords, toRecords } from './lib/records.js';
import { createSyncEngine, RecordRejectedError, RefusedError } from './lib/sync-engine.js';
import { blankPlanner, saveLocal, state } from './state.js';
import { draw } from './views.js';

export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const PAGE = 1000; // The most rows Supabase returns at once.
const STATUS = {
  synced: 'Synced. Your planner is the same on every device where you sign in.',
  partial:
    "Synced, except for something that's too long. It's saved only on this device until you shorten it.",
  saving: 'Saving.',
  offline: "Can't reach sync right now. Your changes are safe on this device and will sync later.",
  refused: "Sync isn't available here. Your planner is saved only in this browser.",
  connecting: 'Connecting to sync.',
  signedOut:
    "Sign in to keep your planner the same on every device. Until then it's saved only in this browser.",
};
const showStatus = (status) => ($('sync').textContent = STATUS[status]);

let engine = null;
export const queueSync = () => engine?.queue();
export const plannerChangedElsewhere = () => engine?.refresh();
export const pullNow = () => engine?.pull();

/** Sends what it can right away. Resolves to true if something still hasn't been saved. */
export async function flush() {
  await engine?.reconcile();
  return Boolean(engine?.hasPendingChanges());
}

export function disconnect(status = 'signedOut') {
  engine?.stop();
  engine = null;
  showStatus(status);
}

export function connect(user) {
  engine?.stop();
  if (state.owner !== user.id) {
    // The last person's planner must never end up in this account.
    if (state.owner) state.planner = blankPlanner();
    Object.assign(state, { shadow: {}, owner: user.id, undo: null });
    saveLocal();
    draw();
  }
  showStatus('connecting');
  engine = createSyncEngine({
    readLocal: () => (state.planner.sample ? {} : toRecords(state.planner)),
    applyLocal(records) {
      applyRecords(state.planner, records);
      const typing = document.activeElement;
      draw({ keepGrades: typing?.tagName === 'INPUT' && $('classes').contains(typing) });
    },
    getShadow: () => state.shadow,
    setShadow(records) {
      state.shadow = records;
      saveLocal();
    },
    beforeMerge(remote) {
      if (!state.planner.sample) return true;
      if (!Object.values(remote).some(Boolean)) return false; // Leave the sample up.
      state.planner = blankPlanner();
      return true;
    },
    async fetchRemote() {
      const records = {};
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('planner_items')
          .select('id,j')
          .order('id')
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) records[row.id] = row.j;
        if (data.length < PAGE) return records;
      }
    },
    async writeRecord(id, value) {
      const { error } = await supabase
        .from('planner_items')
        .upsert({ user_id: user.id, id, j: value, updated_at: new Date().toISOString() });
      if (!error) return;
      // 23514: this one record is too long. The rest can still sync.
      if (error.code === '23514') throw new RecordRejectedError(error.message);
      // 42501: a security rule said no. 23503: the account was deleted on another device.
      if (['42501', '23503'].includes(error.code)) throw new RefusedError(error.message);
      throw error;
    },
    onStatus: showStatus,
  });
  engine.pull();
}
