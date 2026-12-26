// sw.js keeps a saved copy of every file the app needs. A file missing from its list would only
// show up as a broken page with no connection, so check it here.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the offline list has every file', () => {
  const listed = [...readFileSync('sw.js', 'utf8').matchAll(/^ {2}'(.+)',$/gm)].map((m) => m[1]);
  const onDisk = ['css', 'fonts', 'icons', 'src', 'vendor'].flatMap((folder) =>
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name !== 'OFL.txt')
      .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/')),
  );
  assert.deepEqual(listed.sort(), ['./', 'manifest.webmanifest', ...onDisk].sort());
});
