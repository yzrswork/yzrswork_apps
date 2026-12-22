import {
  calculate555Astable,
  calculateBatteryRuntime,
  calculateLedResistor,
  calculateOhm,
  resistorBandsToValue,
  resistorValueToBands,
  RESISTOR_COLORS,
} from './calculations.js';

/* =========================================================
   Maker's Bench — Electronics Calculator
   Dependency-free, offline-capable, data stays on device.
   ========================================================= */

/* 有効数字p桁。小数点の後ろの0だけを落とす(12000 の 000 は落とさない) */
function sig(v, p) {
  const s = v.toPrecision(p);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}
/* ── Utility: format values with SI prefixes ─────────── */
function fmtOhm(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (v >= 1e6) return sig((v / 1e6), 4) + ' MΩ';
  if (v >= 1e3) return sig((v / 1e3), 4) + ' kΩ';
  return sig(v, 4) + ' Ω';
}
function fmtVolt(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.001) return sig((v * 1e6), 4) + ' µV';
  if (Math.abs(v) < 1) return sig((v * 1000), 4) + ' mV';
  return sig(v, 5) + ' V';
}
function fmtAmp(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.001) return sig((v * 1e6), 4) + ' µA';
  if (Math.abs(v) < 1) return sig((v * 1000), 4) + ' mA';
  return sig(v, 4) + ' A';
}
function fmtWatt(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.001) return sig((v * 1e6), 4) + ' µW';
  if (Math.abs(v) < 1) return sig((v * 1000), 4) + ' mW';
  return sig(v, 4) + ' W';
}
function fmtFreq(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (v >= 1e6) return sig((v / 1e6), 4) + ' MHz';
  if (v >= 1e3) return sig((v / 1e3), 4) + ' kHz';
  return sig(v, 4) + ' Hz';
}
function fmtTime(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (v < 1e-3) return sig((v * 1e6), 4) + ' µs';
  if (v < 1) return sig((v * 1e3), 4) + ' ms';
  return sig(v, 4) + ' s';
}
function fmtFarad(v) {
  if (v == null || isNaN(v) || !isFinite(v)) return '—';
  if (v < 1e-9) return sig((v * 1e12), 4) + ' pF';
  if (v < 1e-6) return sig((v * 1e9), 4) + ' nF';
  if (v < 1e-3) return sig((v * 1e6), 4) + ' µF';
  return sig(v, 4) + ' F';
}
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* 計算で出した値は有効数字3桁に丸める(部品の誤差のほうが大きい) */
const r3 = (v) => Number(v.toPrecision(3));
const $ = (id) => document.getElementById(id);
const val = (id) => { const v = $(id).value; return v === '' ? null : parseFloat(v); };

/* 開いた時点で例の答えを出す。集計と広告は、人が触ってから */
let touched = false;
function track(name) { if (touched && window.yzrsTrackResult) window.yzrsTrackResult(name, 'electronics'); }
function hideAmz(id) { $(id).style.display = 'none'; }

function answer(big, sub, fig, rows) {
  return '<div class="fig-out"><b class="big">' + escHtml(big) + '</b><p>' + escHtml(sub) + '</p></div>'
    + (fig ? '<div class="fig-stage">' + fig + '</div>' : '')
    + (rows && rows.length ? '<dl class="rows">' + rows.map((r) => '<div><dt>' + escHtml(r[0]) + '</dt><dd>' + escHtml(r[1]) + '</dd></div>').join('') + '</dl>' : '');
}
function problem(text) { return '<div class="fig-out warn"><p><b>' + escHtml(text) + '</b></p></div>'; }

/* ── Affiliate link helper ───────────────────────────── */
const AMAZON_ITEM_KEYS = Object.freeze({
  'led-amz': 'bench-led-parts',
  'color-amz': 'bench-color-code-resistor',
  'vdiv-amz': 'bench-voltage-divider',
  't555-amz': 'bench-ne555',
  'bat-amz': 'bench-aa-rechargeable'
});
function amazonLink(keyword) {
  return window.yzrsAffiliate.searchUrl(keyword);
}
function showAmzLink(elId, keyword) {
  const el = document.getElementById(elId);
  if (!el || !touched) return; // 触る前に広告の行き先を出さない
  el.href = amazonLink(keyword);
  el.setAttribute('data-track-label', keyword);
  const itemKey = AMAZON_ITEM_KEYS[elId];
  if (itemKey) el.setAttribute('data-item-key', itemKey);
  el.style.display = 'inline-flex';
}

