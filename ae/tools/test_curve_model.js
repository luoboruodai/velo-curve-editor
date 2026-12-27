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

test('toPhysicsParams derives VeloPhysics params from the preview curve and passes INOUT through', () => {
  const defaults = model.toPhysicsParams({});
  assert.deepStrictEqual(Object.keys(defaults), ['side', 'amp', 'stiff', 'settle', 'bounce', 'heavy', 'throw', 'first', 'main']);
  assert.strictEqual(defaults.side, 'OUT');
  assert.strictEqual(defaults.heavy, 50);
  assert.strictEqual(defaults.throw, 0);
  close(defaults.stiff, (0.7 - 1 / 2) / 0.6 * 100, 1e-9);
  close(defaults.main, 0.28 / 2, 1e-12);
  close(defaults.bounce, (0.5 - 0.2) / 0.65 * 100, 1e-9);
  close(defaults.first, defaults.bounce, 1e-12);
  const bounceIn = model.toPhysicsParams({ mode: 'bounce', direction: 'in', restitution: 0.6, bounce_period: 0.8, heavy: 0.8, first_bounce: 0.25 });
  assert.strictEqual(bounceIn.side, 'IN');
  close(bounceIn.bounce, (0.6 - 0.2) / 0.65 * 100, 1e-9);
  close(bounceIn.first, bounceIn.bounce, 1e-12);
  close(bounceIn.main, 0.4, 1e-12);
  assert.strictEqual(bounceIn.heavy, 50, 'heavy is fixed at mass 1 for preview parity');
  const elastic = model.toPhysicsParams({ mode: 'elastic', direction: 'inout', frequency: 4, decay: 8, elastic_gain: 0.7, stiff: 0.3, settle: 0.9 });
  assert.strictEqual(elastic.side, 'INOUT');
  close(elastic.stiff, (0.7 - 1 / 4) / 0.6 * 100, 1e-9);
  close(elastic.main, 0.28 / 4, 1e-12);
  assert.strictEqual(model.toPhysicsParams({ direction: 'inout' }).side, 'INOUT');
  assert.strictEqual(model.toPhysicsParams({ direction: 'out' }).side, 'OUT');
  const extreme = model.toPhysicsParams({ elastic_gain: 5, frequency: 0.1, decay: 0, restitution: 1, bounce_period: 9 });
  assert.ok(extreme.amp >= 0 && extreme.amp <= 400, 'amp in 0..400');
  ['stiff', 'settle', 'bounce', 'heavy', 'first'].forEach((key) => {
    assert.ok(extreme[key] >= 0 && extreme[key] <= 100, `${key} in 0..100`);
  });
  close(extreme.bounce, 100, 1e-12);
  close(extreme.main, 0.28 / 0.5, 1e-12, 'frequency clamps to 0.5');
  close(model.toPhysicsParams({ mode: 'bounce', bounce_period: 9 }).main, 0.95, 1e-12, 'bounce main clamps to 0.95');
});

test('activePhysicsControls reports live slider keys per mode and sparse flag', () => {
  const keys = ['elastic_gain', 'frequency', 'stiff', 'settle', 'restitution', 'bounce_period', 'heavy', 'first_bounce', 'overshoot'];
  [true, false].forEach((sparse) => {
    const bezier = model.activePhysicsControls('bezier', sparse);
    assert.deepStrictEqual(Object.keys(bezier), keys);
    keys.forEach((key) => assert.strictEqual(bezier[key], false, `bezier ${key}`));
    const elastic = model.activePhysicsControls('elastic', sparse);
    assert.deepStrictEqual(elastic, {
      elastic_gain: true, frequency: true, stiff: false, settle: false,
      restitution: false, bounce_period: false, heavy: false, first_bounce: false, overshoot: true
    });
    const bounce = model.activePhysicsControls('bounce', sparse);
    assert.deepStrictEqual(bounce, {
      elastic_gain: false, frequency: false, stiff: false, settle: false,
      restitution: true, bounce_period: true, heavy: false, first_bounce: false, overshoot: false
    });
  });
  assert.deepStrictEqual(model.activePhysicsControls({ mode: 'bounce', sparse_keys: false }), model.activePhysicsControls('bounce', false));
});

