#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const physics = require('../VeloAE/js/physics-plan.js');
const model = require('../VeloAE/js/curve-model.js');

const SOURCE_PATH = path.join(__dirname, '..', 'VeloAE', 'js', 'physics-plan.js');
const DT_GRID = [2, 3, 10, 30, 120, 300];

let passed = 0;
function test(name, fn) {
  try {
    fn();
  } catch (error) {
    process.stderr.write(`not ok ${passed + 1} - ${name}\n${error && error.stack ? error.stack : error}\n`);
    process.exit(1);
  }
  passed += 1;
  process.stdout.write(`ok ${passed} - ${name}\n`);
}
function close(actual, expected, tolerance = 1e-9, label = '') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label ? `${label}: ` : ''}${actual} != ${expected} (tol ${tolerance})`
  );
}

function assertHandle(handle, label) {
  assert.ok(Array.isArray(handle) && handle.length === 2, `${label} must be a 2-number array`);
  assert.ok(Number.isFinite(handle[0]) && Number.isFinite(handle[1]), `${label} must be finite`);
}

// Core plan invariants from the frozen contract.
function assertValidPlan(plan, dv, dtFrames, label) {
  assert.ok(plan && typeof plan === 'object', `${label}: plan must be an object`);
  assert.ok(Array.isArray(plan.keys), `${label}: keys must be an array`);
  assert.ok(plan.keys.length >= 1, `${label}: plan must emit at least one key`);
  assertHandle(plan.start, `${label}.start`);
  assertHandle(plan.end, `${label}.end`);
  assert.ok(plan.start[0] >= 0, `${label}: start handle must point right (${plan.start[0]})`);
  assert.ok(plan.end[0] <= 0, `${label}: end handle must point left (${plan.end[0]})`);

  let previousT = 0;
  plan.keys.forEach((key, index) => {
    const tag = `${label}.keys[${index}]`;
    assert.ok(Number.isFinite(key.t), `${tag}.t must be finite`);
    assert.ok(Number.isFinite(key.v), `${tag}.v must be finite`);
    assert.ok(key.t > 0 && key.t < dtFrames, `${tag}.t=${key.t} outside (0, ${dtFrames})`);
    assert.ok(key.t > previousT, `${tag}.t=${key.t} not strictly after ${previousT}`);
    assertHandle(key.hl, `${tag}.hl`);
    assertHandle(key.hr, `${tag}.hr`);
    assert.ok(key.hl[0] <= 0 && key.hr[0] >= 0, `${tag} handle signs hl=${key.hl[0]} hr=${key.hr[0]}`);
    // Handles must not cross into neighbouring keys (keeps x monotonic per segment).
    assert.ok(key.t + key.hl[0] >= previousT - 1e-9, `${tag} left handle crosses previous key`);
    const nextT = index + 1 < plan.keys.length ? plan.keys[index + 1].t : dtFrames;
    assert.ok(key.t + key.hr[0] <= nextT + 1e-9, `${tag} right handle crosses next key`);
    previousT = key.t;
  });
  assert.ok(plan.start[0] <= plan.keys[0].t + 1e-9, `${label}: start handle crosses first key`);
  assert.ok(dtFrames + plan.end[0] >= previousT - 1e-9, `${label}: end handle crosses last key`);
}

// Mirrors hostscript.jsx validPhysicsPayload: keys may be empty, at most 64, finite,
// strictly increasing inside (0, dtFrames), with finite [dx, dy] handle pairs.
function assertHostPayload(plan, dtFrames, label) {
  assert.ok(Number.isFinite(dtFrames) && dtFrames >= 2, `${label}: dtFrames >= 2`);
  assert.ok(plan && typeof plan === 'object', `${label}: plan object`);
  assert.ok(Array.isArray(plan.keys) && plan.keys.length <= 64, `${label}: keys array <= 64 (got ${plan && plan.keys && plan.keys.length})`);
  assertHandle(plan.start, `${label}.start`);
  assertHandle(plan.end, `${label}.end`);
  let previous = 0;
  plan.keys.forEach((key, index) => {
    const tag = `${label}.keys[${index}]`;
    assert.ok(key && typeof key === 'object', `${tag} object`);
    assert.ok(Number.isFinite(key.t) && Number.isFinite(key.v), `${tag} finite t/v`);
    assert.ok(key.t > 0 && key.t < dtFrames, `${tag}.t=${key.t} outside (0, ${dtFrames})`);
    assert.ok(index === 0 || key.t > previous, `${tag}.t=${key.t} not strictly increasing after ${previous}`);
    assertHandle(key.hl, `${tag}.hl`);
    assertHandle(key.hr, `${tag}.hr`);
    previous = key.t;
  });
}

function assertAllFinite(value, label) {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${label}: non-finite number ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertAllFinite(item, `${label}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    Object.keys(value).forEach((key) => assertAllFinite(value[key], `${label}.${key}`));
  }
}

function cubicDeriv(seg, t, axis) {
  const mt = 1 - t;
  return 3 * mt * mt * (seg[1][axis] - seg[0][axis]) + 6 * mt * t * (seg[2][axis] - seg[1][axis]) + 3 * t * t * (seg[3][axis] - seg[2][axis]);
}

function assertPlansClose(actual, expected, tolerance, label) {
  if (expected === null) {
    assert.strictEqual(actual, null, `${label}: expected null`);
    return;
  }
  assert.ok(actual !== null, `${label}: expected non-null`);
  assert.strictEqual(actual.keys.length, expected.keys.length, `${label}: key count`);
  for (let i = 0; i < 2; i += 1) {
    close(actual.start[i], expected.start[i], tolerance, `${label}.start[${i}]`);
    close(actual.end[i], expected.end[i], tolerance, `${label}.end[${i}]`);
  }
  expected.keys.forEach((key, index) => {
    const other = actual.keys[index];
    close(other.t, key.t, tolerance, `${label}.keys[${index}].t`);
    close(other.v, key.v, tolerance, `${label}.keys[${index}].v`);
    for (let i = 0; i < 2; i += 1) {
      close(other.hl[i], key.hl[i], tolerance, `${label}.keys[${index}].hl[${i}]`);
      close(other.hr[i], key.hr[i], tolerance, `${label}.keys[${index}].hr[${i}]`);
    }
  });
}

function cloneSegments(segments) {
  return segments.map((segment) => segment.map((point) => point.slice()));
}

function normalizedEndpoints(segments) {
  const copy = cloneSegments(segments);
  copy[0][0] = [0, 0];
  copy[copy.length - 1][3] = [1, 1];
  return copy;
}

// Local cubic evaluators so shape-preservation checks stay independent of curve-model.js.
function cubicAxis(seg, t, axis) {
  const mt = 1 - t;
  return mt * mt * mt * seg[0][axis] + 3 * mt * mt * t * seg[1][axis] + 3 * mt * t * t * seg[2][axis] + t * t * t * seg[3][axis];
}
function cubicYAtX(seg, x) {
  if (x <= seg[0][0]) return seg[0][1];
  if (x >= seg[3][0]) return seg[3][1];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (cubicAxis(seg, mid, 0) < x) lo = mid; else hi = mid;
  }
  return cubicAxis(seg, (lo + hi) / 2, 1);
}
function multiYAtX(segments, x) {
  for (const seg of segments) {
    if (x <= seg[3][0] + 1e-12) return cubicYAtX(seg, x);
  }
  return segments[segments.length - 1][3][1];
}

