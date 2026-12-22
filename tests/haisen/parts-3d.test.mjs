import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../../haisen/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
const { PARTS, COMPONENTS, viewAxes, vdot, sameNet } = runInNewContext(
  cut('var K = {', 'function createPartView') + cut('function polyBars', '/* =====') + cut('var COMPONENTS', '\n];\n') + '\n]; ({ PARTS, COMPONENTS, viewAxes, vdot, sameNet })', { Math });
const meshes = Object.fromEntries(Object.entries(PARTS).map(([id, p]) => [id, p.mesh()]));
const view = (part, id) => PARTS[part].views.find((v) => v.id === id);
const leftToRight = (part, v, ids) => {
  const { r } = viewAxes(v.a, v.p);
  return [...ids].sort((a, b) => vdot(r, PARTS[part].pins[a].at) - vdot(r, PARTS[part].pins[b].at));
};
/* 動いた後の頂点の範囲 */
const range = (part, filter, axis, on = 0) => {
  const v = meshes[part].filter(filter).flatMap((t) => t.p.map((p) => (t.mv ? PARTS[part].move(t.mv, p, on) : p)[axis]));
  assert.ok(v.length, `${part}: 該当する面がない`);
  return [Math.min(...v), Math.max(...v)];
};

test('足の間隔が図面どおり', () => {
  const gap = (id, a, b) => Math.hypot(...PARTS[id].pins[a].at.map((x, i) => x - PARTS[id].pins[b].at[i]));
  for (const [id, a, b, mm] of [['tact', 'a1', 'a2', 6.5], ['tact', 'a1', 'b1', 4.5], ['footsw', 'up', 'com', 4.8], ['footsw', 'com', 'dn', 4.8], ['toggle', 't1', 'com', 4.7], ['toggle', 'com', 't3', 4.7], ['ecap', 'plus', 'minus', 3.5], ['led', 'an', 'ca', 2.54], ['transistor', 'e', 'c', 1.27], ['transistor', 'c', 'b', 1.27], ['reg', 'i', 'g', 2.54], ['reg', 'g', 'o', 2.54]]) {
    assert.ok(Math.abs(gap(id, a, b) - mm) < 0.15, `${id} ${a}-${b}`);
  }
  const z = [...new Set(meshes.footsw.filter((t) => t.pin === 'com' && t.part === 'leg').map((t) => Math.round(t.p[0][2] / 5.3)))].sort((x, y) => x - y);
  assert.equal(z.join(), '-1,0,1');
});

/* 図面から書き写した答え。実装側のデータとは独立に持つ。
   PJ-005A: 側面図は開口が左、センターが上、スイッチが下、スリーブの足は実線で手前(開口側の図でもバネは右)。
   裏から見るとスリーブは左に来る。それを下に回すと、左がセンター、右がスイッチ */
const ORDER = {
  jack: { back: 'tip sleeve ring' }, dcjack: { back: 'center sleeve sw' }, pot: { front: 'p1 p2 p3', rear: 'p3 p2 p1' },
  toggle: { out: 't1 com t3', left: 't1 com t3', right: 't1 com t3' }, ecap: { side: 'plus minus', cut: 'plus minus' }, led: { side: 'an ca', cut: 'an ca', in: 'an ca' },
  diode: { side: 'an ca', flow: 'an ca', stop: 'an ca' }, transistor: { front: 'e c b', rear: 'b c e', under: 'e c b' }, reg: { front: 'i g o', rear: 'o g i' }
};
for (const [part, views] of Object.entries(ORDER)) {
  test(`${part}: 画面の左からの並びが図面どおり`, () => {
    for (const [id, want] of Object.entries(views)) assert.equal(leftToRight(part, view(part, id), want.split(' ')).join(' '), want, id);
  });
}

