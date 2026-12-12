// 直し方ナビ(fixit)の決定木を、静的な「1ページ版」HTMLへ変換する。
//
// 正のデータは fixit/index.html の `const TREES = {...}` だけ。ここでは、そのオブジェクト
// リテラルを文字列として切り出し、node:vm の空のコンテキストで評価する。決定木の本文は
// 二重に持たない。切り出しや検証に失敗したら例外を投げ、ビルドを止める(Fail Closed)。
//
// 生成物は fixit/<key>/index.html。対話式の表示と同じ決定木・同じ道具箱の条件
// (承認済みかつ実使用の商品、最大2件)・同じAmazon URL(affiliate.js の urlFor と同じ形)を使う。

import { runInNewContext } from 'node:vm';
import { EVIDENCE_LABELS } from '../shared/commerce-policy.js';
import { sitebarBlock } from './sitebar.mjs';
import { renderAdsenseHead } from './adsense.mjs';

const TREES_MARKER = 'const TREES = {';
const ORGANIZATION = { '@type': 'Organization', name: 'や印工務店 (yzrswork)', url: 'https://note.com/yzrswork' };
const INLINE_TAGS = ['code', 'strong', 'em'];
const INLINE_TOKEN = /(<\/?(?:code|strong|em)>|<br\s*\/?>)/i;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// 決定木の文字列は内製データだが、<code> などの最小限のタグを含む。
// 許可したタグだけ残し、それ以外はすべてエスケープする。閉じ忘れは失敗にする。
export function safeInline(value) {
  const text = String(value ?? '');
  const parts = text.split(INLINE_TOKEN);
  const depth = Object.fromEntries(INLINE_TAGS.map(tag => [tag, 0]));
  const out = parts.map((part, index) => {
    if (index % 2 === 0) return escapeHtml(part);
    const token = part.toLowerCase();
    if (token.startsWith('<br')) return '<br>';
    const name = token.replace(/[<>/]/g, '');
    if (token.startsWith('</')) depth[name] -= 1;
    else depth[name] += 1;
    if (depth[name] < 0) throw new Error(`閉じタグが先に出ている: ${part}`);
    return `<${token.startsWith('</') ? '/' : ''}${name}>`;
  });
  if (Object.values(depth).some(count => count !== 0)) throw new Error(`タグが閉じていない: ${text}`);
  return out.join('');
}

// TREES = { ... } の波括弧の対応を取る。文字列・テンプレート・コメント内の波括弧は数えない。
// テンプレートリテラルの ${...} は対応しない(見つけたら失敗させる)。
function findClosingBrace(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      if (end === -1) break;
      i = end;
    } else if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end === -1) throw new Error('TREES内のブロックコメントが閉じていない');
      i = end + 1;
    } else if (ch === "'" || ch === '"') {
      i = skipQuoted(source, i, ch);
    } else if (ch === '`') {
      i = skipTemplate(source, i);
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('TREESの閉じ波括弧が見つからない');
}

function skipQuoted(source, start, quote) {
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      i += 1;
    } else if (ch === quote) {
      return i;
    } else if (ch === '\n') {
      break;
    }
  }
  throw new Error('TREES内の文字列が閉じていない');
}

function skipTemplate(source, start) {
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      i += 1;
    } else if (ch === '`') {
      return i;
    } else if (ch === '$' && source[i + 1] === '{') {
      throw new Error('TREES内のテンプレートリテラル(${})は未対応');
    }
  }
  throw new Error('TREES内のテンプレートリテラルが閉じていない');
}

// fixit/index.html から TREES のオブジェクトリテラル(`{` から対応する `}` まで)を切り出す。
export function extractTreesLiteral(source) {
  const first = source.indexOf(TREES_MARKER);
  if (first === -1) throw new Error('fixit/index.html に const TREES = { が見つからない');
  if (source.indexOf(TREES_MARKER, first + 1) !== -1) throw new Error('const TREES = { が複数ある');
  const open = first + TREES_MARKER.length - 1;
  return source.slice(open, findClosingBrace(source, open) + 1);
}