test('public API shape and VERSION 1.4.0', () => {
  assert.strictEqual(physics.VERSION, '1.4.0');
  [
    'boundOut', 'ballOut', 'mirror', 'composeInOut',
    'attackOut', 'returnOut', 'yoyoPlan',
    'framesFromSpan', 'framesFromSpanDetailed',
    'plan', 'planDetailed', 'bezierPlan', 'planToSegments'
  ].forEach((name) => {
    assert.strictEqual(typeof physics[name], 'function', `VeloPhysics.${name}`);
  });
  assert.strictEqual(physics.MAX_PLAN_KEYS, 64);
  assert.strictEqual(physics.MAX_AMP, 400);
  assert.strictEqual(physics.MAX_OVERSHOOT, 2);
  assert.ok(physics.REASONS && typeof physics.REASONS === 'object', 'REASONS map exported');
  assert.strictEqual(physics.REASONS.INVALID_SPAN, 'invalid-span');
});

test('boundOut endpoint exactness and monotonic times across amp/stiff/settle x dtFrames', () => {
  [0, 10, 25, 50, 75, 100].forEach((amp) => {
    [0, 50, 100].forEach((stiff) => {
      [0, 50, 100].forEach((settle) => {
        DT_GRID.forEach((dt) => {
          const label = `bound(amp=${amp},stiff=${stiff},settle=${settle},dt=${dt})`;
          const plan = physics.boundOut(1, dt, { amp, stiff, settle });
          if (amp === 0) {
            assert.strictEqual(plan, null, `${label}: zero amplitude must return null`);
            return;
          }
          assertValidPlan(plan, 1, dt, label);
          // Arrival key sits exactly on dv; tail lands cleanly on dv.
          close(plan.keys[0].v, 1, 1e-12, `${label} arrival value`);
          assert.strictEqual(plan.keys[0].hl[0] <= 0, true);
          if (dt >= 3) close(plan.keys[0].t, Math.round(plan.keys[0].t), 1e-12, `${label} frame-snapped main`);
          // First peak overshoots past dv in the direction of travel.
          assert.ok(plan.keys[1].v > 1, `${label}: first peak must overshoot dv`);
          // Overshoot peaks alternate above / below dv.
          for (let i = 1; i < plan.keys.length; i += 1) {
            const expectedAbove = (i % 2) === 1;
            const offset = plan.keys[i].v - 1;
            if (Math.abs(offset) > 1e-12) {
              assert.strictEqual(offset > 0, expectedAbove, `${label}: peak ${i} alternation`);
            }
          }
          // Final peak is tapered onto dv for multi-peak plans (within 1.5% of dv).
          if (plan.keys.length >= 4) {
            const residual = Math.abs(plan.keys[plan.keys.length - 1].v - 1);
            assert.ok(residual <= 0.015 + 1e-12, `${label}: final peak residual ${residual}`);
          }
          // Explicit main fraction is honoured (frame-snapped for dt >= 3).
          const explicit = physics.boundOut(1, dt, { amp, stiff, settle, main: 0.5 });
          assertValidPlan(explicit, 1, dt, `${label}[main=0.5]`);
          const expectedMain = dt >= 3 ? Math.min(dt - 1, Math.max(1, Math.round(0.5 * dt))) : Math.min(dt - 1, Math.max(1, 0.5 * dt));
          close(explicit.keys[0].t, expectedMain, 1e-12, `${label} explicit main`);
        });
      });
    });
  });
});

test('boundOut supports negative and scaled deltas symmetrically', () => {
  DT_GRID.forEach((dt) => {
    const up = physics.boundOut(1, dt, { stiff: 70, settle: 30 });
    const down = physics.boundOut(-1, dt, { stiff: 70, settle: 30 });
    const scaled = physics.boundOut(3.5, dt, { stiff: 70, settle: 30 });
    assertValidPlan(down, -1, dt, `boundDown(dt=${dt})`);
    assertValidPlan(scaled, 3.5, dt, `boundScaled(dt=${dt})`);
    assert.strictEqual(down.keys.length, up.keys.length);
    assert.strictEqual(scaled.keys.length, up.keys.length);
    up.keys.forEach((key, i) => {
      close(down.keys[i].t, key.t, 1e-12);
      close(down.keys[i].v, -key.v, 1e-12);
      close(scaled.keys[i].v, key.v * 3.5, 1e-12);
    });
  });
});

test('ballOut endpoint exactness and monotonic times across bounce/heavy/throw/first/main x dtFrames', () => {
  [0, 50, 100].forEach((bounce) => {
    [0, 50, 100].forEach((heavy) => {
      DT_GRID.forEach((dt) => {
        const label = `ball(bounce=${bounce},heavy=${heavy},dt=${dt})`;
        const plan = physics.ballOut(1, dt, { bounce, heavy });
        assertValidPlan(plan, 1, dt, label);
        // Landing key and every impact key rest exactly on dv.
        close(plan.keys[0].v, 1, 1e-12, `${label} landing value`);
        if (dt >= 3) close(plan.keys[0].t, Math.round(plan.keys[0].t), 1e-12, `${label} frame-snapped fall`);
        let lastApexOffset = Infinity;
        for (let i = 1; i < plan.keys.length; i += 1) {
          const key = plan.keys[i];
          if (i % 2 === 1) {
            // Apex key: below dv for a positive move, horizontal handles, decaying height.
            assert.ok(key.v < 1, `${label}: apex ${i} must rebound below dv`);
            close(key.hl[1], 0, 1e-12, `${label} apex ${i} hl horizontal`);
            close(key.hr[1], 0, 1e-12, `${label} apex ${i} hr horizontal`);
            const offset = 1 - key.v;
            assert.ok(offset <= lastApexOffset + 1e-12, `${label}: apex heights must decay`);
            lastApexOffset = offset;
          } else {
            close(key.v, 1, 1e-12, `${label} impact ${i} value`);
          }
        }
        // Variant parameters: throw, first, main, NaN / Infinity fallbacks.
        [
          { bounce, heavy, throw: 0.5 },
          { bounce, heavy, throw: 1 },
          { bounce, heavy, first: 0 },
          { bounce, heavy, first: 100 },
          { bounce, heavy, main: 0.2 },
          { bounce, heavy, main: 0.8 },
          { bounce: NaN, heavy: Infinity, throw: NaN, first: NaN, main: Infinity }
        ].forEach((extra, idx) => {
          const variant = physics.ballOut(1, dt, extra);
          assertValidPlan(variant, 1, dt, `${label}#${idx}`);
          close(variant.keys[0].v, 1, 1e-12);
        });
      });
    });
  });
});

test('mirror is an involution and mirrors time, value and handles', () => {
  DT_GRID.forEach((dt) => {
    [1, -2].forEach((dv) => {
      const sources = [
        ['bound', physics.boundOut(dv, dt, { amp: 80, stiff: 60, settle: 40 })],
        ['ball', physics.ballOut(dv, dt, { bounce: 70, heavy: 30, throw: 0.25 })]
      ];
      sources.forEach(([name, source]) => {
        const label = `${name}(dv=${dv},dt=${dt})`;
        const mirrored = physics.mirror(source, dv, dt);
        assertValidPlan(mirrored, dv, dt, `mirror(${label})`);
        assert.strictEqual(mirrored.keys.length, source.keys.length);
        source.keys.forEach((key, i) => {
          const other = mirrored.keys[mirrored.keys.length - 1 - i];
          close(other.t, dt - key.t, 1e-12);
          close(other.v, dv - key.v, 1e-12);
          close(other.hl[0], -key.hr[0], 1e-12);
          close(other.hl[1], -key.hr[1], 1e-12);
          close(other.hr[0], -key.hl[0], 1e-12);
          close(other.hr[1], -key.hl[1], 1e-12);
        });
        close(mirrored.start[0], -source.end[0], 1e-12);
        close(mirrored.start[1], -source.end[1], 1e-12);
        close(mirrored.end[0], -source.start[0], 1e-12);
        close(mirrored.end[1], -source.start[1], 1e-12);
        // Double mirror returns the original plan within float rounding, without -0 drift.
        const twice = physics.mirror(mirrored, dv, dt);
        assertPlansClose(twice, source, 1e-12, `mirror^2(${label})`);
        twice.keys.forEach((key, i) => {
          if (source.keys[i].hl[1] === 0) assert.ok(Object.is(key.hl[1], 0), `mirror^2(${label}) hl[1] must be +0`);
          if (source.keys[i].hr[1] === 0) assert.ok(Object.is(key.hr[1], 0), `mirror^2(${label}) hr[1] must be +0`);
        });
        if (source.start[1] === 0) assert.ok(Object.is(twice.start[1], 0), `mirror^2(${label}) start[1] must be +0`);
      });
    });
  });
  assert.strictEqual(physics.mirror(null, 1, 10), null);
});

