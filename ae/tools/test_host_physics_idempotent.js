#!/usr/bin/env node
'use strict';

// Regression suite for hostscript.jsx P1/P2 audit fixes:
//   P1-1 sparse physics re-apply keyframe explosion (2 -> 9 -> 65)
//   P1-2 sub-segment delta-v in applyPhysicsSpan speed magnitude
//   P1-4 per-span dtFrames / frameScale mismatch across multi-span selections
//   P1-5 single-segment Bezier dense-baked on 2D / Color properties
//   P1-6 upward overshoot (y > 1) dropped by the spatial-overshoot guard
//   P1-8 clearBaked / easeTargets writing on locked layers
//   P2-2 applyBaked 512-cap stacking on re-apply
//   P2-3 easeCopyPaste value restore rewriting protected passthrough keys
//   Live-preview single-undo API (applyPreview / revertPreview)

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HOST_JSX_PATH = process.env.VELO_HOST_JSX
  ? path.resolve(process.env.VELO_HOST_JSX)
  : path.join(__dirname, '../VeloAE/jsx/hostscript.jsx');

let checks = 0;
const failures = [];

function check(condition, message, detail) {
  checks += 1;
  if (condition) {
    console.log(`ok ${checks} - ${message}`);
    return true;
  }
  failures.push({ index: checks, message, detail });
  console.log(`not ok ${checks} - ${message}`);
  if (detail !== undefined) {
    const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
    console.log(`  # ${text.replace(/\n/g, '\n  # ')}`);
  }
  return false;
}

function close(actual, expected, tolerance, message) {
  const ok = typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
  return check(ok, message, `expected ${expected} +/- ${tolerance}, got ${actual}`);
}

function scenario(title, fn) {
  console.log(`# --- ${title} ---`);
  try {
    fn();
  } catch (error) {
    check(false, `${title} completed without uncaught harness exception`, error && error.stack ? error.stack : String(error));
  }
}

// ---------------------------------------------------------------------------
// Mock After Effects ExtendScript DOM (with snapshot-based undo stack)
// ---------------------------------------------------------------------------

const KeyframeInterpolationType = { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 };
const PropertyValueType = {
  NO_VALUE: 0,
  ThreeD_SPATIAL: 6413,
  ThreeD: 6414,
  TwoD_SPATIAL: 6415,
  TwoD: 6416,
  OneD: 6417,
  COLOR: 6418
};
const PropertyType = { PROPERTY: 1, NAMED_GROUP: 2, INDEXED_GROUP: 3 };

// ExtendScript's `instanceof Array` only matches arrays created in the host's own realm, so every
// array handed across the vm boundary must be constructed inside the active vm context.
let activeContext = null;
function clone(value) {
  if (value === undefined) return undefined;
  const text = JSON.stringify(value);
  return activeContext ? vm.runInContext(`(${text})`, activeContext) : JSON.parse(text);
}

class KeyframeEase {
  constructor(speed, influence) {
    if (typeof speed !== 'number' || !Number.isFinite(speed)) {
      throw new Error(`KeyframeEase speed must be finite, got ${speed}`);
    }
    if (typeof influence !== 'number' || !Number.isFinite(influence)
      || influence < 0.1 - 1e-9 || influence > 100 + 1e-9) {
      throw new Error(`KeyframeEase influence out of AE range [0.1, 100]: ${influence}`);
    }
    this.speed = speed;
    this.influence = influence;
  }
}

class AVLayer {
  constructor(options = {}) {
    this.name = options.name || 'Layer 1';
    this.index = options.index || 1;
    this.stretch = options.stretch === undefined ? 100 : options.stretch;
    this.locked = options.locked === true;
  }
}

const SNAPSHOT_ARRAYS = [
  'times', 'values', 'inEase', 'outEase', 'inType', 'outType', 'labels',
  'inSpatialTangent', 'outSpatialTangent', 'roving',
  'temporalContinuous', 'temporalAutoBezier', 'spatialContinuous', 'spatialAutoBezier'
];

class Property {
  constructor(options = {}) {
    this.name = options.name || 'Slider';
    this.matchName = options.matchName || `ADBE ${this.name}`;
    this.propertyType = PropertyType.PROPERTY;
    this.canVaryOverTime = true;
    this.layer = new AVLayer({ stretch: options.stretch, locked: options.locked === true });
    this.expressionEnabled = options.expressionEnabled === true;
    this.propertyDepth = 2;

    this.times = (options.times || [0, 1]).slice();
    this.values = (options.values || [0, 100]).map((v) => (Array.isArray(v) ? v.slice() : v));
    this.dimensions = typeof this.values[0] === 'number' ? 1 : this.values[0].length;
    this.isSpatial = options.isSpatial === true;
    if (options.propertyValueType !== undefined) {
      this.propertyValueType = options.propertyValueType;
    } else if (this.isSpatial) {
      this.propertyValueType = this.dimensions === 2 ? PropertyValueType.TwoD_SPATIAL : PropertyValueType.ThreeD_SPATIAL;
    } else if (typeof this.values[0] === 'number') {
      this.propertyValueType = PropertyValueType.OneD;
    } else {
      this.propertyValueType = this.dimensions === 2 ? PropertyValueType.TwoD : PropertyValueType.ThreeD;
    }
    this.easeDimensions = options.easeDimensions
      || ((this.isSpatial || this.propertyValueType === PropertyValueType.COLOR) ? 1 : this.dimensions);

    this.hasMin = false;
    this.hasMax = false;
    const count = this.times.length;
    const pick = (arr, fallback) => Array.from({ length: count }, (_, i) => (
      arr && arr[i] !== undefined ? structuredClone(arr[i]) : fallback()
    ));
    this.inEase = pick(options.inEase, () => this.defaultEaseSide());
    this.outEase = pick(options.outEase, () => this.defaultEaseSide());
    this.inType = pick(options.inType, () => KeyframeInterpolationType.BEZIER);
    this.outType = pick(options.outType, () => KeyframeInterpolationType.BEZIER);
    this.labels = pick(options.labels, () => 0);
    this.inSpatialTangent = pick(null, () => this.zeroVec());
    this.outSpatialTangent = pick(null, () => this.zeroVec());
    this.roving = pick(null, () => false);
    this.temporalContinuous = pick(options.temporalContinuous, () => false);
    this.temporalAutoBezier = pick(null, () => false);
    this.spatialContinuous = pick(null, () => false);
    this.spatialAutoBezier = pick(null, () => false);
    this.selectedKeys = options.selectedKeys
      ? options.selectedKeys.slice().sort((a, b) => a - b)
      : Array.from({ length: count }, (_, i) => i + 1);

    this.app = null;
    this.easeWrites = [];
    this.mutationsOutsideUndo = [];
  }

