import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const pin = read('pinout/index.html'), handa = read('handa/index.html'), bench = read('bench/index.html'), benchJs = read('bench/main.js');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const run = (code, names) => JSON.parse(vm.runInNewContext(`${code}\nJSON.stringify({ ${names} })`, {}));

const { BOARDS, USES } = run(between(pin, 'const G = (n)', 'const ESP32_DEFAULTS'), 'BOARDS, USES');
const pins = (b) => [...BOARDS[b].left, ...BOARDS[b].right].filter((p) => p !== 'gap');
const lit = (b, use) => pins(b).filter((p) => p[4].split(' ').includes(use)).map((p) => p[1]).sort().join(' ');
const names = (list) => list.map((p) => (p === 'gap' ? '|' : p[1] || 'NC')).join(' ');

// 並びの正: Raspberry Pi公式の40ピン、Arduino A000066データシート9ページ、Espressif ESP32-DevKitC V4のJ2とJ3
test('Raspberry Piの40ピンが物理番号の順に並び、GPIO番号が公式と合う', () => {
  assert.equal(BOARDS.rpi.left.map((p) => p[0]).join(), Array.from({ length: 20 }, (_, i) => i * 2 + 1).join());
  assert.equal(BOARDS.rpi.right.map((p) => p[0]).join(), Array.from({ length: 20 }, (_, i) => i * 2 + 2).join());
  assert.equal(names(BOARDS.rpi.left), '3.3V GPIO2 GPIO3 GPIO4 GND GPIO17 GPIO27 GPIO22 3.3V GPIO10 GPIO9 GPIO11 GND GPIO0 GPIO5 GPIO6 GPIO13 GPIO19 GPIO26 GND');
  assert.equal(names(BOARDS.rpi.right), '5V 5V GND GPIO14 GPIO15 GPIO18 GND GPIO23 GPIO24 GND GPIO25 GPIO8 GPIO7 GPIO1 GND GPIO12 GND GPIO16 GPIO20 GPIO21');
});
test('Uno R3の並びがデータシートと合う', () => {
  assert.equal(names(BOARDS.uno.left), 'NC IOREF RESET 3.3V 5V GND GND VIN | A0 A1 A2 A3 A4 A5');
  assert.equal(names(BOARDS.uno.right), 'SCL SDA AREF GND D13 D12 D11 D10 D9 D8 | D7 D6 D5 D4 D3 D2 D1 D0');
});
test('ESP32-DevKitC V4の並びがJ2、J3と合う', () => {
  assert.equal(names(BOARDS.esp32.left), '3.3V EN GPIO36 GPIO39 GPIO34 GPIO35 GPIO32 GPIO33 GPIO25 GPIO26 GPIO27 GPIO14 GPIO12 GND GPIO13 GPIO9 GPIO10 GPIO11 5V');
  assert.equal(names(BOARDS.esp32.right), 'GND GPIO23 GPIO22 GPIO1 GPIO3 GPIO21 GND GPIO19 GPIO18 GPIO5 GPIO17 GPIO16 GPIO4 GPIO0 GPIO2 GPIO15 GPIO8 GPIO7 GPIO6');
});
test('用途ごとに光るピンが正しい', () => {
  assert.equal(lit('rpi', 'i2c'), 'GPIO2 GPIO3'); assert.equal(lit('rpi', 'pwm'), 'GPIO12 GPIO13 GPIO18 GPIO19'); assert.equal(lit('rpi', 'adc'), '');
  assert.equal(lit('uno', 'pwm'), 'D10 D11 D3 D5 D6 D9'); assert.equal(lit('uno', 'adc'), 'A0 A1 A2 A3 A4 A5'); assert.equal(lit('uno', 'i2c'), 'A4 A5 SCL SDA');
  assert.equal(lit('esp32', 'adc'), 'GPIO32 GPIO33 GPIO34 GPIO35 GPIO36 GPIO39'); assert.equal(lit('esp32', 'i2c'), 'GPIO21 GPIO22'); assert.equal(lit('esp32', 'uart'), 'GPIO16 GPIO17');
  // 入力専用、フラッシュ直結、起動に影響するピンを「普通の入出力」「PWM」で光らせない
  for (const use of ['gpio', 'pwm']) for (const n of [34, 35, 36, 39, 6, 7, 8, 9, 10, 11, 0, 2, 5, 12, 15, 1, 3]) assert.ok(!lit('esp32', use).split(' ').includes(`GPIO${n}`), `${use} GPIO${n}`);
  for (const b of Object.keys(BOARDS)) for (const [u] of USES) if (u && BOARDS[b].uses[u] && !(b === 'rpi' && u === 'adc')) assert.ok(lit(b, u), `${b} ${u} で光るピンがない`);
});
test('ピンの説明に、使わないピンや用途名の書き間違いがない', () => {
  const known = new Set([...USES.map((u) => u[0]), 'input']);
  for (const b of Object.keys(BOARDS)) for (const p of pins(b)) { assert.ok('vgiowx'.includes(p[3][0])); for (const u of p[4].split(' ')) assert.ok(known.has(u), `${b} ${p[1]} ${u}`); }
});

