import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import {
  extractFixitTrees,
  renderFixitTreePages,
} from '../../scripts/fixit-trees.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = path => readFileSync(join(root, path), 'utf8');
const catalog = JSON.parse(read('site/catalog.json'));
const fixitApp = JSON.parse(read('fixit/app.json'));
const indexHtml = read('fixit/index.html');
const KEYS = ['yahoo-mail', 'win-share', 'pc-boot', 'obsidian-sync', 'aux-no-sound'];
const BASE = 'https://apps.yzrswork.com/';

// 出力HTMLの見た目の文字列（タグ除去・実体参照の復元）。テストは実装の escape 方式に依存させない。
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const visibleText = html => decode(html.replace(/<script\b[\s\S]*?<\/script>/gi, '')
  .replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ''));
const plain = s => s.replace(/<[^>]+>/g, '');

const trees = extractFixitTrees(indexHtml, KEYS);
const pages = renderFixitTreePages({ catalog, appConfig: fixitApp, source: indexHtml });
const pageFor = key => pages.find(page => page.key === key);

test('extraction returns both trees from the TREES object in fixit/index.html', () => {
  for (const key of KEYS) {
    const tree = trees[key];
    assert.ok(tree, `tree missing: ${key}`);
    assert.ok(tree.title && tree.sub, `title/sub missing: ${key}`);
    assert.ok(tree.nodes[tree.start], `start node missing: ${key}`);
    assert.ok(Object.keys(tree.nodes).length >= 5, `too few nodes: ${key}`);
  }
  assert.equal(trees['yahoo-mail'].start, 'y0');
  assert.equal(trees['aux-no-sound'].start, 'x0');
});

test('extraction fails loudly when TREES or a required key is missing', () => {
  assert.throws(() => extractFixitTrees('<script>const OTHER = {};</script>', KEYS), /const TREES/);
  assert.throws(() => extractFixitTrees(indexHtml, ['no-such-tree']), /no-such-tree/);
  assert.throws(() => extractFixitTrees(indexHtml.replace('const TREES = {', 'const TREES = {{')), /TREES/);
});

test('both pages are generated and contain every node question/title as static text', () => {
  for (const key of KEYS) {
    const page = pageFor(key);
    assert.ok(page, `page not generated: ${key}`);
    assert.equal(page.dir, `fixit/${key}`);
    const text = visibleText(page.html);
    for (const [id, node] of Object.entries(trees[key].nodes)) {
      assert.ok(page.html.includes(`id="node-${id}"`), `node anchor missing: ${key} -> ${id}`);
      assert.ok(text.includes(plain(node.text)), `node text missing: ${key} -> ${id}`);
    }
  }
});

test('canonical is the page itself and og:url matches', () => {
  for (const key of KEYS) {
    const html = pageFor(key).html;
    const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*>/g) || [];
    assert.equal(canonical.length, 1, `canonical count: ${key}`);
    assert.ok(canonical[0].includes(`href="${BASE}fixit/${key}/"`), `canonical not self: ${key}`);
    assert.ok(html.includes(`<meta property="og:url" content="${BASE}fixit/${key}/" />`));
  }
});

test('JSON-LD parses and is only WebPage + BreadcrumbList (no HowTo / FAQPage)', () => {
  for (const key of KEYS) {
    const html = pageFor(key).html;
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(match => JSON.parse(match[1]));
    const types = blocks.map(block => block['@type']).sort();
    assert.deepEqual(types, ['BreadcrumbList', 'WebPage'], `types: ${key}`);
    const crumbs = blocks.find(block => block['@type'] === 'BreadcrumbList').itemListElement;
    assert.deepEqual(crumbs.map(item => item.name), ['道具箱', '直し方ナビ', trees[key].title]);
    assert.equal(crumbs[0].item, BASE);
    assert.equal(crumbs[2].item, `${BASE}fixit/${key}/`);
    assert.ok(!/"@type":\s*"(HowTo|FAQPage)"/.test(html), `forbidden type: ${key}`);
  }
});