  get numKeys() { return this.times.length; }
  zeroVec() { return Array.from({ length: this.dimensions }, () => 0); }
  defaultEaseSide() { return Array.from({ length: this.easeDimensions }, () => ({ speed: 0, influence: 100 / 3 })); }

  snapshot() {
    const state = { selectedKeys: this.selectedKeys.slice() };
    for (const key of SNAPSHOT_ARRAYS) state[key] = structuredClone(this[key]);
    return state;
  }

  restore(state) {
    this.selectedKeys = state.selectedKeys.slice();
    for (const key of SNAPSHOT_ARRAYS) this[key] = structuredClone(state[key]);
  }

  idx(k, method) {
    if (!Number.isInteger(k) || k < 1 || k > this.times.length) {
      throw new Error(`${method}: key index ${k} out of range 1..${this.times.length}`);
    }
    return k - 1;
  }

  guard(method) {
    if (this.app && this.app.undoDepth <= 0) this.mutationsOutsideUndo.push(method);
    if (this.layer.locked) throw new Error(`${method}: layer "${this.layer.name}" is locked`);
  }

  propertyGroup() { return this.layer; }
  isInterpolationTypeValid() { return true; }
  keyTime(k) { return this.times[this.idx(k, 'keyTime')]; }
  keyValue(k) { return clone(this.values[this.idx(k, 'keyValue')]); }
  keyLabel(k) { return this.labels[this.idx(k, 'keyLabel')]; }
  keySelected(k) { return this.selectedKeys.indexOf(k) !== -1; }

  nearestKeyIndex(time) {
    let best = 0;
    for (let i = 1; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) < Math.abs(this.times[best] - time)) best = i;
    }
    return best + 1;
  }

  keyInTemporalEase(k) { return this.inEase[this.idx(k, 'keyInTemporalEase')].map((e) => new KeyframeEase(e.speed, e.influence)); }
  keyOutTemporalEase(k) { return this.outEase[this.idx(k, 'keyOutTemporalEase')].map((e) => new KeyframeEase(e.speed, e.influence)); }
  keyInInterpolationType(k) { return this.inType[this.idx(k, 'keyInInterpolationType')]; }
  keyOutInterpolationType(k) { return this.outType[this.idx(k, 'keyOutInterpolationType')]; }
  keyInSpatialTangent(k) { return clone(this.inSpatialTangent[this.idx(k, 'keyInSpatialTangent')]); }
  keyOutSpatialTangent(k) { return clone(this.outSpatialTangent[this.idx(k, 'keyOutSpatialTangent')]); }

  setLabelAtKey(k, label) { this.guard('setLabelAtKey'); this.labels[this.idx(k, 'setLabelAtKey')] = label; }

  setSelectedAtKey(k, selected) {
    this.guard('setSelectedAtKey');
    this.idx(k, 'setSelectedAtKey');
    const set = new Set(this.selectedKeys);
    if (selected) set.add(k); else set.delete(k);
    this.selectedKeys = [...set].sort((a, b) => a - b);
  }

  setTemporalEaseAtKey(k, incoming, outgoing) {
    this.guard('setTemporalEaseAtKey');
    const at = this.idx(k, 'setTemporalEaseAtKey');
    for (const side of [incoming, outgoing]) {
      if (!Array.isArray(side) || side.length !== this.easeDimensions) {
        throw new Error(`setTemporalEaseAtKey: ease length mismatch (expected ${this.easeDimensions})`);
      }
      for (const e of side) new KeyframeEase(e.speed, e.influence);
    }
    this.inEase[at] = incoming.map((e) => ({ speed: e.speed, influence: e.influence }));
    this.outEase[at] = outgoing.map((e) => ({ speed: e.speed, influence: e.influence }));
    this.easeWrites.push(k);
  }

  setTemporalContinuousAtKey(k, flag) { this.guard('setTemporalContinuousAtKey'); this.temporalContinuous[this.idx(k, 'setTemporalContinuousAtKey')] = !!flag; }
  setTemporalAutoBezierAtKey(k, flag) { this.guard('setTemporalAutoBezierAtKey'); this.temporalAutoBezier[this.idx(k, 'setTemporalAutoBezierAtKey')] = !!flag; }

  setInterpolationTypeAtKey(k, incoming, outgoing) {
    this.guard('setInterpolationTypeAtKey');
    const at = this.idx(k, 'setInterpolationTypeAtKey');
    this.inType[at] = incoming;
    this.outType[at] = outgoing;
  }

  setSpatialTangentsAtKey(k, incoming, outgoing) {
    this.guard('setSpatialTangentsAtKey');
    const at = this.idx(k, 'setSpatialTangentsAtKey');
    if (!this.isSpatial) throw new Error('setSpatialTangentsAtKey: property is not spatial');
    this.inSpatialTangent[at] = clone(incoming);
    this.outSpatialTangent[at] = clone(outgoing);
  }

  setSpatialContinuousAtKey(k, flag) { this.guard('setSpatialContinuousAtKey'); this.spatialContinuous[this.idx(k, 'setSpatialContinuousAtKey')] = !!flag; }
  setSpatialAutoBezierAtKey(k, flag) { this.guard('setSpatialAutoBezierAtKey'); this.spatialAutoBezier[this.idx(k, 'setSpatialAutoBezierAtKey')] = !!flag; }
  setRovingAtKey(k, flag) { this.guard('setRovingAtKey'); this.roving[this.idx(k, 'setRovingAtKey')] = !!flag; }

  setValueAtKey(k, value) {
    this.guard('setValueAtKey');
    this.values[this.idx(k, 'setValueAtKey')] = clone(value);
  }

  setValueAtTime(time, value) {
    this.guard('setValueAtTime');
    for (let i = 0; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) <= 1e-4) {
        this.values[i] = clone(value);
        return i + 1;
      }
    }
    let insertAt = this.times.length;
    for (let i = 0; i < this.times.length; i += 1) {
      if (this.times[i] > time) { insertAt = i; break; }
    }
    this.times.splice(insertAt, 0, time);
    this.values.splice(insertAt, 0, clone(value));
    this.inEase.splice(insertAt, 0, this.defaultEaseSide());
    this.outEase.splice(insertAt, 0, this.defaultEaseSide());
    this.inType.splice(insertAt, 0, KeyframeInterpolationType.BEZIER);
    this.outType.splice(insertAt, 0, KeyframeInterpolationType.BEZIER);
    this.labels.splice(insertAt, 0, 0);
    this.inSpatialTangent.splice(insertAt, 0, this.zeroVec());
    this.outSpatialTangent.splice(insertAt, 0, this.zeroVec());
    this.roving.splice(insertAt, 0, false);
    this.temporalContinuous.splice(insertAt, 0, false);
    this.temporalAutoBezier.splice(insertAt, 0, false);
    this.spatialContinuous.splice(insertAt, 0, false);
    this.spatialAutoBezier.splice(insertAt, 0, false);
    // Real AE selects keys newly created through setValueAtTime.
    this.selectedKeys = this.selectedKeys.map((k) => (k > insertAt ? k + 1 : k));
    this.selectedKeys.push(insertAt + 1);
    this.selectedKeys.sort((a, b) => a - b);
    return insertAt + 1;
  }

  removeKey(k) {
    this.guard('removeKey');
    const at = this.idx(k, 'removeKey');
    for (const arr of SNAPSHOT_ARRAYS) this[arr].splice(at, 1);
    // Real AE drops key selection after removeKey.
    this.selectedKeys = [];
  }

  keyIndexAt(time) {
    for (let i = 0; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) <= 1e-4) return i + 1;
    }
    return 0;
  }
}