/* ── 図の部品 ─────────────────────────────────────────── */
const INK = '#1b2530', WIRE = '#5d6b78', ACC = '#b5451b';
const t = (x, y, s, o = {}) => '<text x="' + x + '" y="' + y + '" font-size="' + (o.size || 13) + '" font-weight="' + (o.w || 500) + '" fill="' + (o.fill || INK) + '" text-anchor="' + (o.a || 'middle') + '">' + escHtml(s) + '</text>';
const line = (d) => '<path d="' + d + '" fill="none" stroke="' + WIRE + '" stroke-width="2.5" stroke-linejoin="round"/>';
const svg = (h, label, body) => '<svg viewBox="0 0 320 ' + h + '" role="img" aria-label="' + escHtml(label) + '">' + body + '</svg>';
/* 本物の見た目の抵抗。帯の色は計算結果のまま */
function resistor(cx, cy, w, bands, vertical) {
  const h = w * 0.32, at = bands.length === 5 ? [0.16, 0.29, 0.42, 0.55, 0.82] : [0.17, 0.33, 0.49, 0.81];
  const inner = '<rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="' + h * 0.36 + '" fill="#e8d6b0" stroke="#8a7a58" stroke-width="1.2"/>'
    + bands.map((b, i) => '<rect x="' + (-w / 2 + w * at[i] - w * 0.04) + '" y="' + (-h / 2 + 0.8) + '" width="' + w * 0.08 + '" height="' + (h - 1.6) + '" fill="' + RESISTOR_COLORS[b].hex + '" stroke="#0003" stroke-width=".6"/>').join('');
  return '<g transform="translate(' + cx + ' ' + cy + ')' + (vertical ? ' rotate(90)' : '') + '">' + inner + '</g>';
}
const PLAIN = ['brown', 'black', 'red', 'gold'];
function bandsOf(ohms) { const r = resistorValueToBands(ohms, 5, 4); return r.status === 'ok' ? r.bands : PLAIN; }
const battery = (x, y, label) => line('M' + x + ' ' + (y - 8) + ' V' + (y - 40) + ' M' + x + ' ' + (y + 8) + ' V' + (y + 40)) + '<rect x="' + (x - 20) + '" y="' + (y - 8) + '" width="40" height="4" fill="' + ACC + '"/><rect x="' + (x - 11) + '" y="' + (y + 4) + '" width="22" height="5" fill="#3a4652"/>' + t(x - 26, y - 10, '+', { size: 15, w: 700, fill: ACC }) + t(x - 26, y + 20, '−', { size: 15, w: 700 }) + t(x + 28, y + 5, label, { a: 'start', w: 700 });

/* =========================================================
   1. オームの法則
   ========================================================= */