test('plan() dispatches ELASTIC / BOUNCE and side IN equals mirror(OUT)', () => {
  DT_GRID.forEach((dt) => {
    const elasticParams = { amp: 90, stiff: 65, settle: 25, main: 0.3 };
    const bounceParams = { bounce: 80, heavy: 20, throw: 0.3, first: 60, main: 0.4 };

    const elasticOut = physics.plan('ELASTIC', 1, dt, Object.assign({ side: 'OUT' }, elasticParams));
    const elasticDefault = physics.plan('ELASTIC', 1, dt, elasticParams);
    const elasticIn = physics.plan('ELASTIC', 1, dt, Object.assign({ side: 'IN' }, elasticParams));
    assertValidPlan(elasticOut, 1, dt, `ELASTIC OUT dt=${dt}`);
    assertValidPlan(elasticIn, 1, dt, `ELASTIC IN dt=${dt}`);
    assertPlansClose(elasticOut, physics.boundOut(1, dt, elasticParams), 1e-12, `ELASTIC OUT dt=${dt}`);
    assertPlansClose(elasticDefault, elasticOut, 1e-12, `ELASTIC default side dt=${dt}`);
    assertPlansClose(elasticIn, physics.mirror(elasticOut, 1, dt), 1e-12, `ELASTIC IN dt=${dt}`);

    const bounceOut = physics.plan('BOUNCE', 1, dt, Object.assign({ side: 'OUT' }, bounceParams));
    const bounceDefault = physics.plan('BOUNCE', 1, dt, bounceParams);
    const bounceIn = physics.plan('BOUNCE', 1, dt, Object.assign({ side: 'IN' }, bounceParams));
    assertValidPlan(bounceOut, 1, dt, `BOUNCE OUT dt=${dt}`);
    assertValidPlan(bounceIn, 1, dt, `BOUNCE IN dt=${dt}`);
    assertPlansClose(bounceOut, physics.ballOut(1, dt, bounceParams), 1e-12, `BOUNCE OUT dt=${dt}`);
    assertPlansClose(bounceDefault, bounceOut, 1e-12, `BOUNCE default side dt=${dt}`);
    assertPlansClose(bounceIn, physics.mirror(bounceOut, 1, dt), 1e-12, `BOUNCE IN dt=${dt}`);
  });
});

test('degenerate inputs return null or fall back to defaults', () => {
  [0, 1, 1.99, -5, NaN, Infinity, -Infinity, undefined, null, '30'].forEach((dt) => {
    assert.strictEqual(physics.boundOut(1, dt, {}), null, `boundOut dt=${dt}`);
    assert.strictEqual(physics.ballOut(1, dt, {}), null, `ballOut dt=${dt}`);
    assert.strictEqual(physics.plan('ELASTIC', 1, dt, {}), null, `plan ELASTIC dt=${dt}`);
    assert.strictEqual(physics.plan('BOUNCE', 1, dt, {}), null, `plan BOUNCE dt=${dt}`);
    assert.strictEqual(physics.bezierPlan([0.3, 1.6, 0.6, 1], dt), null, `bezierPlan dt=${dt}`);
    assert.strictEqual(physics.planToSegments(physics.boundOut(1, 30, {}), dt), null, `planToSegments dt=${dt}`);
  });
  [0, NaN, Infinity, -Infinity, undefined, null, '1'].forEach((dv) => {
    assert.strictEqual(physics.boundOut(dv, 30, {}), null, `boundOut dv=${dv}`);
    assert.strictEqual(physics.ballOut(dv, 30, {}), null, `ballOut dv=${dv}`);
    assert.strictEqual(physics.plan('ELASTIC', dv, 30, {}), null, `plan ELASTIC dv=${dv}`);
    assert.strictEqual(physics.plan('BOUNCE', dv, 30, {}), null, `plan BOUNCE dv=${dv}`);
  });
  assert.strictEqual(physics.boundOut(1, 30, { amp: 0 }), null, 'zero amp');
  assert.strictEqual(physics.boundOut(1, 30, { amp: -20 }), null, 'negative amp clamps to 0');
  assert.strictEqual(physics.plan('UNKNOWN', 1, 30, {}), null, 'unknown mode');
  assert.strictEqual(physics.bezierPlan(null, 30), null, 'null seg4');
  assert.strictEqual(physics.bezierPlan([0.3, 1.6], 30), null, 'short seg4');
  assert.strictEqual(physics.planToSegments(null, 30), null, 'null plan');

  // Non-finite / out-of-range params fall back to defaults instead of producing NaN.
  const dirty = { amp: NaN, stiff: Infinity, settle: -Infinity, main: NaN };
  assertPlansClose(physics.boundOut(1, 30, dirty), physics.boundOut(1, 30, {}), 1e-12, 'dirty bound params');
  assertPlansClose(physics.boundOut(1, 30, null), physics.boundOut(1, 30, {}), 1e-12, 'null bound params');
  const dirtyBall = { bounce: NaN, heavy: Infinity, throw: NaN, first: Infinity, main: NaN };
  assertPlansClose(physics.ballOut(1, 30, dirtyBall), physics.ballOut(1, 30, {}), 1e-12, 'dirty ball params');
  assertPlansClose(physics.ballOut(1, 30, undefined), physics.ballOut(1, 30, {}), 1e-12, 'missing ball params');
  const clamped = physics.boundOut(1, 30, { amp: 500, stiff: 900, settle: -50, main: 5 });
  assertPlansClose(clamped, physics.boundOut(1, 30, { amp: 400, stiff: 100, settle: 0, main: 1 }), 1e-12, 'clamped bound params');
});

test('bezierPlan returns null for in-range curves', () => {
  const inRange = [
    [0.42, 0, 0.58, 1],
    [0, 0, 1, 1],
    [0.65, 0, 0.9, 0.3],
    [0.25, 0.46, 0.45, 0.94],
    [0.77, 0, 0.77, 1],
    [0.001, 0.5, 0.999, 0.5],
    [0.3, 0, 0.6, 0],
    [0.1, 1.0, 0.9, 0.0]
  ];
  DT_GRID.forEach((dt) => {
    inRange.forEach((seg) => {
      assert.strictEqual(physics.bezierPlan(seg, dt, 1), null, `seg=${seg} dt=${dt}`);
    });
  });
  // ye = 0 flat curve that never leaves 0 needs no split.
  assert.strictEqual(physics.bezierPlan([0.4, 0, 0.6, 0], 30, 0), null);
});