class CompItem {
  constructor(properties, options = {}) {
    this.name = options.name || 'Physics Idempotency Comp';
    this.frameDuration = options.frameDuration || 1 / 24;
    this.selectedProperties = properties;
  }
}

function createApp(comp, properties) {
  return {
    version: '24.3.0x50',
    project: { activeItem: comp },
    undoGroups: 0,
    endGroups: 0,
    undoDepth: 0,
    undoNames: [],
    undoCalls: 0,
    undoStack: [],
    beginUndoGroup(name) {
      this.undoGroups += 1;
      this.undoDepth += 1;
      this.undoNames.push(String(name || ''));
      if (this.undoDepth === 1) {
        this.undoStack.push({
          name: String(name || ''),
          states: properties.map((p) => p.snapshot())
        });
      }
    },
    endUndoGroup() {
      this.endGroups += 1;
      this.undoDepth -= 1;
      if (this.undoDepth < 0) throw new Error('endUndoGroup without beginUndoGroup');
    },
    // Mirrors real After Effects (verified on AE 2026 26.5.4x3): there is NO app.undo();
    // Edit > Undo is app.executeCommand(16). Keeping the mock faithful prevents hostscript
    // from calling ExtendScript APIs that do not exist in the real host.
    executeCommand(commandId) {
      if (commandId !== 16) throw new Error('Unsupported command id: ' + commandId);
      this.undoCalls += 1;
      const entry = this.undoStack.pop();
      if (!entry) throw new Error('Nothing to undo');
      entry.states.forEach((state, i) => properties[i].restore(state));
    }
  };
}

function hostWith(properties, compOptions = {}) {
  const comp = new CompItem(properties, compOptions);
  const app = createApp(comp, properties);
  for (const prop of properties) prop.app = app;
  const source = fs.readFileSync(HOST_JSX_PATH, 'utf8');
  const context = vm.createContext({
    app,
    CompItem,
    Property,
    AVLayer,
    KeyframeEase,
    KeyframeInterpolationType,
    PropertyValueType,
    PropertyType
  });
  activeContext = context;
  for (const prop of properties) {
    prop.values = clone(prop.values);
    prop.inEase = clone(prop.inEase);
    prop.outEase = clone(prop.outEase);
    prop.inSpatialTangent = clone(prop.inSpatialTangent);
    prop.outSpatialTangent = clone(prop.outSpatialTangent);
  }
  const host = vm.runInNewContext(`${source}\nVeloAE;`, context);
  host.evaluate = (script) => vm.runInContext(script, context);
  return { host, app, comp };
}

function callRaw(host, script) {
  const raw = host.evaluate(script);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    check(false, 'host call returns a valid JSON string', String(raw));
    return { ok: false, error: 'Invalid JSON' };
  }
  const text = JSON.stringify(parsed);
  check(text.indexOf('Infinity') === -1 && text.indexOf('NaN') === -1, 'host call returns finite JSON');
  return parsed;
}

function call(host, method, payload) {
  const script = payload === undefined
    ? `VeloAE.${method}()`
    : `VeloAE.${method}(${JSON.stringify(payload)})`;
  return callRaw(host, script);
}

