// Lets Campus Flow open with no connection.
//
// It always tries the network first, so people get updates right away, and uses the saved copy only
// when the network fails or is very slow. tests/offline.test.js checks that FILES is complete.
const CACHE = 'campus-flow';
const SLOW = 4000; // ms
const FILES = [
  './',
  'css/styles.css',
  'fonts/albert-sans-latin-wght-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/account.js',
  'src/actions.js',
  'src/backup.js',
  'src/cloud.js',
  'src/config.js',
  'src/import-calendar.js',
  'src/import-syllabus.js',
  'src/import.js',
  'src/lib/backup.js',
  'src/lib/budget.js',
  'src/lib/calendar-import.js',
  'src/lib/calendar.js',
  'src/lib/dates.js',
  'src/lib/documents.js',
  'src/lib/grades.js',
  'src/lib/records.js',
  'src/lib/repeat.js',
  'src/lib/study-plan.js',
  'src/lib/syllabus.js',
  'src/lib/syllabus/lines.js',
  'src/lib/syllabus/read-dates.js',
  'src/lib/syllabus/schedule.js',
  'src/lib/syllabus/titles.js',
  'src/lib/syllabus/weights.js',
  'src/lib/syllabus/words.js',
  'src/lib/sync-engine.js',
  'src/lib/text.js',
  'src/main.js',
  'src/plan.js',
  'src/state.js',
  'src/views.js',
  'vendor/mammoth.browser.min.js',
  'vendor/pdf.min.js',
  'vendor/pdf.worker.min.js',
  'vendor/supabase.js',
  'manifest.webmanifest',
];
const addresses = new Set(FILES.map((file) => new URL(file, self.registration.scope).href));

self.addEventListener('install', (event) => {
  const save = async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
  };
  event.waitUntil(save());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function networkFirst(request, address) {
  const cache = await caches.open(CACHE);
  const fromNetwork = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(address, response.clone());
    return response;
  });
  fromNetwork.catch(() => {}); // Handled below. This only stops a console warning.
  const saved = await cache.match(address);
  if (!saved) return fromNetwork;
  const tooSlow = new Promise((resolve) => setTimeout(resolve, SLOW, saved));
  return Promise.race([fromNetwork, tooSlow]).catch(() => saved);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const page = new URL('./', self.registration.scope).href;
  const address = request.url.split(/[?#]/)[0];
  if (request.mode === 'navigate' && address.replace(/index\.html$/, '') === page) {
    event.respondWith(networkFirst(request, page));
  } else if (addresses.has(address)) {
    event.respondWith(networkFirst(request, address));
  }
});