test('全部品に立体図があり、端子の印は同じ端子の形の上にある', () => {
  assert.equal(COMPONENTS.map((c) => c.id).sort().join(), Object.keys(PARTS).sort().join());
  for (const [id, part] of Object.entries(PARTS)) {
    for (const [pin, P] of Object.entries(part.pins)) {
      for (const axis of [0, 1, 2]) {
        const [lo, hi] = range(id, (t) => t.pin === pin && t.part === 'leg', axis);
        assert.ok(P.at[axis] >= lo - 0.05 && P.at[axis] <= hi + 0.05, `${id}/${pin}/${axis}: ${P.at[axis]} が ${lo}..${hi} の外`);
      }
    }
    for (const v of part.views) assert.ok(v.txt && v.label, `${id}/${v.id}`);
    for (const r of part.rows) assert.ok(part.pins[r[0]], `${id}/${r[0]}`);
    assert.match(part.src, /href="https:\/\//, id);
  }
});

test('頂点と法線に不正な数がない', () => {
  for (const [id, m] of Object.entries(meshes)) for (const t of m) assert.ok([...t.p, ...t.n].flat().every(Number.isFinite), id);
});

test('タクト: 6.5mm離れて向かい合う2本が同じ端子で、押すと全部つながる', () => {
  const P = PARTS.tact, at = (id) => P.pins[id].at;
  assert.ok(sameNet(P, 'a1', 'a2', 'off') && sameNet(P, 'b1', 'b2', 'off') && !sameNet(P, 'a1', 'b1', 'off'));
  assert.ok(sameNet(P, 'a1', 'b2', 'on'));
  assert.ok(Math.abs(at('a1')[2] - at('a2')[2]) > Math.abs(at('a1')[0] - at('b1')[0]));
  const gap = (on) => range('tact', (t) => t.mv === 'press', 1, on)[0] - range('tact', (t) => t.pin === 'a1' && t.part !== 'leg', 1)[1];
  assert.ok(gap(0) > 0.3 && gap(1) < 0.1);
});

test('トグル: レバーと反対側の足に、接点が下りてつながる', () => {
  for (const [id, lever, foot] of [['left', 1, 't3'], ['right', -1, 't1']]) {
    const v = view('toggle', id), z = PARTS.toggle.pins[foot].at[2], tip = PARTS.toggle.move('lever', [0, 19, 0], v.on);
    assert.equal(Math.sign(tip[2]), lever); assert.equal(Math.sign(z), -lever);
    assert.ok(sameNet(PARTS.toggle, 'com', foot, id));
    const end = PARTS.toggle.move('rock', [0, -6.1, Math.sign(z) * 5.6], v.on), far = PARTS.toggle.move('rock', [0, -6.1, -Math.sign(z) * 5.6], v.on);
    assert.ok(end[1] < -7 && far[1] > -5);
  }
});

test('ポット: 左へ回し切ると1、右へ回し切ると3の側に来る', () => {
  assert.ok(PARTS.pot.move('turn', [0, 6, 0], view('pot', 'ccw').on)[2] * PARTS.pot.pins.p1.at[2] > 0);
  assert.ok(PARTS.pot.move('turn', [0, 6, 0], view('pot', 'cw').on)[2] * PARTS.pot.pins.p3.at[2] > 0);
});

test('DCジャック: 挿さないときだけスイッチとスリーブがつながる', () => {
  assert.ok(sameNet(PARTS.dcjack, 'sw', 'sleeve', 'out') && !sameNet(PARTS.dcjack, 'sw', 'sleeve', 'in'));
  assert.ok(!sameNet(PARTS.dcjack, 'center', 'sleeve', 'out'));
  /* 形でも確かめる。バネの腕とスイッチの接点のすき間、バネの内側とプラグの外側(半径2.75) */
  const arm = (on) => range('dcjack', (t) => t.pin === 'sleeve' && t.mv === 'spring' && t.p.every((p) => Math.abs(p[0] - 10) < 0.81 && p[2] <= -1.19), 1, on);
  const sw = PARTS.dcjack.mesh().filter((t) => t.pin === 'sw' && t.part !== 'leg').flatMap((t) => t.p).filter((p) => Math.abs(p[0] - 10) < 0.2).map((p) => p[1]);
  assert.ok(Math.abs(Math.min(...sw) - arm(0)[1]) < 0.1, '挿していないとき触れる');
  assert.ok(Math.min(...sw) - arm(1)[1] > 0.3, '挿すと離れる');
  /* 主ばね(幅の中央、z=0)の内側の面と、軸からの距離。挿し切ったプラグの長さの範囲で見る */
  const main = PARTS.dcjack.mesh().filter((t) => t.pin === 'sleeve' && t.mv === 'spring' && t.p.every((p) => Math.abs(p[2]) < 1.21));
  const reach = (on) => Math.min(...main.flatMap((t) => t.p).map((p) => PARTS.dcjack.move('spring', p, on)).filter((p) => p[0] > 0 && p[0] < 10.3).map((p) => Math.hypot(p[1], 0)));
  const plug = Math.max(...PARTS.dcjack.mesh().filter((t) => t.pin === 'sleeve' && t.mv === 'plug').flatMap((t) => t.p).map((p) => Math.hypot(p[1], p[2])));
  assert.ok(Math.abs(plug - 2.75) < 0.01);
  assert.ok(Math.abs(reach(1) - plug) < 0.12, `主ばねがプラグの外側に触れる: ${reach(1)}`);
  assert.ok(reach(0) < plug - 0.3, '挿す前は内側に張り出している');
});

test('極性: 長い足がプラス、LEDの平らな側とダイオードの帯はカソード側', () => {
  for (const [id, plus, minus] of [['ecap', 'plus', 'minus'], ['led', 'an', 'ca']]) {
    const low = (pin, on) => range(id, (t) => t.pin === pin && t.part === 'leg', 1, on)[0];
    assert.ok(low(plus, 0) < low(minus, 0)); assert.ok(Math.abs(low(plus, 1) - low(minus, 1)) < 0.01);
  }
  const rim = range('led', (t) => !t.pin && t.part !== 'lens', 2), flat = Math.sign(PARTS.led.pins.ca.at[2]);
  assert.ok(Math.abs(flat < 0 ? rim[0] : rim[1]) < Math.abs(flat < 0 ? rim[1] : rim[0]));
  const band = range('diode', (t) => t.col[0] === 214, 2);
  assert.ok(band[0] * PARTS.diode.pins.ca.at[2] > 0 && band[1] * PARTS.diode.pins.ca.at[2] > 0);
});

test('ジャック: いちばん長い足がSleeveで、下にある', () => {
  const end = (pin) => range('jack', (t) => t.pin === pin && t.part === 'leg', 0)[1];
  assert.ok(end('sleeve') > end('tip') && end('sleeve') > end('ring') && PARTS.jack.pins.sleeve.at[1] < 0);
});

test('外部の3Dライブラリを読み込まない', () => {
  assert.doesNotMatch(html, /three(\.min)?\.js|getContext\(['"]webgl/i);
});