let ohmOrder = ['ohm-R', 'ohm-V'];
const OHM_IDS = ['ohm-V', 'ohm-I', 'ohm-R', 'ohm-P'];
OHM_IDS.forEach((id) => $(id).addEventListener('input', () => {
  // 使うのは最後に入れた2つ。正しい3つ目が入ったときだけ、いちばん古い欄を空にする(0や空欄では、ほかの欄を消さない)
  ohmOrder = ohmOrder.filter((x) => x !== id && $(x).value !== '');
  if (val(id) > 0 && Number.isFinite(val(id))) {
    ohmOrder.unshift(id);
    // ほかの欄に残った0や負の数は、正しい値を入れた時点で空にする
    OHM_IDS.forEach((x) => { if (!ohmOrder.includes(x)) $(x).value = ''; });
  }
  ohmOrder.splice(2).forEach((x) => { $(x).value = ''; });
  calcOhm();
}));
function calcOhm() {
  const mA = val('ohm-I'), c = calculateOhm({ V: val('ohm-V'), I: mA === null ? null : mA / 1000, R: val('ohm-R'), P: val('ohm-P') });
  OHM_IDS.forEach((id) => { $(id).placeholder = ''; });
  if (OHM_IDS.some((id) => $(id).value !== '' && !(val(id) > 0))) { $('ohm-result').innerHTML = problem('0より大きい数字を入れてください。'); return; }
  if (c.status === 'incomplete') { $('ohm-result').innerHTML = '<p class="fig-note">2つ入れると、残りが出ます。</p>'; return; }
  if (c.status === 'error') { $('ohm-result').innerHTML = problem(c.error === 'out-of-range' ? '計算できる範囲を超えています。値を確かめてください。' : '0より大きい数字を入れてください。'); return; }
  const given = OHM_IDS.filter((id) => $(id).value !== ''), s = Object.fromEntries(Object.entries(c.values).map(([k, v]) => [k, given.includes('ohm-' + k) ? v : r3(v)])), shown = { 'ohm-V': s.V, 'ohm-I': s.I * 1000, 'ohm-R': s.R, 'ohm-P': s.P };
  OHM_IDS.forEach((id) => { if ($(id).value === '') $(id).placeholder = sig(shown[id], 4); });
  const name = { 'ohm-V': ['電圧', fmtVolt(s.V)], 'ohm-I': ['電流', fmtAmp(s.I)], 'ohm-R': ['抵抗', fmtOhm(s.R)], 'ohm-P': ['電力', fmtWatt(s.P)] };
  const open = OHM_IDS.filter((id) => $(id).value === '');
  $('ohm-result').innerHTML = answer(open.map((id) => name[id].join(' ')).join('、'), OHM_IDS.filter((id) => !open.includes(id)).map((id) => name[id].join(' ')).join('、') + ' のとき。',
    svg(150, '電池と抵抗をつないだ回路', line('M60 35 V25 H250 V45 M250 105 V125 H60 V115') + battery(60, 75, fmtVolt(s.V)) + resistor(250, 75, 62, bandsOf(s.R), true) + t(236, 72, fmtOhm(s.R), { a: 'end', w: 700 }) + t(236, 90, fmtWatt(s.P) + ' の熱', { a: 'end', size: 12, fill: WIRE }) + '<path d="M130 25 h34 m-9 -6 l9 6 l-9 6" fill="none" stroke="' + ACC + '" stroke-width="2.5"/>' + t(147, 14, fmtAmp(s.I), { w: 700, fill: '#9a3a16' })));
  track('ohm');
}

/* =========================================================
   2. LEDの抵抗   R = (Vs - Vf) / If
   ========================================================= */
['led-Vs', 'led-Vf', 'led-If'].forEach((id) => $(id).addEventListener('input', calcLed));
function calcLed() {
  const Vs = val('led-Vs'), Vf = val('led-Vf'), c = calculateLedResistor(Vs, Vf, val('led-If')), el = $('led-result');
  if (c.status !== 'ok') {
    hideAmz('led-amz');
    el.innerHTML = c.status === 'incomplete' ? '<p class="fig-note">3つとも入れると、答えが出ます。</p>' : problem(
      c.error === 'supply-not-above-forward-voltage' ? '電源の電圧が足りません。LEDの電圧より高い電源が要ります。'
        : c.error === 'out-of-range' ? '計算できる範囲を超えています。値を確かめてください。' : '0より大きい数字を入れてください。');
    return;
  }
  if (c.recommendedOhms === null) { hideAmz('led-amz'); el.innerHTML = problem('必要な抵抗は ' + fmtOhm(c.requiredOhms) + '。E12系列の対応範囲に、目標の電流以下になる値がありません。'); return; }
  const I = r3((Vs - Vf) / c.recommendedOhms), blue = Vf >= 2.7, body = blue ? '#a9c8ec' : '#ee9a86';
  const watt = c.powerRatingW === null ? '5Wを超える定格が必要' : c.powerRatingW + ' W以上';
  const fig = svg(176, '電源のプラスから抵抗、LEDの長い足の順につなぐ図',
    line('M52 58 V30 H250 V62 M250 122 V150 H52 V118') + battery(52, 88, fmtVolt(Vs)) + resistor(150, 30, 92, bandsOf(c.recommendedOhms)) + t(150, 64, fmtOhm(c.recommendedOhms), { w: 700, size: 15 })
    + '<path d="M250 62 V84 M238 96 h0" stroke="' + WIRE + '" stroke-width="2.5"/><path d="M236 104 V86 a14 14 0 0 1 28 0 V104 Z" fill="' + body + '" stroke="' + INK + '" stroke-width="1.5"/><rect x="232" y="102" width="36" height="6" rx="2" fill="' + body + '" stroke="' + INK + '" stroke-width="1.5"/><path d="M276 80 l10 -7 M278 91 h12" stroke="' + ACC + '" stroke-width="2" stroke-linecap="round"/><path d="M250 108 V124" stroke="' + WIRE + '" stroke-width="2.5"/>'
    + t(228, 82, '長い足 +', { a: 'end', size: 12, fill: '#9a3a16', w: 700 }) + t(242, 124, '短い足 −', { a: 'end', size: 12 }) + t(150, 168, '流れる電流 約' + fmtAmp(I), { size: 12.5, fill: WIRE }));
  el.innerHTML = answer(fmtOhm(c.recommendedOhms) + ' の抵抗を使う', '計算では ' + fmtOhm(r3(c.requiredOhms)) + '。電流が目標を超えない側の、売っている値です。入力した値での概算。', fig,
    [['流れる電流', '約' + fmtAmp(I)], ['抵抗で熱になる電力', fmtWatt(r3(c.resistorPowerW))], ['抵抗の定格', watt]]);
  if (c.powerRatingW === null) el.insertAdjacentHTML('beforeend', problem('抵抗がかなり熱くなります。電源の電圧か電流を下げるか、専用のLEDドライバーを検討してください。'));
  if (Vs - Vf < 0.5) el.insertAdjacentHTML('beforeend', problem('電源とLEDの電圧の差が小さく、明るさが安定しません。5Vなど、もう少し高い電源が向いています。'));
  track('led_resistor');
  showAmzLink('led-amz', 'LED 5mm 詰め合わせ');
}