test('activePhysicsControls third argument gates overshoot by ease mode and keeps existing keys unchanged', () => {
  const legacyKeys = ['elastic_gain', 'frequency', 'stiff', 'settle', 'restitution', 'bounce_period', 'heavy', 'first_bounce'];
  const expectedOvershoot = {
    bezier: { standard: false, linear: false, attack: true, return: true, yoyo: false },
    elastic: { standard: true, linear: false, attack: true, return: true, yoyo: false },
    bounce: { standard: false, linear: false, attack: true, return: true, yoyo: false }
  };
  ['bezier', 'elastic', 'bounce'].forEach((mode) => {
    [true, false].forEach((sparse) => {
      const base = model.activePhysicsControls(mode, sparse);
      model.EASE_MODES.forEach((easeMode) => {
        const controls = model.activePhysicsControls(mode, sparse, easeMode);
        assert.strictEqual(controls.overshoot, expectedOvershoot[mode][easeMode], `${mode}/${easeMode} overshoot`);
        legacyKeys.forEach((key) => assert.strictEqual(controls[key], base[key], `${mode}/${easeMode} ${key} unchanged`));
      });
    });
  });
  assert.strictEqual(model.activePhysicsControls({ mode: 'bezier', ease_mode: 'return' }).overshoot, true, 'object form reads ease_mode');
  assert.strictEqual(model.activePhysicsControls({ mode: 'bounce', ease_mode: 'yoyo' }).overshoot, false);
  assert.strictEqual(model.activePhysicsControls({ mode: 'elastic' }).overshoot, true, 'omitted ease_mode defaults to standard');
  assert.strictEqual(model.activePhysicsControls('elastic', true, 'bogus').overshoot, true, 'unknown ease mode falls back to standard');
  assert.strictEqual(model.activePhysicsControls('bezier', true, 'ATTACK').overshoot, true, 'ease mode is case-insensitive');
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

test('physicsPlan passes INOUT through and returns null instead of degrading inout to out', () => {
  const physics = require('../VeloAE/js/physics-plan.js');
  if (physics && typeof physics.plan === 'function') {
    ['elastic', 'bounce'].forEach((mode) => {
      const state = model.normalize({ mode, direction: 'inout' });
      const params = model.toPhysicsParams(state);
      assert.strictEqual(params.side, 'INOUT');
      const plan = model.physicsPlan(state, 60);
      if (plan) {
        assert.ok(plan.keys.some((k) => Math.abs(k.t - 30) <= 1e-6 && Math.abs(k.v - 0.5) <= 1e-6), `${mode} INOUT midpoint key`);
      }
    });
  }
  const hadGlobal = Object.prototype.hasOwnProperty.call(globalThis, 'VeloPhysics');
  const previous = globalThis.VeloPhysics;
  const outOnly = { keys: [{ t: 12, v: 1.2, hl: [-2, 0], hr: [2, 0] }], start: [4, 0], end: [-4, 0] };
  try {
    const seen = [];
    globalThis.VeloPhysics = { plan(mode, dv, dt, params) { seen.push(params.side); return outOnly; } };
    assert.strictEqual(model.physicsPlan({ mode: 'elastic', direction: 'out' }, 24), outOnly);
    assert.strictEqual(model.physicsPlan({ mode: 'elastic', direction: 'inout' }, 24), null, 'OUT plan for inout must fall back to dense baking');
    assert.deepStrictEqual(seen, ['OUT', 'INOUT']);
    globalThis.VeloPhysics = { plan() { return null; } };
    assert.strictEqual(model.physicsPlan({ mode: 'bounce', direction: 'inout' }, 24), null, 'null plan falls back');
    globalThis.VeloPhysics = { plan() { throw new Error('unsupported'); } };
    assert.strictEqual(model.physicsPlan({ mode: 'bounce', direction: 'inout' }, 24), null, 'throwing planner falls back');
  } finally {
    if (hadGlobal) globalThis.VeloPhysics = previous;
    else delete globalThis.VeloPhysics;
  }
});

test('sparse physics plan matches the preview curve within stated tolerances (full plan keys)', () => {
  const physics = require('../VeloAE/js/physics-plan.js');
  if (!physics || typeof physics.plan !== 'function') return;
  // Exact piecewise-cubic segments of every key AE writes (no MAX_PLAN_SEGMENTS thinning).
  function fullPlanSegments(plan, dt) {
    const nodes = [{ x: 0, y: 0, hl: null, hr: plan.start }];
    plan.keys.forEach((k) => nodes.push({ x: k.t / dt, y: k.v, hl: k.hl, hr: k.hr }));
    nodes.push({ x: 1, y: 1, hl: plan.end, hr: null });
    const segs = [];
    for (let i = 0; i < nodes.length - 1; i += 1) {
      const a = nodes[i], b = nodes[i + 1];
      const p1x = a.hr ? Math.min(b.x, Math.max(a.x, a.x + a.hr[0] / dt)) : a.x;
      const p2x = b.hl ? Math.min(b.x, Math.max(a.x, b.x + b.hl[0] / dt)) : b.x;
      segs.push([[a.x, a.y], [p1x, a.hr ? a.y + a.hr[1] : a.y], [p2x, b.hl ? b.y + b.hl[1] : b.y], [b.x, b.y]]);
    }
    return segs;
  }
  function maxDeviation(state, dt) {
    const plan = model.physicsPlan(state, dt);
    assert.ok(plan, `plan for ${state.mode}`);
    const planState = { mode: 'bezier', segments: fullPlanSegments(plan, dt) };
    const N = 257;
    let max = 0;
    for (let i = 0; i < N; i += 1) {
      const t = i / (N - 1);
      max = Math.max(max, Math.abs(model.valueAndSpeed(state, t)[0] - model.valueAndSpeed(planState, t)[0]));
    }
    return max;
  }
  // Elastic: <= 0.10 max |dv| for moderate frequency (1..4) and decay (3..10) at dt >= 60.
  [[2, 5, 0.5, 0.10], [1.5, 5, 0.5, 0.06], [3, 5, 0.5, 0.09], [4, 8, 1.0, 0.10], [3.25, 7.5, 0.72, 0.08]].forEach(([frequency, decay, elastic_gain, tol]) => {
    const state = model.normalize({ mode: 'elastic', direction: 'out', frequency, decay, elastic_gain });
    const dev = maxDeviation(state, 60);
    assert.ok(dev <= tol, `elastic f=${frequency} d=${decay} g=${elastic_gain}: ${dev.toFixed(4)} > ${tol}`);
  });
  // Bounce: <= 0.01 for restitution <= 0.56, <= 0.05 for restitution <= 0.7 at dt >= 60.
  // settle > 1 (p=1.5) allows 0.08: the smooth bouncePair taper differs from VeloPhysics' hard cutoff tail.
  [[0.5, 0.5, 0.01], [0.2, 0.5, 0.01], [0.56, 0.4, 0.01], [0.68, 0.37, 0.05], [0.5, 1.5, 0.08]].forEach(([restitution, bounce_period, tol]) => {
    const state = model.normalize({ mode: 'bounce', direction: 'out', restitution, bounce_period });
    const dev = maxDeviation(state, 60);
    assert.ok(dev <= tol, `bounce c=${restitution} p=${bounce_period}: ${dev.toFixed(4)} > ${tol}`);
  });
});

test('validSegmentStructure accepts out-of-range handles that normalize() clamps into [-8, 8]', () => {
  const wild = [[[0, 0], [0.3, 14], [0.7, -12], [1, 1]]];
  assert.strictEqual(model.validSegmentStructure(wild), true);
  assert.strictEqual(model.validSegments(wild), true, 'validSegments aliases the structural check');
  const clamped = model.normalize({ mode: 'bezier', segments: wild }).segments[0];
  assert.deepStrictEqual(clamped, [[0, 0], [0.3, 8], [0.7, -8], [1, 1]]);
  const wildX = [[[0, 0], [1.4, 0.2], [-0.2, 0.8], [1, 1]]];
  assert.strictEqual(model.validSegmentStructure(wildX), true);
  const clampedX = model.normalize({ mode: 'bezier', segments: wildX }).segments[0];
  assert.deepStrictEqual(clampedX, [[0, 0], [1, 0.2], [0, 0.8], [1, 1]]);
  assert.strictEqual(model.validSegmentStructure([]), false);
  assert.strictEqual(model.validSegmentStructure([[[0, 0], [0.2, 0], [0.8, 1], [0.9, 1]]]), false, 'endpoint must be [1, 1]');
  assert.strictEqual(model.validSegmentStructure([[[0, 0], [0.2, NaN], [0.8, 1], [1, 1]]]), false);
  assert.strictEqual(model.validSegmentStructure([[[0, 0], [0.2, 0], [0.8, 1], [1, 1]], [[0.5, 0.5], [0.6, 0.6], [0.8, 0.8], [1, 1]]]), false);
});

test('flatSpanFlattensOvershoot flags flat spans whose curve overshoots [0, 1]', () => {
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', direction: 'out' }, 5, 5), true);
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', direction: 'inout' }, [10, 20], [10, 20]), true, 'vector flat span');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'bounce', direction: 'out', restitution: 0.6 }, 5, 5), false, 'bounce stays inside [0, 1]');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'bezier', x1: 0.3, y1: 1.6, x2: 0.7, y2: 1 }, 0, 0), true);
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', direction: 'out' }, 5, 5.001), false, 'non-flat span');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'bezier', x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }, 3, 3), false, 'non-overshooting bezier');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', elastic_gain: 0 }, 3, 3), false, 'zero-gain elastic');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic' }, NaN, 1), false);
});