test('bezierPlan splits overshoot and anticipation curves into valid monotonic keys', () => {
  const overshoot = [
    [0.3, 1.6, 0.6, 1],
    [0.4, -0.5, 0.6, 1],
    [0.2, 1.8, 0.8, -0.6],
    [0.05, 2.4, 0.95, 1],
    [0.5, -0.2, 0.5, 1.3],
    [0.1, 1.4, 0.9, -0.4]
  ];
  DT_GRID.forEach((dt) => {
    overshoot.forEach((seg) => {
      const label = `bezierPlan([${seg}], dt=${dt})`;
      const plan = physics.bezierPlan(seg, dt);
      assertValidPlan(plan, 1, dt, label);
      // Interior extrema keys must carry horizontal handles on at least one extremum.
      const hasFlatExtremum = plan.keys.some((key) => Math.abs(key.hl[1]) < 1e-9 && Math.abs(key.hr[1]) < 1e-9);
      assert.ok(hasFlatExtremum, `${label}: expected a horizontal extremum key`);
      // Segments reproduce the original cubic exactly and keep control points in range.
      const segments = physics.planToSegments(plan, dt, 1);
      assert.ok(model.validSegments(segments), `${label}: segments must pass VeloModel.validSegments`);
      segments.forEach((piece, i) => {
        const lo = Math.min(piece[0][1], piece[3][1]) - 1e-6;
        const hi = Math.max(piece[0][1], piece[3][1]) + 1e-6;
        assert.ok(piece[1][1] >= lo && piece[1][1] <= hi, `${label}: piece ${i} c1 inside range`);
        assert.ok(piece[2][1] >= lo && piece[2][1] <= hi, `${label}: piece ${i} c2 inside range`);
      });
      // De Casteljau splitting is exact: the split pieces trace the same y(x) as the original cubic.
      const original = [[0, 0], [seg[0], seg[1]], [seg[2], seg[3]], [1, 1]];
      for (let i = 0; i <= 64; i += 1) {
        const u = i / 64;
        close(multiYAtX(segments, u), cubicYAtX(original, u), 1e-9, `${label} shape u=${u}`);
      }
    });
  });
  // Non-default end Y (ye = 0 "hill" curve) splits around its apex.
  const hill = physics.bezierPlan([0.3, 1.2, 0.7, 1.2], 30, 0);
  assertValidPlan(hill, 0, 30, 'bezierPlan ye=0');
  assert.ok(hill.keys.some((key) => key.v > 0.5), 'hill plan must rise above 0');
});

test('planToSegments converts handle frames to normalized x and passes VeloModel.validSegments', () => {
  DT_GRID.forEach((dt) => {
    const plans = [
      ['boundOut', physics.boundOut(1, dt, {}), 1],
      ['boundOut-dense', physics.boundOut(1, dt, { stiff: 100, settle: 0, main: 0 }), 1],
      ['ballOut', physics.ballOut(1, dt, {}), 1],
      ['ballOut-lively', physics.ballOut(1, dt, { bounce: 100, heavy: 0 }), 1],
      ['elastic-in', physics.plan('ELASTIC', 1, dt, { side: 'IN' }), 1],
      ['bounce-in', physics.plan('BOUNCE', 1, dt, { side: 'IN' }), 1],
      ['bezier-over', physics.bezierPlan([0.3, 1.6, 0.6, 1], dt), 1],
      ['bezier-under', physics.bezierPlan([0.4, -0.5, 0.6, 1], dt), 1],
      ['bound-neg', physics.boundOut(-1, dt, {}), -1],
      ['ball-scaled', physics.ballOut(2.5, dt, {}), 2.5]
    ];
    plans.forEach(([name, plan, dv]) => {
      assert.ok(plan, `${name} dt=${dt} must exist`);
      const label = `planToSegments(${name}, dt=${dt})`;
      const segments = physics.planToSegments(plan, dt);
      assert.ok(Array.isArray(segments) && segments.length >= 1, `${label}: must return segments`);
      assert.ok(segments.length <= model.MAX_SEGMENTS, `${label}: at most ${model.MAX_SEGMENTS} segments`);
      // After normalizing endpoints, every plan renders as a valid Velo multi-segment curve.
      assert.ok(model.validSegments(normalizedEndpoints(segments)), `${label}: validSegments after endpoint normalization`);
      if (dv === 1) {
        assert.ok(model.validSegments(segments), `${label}: validSegments directly for dv=1`);
      }
      const withEnd = physics.planToSegments(plan, dt, dv);
      close(withEnd[withEnd.length - 1][3][1], dv, 1e-12, `${label} explicit endValue`);
      // Exact 1:1 conversion (no thinning) must divide frame offsets by dtFrames.
      if (plan.keys.length <= model.MAX_SEGMENTS - 1) {
        assert.strictEqual(segments.length, plan.keys.length + 1, `${label}: 1:1 segment count`);
        plan.keys.forEach((key, i) => {
          const nodeX = key.t / dt;
          const prevX = i === 0 ? 0 : plan.keys[i - 1].t / dt;
          const nextX = i + 1 < plan.keys.length ? plan.keys[i + 1].t / dt : 1;
          close(segments[i][3][0], nodeX, 1e-12, `${label} node ${i} x`);
          close(segments[i][3][1], key.v, 1e-12, `${label} node ${i} y`);
          close(segments[i][2][0], Math.min(nodeX, Math.max(prevX, nodeX + key.hl[0] / dt)), 1e-12, `${label} hl x`);
          close(segments[i][2][1], key.v + key.hl[1], 1e-12, `${label} hl y`);
          close(segments[i + 1][1][0], Math.min(nextX, Math.max(nodeX, nodeX + key.hr[0] / dt)), 1e-12, `${label} hr x`);
          close(segments[i + 1][1][1], key.v + key.hr[1], 1e-12, `${label} hr y`);
        });
        close(segments[0][1][0], plan.start[0] / dt, 1e-12, `${label} start x`);
        close(segments[segments.length - 1][2][0], 1 + plan.end[0] / dt, 1e-12, `${label} end x`);
      }
    });
  });

  // Synthetic dense plan (> 15 keys) is thinned to VeloModel.MAX_SEGMENTS and stays valid.
  const denseKeys = [];
  for (let i = 1; i <= 24; i += 1) {
    denseKeys.push({ t: i, v: i % 2 ? 1.2 : 0.9, hl: [-0.2, 0], hr: [0.2, 0] });
  }
  const dense = physics.planToSegments({ keys: denseKeys, start: [0.2, 0], end: [-0.2, 0] }, 30);
  assert.strictEqual(dense.length, model.MAX_SEGMENTS, 'dense plan thinned to MAX_SEGMENTS');
  assert.ok(model.validSegments(dense), 'thinned dense plan passes validSegments');
});

