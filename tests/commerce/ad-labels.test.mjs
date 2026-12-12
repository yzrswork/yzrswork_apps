import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commerceProjection } from '../../scripts/commerce-catalog.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = path => readFileSync(join(root, path), 'utf8');
const catalog = JSON.parse(read('site/catalog.json'));
const AD_LABEL = '<span class="lab" data-ad-label>広告</span>';
const BAMBU = {
  'print-bambu-a1-mini': 'B0CRYJBKQQ',
  'print-bambu-pla-basic': 'B0CGQYRSNT',
};

test('kit: every Amazon anchor, static or runtime template, starts with the static 広告 label', () => {
  const kit = read('kit/index.html');
  const anchors = [...kit.matchAll(/<a\b[^>]*>/g)]
    .filter(match => /href="[^"]*(?:amazon|Amazon)/.test(match[0]))
    .map(match => ({ tag: match[0], rest: kit.slice(match.index + match[0].length) }));
  assert.ok(anchors.length >= 1, 'kit has Amazon anchors (cart rows)');
  for (const { tag, rest } of anchors) {
    assert.ok(rest.startsWith(AD_LABEL), `Amazon anchor without leading 広告 label: ${tag}`);
  }
});

test('kit: runtime cart rows use the Amazon product-page wording for catalog products', () => {
  const kit = read('kit/index.html');
  assert.ok(kit.includes("'Amazonで詳細を見る'"), 'product link wording');
  assert.ok(!kit.includes('Amazonで商品を見る'), 'old product wording removed');
});

test('kit: 工房の道具箱 link below the shopping list uses kit-deals', () => {
  const kit = read('kit/index.html');
  const i = kit.indexOf('href="../deals/?yzrs_ref=kit-deals"');
  assert.ok(i > 0, 'kit deals link');
  assert.ok(kit.slice(i, i + 200).includes('工房の道具箱を見る →'));
  assert.ok(i > kit.indexOf('id="list"') && i < kit.indexOf('class="fold buying-guide'), 'placed under the step list');
});

test('deals: every product box is marked data-ad-labeled and keeps one box-level 広告 tag before its Amazon links', () => {
  const deals = read('deals/index.html');
  const articles = [...deals.matchAll(/<article\b[^>]*data-deals-card="[^"]+"[^>]*>[\s\S]*?<\/article>/g)];
  assert.ok(articles.length >= 1, 'deals product boxes');
  for (const [article] of articles) {
    const open = article.match(/^<article\b[^>]*>/)[0];
    assert.ok(/\sdata-ad-labeled[\s>]/.test(open), `data-ad-labeled missing: ${open.slice(0, 80)}`);
    assert.equal(article.split('commerce-ad-label').length - 1, 1, 'exactly one box-level tag');
    assert.ok(article.indexOf('commerce-ad-label') < article.indexOf('<a '), 'tag before first link');
    assert.ok(!/data-ad-label(?!ed)/.test(article), 'no anchor-level badge markup inside deals boxes');
  }
});

test('deals: loads analytics.js once, the same way the apps do', () => {
  const deals = read('deals/index.html');
  const tags = deals.match(/<script\b[^>]*\banalytics\.js[^>]*><\/script>/g) || [];
  assert.equal(tags.length, 1, 'analytics.js script count');
  assert.ok(tags[0].includes('src="../analytics.js"'));
  assert.ok(tags[0].includes('async'));
});

test('analytics.js: skips its own 広告 badge inside data-ad-labeled boxes and keeps the data-ad-label check', () => {
  const source = read('analytics.js');
  assert.match(source, /closest\(\s*["']\[data-ad-labeled\]["']\s*\)/);
  assert.ok(source.includes('a.querySelector("[data-ad-label]")'), 'existing data-ad-label check kept');
});

test('pending Bambu Lab entries: pending, disabled, never approved, deals-only, used evidence', () => {
  const products = catalog.site.affiliate.products;
  for (const [key, asin] of Object.entries(BAMBU)) {
    const p = products[key];
    assert.ok(p, `entry missing: ${key}`);
    assert.equal(p.kind, 'product');
    assert.equal(p.asin, asin);
    assert.equal(p.ownerReview, 'pending', key);
    assert.equal(p.enabled, false, key);
    assert.ok(!Object.hasOwn(p, 'ownerReviewedAt'), `${key} must not carry an approval date`);
    assert.deepEqual(p.displayOn, ['deals']);
    assert.equal(p.evidence.level, 'used');
    assert.equal(p.lastVerified, '2026-12-13');
    assert.equal(p.sourceUrl, p.evidence.sourceUrl);
  }
});

test('pending Bambu Lab entries are absent from every public file and leave the commerce revision unchanged', () => {
  const files = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      if (['.git', 'node_modules', 'tests'].includes(name)) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(html|js|mjs|json|xml|webmanifest|txt|md)$/.test(name) && relative(root, path) !== join('site', 'catalog.json')) {
        files.push(path);
      }
    }
  };
  walk(root);
  assert.ok(files.length > 50, 'public files scanned');
  for (const path of files) {
    const source = readFileSync(path, 'utf8');
    for (const asin of Object.values(BAMBU)) {
      assert.ok(!source.includes(asin), `pending ASIN ${asin} leaked into ${relative(root, path)}`);
    }
  }

  const withoutPending = structuredClone(catalog);
  for (const key of Object.keys(BAMBU)) delete withoutPending.site.affiliate.products[key];
  assert.equal(commerceProjection(catalog).revision, commerceProjection(withoutPending).revision,
    'pending entries must not change the commerce projection revision');
});

test('apps top: 工房の道具箱 band sits in the generated tool list, before the closing explanation box', () => {
  const top = read('index.html');
  const link = 'href="./deals/?yzrs_ref=apps-top-deals"';
  const i = top.indexOf(link);
  assert.ok(i > 0, 'band link');
  assert.ok(top.includes('工房の道具箱'), 'band title');
  assert.ok(top.includes('工房で実際に使っている道具と、選び方の根拠をまとめた棚です。'), 'band line');
  assert.ok(top.includes('道具箱の棚を見る →'), 'band link text');
  assert.ok(i > top.indexOf('id="category-diy"'), 'after the last category');
  assert.ok(i < top.indexOf('<!-- BUILD:CATALOG:END -->'), 'inside the generated region');
  assert.ok(i < top.indexOf('class="about-detail"'), 'before the explanation box');
});