test('fitCurveFromSamples recovers bezier, elastic and bounce states from sampled curves', () => {
  const N = 65;
  function samplesOf(state) {
    const s = model.sample(state, N);
    return s.values.map((v, i) => [i / (N - 1), v]);
  }
  const bezierTarget = model.normalize({ mode: 'bezier', direction: 'out', x1: 0.42, y1: 0.0, x2: 0.0, y2: 1.0 });
  const bezierFit = model.fitCurveFromSamples(samplesOf(bezierTarget));
  assert.strictEqual(bezierFit.state.mode, 'bezier');
  assert.ok(bezierFit.error < 0.01, `bezier rms ${bezierFit.error}`);

  const elasticTarget = model.normalize({ mode: 'elastic', direction: 'out', frequency: 2.5, decay: 6, elastic_gain: 0.6 });
  const elasticFit = model.fitCurveFromSamples(samplesOf(elasticTarget), { modes: ['elastic'] });
  assert.strictEqual(elasticFit.state.mode, 'elastic');
  assert.strictEqual(elasticFit.state.direction, 'out');
  assert.ok(elasticFit.error < 0.01, `elastic rms ${elasticFit.error}`);
  close(elasticFit.state.frequency, 2.5, 0.15);
  close(elasticFit.state.elastic_gain, 0.6, 0.1);

  const bounceTarget = model.normalize({ mode: 'bounce', direction: 'out', restitution: 0.55, bounce_period: 0.5 });
  const bounceFit = model.fitCurveFromSamples(samplesOf(bounceTarget), { modes: ['bounce'] });
  assert.strictEqual(bounceFit.state.mode, 'bounce');
  assert.ok(bounceFit.error < 0.015, `bounce rms ${bounceFit.error}`);
  close(bounceFit.state.bounce_period, 0.5, 0.08);

  const inoutFit = model.fitCurveFromSamples(samplesOf(model.normalize({ mode: 'bounce', direction: 'inout', restitution: 0.5, bounce_period: 0.5 })), { modes: ['bounce'] });
  assert.strictEqual(inoutFit.state.direction, 'inout');
  assert.ok(inoutFit.error < 0.02, `inout rms ${inoutFit.error}`);

  assert.strictEqual(model.fitCurveFromSamples([]), null);
  assert.strictEqual(model.fitCurveFromSamples([[0.2, 0.5], [0.8, 0.5]]), null, 'must span [0, 1]');
  assert.strictEqual(model.fitCurveFromSamples([[0, NaN], [1, 1]]), null);
});