/* =========================================================
   3. 抵抗のカラーコード(4本、5本、両方向)
   ========================================================= */
const COLOR_JP = { black: '黒', brown: '茶', red: '赤', orange: '橙', yellow: '黄', green: '緑', blue: '青', violet: '紫', gray: '灰', white: '白', gold: '金', silver: '銀' };
const NAMES = Object.keys(RESISTOR_COLORS);
let ccNote = '', ccMode = 'c2v', ccBands = 4, ccPick = ['yellow', 'violet', 'red', 'gold'];
const bigResistor = (bands) => svg(96, bands.map((b) => COLOR_JP[b]).join('、') + 'の帯がある抵抗', line('M8 38 H70 M250 38 H312') + resistor(160, 38, 196, bands)
  + bands.map((b, i) => t(62 + 196 * (bands.length === 5 ? [0.16, 0.29, 0.42, 0.55, 0.82] : [0.17, 0.33, 0.49, 0.81])[i], 88, COLOR_JP[b], { w: 700 })).join(''));

function drawColor() {
  $('cc-c2v-panel').hidden = ccMode !== 'c2v'; $('cc-v2c-panel').hidden = ccMode !== 'v2c';
  $('cc-mode-c2v').setAttribute('aria-pressed', String(ccMode === 'c2v')); $('cc-mode-v2c').setAttribute('aria-pressed', String(ccMode === 'v2c'));
  $('cc-bands-4').setAttribute('aria-pressed', String(ccBands === 4)); $('cc-bands-5').setAttribute('aria-pressed', String(ccBands === 5));
  if (ccMode === 'v2c') return calcV2C();
  const labels = ccBands === 4 ? ['1本目', '2本目', '3本目', '4本目'] : ['1本目', '2本目', '3本目', '4本目', '5本目'];
  $('cc-selects').innerHTML = labels.map((label, i) => {
    const key = i === ccBands - 1 ? 't' : i === ccBands - 2 ? 'm' : 'd';
    return '<div class="field"><label for="cc-s-' + i + '">' + label + '</label><select id="cc-s-' + i + '" data-band="' + i + '">' + NAMES.filter((c) => RESISTOR_COLORS[c][key] !== null).map((c) => '<option value="' + c + '"' + (c === ccPick[i] ? ' selected' : '') + '>' + COLOR_JP[c] + '</option>').join('') + '</select></div>';
  }).join('');
  calcC2V();
}
function calcC2V() {
  ccPick.forEach((c, i) => $('cc-s-' + i).style.setProperty('--band', RESISTOR_COLORS[c].hex));
  const c = resistorBandsToValue(ccPick, ccBands), el = $('cc-c2v-result');
  if (c.status !== 'ok') { hideAmz('color-amz'); el.innerHTML = problem('帯の色を選び直してください。'); return; }
  el.innerHTML = answer(fmtOhm(c.resistanceOhms), '誤差 ±' + c.tolerancePercent + '%。' + fmtOhm(c.minimumOhms) + ' から ' + fmtOhm(c.maximumOhms) + ' の間。' + ccNote, bigResistor(ccPick));
  track('color_code'); showAmzLink('color-amz', 'カーボン抵抗 1/4W セット');
}
function calcV2C() {
  const v = val('cc-val'), tol = parseFloat($('cc-tol').value), el = $('cc-v2c-result');
  if (v === null || v <= 0) { hideAmz('color-amz'); el.innerHTML = '<p class="fig-note">抵抗値を入れると、色が出ます。</p>'; return; }
  const c = resistorValueToBands(v, tol, ccBands);
  if (c.status !== 'ok') { hideAmz('color-amz'); el.innerHTML = problem(c.error === 'outside-significant-digit-range' ? (ccBands === 4 ? '4本の帯で表せるのは、頭の2桁まで。5本に切り替えてください。' : '5本の帯で表せるのは、頭の3桁までです。') : 'この値は、色の帯では表せません。'); return; }
  const shown = resistorBandsToValue(c.bands, ccBands).resistanceOhms, same = Math.abs(shown - v) <= v * 1e-9;
  el.innerHTML = answer(c.bands.map((b) => COLOR_JP[b]).join('、'), (same ? '' : fmtOhm(v) + ' は' + ccBands + '本の帯では表せないので、近い ') + fmtOhm(shown) + ' の色です。誤差 ±' + tol + '%。', bigResistor(c.bands));
  track('color_code'); showAmzLink('color-amz', 'カーボン抵抗 1/4W セット');
}
$('cc-mode-c2v').addEventListener('click', () => { ccMode = 'c2v'; drawColor(); });
$('cc-mode-v2c').addEventListener('click', () => { ccMode = 'v2c'; drawColor(); });
[4, 5].forEach((k) => $('cc-bands-' + k).addEventListener('click', () => {
  // 4本と5本で同じ抵抗値になるように帯を置き換える。表せない値なら例に戻す
  if (k !== ccBands) {
    const now = resistorBandsToValue(ccPick, ccBands), next = now.status === 'ok' ? resistorValueToBands(now.resistanceOhms, k === 5 ? 1 : 5, k) : now;
    const after = next.status === 'ok' ? resistorBandsToValue(next.bands, k) : next;
    ccNote = after.status !== 'ok' ? ' ' + k + '本では表せない値なので、例に戻しました。' : ' 誤差の帯は' + COLOR_JP[next.bands[k - 1]] + 'に変えました。' + (Math.abs(after.resistanceOhms - now.resistanceOhms) > now.resistanceOhms * 1e-9 ? '値も、表せる近い値に変えました。' : '');
    ccPick = next.status === 'ok' ? next.bands.slice() : k === 5 ? ['yellow', 'violet', 'black', 'brown', 'brown'] : ['yellow', 'violet', 'red', 'gold'];
  }
  ccBands = k; drawColor();
}));
$('cc-selects').addEventListener('change', (e) => { ccPick[+e.target.dataset.band] = e.target.value; ccNote = ''; calcC2V(); });
$('cc-val').addEventListener('input', calcV2C);
$('cc-tol').addEventListener('change', calcV2C);