test('physics-plan.js source is strictly ES3-compatible', () => {
  const source = fs.readFileSync(SOURCE_PATH, 'utf8');
  const forbidden = [
    [/\bconst\b/, 'const'],
    [/\blet\b/, 'let'],
    [/\bclass\b/, 'class'],
    [/=>/, 'arrow function'],
    [/`/, 'template literal'],
    [/\.\.\./, 'spread/rest'],
    [/\bfunction\s*\*/, 'generator'],
    [/\basync\b/, 'async'],
    [/\bawait\b/, 'await'],
    [/\byield\b/, 'yield'],
    [/\bJSON\b/, 'JSON'],
    [/\bArray\.isArray\b/, 'Array.isArray'],
    [/\bArray\.from\b/, 'Array.from'],
    [/\bObject\.(keys|assign|entries|values|create|freeze)\b/, 'ES5+ Object helper'],
    [/\bNumber\.(isFinite|isInteger|isNaN|parseFloat|parseInt)\b/, 'ES6 Number helper'],
    [/\bMath\.(hypot|expm1|log1p|log2|log10|sign|trunc|cbrt|clz32|imul)\b/, 'ES6 Math helper'],
    [/\.(map|forEach|filter|reduce|reduceRight|some|every|find|findIndex|includes|indexOf|lastIndexOf|fill|flat|flatMap)\s*\(/, 'ES5+ Array.prototype method'],
    [/\.(includes|startsWith|endsWith|repeat|padStart|padEnd)\s*\(/, 'ES6 String.prototype method'],
    [/\.throw\b/, 'unquoted reserved property .throw'],
    [/\bdebugger\b/, 'debugger statement']
  ];
  forbidden.forEach(([pattern, label]) => {
    const match = pattern.exec(source);
    assert.strictEqual(match, null, `ES3 violation (${label}): ${match && match[0]}`);
  });
});

test('UMD export works in Node, browser-like and ExtendScript-like globals', () => {
  const source = fs.readFileSync(SOURCE_PATH, 'utf8');
  assert.strictEqual(globalThis.VeloPhysics, physics, 'Node globalThis.VeloPhysics');

  const browserWindow = {};
  const browserContext = { window: browserWindow };
  vm.runInNewContext(source, browserContext, { filename: SOURCE_PATH });
  assert.ok(browserWindow.VeloPhysics, 'window.VeloPhysics exposed');
  assert.strictEqual(browserWindow.VeloPhysics.VERSION, '1.4.0');
  assert.ok(browserContext.VeloPhysics, 'global VeloPhysics exposed in browser context');

  // ExtendScript $.evalFile: no module, no window, no globalThis; $ is the dollar object.
  const extendGlobal = {};
  const extendContext = { $: { global: extendGlobal }, globalThis: undefined };
  vm.runInNewContext(source, extendContext, { filename: SOURCE_PATH });
  const fromExtend = extendContext.VeloPhysics || extendGlobal.VeloPhysics;
  assert.ok(fromExtend, 'VeloPhysics exposed under ExtendScript-like context');
  assert.strictEqual(fromExtend, extendGlobal.VeloPhysics, '$.global.VeloPhysics matches');
  assert.strictEqual(fromExtend.VERSION, '1.4.0');
  const plan = fromExtend.plan('BOUNCE', 1, 30, { side: 'IN' });
  assertValidPlan(plan, 1, 30, 'ExtendScript-context plan');
});

// Checks handle signs and non-crossing for plans that may legally carry 0 keys.
function assertGeometry(plan, dtFrames, label) {
  assertHostPayload(plan, dtFrames, label);
  assertAllFinite(plan, label);
  assert.ok(plan.start[0] >= 0, `${label}: start handle points right`);
  assert.ok(plan.end[0] <= 0, `${label}: end handle points left`);
  if (plan.keys.length === 0) {
    assert.ok(plan.start[0] - plan.end[0] <= dtFrames + 1e-9, `${label}: endpoint handles cross`);
    return;
  }
  assertValidPlan(plan, 1, dtFrames, label);
}

const SWEEP_DT = [2, 3, 5, 24, 60, 120];

test('INOUT differs from OUT, hits 0.5 at midpoint, and is C1-continuous', () => {
  const cases = [
    ['ELASTIC', { amp: 90, stiff: 65, settle: 25 }],
    ['ELASTIC', { amp: 400, stiff: 100, settle: 0, main: 0 }],
    ['BOUNCE', { bounce: 80, heavy: 20, throw: 0.3, first: 60 }],
    ['BEZIER', { seg4: [0.3, 1.6, 0.6, 1] }],
    ['ELASTIC', { mode: 'attack', overshoot: 1.2 }],
    ['ELASTIC', { mode: 'attack' }],
    ['ELASTIC', { mode: 'return', overshoot: 1.5 }]
  ];
  cases.forEach(([kind, extra], caseIndex) => {
    SWEEP_DT.concat([300]).forEach((dt) => {
      const label = `INOUT(${kind}#${caseIndex}, dt=${dt})`;
      const out = physics.plan(kind, 1, dt, Object.assign({ side: 'OUT' }, extra));
      const inout = physics.plan(kind, 1, dt, Object.assign({ side: 'INOUT' }, extra));
      const lower = physics.plan(kind, 1, dt, Object.assign({ side: 'inout' }, extra));
      assert.ok(out && inout, `${label}: both OUT and INOUT must exist`);
      assertPlansClose(lower, inout, 0, `${label} lowercase side`);
      assert.notDeepStrictEqual(inout, out, `${label}: INOUT must not be byte-identical to OUT`);
      assertGeometry(inout, dt, label);
      assert.ok(inout.keys.length <= physics.MAX_PLAN_KEYS, `${label}: <= 64 keys`);

      // Exact midpoint key at dt/2 with value 0.5 and mirrored handles (C1).
      const midIndex = inout.keys.findIndex((key) => Math.abs(key.t - dt / 2) < 1e-12);
      assert.ok(midIndex >= 0, `${label}: midpoint key at dt/2`);
      const mid = inout.keys[midIndex];
      close(mid.t, dt / 2, 1e-12, `${label} midpoint t`);
      close(mid.v, 0.5, 1e-12, `${label} midpoint v`);
      close(mid.hl[0], -mid.hr[0], 1e-12, `${label} midpoint hl[0] = -hr[0]`);
      close(mid.hl[1], -mid.hr[1], 1e-12, `${label} midpoint hl[1] = -hr[1]`);
      inout.keys.forEach((key, i) => {
        if (i < midIndex) assert.ok(key.t < dt / 2, `${label}: IN key ${i} before midpoint`);
        if (i > midIndex) assert.ok(key.t > dt / 2, `${label}: OUT key ${i} after midpoint`);
      });

      // Parametric C1 + equal dy/dx slope across the midpoint on exported segments,
      // and exact endpoint values (0 at x=0, 0.5 at x=0.5, 1 at x=1).
      const segments = physics.planToSegments(inout, dt, 1);
      assert.ok(model.validSegments(segments), `${label}: validSegments`);
      close(segments[0][0][0], 0, 0, `${label} start x`);
      close(segments[0][0][1], 0, 0, `${label} start y`);
      close(segments[segments.length - 1][3][0], 1, 0, `${label} end x`);
      close(segments[segments.length - 1][3][1], 1, 0, `${label} end y`);
      const segIndex = segments.findIndex((seg) => Math.abs(seg[3][0] - 0.5) < 1e-12);
      assert.ok(segIndex >= 0 && segIndex + 1 < segments.length, `${label}: segment boundary at x=0.5`);
      const left = segments[segIndex];
      const right = segments[segIndex + 1];
      close(left[3][1], 0.5, 1e-12, `${label} segment midpoint y`);
      for (let axis = 0; axis < 2; axis += 1) {
        close(cubicDeriv(left, 1, axis), cubicDeriv(right, 0, axis), 1e-12, `${label} parametric C1 axis ${axis}`);
      }
      close(multiYAtX(segments, 0), 0, 1e-12, `${label} y(0)`);
      close(multiYAtX(segments, 0.5), 0.5, 1e-12, `${label} y(0.5)`);
      close(multiYAtX(segments, 1), 1, 1e-12, `${label} y(1)`);

      // INOUT is symmetric under time/value mirroring.
      assertPlansClose(physics.mirror(inout, 1, dt), inout, 1e-12, `${label} mirror symmetry`);
    });
  });
});

