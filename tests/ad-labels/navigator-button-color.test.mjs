import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = readFileSync(join(root, 'shared', 'navigator.css'), 'utf8');

// メモリ選びナビの「Amazonで詳細を見る」（.pick a、class なしのリンク）は、
// 素のリンクの規則（a:not([class])、強調色）とボタン型リンクの規則（白文字）に同じ詳細度で当たる。
// 素のリンクの規則が後ろにあると、青地に強調色の文字になって読めなくなる（2026-12-13 に本番で確認）。
test('ボタン型リンクの白文字が、素のリンクの強調色より後ろで決まる', () => {
  const plainLink = css.indexOf('.yapps-navigator a:not([class]) {');
  const buttonLink = css.indexOf('.yapps-navigator :is(.p-buy, .affiliate, .cc-accept, .cc-buy, .model-accept, .model-buy, .pick a) {');
  assert.ok(plainLink >= 0, '素のリンクの規則が見つからない');
  assert.ok(buttonLink >= 0, 'ボタン型リンクの規則が見つからない');
  assert.ok(plainLink < buttonLink, '素のリンクの規則がボタン型リンクの規則より後ろにある');
  const buttonBlock = css.slice(buttonLink, css.indexOf('}', buttonLink));
  assert.match(buttonBlock, /color:\s*#fff/);
});
