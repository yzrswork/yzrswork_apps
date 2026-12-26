import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = slug => readFileSync(new URL('../../' + slug + '/index.html', import.meta.url), 'utf8');

test('a failed location search clears the old forecast and late responses cannot replace a newer search', async () => {
  const source = page('nurerukun');
  const hidden = new Set();
  const nodes = {};
  const $ = id => nodes[id] ??= {
    classList: { add: () => hidden.add(id), remove: () => hidden.delete(id) },
    addEventListener() {},
  };
  const api = runInNewContext(
    source.slice(source.indexOf('let searchId ='), source.indexOf("$('searchBtn').onclick")) +
    '\n;({ run, cached: () => lastPlaceName })', {
      $, lastData: null, lastPlaceName: null,
      getForecast: async () => ({}),
      render: () => hidden.delete('result'),
    });
  await api.run(() => ({ name: 'A' }));
  assert.equal(api.cached(), 'A');
  await api.run(() => { throw new Error('no match'); });
  assert.equal(api.cached(), null);
  assert.ok(hidden.has('result') && hidden.has('hoursCard') && !hidden.has('error'));

  let resolve;
  const slow = api.run(() => new Promise(done => { resolve = done; }));
  await api.run(() => ({ name: 'C' }));
  resolve({ name: 'B' });
  await slow;
  assert.equal(api.cached(), 'C');
});

test('kit keeps previously selected items separate when the answers change', () => {
  const html = page('kit');
  function fn(name) {
    return html.match(new RegExp('function ' + name + '\\([^]*?\\n}'))[0];
  }
  const cart = new Set();
  const answers = { solder: 'yes', circuit: 'yes' };
  const code = [
    html.slice(html.indexOf('const ITEMS ='), html.indexOf('const CHANNELS =')),
    html.slice(html.indexOf('const SOLDER_IDS'), html.indexOf('const questionsEl')),
    html.match(/function byId.*\n/)[0], html.match(/function answered.*\n/)[0],
    fn('buildSteps'), fn('cartGroups'), fn('removeItem'),
    '({ buildSteps, cartGroups, removeItem })',
  ].join('\n');
  const api = runInNewContext(code, { answers, cart, saveSet() {}, renderList() {}, updateCartBar() {} });
  for (const step of api.buildSteps().filter(s => s.need)) {
    for (const item of step.items) cart.add(item.id);
  }
  assert.equal(cart.size, 12);
  answers.solder = answers.circuit = 'no';
  const [current, extras] = api.cartGroups();
  assert.equal(current.items.length, 3);
  assert.equal(extras.items.length, 9);
  assert.ok(extras.items.some(item => item.id === 'iron'));
  api.removeItem('iron');
  assert.equal(cart.size, 11);
  assert.equal(api.cartGroups()[1].items.length, 8);
});
