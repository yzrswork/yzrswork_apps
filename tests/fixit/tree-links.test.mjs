import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFixitTreePages } from '../../scripts/fixit-trees.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = path => readFileSync(join(root, path), 'utf8');
const catalog = JSON.parse(read('site/catalog.json'));
const fixitApp = JSON.parse(read('fixit/app.json'));
const indexHtml = read('fixit/index.html');
const KEYS = ['yahoo-mail', 'win-share', 'pc-boot', 'obsidian-sync', 'aux-no-sound'];

const pages = renderFixitTreePages({ catalog, appConfig: fixitApp, source: indexHtml });
const htmlFor = key => pages.find(page => page.key === key).html;

// <section class="NAME" ...>...</section> の中身。見出しで探す。無ければ null。
function sectionByHeading(html, heading) {
  const match = html.match(new RegExp(`<section class="([^"]+)"[^>]*>\\s*<h2[^>]*>${heading}</h2>([\\s\\S]*?)</section>`));
  return match ? match[2] : null;
}

const otherTreesOf = html => sectionByHeading(html, 'ほかの困りごと');
const relatedOf = html => sectionByHeading(html, '関連する道具');
const hrefsOf = section => [...section.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]);

test('every page lists the other four trees under ほかの困りごと, never itself', () => {
  for (const key of KEYS) {
    const section = otherTreesOf(htmlFor(key));
    assert.ok(section, `ほかの困りごと section missing: ${key}`);
    const hrefs = hrefsOf(section);
    assert.deepEqual(
      hrefs,
      KEYS.filter(other => other !== key).map(other => `/fixit/${other}/`),
      `other tree links (treePages order, without self): ${key}`
    );
    assert.ok(!hrefs.includes(`/fixit/${key}/`), `self link in other trees: ${key}`);
  }
});

test('ほかの困りごと rows show each tree title and sub', () => {
  const section = otherTreesOf(htmlFor('pc-boot'));
  for (const other of ['yahoo-mail', 'win-share', 'obsidian-sync', 'aux-no-sound']) {
    const page = htmlFor(other);
    const title = page.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1];
    assert.ok(section.includes(`<span class="row-title">${title}</span>`), `title row: ${other}`);
  }
  assert.ok(section.includes('<span class="row-sub">「パスワードが正しくありません」と出る／IMAP・SMTP設定の直し方</span>'));
  assert.ok(!section.includes('<script'), 'no raw markup in the section');
});

test('関連する道具: pc-boot links to /mem/ and /build/, aux-no-sound to /haisen/, others have none', () => {
  const pcBoot = relatedOf(htmlFor('pc-boot'));
  assert.ok(pcBoot, '関連する道具 missing on pc-boot');
  assert.deepEqual(hrefsOf(pcBoot), ['/mem/', '/build/']);
  assert.ok(pcBoot.includes('<span class="row-title">メモリ選びナビ</span>'));
  assert.ok(pcBoot.includes('<span class="row-title">自作PC 構成プランナー</span>'));
  assert.ok(pcBoot.includes('メモリを1枚ずつ試す前に、DDRの規格と2枚構成の組み方を確かめる'));

  const aux = relatedOf(htmlFor('aux-no-sound'));
  assert.ok(aux, '関連する道具 missing on aux-no-sound');
  assert.deepEqual(hrefsOf(aux), ['/haisen/']);

  for (const key of ['yahoo-mail', 'win-share', 'obsidian-sync']) {
    assert.ok(!htmlFor(key).includes('関連する道具'), `unexpected 関連する道具: ${key}`);
  }
});

test('new internal links carry no yzrs_ref, query string, or Amazon link', () => {
  for (const key of KEYS) {
    const html = htmlFor(key);
    for (const section of [relatedOf(html), otherTreesOf(html)].filter(Boolean)) {
      for (const href of hrefsOf(section)) {
        assert.ok(href.startsWith('/') && !href.includes('?') && !href.includes('#'), `link shape: ${key} -> ${href}`);
        assert.ok(!href.includes('yzrs_ref'), `yzrs_ref in: ${key} -> ${href}`);
        assert.ok(!/amazon\.co\.jp/.test(href), `amazon link in: ${key}`);
      }
    }
  }
});

test('the related-tools and other-trees sections sit between all-steps and the footer, with one h1', () => {
  for (const key of KEYS) {
    const html = htmlFor(key);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, `h1 count: ${key}`);
    const allSteps = html.indexOf('class="all-steps"');
    const footer = html.indexOf('<footer class="page-foot">');
    const other = html.indexOf('class="other-trees"');
    assert.ok(allSteps < other && other < footer, `section order: ${key}`);
  }
});

test('an unknown slug in treeRelated makes rendering throw', () => {
  const broken = {
    ...fixitApp,
    treeRelated: { 'pc-boot': [{ slug: 'no-such-tool', label: 'x', reason: 'y' }] },
  };
  assert.throws(
    () => renderFixitTreePages({ catalog, appConfig: broken, source: indexHtml }),
    /no-such-tool/
  );
});

test('treeRelated rejects a key that is not in treePages, and malformed entries', () => {
  const strayKey = { ...fixitApp, treeRelated: { 'pc-bot': fixitApp.treeRelated['pc-boot'] } };
  assert.throws(() => renderFixitTreePages({ catalog, appConfig: strayKey, source: indexHtml }), /pc-bot/);
  const noLabel = { ...fixitApp, treeRelated: { 'pc-boot': [{ slug: 'mem', reason: 'y' }] } };
  assert.throws(() => renderFixitTreePages({ catalog, appConfig: noLabel, source: indexHtml }), /label/);
  const badSlug = { ...fixitApp, treeRelated: { 'pc-boot': [{ slug: '../mem', label: 'x', reason: 'y' }] } };
  assert.throws(() => renderFixitTreePages({ catalog, appConfig: badSlug, source: indexHtml }), /slug/);
});
