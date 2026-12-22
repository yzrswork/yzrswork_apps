const CACHE_NAME = 'bench-v23';
const CACHE_PREFIX = 'bench-';
const ASSETS = [
  './',
  './index.html',
  './en.html',
  './en.js',
  './main.js',
  './calculations.js',
  './bench.css',
  './manifest.webmanifest',
  './eng-notation-fix.js',
  '../analytics.js',
  '../icons/icon-192.png',
  '../icons/icon-512.png',
  '../icons/icon-512-maskable.png',
  '../shared/tokens.css',
  '../shared/sitebar.css',
  '../shared/figure.css'
];

// ASSETSを絶対URLに正規化したSet（fetch判定で使用）
const BENCH_ASSET_URLS = new Set(
  ASSETS.map(path => new URL(path, self.location.href).href)
);

// 文書route aliasはpathnameで照合し、query付き公開URLも同じcached documentへ寄せる。
const BENCH_DOCUMENT_ALIASES = new Map([
  [new URL('./en', self.location.href).pathname, new URL('./en.html', self.location.href).href],
  [new URL('./en.html', self.location.href).pathname, new URL('./en.html', self.location.href).href]
]);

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

  const documentCacheUrl = BENCH_DOCUMENT_ALIASES.get(url.pathname) || null;

  // benchアプリの既知アセット以外は素通り（他ページに介入しない）
  if (!documentCacheUrl && !BENCH_ASSET_URLS.has(url.href)) {
    return;
  }

  // Cache First + ネットワークフォールバック
  event.respondWith(
    cacheMatch(documentCacheUrl || request).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(documentCacheUrl || request, clone);
            });
          }
          return response;
        })
        .catch(() => {
          if (documentCacheUrl) return cacheMatch(documentCacheUrl);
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
// このSWは /bench/ スコープで、ASSETS配列に列挙された既知アセットのみキャッシュする。
// 他ページには介入しない。
