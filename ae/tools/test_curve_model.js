#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const model = require('../VeloAE/js/curve-model.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  process.stdout.write(`ok ${passed} - ${name}\n`);
}
function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('all presets keep finite samples and exact endpoints', () => {
  Object.keys(model.PRESETS).forEach((id) => {
    const samples = model.sample(model.presetState(id), 513);
    close(samples.values[0], 0);
    close(samples.values[512], 1);
    samples.values.forEach((value) => assert.ok(Number.isFinite(value), id));
  });
});

test('linear Bezier is the identity with unit derivative', () => {
  const samples = model.sample(model.presetState('linear'), 257);
  for (let i = 0; i < 257; i += 1) {
    close(samples.values[i], i / 256);
    close(samples.speeds[i], 1);
  }
});

test('smooth Bezier has zero endpoint speeds', () => {
  const samples = model.sample(model.presetState('smooth'), 257);
  close(samples.speeds[0], 0);
  close(samples.speeds[256], 0);
});

test('Bezier reversal reverses the sampled curve', () => {
  const original = model.sample(model.presetState('cubic_inout'), 257).values;
  const reversed = model.sample(model.reverse(model.presetState('cubic_inout')), 257).values;
  for (let i = 0; i < 257; i += 1) close(reversed[i], 1 - original[256 - i]);
});

test('direction reversal mirrors continuous Elastic and Bounce', () => {
  ['elastic', 'bounce'].forEach((mode) => {
    const out = model.sample(model.normalize({ mode, direction: 'out' }), 257).values;
    const inward = model.sample(model.normalize({ mode, direction: 'in' }), 257).values;
    for (let i = 0; i < 257; i += 1) close(inward[i], 1 - out[256 - i]);
  });
});

test('inout is symmetric for continuous models', () => {
  ['elastic', 'bounce'].forEach((mode) => {
    const values = model.sample(model.normalize({ mode, direction: 'inout' }), 257).values;
    for (let i = 0; i < 257; i += 1) close(values[i], 1 - values[256 - i]);
  });
});

test('native AE ease maps smooth handles to speed and influence', () => {
  const ease = model.nativeEase(model.presetState('smooth'), 100, 2);
  close(ease.out.speed, 0);
  close(ease.in.speed, 0);
  close(ease.out.influence, 42);
  close(ease.in.influence, 42);
});

test('native AE ease preserves signed scalar deltas', () => {
  const ease = model.nativeEase(model.presetState('fast'), -50, 2);
  close(ease.out.speed, -50);
  close(ease.in.speed, -0);
  close(ease.out.influence, 100 / 3);
});

test('AE handle normalization keeps native influence in range', () => {
  const state = model.normalize({ x1: -4, x2: 7, y1: 2.5, y2: -1.5 });
  close(state.x1, 0);
  close(state.x2, 1);
  close(state.y1, 2.5);
  close(state.y2, -1.5);
  const ease = model.nativeEase(state, 100, 1);
  assert.ok(ease.out.influence >= 0.1 && ease.out.influence <= 100);
  assert.ok(ease.in.influence >= 0.1 && ease.in.influence <= 100);
});

test('serialization returns a fresh normalized state', () => {
  const source = model.presetState('smooth');
  const output = model.serializable(source);
  output.x1 = 0.9;
  close(source.x1, 0.42);
  close(model.serializable(source).x1, 0.42);
});

test('non-Bezier models cannot masquerade as native AE ease', () => {
  assert.throws(() => model.nativeEase(model.presetState('elastic_out'), 100, 1), /Bezier/);
});

test('sample count is stable and speeds are derivative-consistent', () => {
  const state = model.presetState('sine_inout');
  const samples = model.sample(state, 1001);
  assert.strictEqual(samples.values.length, 1001);
  assert.strictEqual(samples.speeds.length, 1001);
  for (let i = 1; i < 1000; i += 1) {
    const numerical = (samples.values[i + 1] - samples.values[i - 1]) / 0.002;
    close(samples.speeds[i], numerical, 2e-5);
  }
});

const PHYSICS_DEFAULTS = { stiff: 0.5, settle: 0.5, heavy: 0.5, first_bounce: 0.5, sparse_keys: true };

