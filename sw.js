/* إنجليزي عام B1 — Service Worker
 * - precache: صفحات التطبيق + البيانات + الخطوط + الأيقونات (بدون ملفات PDF)
 * - PDF: شبكة فقط (مش بنخزنها في الكاش)
 * - طلبات خارجية (الترجمة الأونلاين MyMemory): تتسيب للشبكة بدون تدخل
 */
const CACHE = 'english-b1-v1';
const CORE = [
  './',
  'index.html',
  'stories.html',
  'phrases.html',
  'reader.html',
  'css/app.css',
  'js/app.js',
  'data/dictionary.js',
  'data/stories.js',
  'data/phrases.js',
  'data/exercises.js',
  'fonts/cairo-arabic.woff2',
  'fonts/cairo-latin.woff2',
  'manifest.webmanifest',
  'favicon.ico',
  'icons/icon-32.png',
  'icons/icon-48.png',
  'icons/icon-72.png',
  'icons/icon-96.png',
  'icons/icon-144.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isPdf(url) {
  return /\.pdf($|[?#])/i.test(url.pathname);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;       // طلبات خارجية: شبكة مباشرة
  if (isPdf(url) || req.headers.has('range')) return;     // PDF: شبكة مباشرة بدون كاش

  // طلبات فتح الصفحات: شبكة أولًا ثم الكاش (عشان التحديثات توصل، وتشتغل أوفلاين)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then(hit => hit || caches.match('index.html')))
    );
    return;
  }

  // باقي الملفات: الكاش أولًا ثم الشبكة مع تخزين النتيجة
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
