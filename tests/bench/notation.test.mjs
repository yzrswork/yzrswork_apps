import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEngineeringNotation as parse } from '../../bench/calculations.js';

test('unit suffixes are distinct from SI prefixes and component notation', () => {
  for (const [input, value, unit] of [
    ['10mH', .01, 'H'], ['1F', 1, 'F'], ['1fF', 1e-15, 'F'], ['1f', 1e-15, 'F'],
    ['4.7µF', 4.7e-6, 'F'], ['4.7 μF', 4.7e-6, 'F'], ['4u7', 4.7e-6, 'F'],
    ['4k7', 4700, 'Ω'], ['4.7kΩ', 4700, 'Ω'], ['100n', 1e-7, 'F'], ['2p2', 2.2e-12, 'F'],
    ['1kHz', 1000, 'Hz'], ['2M5Hz', 2.5e6, 'Hz'], ['1mΩ', .001, 'Ω'], ['100R', 100, 'Ω'],
  ]) {
    const parsed = parse(input);
    assert.equal(parsed.unit, unit, input);
    assert.ok(Math.abs(parsed.value / value - 1) < 1e-12, input);
  }
  for (const bad of ['1 2', '10Z', '1.2k3', '1RF', '4kV', '2FF', '1mHF', '1H2', '1F2']) {
    assert.equal(parse(bad), null, bad);
  }
});