test('physics parameter defaults normalize, clamp, and round-trip through serializable', () => {
  assert.strictEqual(model.MODEL, 'continuous-v3');
  Object.keys(PHYSICS_DEFAULTS).forEach((key) => {
    assert.strictEqual(model.DEFAULTS[key], PHYSICS_DEFAULTS[key], `DEFAULTS.${key}`);
    assert.strictEqual(model.normalize({})[key], PHYSICS_DEFAULTS[key], `normalize().${key}`);
  });
  const clamped = model.normalize({ stiff: -3, settle: 4, heavy: NaN, first_bounce: '0.8', sparse_keys: 0 });
  assert.strictEqual(clamped.stiff, 0);
  assert.strictEqual(clamped.settle, 1);
  assert.strictEqual(clamped.heavy, 0.5);
  assert.strictEqual(clamped.first_bounce, 0.8);
  assert.strictEqual(clamped.sparse_keys, true);
  assert.strictEqual(model.normalize({ sparse_keys: false }).sparse_keys, false);
  assert.strictEqual(model.normalize({ sparse_keys: 'no' }).sparse_keys, true);
  assert.strictEqual(model.normalize({ sparse_keys: undefined }).sparse_keys, true);
  const custom = { stiff: 0.2, settle: 0.75, heavy: 0.1, first_bounce: 0.9, sparse_keys: false };
  const roundTrip = model.normalize(JSON.parse(JSON.stringify(model.serializable(Object.assign({ mode: 'bounce' }, custom)))));
  Object.keys(custom).forEach((key) => assert.strictEqual(roundTrip[key], custom[key], `round-trip ${key}`));
});

test('legacy v1.2.1 serialized presets normalize identically with defaulted physics fields', () => {
  const legacyStates = [
    { model: 'continuous-v3', mode: 'bezier', direction: 'out', x1: 0.2, y1: 0.3, x2: 0.7, y2: 0.9, elastic_gain: 0.5, frequency: 2, decay: 5, restitution: 0.5, bounce_period: 0.5, precision: 300 },
    { model: 'continuous-v3', mode: 'elastic', direction: 'in', x1: 0.42, y1: 0, x2: 0.58, y2: 1, elastic_gain: 0.65, frequency: 3.5, decay: 4, restitution: 0.5, bounce_period: 0.5, precision: 450 },
    { model: 'continuous-v3', mode: 'bounce', direction: 'inout', x1: 0.42, y1: 0, x2: 0.58, y2: 1, elastic_gain: 0.5, frequency: 2, decay: 5, restitution: 0.62, bounce_period: 0.31, precision: 200 }
  ];
  legacyStates.forEach((legacy) => {
    const normalized = model.normalize(legacy);
    Object.keys(legacy).forEach((key) => assert.strictEqual(normalized[key], legacy[key], `legacy ${legacy.mode}.${key}`));
    Object.keys(PHYSICS_DEFAULTS).forEach((key) => assert.strictEqual(normalized[key], PHYSICS_DEFAULTS[key], `defaulted ${key}`));
    assert.deepStrictEqual(model.serializable(legacy), model.serializable(normalized));
    assert.deepStrictEqual(model.sample(legacy, 129), model.sample(Object.assign({}, legacy, PHYSICS_DEFAULTS), 129));
  });
  Object.keys(model.PRESETS).forEach((id) => {
    const preset = model.presetState(id);
    Object.keys(PHYSICS_DEFAULTS).forEach((key) => assert.strictEqual(preset[key], PHYSICS_DEFAULTS[key], `${id}.${key}`));
    assert.deepStrictEqual(model.normalize(JSON.parse(JSON.stringify(model.serializable(preset)))), preset);
  });
});

test('reverse preserves physics parameters across Bezier, multi-segment, Elastic, and Bounce states', () => {
  const custom = { stiff: 0.15, settle: 0.85, heavy: 0.25, first_bounce: 0.95, sparse_keys: false, precision: 512 };
  const single = model.reverse(model.normalize(Object.assign({ mode: 'bezier', x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 }, custom)));
  assert.deepStrictEqual([single.x1, single.y1, single.x2, single.y2], [0.7, 0.6, 0.9, 0.8]);
  Object.keys(custom).forEach((key) => assert.strictEqual(single[key], custom[key], `single bezier ${key}`));
  const multiSource = model.splitAt(model.normalize(Object.assign({ mode: 'bezier' }, custom)), 0.4);
  const multi = model.reverse(multiSource);
  assert.strictEqual(multi.segments.length, 2);
  Object.keys(custom).forEach((key) => assert.strictEqual(multi[key], custom[key], `multi bezier ${key}`));
  [['elastic', 'out', 'in'], ['bounce', 'in', 'out'], ['elastic', 'inout', 'inout'], ['bounce', 'out', 'in']].forEach(([mode, direction, flipped]) => {
    const reversed = model.reverse(model.normalize(Object.assign({ mode, direction, restitution: 0.7, frequency: 4 }, custom)));
    assert.strictEqual(reversed.direction, flipped);
    Object.keys(custom).forEach((key) => assert.strictEqual(reversed[key], custom[key], `${mode} ${key}`));
  });
});