test('EASE_MODES export and ease_mode / overshoot normalization, clamping and round-trip', () => {
  assert.deepStrictEqual(model.EASE_MODES, ['standard', 'linear', 'attack', 'return', 'yoyo']);
  model.EASE_MODES.push('mutated');
  assert.strictEqual(model.normalize({ ease_mode: 'mutated' }).ease_mode, 'standard', 'EASE_MODES is not aliased to internal state');
  model.EASE_MODES.pop();

  assert.strictEqual(model.DEFAULTS.ease_mode, 'standard');
  assert.strictEqual(model.DEFAULTS.overshoot, 1);
  const blank = model.normalize({});
  assert.strictEqual(blank.ease_mode, 'standard');
  assert.strictEqual(blank.overshoot, 1);

  ['standard', 'linear', 'attack', 'return', 'yoyo'].forEach((mode) => {
    assert.strictEqual(model.normalize({ ease_mode: mode }).ease_mode, mode);
  });
  assert.strictEqual(model.normalize({ ease_mode: 'ATTACK' }).ease_mode, 'attack', 'case-insensitive');
  ['wobble', '', '   ', null, undefined, 0, 1, true, {}, []].forEach((bad) => {
    assert.strictEqual(model.normalize({ ease_mode: bad }).ease_mode, 'standard', `unknown ease_mode ${String(bad)}`);
  });

  const clamped = [
    [0, 0], [2, 2], [1.25, 1.25], [-0.001, 0], [-99, 0], [2.001, 2], [99, 2], ['1.5', 1.5],
    [NaN, 1], [Infinity, 1], [-Infinity, 1], ['abc', 1], [{}, 1], [null, 1], ['', 1], [undefined, 1]
  ];
  clamped.forEach(([input, expected]) => {
    assert.strictEqual(model.normalize({ overshoot: input }).overshoot, expected, `overshoot ${String(input)}`);
  });

  const state = model.normalize({ mode: 'elastic', direction: 'in', ease_mode: 'return', overshoot: 1.75 });
  const roundTrip = model.normalize(JSON.parse(JSON.stringify(model.serializable(state))));
  assert.strictEqual(roundTrip.ease_mode, 'return');
  assert.strictEqual(roundTrip.overshoot, 1.75);
  Object.keys(model.PRESETS).forEach((id) => {
    const preset = model.presetState(id);
    assert.strictEqual(preset.ease_mode, 'standard', `${id} ease_mode default`);
    assert.strictEqual(preset.overshoot, 1, `${id} overshoot default`);
  });
});