function sparseElasticPlan(dtFrames = 24, interiorKeys = 7) {
  const keys = [];
  for (let i = 1; i <= interiorKeys; i += 1) {
    const u = i / (interiorKeys + 1);
    keys.push({
      t: Number((u * dtFrames).toFixed(6)),
      v: u + 0.35 * Math.sin(2 * Math.PI * u),
      hl: [-1, 0.6],
      hr: [1, 0.6]
    });
  }
  return { start: [2, 0.8], end: [-2, 0.8], keys };
}

// ---------------------------------------------------------------------------
// (a) P1-1: sparse physics re-apply must not explode keyframes
// ---------------------------------------------------------------------------

scenario('P1-1: sparse physics apply twice keeps 9 keys (not 65)', () => {
  const prop = new Property({ name: 'Slider', times: [0, 1], values: [0, 100] });
  const { host, app } = hostWith([prop], { frameDuration: 1 / 24 });
  const payload = { plan: sparseElasticPlan(24, 7), dtFrames: 24 };

  const first = call(host, 'applyPhysics', payload);
  check(first.ok === true, 'First applyPhysics succeeds', first);
  check(prop.numKeys === 9, `First apply writes 9 keys (2 endpoints + 7 aux), got ${prop.numKeys}`);
  check(first.segmentCount === 1, 'First apply treats selection as a single span', first.segmentCount);

  const second = call(host, 'applyPhysics', payload);
  check(second.ok === true, 'Second applyPhysics succeeds', second);
  check(prop.numKeys === 9, `Second apply still has 9 keys (was 65 before fix), got ${prop.numKeys}`);
  check(second.segmentCount === 1, 'Second apply folds aux keys back into 1 span', second.segmentCount);
  check(second.removedKeys === 7, 'Second apply clears the 7 previous aux keys', second.removedKeys);
  check(prop.selectedKeys.length === 9, 'Selection stays contiguous after applyPhysics so follow-up apply() still works', prop.selectedKeys);

  // Even if the user explicitly selects every key (Cmd+A) before re-applying, folding must hold.
  prop.selectedKeys = Array.from({ length: prop.numKeys }, (_, i) => i + 1);
  const third = call(host, 'applyPhysics', payload);
  check(third.ok === true, 'Third applyPhysics after select-all succeeds', third);
  check(prop.numKeys === 9, `Third apply after select-all still has 9 keys, got ${prop.numKeys}`);
  check(third.segmentCount === 1, 'Third apply folds contiguous aux run into 1 span', third.segmentCount);
  check(prop.mutationsOutsideUndo.length === 0, 'No mutation happened outside an undo group', prop.mutationsOutsideUndo);
  check(app.undoGroups === app.endGroups, 'Undo groups stay balanced');

  // Regression guard: after applyPhysics, a follow-up baked apply() must still see a contiguous
  // selection and fold the physics aux keys instead of erroring or stacking.
  const samples = Array.from({ length: 33 }, (_, i) => i / 32);
  const followUp = call(host, 'apply', { mode: 'elastic', samples });
  check(followUp.ok === true, 'Baked apply() directly after applyPhysics() succeeds', followUp);
  check(followUp.segmentCount === 1 && prop.numKeys === 25,
    `Follow-up bake folds physics aux keys into 1 span (25 keys @24fps), got seg=${followUp.segmentCount}, keys=${prop.numKeys}`);
});

// ---------------------------------------------------------------------------
// (b) Sub-segment delta-v + P1-4: multi-span t=0,1,5s speed ratio 4.00, equal influence
// ---------------------------------------------------------------------------

scenario('P1-4 + delta-v: multi-span t=0,1,5s yields speed ratio 4.00 and equal influence', () => {
  const prop = new Property({ name: 'Slider', times: [0, 1, 5], values: [0, 100, 200] });
  const { host } = hostWith([prop], { frameDuration: 1 / 24 });
  // dtFrames = 24 matches ONLY the first 1s span; the 4s span must rescale from its own length.
  const plan = {
    start: [4, 0.8],
    end: [-4, -0.8],
    keys: [{ t: 12, v: 0.5, hl: [-4, -0.4], hr: [4, 0.4] }]
  };
  const result = call(host, 'applyPhysics', { plan, dtFrames: 24 });
  check(result.ok === true, 'Multi-span applyPhysics succeeds', result);
  check(result.segmentCount === 2, 'Both spans [0,1] and [1,5] are written', result.segmentCount);

  const k0 = prop.keyIndexAt(0);
  const k1 = prop.keyIndexAt(1);
  const k5 = prop.keyIndexAt(5);
  // Span [0,1] midpoint aux key is at t=0.5; span [1,5] midpoint aux key is at t=3.
  const kMidA = prop.keyIndexAt(0.5);
  const kMidB = prop.keyIndexAt(3);
  check(k0 && k1 && k5 && kMidA && kMidB, 'Expected endpoint and interior aux keys exist');

  const outA = prop.outEase[k0 - 1][0];
  const outB = prop.outEase[k1 - 1][0];
  close(outA.speed / outB.speed, 4.0, 1e-6, `Start out-speed ratio across 1s vs 4s span is 4.00 (got ${(outA.speed / outB.speed).toFixed(4)})`);
  close(outA.influence, outB.influence, 1e-6, 'Start out-influence is identical across spans');
  check(outA.influence > 0.1 && outA.influence < 100, `Start out-influence is unclamped (${outA.influence.toFixed(3)})`);

  const inA = prop.inEase[k1 - 1][0];
  const inB = prop.inEase[k5 - 1][0];
  close(inA.speed / inB.speed, 4.0, 1e-6, `End in-speed ratio across 1s vs 4s span is 4.00 (got ${(inA.speed / inB.speed).toFixed(4)})`);
  close(inA.influence, inB.influence, 1e-6, 'End in-influence is identical across spans');

  // Interior aux key: identical v (0.5) on both spans, so both whole-span and sub-segment delta
  // would agree here -- verify its in/out speeds scale 4x too and stay consistent with the plan.
  const midInA = prop.inEase[kMidA - 1][0];
  const midInB = prop.inEase[kMidB - 1][0];
  const midOutA = prop.outEase[kMidA - 1][0];
  const midOutB = prop.outEase[kMidB - 1][0];
  close(midInA.speed / midInB.speed, 4.0, 1e-6, 'Interior aux in-speed ratio is 4.00');
  close(midOutA.speed / midOutB.speed, 4.0, 1e-6, 'Interior aux out-speed ratio is 4.00');
  close(midInA.influence, midInB.influence, 1e-6, 'Interior aux in-influence is identical across spans');
  close(midOutA.influence, midOutB.influence, 1e-6, 'Interior aux out-influence is identical across spans');

  // Sub-segment delta-v regression: an interior key whose sub-segment delta differs strongly from the
  // whole-span delta must still use the whole-span delta (same speed as the start key with equal slope).
  const prop2 = new Property({ name: 'Slider', times: [0, 1], values: [0, 100] });
  const env2 = hostWith([prop2], { frameDuration: 1 / 24 });
  const steepPlan = {
    start: [4, 0.8],
    end: [-4, -0.8],
    keys: [{ t: 12, v: 0.98, hl: [-4, -0.8], hr: [4, 0.8] }]
  };
  const r2 = call(env2.host, 'applyPhysics', { plan: steepPlan, dtFrames: 24 });
  check(r2.ok === true, 'Steep-node applyPhysics succeeds', r2);
  const startOut = prop2.outEase[0][0].speed;
  const auxIn = prop2.inEase[1][0].speed;
  const auxOut = prop2.outEase[1][0].speed;
  const endIn = prop2.inEase[2][0].speed;
  // Every handle shares slope 0.8/4, so with whole-span delta all four speeds must be equal.
  close(auxIn, startOut, 1e-6, 'Aux in-speed uses whole-span delta (equals start out-speed, not 0.98x)');
  close(auxOut, startOut, 1e-6, 'Aux out-speed uses whole-span delta (equals start out-speed, not 0.02x)');
  close(endIn, startOut, 1e-6, 'End in-speed uses whole-span delta (equals start out-speed)');
});