test('INOUT maps mirrored half onto [0, dt/2]x[0, 0.5] and OUT half onto [dt/2, dt]x[0.5, 1]', () => {
  const builders = [
    ['ELASTIC', physics.boundOut, { amp: 120, stiff: 60, settle: 40 }],
    ['BOUNCE', physics.ballOut, { bounce: 70, heavy: 30 }],
    ['ELASTIC', physics.attackOut, { mode: 'attack', overshoot: 1 }],
    ['ELASTIC', physics.returnOut, { mode: 'return', overshoot: 1.25 }]
  ];
  builders.forEach(([kind, builder, params], index) => {
    [4, 5, 24, 61].forEach((dt) => {
      const label = `halves(${kind}#${index}, dt=${dt})`;
      const halfDt = dt / 2;
      const half = builder(0.5, halfDt, params);
      const expected = physics.composeInOut(half, 1, dt);
      const actual = physics.plan(kind, 1, dt, Object.assign({ side: 'INOUT' }, params));
      assertPlansClose(actual, expected, 1e-12, label);
      // Every OUT-half key is the half-scale OUT key shifted by (+dt/2, +0.5).
      const offset = actual.keys.length - half.keys.length;
      half.keys.forEach((key, i) => {
        const shifted = actual.keys[offset + i];
        close(shifted.t, halfDt + key.t, 1e-12, `${label} out key ${i} t`);
        close(shifted.v, 0.5 + key.v, 1e-12, `${label} out key ${i} v`);
        const mirrored = actual.keys[half.keys.length - 1 - i];
        close(mirrored.t, halfDt - key.t, 1e-12, `${label} in key ${i} t`);
        close(mirrored.v, 0.5 - key.v, 1e-12, `${label} in key ${i} v`);
      });
    });
  });
  // Negative / scaled deltas hit dv / 2 at the midpoint; degenerate amp stays null on every side.
  const negative = physics.plan('ELASTIC', -2, 30, { side: 'INOUT' });
  assertGeometry(negative, 30, 'INOUT negative dv');
  const negMid = negative.keys.find((key) => Math.abs(key.t - 15) < 1e-12);
  close(negMid.v, -1, 1e-12, 'INOUT negative midpoint');
  assert.strictEqual(physics.plan('ELASTIC', 1, 30, { side: 'INOUT', amp: 0 }), null, 'INOUT amp=0');
  assert.strictEqual(physics.plan('ELASTIC', 1, 2, { side: 'INOUT', amp: 0 }), null, 'INOUT dt=2 amp=0');
  // Unknown sides still fall back to OUT.
  assertPlansClose(
    physics.plan('ELASTIC', 1, 30, { side: 'SIDEWAYS' }),
    physics.plan('ELASTIC', 1, 30, { side: 'OUT' }),
    0,
    'unknown side falls back to OUT'
  );
});

test('four easing wheel modes produce finite, endpoint-exact, monotonic-time plans', () => {
  const modes = ['linear', 'attack', 'return', 'yoyo'];
  const sides = ['OUT', 'IN', 'INOUT'];
  modes.forEach((mode) => {
    sides.forEach((side) => {
      SWEEP_DT.forEach((dt) => {
        [0, 1.5].forEach((overshoot) => {
          const label = `mode=${mode} side=${side} dt=${dt} os=${overshoot}`;
          const params = { mode, side, overshoot, hold: 0.25 };
          const plan = physics.plan('ELASTIC', 1, dt, params);
          assert.ok(plan, `${label}: plan must exist`);
          assertGeometry(plan, dt, label);
          const endValue = mode === 'yoyo' ? 0 : 1;
          const segments = physics.planToSegments(plan, dt, endValue);
          assert.ok(Array.isArray(segments) && segments.length >= 1, `${label}: segments`);
          assert.ok(model.validSegments(normalizedEndpoints(segments)), `${label}: validSegments`);
          close(segments[0][0][1], 0, 0, `${label} exact start value`);
          close(segments[segments.length - 1][3][1], endValue, 0, `${label} exact end value`);
          close(multiYAtX(segments, 0), 0, 1e-12, `${label} y(0)`);
          close(multiYAtX(segments, 1), endValue, 1e-12, `${label} y(1)`);
          // params.mode wins regardless of the physics family.
          assertPlansClose(physics.plan('BOUNCE', 1, dt, params), plan, 0, `${label} family-independent`);
        });
      });
    });
  });
});

test('linear mode is a straight interpolation with no extra keys', () => {
  ['OUT', 'IN', 'INOUT'].forEach((side) => {
    const plan = physics.plan('ELASTIC', 1, 48, { mode: 'linear', side });
    assertHostPayload(plan, 48, `linear ${side}`);
    assert.strictEqual(plan.keys.length, 0, `linear ${side}: no extra keys`);
    assert.deepStrictEqual(plan.start, [0, 0]);
    assert.deepStrictEqual(plan.end, [0, 0]);
    const segments = physics.planToSegments(plan, 48, 1);
    assert.ok(model.validSegments(segments), `linear ${side}: validSegments`);
    for (let i = 0; i <= 32; i += 1) {
      const u = i / 32;
      close(multiYAtX(segments, u), u, 1e-12, `linear ${side} y(${u})`);
    }
  });
  assertPlansClose(physics.plan('LINEAR', 1, 48, {}), physics.plan('ELASTIC', 1, 48, { mode: 'linear' }), 0, 'LINEAR kind alias');
});

test('attack mode is front-loaded with strong settle and optional overshoot', () => {
  const clean = physics.plan('ELASTIC', 1, 60, { mode: 'attack' });
  assertGeometry(clean, 60, 'attack clean');
  const cleanSegs = physics.planToSegments(clean, 60, 1);
  let previous = 0;
  for (let i = 1; i <= 64; i += 1) {
    const y = multiYAtX(cleanSegs, i / 64);
    assert.ok(y >= previous - 1e-12, `attack clean must be monotone at ${i}`);
    assert.ok(y <= 1 + 1e-12, `attack clean must not overshoot at ${i}`);
    previous = y;
  }
  assert.ok(multiYAtX(cleanSegs, 0.25) > 0.5, 'attack clean is front-loaded (y(0.25) > 0.5)');
  assert.ok(multiYAtX(cleanSegs, 0.9) > 0.97, 'attack clean settles strongly (y(0.9) > 0.97)');

  const over = physics.plan('ELASTIC', 1, 60, { mode: 'attack', overshoot: 1.5 });
  assertGeometry(over, 60, 'attack overshoot');
  assert.ok(over.keys.some((key) => key.v > 1.2), 'attack overshoot exceeds target');
  close(over.keys[0].v, 1, 1e-12, 'attack crosses target exactly');
  const overSegs = physics.planToSegments(over, 60, 1);
  assert.ok(multiYAtX(overSegs, 0.25) > 0.5, 'attack overshoot stays front-loaded');
  close(multiYAtX(overSegs, 1), 1, 1e-12, 'attack overshoot lands on target');
  assertPlansClose(physics.plan('ATTACK', 1, 60, { overshoot: 1.5 }), over, 0, 'ATTACK kind alias');
  assertPlansClose(physics.plan('ELASTIC', 1, 60, { mode: 'ATTACK', overshoot: 1.5 }), over, 0, 'case-insensitive mode');
});

test('return mode overshoots past the target then returns onto it', () => {
  const base = physics.plan('ELASTIC', 1, 60, { mode: 'return' });
  assertGeometry(base, 60, 'return default');
  const peak = Math.max.apply(null, base.keys.map((key) => key.v));
  assert.ok(peak > 1.05, `return default must overshoot target (peak=${peak})`);
  close(base.keys[0].v, 1, 1e-12, 'return crosses target exactly');
  const segs = physics.planToSegments(base, 60, 1);
  assert.ok(multiYAtX(segs, 0.85) > 1, 'return is still above target at 85%');
  close(multiYAtX(segs, 1), 1, 1e-12, 'return lands exactly on target');

  const small = physics.plan('ELASTIC', 1, 60, { mode: 'return', overshoot: 0.5 });
  const large = physics.plan('ELASTIC', 1, 60, { mode: 'return', overshoot: 2 });
  const peakOf = (pl) => Math.max.apply(null, pl.keys.map((key) => key.v));
  assert.ok(peakOf(small) < peakOf(base) && peakOf(base) < peakOf(large), 'return overshoot scales peak');

  const flat = physics.plan('ELASTIC', 1, 60, { mode: 'return', overshoot: 0 });
  assertGeometry(flat, 60, 'return overshoot=0');
  const flatSegs = physics.planToSegments(flat, 60, 1);
  for (let i = 0; i <= 32; i += 1) {
    const y = multiYAtX(flatSegs, i / 32);
    assert.ok(y >= -1e-12 && y <= 1 + 1e-12, `return overshoot=0 stays in [0, 1] at ${i}`);
  }
  // Mirrored IN return dips below 0 before accelerating into the target.
  const inPlan = physics.plan('ELASTIC', 1, 60, { mode: 'return', side: 'IN' });
  assertGeometry(inPlan, 60, 'return IN');
  assert.ok(inPlan.keys.some((key) => key.v < 0), 'return IN anticipates below 0');
  assertPlansClose(physics.plan('RETURN', 1, 60, {}), base, 0, 'RETURN kind alias');
});