function validateTree(key, tree) {
  if (!tree || typeof tree !== 'object' || !tree.nodes || typeof tree.nodes !== 'object') {
    throw new Error(`TREES.${key} がない、または nodes が不正`);
  }
  if (typeof tree.title !== 'string' || typeof tree.sub !== 'string') throw new Error(`TREES.${key} の title / sub が不正`);
  if (!tree.nodes[tree.start]) throw new Error(`TREES.${key} の開始ノードがない: ${tree.start}`);
  for (const [id, node] of Object.entries(tree.nodes)) {
    if (node.type !== 'question' && node.type !== 'solution') throw new Error(`TREES.${key}.${id} の type が不正`);
    if (typeof node.text !== 'string') throw new Error(`TREES.${key}.${id} の text がない`);
    for (const option of node.options || []) {
      if (option.next !== '__home' && !tree.nodes[option.next]) {
        throw new Error(`TREES.${key}.${id} の選択肢が存在しないノードを指す: ${option.next}`);
      }
    }
  }
}

// TREES を評価して返す。requiredKeys を指定した場合は、それらのツリーが存在し妥当であることも確かめる。
export function extractFixitTrees(source, requiredKeys = null) {
  const literal = extractTreesLiteral(source);
  let trees;
  try {
    trees = runInNewContext(`(${literal})`, {}, { timeout: 1000 });
  } catch (error) {
    throw new Error(`TREESの評価に失敗: ${error.message}`);
  }
  if (!trees || typeof trees !== 'object' || Array.isArray(trees)) throw new Error('TREESがオブジェクトではない');
  for (const key of requiredKeys || Object.keys(trees)) {
    if (!Object.hasOwn(trees, key)) throw new Error(`TREESに必要なツリーがない: ${key}`);
    validateTree(key, trees[key]);
  }
  return trees;
}

function nodeOrder(tree) {
  // 開始ノードから選択肢を辿る幅優先順。到達できないノードは末尾にID順で並べる。
  const order = [];
  const seen = new Set();
  const queue = [tree.start];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id) || !tree.nodes[id]) continue;
    seen.add(id);
    order.push(id);
    for (const option of tree.nodes[id].options || []) {
      if (option.next !== '__home') queue.push(option.next);
    }
  }
  for (const id of Object.keys(tree.nodes).sort()) if (!seen.has(id)) order.push(id);
  return order;
}

// 対話式(fixit/index.html の renderNode)と同じ条件で、表示する道具を選ぶ。
function toolsFor(node, catalog) {
  const products = catalog.site.affiliate.products;
  const shown = [];
  for (const key of (node.tools || []).slice(0, 2)) {
    const product = products[key];
    if (!product) throw new Error(`道具のaffiliate keyが catalog にない: ${key}`);
    if (product.ownerReview !== 'approved' || product.enabled === false) continue;
    if (!product.evidence || product.evidence.level !== 'used') continue;
    shown.push({ key, product });
  }
  return shown;
}

// affiliate.js の productUrl(asin) と同じ形(linkIdは付けない)。
function amazonProductUrl(asin, tag) {
  const value = String(asin || '').toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(value)) throw new Error('Amazon ASINが不正です');
  return `https://www.amazon.co.jp/dp/${encodeURIComponent(value)}?tag=${encodeURIComponent(tag)}`;
}

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:') throw new Error(`https以外のURL: ${value}`);
  return url.href;
}

function plainForMeta(value) {
  return String(value).replace(/<[^>]+>/g, '');
}

// fixit/app.json の treeRelated(ツリーのキー → 関連する道具の配列)を、表示用の配列にする。
// slug は catalog.apps(公開アプリ)にあるものだけ通す。外れた指定は例外にして、ビルドを止める(Fail Closed)。
function relatedToolsFor(key, appConfig, catalog) {
  const map = appConfig.treeRelated || {};
  if (!Object.hasOwn(map, key)) return [];
  const entries = map[key];
  if (!Array.isArray(entries)) throw new Error(`fixit/app.json の treeRelated.${key} が配列ではない`);
  const publicSlugs = new Set(catalog.apps.map(app => app.slug));
  return entries.map((entry, index) => {
    const where = `treeRelated.${key}[${index}]`;
    if (!entry || typeof entry !== 'object') throw new Error(`${where} が不正`);
    const { slug, label, reason } = entry;
    if (typeof slug !== 'string' || !/^[a-z0-9-]+$/.test(slug)) throw new Error(`${where} の slug が不正: ${slug}`);
    if (!publicSlugs.has(slug)) throw new Error(`${where} の slug が公開アプリ(catalog.apps)にない: ${slug}`);
    if (typeof label !== 'string' || label === '' || typeof reason !== 'string' || reason === '') {
      throw new Error(`${where} の label / reason が不正`);
    }
    return { slug, label, reason };
  });
}