// ---------------------------------------------------------------------------
// (c) P1-5: single-segment Bezier on 2D array writes 2 native keys, re-apply updates them
// ---------------------------------------------------------------------------

scenario('P1-5: single-segment Bezier on 2D array stays native (2 keys) and updates on re-apply', () => {
  const scale = new Property({ name: 'Scale', times: [0, 1], values: [[100, 100], [300, 200]] });
  const { host } = hostWith([scale], { frameDuration: 1 / 24 });
  const samples = Array.from({ length: 33 }, (_, i) => i / 32);

  const first = call(host, 'apply', { mode: 'bezier', points: [0.25, 0.1, 0.25, 1], samples });
  check(first.ok === true, 'First single-segment Bezier apply on 2D array succeeds', first);
  check(scale.numKeys === 2, `2D array keeps exactly 2 native keys (no dense bake), got ${scale.numKeys}`);
  check(first.nativeSegments === 1 && first.bakedSegments === 0, 'Routed through native path, not baked', {
    nativeSegments: first.nativeSegments, bakedSegments: first.bakedSegments
  });
  const firstOut = scale.outEase[0].map((e) => e.speed);
  const firstIn = scale.inEase[1].map((e) => e.speed);
  check(firstOut.every((s) => s !== 0) && firstIn.every((s) => Number.isFinite(s)), 'Native eases were written on both dimensions', {
    firstOut, firstIn
  });

  const second = call(host, 'apply', { mode: 'bezier', points: [0.5, 0, 0.5, 1], samples });
  check(second.ok === true, 'Second single-segment Bezier apply succeeds (not a silent no-op)', second);
  check(scale.numKeys === 2, `Re-apply still keeps 2 native keys, got ${scale.numKeys}`);
  const secondOut = scale.outEase[0].map((e) => e.speed);
  check(secondOut.some((s, i) => Math.abs(s - firstOut[i]) > 1e-6), 'Re-apply updates the outgoing ease speeds', {
    firstOut, secondOut
  });

  // Color (single-group, non-spatial array) must also stay native.
  const color = new Property({
    name: 'Color Control',
    propertyValueType: PropertyValueType.COLOR,
    times: [0, 1],
    values: [[0, 0, 0, 1], [1, 0.5, 0.25, 1]]
  });
  const colorEnv = hostWith([color], { frameDuration: 1 / 24 });
  const colorRes = call(colorEnv.host, 'apply', { mode: 'bezier', points: [0.3, 0.2, 0.7, 0.9], samples });
  check(colorRes.ok === true && color.numKeys === 2, `Color single-segment Bezier stays native (2 keys), got ${color.numKeys}`, colorRes);
});

// ---------------------------------------------------------------------------
// (d) P1-6: upward overshoot (y > 1) triggers spatial shape-preserving bake
// ---------------------------------------------------------------------------