test('toPhysicsParams maps normalized 0..1 fields to the 0..100 VeloPhysics contract', () => {
  const defaults = model.toPhysicsParams({});
  assert.deepStrictEqual(Object.keys(defaults), ['side', 'amp', 'stiff', 'settle', 'bounce', 'heavy', 'throw', 'first', 'main']);
  assert.deepStrictEqual(defaults, { side: 'OUT', amp: 50, stiff: 50, settle: 50, bounce: 50, heavy: 50, throw: 0, first: 50, main: null });
  const custom = model.toPhysicsParams({
    mode: 'bounce', direction: 'in', elastic_gain: 0.7, stiff: 0.3, settle: 0.9, restitution: 0.6, heavy: 0.8, first_bounce: 0.25
  });
  assert.deepStrictEqual(custom, { side: 'IN', amp: 70, stiff: 30, settle: 90, bounce: 60, heavy: 80, throw: 0, first: 25, main: null });
  assert.strictEqual(model.toPhysicsParams({ direction: 'inout' }).side, 'OUT');
  assert.strictEqual(model.toPhysicsParams({ direction: 'out' }).side, 'OUT');
  const extreme = model.toPhysicsParams({ elastic_gain: 5, stiff: -2, settle: 2, restitution: 1, heavy: -1, first_bounce: 9 });
  ['amp', 'stiff', 'settle', 'bounce', 'heavy', 'first'].forEach((key) => {
    assert.ok(extreme[key] >= 0 && extreme[key] <= 100, `${key} in 0..100`);
  });
  close(extreme.bounce, Math.sqrt(0.999) * 100, 1e-12);
});

test('physicsPlan delegates to VeloPhysics and returns null for Bezier, short spans, or missing planner', () => {
  const calls = [];
  const sentinel = { keys: [], start: [1, 0], end: [-1, 0] };
  const hadGlobal = Object.prototype.hasOwnProperty.call(globalThis, 'VeloPhysics');
  const previous = globalThis.VeloPhysics;
  globalThis.VeloPhysics = {
    plan(mode, dv, dtFrames, params) {
      calls.push({ mode, dv, dtFrames, params });
      return sentinel;
    }
  };
  try {
    const elasticState = { mode: 'elastic', direction: 'out', elastic_gain: 0.6, stiff: 0.4, settle: 0.7 };
    assert.strictEqual(model.physicsPlan(elasticState, 24), sentinel);
    assert.deepStrictEqual(calls[0], { mode: 'ELASTIC', dv: 1, dtFrames: 24, params: model.toPhysicsParams(elasticState) });
    const bounceState = { mode: 'bounce', direction: 'in', restitution: 0.55, heavy: 0.3, first_bounce: 0.8 };
    assert.strictEqual(model.physicsPlan(bounceState, 48), sentinel);
    assert.deepStrictEqual(calls[1], { mode: 'BOUNCE', dv: 1, dtFrames: 48, params: model.toPhysicsParams(bounceState) });
    assert.strictEqual(calls[1].params.side, 'IN');
    assert.strictEqual(model.physicsPlan({ mode: 'bezier' }, 30), null);
    [1, 0, -4, 1.9, NaN, Infinity, undefined, 'nope'].forEach((span) => {
      assert.strictEqual(model.physicsPlan(elasticState, span), null, `dtFrames=${span}`);
    });
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(model.physicsPlan(elasticState, 2), sentinel);
    assert.strictEqual(calls[2].dtFrames, 2);
  } finally {
    if (hadGlobal) globalThis.VeloPhysics = previous;
    else delete globalThis.VeloPhysics;
  }
  const isolated = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../VeloAE/js/curve-model.js'), 'utf8'), isolated);
  assert.strictEqual(typeof isolated.VeloPhysics, 'undefined');
  assert.strictEqual(isolated.VeloModel.physicsPlan({ mode: 'elastic' }, 30), null);
  assert.strictEqual(isolated.VeloModel.physicsPlan({ mode: 'bounce' }, 30), null);
  assert.deepStrictEqual(isolated.VeloModel.toPhysicsParams({ direction: 'in' }).side, 'IN');
});

