import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 共通ヘッダー(yzrswork.com と同じ見た目)の回帰テスト。
// 対象は道具箱の公開ページすべて。CSS の一致は、兄弟リポジトリ yzrswork-site があるときだけ確かめる。

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(root, path), 'utf8');
const catalog = JSON.parse(read('site/catalog.json'));
const managedSlugs = catalog.apps.filter((app) => app.managed).map((app) => app.slug);
const treeKeys = JSON.parse(read('fixit/app.json')).treePages;

const PAGES = [
  'index.html',
  ...managedSlugs.map((slug) => `${slug}/index.html`),
  'deals/index.html',
  'about/index.html',
  'privacy/index.html',
  ...treeKeys.map((key) => `fixit/${key}/index.html`),
];

const EXPECTED_NAV = [
  ['https://yzrswork.com/guides/hajimete-no-denshi-kousaku-starter-guide/', 'Guide'],
  ['https://apps.yzrswork.com/', '道具箱'],
  ['https://yzrswork.com/times/', 'Times'],
  ['https://yzrswork.com/about/', '工房案内'],
];

function sitebarHeader(html) {
  const match = html.match(/<header class="yzrs-sitebar">[\s\S]*?<\/header>/);
  return match ? match[0] : null;
}

// ページの位置から見て shared/sitebar.css を指す <link> が head にあるか。
function linksSitebarCss(html, page) {
  const pageUrl = pathToFileURL(join(root, page));
  const head = html.slice(0, html.indexOf('</head>'));
  const links = [...head.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)].map((m) => m[0]);
  return links.some((tag) => {
    const href = tag.match(/\bhref="([^"]+)"/);
    if (!href) return false;
    return new URL(href[1], pageUrl).pathname === new URL('shared/sitebar.css', pathToFileURL(root) + '/').pathname;
  });
}

for (const page of PAGES) {
  test(`${page}: 共通ヘッダーが1つ、本文の先頭にあり、案内4件と現在地を持つ`, () => {
    const html = read(page);
    const headers = html.match(/<header class="yzrs-sitebar"/g) || [];
    assert.equal(headers.length, 1, 'yzrs-sitebar の header は1件だけ');

    assert.match(
      html,
      /<body[^>]*>\s*<!-- BUILD:SITEBAR:START -->\s*<header class="yzrs-sitebar">/,
      'SITEBAR マーカーの中で、body の先頭に置く'
    );

    const header = sitebarHeader(html);
    const nav = header.match(/<nav class="yzrs-sitebar-nav"[\s\S]*?<\/nav>/);
    assert.ok(nav, 'nav.yzrs-sitebar-nav がある');
    const navLinks = [...nav[0].matchAll(/<a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)];
    assert.equal(navLinks.length, 4, 'nav の案内は4件');
    assert.deepEqual(
      navLinks.map((m) => [m[1], m[3]]),
      EXPECTED_NAV,
      '案内の順序と URL'
    );
    const current = navLinks.filter((m) => m[2]).map((m) => m[3]);
    assert.deepEqual(current, ['道具箱'], 'aria-current="page" は道具箱だけ');

    assert.ok(linksSitebarCss(html, page), 'head で shared/sitebar.css を読み込む');
  });
}

test('shared/sitebar.css は yzrswork-site の yzrs-header.css と同じ(1行目の注記を除く)', (t) => {
  // 兄弟リポジトリが無い環境(CI など)では比べられないので、このテストだけ飛ばす。
  const sitePath = join(root, '..', 'yzrswork-site', 'public', 'styles', 'yzrs-header.css');
  if (!existsSync(sitePath)) {
    t.skip('yzrswork-site が無いので比較しない');
    return;
  }
  const copy = read('shared/sitebar.css');
  const site = readFileSync(sitePath, 'utf8');
  // コピー側は先頭に出典の注記を1行足しただけ。それ以外は元ファイルと1バイトも違わない。
  assert.match(copy.split('\n')[0], /yzrswork-site/, '1行目に出典の注記がある');
  assert.equal(copy.slice(copy.indexOf('\n') + 1), site);
});

test('shared/sitebar.css は sticky / fixed にしない', () => {
  const css = read('shared/sitebar.css');
  assert.doesNotMatch(css, /position:\s*(sticky|fixed)/);
});

test('トップの各ツールリンクは、存在する images/tools/tool-<slug>.webp を img で示す', () => {
  const html = read('index.html');
  const toolSlugs = catalog.apps.map((app) => app.slug);
  const cards = [...html.matchAll(/<a class="(?:app|featured)"[^>]*href="([a-z-]+)\/"[^>]*>([\s\S]*?)<\/a>/g)];
  const found = cards.map((m) => m[1]).sort();
  assert.deepEqual(found, [...toolSlugs].sort(), 'ツールカードは catalog の公開アプリと一致する');
  for (const [, slug, inner] of cards) {
    const img = inner.match(/<img\b[^>]*>/);
    assert.ok(img, `${slug}: img がない`);
    const src = img[0].match(/\bsrc="([^"]+)"/)[1];
    assert.equal(src, `images/tools/tool-${slug}.webp`, `${slug}: サムネイルのパス`);
    assert.ok(existsSync(join(root, src)), `${slug}: サムネイルがない`);
    assert.match(img[0], /\bwidth="480"/);
    assert.match(img[0], /\bheight="360"/);
    assert.match(img[0], /\balt=""/);
    assert.match(img[0], /\bloading="lazy"/);
    assert.match(img[0], /\bdecoding="async"/);
  }
});

test('トップは Google Fonts を読み込み、ヘッダーのCSSは shared/sitebar.css を使う', () => {
  const html = read('index.html');
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=Noto\+Sans\+JP/);
  assert.match(html, /family=DM\+Mono/);
  assert.match(html, /family=EB\+Garamond/);
  assert.doesNotMatch(html, /class="sitebar"/, '旧ヘッダーは残さない');
});

test('生成アプリの SW assets に shared/sitebar.css を入れる', () => {
  for (const slug of managedSlugs) {
    const app = JSON.parse(read(`${slug}/app.json`));
    if (!app.hasServiceWorker) continue;
    assert.ok(app.assets.includes('../shared/sitebar.css'), `${slug}/app.json の assets`);
    assert.ok(read(`${slug}/sw.js`).includes("'../shared/sitebar.css'"), `${slug}/sw.js の ASSETS`);
  }
});

test('deals の紙色はトークンを使い、ボタン状の要素の角は 8px', () => {
  const html = read('deals/index.html');
  assert.doesNotMatch(html, /#f0ebe3/i, 'インラインの紙色を残さない');
  const navRule = html.match(/\.navis nav a \{[^}]*\}/)[0];
  const chipRule = html.match(/\.use-chips button \{[^}]*\}/)[0];
  assert.doesNotMatch(navRule, /999px/);
  assert.doesNotMatch(chipRule, /999px/);
});