test('yoyo mode goes to a configurable peak, holds flat, and returns to start', () => {
  const plain = physics.plan('ELASTIC', 1, 60, { mode: 'yoyo' });
  assertGeometry(plain, 60, 'yoyo default');
  assert.strictEqual(plain.keys.length, 1, 'yoyo without hold uses one peak key');
  close(plain.keys[0].v, 1, 1e-12, 'yoyo default peak hits target');
  const plainSegs = physics.planToSegments(plain, 60, 0);
  close(multiYAtX(plainSegs, 0), 0, 1e-12, 'yoyo starts at 0');
  close(multiYAtX(plainSegs, 1), 0, 1e-12, 'yoyo returns to 0');
  assert.ok(multiYAtX(plainSegs, plain.keys[0].t / 60) > 0.99, 'yoyo reaches peak');

  const held = physics.plan('ELASTIC', 1, 60, { mode: 'yoyo', hold: 0.3, peak: 1.5 });
  assertGeometry(held, 60, 'yoyo hold');
  assert.strictEqual(held.keys.length, 2, 'yoyo with hold uses two peak keys');
  close(held.keys[0].v, 1.5, 1e-12, 'yoyo peak scales');
  close(held.keys[1].v, 1.5, 1e-12, 'yoyo hold stays at peak');
  close(held.keys[1].t - held.keys[0].t, 18, 1e-12, 'yoyo hold span = hold * dt');
  const heldSegs = physics.planToSegments(held, 60, 0);
  for (let i = 0; i <= 16; i += 1) {
    const u = (held.keys[0].t + (held.keys[1].t - held.keys[0].t) * (i / 16)) / 60;
    close(multiYAtX(heldSegs, u), 1.5, 1e-12, `yoyo flat hold at ${u}`);
  }
  close(multiYAtX(heldSegs, 1), 0, 1e-12, 'yoyo hold returns to 0');

  // INOUT yoyo is time-symmetric about dt / 2.
  const sym = physics.plan('ELASTIC', 1, 60, { mode: 'yoyo', side: 'INOUT', hold: 0.2 });
  assertGeometry(sym, 60, 'yoyo INOUT');
  close(sym.keys[0].t + sym.keys[1].t, 60, 1e-12, 'yoyo INOUT symmetric peak times');
  close(sym.start[0], -sym.end[0], 1e-12, 'yoyo INOUT symmetric endpoint handles');
  assert.strictEqual(physics.plan('ELASTIC', 1, 60, { mode: 'yoyo', peak: 0 }), null, 'yoyo peak=0 is degenerate');
  assertPlansClose(physics.plan('YOYO', 1, 60, { hold: 0.3, peak: 1.5 }), held, 0, 'YOYO kind alias');
});

test('omitted mode preserves legacy plans and unknown mode is refused with a reason', () => {
  assertPlansClose(physics.plan('ELASTIC', 1, 30, { amp: 80, stiff: 60, settle: 40 }), physics.boundOut(1, 30, { amp: 80, stiff: 60, settle: 40 }), 0, 'legacy elastic');
  assertPlansClose(physics.plan('BOUNCE', 1, 30, { bounce: 60 }), physics.ballOut(1, 30, { bounce: 60 }), 0, 'legacy bounce');
  assertPlansClose(physics.plan('ELASTIC', 1, 30, { mode: '' }), physics.boundOut(1, 30, {}), 0, 'empty mode = legacy');
  const unknown = physics.planDetailed('ELASTIC', 1, 30, { mode: 'wobble' });
  assert.strictEqual(unknown.plan, null);
  assert.strictEqual(unknown.reason, physics.REASONS.UNKNOWN_MODE);
  assert.strictEqual(physics.planDetailed('NOPE', 1, 30, {}).reason, physics.REASONS.UNKNOWN_KIND);
  assert.strictEqual(physics.planDetailed('ELASTIC', 0, 30, {}).reason, physics.REASONS.INVALID_DELTA);
  assert.strictEqual(physics.planDetailed('ELASTIC', 1, 30, { amp: 0 }).reason, physics.REASONS.DEGENERATE);
  assert.strictEqual(physics.planDetailed('BEZIER', 1, 30, { seg4: [0.4, 0, 0.6, 1] }).reason, physics.REASONS.NO_SPLIT_NEEDED);
  assert.strictEqual(physics.planDetailed('BEZIER', 1, 30, { seg4: [0.4, 0] }).reason, physics.REASONS.INVALID_BEZIER);
});

test('framesFromSpan is exact and unknown dt never falls back to a 2s guess', () => {
  assert.strictEqual(physics.framesFromSpan(2, 30), 60);
  assert.strictEqual(physics.framesFromSpan(1.6, 25), 40);
  assert.strictEqual(physics.framesFromSpan(100 / 30, 30), 100);
  assert.strictEqual(physics.framesFromSpan(10, 29.97), 300);
  assert.strictEqual(physics.framesFromSpan(0.1, 24), 2);
  assert.strictEqual(physics.framesFromSpan(5, 60), 300);
  [
    [null, 30], [undefined, 30], ['', 30], [NaN, 30], [Infinity, 30], [0, 30], [-2, 30],
    [2, null], [2, undefined], [2, NaN], [2, 0], [2, -30], [2, Infinity],
    [0.01, 30], [0.5, 1], [1 / 24, 24]
  ].forEach(([span, fps]) => {
    assert.strictEqual(physics.framesFromSpan(span, fps), null, `framesFromSpan(${span}, ${fps}) must be null`);
  });
  assert.deepStrictEqual(physics.framesFromSpanDetailed(1.5, 30), { frames: 45, reason: null });
  assert.strictEqual(physics.framesFromSpanDetailed(null, 30).reason, physics.REASONS.INVALID_SPAN);
  assert.strictEqual(physics.framesFromSpanDetailed(2, null).reason, physics.REASONS.INVALID_FPS);
  assert.strictEqual(physics.framesFromSpanDetailed(0.01, 30).reason, physics.REASONS.SPAN_TOO_SHORT);

  // Planner refuses to guess when dt is unknown (no silent 2s / 60-frame assumption).
  [null, undefined].forEach((dt) => {
    const detailed = physics.planDetailed('ELASTIC', 1, dt, {});
    assert.strictEqual(detailed.plan, null, `unknown dt=${dt} must not plan`);
    assert.strictEqual(detailed.reason, physics.REASONS.INVALID_SPAN);
    assert.strictEqual(physics.plan('ELASTIC', 1, dt, { fps: 30 }), null, 'fps without span stays unknown');
    assert.strictEqual(physics.planDetailed('ELASTIC', 1, dt, { spanSec: 1.5 }).reason, physics.REASONS.INVALID_FPS);
  });
  // Explicit spanSec + fps resolves exactly when dtFrames is omitted, never overriding a bad explicit dt.
  assertPlansClose(
    physics.plan('ELASTIC', 1, null, { spanSec: 1.5, fps: 30 }),
    physics.plan('ELASTIC', 1, 45, {}),
    0,
    'spanSec + fps resolves 45 frames'
  );
  assert.strictEqual(physics.plan('ELASTIC', 1, 1, { spanSec: 1.5, fps: 30 }), null, 'explicit invalid dt is not overridden');
});