test('Elastic stays finite with exact endpoints at minimum decay and maximum frequency', () => {
  [[1, 10], [1, 0.5], [1, 2], [1.0001, 10], [20, 10]].forEach(([decay, frequency]) => {
    ['out', 'in', 'inout'].forEach((direction) => {
      const state = model.normalize({ mode: 'elastic', direction, decay, frequency, elastic_gain: 1 });
      const samples = model.sample(state, 2001);
      samples.values.forEach((value) => assert.ok(Number.isFinite(value), `value ${decay}/${frequency}/${direction}`));
      samples.speeds.forEach((speed) => assert.ok(Number.isFinite(speed), `speed ${decay}/${frequency}/${direction}`));
      assert.strictEqual(model.valueAndSpeed(state, 0)[0], 0);
      assert.strictEqual(model.valueAndSpeed(state, 1)[0], 1);
    });
    const out = model.normalize({ mode: 'elastic', direction: 'out', decay, frequency, elastic_gain: 1 });
    const dense = model.sample(out, 20001);
    let peak = 0;
    for (let i = 1; i < dense.values.length; i += 1) if (dense.values[i] > dense.values[peak]) peak = i;
    const lo = 0.25 / frequency, hi = Math.min(1, 0.5 / frequency);
    assert.ok(lo < hi, 'bracket is non-degenerate');
    const peakTime = peak / (dense.values.length - 1);
    assert.ok(peakTime >= lo && peakTime <= hi, `first peak ${peakTime} inside [${lo}, ${hi}]`);
  });
});

test('Bezier vertical tangents converge within 1e-9 without NaN speeds', () => {
  const yAt = (t, y1, y2) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const probes = [1e-20, 1e-15, 1e-12, 1e-9, 1e-6, 1e-4, 0.01, 0.25, 0.5, 0.75, 0.99, 1 - 1e-4, 1 - 1e-6, 1 - 1e-9, 1 - 1e-12, 1 - 1e-15, 1 - 1e-20];
  [[0, 1], [1, 0], [0, 0], [1, 1], [-2, 3], [3, -2], [8, -8]].forEach(([y1, y2]) => {
    const leftVertical = model.normalize({ mode: 'bezier', x1: 0, y1, x2: 0, y2 });
    const rightVertical = model.normalize({ mode: 'bezier', x1: 1, y1, x2: 1, y2 });
    probes.forEach((u) => {
      const [vLeft, sLeft] = model.valueAndSpeed(leftVertical, u);
      const [vRight, sRight] = model.valueAndSpeed(rightVertical, u);
      close(vLeft, yAt(Math.cbrt(u), y1, y2), 1e-9);
      close(vRight, yAt(1 - Math.cbrt(1 - u), y1, y2), 1e-9);
      [sLeft, sRight].forEach((speed) => assert.ok(!Number.isNaN(speed), 'speed is never NaN'));
    });
    // Analytic L'Hopital limit of dy/dx at a vertical-tangent endpoint (x1 = x2 = 0 at start, x1 = x2 = 1 at end):
    // x vanishes to third order, so any first- or second-order y term drives the limit to signed Infinity.
    const limitAtVerticalEnd = (yTerms) => {
      const index = yTerms.findIndex((term) => Math.abs(term) > 1e-12);
      return index < 2 ? Math.sign(yTerms[index]) * Infinity : 1;
    };
    assert.strictEqual(model.valueAndSpeed(leftVertical, 0)[1], limitAtVerticalEnd([y1, y2 - y1, 1 - y2]));
    assert.strictEqual(model.valueAndSpeed(rightVertical, 1)[1], limitAtVerticalEnd([1 - y2, y2 - y1, y1]));
  });
  // Diagonal curves (y === x) keep unit speed everywhere, even arbitrarily close to a vertical tangent.
  [[0, 0], [1, 1]].forEach(([x1, x2]) => {
    const diagonal = model.normalize({ mode: 'bezier', x1, y1: x1, x2, y2: x2 });
    [0, 1e-15, 1e-9, 0.5, 1 - 1e-9, 1 - 1e-15, 1].forEach((u) => {
      const [value, speed] = model.valueAndSpeed(diagonal, u);
      close(value, u, 1e-9);
      close(speed, 1, 1e-9);
    });
  });
});

process.stdout.write(`1..${passed}\n`);