test('every Amazon anchor starts with a static 広告 label (data-ad-label as first child)', () => {
  for (const key of KEYS) {
    const html = pageFor(key).html;
    const anchors = [...html.matchAll(/<a\b[^>]*href="https:\/\/www\.amazon\.co\.jp\/[^"]*"[^>]*>/g)];
    for (const anchor of anchors) {
      const rest = html.slice(anchor.index + anchor[0].length);
      assert.match(rest, /^<span class="lab" data-ad-label>広告<\/span>/, `label missing: ${key}`);
    }
  }
});

test('each page has exactly one h1 and an Amazon disclosure when it has an Amazon link', () => {
  for (const key of KEYS) {
    const html = pageFor(key).html;
    assert.equal((html.match(/<h1\b/g) || []).length, 1, `h1 count: ${key}`);
    if (/amazon\.co\.jp/.test(html)) {
      assert.ok(html.includes('Amazonのアソシエイトとして、や印工務店は適格販売により収入を得ています。'));
    }
  }
});

test('tool box links use the same Amazon URL as affiliate.js urlFor, with the tracking tag', () => {
  const sandbox = { window: {}, document: undefined, navigator: {} };
  runInNewContext(read('affiliate.js'), sandbox);
  const expected = sandbox.window.yzrsAffiliate.urlFor('tool-astroai-dt132a');
  assert.equal(expected, 'https://www.amazon.co.jp/dp/B07FDBW1PT?tag=yzrs_apps-22');
  const html = pageFor('aux-no-sound').html;
  const links = html.match(/<a\b[^>]*data-product-key="tool-astroai-dt132a"[^>]*>/g) || [];
  assert.equal(links.length, 2, 'tool box entries (xDet and xContact)');
  for (const link of links) {
    assert.ok(link.includes(`href="${expected}"`), 'href parity with affiliate.js');
    assert.ok(link.includes('rel="noopener noreferrer sponsored nofollow"'));
    assert.ok(link.includes('data-track-label="tool-astroai-dt132a"'));
  }
  assert.ok(html.includes('href="/deals/?yzrs_ref=fixit-aux-no-sound-deals"'));
  assert.ok(html.includes('工房の道具箱を見る →'));
  assert.ok(!/data-product-key/.test(pageFor('yahoo-mail').html), 'yahoo-mail has no tools');
});

test('generated files on disk match the renderer and the sitemap lists both URLs', () => {
  for (const { dir, html } of pages) {
    assert.equal(read(join(dir, 'index.html')), html, `stale generated file: ${dir}`);
  }
  const sitemap = read('sitemap.xml');
  for (const key of KEYS) {
    assert.ok(sitemap.includes(`<loc>${BASE}fixit/${key}/</loc>`), `sitemap missing: ${key}`);
  }
});

test('the interactive tool links to the one-page version for these two trees only', () => {
  const match = indexHtml.match(/const ONE_PAGE_TREES = \[([^\]]*)\];/);
  assert.ok(match, 'ONE_PAGE_TREES missing');
  const keys = [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
  assert.deepEqual(keys, [...KEYS].sort());
  assert.ok(indexHtml.includes('この切り分けを1ページで読む'));
});

test('one-page trees load AdSense the same way the apps do (2026-12-13 Owner判断), once each, in <head>', () => {
  const client = catalog.site.adsense.client;
  for (const key of KEYS) {
    for (const html of [pageFor(key).html, read(`fixit/${key}/index.html`)]) {
      const head = html.slice(0, html.indexOf('</head>'));
      assert.equal(head.split(`<meta name="google-adsense-account" content="${client}" />`).length - 1, 1, `adsense meta: ${key}`);
      assert.equal(html.split(`adsbygoogle.js?client=${client}`).length - 1, 1, `adsense script once: ${key}`);
      assert.ok(head.includes(`adsbygoogle.js?client=${client}`), `adsense script in head: ${key}`);
    }
  }
});