// 直し方ナビの1行(困りごとの行と同じ形)。href は同じオリジンのルート相対パスだけを渡す。
function rowLink(href, title, sub) {
  return [
    `      <li><a class="row-link" href="${escapeHtml(href)}">`,
    `<span class="row-text"><span class="row-title">${escapeHtml(title)}</span><span class="row-sub">${escapeHtml(sub)}</span></span>`,
    '<span class="row-arrow" aria-hidden="true">→</span></a></li>',
  ].join('');
}

function relatedToolsSection(related) {
  if (!related.length) return '';
  const rows = related.map(item => rowLink(`/${item.slug}/`, item.label, item.reason)).join('\n');
  return [
    '  <section class="related-tools" aria-labelledby="related-tools-title">',
    '    <h2 id="related-tools-title">関連する道具</h2>',
    '    <ul class="row-list">',
    rows,
    '    </ul>',
    '  </section>',
  ].join('\n');
}

// 「ほかの困りごと」: 自分以外の切り分けを treePages の順で並べる。
function otherTreesSection(key, treeKeys, trees) {
  const rows = treeKeys
    .filter(other => other !== key)
    .map(other => rowLink(`/fixit/${other}/`, trees[other].title, trees[other].sub))
    .join('\n');
  return [
    '  <section class="other-trees" aria-labelledby="other-trees-title">',
    '    <h2 id="other-trees-title">ほかの困りごと</h2>',
    '    <ul class="row-list other-list">',
    rows,
    '    </ul>',
    '  </section>',
  ].join('\n');
}

function renderNodeArticle(treeKey, id, node, catalog) {
  const isSolution = node.type === 'solution';
  const parts = [];
  parts.push(`<article class="node ${isSolution ? 'solution' : 'question'}" id="node-${escapeHtml(id)}">`);
  parts.push(`  <p class="kicker">${isSolution ? '解決手順' : '質問'}</p>`);
  parts.push(`  <h3>${safeInline(node.text)}</h3>`);
  if (node.text2) parts.push(`  <p class="text2">${safeInline(node.text2)}</p>`);
  if (node.warn) parts.push(`  <p class="warn">${escapeHtml(node.warn)}</p>`);
  if (node.help) parts.push(`  <p class="help">${safeInline(node.help)}</p>`);
  if (node.steps && node.steps.length) {
    parts.push('  <ol class="steps">');
    for (const step of node.steps) parts.push(`    <li>${safeInline(step)}</li>`);
    parts.push('  </ol>');
  }
  if (isSolution) {
    const shown = toolsFor(node, catalog);
    if (shown.length) {
      // 対話式(fixit/index.html の toolBoxHtml)と同じ見出し・推薦理由の1行・リンク文言にそろえる。
      parts.push(`  <aside class="tools-box" aria-labelledby="tools-${escapeHtml(id)}">`);
      parts.push(`    <h4 id="tools-${escapeHtml(id)}">直すのに使った道具</h4>`);
      parts.push('    <ul class="tool-list">');
      for (const { key, product } of shown) {
        const url = amazonProductUrl(product.asin, catalog.site.affiliate.associateTag);
        const evidence = EVIDENCE_LABELS[product.evidence.level] || '実使用';
        parts.push(
          `      <li><a class="tool-link" href="${escapeHtml(url)}" data-product-key="${escapeHtml(key)}" data-track-label="${escapeHtml(key)}" target="_blank" rel="noopener noreferrer sponsored nofollow"><span class="lab" data-ad-label>広告</span><span class="tool-name">${escapeHtml(product.label)}</span><span class="tag">${escapeHtml(evidence)}</span></a><p class="tool-reason">${escapeHtml(product.recommendationReason || '')}</p></li>`
        );
      }
      parts.push('    </ul>');
      parts.push(`    <p class="deals-line"><a href="/deals/?yzrs_ref=fixit-${escapeHtml(treeKey)}-deals">工房の道具箱を見る →</a></p>`);
      parts.push('  </aside>');
    }
  }
  if (node.links && node.links.length) {
    parts.push('  <ul class="ext-links">');
    for (const link of node.links) {
      parts.push(
        `    <li><a href="${escapeHtml(httpsUrl(link.url))}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(link.label)}</a></li>`
      );
    }
    parts.push('  </ul>');
  }
  if (node.options && node.options.length) {
    parts.push(`  <p class="next-label">${isSolution ? '次の案内' : '次の分岐'}</p>`);
    parts.push('  <ul class="next-list">');
    for (const option of node.options) {
      const href = option.next === '__home' ? '/fixit/' : `#node-${escapeHtml(option.next)}`;
      parts.push(`    <li><a href="${href}">${escapeHtml(option.label)}</a></li>`);
    }
    parts.push('  </ul>');
  }
  parts.push('</article>');
  return parts.join('\n');
}