test('overshoot param (0..2) drives elastic, bezier and return plans with safe clamping', () => {
  // Elastic: default 1 is byte-identical; 2 doubles the first overshoot peak; 0 removes it.
  const eBase = physics.boundOut(1, 60, { amp: 100 });
  const eOne = physics.boundOut(1, 60, { amp: 100, overshoot: 1 });
  const eTwo = physics.boundOut(1, 60, { amp: 100, overshoot: 2 });
  const eHalf = physics.boundOut(1, 60, { amp: 100, overshoot: 0.5 });
  assertPlansClose(eOne, eBase, 0, 'elastic overshoot=1 identical to omitted');
  close(eTwo.keys[1].v - 1, 2 * (eBase.keys[1].v - 1), 1e-12, 'elastic overshoot=2 doubles first peak');
  close(eHalf.keys[1].v - 1, 0.5 * (eBase.keys[1].v - 1), 1e-12, 'elastic overshoot=0.5 halves first peak');
  assertGeometry(eTwo, 60, 'elastic overshoot=2');
  assert.strictEqual(physics.boundOut(1, 60, { amp: 100, overshoot: 0 }), null, 'elastic overshoot=0');
  assert.strictEqual(physics.boundOut(1, 60, { amp: 100, overshoot: -3 }), null, 'elastic overshoot clamps to 0');
  assertPlansClose(physics.boundOut(1, 60, { amp: 100, overshoot: 99 }), eTwo, 0, 'elastic overshoot clamps to 2');
  assertPlansClose(physics.boundOut(1, 60, { amp: 100, overshoot: NaN }), eBase, 0, 'elastic NaN overshoot -> default');
  assertPlansClose(physics.boundOut(1, 60, { amp: 100, overshoot: Infinity }), eBase, 0, 'elastic Infinity overshoot -> default');

  // Bezier: overshoot scales excursion beyond the [0, 1] chord.
  const seg = [0.3, 1.6, 0.6, 1];
  const bBase = physics.bezierPlan(seg, 40, 1);
  const bOne = physics.bezierPlan(seg, 40, 1, { overshoot: 1 });
  const bTwo = physics.bezierPlan(seg, 40, 1, { overshoot: 2 });
  const bThirdArg = physics.bezierPlan(seg, 40, { overshoot: 2 });
  assertPlansClose(bOne, bBase, 0, 'bezier overshoot=1 identical');
  assertPlansClose(bThirdArg, bTwo, 0, 'bezier params as 3rd argument');
  assertGeometry(bTwo, 40, 'bezier overshoot=2');
  assert.ok(Math.max.apply(null, bTwo.keys.map((k) => k.v)) > Math.max.apply(null, bBase.keys.map((k) => k.v)), 'bezier overshoot=2 raises peak');
  assert.strictEqual(physics.bezierPlan(seg, 40, 1, { overshoot: 0 }), null, 'bezier overshoot=0 needs no split');
  assertPlansClose(physics.bezierPlan(seg, 40, 1, { overshoot: 50 }), bTwo, 0, 'bezier overshoot clamps to 2');
  const bExtreme = physics.bezierPlan([0.05, 8, 0.95, 8], 40, 1, { overshoot: 2 });
  assertGeometry(bExtreme, 40, 'bezier extreme overshoot');
  assert.ok(model.validSegments(physics.planToSegments(bExtreme, 40, 1)), 'bezier extreme stays inside canvas');
  const bPlan = physics.plan('BEZIER', 1, 40, { overshoot: 1.5 });
  assertGeometry(bPlan, 40, 'plan BEZIER default curve');
  assertPlansClose(physics.plan('BEZIER', 2, 40, { seg4: seg, overshoot: 1.5 }), physics.plan('BEZIER', 2, 40, { points: seg, overshoot: 1.5 }), 0, 'points alias');
});

test('amp ceiling is 400 with safe clamping', () => {
  const a100 = physics.boundOut(1, 60, { amp: 100 });
  const a400 = physics.boundOut(1, 60, { amp: 400 });
  assertGeometry(a400, 60, 'amp=400');
  close(a400.keys[1].v - 1, 4 * (a100.keys[1].v - 1), 1e-12, 'amp=400 quadruples first peak vs 100');
  assertPlansClose(physics.boundOut(1, 60, { amp: 401 }), a400, 0, 'amp=401 clamps to 400');
  assertPlansClose(physics.boundOut(1, 60, { amp: 1e9 }), a400, 0, 'amp=1e9 clamps to 400');
  assertPlansClose(physics.boundOut(1, 60, { amp: Infinity }), a100, 0, 'amp=Infinity falls back to 100');
  SWEEP_DT.forEach((dt) => {
    const extreme = physics.plan('ELASTIC', 1, dt, { amp: 400, overshoot: 2, stiff: 100, settle: 0 });
    assertGeometry(extreme, dt, `amp=400 os=2 dt=${dt}`);
    const segments = physics.planToSegments(extreme, dt, 1);
    assert.ok(model.validSegments(segments), `amp=400 os=2 dt=${dt}: inside canvas limits`);
    const inout = physics.plan('ELASTIC', 1, dt, { amp: 400, overshoot: 2, side: 'INOUT' });
    assertGeometry(inout, dt, `amp=400 os=2 INOUT dt=${dt}`);
  });
});

test('300+ combination sweep: 0 exceptions, 0 NaN, every plan valid', () => {
  const kinds = ['ELASTIC', 'BOUNCE', 'BEZIER'];
  const modes = [undefined, 'linear', 'attack', 'return', 'yoyo'];
  const sides = ['OUT', 'IN', 'INOUT'];
  const amps = [0, 100, 400, 1000, NaN];
  const overshoots = [0, 0.5, 1, 2, 99, -3, NaN, Infinity];
  let total = 0;
  let planned = 0;
  let refused = 0;
  kinds.forEach((kind) => {
    modes.forEach((mode) => {
      sides.forEach((side) => {
        SWEEP_DT.forEach((dt) => {
          amps.forEach((amp, ai) => {
            overshoots.forEach((overshoot, oi) => {
              total += 1;
              const label = `sweep#${total}(${kind},${mode},${side},dt=${dt},amp=${amp},os=${overshoot})`;
              const params = {
                side,
                amp,
                overshoot,
                stiff: (ai * 25) % 101,
                settle: (oi * 15) % 101,
                bounce: (oi * 20) % 101,
                heavy: (ai * 30) % 101,
                hold: (oi % 5) * 0.25,
                peak: (oi % 4) * 0.75
              };
              if (mode !== undefined) params.mode = mode;
              let detailed;
              try {
                detailed = physics.planDetailed(kind, 1, dt, params);
              } catch (error) {
                assert.fail(`${label} threw: ${error && error.stack ? error.stack : error}`);
              }
              assertAllFinite(detailed, `${label}.detailed`);
              if (detailed.plan === null) {
                refused += 1;
                assert.ok(typeof detailed.reason === 'string' && detailed.reason.length > 0, `${label}: null plan must carry a reason`);
                return;
              }
              planned += 1;
              assert.strictEqual(detailed.reason, null, `${label}: non-null plan has null reason`);
              assertGeometry(detailed.plan, dt, label);
              const endValue = mode === 'yoyo' ? 0 : 1;
              const segments = physics.planToSegments(detailed.plan, dt, endValue);
              assert.ok(Array.isArray(segments) && segments.length >= 1, `${label}: segments`);
              assertAllFinite(segments, `${label}.segments`);
              assert.ok(model.validSegments(normalizedEndpoints(segments)), `${label}: validSegments`);
            });
          });
        });
      });
    });
  });
  assert.ok(total >= 300, `sweep must cover at least 300 combinations (ran ${total})`);
  assert.ok(planned > refused, `most sweep combinations should plan (planned=${planned}, refused=${refused})`);
  process.stdout.write(`# sweep: ${total} combinations, ${planned} planned, ${refused} refused with reason\n`);
});

process.stdout.write(`1..${passed}\n`);
process.stdout.write(`PASS ${passed} physics-plan tests\n`);
