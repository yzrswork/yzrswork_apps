import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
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

test('Bambu Lab entries: approved by the Owner on 2026-12-13, enabled, deals-only, used evidence, note articles linked', () => {
  const products = catalog.site.affiliate.products;
  for (const [key, asin] of Object.entries(BAMBU)) {
    const p = products[key];
    assert.ok(p, `entry missing: ${key}`);
    assert.equal(p.kind, 'product');
    assert.equal(p.asin, asin);
    assert.equal(p.ownerReview, 'approved', key);
    assert.equal(p.enabled, true, key);
    assert.equal(p.ownerReviewedAt, '2026-12-13', key);
    assert.deepEqual(p.displayOn, ['deals']);
    assert.equal(p.evidence.level, 'used');
    assert.equal(p.sourceUrl, p.evidence.sourceUrl);
    assert.ok(p.relatedArticles.some(a => a.url === 'https://note.com/yzrswork/n/n7a128b1f1587'), `${key} links the A1 mini note article`);
  }
});

test('Bambu Lab entries reach the Deals shelf with a 広告 box and the apps tracking tag', () => {
  const deals = read('deals/index.html');
  for (const [key, asin] of Object.entries(BAMBU)) {
    const card = deals.match(new RegExp(`<article\\b[^>]*data-deals-card="${key}"[^>]*>[\\s\\S]*?</article>`));
    assert.ok(card, `deals card missing: ${key}`);
    assert.ok(card[0].includes(`https://www.amazon.co.jp/dp/${asin}?tag=yzrs_apps-22`), `${key} uses the apps tag`);
    assert.ok(card[0].includes('commerce-ad-label'), `${key} carries the box-level 広告 tag`);
  }
  assert.ok(commerceProjection(catalog).products['print-bambu-a1-mini'], 'A1 mini is in the commerce projection');
  // 社内向けのメモ（Vault、購入先の注意書き）を公開面に出さない。
  for (const internal of ['Vault', '書かない', 'print-lab', '2026-HW-19']) assert.ok(!deals.includes(internal), `internal wording on the shelf: ${internal}`);
});

test('HAKKO FH300-81 is off the shelf: not used by the Owner, replaced by the FX600A (2026-12-13)', () => {
  const products = catalog.site.affiliate.products;
  const fh = products['solder-hakko-fh300'];
  assert.equal(fh.enabled, false);
  assert.equal(fh.ownerReview, 'rejected');
  assert.notEqual(fh.evidence.level, 'used', 'no 実使用 claim without a record');
  const fx = products['solder-hakko-fx600a'];
  assert.equal(fx.enabled, true);
  assert.equal(fx.evidence.level, 'used');
  const deals = read('deals/index.html');
  assert.ok(!deals.includes('data-deals-card="solder-hakko-fh300"'), 'FH300-81 card removed');
  assert.ok(!deals.includes('B017SQ0TUO'), 'FH300-81 ASIN gone from the shelf');
  assert.ok(deals.includes('data-deals-card="solder-hakko-fx600a"'), 'FX600A stays');
  assert.ok(!commerceProjection(catalog).products['solder-hakko-fh300'], 'not priced by the Worker');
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
