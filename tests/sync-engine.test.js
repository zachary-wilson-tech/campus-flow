import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSyncEngine,
  mergeChanges,
  RecordRejectedError,
  RefusedError,
} from '../src/lib/sync-engine.js';

test('merging: a change on one side wins, and edits to different records are both kept', () => {
  const agreed = { a: '1', b: '1', c: '1', d: '1' };
  const local = { a: 'mine', b: '1', c: '1', new: 'x' }; // d was deleted here.
  const remote = { a: '1', b: 'theirs', c: '', d: '1' }; // c was deleted on another device.
  const { items, writes } = mergeChanges(local, agreed, remote);
  assert.deepEqual(items, { a: 'mine', b: 'theirs', new: 'x' });
  assert.deepEqual(writes, { a: 'mine', d: '', new: 'x' });
});

test('merging: when both sides changed a record, the device syncing now wins', () => {
  const { items, writes } = mergeChanges({ a: 'mine' }, { a: 'old' }, { a: 'theirs' });
  assert.deepEqual([items, writes], [{ a: 'mine' }, { a: 'mine' }]);
});

test('three devices with a bad connection all end up the same', async () => {
  const random = (() => {
    let seed = 1; // The same "random" run every time, so a failure can be repeated.
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  })();
  const dropsOut = () => {
    if (random() < 0.15) throw new Error('offline');
  };
  const server = {};
  const devices = [1, 2, 3].map(() => {
    const device = { records: {}, shadow: {} };
    device.engine = createSyncEngine({
      readLocal: () => ({ ...device.records }),
      applyLocal: (records) => (device.records = { ...records }),
      getShadow: () => device.shadow,
      setShadow: (shadow) => (device.shadow = shadow),
      fetchRemote: async () => {
        dropsOut();
        return { ...server };
      },
      writeRecord: async (id, value) => {
        dropsOut();
        server[id] = value;
      },
      onStatus: () => {},
      delay: 1e6, // Only sync when the test says to.
    });
    return device;
  });

  for (let i = 0; i < 300; i++) {
    const device = devices[Math.floor(random() * 3)];
    const id = `t_${Math.floor(random() * 10)}`;
    if (random() < 0.25) delete device.records[id];
    else device.records[id] = String(i);
    if (random() < 0.5) await device.engine.pull();
  }
  for (let round = 0; round < 30; round++) {
    for (const { engine } of devices) {
      await engine.pull();
      await engine.reconcile();
    }
  }
  for (const { engine } of devices) engine.stop();

  const kept = Object.fromEntries(Object.entries(server).filter(([, value]) => value));
  assert.ok(Object.keys(kept).length > 0);
  for (const { records } of devices) assert.deepEqual(records, kept);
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