/* =========================================================
   4. 分圧   Vout = Vin * R2 / (R1 + R2)
   ========================================================= */
['vd-Vin', 'vd-R1', 'vd-R2'].forEach((id) => $(id).addEventListener('input', calcVdiv));
function calcVdiv() {
  const Vin = val('vd-Vin'), R1 = val('vd-R1'), R2 = val('vd-R2'), el = $('vdiv-result');
  if (Vin === null || R1 === null || R2 === null) { hideAmz('vdiv-amz'); el.innerHTML = '<p class="fig-note">3つとも入れると、答えが出ます。</p>'; return; }
  if (!(Vin > 0 && R1 > 0 && R2 > 0)) { hideAmz('vdiv-amz'); el.innerHTML = problem('0より大きい数字を入れてください。'); return; }
  const Vout = r3(Vin * R2 / (R1 + R2)), I = r3(Vin / (R1 + R2));
  if (![Vout, I].every(Number.isFinite)) { hideAmz('vdiv-amz'); el.innerHTML = problem('計算できる範囲を超えています。値を確かめてください。'); return; }
  el.innerHTML = answer('出力は ' + fmtVolt(Vout), fmtVolt(Vin) + ' が ' + sig(R2 / (R1 + R2) * 100, 3) + '% になります。信号や測定用で、電源には使えません。',
    svg(222, '入力からR1、出力、R2、GNDの順につないだ図', line('M120 22 V198 M120 110 H214') + '<circle cx="120" cy="16" r="6" fill="' + ACC + '"/>' + t(108, 21, '入力', { a: 'end', size: 12 }) + t(134, 21, fmtVolt(Vin), { a: 'start', w: 700 })
      + resistor(120, 64, 62, bandsOf(R1), true) + t(102, 69, 'R1 ' + fmtOhm(R1), { a: 'end', w: 700 }) + '<circle cx="120" cy="110" r="5" fill="' + INK + '"/><circle cx="220" cy="110" r="6" fill="' + ACC + '"/>' + t(220, 94, '出力', { size: 12 }) + t(220, 138, fmtVolt(Vout), { w: 700, size: 18, fill: '#9a3a16' })
      + resistor(120, 156, 62, bandsOf(R2), true) + t(102, 161, 'R2 ' + fmtOhm(R2), { a: 'end', w: 700 }) + '<path d="M104 198 h32 M110 204 h20 M116 210 h8" stroke="' + INK + '" stroke-width="2.5"/>' + t(146, 208, 'GND', { a: 'start', size: 12 })),
    [['抵抗に流れ続ける電流', fmtAmp(I)]]);
  track('voltage_divider'); showAmzLink('vdiv-amz', 'カーボン抵抗 1/4W セット');
}