const PAGE_STYLE = `
  body { margin: 0; background: var(--paper); color: var(--ink); font-family: var(--jp); line-height: 1.75; -webkit-font-smoothing: antialiased; }
  .page { max-width: 680px; margin: 0 auto; padding: 22px 18px 40px; }
  .breadcrumb ol { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 20px; padding: 0 0 12px; border-bottom: 1px solid var(--line); font-family: var(--mono); font-size: 11px; letter-spacing: 0.06em; color: var(--muted); text-transform: uppercase; }
  .breadcrumb li + li::before { content: "›"; margin-right: 6px; color: var(--line-strong); }
  .breadcrumb a { color: var(--ink-soft); }
  .breadcrumb [aria-current] { color: var(--ink); }
  .kicker { font-family: var(--mono); font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--terracotta); margin: 0 0 8px; }
  h1 { font-size: clamp(24px, 6.5vw, 32px); line-height: 1.3; margin: 0 0 14px; letter-spacing: 0.01em; }
  .lead { font-size: 15px; color: var(--ink-soft); margin: 0 0 12px; }
  .lead-sub { display: block; font-weight: 700; color: var(--ink); margin-bottom: 4px; }
  .article-link { font-size: 13.5px; margin: 0 0 4px; }
  .article-link a, .ext-links a, .deals-line a, .next-list a { color: var(--terracotta-deep); }
  .cta { display: flex; align-items: center; justify-content: center; min-height: 52px; margin: 18px 0 6px; padding: 12px 18px; background: var(--action); color: #fff; border-radius: 8px; font-size: 16px; font-weight: 700; text-decoration: none; }
  .cta:hover, .cta:focus-visible { background: var(--action-deep); outline: none; }
  .all-steps { margin-top: 30px; padding-top: 22px; border-top: 1px solid var(--line); }
  .all-steps > h2 { font-size: 20px; line-height: 1.4; margin: 0 0 6px; }
  .note { font-size: 13px; color: var(--muted); margin: 0 0 16px; }
  .node { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px 18px 20px; margin: 0 0 14px; scroll-margin-top: 16px; }
  .node.solution { border-color: var(--line-strong); }
  .node h3 { font-size: 17px; line-height: 1.5; margin: 0 0 10px; }
  .node > p { font-size: 14.5px; margin: 0 0 10px; }
  .node .help { font-size: 13px; color: var(--muted); background: rgba(181, 69, 27, 0.05); border-left: 3px solid var(--terracotta); padding: 9px 12px; border-radius: 0 6px 6px 0; }
  .node .warn { font-size: 13.5px; font-weight: 500; color: var(--terracotta-deep); background: rgba(181, 69, 27, 0.09); border-radius: 8px; padding: 11px 13px; }
  .node .text2 { color: var(--ink-soft); }
  ol.steps { margin: 4px 0 14px; padding: 0; list-style: none; counter-reset: step; }
  ol.steps li { counter-increment: step; position: relative; padding: 8px 0 8px 36px; border-bottom: 1px solid var(--line); font-size: 14.5px; line-height: 1.6; }
  ol.steps li:last-child { border-bottom: none; }
  ol.steps li::before { content: counter(step); position: absolute; left: 0; top: 9px; width: 24px; height: 24px; border-radius: 50%; background: var(--action); color: #fff; font-family: var(--mono); font-size: 12px; display: flex; align-items: center; justify-content: center; }
  code { font-family: var(--mono); font-size: 0.86em; background: var(--paper-2); padding: 1px 5px; border-radius: 4px; word-break: break-all; }
  .tools-box { margin: 14px 0 4px; padding: 14px 16px; background: var(--card); border: 1px solid var(--rule-soft); border-radius: 12px; }
  .tools-box h4 { font-family: var(--mono); font-size: 11px; font-weight: 500; letter-spacing: 0.08em; color: var(--muted); margin: 0 0 6px; }
  .tool-list { list-style: none; margin: 0; padding: 0; }
  .tool-list li { padding: 10px 0; border-top: 1px dashed var(--rule-soft); }
  .tool-list li:first-child { border-top: 0; padding-top: 4px; }
  .tool-link { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; color: var(--ink); text-decoration: none; font-size: 14px; font-weight: 600; line-height: 1.5; }
  .tool-link:hover .tool-name, .tool-link:focus-visible .tool-name { color: var(--terracotta-deep); text-decoration: underline; text-underline-offset: 3px; }
  .tool-link:focus-visible { outline: 3px solid var(--terracotta-deep); outline-offset: 3px; }
  .tool-link .lab { flex-shrink: 0; font-family: var(--mono); font-size: 10.5px; font-weight: 400; color: var(--muted); border: 1px solid var(--rule-soft); border-radius: 4px; padding: 0 5px; white-space: nowrap; }
  .tool-link .tool-name { min-width: 0; }
  .tool-link .tag { font-family: var(--mono); font-size: 10.5px; font-weight: 400; color: var(--muted); border: 1px solid var(--rule-soft); border-radius: 4px; padding: 1px 5px; white-space: nowrap; }
  .tool-reason { margin: 4px 0 0; font-size: 12.5px; color: var(--ink-soft); line-height: 1.7; }
  .deals-line { margin: 12px 0 0; font-size: 13px; }
  p.next-label { font-family: var(--mono); font-size: 11px; letter-spacing: 0.06em; color: var(--muted); margin: 14px 0 6px; }
  .next-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .next-list a { display: block; background: var(--card); border: 1px solid var(--line-strong); border-radius: 8px; padding: 10px 12px; font-size: 14px; text-decoration: none; }
  .next-list a:hover, .next-list a:focus-visible { border-color: var(--action); background: var(--action-tint); outline: none; }
  .ext-links { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 6px; font-size: 13.5px; }
  .related-tools, .other-trees { margin-top: 30px; padding-top: 22px; border-top: 1px solid var(--line); }
  .related-tools > h2, .other-trees > h2 { font-size: 18px; line-height: 1.4; margin: 0 0 12px; }
  .row-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .row-link { display: flex; align-items: center; gap: 12px; box-sizing: border-box; min-height: 44px; padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; color: var(--ink); text-decoration: none; }
  .row-link:hover { border-color: var(--line-strong); background: var(--action-tint); }
  .row-link:focus-visible { border-color: var(--action); outline: 3px solid var(--terracotta-deep); outline-offset: 3px; }
  .row-text { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .row-title { font-size: 14px; font-weight: 600; color: var(--ink); line-height: 1.5; word-break: auto-phrase; }
  .row-sub { font-size: 12px; color: var(--muted); line-height: 1.6; }
  .row-arrow { flex-shrink: 0; color: var(--muted); font-size: 16px; }
  @media (min-width: 720px) { .other-list { grid-template-columns: 1fr 1fr; } }
  .page-foot { margin-top: 36px; padding-top: 18px; border-top: 1px solid var(--line); display: grid; gap: 10px; font-size: 12px; color: var(--muted); }
  .page-foot a { color: var(--terracotta-deep); }
  .footer-meta { font-family: var(--mono); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin: 0; }
  @media (max-width: 480px) { .page { padding: 18px 14px 32px; } }
`;

