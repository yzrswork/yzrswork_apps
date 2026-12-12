// 「広告」の静的表示チェック（scripts/check.mjs と tests/ad-labels が使う）。
//
// 規則: rel に sponsored を含む <a> は、開始タグから対応する </a> までの中に
// data-ad-label と「広告」の文字がある（HTML に静的に書かれている）こと。
// analytics.js は広告ブロッカーで読み込まれないことがあるため、実行時のバッジだけには頼らない。

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// 静的に「広告」を付けず、別の仕組みで表示しているファイル。増やすときは理由を書く。
export const AD_LABEL_ALLOWLIST = new Map([
  // /deals/ の商品枠。各リンクは data-ad-labeled の枠の中にあり、枠先頭の「広告」がリンク全体の表示を担う。
  // 枠の生成は scripts/build.mjs、その出力は deals/index.html。tests/commerce/ad-labels.test.mjs で枠ごとに確認している。
  ['scripts/build.mjs', '/deals/ の商品枠（data-ad-labeled の中）を生成する'],
  ['deals/index.html', 'scripts/build.mjs が生成する /deals/ の出力（data-ad-labeled の中）'],
]);

const OPEN_A = /<a(?=[\s>])[^>]*>/gi;
const CLOSE_A = /<\/a\s*>/i;

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

// source 内で rel に sponsored を含む <a> のうち、「広告」が静的にないものを返す。
export function findUnlabeledSponsoredAnchors(source) {
  const found = [];
  for (const match of source.matchAll(OPEN_A)) {
    const openTag = match[0];
    if (!/\bsponsored\b/i.test(openTag)) continue;
    const rest = source.slice(match.index + openTag.length);
    const close = rest.search(CLOSE_A);
    if (close !== -1) {
      const body = rest.slice(0, close);
      if (/data-ad-label\b/.test(body) && body.includes('広告')) continue;
    }
    found.push({
      index: match.index,
      line: lineOf(source, match.index),
      tag: openTag.length > 120 ? `${openTag.slice(0, 117)}...` : openTag,
    });
  }
  return found;
}

// 検査対象（リポジトリ相対パス）: index.html すべて、shared/*.js、scripts/*.mjs。
export function listAdLabelTargets(root) {
  const targets = [];
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), childRel);
      else if (entry.name === 'index.html') targets.push(childRel);
    }
  };
  walk(root, '');
  for (const dir of ['shared', 'scripts']) {
    const ext = dir === 'shared' ? '.js' : '.mjs';
    for (const name of readdirSync(join(root, dir))) {
      if (name.endsWith(ext)) targets.push(`${dir}/${name}`);
    }
  }
  return targets.sort();
}

// リポジトリ全体を調べ、「広告」の静的表示がない sponsored リンクを file と line で返す。
export function scanRepoForUnlabeledSponsored(root) {
  const problems = [];
  for (const file of listAdLabelTargets(root)) {
    if (AD_LABEL_ALLOWLIST.has(file)) continue;
    const source = readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');
    for (const hit of findUnlabeledSponsoredAnchors(source)) {
      problems.push({ file, line: hit.line, tag: hit.tag });
    }
  }
  return problems;
}