/* =========================================================
   5. 555タイマー(アスタブル)
   ========================================================= */
['t555-R1', 't555-R2', 't555-C'].forEach((id) => $(id).addEventListener('input', calc555));
function calc555() {
  const R1 = val('t555-R1'), R2 = val('t555-R2'), C = val('t555-C'), el = $('t555-result');
  if (R1 === null || R2 === null || C === null) { hideAmz('t555-amz'); el.innerHTML = '<p class="fig-note">3つとも入れると、答えが出ます。</p>'; return; }
  if (R1 > 0 && R1 < 1000) { hideAmz('t555-amz'); el.innerHTML = problem('R1は1kΩ以上にしてください。小さすぎると、7番ピンに大きな電流が流れてICや抵抗が壊れることがあります。'); return; }
  const c = R1 > 0 && R2 > 0 && C > 0 ? calculate555Astable(R1, R2, C) : null;
  if (!c || c.status !== 'ok') { hideAmz('t555-amz'); el.innerHTML = problem(c ? '計算できる範囲を超えています。値を確かめてください。' : '0より大きい数字を入れてください。'); return; }
  const on = r3(c.periodSeconds * c.dutyCycle), off = r3(c.periodSeconds * (1 - c.dutyCycle)), w = 140, hi = w * c.dutyCycle;
  let d = 'M14 88'; for (let i = 0; i < 2; i++) d += ' V36 h' + hi.toFixed(1) + ' V88 h' + (w - hi).toFixed(1); d += ' V36 h12';
  el.innerHTML = answer(c.frequencyHz < 20 ? '1秒に ' + sig(c.frequencyHz, 3) + ' 回' : fmtFreq(r3(c.frequencyHz)), '出力が、' + fmtTime(on) + ' オン、' + fmtTime(off) + ' オフをくり返します。',
    svg(126, 'オンとオフをくり返す出力の波形', '<path d="' + d + '" fill="none" stroke="' + ACC + '" stroke-width="3" stroke-linejoin="round"/>' + t(14 + hi / 2, 27, 'オン ' + fmtTime(on), { w: 700, size: 12.5, a: hi < 80 ? 'start' : 'middle' }) + t(14 + hi + (w - hi) / 2, 106, 'オフ ' + fmtTime(off), { size: 12.5 }) + '<path d="M154 116 h' + w + ' m-6 -4 l6 4 l-6 4 M160 112 l-6 4 l6 4" fill="none" stroke="' + WIRE + '" stroke-width="1.5"/>' + t(224, 106, '1回 ' + fmtTime(r3(c.periodSeconds)), { size: 12.5, fill: WIRE })),
    [['周波数', fmtFreq(r3(c.frequencyHz))], ['オンの割合', sig(c.dutyCycle * 100, 3) + '%'], ['コンデンサ', fmtFarad(c.capacitanceF)]]);
  track('timer_555'); showAmzLink('t555-amz', 'NE555 タイマーIC');
}