test('standard mode sample() stays identical to pre-change output', () => {
  // Golden sample(state, 257) captured from curve-model.js before ease_mode/overshoot existed
  // (commit 7b6fbb9). Compared with a 1e-12 tolerance instead of a raw SHA-256 because V8's
  // Math.exp/cos/sin differ by ~1 ULP between arm64 and x64, which flips the last printed digit.
  const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'standard_mode_golden.json'), 'utf8'));
  const inputs = {
    'bezier smooth': model.presetState('smooth'),
    'bezier overshoot': { mode: 'bezier', x1: 0.2, y1: 1.4, x2: 0.7, y2: -0.3 },
    'bezier multi': model.splitAt(model.presetState('smooth'), 0.37),
    'elastic out': { mode: 'elastic', direction: 'out', frequency: 3.25, decay: 7.5, elastic_gain: 0.72 },
    'elastic in': { mode: 'elastic', direction: 'in', frequency: 2, decay: 5, elastic_gain: 0.5 },
    'elastic inout': { mode: 'elastic', direction: 'inout', frequency: 1.5, decay: 10, elastic_gain: 1 },
    'bounce out': { mode: 'bounce', direction: 'out', restitution: 0.68, bounce_period: 0.37 },
    'bounce in': { mode: 'bounce', direction: 'in', restitution: 0.5, bounce_period: 0.5 }
  };
  const TOLERANCE = 1e-12;
  const assertMatches = (actual, expected, label) => {
    ['values', 'speeds'].forEach((series) => {
      assert.strictEqual(actual[series].length, expected[series].length, `${label} ${series} length`);
      for (let i = 0; i < actual[series].length; i += 1) {
        const delta = Math.abs(actual[series][i] - expected[series][i]);
        assert.ok(delta <= TOLERANCE, `${label} ${series}[${i}] delta ${delta} > ${TOLERANCE}`);
      }
    });
  };
  Object.keys(inputs).forEach((label) => {
    const input = inputs[label];
    const expected = golden.cases[label];
    assert.ok(expected, `missing golden case: ${label}`);
    assertMatches(model.sample(input, golden.count), expected, `${label} (fields absent)`);
    const explicit = Object.assign({}, model.serializable(model.normalize(input)), { ease_mode: 'standard', overshoot: 1 });
    assertMatches(model.sample(explicit, golden.count), expected, `${label} (explicit standard / overshoot 1)`);
  });
});

test('bounce with settle > 1 tapers smoothly to the end instead of hard-cutting', () => {
  // v1.4.0 intentionally replaced bounceCutoff with a smoothstep amplitude taper, so this case
  // is expected to differ from 7b6fbb9. Assert the intended invariants instead.
  const input = { mode: 'bounce', direction: 'inout', restitution: 0.85, bounce_period: 1.5 };
  const count = 257;
  const explicit = Object.assign({}, model.serializable(model.normalize(input)), { ease_mode: 'standard', overshoot: 1 });
  [input, explicit].forEach((state, index) => {
    const tag = index === 0 ? 'fields absent' : 'explicit standard / overshoot 1';
    const { values, speeds } = model.sample(state, count);
    assert.strictEqual(values.length, count, `${tag} length`);
    values.forEach((v, i) => assert.ok(Number.isFinite(v), `${tag} values[${i}] finite`));
    speeds.forEach((v, i) => assert.ok(Number.isFinite(v), `${tag} speeds[${i}] finite`));
    assert.ok(Math.abs(values[0]) < 1e-12, `${tag} starts at 0`);
    assert.ok(Math.abs(values[count - 1] - 1) < 1e-12, `${tag} ends at 1`);
    // Continuity: a hard cutoff produces a visible step between adjacent samples.
    let maxStep = 0;
    for (let i = 1; i < count; i += 1) maxStep = Math.max(maxStep, Math.abs(values[i] - values[i - 1]));
    assert.ok(maxStep < 0.05, `${tag} max adjacent step ${maxStep} must stay smooth (< 0.05)`);
  });
});