scenario('P1-6: upward overshoot (y > 1) triggers spatial bake; monotonic curve stays native', () => {
  // Sample y(x) of the upward-overshoot Bezier so payload.samples matches payload.segments.
  const bezierY = (x1, y1, x2, y2, x) => {
    let t = x;
    for (let i = 0; i < 40; i += 1) {
      const m = 1 - t;
      const bx = 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t;
      const dx = 3 * m * m * x1 + 6 * m * t * (x2 - x1) + 3 * t * t * (1 - x2);
      if (Math.abs(dx) < 1e-12) break;
      t -= (bx - x) / dx;
      t = Math.min(1, Math.max(0, t));
    }
    const m = 1 - t;
    return 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t;
  };
  const samples = Array.from({ length: 65 }, (_, i) => {
    const u = i / 64;
    return i === 0 ? 0 : i === 64 ? 1 : bezierY(0.3, 1.4, 0.7, 1.4, u);
  });
  check(Math.max(...samples) > 1, 'Overshoot sample grid actually exceeds y=1', Math.max(...samples));

  const upPos = new Property({ name: 'Position', isSpatial: true, times: [0, 1], values: [[0, 0], [400, 0]] });
  const upEnv = hostWith([upPos], { frameDuration: 1 / 24 });
  const upSegments = [[[0, 0], [0.3, 1.4], [0.7, 1.4], [1, 1]]];
  const up = call(upEnv.host, 'apply', { mode: 'bezier', segments: upSegments, hiddenAnchors: [], samples });
  check(up.ok === true, 'Upward-overshoot segments apply succeeds', up);
  check(up.methods && up.methods[0] && up.methods[0].spatialSegments === 1,
    'Upward overshoot (y=1.4) flags the span as spatial', up.methods);
  check(up.bakedSegments === 1 && upPos.numKeys > 2,
    `Upward overshoot bakes interior keys to preserve overshoot (got ${upPos.numKeys} keys)`);
  check(upPos.values.some((v) => v[0] > 400), 'Baked keys actually overshoot above the endpoint value');

  // Interior anchor above the range (hidden anchor overshoot) must also trigger spatial bake.
  const anchorPos = new Property({ name: 'Position', isSpatial: true, times: [0, 1], values: [[0, 0], [400, 0]] });
  const anchorEnv = hostWith([anchorPos], { frameDuration: 1 / 24 });
  const anchorSegments = [
    [[0, 0], [0.2, 0.4], [0.3, 1.3], [0.5, 1.3]],
    [[0.5, 1.3], [0.7, 1.3], [0.8, 0.6], [1, 1]]
  ];
  const anchorRes = call(anchorEnv.host, 'apply', { mode: 'bezier', segments: anchorSegments, hiddenAnchors: [0.5], samples });
  check(anchorRes.ok === true && anchorRes.methods[0].spatialSegments === 1,
    'Overshooting hidden interior anchor also flags the span as spatial', anchorRes.methods);

  // Downward overshoot keeps working.
  const downPos = new Property({ name: 'Position', isSpatial: true, times: [0, 1], values: [[0, 0], [400, 0]] });
  const downEnv = hostWith([downPos], { frameDuration: 1 / 24 });
  const down = call(downEnv.host, 'apply', {
    mode: 'bezier', segments: [[[0, 0], [0.3, -0.4], [0.7, 0.8], [1, 1]]], hiddenAnchors: [], samples
  });
  check(down.ok === true && down.methods[0].spatialSegments === 1, 'Downward overshoot still flags spatial', down.methods);

  // Monotonic in-range curve must remain native (no needless baking).
  const monoPos = new Property({ name: 'Position', isSpatial: true, times: [0, 1], values: [[0, 0], [400, 0]] });
  const monoEnv = hostWith([monoPos], { frameDuration: 1 / 24 });
  const mono = call(monoEnv.host, 'apply', {
    mode: 'bezier', segments: [[[0, 0], [0.25, 0.1], [0.25, 1], [1, 1]]], hiddenAnchors: [], samples
  });
  check(mono.ok === true && mono.nativeSegments === 1 && mono.bakedSegments === 0 && monoPos.numKeys === 2,
    'Monotonic in-range spatial curve remains native (2 keys)', mono.methods);
});

// ---------------------------------------------------------------------------
// (e) P1-8: locked layers are skipped by clearBaked and easeTargets
// ---------------------------------------------------------------------------

scenario('P1-8: clearBaked and easeTargets skip locked layers', () => {
  const locked = new Property({
    name: 'LockedSlider',
    locked: true,
    times: [0, 0.25, 0.5, 0.75, 1],
    values: [0, 25, 50, 75, 100],
    labels: [0, 14, 14, 14, 0]
  });
  const unlocked = new Property({
    name: 'FreeSlider',
    times: [0, 0.25, 0.5, 0.75, 1],
    values: [0, 25, 50, 75, 100],
    labels: [0, 14, 14, 14, 0]
  });
  const { host, app } = hostWith([locked, unlocked], { frameDuration: 1 / 24 });

  const cleared = call(host, 'clearBaked');
  check(cleared.ok === true, 'clearBaked succeeds when one layer is locked', cleared);
  check(locked.numKeys === 5, `Locked property keeps all 5 keys untouched, got ${locked.numKeys}`);
  check(unlocked.numKeys === 2, `Unlocked property still has its 3 aux keys removed, got ${unlocked.numKeys}`);
  check(cleared.removed === 3, 'clearBaked reports only the 3 removals from the unlocked layer', cleared.removed);
  check(cleared.skipped.some((s) => s.property === 'LockedSlider' && /锁定|locked/i.test(s.reason)),
    'clearBaked reports the locked layer in skipped[]', cleared.skipped);
  check(app.undoGroups === app.endGroups, 'clearBaked keeps undo groups balanced');

  // easeCopyCopy / easeCopyPaste must skip locked layers too.
  const lockedEase = new Property({ name: 'LockedEase', locked: true, times: [0, 1], values: [0, 100] });
  const freeEase = new Property({ name: 'FreeEase', times: [0, 1], values: [0, 100] });
  const easeEnv = hostWith([lockedEase, freeEase]);
  const copied = call(easeEnv.host, 'easeCopyCopy');
  check(copied.ok === true && copied.propertyCount === 1 && copied.groups[0].name === 'FreeEase',
    'easeCopyCopy skips the locked layer', copied);
  check(copied.skipped.some((s) => s.property === 'LockedEase' && /锁定|locked/i.test(s.reason)),
    'easeCopyCopy reports the locked layer in skipped[]', copied.skipped);
});

// ---------------------------------------------------------------------------
// (f) Live-preview single-undo API: applyPreview + revertPreview
// ---------------------------------------------------------------------------

