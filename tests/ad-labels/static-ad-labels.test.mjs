import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AD_LABEL_ALLOWLIST,
  findUnlabeledSponsoredAnchors,
  listAdLabelTargets,
  scanRepoForUnlabeledSponsored,
} from '../../scripts/ad-label-scan.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

test('every sponsored anchor in the repo has a static 広告 label (data-ad-label) inside the link', () => {
  const problems = scanRepoForUnlabeledSponsored(root);
  assert.deepEqual(
    problems,
    [],
    `unlabeled sponsored anchors:\n${problems.map((p) => `  ${p.file}:${p.line} ${p.tag}`).join('\n')}`
  );
});

test('the scan really covers the tool pages, shared scripts and renderers (not an empty scan)', () => {
  const targets = listAdLabelTargets(root);
  for (const file of ['glue/index.html', 'fixit/aux-no-sound/index.html', 'shared/commerce.js', 'scripts/fixit-trees.mjs']) {
    assert.ok(targets.includes(file), `scan target missing: ${file}`);
  }
});

test('allowlist entries name real files, and only the /deals/ renderer and its output', () => {
  assert.deepEqual([...AD_LABEL_ALLOWLIST.keys()].sort(), ['deals/index.html', 'scripts/build.mjs']);
  for (const [file, reason] of AD_LABEL_ALLOWLIST) {
    assert.ok(existsSync(join(root, file)), `allowlisted file missing: ${file}`);
    assert.ok(reason.length > 0, `allowlist reason missing: ${file}`);
  }
});

test('the scanner reports a sponsored anchor without a static label (the guard bites)', () => {
  const source = [
    '<div>',
    '  <a class="p-buy" href="https://www.amazon.co.jp/s?k=x" rel="noopener sponsored nofollow">Amazonで探す</a>',
    '</div>',
  ].join('\n');
  const hits = findUnlabeledSponsoredAnchors(source);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 2);
  assert.match(hits[0].tag, /^<a class="p-buy"/);
});

test('the scanner accepts a labeled anchor and ignores anchors that are not sponsored', () => {
  const labeled = '<a rel="noopener sponsored nofollow"><span class="ad-lab" data-ad-label>広告</span>Amazonで探す</a>';
  const plain = '<a href="https://example.com/">外部リンク</a>';
  assert.deepEqual(findUnlabeledSponsoredAnchors(labeled), []);
  assert.deepEqual(findUnlabeledSponsoredAnchors(plain), []);
});

test('a label outside the link, or only a data-ad-labeled container, does not count as a static label', () => {
  const labelAfter = '<span data-ad-label>広告</span><a rel="sponsored">Amazonで探す</a>';
  const containerOnly = '<article data-ad-labeled><p>広告</p><a rel="sponsored">Amazonで確認</a></article>';
  const labelWithoutText = '<a rel="sponsored"><span data-ad-label></span>Amazonで探す</a>';
  assert.equal(findUnlabeledSponsoredAnchors(labelAfter).length, 1);
  assert.equal(findUnlabeledSponsoredAnchors(containerOnly).length, 1);
  assert.equal(findUnlabeledSponsoredAnchors(labelWithoutText).length, 1);
});

test('data-ad-labeled is not mistaken for data-ad-label', () => {
  const source = '<a rel="sponsored" data-x="data-ad-labeled">Amazon</a>';
  assert.equal(findUnlabeledSponsoredAnchors(source).length, 1);
});