test('はんだ付けナビ: 症状の数だけ断面図があり、溶ける温度が説明と合う', () => {
  const T = run(between(handa, 'const TROUBLES', '\n];') + '\n];', 'TROUBLES').TROUBLES.map((t) => t.id);
  const bad = between(handa, 'const BAD = {', '\n};');
  assert.equal([...bad.matchAll(/^ {2}(\w+): \(\) =>/gm)].map((m) => m[1]).sort().join(), T.slice().sort().join());
  const { MELT } = run(between(handa, 'const MELT', '\n'), 'MELT');
  for (const [id, [lo, hi]] of Object.entries(MELT)) {
    const line = handa.match(new RegExp(`\\{ id: '${id}',[^\\n]*`))?.[0] ?? '';
    assert.ok(line.includes(`${lo}〜${hi}℃`), `${id}: ${lo}〜${hi}℃ が選択肢の説明にない`);
  }
});

test('工房の電卓: 画面のidとJSが参照するidがそろい、よく使う値は実在する欄だけを変える', () => {
  const ids = new Set([...bench.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of benchJs.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.has(id), `#${id}`);
  for (const [, set] of bench.matchAll(/data-set="([^"]+)"/g)) for (const pair of set.split(',')) assert.ok(ids.has(pair.split('=')[0]), pair);
  for (const [, tool] of bench.matchAll(/data-tool="([^"]+)"/g)) assert.ok(ids.has(`tool-${tool}`), tool);
  assert.equal([...bench.matchAll(/data-tool=/g)].length, 7);
});
test('工房の電卓: 大きい整数の末尾の0を落とさない', () => {
  const src = between(benchJs, 'function sig(', 'function escHtml');
  const out = run(src, 'a: fmtVolt(12000), b: fmtOhm(999.96), c: fmtOhm(4700), d: fmtOhm(1000000), e: fmtAmp(0.0152), f: fmtVolt(3.3)');
  assert.deepEqual(out, { a: '12000 V', b: '1000 Ω', c: '4.7 kΩ', d: '1 MΩ', e: '15.2 mA', f: '3.3 V' });
});
test('触る前に広告の行き先と集計を出さない', () => {
  assert.match(benchJs, /if \(!el \|\| !touched\) return;/);
  assert.match(benchJs, /if \(touched && window\.yzrsTrackResult\)/);
});
test('図のページ3つが共通CSSを読み、オフライン用の一覧にも入っている', () => {
  assert.ok(existsSync(new URL('../../shared/figure.css', import.meta.url)));
  for (const s of ['pinout', 'handa', 'bench']) {
    assert.ok(read(`${s}/index.html`).includes('href="../shared/figure.css"'), s);
    assert.ok(read(`${s}/app.json`).includes('../shared/figure.css'), s);
    assert.ok(read(`${s}/sw.js`).includes('../shared/figure.css'), s);
  }
});
test('よく使う値は安全な範囲にある', () => {
  const sets = [...bench.matchAll(/data-set="([^"]+)"/g)].map((m) => Object.fromEntries(m[1].split(',').map((s) => s.split('='))));
  const div = sets.filter((s) => s['vd-Vin']);
  assert.equal(div.length, 2);
  // 電源+5%、R1が-5%、R2が+5%でも3.3Vを超えない
  for (const s of div) { const r1 = s['vd-R1'] * 0.95, r2 = s['vd-R2'] * 1.05; assert.ok(s['vd-Vin'] * 1.05 * r2 / (r1 + r2) <= 3.3, JSON.stringify(s)); }
  for (const s of sets.filter((x) => x['t555-R1'])) assert.ok(+s['t555-R1'] >= 1000);
  assert.match(benchJs, /R1 < 1000\)[^\n]*problem\(/);
});
test('はんだ付けナビ: こて先の面がランドと足の両方に接する', () => {
  const tip = run('const C = { tip: 1 }; const shape = (d) => d;' + between(handa, 'const ironSvg', '\n'), 'd: ironSvg(124, 95)').d;
  const xy = [...tip.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => [+m[1], +m[2]]);
  assert.equal(xy.filter(([x]) => x === 124).length, 2, '足(x=124)に面で触れる');
  assert.ok(xy.filter(([, y]) => y === 95).length === 2 && xy.some(([x, y]) => y === 95 && x < 121), 'ランド(x<=121, y=95)に面で触れる');
});
test('手直しの前に電源を外す案内がある', () => { assert.match(handa, /直し方<\/h2>'[^\n]*'black'[^\n]*先に電源と電池を外す/); });
test('はんだ付けナビ: 最初の答えと読み上げにも電源断が入る', () => { assert.match(handa, /id="trouble-out">'[^\n]*電源と電池を外してから[^\n]*class="big"/); });
test('オームの法則: 0が残っていても、次の正しい入力で計算できる', () => {
  const box = Object.fromEntries(['V', 'I', 'R', 'P'].map((k) => ['ohm-' + k, { value: '', on: null, addEventListener(_, f) { this.on = f; } }]));
  Object.assign(box['ohm-V'], { value: '3.3' }); Object.assign(box['ohm-R'], { value: '330' });
  const $ = (id) => box[id], val = (id) => (box[id].value === '' ? null : Number(box[id].value));
  vm.runInNewContext(between(benchJs, 'let ohmOrder', 'function calcOhm'), { $, val, calcOhm() {} });
  const put = (id, v) => { box[id].value = v; box[id].on(); };
  const now = () => ['V', 'I', 'R', 'P'].map((k) => box['ohm-' + k].value).join('|');
  put('ohm-P', '0'); assert.equal(now(), '3.3||330|0', '0ではほかの欄を消さない');
  put('ohm-I', '10'); assert.equal(now(), '|10|330|', '残った0といちばん古い値が消える');
  put('ohm-P', '-1'); put('ohm-R', '100'); assert.equal(now(), '|10|100|');
});
test('ピンアサインナビ: 立体図のピンは、図面どおりの間隔で基板の上に並ぶ', () => {
  const code = between(pin, 'const G = (n)', 'const USES') + between(pin, 'const MIL', 'const PIN_COL');
  const at = run(code, `p: Object.fromEntries(Object.keys(BOARDS).map((b) => [b, ['left', 'right'].map((s) => BOARDS[b][s].map((q, i) => q === 'gap' ? null : pinPos(b, s, i)))]))`).p;
  const half = { rpi: [28, 42.5], uno: [26.7, 34.3], esp32: [13.95, 27.2] }, rows = { rpi: 2.54, uno: 48.26, esp32: 25.4 };
  for (const b of Object.keys(half)) {
    const [l, r] = at[b];
    assert.ok(Math.abs(r[0][0] - l[0][0] - rows[b]) < 0.01, b + ' 列の間隔');
    for (const col of [l, r]) col.forEach((q, i) => {
      if (!q) return;
      assert.ok(Math.abs(q[0]) < half[b][0] && Math.abs(q[1]) < half[b][1], b + i + ' 基板の内側');
      if (col[i - 1]) assert.ok(Math.abs(q[1] - col[i - 1][1] - 2.54) < 0.01, b + i + ' 隣との間隔');
    });
  }
  // Uno: D8とD7の間は4.064mm、VINとA0の間は5.08mm
  assert.ok(Math.abs(at.uno[1][11][1] - at.uno[1][9][1] - 4.064) < 0.01); assert.ok(Math.abs(at.uno[0][9][1] - at.uno[0][7][1] - 5.08) < 0.01);
});
test('ピンアサインナビ: 立体図が鏡写しや上下逆になっていない', () => {
  const code = between(pin, 'const G = (n)', 'const USES') + between(pin, 'const MIL', 'const PIN_COL') + between(pin, 'const LANDMARK', 'const CAMS');
  const r = run(code, `m: LANDMARK, a: { pi1: pinPos('rpi', 'left', 0), pi2: pinPos('rpi', 'right', 0), pi39: pinPos('rpi', 'left', 19), a5: pinPos('uno', 'left', 14), d0: pinPos('uno', 'right', 18), e3v: pinPos('esp32', 'left', 0), e5v: pinPos('esp32', 'left', 18) }`);
  const mark = (b, n) => r.m[b].find((q) => q[0] === n)[1];
  assert.ok(r.a.pi1[0] < r.a.pi2[0] && r.a.pi2[0] > 20 && r.a.pi1[1] < r.a.pi39[1] && r.a.pi39[1] < mark('rpi', 'USB')[2], 'Pi: 2番が外側、1番はUSBの反対の端');
  assert.ok(mark('rpi', 'HDMI')[0] < 0, 'Pi: HDMIはピンの反対側');
  assert.ok(r.a.a5[0] < 0 && r.a.d0[0] > 0 && mark('uno', 'USB')[2] < 0 && mark('uno', 'USB')[0] > 0 && mark('uno', 'DC電源')[0] < 0, 'Uno: USBが上でデジタル側、DC電源はアナログ側');
  assert.ok(r.a.e3v[0] < 0 && r.a.e3v[1] < 0 && r.a.e5v[1] > 0 && mark('esp32', 'USB')[2] > 0 && mark('esp32', 'アンテナ')[2] < r.a.e3v[1], 'ESP32: 5VはUSB側、3.3Vはアンテナ側');
});
test('ピンアサインナビ: 隠れたピンや重なったピンを、押し間違いで選ばない', () => {
  const r = run(between(pin, 'function pickAt', 'function createBoardView'), `a: pickAt([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 60, y: 50 }], 52, 50), hid: pickAt([{ id: 'a', x: 50, y: 50, hid: true }, { id: 'b', x: 60, y: 50 }], 51, 50), lap: pickAt([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 52, y: 50, hid: true }], 50, 50), far: pickAt([{ id: 'a', x: 50, y: 50 }], 90, 50)`);
  assert.deepEqual(r, { a: 'a', hid: 'b', lap: null, far: '' });
});
