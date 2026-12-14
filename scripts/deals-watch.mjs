// DEALS の価格の見張り（.github/workflows/deals-watch.yml から週1回）。
// 公開 GET /v1/offers を、ページと同じ Origin で読み、価格が出ている商品の数を数える。
// MIN_FRESH を下回るか、読めなかったら失敗（終了コード 1）にする。
import { appendFileSync } from 'node:fs';
import { commerceConfig } from '../shared/commerce-config.js';

const { endpoint, canonical } = commerceConfig.config;
const origin = new URL(canonical).origin;
const minFresh = Number(process.env.MIN_FRESH ?? 8);
const expected = Object.values(commerceConfig.products)
  .filter((p) => p.enabled && (p.displayOn ?? []).includes('deals')).length;

function report(lines, ok) {
  const text = lines.join('\n');
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  if (!ok) process.exitCode = 1;
}

let payload;
try {
  const res = await fetch(endpoint, { headers: { Origin: origin }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  payload = await res.json();
} catch (e) {
  report([`DEALS の価格: 読めなかった（${e.message}）`, `場所: ${endpoint}`], false);
  process.exit();
}

const items = Object.values(payload.items ?? {});
const fresh = items.filter((i) => i.status === 'fresh' && Number.isFinite(i.offer?.price)).length;
const counts = items.reduce((a, i) => ({ ...a, [i.status]: (a[i.status] ?? 0) + 1 }), {});
const checkedAt = new Date(payload.serverNow ?? Date.now()).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
const ok = payload.status === 'ok' && fresh >= minFresh;
report([
  `DEALS の価格: ${ok ? '異常なし' : '異常'}`,
  `価格が出ている商品: ${fresh} / ${expected}（下限 ${minFresh}）`,
  `状態の内訳: ${JSON.stringify(counts)}、全体の status: ${payload.status}`,
  `確かめた時刻: ${checkedAt} JST`,
], ok);