test('easing wheel modes sample finite curves with exact endpoints and scaled overshoot', () => {
  const count = 129;
  ['linear', 'attack', 'return', 'yoyo'].forEach((easeMode) => {
    ['bezier', 'elastic', 'bounce'].forEach((mode) => {
      ['out', 'in', 'inout'].forEach((direction) => {
        [0, 0.5, 1, 2].forEach((overshoot) => {
          const label = `${easeMode}/${mode}/${direction}/${overshoot}`;
          const state = { mode, direction, ease_mode: easeMode, overshoot };
          const sampled = model.sample(state, count);
          assert.strictEqual(sampled.values.length, count, label);
          assert.strictEqual(sampled.speeds.length, count, label);
          sampled.values.forEach((v, i) => assert.ok(Number.isFinite(v), `${label} value[${i}]=${v}`));
          sampled.speeds.forEach((s, i) => assert.ok(Number.isFinite(s), `${label} speed[${i}]=${s}`));
          const end = easeMode === 'yoyo' ? 0 : 1;
          assert.strictEqual(sampled.values[0], 0, `${label} start`);
          assert.strictEqual(sampled.values[count - 1], end, `${label} end`);
          close(model.valueAndSpeed(state, 0)[0], 0, 1e-12, `${label} valueAndSpeed(0)`);
          close(model.valueAndSpeed(state, 1)[0], end, 1e-12, `${label} valueAndSpeed(1)`);
          const probe = 47;
          close(model.valueAndSpeed(state, probe / (count - 1))[0], sampled.values[probe], 1e-12, `${label} sample/valueAndSpeed agree`);
        });
      });
    });
  });

  ['out', 'in', 'inout'].forEach((direction) => {
    const linear = model.sample({ mode: 'elastic', direction, ease_mode: 'linear' }, count);
    for (let i = 0; i < count; i += 1) {
      assert.strictEqual(linear.values[i], i / (count - 1), `linear ${direction} y(${i})`);
      assert.strictEqual(linear.speeds[i], 1, `linear ${direction} speed(${i})`);
    }
  });

  const peakOf = (state) => Math.max.apply(null, model.sample(state, 513).values);
  const dipOf = (state) => Math.min.apply(null, model.sample(state, 513).values);
  ['attack', 'return'].forEach((easeMode) => {
    const peaks = [0, 0.5, 1, 2].map((overshoot) => peakOf({ mode: 'bezier', direction: 'out', ease_mode: easeMode, overshoot }));
    close(peaks[0], 1, 1e-12, `${easeMode} overshoot=0 has no peak`);
    assert.ok(peaks[1] > 1 && peaks[1] < peaks[2] && peaks[2] < peaks[3], `${easeMode} out peak scales with overshoot: ${peaks}`);
    const dips = [1, 2].map((overshoot) => dipOf({ mode: 'elastic', direction: 'in', ease_mode: easeMode, overshoot }));
    assert.ok(dips[1] < dips[0] && dips[0] < 0, `${easeMode} in anticipation scales with overshoot: ${dips}`);
    const clean = model.sample({ mode: 'bounce', direction: 'out', ease_mode: easeMode, overshoot: 0 }, 129);
    clean.values.forEach((v) => assert.ok(v >= -1e-12 && v <= 1 + 1e-12, `${easeMode} overshoot=0 stays in [0, 1]`));
  });
  assert.ok(peakOf({ mode: 'bezier', direction: 'out', ease_mode: 'yoyo' }) > 0.99, 'yoyo reaches target peak');
  assert.ok(peakOf({ mode: 'bezier', direction: 'inout', ease_mode: 'yoyo', overshoot: 2 }) <= 1 + 1e-12, 'yoyo ignores overshoot');

  // Standard elastic: overshoot scales the excursion beyond 1; default 1 is unchanged.
  const elasticBase = { mode: 'elastic', direction: 'out', frequency: 2.5, decay: 6, elastic_gain: 0.6 };
  assert.deepStrictEqual(model.sample(Object.assign({}, elasticBase, { overshoot: 1 }), 257), model.sample(elasticBase, 257));
  const ePeak = (overshoot) => peakOf(Object.assign({}, elasticBase, { overshoot }));
  close(ePeak(0), 1, 1e-12, 'elastic overshoot=0 has no overshoot');
  assert.ok(ePeak(0.5) < ePeak(1) && ePeak(1) < ePeak(2), 'elastic peak scales with overshoot');
  // Past the first overshoot peak (u >= 0.5 / frequency = 0.2) the excursion from 1 is exactly linear in overshoot.
  [0.25, 0.35, 0.45].forEach((u) => {
    const eAt = (overshoot) => model.valueAndSpeed(Object.assign({}, elasticBase, { overshoot }), u)[0] - 1;
    assert.ok(Math.abs(eAt(1)) > 0.01, `probe ${u} has non-trivial excursion`);
    close(eAt(0), 0, 1e-12, `elastic overshoot=0 sits on target at ${u}`);
    close(eAt(0.5), 0.5 * eAt(1), 1e-12, `elastic overshoot=0.5 halves excursion at ${u}`);
    close(eAt(2), 2 * eAt(1), 1e-12, `elastic overshoot=2 doubles excursion at ${u}`);
  });
});