// trees は TREES の全ツリー、treeKeys は fixit/app.json の treePages の順。
export function renderFixitTreePage({ key, tree, trees, treeKeys, catalog, appConfig }) {
  const base = catalog.site.baseUrl;
  const siteName = catalog.site.name;
  const canonical = `${base}fixit/${key}/`;
  // 「〜ない」「〜鳴る」で終わる困りごとの題に「ときの」をつなぎ、自然な見出しにする。
  const title = `${tree.title}ときの切り分け手順 | 直し方ナビ | ${siteName}`;
  const description = `${tree.sub}。直し方ナビの質問と分岐を、すべての手順まで1ページで確認できます。`;
  const startNode = tree.nodes[tree.start];
  const ogImage = appConfig.ogImage;
  const jsonLd = (value) => JSON.stringify(value, null, 2).replaceAll('<', '\\u003c');
  const webPage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: tree.title,
    url: canonical,
    description,
    inLanguage: 'ja',
    publisher: ORGANIZATION,
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '道具箱', item: base },
      { '@type': 'ListItem', position: 2, name: '直し方ナビ', item: `${base}fixit/` },
      { '@type': 'ListItem', position: 3, name: tree.title, item: canonical },
    ],
  };

  const order = nodeOrder(tree);
  const articles = order.map(id => renderNodeArticle(key, id, tree.nodes[id], catalog)).join('\n\n');
  const article = tree.article
    ? `<p class="article-link"><a href="${escapeHtml(httpsUrl(tree.article.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(tree.article.label)} ↗</a></p>`
    : '';
  const startHelp = startNode.help ? ` ${safeInline(startNode.help)}` : '';
  const moreSections = [
    relatedToolsSection(relatedToolsFor(key, appConfig, catalog)),
    otherTreesSection(key, treeKeys, trees),
  ].filter(Boolean).join('\n\n');
  const ogTitle = escapeHtml(title);
  const ogDescription = escapeHtml(description);

  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#f8f9fb" />