/* =========================================================
   6. 電池の時間
   ========================================================= */
['bat-cap', 'bat-cur'].forEach((id) => $(id).addEventListener('input', calcBat));
function calcBat() {
  const cap = val('bat-cap'), cur = val('bat-cur'), el = $('bat-result');
  if (cap === null || cur === null) { hideAmz('bat-amz'); el.innerHTML = '<p class="fig-note">2つとも入れると、答えが出ます。</p>'; return; }
  const c = cap > 0 && cur > 0 ? calculateBatteryRuntime(cap, cur) : null;
  if (!c || c.status !== 'ok') { hideAmz('bat-amz'); el.innerHTML = problem(c ? '計算できる範囲を超えています。値を確かめてください。' : '0より大きい数字を入れてください。'); return; }
  const h = c.totalMinutes / 60, days = Math.floor(c.totalMinutes / 1440), H = Math.floor(c.totalMinutes % 1440 / 60), M = c.totalMinutes % 60;
  const text = days >= 3 ? '約' + days + '日' + (H && days < 30 ? 'と' + H + '時間' : '') : Math.floor(h) ? Math.floor(h) + '時間' + (M ? M + '分' : '') : M + '分';
  const marks = [[1, '1時間'], [24, '1日'], [168, '1週間'], [720, '1か月']], X = (q) => 24 + 272 * Math.min(1, Math.max(0, Math.log10(q / 0.25) / Math.log10(2880 / 0.25)));
  el.innerHTML = answer(text, '理論上の最長です。実際はこれより短くなります。',
    svg(74, '時間の目盛り。' + text, '<rect x="24" y="24" width="272" height="16" rx="8" fill="#e3e7ec"/><rect x="24" y="24" width="' + Math.max(8, X(h) - 24).toFixed(1) + '" height="16" rx="8" fill="' + ACC + '"/>' + marks.map((q) => '<path d="M' + X(q[0]).toFixed(1) + ' 20 V44" stroke="' + INK + '" stroke-width="1.5"/>' + t(X(q[0]).toFixed(1), 60, q[1], { size: 12 })).join('')));
  track('battery_runtime'); showAmzLink('bat-amz', '単3 充電池');
}

/* =========================================================
   7. 4k7、1M5、100n などの読み方
   ========================================================= */
$('eng-input').addEventListener('input', calcEng);
const PREFIX = [['M', 'メガ', '100万倍', 1e6], ['k', 'キロ', '1000倍', 1e3], ['R', 'なし', 'そのまま', 1], ['m', 'ミリ', '1000分の1', 1e-3], ['µ、u', 'マイクロ', '100万分の1', 1e-6], ['n', 'ナノ', '10億分の1', 1e-9], ['p', 'ピコ', '1兆分の1', 1e-12]];
function calcEng() {
  const raw = $('eng-input').value.trim(), el = $('eng-result');
  if (!raw) { el.innerHTML = '<p class="fig-note">4k7、1M5、100n のように入れます。</p>'; return; }
  const v = parseEng(raw);
  if (v === null || !Number.isFinite(v)) { el.innerHTML = problem('読めない書き方です。例: 4k7、1M5、4u7、100n、2p2、100R'); return; }
  const s = raw.replace(/µ/g, 'u').replace(/\s+/g, '');
  const kind = /(?:hz|h|z)$/i.test(s) ? 'f' : /[pnuf]/i.test(s) && !/[rk]/i.test(s) ? 'c' : 'r';
  const plain = (x) => x.toLocaleString('ja-JP', { maximumSignificantDigits: 6 });
  const big = kind === 'c' ? fmtFarad(v) : kind === 'f' ? fmtFreq(v) : fmtOhm(v);
  const sub = kind === 'c' ? plain(v * 1e12) + ' pF = ' + plain(v * 1e9) + ' nF = ' + plain(v * 1e6) + ' µF' : plain(v) + (kind === 'f' ? ' Hz' : ' Ω') + '。部品表では ' + toEngNotation(v) + ' とも書きます。';
  const letter = (s.match(/meg/i) ? 'M' : (s.replace(/(?:hz|h|z)$/i, '').match(/[a-z]/i) || ['R'])[0]);
  const on = (p) => p[0] === 'M' ? letter === 'M' : p[0] === 'm' ? letter === 'm' : p[0] === 'µ、u' ? /u/i.test(letter) : p[0].toLowerCase() === letter.toLowerCase();
  el.innerHTML = answer(raw + ' = ' + big, sub) + '<div class="fig-stage"><table class="pt" style="margin:0"><tbody>' + PREFIX.map((p) => '<tr' + (on(p) ? ' class="on"' : '') + '><th>' + p[0] + '</th><td>' + p[1] + '</td><td>' + p[2] + '</td></tr>').join('') + '</tbody></table></div>';
  track('engineering_notation');
}
function parseEng(s) {
  // M（mega）とm（milli）は大文字・小文字を区別する。
  const normalized = s.trim().replace(/µ/g, 'u').replace(/\s+/g, '');
  // 部品表記の小数点置換: 4k7, 1M5, 4u7, 2p2, 100R。
  // 従来どおり周波数の Hz / H / Z 接尾辞も受け付ける。
  const match = normalized.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))((?:[Mm][Ee][Gg])|[RrKkMmUuNnPpFfGgTt]?)(\d*)(?:Hz|HZ|hz|h|H|z|Z)?$/);
  if (!match) return null;

  const [, integerPart, prefix, fractionalPart] = match;
  if (fractionalPart && (!prefix || integerPart.includes('.'))) return null;

  const factors = {
    '': 1,
    R: 1, r: 1,
    K: 1e3, k: 1e3,
    M: 1e6,
    meg: 1e6,
    m: 1e-3,
    U: 1e-6, u: 1e-6,
    N: 1e-9, n: 1e-9,
    P: 1e-12, p: 1e-12,
    F: 1e-15, f: 1e-15,
    G: 1e9, g: 1e9,
    T: 1e12, t: 1e12,
  };
  const significand = Number(fractionalPart ? `${integerPart}.${fractionalPart}` : integerPart);
  const factor = factors[prefix.toLowerCase() === 'meg' ? 'meg' : prefix];
  return Number.isFinite(significand) && factor !== undefined ? significand * factor : null;
}

