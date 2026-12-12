const CACHE_NAME = 'mem-v21';
const CACHE_PREFIX = 'mem-';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  '../icons/icon-192.png',
  '../icons/icon-512.png',
  '../icons/icon-512-maskable.png',
  '../shared/tokens.css',
  '../shared/sitebar.css',
  '../shared/navigator.css',
  '../affiliate.js',
  '../shared/commerce-policy.js',
  '../shared/commerce.js',
  '../shared/commerce-config.js',
  '../shared/commerce.css'
];

// ASSETSを絶対URLに正規化したSet（fetch判定で使用）
const MEM_ASSET_URLS = new Set(
  ASSETS.map(path => new URL(path, self.location.href).href)
);

// 自アプリのキャッシュだけを引く。caches.match()は同一オリジンの全キャッシュを横断するため、
// 他アプリに残った古い共有アセット(shared/tokens.css等)を返してしまう(2026-11-04 白文字が見えない不具合)。
const cacheMatch = (req) => caches.open(CACHE_NAME).then((cache) => cache.match(req));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // クロスオリジン（Google Fonts等）は素通り
  if (url.origin !== self.location.origin) {
    return;
  }

  // GET以外は素通り
  if (request.method !== 'GET') {
    return;
  }

  // memアプリの既知アセット以外は素通り（他ページに介入しない）
  if (!MEM_ASSET_URLS.has(url.href)) {
    return;
  }

  // Cache First + ネットワークフォールバック
  event.respondWith(
    cacheMatch(request).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone);
            });
          }
          return response;
        })
        .catch(() => {
          if (request.destination === 'document') {
            return cacheMatch('./index.html');
          }
        });
    })
  );
});

// === キャッシュ更新ルール ===
// index.html や manifest を更新したら app.json の swVersion を bump すること
// （このファイルは scripts/build.mjs が自動生成する。直接編集しない）
//
// === キャッシュ範囲 ===
// このSWは /mem/ スコープで、ASSETS配列に列挙された既知アセットのみキャッシュする。
// 他ページには介入しない。