<meta name="description" content="${ogDescription}" />
<meta name="robots" content="index, follow" />
<link rel="canonical" href="${canonical}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="や印工務店 — YZRS WORK" />
<meta property="og:locale" content="ja_JP" />
<meta property="og:title" content="${ogTitle}" />
<meta property="og:description" content="${ogDescription}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:image" content="${escapeHtml(ogImage)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${ogTitle}" />
<meta name="twitter:description" content="${ogDescription}" />
<meta name="twitter:image" content="${escapeHtml(ogImage)}" />
<script type="application/ld+json">
${jsonLd(webPage)}
</script>
<script type="application/ld+json">
${jsonLd(breadcrumb)}
</script>
<script src="../../affiliate.js"></script>
<script async src="../../analytics.js"></script>
${renderAdsenseHead(catalog)}
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=DM+Mono:wght@400;500&family=EB+Garamond:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="../../shared/tokens.css" />
<link rel="stylesheet" href="../../shared/navigator.css" />
<link rel="stylesheet" href="../../shared/sitebar.css" />
<style>${PAGE_STYLE}</style>
</head>
<body>
${sitebarBlock()}
<main class="page yapps-navigator">
  <nav class="breadcrumb" aria-label="パンくず">
    <ol>
      <li><a href="/">道具箱</a></li>
      <li><a href="/fixit/">直し方ナビ</a></li>
      <li aria-current="page">${escapeHtml(tree.title)}</li>
    </ol>
  </nav>

  <header>
    <p class="kicker">切り分け ${escapeHtml(tree.num)}</p>
    <h1>${escapeHtml(tree.title)}</h1>
    <p class="lead"><span class="lead-sub">${escapeHtml(tree.sub)}</span>${startHelp}</p>
    ${article}
    <a class="cta" href="/fixit/#${escapeHtml(key)}">対話式で切り分ける →</a>
  </header>

  <section class="all-steps" aria-labelledby="all-steps-title">
    <h2 id="all-steps-title">切り分けの全手順</h2>
    <p class="note">対話式と同じ分岐を、質問と解決手順のすべてで並べています。選択肢の項目から次の項目へ移動できます。</p>

${articles}
  </section>

${moreSections}

  <footer class="page-foot">
    <p><a class="cta" href="/fixit/#${escapeHtml(key)}">対話式で切り分ける →</a></p>
    <p class="footer-meta">Amazonのアソシエイトとして、や印工務店は適格販売により収入を得ています。</p>
    <p class="footer-meta"><a href="/">道具箱トップ</a> ・ <a href="/fixit/">直し方ナビ</a> ・ <a href="/privacy/">プライバシーポリシー</a> ・ <a href="/about/">運営者について</a></p>
    <p class="footer-meta">© や印工務店 / yzrswork — 直し方ナビ</p>
  </footer>
</main>
</body>
</html>
`;
}

// fixit/app.json の treePages に列挙されたツールごとに、静的ページの生成内容を返す。
export function renderFixitTreePages({ catalog, appConfig, source }) {
  const keys = appConfig.treePages;
  if (!Array.isArray(keys) || keys.length === 0 || keys.some(key => typeof key !== 'string')) {
    throw new Error('fixit/app.json の treePages が不正');
  }
  const trees = extractFixitTrees(source, keys);
  // treeRelated は treePages にあるキーだけを持つ。綴りの違いで関連が黙って消えないようにする。
  for (const key of Object.keys(appConfig.treeRelated || {})) {
    if (!keys.includes(key)) throw new Error(`fixit/app.json の treeRelated に treePages にないキーがある: ${key}`);
  }
  return keys.map(key => ({
    key,
    dir: `fixit/${key}`,
    html: renderFixitTreePage({ key, tree: trees[key], trees, treeKeys: keys, catalog, appConfig }),
  }));
}
