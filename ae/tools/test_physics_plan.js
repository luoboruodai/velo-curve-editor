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

test('frozen public API shape and VERSION', () => {
  assert.strictEqual(physics.VERSION, '1.3.0');
  ['boundOut', 'ballOut', 'mirror', 'plan', 'bezierPlan', 'planToSegments'].forEach((name) => {
    assert.strictEqual(typeof physics[name], 'function', `VeloPhysics.${name}`);
  });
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
  assertPlansClose(clamped, physics.boundOut(1, 30, { amp: 100, stiff: 100, settle: 0, main: 1 }), 1e-12, 'clamped bound params');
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
  assert.strictEqual(browserWindow.VeloPhysics.VERSION, '1.3.0');
  assert.ok(browserContext.VeloPhysics, 'global VeloPhysics exposed in browser context');

  // ExtendScript $.evalFile: no module, no window, no globalThis; $ is the dollar object.
  const extendGlobal = {};
  const extendContext = { $: { global: extendGlobal }, globalThis: undefined };
  vm.runInNewContext(source, extendContext, { filename: SOURCE_PATH });
  const fromExtend = extendContext.VeloPhysics || extendGlobal.VeloPhysics;
  assert.ok(fromExtend, 'VeloPhysics exposed under ExtendScript-like context');
  assert.strictEqual(fromExtend, extendGlobal.VeloPhysics, '$.global.VeloPhysics matches');
  assert.strictEqual(fromExtend.VERSION, '1.3.0');
  const plan = fromExtend.plan('BOUNCE', 1, 30, { side: 'IN' });
  assertValidPlan(plan, 1, 30, 'ExtendScript-context plan');
});

process.stdout.write(`1..${passed}\n`);
process.stdout.write(`PASS ${passed} physics-plan tests\n`);
