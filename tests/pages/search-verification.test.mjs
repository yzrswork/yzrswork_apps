import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Bing Webmaster Tools の所有権確認タグ（2026-12-13）。確認後も消さないこと（Bing の指示）。
const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

test('the root page keeps the Bing ownership tag inside <head>', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<meta name="msvalidate\.01" content="B3B757F46D254AC3CAD05D8B146BC48D" \/>/);
});