test('wheel sample() delegates to VeloPhysics, matches its plan, and the pure-JS fallback matches it', () => {
  const physics = require('../VeloAE/js/physics-plan.js');
  const isolated = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../VeloAE/js/curve-model.js'), 'utf8'), isolated);
  const fallback = isolated.VeloModel;
  assert.strictEqual(fallback.physicsPlan({ mode: 'elastic', ease_mode: 'linear' }, 30), null, 'no planner -> physicsPlan null (dense bake)');

  const cubicY = (segments, u) => {
    let index = 0;
    while (index < segments.length - 1 && u > segments[index][3][0]) index += 1;
    const s = segments[index];
    let lo = 0, hi = 1;
    for (let k = 0; k < 64; k += 1) {
      const t = (lo + hi) * 0.5, mt = 1 - t;
      const x = mt * mt * mt * s[0][0] + 3 * mt * mt * t * s[1][0] + 3 * mt * t * t * s[2][0] + t * t * t * s[3][0];
      if (x < u) lo = t; else hi = t;
    }
    const t = (lo + hi) * 0.5, mt = 1 - t;
    return mt * mt * mt * s[0][1] + 3 * mt * mt * t * s[1][1] + 3 * mt * t * t * s[2][1] + t * t * t * s[3][1];
  };

  ['linear', 'attack', 'return', 'yoyo'].forEach((easeMode) => {
    ['out', 'in', 'inout'].forEach((direction) => {
      [0, 1, 1.75].forEach((overshoot) => {
        const state = { mode: 'elastic', direction, ease_mode: easeMode, overshoot };
        const label = `${easeMode}/${direction}/${overshoot}`;
        const viaPhysics = model.sample(state, 129);
        const viaFallback = fallback.sample(state, 129);
        // Array.from re-homes the vm-realm arrays so deepStrictEqual compares elements, not prototypes.
        assert.deepStrictEqual(Array.from(viaFallback.values), viaPhysics.values, `${label} fallback values === VeloPhysics`);
        assert.deepStrictEqual(Array.from(viaFallback.speeds), viaPhysics.speeds, `${label} fallback speeds === VeloPhysics`);
        // Preview uses a 1000-frame plan, so it must agree with physicsPlan(state, 1000) to rounding noise.
        const plan = model.physicsPlan(state, 1000);
        assert.ok(plan, `${label} plan exists`);
        const segments = physics.planToSegments(plan, 1000, easeMode === 'yoyo' ? 0 : 1);
        for (let i = 0; i < 129; i += 1) {
          close(viaPhysics.values[i], cubicY(segments, i / 128), 1e-9, `${label} preview matches plan at ${i}`);
        }
      });
    });
  });
});

test('physicsPlan returns non-null wheel plans for all families and directions and tags linear', () => {
  const original = global.VeloPhysics;
  const calls = [];
  const sharedLinear = { keys: [], start: [0, 0], end: [0, 0] };
  try {
    global.VeloPhysics = {
      plan(kind, dv, dtFrames, params) {
        calls.push({ kind, dv, dtFrames, params });
        if (params.mode === 'linear') return sharedLinear;
        return { keys: [{ t: dtFrames / 2, v: 1, hl: [-1, 0], hr: [1, 0] }], start: [1, 0], end: [-1, 0] };
      }
    };
    ['linear', 'attack', 'return', 'yoyo'].forEach((easeMode) => {
      ['bezier', 'elastic', 'bounce'].forEach((mode) => {
        [['out', 'OUT'], ['in', 'IN'], ['inout', 'INOUT']].forEach(([direction, side]) => {
          calls.length = 0;
          const plan = model.physicsPlan({ mode, direction, ease_mode: easeMode, overshoot: 1.25 }, 60);
          assert.ok(plan, `${easeMode}/${mode}/${direction} non-null`);
          assert.strictEqual(calls.length, 1);
          assert.deepStrictEqual(calls[0], {
            kind: mode.toUpperCase(), dv: 1, dtFrames: 60,
            params: { side, mode: easeMode, overshoot: 1.25 }
          }, `${easeMode}/${mode}/${direction} planner args`);
          if (easeMode === 'linear') {
            assert.strictEqual(plan.linear, true, `linear ${direction} tagged`);
            assert.deepStrictEqual(plan.keys, [], 'linear has zero keys');
            assert.notStrictEqual(plan, sharedLinear, 'tagging must not mutate the planner object');
            assert.strictEqual(sharedLinear.linear, undefined);
          } else {
            assert.strictEqual(plan.linear, undefined, `${easeMode} not tagged linear`);
          }
        });
      });
    });

    // Standard mode: elastic forwards non-default overshoot; default overshoot and bounce stay legacy.
    calls.length = 0;
    model.physicsPlan({ mode: 'elastic', direction: 'out' }, 30);
    assert.deepStrictEqual(calls[0].params, model.toPhysicsParams({ mode: 'elastic' }), 'default overshoot keeps legacy params');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(calls[0].params, 'overshoot'), false);
    model.physicsPlan({ mode: 'elastic', direction: 'in', overshoot: 1.5 }, 30);
    assert.deepStrictEqual(calls[1].params, Object.assign(model.toPhysicsParams({ mode: 'elastic', direction: 'in' }), { overshoot: 1.5 }));
    model.physicsPlan({ mode: 'bounce', direction: 'out', overshoot: 2 }, 30);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(calls[2].params, 'overshoot'), false, 'bounce ignores overshoot');
    assert.strictEqual(model.physicsPlan({ mode: 'bezier', direction: 'out' }, 30), null, 'standard bezier still has no plan');
    assert.strictEqual(model.physicsPlan({ mode: 'bezier', ease_mode: 'attack' }, 1), null, 'dtFrames < 2 refused for wheel modes');
  } finally {
    if (original === undefined) delete global.VeloPhysics; else global.VeloPhysics = original;
  }

  // Against the real planner every wheel mode x family x direction produces a valid plan.
  const physics = require('../VeloAE/js/physics-plan.js');
  ['linear', 'attack', 'return', 'yoyo'].forEach((easeMode) => {
    ['bezier', 'elastic', 'bounce'].forEach((mode) => {
      ['out', 'in', 'inout'].forEach((direction) => {
        [24, 60, 120].forEach((dtFrames) => {
          const plan = model.physicsPlan({ mode, direction, ease_mode: easeMode, overshoot: 1.5 }, dtFrames);
          assert.ok(plan && Array.isArray(plan.keys), `real ${easeMode}/${mode}/${direction}/${dtFrames}`);
          if (easeMode === 'linear') assert.strictEqual(plan.linear, true);
          const segments = physics.planToSegments(plan, dtFrames, easeMode === 'yoyo' ? 0 : 1);
          assert.ok(Array.isArray(segments) && segments.length >= 1, 'segments built');
          close(segments[0][0][1], 0, 0);
          close(segments[segments.length - 1][3][1], easeMode === 'yoyo' ? 0 : 1, 0);
        });
      });
    });
  });
});

