const CACHE = 'ironfront-field-' + '__REVISION__';
const FILES = __PRECACHE_FILES__;
const paths = new Set(FILES);
let saved = 0;
// Native audio decoders can request a range even on a wholly cached track.
async function mediaRange(response, range) {
  if (!range) return response;
  const request = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!request || (!request[1] && !request[2])) return response;
  const bytes = await response.arrayBuffer();
  const start = request[1]
    ? Number(request[1])
    : Math.max(0, bytes.byteLength - Number(request[2]));
  const end =
    request[1] && request[2]
      ? Math.min(bytes.byteLength - 1, Number(request[2]))
      : bytes.byteLength - 1;
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${bytes.byteLength}` },
    });
  return new Response(bytes.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${bytes.byteLength}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}
const notify = async (message) => {
  for (const client of await self.clients.matchAll({
    includeUncontrolled: true,
    type: 'window',
  }))
    client.postMessage(message);
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      let index = 0;
      async function download() {
        while (index < FILES.length) {
          const path = FILES[index++];
          const response = await fetch(
            new Request(path, { cache: 'reload', credentials: 'same-origin' })
          );
          if (!response.ok || response.redirected)
            throw new Error('Offline file unavailable: ' + path);
          await cache.put(path, response);
          saved++;
          if (saved % 4 === 0)
            await notify({
              type: 'FIELD_PROGRESS',
              saved,
              total: FILES.length,
            });
        }
      }
      // A version activates only after its HTML, lazy runtime, fonts and every theater are present.
      const results = await Promise.allSettled(
        Array.from({ length: 3 }, download)
      );
      if (results.some((r) => r.status === 'rejected')) {
        await caches.delete(CACHE);
        await notify({ type: 'FIELD_ERROR' });
        throw new Error('Incomplete offline edition');
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const versions = (await caches.keys()).filter(
        (key) => key.startsWith('ironfront-field-') && key !== CACHE
      );
      // An already-open tab can still request its previous hashed runtime after an update.
      await Promise.all(versions.slice(0, -1).map((key) => caches.delete(key)));
      await self.clients.claim();
      await notify({ type: 'FIELD_READY', total: FILES.length });
    })()
  );
});

self.addEventListener('message', (event) => {
  if (!['FIELD_STATUS', 'FIELD_REPAIR'].includes(event.data?.type)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      if (event.data.type === 'FIELD_REPAIR') {
        try {
          let count = 0;
          for (const path of FILES) {
            if (!(await cache.match(path))) {
              const response = await fetch(
                new Request(path, { cache: 'reload' })
              );
              if (!response.ok || response.redirected)
                throw new Error('File unavailable');
              await cache.put(path, response);
            }
            count++;
            if (count % 4 === 0)
              event.source?.postMessage({
                type: 'FIELD_PROGRESS',
                saved: count,
                total: FILES.length,
              });
          }
        } catch {
          event.source?.postMessage({ type: 'FIELD_ERROR' });
          return;
        }
      }
      const complete = (
        await Promise.all(FILES.map((path) => cache.match(path)))
      ).every(Boolean);
      event.source?.postMessage({
        type: complete ? 'FIELD_READY' : 'FIELD_ERROR',
        total: FILES.length,
      });
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const navigate =
    request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname);
  if (
    !navigate &&
    !paths.has(url.pathname) &&
    !/^\/runtime-[\w-]+\.js$/.test(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const path = navigate ? '/index.html' : url.pathname;
      const cache = await caches.open(CACHE);
      const hit = await cache.match(path);
      if (hit)
        return path.startsWith('/audio/')
          ? mediaRange(hit, request.headers.get('Range'))
          : hit;
      if (!paths.has(path)) {
        for (const key of await caches.keys()) {
          if (!key.startsWith('ironfront-field-')) continue;
          const old = await (await caches.open(key)).match(path);
          if (old) return old;
        }
      }
      return fetch(request);
    })()
  );
});
