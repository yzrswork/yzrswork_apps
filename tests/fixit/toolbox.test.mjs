import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { renderFixitTreePages } from '../../scripts/fixit-trees.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = path => readFileSync(join(root, path), 'utf8');
const indexHtml = read('fixit/index.html');
const catalog = JSON.parse(read('site/catalog.json'));
const fixitApp = JSON.parse(read('fixit/app.json'));

// 対話式の道具箱は fixit/index.html の inline script 内の toolBoxHtml(treeId, node) で作る。
// ブラウザを動かさず、関数のソースだけを取り出して affiliate.js の公開APIと一緒に実行する。
function extractFunction(name) {
  const match = indexHtml.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}\\n`));
  assert.ok(match, `function not found in fixit/index.html: ${name}`);
  return match[0];
}

function realAffiliateApi() {
  const sandbox = { window: {}, document: undefined, navigator: {} };
  runInNewContext(read('affiliate.js'), sandbox);
  return sandbox.window.yzrsAffiliate;
}

function toolBoxFor(api, treeId, node) {
  const source = `${extractFunction('esc')}\n${extractFunction('toolBoxHtml')}\n;toolBoxHtml`;
  const toolBoxHtml = runInNewContext(source, { window: { yzrsAffiliate: api } });
  return toolBoxHtml(treeId, node);
}

test('interactive tool box: heading, product label, evidence tag, reason line and 広告 label first in the link', () => {
  const api = realAffiliateApi();
  const product = catalog.site.affiliate.products['tool-astroai-dt132a'];
  const html = toolBoxFor(api, 'aux-no-sound', { type: 'solution', tools: ['tool-astroai-dt132a'] });

  assert.ok(html.startsWith('<div class="tools">'), 'box wrapper');
  assert.ok(html.includes('直すのに使った道具'), 'heading');
  assert.ok(html.includes(product.label));
  assert.ok(html.includes('<span class="tag">実使用</span>'), 'evidence tag from evidenceLabels');
  assert.ok(html.includes(`<p class="tool-reason">${product.recommendationReason}</p>`), 'reason line from recommendationReason');

  const anchor = html.match(/<a\b[^>]*data-product-key="tool-astroai-dt132a"[^>]*>/);
  assert.ok(anchor, 'product link');
  assert.equal(anchor[0].match(/\bhref="([^"]*)"/)[1], api.urlFor('tool-astroai-dt132a'), 'href parity with affiliate.js');
  assert.ok(anchor[0].includes('rel="noopener noreferrer sponsored nofollow"'));
  assert.ok(anchor[0].includes('data-track-label="tool-astroai-dt132a"'));
  const after = html.slice(anchor.index + anchor[0].length);
  assert.ok(after.startsWith('<span class="lab" data-ad-label>広告</span>'), '広告 label must be the first child of the link');
});

test('interactive tool box: reason is escaped, not injected as markup', () => {
  const evil = {
    getProduct: () => ({ label: 'X', ownerReview: 'approved', evidence: { level: 'used' },
      recommendationReason: 'a <img src=x onerror=1> & "q"' }),
    urlFor: () => 'https://www.amazon.co.jp/dp/B07FDBW1PT?tag=yzrs_apps-22',
    evidenceLabels: { used: '実使用' },
  };
  const html = toolBoxFor(evil, 'yahoo-mail', { type: 'solution', tools: ['x'] });
  assert.ok(!html.includes('<img'), 'raw markup must not survive');
  assert.ok(html.includes('a &lt;img src=x onerror=1&gt; &amp; "q"'));
});

test('interactive tool box: links to the deals shelf with the current tree key', () => {
  const html = toolBoxFor(realAffiliateApi(), 'aux-no-sound', { type: 'solution', tools: ['tool-astroai-dt132a'] });
  assert.ok(html.includes('href="../deals/?yzrs_ref=fixit-aux-no-sound-deals"'));
  assert.ok(html.includes('工房の道具箱を見る →'));
});

test('interactive tool box: empty when no tool is approved and used', () => {
  const notUsed = {
    getProduct: () => ({ label: 'Y', ownerReview: 'approved', evidence: { level: 'specification' }, recommendationReason: 'r' }),
    urlFor: () => 'https://www.amazon.co.jp/dp/B07FDBW1PT?tag=yzrs_apps-22',
    evidenceLabels: { specification: '仕様から選定' },
  };
  assert.equal(toolBoxFor(notUsed, 'yahoo-mail', { type: 'solution', tools: ['x'] }), '');
  assert.equal(toolBoxFor(realAffiliateApi(), 'yahoo-mail', { type: 'solution' }), '');
});

test('interactive renderNode calls the tool box only for solution nodes with the current tree key', () => {
  assert.match(indexHtml, /if \(isSolution\) html \+= toolBoxHtml\(current\.treeId, node\);/);
});

test('static one-page tool box uses the same heading, reason line and deals wording as the interactive box', () => {
  const pages = renderFixitTreePages({ catalog, appConfig: fixitApp, source: indexHtml });
  const html = pages.find(page => page.key === 'aux-no-sound').html;
  const reason = catalog.site.affiliate.products['tool-astroai-dt132a'].recommendationReason;
  assert.match(html, /<h4 id="tools-[^"]+">直すのに使った道具<\/h4>/, 'same heading as interactive');
  assert.ok(html.includes(`<p class="tool-reason">${reason}</p>`), 'reason line');
  assert.ok(html.includes('href="/deals/?yzrs_ref=fixit-aux-no-sound-deals"'));
  assert.ok(html.includes('工房の道具箱を見る →'));
  assert.ok(!html.includes('工房の道具箱（Amazonの商品まとめ）'), 'old wording removed');
  assert.ok(!html.includes('この手順で使う道具'), 'old heading removed');
});
