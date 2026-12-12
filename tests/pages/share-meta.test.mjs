import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// 手書きの静的ページ(運営者・プライバシー)の共有メタと構造化データの回帰テスト。
// 共有画像・Twitterカード・JSON-LD が欠けていないこと、JSON-LD が解析でき @type が期待どおりであることを確かめる。

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(root, path), 'utf8');

const PAGES = [
  { path: 'about/index.html', type: 'AboutPage' },
  { path: 'privacy/index.html', type: 'WebPage' },
];

const DEFAULT_IMAGE = 'https://apps.yzrswork.com/icons/og-top.png?v=20261104';

function head(html) {
  const end = html.indexOf('</head>');
  return end === -1 ? html : html.slice(0, end);
}

function metaContent(html, attrName, attrValue) {
  const tags = [...head(html).matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  for (const tag of tags) {
    const name = tag.match(new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i'));
    if (!name || name[1] !== attrValue) continue;
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i);
    return content ? content[1] : null;
  }
  return null;
}

function titleText(html) {
  const match = head(html).match(/<title>([\s\S]*?)<\/title>/i);
  return match ? match[1] : null;
}

function canonical(html) {
  const tag = head(html).match(/<link\b[^>]*\brel="canonical"[^>]*>/i);
  const href = tag && tag[0].match(/\bhref="([^"]*)"/i);
  return href ? href[1] : null;
}

function jsonLdBlocks(html) {
  return [...head(html).matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (m) => m[1]
  );
}

for (const { path, type } of PAGES) {
  test(`${path}: og:image と twitter:card を持つ`, () => {
    const html = read(path);
    assert.equal(metaContent(html, 'property', 'og:image'), DEFAULT_IMAGE);
    assert.equal(metaContent(html, 'name', 'twitter:card'), 'summary_large_image');
  });

  test(`${path}: og の基本値が title・description・canonical と一致する`, () => {
    const html = read(path);
    assert.equal(metaContent(html, 'property', 'og:type'), 'website');
    assert.equal(metaContent(html, 'property', 'og:site_name'), 'や印工務店 — YZRS WORK');
    assert.equal(metaContent(html, 'property', 'og:locale'), 'ja_JP');
    assert.equal(metaContent(html, 'property', 'og:title'), titleText(html));
    assert.equal(metaContent(html, 'property', 'og:description'), metaContent(html, 'name', 'description'));
    assert.equal(metaContent(html, 'property', 'og:url'), canonical(html));
  });

  test(`${path}: JSON-LD が1つあり、解析でき @type が ${type}`, () => {
    const blocks = jsonLdBlocks(read(path));
    assert.equal(blocks.length, 1, 'application/ld+json は1件だけ');
    const data = JSON.parse(blocks[0]);
    assert.equal(data['@context'], 'https://schema.org');
    assert.equal(data['@type'], type);
    assert.equal(data.name, titleText(read(path)));
    assert.equal(data.url, canonical(read(path)));
    assert.equal(data.inLanguage, 'ja');
  });
}