scenario('Live preview: applyPreview + revertPreview restores key count in one undo', () => {
  check(typeof hostWith([new Property({})]).host.applyPreview === 'function', 'VeloAE.applyPreview is exported');
  check(typeof hostWith([new Property({})]).host.revertPreview === 'function', 'VeloAE.revertPreview is exported');

  // Physics preview (object literal payload)
  const prop = new Property({ name: 'Slider', times: [0, 1], values: [0, 100] });
  const { host, app } = hostWith([prop], { frameDuration: 1 / 24 });
  const payload = { plan: sparseElasticPlan(24, 7), dtFrames: 24 };

  const idle = call(host, 'revertPreview');
  check(idle.ok === true && idle.reverted === false && app.undoCalls === 0,
    'revertPreview with no active preview returns reverted:false and does not trigger Undo', idle);

  const preview = call(host, 'applyPreview', payload);
  check(preview.ok === true, 'applyPreview (physics payload) succeeds', preview);
  check(prop.numKeys === 9, 'applyPreview wrote the 9 preview keys', prop.numKeys);
  check(app.undoNames[app.undoNames.length - 1] === 'Velo Preview',
    `applyPreview uses undo group "Velo Preview" (got "${app.undoNames[app.undoNames.length - 1]}")`);

  const reverted = call(host, 'revertPreview');
  check(reverted.ok === true && reverted.reverted === true, 'revertPreview returns {ok:true,reverted:true}', reverted);
  check(typeof app.undo === 'undefined', 'Mock app exposes no app.undo (matches real AE 2026 ExtendScript)', typeof app.undo);
  check(app.undoCalls === 1, 'revertPreview triggers Edit > Undo (app.executeCommand(16)) exactly once', app.undoCalls);
  check(prop.numKeys === 2, `Key count restored to 2 after revertPreview, got ${prop.numKeys}`);

  const again = call(host, 'revertPreview');
  check(again.ok === true && again.reverted === false && app.undoCalls === 1,
    'Second revertPreview is a no-op (flag cleared)', again);

  // JSON-string payload + apply() curve payload both work.
  const samples = Array.from({ length: 33 }, (_, i) => i / 32);
  const curvePreview = callRaw(host, `VeloAE.applyPreview(${JSON.stringify(JSON.stringify({ mode: 'elastic', samples }))})`);
  check(curvePreview.ok === true && prop.numKeys === 25,
    `applyPreview accepts a JSON string curve payload (got ${prop.numKeys} keys)`, curvePreview);
  check(app.undoNames[app.undoNames.length - 1] === 'Velo Preview', 'Curve preview also uses "Velo Preview"');
  const reverted2 = call(host, 'revertPreview');
  check(reverted2.ok === true && reverted2.reverted === true && prop.numKeys === 2,
    `Curve preview reverts back to 2 keys, got ${prop.numKeys}`);

  // A committed apply() supersedes a pending preview so revertPreview cannot undo the commit.
  const p2 = call(host, 'applyPreview', payload);
  check(p2.ok === true && prop.numKeys === 9, 'Preview re-applied before commit');
  const committed = call(host, 'apply', { mode: 'elastic', samples });
  check(committed.ok === true, 'Committed apply succeeds after a preview');
  const afterCommit = call(host, 'revertPreview');
  check(afterCommit.ok === true && afterCommit.reverted === false,
    'Committed apply clears the preview flag so revertPreview will not undo the commit', afterCommit);

  // A failed preview must not arm the undo flag.
  const bad = call(host, 'applyPreview', { mode: 'nope', samples });
  check(bad.ok === false, 'Invalid preview payload fails cleanly', bad);
  const afterBad = call(host, 'revertPreview');
  check(afterBad.ok === true && afterBad.reverted === false,
    'Failed preview leaves the preview flag disarmed', afterBad);
});

// ---------------------------------------------------------------------------
// P2-2: applyBaked 512-cap must not stack keys on re-apply
// ---------------------------------------------------------------------------

scenario('P2-2: 512-capped bake re-apply stays at 513 keys (was 513 -> 855 -> 1083)', () => {
  const prop = new Property({ name: 'Slider', times: [0, 45], values: [0, 100] });
  const { host } = hostWith([prop], { frameDuration: 1 / 24 });
  const samples = Array.from({ length: 65 }, (_, i) => {
    const u = i / 64;
    return i === 0 ? 0 : i === 64 ? 1 : u + 0.3 * Math.sin(2 * Math.PI * u);
  });

  const counts = [];
  for (let i = 0; i < 3; i += 1) {
    const res = call(host, 'apply', { mode: 'elastic', samples });
    check(res.ok === true, `Baked apply #${i + 1} succeeds`, res);
    counts.push(prop.numKeys);
  }
  check(counts[0] === 513, `First capped bake writes 513 keys, got ${counts[0]}`);
  check(counts[1] === 513 && counts[2] === 513,
    `Repeated capped bakes stay at 513 keys (got ${counts.join(' -> ')})`);
});

// ---------------------------------------------------------------------------
// P2-3: easeCopyPaste kind "value" must not rewrite eases on protected keys
// ---------------------------------------------------------------------------

scenario('P2-3: easeCopyPaste(value, preserve:true) leaves protected passthrough key eases untouched', () => {
  const prop = new Property({
    name: 'Slider',
    times: [0, 1, 2],
    values: [0, 50, 100],
    inEase: [
      [{ speed: 0, influence: 33.3 }],
      [{ speed: 42, influence: 55 }],
      [{ speed: 10, influence: 40 }]
    ],
    outEase: [
      [{ speed: 5, influence: 20 }],
      [{ speed: 42, influence: 55 }], // passthrough: in === out
      [{ speed: 0, influence: 33.3 }]
    ],
    temporalContinuous: [false, true, false]
  });
  const { host } = hostWith([prop]);
  const pasted = call(host, 'easeCopyPaste', {
    kind: 'value',
    preserve: true,
    groups: [{
      name: 'Slider',
      kind: 'scalar',
      keys: [
        { value: 10, inEase: [{ speed: 0, influence: 33.3 }], outEase: [{ speed: 0, influence: 33.3 }] },
        { value: 60, inEase: [{ speed: 0, influence: 33.3 }], outEase: [{ speed: 0, influence: 33.3 }] },
        { value: 90, inEase: [{ speed: 0, influence: 33.3 }], outEase: [{ speed: 0, influence: 33.3 }] }
      ]
    }]
  });
  check(pasted.ok === true, 'easeCopyPaste(value) succeeds', pasted);
  check(prop.easeWrites.indexOf(2) === -1, 'Protected passthrough key (index 2) never had setTemporalEaseAtKey called', prop.easeWrites);
  check(prop.temporalContinuous[1] === true, 'Protected key keeps temporalContinuous enabled');
  check(prop.values[1] === 50, 'Protected key keeps its original value', prop.values);
  check(prop.values[0] === 10 && prop.values[2] === 90, 'Unprotected keys received pasted values', prop.values);
});