function toEngNotation(v) {
  if (v == null || isNaN(v)) return '—';
  const abs = Math.abs(v);
  const prefixes = [
    [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'],
    [1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']
  ];
  for (const [factor, label] of prefixes) {
    if (abs >= factor) {
      const val = v / factor;
      const s = sig(val, 3);
      return s + label;
    }
  }
  return v.toExponential(3);
}

/* =========================================================
   計算の切り替え、よく使う値のボタン
   ========================================================= */
const CALC = { led: calcLed, color: drawColor, vdiv: calcVdiv, ohm: calcOhm, bat: calcBat, 555: calc555, eng: calcEng };
const picks = Array.from(document.querySelectorAll('[data-tool]')), sets = Array.from(document.querySelectorAll('[data-set]'));
const pairs = (b) => b.dataset.set.split(',').map((s) => s.split('='));
function syncSets() {
  sets.forEach((b) => b.setAttribute('aria-pressed', String(pairs(b).every(([id, v]) => id === 'eng-input' ? $(id).value === v : val(id) === parseFloat(v)))));
}
function show(id) {
  picks.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === id)));
  Object.keys(CALC).forEach((k) => { $('tool-' + k).hidden = k !== id; });
}
const fromHash = () => { const id = location.hash.replace('#tool-', ''); return Object.hasOwn(CALC, id) ? id : null; };
picks.forEach((b) => b.addEventListener('click', () => { show(b.dataset.tool); history.replaceState(null, '', '#tool-' + b.dataset.tool); }));
sets.forEach((b) => b.addEventListener('click', () => {
  touched = true;
  pairs(b).forEach(([id, v]) => { $(id).value = v; });
  $(pairs(b)[0][0]).dispatchEvent(new Event('input', { bubbles: true }));
}));
['input', 'change'].forEach((type) => document.addEventListener(type, () => { touched = true; }, true));
$('tool-color').addEventListener('click', (e) => { if (e.target.closest('.fig-btn')) touched = true; }, true);
document.addEventListener('input', syncSets);
addEventListener('hashchange', () => { const id = fromHash(); if (id) { show(id); $('tool-' + id).scrollIntoView(); } });

Object.values(CALC).forEach((f) => f());
syncSets();
show(fromHash() || 'led');
if (fromHash()) $('tool-' + fromHash()).scrollIntoView();

/* =========================================================
   Service Worker Registration
   ========================================================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('./sw.js')
      .catch(function(err) { console.warn('SW registration failed:', err); });
  });
}
