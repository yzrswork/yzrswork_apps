import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateCommerceCatalog, commerceProjection } from '../../scripts/commerce-catalog.mjs';
import { matchesMemory, saleEligible } from '../../shared/commerce-policy.js';
import { product, contract, START, rawItem } from './fixtures.mjs';
import { normalizeItem } from '../../workers/commerce-api/normalize.js';
import { commerceConfig as browser } from '../../shared/commerce-config.js';
import { commerceConfig as worker } from '../../workers/commerce-api/generated-products.js';

const catalog = JSON.parse(readFileSync(new URL('../../site/catalog.json', import.meta.url)));
// Synthetic pending product (MOCK ONLY) so the pending guards stay covered when no real product is pending.
const PENDING_KEY = 'mock-pending-ddr4-32';
function withPending(source) {
  const fixture = structuredClone(source);
  fixture.site.affiliate.products[PENDING_KEY] = { ...structuredClone(source.site.affiliate.products['mem-team-ddr4-32']),
    asin: 'B000000098', model: 'MOCK-ONLY', ownerReview: 'pending', enabled: false, tags: [], useCases: [],
    recommendationReason: null, displayOn: [], evidence: null, ownerReviewedAt: null };
  delete fixture.site.affiliate.products[PENDING_KEY].specSummary;
  return fixture;
}
test('real catalog: every approved+enabled product is published in catalog order; production normal web only', () => {
  assert.deepEqual(validateCommerceCatalog(catalog), []);
  const projection = commerceProjection(catalog);
  assert.deepEqual(browser, projection); assert.deepEqual(worker, projection);
  // 承認の正は catalog.json。公開されるのは approved かつ enabled の商品だけで、catalogの並び順を保つ。
  const approvedEnabled = Object.entries(catalog.site.affiliate.products)
    .filter(([, p]) => p.kind === 'product' && p.ownerReview === 'approved' && p.enabled === true).map(([key]) => key);
  assert.deepEqual(Object.keys(projection.products), approvedEnabled);
  assert.ok(approvedEnabled.length >= 6);
  for (const p of Object.values(projection.products)) {
    assert.equal(p.ownerReview, 'approved'); assert.equal(p.enabled, true);
    assert.ok(p.specSummary); assert.ok(p.recommendationReason); assert.ok(p.evidence);
    assert.ok(p.displayOn.includes('deals'));
  }
  const sd83 = projection.products['solder-goot-sd83'];
  assert.equal(sd83.evidence.level, 'used');
  assert.match(sd83.note, /鉛入り/); assert.match(sd83.note, /換気/); assert.match(sd83.note, /手を洗/);
  const team = projection.products['mem-team-ddr4-32'];
  assert.equal(team.evidence.level, 'used'); assert.equal(team.ownerReviewedAt, '2026-10-30');
  assert.match(team.note, /QVL/);
  assert.equal(catalog.site.commerce.enabled, true);
  assert.deepEqual(catalog.site.commerce.webDisplayOn, ['deals']);
  assert.equal(catalog.site.commerce.liveApiApproved, true);
  assert.equal(catalog.site.commerce.amazonSupportApproved, true);
});
test('static Deals: ordered rows keep judgment and safety visible; full rationale and canonical sources remain in native details', () => {
  const html = readFileSync(new URL('../../deals/index.html', import.meta.url), 'utf8');
  const rows = [...html.matchAll(/<article\b[^>]*data-deals-card="([^"]+)"[^>]*>[\s\S]*?<\/article>/g)];
  assert.deepEqual(rows.map(row => row[1]), Object.keys(browser.products));
  const escaped = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  for (const [card, key] of rows) {
    const p = browser.products[key];
    const disclosure = card.match(/<details\b([^>]*)>([\s\S]*?)<\/details>/);
    assert.ok(disclosure, `${key}: native disclosure`);
    assert.match(disclosure[1], /class="[^"]*\bcommerce-details\b/);
    assert.doesNotMatch(disclosure[1], /\bopen\b/);
    const firstLayer = card.slice(0, disclosure.index), details = disclosure[2];
    const stages = ['<h2', 'commerce-trust', '用途：', 'commerce-spec', key === 'solder-goot-sd83' ? 'commerce-warning' : 'commerce-compatibility', 'data-commerce-slot', 'data-commerce-cta'];
    let previous = -1;
    for (const stage of stages) {
      const position = firstLayer.indexOf(stage);
      assert.ok(position > previous, `${key}: ${stage} follows the prior judgment step`);
      previous = position;
    }
    assert.ok(firstLayer.includes(escaped(p.label)), `${key}: full product title`);
    assert.ok(firstLayer.includes(p.evidence.level === 'used' ? '実使用' : '仕様から選定'), `${key}: canonical provenance`);
    assert.match(firstLayer, /<p\b[^>]*class="[^"]*\bcommerce-spec\b[^>]*>/);
    assert.ok(firstLayer.includes(escaped(p.specSummary)), `${key}: plain major specification`);
    assert.ok(firstLayer.includes(`https://www.amazon.co.jp/dp/${p.asin}?tag=yzrs_apps-22`), `${key}: approved fallback CTA`);
    assert.match(card, /data-commerce-slot="[^"]+" hidden/);
    assert.match(details, /^\s*<summary\b[^>]*>[^<]+<\/summary>/);
    assert.ok(!firstLayer.includes(escaped(p.recommendationReason)), `${key}: full rationale belongs to the second layer`);
    assert.ok(details.includes(escaped(p.recommendationReason)), `${key}: recommendation reason`);
    assert.ok(details.includes(escaped(p.note)), `${key}: complete existing note`);
    assert.ok(details.includes(escaped(p.specSummary)), `${key}: full specification`);
    assert.ok(details.includes(escaped(p.evidence.description)), `${key}: canonical evidence description`);
    let previousDetail = -1;
    for (const stage of ['commerce-reason', 'commerce-note', 'commerce-full-spec', 'commerce-evidence', 'commerce-sources']) {
      const position = details.indexOf(stage);
      assert.ok(position > previousDetail, `${key}: ${stage} follows the prior detail step`);
      previousDetail = position;
    }
    for (const source of new Set([p.sourceUrl, p.evidence.sourceUrl])) {
      assert.ok(details.includes(`href="${escaped(source)}"`), `${key}: canonical source link`);
    }
    for (const article of p.relatedArticles) {
      assert.ok(details.includes(`href="${escaped(article.url)}"`), `${key}: related article link`);
      assert.ok(details.includes(escaped(article.label)), `${key}: related article label`);
    }
  }
  const memoryFirstLayer = rows.find(row => row[1] === 'mem-crucial-ddr4-32')[0].split('<details')[0];
  assert.match(memoryFirstLayer, /QVL/);
  const sd83FirstLayer = rows.find(row => row[1] === 'solder-goot-sd83')[0].split('<details')[0];
  const warning = sd83FirstLayer.match(/<p\b[^>]*class="[^"]*\bcommerce-warning\b[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(warning, 'SD-83 critical safety stays visible while details are collapsed');
  assert.match(warning[1], /鉛/); assert.match(warning[1], /換気/);
  assert.ok(warning.index < sd83FirstLayer.indexOf('data-commerce-slot'), 'SD-83 hazard and immediate action precede Commerce');
  assert.ok(!html.slice(0, rows[0].index).includes('実使用・実測は未確認'), 'intro does not override individual provenance with a blanket unverified claim');
  assert.ok(!html.includes('PC装備ナビ'));
  assert.match(html, /Sn60\/Pb40/); assert.match(html, /鉛入りはんだ/);
  assert.ok(!html.includes('undefined / undefined / undefined'));
  assert.ok(!html.includes('manifest.webmanifest')); assert.ok(!html.includes('serviceWorker'));
  assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/); assert.ok(!html.includes('commerce-price'));
  assert.doesNotMatch(html, /"@type":\s*"(?:Product|Offer|WebApplication)"/);
  assert.ok(readFileSync(new URL('../../sitemap.xml', import.meta.url), 'utf8').includes('<loc>https://apps.yzrswork.com/deals/</loc>'));
});
test('static Deals: every product box opens with a 広告 label before any Amazon link (stealth-marketing disclosure)', () => {
  const html = readFileSync(new URL('../../deals/index.html', import.meta.url), 'utf8');
  const rows = [...html.matchAll(/<article\b[^>]*data-deals-card="([^"]+)"[^>]*>[\s\S]*?<\/article>/g)];
  assert.equal(rows.length, Object.keys(browser.products).length);
  for (const [card, key] of rows) {
    const label = card.match(/<p\b[^>]*class="[^"]*\bcommerce-ad-label\b[^"]*"[^>]*>広告<\/p>/);
    assert.ok(label, `${key}: 広告 label inside the product box`);
    assert.equal(label.index, card.indexOf('<p'), `${key}: label is the first element of the box`);
    assert.ok(label.index < card.indexOf('<a '), `${key}: label precedes the image link`);
    assert.ok(label.index < card.indexOf('data-commerce-cta'), `${key}: label precedes the Amazon CTA`);
  }
  assert.equal([...html.matchAll(/class="commerce-ad-label"/g)].length, rows.length, 'one 広告 label per product box');
});
test('pending cannot be enabled; approved cannot bypass product review; dynamic data rejected', () => {
  for (const mutate of [p => { p.enabled = true; }, p => { p.ownerReview = 'approved'; p.enabled = true; }, p => { p.price = 9000; }]) {
    const fixture = withPending(catalog); mutate(fixture.site.affiliate.products[PENDING_KEY]);
    assert.ok(validateCommerceCatalog(fixture).length); assert.throws(() => commerceProjection(fixture));
  }
});
test('repository approval guard: catalog approved + approval date is the authority', () => {
  const temp = mkdtempSync(join(tmpdir(), 'yzrs-approval-guard-'));
  try {
    cpSync(new URL('../../', import.meta.url), temp, { recursive: true, filter: path => !['.git', '.wrangler', 'node_modules'].includes(basename(path)) });
    const build = () => spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: temp, encoding: 'utf8' });
    const run = () => spawnSync(process.execPath, ['scripts/check.mjs'], { cwd: temp, encoding: 'utf8' });
    assert.equal(run().status, 0);
    // 完全な承認済み商品を catalog に足して build すれば、ほかの一覧を直さなくても check は通る。
    const added = withPending(catalog), p = added.site.affiliate.products[PENDING_KEY];
    Object.assign(p, { enabled: true, ownerReview: 'approved', ownerReviewedAt: '2026-10-30',
      useCases: ['game'], displayOn: ['mem', 'deals'], recommendationReason: 'MOCK ONLY', specSummary: 'MOCK ONLY',
      evidence: { level: 'specification', description: 'MOCK ONLY', sourceUrl: p.sourceUrl } });
    writeFileSync(join(temp, 'site/catalog.json'), JSON.stringify(added, null, 2) + '\n');
    assert.equal(build().status, 0);
    const accepted = run(); assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(readFileSync(join(temp, 'affiliate.js'), 'utf8'), /B000000098/);
    // 承認日のない承認は通さない。
    const undated = structuredClone(added); undated.site.affiliate.products[PENDING_KEY].ownerReviewedAt = null;
    writeFileSync(join(temp, 'site/catalog.json'), JSON.stringify(undated));
    const missingDate = run(); assert.equal(missingDate.status, 1); assert.match(missingDate.stderr, /承認日/);
    // 未承認の商品は表示できない。
    const pending = withPending(catalog); pending.site.affiliate.products[PENDING_KEY].enabled = true;
    writeFileSync(join(temp, 'site/catalog.json'), JSON.stringify(pending));
    const unapproved = run(); assert.equal(unapproved.status, 1); assert.match(unapproved.stderr, /未承認の商品を表示/);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
test('one Product Authority/revision: fabricated approval changes generated revision, not source values', () => {
  const fixture = structuredClone(catalog), before = commerceProjection(fixture).revision;
  fixture.site.affiliate.products.mock = product();
  assert.deepEqual(validateCommerceCatalog(fixture), []);
  assert.notEqual(commerceProjection(fixture).revision, before);
  fixture.site.commerce.enabled = true; fixture.site.commerce.liveApiApproved = false;
  assert.ok(validateCommerceCatalog(fixture).some(e => e.includes('gates')));
});
test('mem: confirmed DDR, accepted candidate, capacity and intended use are all required', () => {
  const context = { accepted: true, ddr: 'DDR4', useCase: 'game', minGB: 16, maxGB: 32 };
  assert.equal(matchesMemory(product(), context), true);
  for (const override of [{ accepted: false }, { ddr: null }, { ddr: 'DDR5' }, { useCase: 'web', minGB: 8, maxGB: 16 }]) {
    assert.equal(matchesMemory(product(), { ...context, ...override }), false);
  }
  assert.equal(matchesMemory(product({ ownerReview: 'pending' }), context), false);
  assert.equal(matchesMemory(product({ enabled: false }), context), false);
});
test('SALE gate: both savings thresholds, active Deal without times, expired exclusion', () => {
  const p = product(), config = contract().config;
  const offer = { ...normalizeItem(rawItem(), p, config, START, START).offer,
    price: 4500, savingsPercent: 10, savingsJPY: 500, savingBasis: 5000 };
  assert.equal(saleEligible(p, offer, START, config), true);
  assert.equal(saleEligible(p, { ...offer, savingsPercent: 9 }, START, config), false);
  assert.equal(saleEligible(p, { ...offer, price: 4501, savingsJPY: 499 }, START, config), false);
  assert.equal(saleEligible(p, { ...offer, savingsPercent: null, deal: { active: true, startAt: null, endAt: null } }, START, config), true);
  assert.equal(saleEligible(p, { ...offer, expiresAt: START + 1000, deal: { active: true, startAt: null, endAt: START + 1000 } }, START + 1000, config), false);
});