// ---------------------------------------------------------------------------
// AE 2026 host-battery regressions (v1.4.0 real-host findings)
// ---------------------------------------------------------------------------

scenario('AE2026-R1: malformed multi-segment objects fail cleanly (no TypeError)', () => {
  const prop = new Property({ name: 'Opacity', times: [0, 30, 60], values: [0, 50, 100] });
  const { host } = hostWith([prop]);
  // The pre-fix validator dereferenced segments[0][0][0] before checking Array shape,
  // which threw inside AE instead of returning a structured failure.
  const bad = call(host, 'apply', {
    mode: 'bezier',
    segments: [
      { p0: [0, 0], p1: [0.5, 0], p2: [0.5, 1], p3: [1, 1] },
      { p0: [0, 0], p1: [0.5, 0], p2: [0.5, 1], p3: [1, 1] }
    ],
    hiddenAnchors: [],
    samples: Array.from({ length: 33 }, (_, i) => i / 32)
  });
  check(bad.ok === false && /锚点或手柄无效/.test(bad.error || ''),
    'Object-shaped segments are rejected with the bilingual validation error', bad);
  check(prop.numKeys === 3, `Malformed payload leaves keys untouched (got ${prop.numKeys})`);
});

scenario('AE2026-R2: yoyo sparse plan (endValue=0) returns the end key to the start value', () => {
  const prop = new Property({ name: 'Opacity', times: [0, 60], values: [0, 100] });
  const { host } = hostWith([prop]);
  const yoyoPlan = {
    keys: [{ t: 22.8, v: 1, hl: [-10.26, 0], hr: [15.624, 0] }],
    start: [2.736, 0.72],
    end: [-15.624, 0],
    endValue: 0
  };
  const res = call(host, 'applyPhysics', { plan: yoyoPlan, dtFrames: 60 });
  check(res.ok === true, 'Yoyo applyPhysics succeeds', res);
  check(prop.values[0] === 0, `Yoyo start key stays at 0 (got ${prop.values[0]})`);
  check(Math.abs(prop.values[prop.numKeys - 1]) < 1e-6,
    `Yoyo end key returns to start value 0 (got ${prop.values[prop.numKeys - 1]})`);
  let peak = 0;
  for (let i = 0; i < prop.values.length; i++) peak = Math.max(peak, prop.values[i]);
  check(Math.abs(peak - 100) < 1, `Yoyo peak reaches target 100 (got ${peak})`);

  const badEnd = call(host, 'applyPhysics', {
    plan: { keys: yoyoPlan.keys, start: yoyoPlan.start, end: yoyoPlan.end, endValue: 'nope' },
    dtFrames: 60
  });
  check(badEnd.ok === false, 'Non-numeric plan.endValue is rejected cleanly', badEnd);
});

scenario('AE2026-R3: dense bake with endValue=0 (yoyo fallback) is accepted and returns to start', () => {
  const prop = new Property({ name: 'Opacity', times: [0, 60], values: [0, 100] });
  const { host } = hostWith([prop]);
  const samples = Array.from({ length: 33 }, (_, i) => Math.sin(Math.PI * (i / 32)));
  const res = call(host, 'apply', { mode: 'elastic', samples, endValue: 0 });
  check(res.ok === true, 'Dense bake ending at 0 succeeds when endValue=0 is declared', res);
  check(Math.abs(prop.values[prop.numKeys - 1]) < 1e-6,
    `Dense-baked yoyo end key returns to 0 (got ${prop.values[prop.numKeys - 1]})`);
  const mismatch = call(host, 'apply', { mode: 'elastic', samples });
  check(mismatch.ok === false, 'Samples ending at 0 without endValue=0 are still rejected', mismatch);
});

scenario('AE2026-R4: linear wheel plan writes true LINEAR interpolation (not 0.1%-influence Bezier)', () => {
  const prop = new Property({ name: 'Opacity', times: [0, 60], values: [0, 100] });
  const { host } = hostWith([prop]);
  const linearPlan = { keys: [], start: [0, 0], end: [0, 0], linear: true };
  const res = call(host, 'applyPhysics', { plan: linearPlan, dtFrames: 60 });
  check(res.ok === true, 'Linear 0-key plan succeeds', res);
  check(prop.numKeys === 2, `Linear plan writes 0 interior keys (got ${prop.numKeys})`);
  check(prop.outType[0] === KeyframeInterpolationType.LINEAR,
    `Start key outgoing interpolation is LINEAR (got ${prop.outType[0]})`);
  check(prop.inType[1] === KeyframeInterpolationType.LINEAR,
    `End key incoming interpolation is LINEAR (got ${prop.inType[1]})`);
  // Outer sides (start incoming, end outgoing) must stay untouched.
  check(prop.inType[0] === KeyframeInterpolationType.BEZIER && prop.outType[1] === KeyframeInterpolationType.BEZIER,
    'Outer sides keep their original interpolation types', { inType: prop.inType, outType: prop.outType });
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`# pass ${checks - failures.length}`);
console.log(`# fail ${failures.length}`);
console.log(`1..${checks}`);
if (failures.length) {
  process.exitCode = 1;
}