test('reverse() preserves ease_mode and overshoot across single, multi and physics states', () => {
  const single = model.normalize({ mode: 'bezier', x1: 0.2, y1: 0.8, x2: 0.7, y2: 0.1, ease_mode: 'attack', overshoot: 1.6 });
  const revSingle = model.reverse(single);
  assert.strictEqual(revSingle.ease_mode, 'attack');
  assert.strictEqual(revSingle.overshoot, 1.6);
  assert.strictEqual(model.reverse(revSingle).ease_mode, 'attack', 'double reverse keeps ease_mode');

  const multi = model.normalize(Object.assign(model.serializable(model.splitAt(model.presetState('smooth'), 0.4)), { ease_mode: 'yoyo', overshoot: 0 }));
  const revMulti = model.reverse(multi);
  assert.strictEqual(revMulti.ease_mode, 'yoyo');
  assert.strictEqual(revMulti.overshoot, 0);

  const elastic = model.normalize({ mode: 'elastic', direction: 'in', ease_mode: 'return', overshoot: 2 });
  const revElastic = model.reverse(elastic);
  assert.strictEqual(revElastic.direction, 'out');
  assert.strictEqual(revElastic.ease_mode, 'return');
  assert.strictEqual(revElastic.overshoot, 2);

  const bounce = model.normalize({ mode: 'bounce', direction: 'inout', ease_mode: 'linear', overshoot: 0.25 });
  const revBounce = model.reverse(bounce);
  assert.strictEqual(revBounce.direction, 'inout');
  assert.strictEqual(revBounce.ease_mode, 'linear');
  assert.strictEqual(revBounce.overshoot, 0.25);
});

test('flatSpanFlattensOvershoot flags attack/return with overshoot and clears zero-overshoot wheel modes', () => {
  ['attack', 'return'].forEach((easeMode) => {
    ['bezier', 'elastic', 'bounce'].forEach((mode) => {
      ['out', 'in', 'inout'].forEach((direction) => {
        assert.strictEqual(model.flatSpanFlattensOvershoot({ mode, direction, ease_mode: easeMode, overshoot: 1 }, 50, 50), true, `${easeMode}/${mode}/${direction}`);
        assert.strictEqual(model.flatSpanFlattensOvershoot({ mode, direction, ease_mode: easeMode, overshoot: 0.01 }, [10, 20], [10, 20]), true, 'array flat span');
        assert.strictEqual(model.flatSpanFlattensOvershoot({ mode, direction, ease_mode: easeMode, overshoot: 1 }, 0, 100), false, 'non-flat span');
        assert.strictEqual(model.flatSpanFlattensOvershoot({ mode, direction, ease_mode: easeMode, overshoot: 0 }, 50, 50), false, `${easeMode} overshoot=0 stays flat-safe`);
      });
    });
  });
  ['linear', 'yoyo'].forEach((easeMode) => {
    assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'bezier', ease_mode: easeMode, overshoot: 2 }, 50, 50), false, `${easeMode} does not overshoot`);
  });
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', direction: 'out', overshoot: 0 }, 5, 5), false, 'standard elastic overshoot=0');
  assert.strictEqual(model.flatSpanFlattensOvershoot({ mode: 'elastic', direction: 'out', overshoot: 2 }, 5, 5), true, 'standard elastic overshoot=2');
});

process.stdout.write(`1..${passed}\n`);
