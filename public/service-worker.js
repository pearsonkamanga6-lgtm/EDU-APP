const VERSION = '3.1.23';
const CACHE = 'edusend-v3-1-23';
const SHELL = ['/', '/styles.css?v=' + VERSION, '/app.js?v=' + VERSION];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('edusend-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function offlinePageResponse() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduSend</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f4f7fb;font-family:system-ui,-apple-system,Arial,sans-serif;color:#172033;text-align:center;"><div style="max-width:360px;width:100%;background:#fff;border:1px solid #dbe4ef;border-radius:18px;padding:28px 22px;"><h2 style="margin:0 0 8px;color:#0b2f6b;">EduSend is still connecting</h2><p style="margin:0 0 16px;font-size:14px;color:#64748b;line-height:1.45;">Please check your connection or wait a moment for the server to wake up, then try again.</p><button type="button" onclick="location.reload()" style="background:#0b2f6b;color:#fff;border:0;border-radius:12px;padding:12px 18px;font-size:14px;font-weight:700;cursor:pointer;width:100%;">Try again</button></div></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            try {
              const copy = res.clone();
              caches.open(CACHE).then(c => c.put('/', copy)).catch(() => {});
            } catch (e) {}
          }
          return res;
        })
        .catch(() => caches.match('/').then(r => r || caches.match('/index.html')).catch(() => null))
        .then(res => res || offlinePageResponse())
    );
    return;
  }

  // Cache-first with background refresh for static assets so slow/older phones open reliably
  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            try {
              const copy = res.clone();
              caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
            } catch (e) {}
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }
      return networkFetch.then(res => res || new Response('Service unavailable', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      }));
    })
  );
});
