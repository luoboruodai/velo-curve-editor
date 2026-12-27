#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HOST_JSX_PATH = process.env.VELO_HOST_JSX
  ? path.resolve(process.env.VELO_HOST_JSX)
  : path.join(__dirname, '../VeloAE/jsx/hostscript.jsx');
const EXPECTED_VERSION = fs.readFileSync(path.join(__dirname, '../../VERSION'), 'utf8').trim();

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
  return check(ok, message, `expected ${expected} ± ${tolerance}, got ${actual}`);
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
// Mock After Effects ExtendScript DOM
// ---------------------------------------------------------------------------

const KeyframeInterpolationType = { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 };
const PropertyValueType = {
  NO_VALUE: 0,
  ThreeD_SPATIAL: 6413,
  ThreeD: 6414,
  TwoD_SPATIAL: 6415,
  TwoD: 6416,
  OneD: 6417,
  COLOR: 6418,
  CUSTOM_VALUE: 6419,
  MARKER: 6420,
  LAYER_INDEX: 6421,
  MASK_INDEX: 6422,
  SHAPE: 6423,
  TEXT_DOCUMENT: 6424
};
const PropertyType = { PROPERTY: 1, NAMED_GROUP: 2, INDEXED_GROUP: 3 };

class KeyframeEase {
  constructor(speed, influence) {
    if (typeof speed !== 'number' || !Number.isFinite(speed)) {
      throw new Error(`KeyframeEase speed must be finite, got ${speed}`);
    }
    if (typeof influence !== 'number' || !Number.isFinite(influence)) {
      throw new Error(`KeyframeEase influence must be finite, got ${influence}`);
    }
    if (influence < 0.1 - 1e-9 || influence > 100 + 1e-9) {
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

function cubic(a, b, c, d, t) {
  const m = 1 - t;
  return m * m * m * a + 3 * m * m * t * b + 3 * m * t * t * c + t * t * t * d;
}

function solveBezierX(x1, x2, u) {
  let t = u;
  for (let i = 0; i < 12; i += 1) {
    const x = cubic(0, x1, x2, 1, t) - u;
    if (Math.abs(x) < 1e-11) return t;
    const m = 1 - t;
    const dx = 3 * m * m * x1 + 6 * m * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-11) break;
    t -= x / dx;
  }
  let lo = 0;
  let hi = 1;
  t = u;
  for (let i = 0; i < 50; i += 1) {
    const x = cubic(0, x1, x2, 1, t);
    if (Math.abs(x - u) < 1e-11) break;
    if (x < u) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  return t;
}

function vecDist(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (b[i] - a[i]) * (b[i] - a[i]);
  return Math.sqrt(sum);
}

let activeContext = null;
function clone(value) {
  if (value === undefined) return undefined;
  const text = JSON.stringify(value);
  return activeContext ? vm.runInContext(`(${text})`, activeContext) : JSON.parse(text);
}

class Property {
  constructor(options = {}) {
    this.name = options.name || 'Opacity';
    this.matchName = options.matchName || (
      this.name === 'Opacity' ? 'ADBE Opacity'
        : this.name === 'Position' ? 'ADBE Position'
          : this.name === 'Orientation' ? 'ADBE Orientation'
            : this.name === 'Color' ? 'ADBE Color Control'
              : `ADBE ${this.name}`
    );
    this.propertyType = options.propertyType || PropertyType.PROPERTY;
    this.canVaryOverTime = options.canVaryOverTime !== false;
    this.layer = options.layer || new AVLayer({
      stretch: options.stretch === undefined ? 100 : options.stretch,
      locked: options.locked === true
    });
    this.expression = options.expression || '';
    this.expressionEnabled = options.expressionEnabled === true;
    this.canSetExpression = options.canSetExpression !== false;
    this.reversed = this.layer.stretch < 0;
    this.breakNearestKeyIndexOnReverse = options.breakNearestKeyIndexOnReverse !== false;

    const rawTimes = (options.times || [0, 1]).slice();
    const rawValues = (options.values || [0, 100]).slice();
    const count = rawTimes.length;
    const firstVal = rawValues[0];
    this.dimensions = typeof firstVal === 'number' ? 1 : firstVal.length;
    this.isSpatial = options.isSpatial !== undefined
      ? options.isSpatial
      : (this.matchName === 'ADBE Position' || this.matchName === 'ADBE Orientation');

    if (options.propertyValueType !== undefined) {
      this.propertyValueType = options.propertyValueType;
    } else if (this.matchName === 'ADBE Orientation') {
      this.propertyValueType = PropertyValueType.ThreeD;
    } else if (this.matchName === 'ADBE Position') {
      this.propertyValueType = this.dimensions === 2 ? PropertyValueType.TwoD_SPATIAL : PropertyValueType.ThreeD_SPATIAL;
    } else if (this.matchName === 'ADBE Color Control') {
      this.propertyValueType = PropertyValueType.COLOR;
    } else if (typeof firstVal === 'number') {
      this.propertyValueType = PropertyValueType.OneD;
    } else {
      this.propertyValueType = this.dimensions === 2 ? PropertyValueType.TwoD : PropertyValueType.ThreeD;
    }

    this.easeDimensions = options.easeDimensions || (
      (this.isSpatial || this.propertyValueType === PropertyValueType.COLOR) ? 1 : this.dimensions
    );

    this.hasMin = options.hasMin !== undefined ? options.hasMin : this.matchName === 'ADBE Opacity';
    this.minValue = options.minValue !== undefined ? options.minValue : 0;
    this.hasMax = options.hasMax !== undefined ? options.hasMax : this.matchName === 'ADBE Opacity';
    this.maxValue = options.maxValue !== undefined ? options.maxValue : 100;
    this.unitsText = options.unitsText || (this.matchName === 'ADBE Opacity' ? 'percent' : this.isSpatial ? 'pixels' : '');
    this.propertyDepth = 2;
    this.propertyIndex = 1;
    this.parentProperty = null;

    // On time-reversed layers AE stores keys from latest comp time to earliest comp time.
    const order = rawTimes.map((_, i) => i);
    order.sort((a, b) => (this.reversed ? rawTimes[b] - rawTimes[a] : rawTimes[a] - rawTimes[b]));
    const pick = (arr, fallback) => order.map((idx) => (arr && arr[idx] !== undefined ? clone(arr[idx]) : fallback()));

    this.times = order.map((idx) => rawTimes[idx]);
    this.values = order.map((idx) => clone(rawValues[idx]));
    this.inEase = pick(options.inEase, () => this.defaultEaseSide());
    this.outEase = pick(options.outEase, () => this.defaultEaseSide());
    this.inType = pick(options.inType, () => KeyframeInterpolationType.BEZIER);
    this.outType = pick(options.outType, () => KeyframeInterpolationType.BEZIER);
    this.labels = pick(options.labels, () => 0);
    this.inSpatialTangent = pick(options.inSpatialTangent, () => this.zeroVec());
    this.outSpatialTangent = pick(options.outSpatialTangent, () => this.zeroVec());
    this.roving = pick(options.roving, () => false);
    this.temporalContinuous = pick(options.temporalContinuous, () => false);
    this.temporalAutoBezier = pick(options.temporalAutoBezier, () => false);
    this.spatialContinuous = pick(options.spatialContinuous, () => false);
    this.spatialAutoBezier = pick(options.spatialAutoBezier, () => false);

    if (options.selectedKeys) {
      // Interpret selectedKeys in caller's comp-time order if requested, else raw 1-based indices.
      if (options.selectedKeysAreCompOrder && this.reversed) {
        this.selectedKeys = options.selectedKeys.map((k) => count + 1 - k).sort((a, b) => a - b);
      } else {
        this.selectedKeys = options.selectedKeys.slice().sort((a, b) => a - b);
      }
    } else {
      this.selectedKeys = Array.from({ length: count }, (_, i) => i + 1);
    }

    this.app = null;
    this.calls = [];
    this.callCounts = Object.create(null);
    this.faults = Object.assign(Object.create(null), options.faults || {});
    this.mutationsOutsideUndo = [];
    this.autoBezierOverwrites = [];
  }

  get numKeys() { return this.times.length; }
  zeroVec() { return Array.from({ length: this.dimensions }, () => 0); }
  defaultEaseSide() {
    return Array.from({ length: this.easeDimensions }, () => ({ speed: 0, influence: 100 / 3 }));
  }

  idx(k, method) {
    if (!Number.isInteger(k) || k < 1 || k > this.times.length) {
      throw new Error(`${method}: key index ${k} out of range 1..${this.times.length}`);
    }
    return k - 1;
  }

  record(method, args, mutating = false) {
    const count = (this.callCounts[method] || 0) + 1;
    this.callCounts[method] = count;
    const undoDepth = this.app ? this.app.undoDepth : 0;
    this.calls.push({ method, args: clone(args), undoDepth, seq: this.calls.length });
    if (mutating && undoDepth <= 0) {
      this.mutationsOutsideUndo.push({ method, args: clone(args) });
    }
    const fault = this.faults[method];
    if (fault && count > (fault.after || 0)) {
      throw new Error(fault.message || `Injected fault in ${method} (call #${count})`);
    }
  }

  validateEaseArray(arr, method) {
    if (!Array.isArray(arr)) throw new Error(`${method}: ease must be an Array`);
    if (arr.length !== this.easeDimensions) {
      throw new Error(`${method}: ease length ${arr.length} != expected ${this.easeDimensions}`);
    }
    for (let i = 0; i < arr.length; i += 1) {
      const item = arr[i];
      if (!item || typeof item.speed !== 'number' || !Number.isFinite(item.speed)
        || typeof item.influence !== 'number' || !Number.isFinite(item.influence)) {
        throw new Error(`${method}: invalid KeyframeEase at [${i}]`);
      }
    }
  }

  validateValue(value, method) {
    if (this.dimensions === 1 && typeof this.values[0] === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${method}: expected finite scalar value, got ${JSON.stringify(value)}`);
      }
    } else {
      if (!Array.isArray(value) || value.length !== this.dimensions) {
        throw new Error(`${method}: expected ${this.dimensions}D array value, got ${JSON.stringify(value)}`);
      }
      for (let i = 0; i < value.length; i += 1) {
        if (typeof value[i] !== 'number' || !Number.isFinite(value[i])) {
          throw new Error(`${method}: non-finite component at [${i}]`);
        }
      }
    }
  }

  propertyGroup(depth) {
    if (depth === this.propertyDepth || depth === undefined) return this.layer;
    return { name: 'Transform', matchName: 'ADBE Transform Group', propertyGroup: () => this.layer };
  }

  isInterpolationTypeValid(type) {
    return type === KeyframeInterpolationType.LINEAR
      || type === KeyframeInterpolationType.BEZIER
      || type === KeyframeInterpolationType.HOLD;
  }

  keyTime(k) { return this.times[this.idx(k, 'keyTime')]; }
  keyValue(k) { return clone(this.values[this.idx(k, 'keyValue')]); }
  keyLabel(k) { return this.labels[this.idx(k, 'keyLabel')]; }
  keySelected(k) { return this.selectedKeys.indexOf(k) !== -1; }

  setLabelAtKey(k, label) {
    this.record('setLabelAtKey', [k, label], true);
    this.labels[this.idx(k, 'setLabelAtKey')] = label;
  }

  nearestKeyIndex(time) {
    this.record('nearestKeyIndex', [time], false);
    if (this.reversed && this.breakNearestKeyIndexOnReverse) {
      // Faithfully reproduce After Effects' bug: nearestKeyIndex always returns 1 on time-reversed layers.
      return 1;
    }
    let best = 0;
    for (let i = 1; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) < Math.abs(this.times[best] - time)) best = i;
    }
    return best + 1;
  }

  keyInTemporalEase(k) {
    const at = this.idx(k, 'keyInTemporalEase');
    return this.inEase[at].map((e) => new KeyframeEase(e.speed, e.influence));
  }

  keyOutTemporalEase(k) {
    const at = this.idx(k, 'keyOutTemporalEase');
    return this.outEase[at].map((e) => new KeyframeEase(e.speed, e.influence));
  }

  setTemporalEaseAtKey(k, incoming, outgoing) {
    this.record('setTemporalEaseAtKey', [k, incoming, outgoing], true);
    const at = this.idx(k, 'setTemporalEaseAtKey');
    this.validateEaseArray(incoming, 'setTemporalEaseAtKey(in)');
    this.validateEaseArray(outgoing, 'setTemporalEaseAtKey(out)');
    if (this.temporalAutoBezier[at] || this.temporalContinuous[at]) {
      this.autoBezierOverwrites.push({
        key: k,
        autoBezier: this.temporalAutoBezier[at],
        continuous: this.temporalContinuous[at]
      });
    }
    this.inEase[at] = incoming.map((e) => ({ speed: e.speed, influence: e.influence }));
    this.outEase[at] = outgoing.map((e) => ({ speed: e.speed, influence: e.influence }));
  }

  setTemporalContinuousAtKey(k, flag) {
    this.record('setTemporalContinuousAtKey', [k, flag], true);
    this.temporalContinuous[this.idx(k, 'setTemporalContinuousAtKey')] = !!flag;
  }

  setTemporalAutoBezierAtKey(k, flag) {
    this.record('setTemporalAutoBezierAtKey', [k, flag], true);
    this.temporalAutoBezier[this.idx(k, 'setTemporalAutoBezierAtKey')] = !!flag;
  }

  keyInInterpolationType(k) { return this.inType[this.idx(k, 'keyInInterpolationType')]; }
  keyOutInterpolationType(k) { return this.outType[this.idx(k, 'keyOutInterpolationType')]; }

  setInterpolationTypeAtKey(k, incoming, outgoing) {
    this.record('setInterpolationTypeAtKey', [k, incoming, outgoing], true);
    const at = this.idx(k, 'setInterpolationTypeAtKey');
    if (!this.isInterpolationTypeValid(incoming) || !this.isInterpolationTypeValid(outgoing)) {
      throw new Error(`setInterpolationTypeAtKey: invalid interpolation types ${incoming}, ${outgoing}`);
    }
    this.inType[at] = incoming;
    this.outType[at] = outgoing;
  }

  keyInSpatialTangent(k) { return clone(this.inSpatialTangent[this.idx(k, 'keyInSpatialTangent')]); }
  keyOutSpatialTangent(k) { return clone(this.outSpatialTangent[this.idx(k, 'keyOutSpatialTangent')]); }

  setSpatialTangentsAtKey(k, incoming, outgoing) {
    this.record('setSpatialTangentsAtKey', [k, incoming, outgoing], true);
    const at = this.idx(k, 'setSpatialTangentsAtKey');
    if (!this.isSpatial) throw new Error('setSpatialTangentsAtKey: property is not spatial');
    if (!Array.isArray(incoming) || incoming.length !== this.dimensions
      || !Array.isArray(outgoing) || outgoing.length !== this.dimensions) {
      throw new Error(`setSpatialTangentsAtKey: tangent dimension mismatch (expected ${this.dimensions})`);
    }
    this.inSpatialTangent[at] = clone(incoming);
    this.outSpatialTangent[at] = clone(outgoing);
  }

  setSpatialContinuousAtKey(k, flag) {
    this.record('setSpatialContinuousAtKey', [k, flag], true);
    this.spatialContinuous[this.idx(k, 'setSpatialContinuousAtKey')] = !!flag;
  }

  setSpatialAutoBezierAtKey(k, flag) {
    this.record('setSpatialAutoBezierAtKey', [k, flag], true);
    this.spatialAutoBezier[this.idx(k, 'setSpatialAutoBezierAtKey')] = !!flag;
  }

  setRovingAtKey(k, flag) {
    this.record('setRovingAtKey', [k, flag], true);
    const at = this.idx(k, 'setRovingAtKey');
    if (!this.isSpatial) throw new Error('setRovingAtKey: property is not spatial');
    if (flag && (at === 0 || at === this.times.length - 1)) {
      throw new Error('setRovingAtKey: first and last keyframes cannot rove');
    }
    this.roving[at] = !!flag;
  }

  setSelectedAtKey(k, selected) {
    this.record('setSelectedAtKey', [k, selected], true);
    this.idx(k, 'setSelectedAtKey');
    const set = new Set(this.selectedKeys);
    if (selected) set.add(k); else set.delete(k);
    this.selectedKeys = [...set].sort((a, b) => a - b);
  }

  setValueAtKey(k, value) {
    this.record('setValueAtKey', [k, value], true);
    this.validateValue(value, 'setValueAtKey');
    this.values[this.idx(k, 'setValueAtKey')] = clone(value);
  }

  setValueAtTime(time, value) {
    this.record('setValueAtTime', [time, value], true);
    this.validateValue(value, 'setValueAtTime');
    if (typeof time !== 'number' || !Number.isFinite(time)) {
      throw new Error(`setValueAtTime: non-finite time ${time}`);
    }
    for (let i = 0; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) <= 1e-4) {
        this.values[i] = clone(value);
        return i + 1;
      }
    }
    let insertAt = this.times.length;
    for (let i = 0; i < this.times.length; i += 1) {
      if (this.reversed ? this.times[i] < time : this.times[i] > time) {
        insertAt = i;
        break;
      }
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
    this.selectedKeys = this.selectedKeys.map((k) => (k > insertAt ? k + 1 : k));
    return insertAt + 1;
  }

  removeKey(k) {
    this.record('removeKey', [k], true);
    const at = this.idx(k, 'removeKey');
    for (const arr of [
      'times', 'values', 'inEase', 'outEase', 'inType', 'outType', 'labels',
      'inSpatialTangent', 'outSpatialTangent', 'roving',
      'temporalContinuous', 'temporalAutoBezier', 'spatialContinuous', 'spatialAutoBezier'
    ]) {
      this[arr].splice(at, 1);
    }
    // Real AE frequently drops key selection on the property after removeKey; clearBaked must reselect endpoints.
    this.selectedKeys = [];
  }

  // Convert raw layer-time ease side to comp-time ease side for accurate valueAtTime evaluation.
  compEase(rawEase, side, rawIndex) {
    const stretch = (this.layer.stretch || 100) / 100;
    const f = this.matchName === 'ADBE Orientation' ? 1 : Math.abs(stretch || 1);
    const at = rawIndex;
    let source;
    if (this.reversed) {
      source = side === 'in' ? this.outEase[at] : this.inEase[at];
    } else {
      source = side === 'in' ? this.inEase[at] : this.outEase[at];
    }
    const sign = (this.reversed && !this.isSpatial && this.propertyValueType !== PropertyValueType.COLOR) ? -1 : 1;
    return source.map((e) => ({ speed: (e.speed / f) * sign, influence: e.influence }));
  }

  compInterpType(side, rawIndex) {
    if (this.reversed) {
      return side === 'in' ? this.outType[rawIndex] : this.inType[rawIndex];
    }
    return side === 'in' ? this.inType[rawIndex] : this.outType[rawIndex];
  }

  valueAtTime(time, preExpression) {
    this.record('valueAtTime', [time, preExpression], false);
    if (!this.times.length) return 0;
    // Find surrounding keys in ascending comp-time order regardless of raw storage order.
    const compOrder = this.times.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t);
    if (time <= compOrder[0].t) return clone(this.values[compOrder[0].i]);
    if (time >= compOrder[compOrder.length - 1].t) return clone(this.values[compOrder[compOrder.length - 1].i]);
    let seg = 0;
    while (seg < compOrder.length - 2 && compOrder[seg + 1].t <= time) seg += 1;
    const a = compOrder[seg];
    const b = compOrder[seg + 1];
    const dt = b.t - a.t;
    const u = (time - a.t) / dt;
    const v0 = this.values[a.i];
    const v1 = this.values[b.i];
    const outType = this.compInterpType('out', a.i);
    const inType = this.compInterpType('in', b.i);
    if (outType === KeyframeInterpolationType.HOLD || inType === KeyframeInterpolationType.HOLD) {
      return clone(v0);
    }
    let s = u;
    if (outType === KeyframeInterpolationType.BEZIER && inType === KeyframeInterpolationType.BEZIER) {
      const oe = this.compEase(null, 'out', a.i)[0];
      const ie = this.compEase(null, 'in', b.i)[0];
      let delta = 0;
      if (typeof v0 === 'number') {
        delta = v1 - v0;
      } else if (this.isSpatial && this.easeDimensions === 1) {
        delta = this.chordOrArcLength(a.t, b.t, a.i, b.i);
      } else {
        delta = vecDist(v0, v1) * (this.propertyValueType === PropertyValueType.COLOR ? 255 : 1);
      }
      const x1 = oe.influence / 100;
      const x2 = 1 - ie.influence / 100;
      if (Math.abs(delta) > 1e-12) {
        const y1 = (oe.speed * x1 * dt) / delta;
        const y2 = 1 - (ie.speed * (ie.influence / 100) * dt) / delta;
        s = cubic(0, y1, y2, 1, solveBezierX(x1, x2, u));
      }
    }
    if (typeof v0 === 'number') return v0 + (v1 - v0) * s;
    if (!this.isSpatial) return v0.map((item, d) => item + (v1[d] - item) * s);
    const outT = this.reversed ? this.inSpatialTangent[a.i] : this.outSpatialTangent[a.i];
    const inT = this.reversed ? this.outSpatialTangent[b.i] : this.inSpatialTangent[b.i];
    const s0 = v0;
    const s3 = v1;
    const s1 = v0.map((item, d) => item + outT[d]);
    const s2 = v1.map((item, d) => item + inT[d]);
    return s0.map((_, d) => cubic(s0[d], s1[d], s2[d], s3[d], s));
  }

  chordOrArcLength(ta, tb, ia, ib) {
    const outT = this.reversed ? this.inSpatialTangent[ia] : this.outSpatialTangent[ia];
    const inT = this.reversed ? this.outSpatialTangent[ib] : this.inSpatialTangent[ib];
    const v0 = this.values[ia];
    const v1 = this.values[ib];
    const s1 = v0.map((item, d) => item + outT[d]);
    const s2 = v1.map((item, d) => item + inT[d]);
    let prev = v0;
    let sum = 0;
    const n = 256;
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      const cur = v0.map((_, d) => cubic(v0[d], s1[d], s2[d], v1[d], t));
      sum += vecDist(prev, cur);
      prev = cur;
    }
    return sum;
  }

  // Helper for tests: find raw 1-based key index by comp time.
  rawIndexAtTime(time, eps = 1e-4) {
    for (let i = 0; i < this.times.length; i += 1) {
      if (Math.abs(this.times[i] - time) <= eps) return i + 1;
    }
    return -1;
  }

  compTimes() {
    return this.times.slice().sort((a, b) => a - b);
  }
}

class CompItem {
  constructor(properties, options = {}) {
    this.name = options.name || 'Hardening Test Comp';
    this.frameDuration = options.frameDuration || 1 / 24;
    this.fps = 1 / this.frameDuration;
    this.selectedProperties = properties;
    this.id = options.id || 42;
    this.numLayers = options.numLayers || 1;
  }
}

function createApp(comp) {
  return {
    version: '24.3.0x50',
    project: { activeItem: comp, file: null, numItems: 1 },
    undoGroups: 0,
    endGroups: 0,
    undoDepth: 0,
    maxUndoDepth: 0,
    undoNames: [],
    undoErrors: [],
    beginUndoGroup(name) {
      this.undoGroups += 1;
      this.undoDepth += 1;
      if (this.undoDepth > this.maxUndoDepth) this.maxUndoDepth = this.undoDepth;
      this.undoNames.push(String(name || ''));
    },
    endUndoGroup() {
      this.endGroups += 1;
      this.undoDepth -= 1;
      if (this.undoDepth < 0) {
        this.undoErrors.push('endUndoGroup called without matching beginUndoGroup');
        this.undoDepth = 0;
      }
    }
  };
}

function hostWith(properties, compOptions = {}) {
  const comp = new CompItem(properties, compOptions);
  const app = createApp(comp);
  for (const prop of properties) prop.app = app;
  const source = fs.readFileSync(HOST_JSX_PATH, 'utf8');
  const FileMock = function FileMock(fsName) { this.fsName = fsName || ''; this.name = path.basename(this.fsName); };
  FileMock.saveDialog = () => null;
  const context = vm.createContext({
    app,
    CompItem,
    Property,
    AVLayer,
    KeyframeEase,
    KeyframeInterpolationType,
    PropertyValueType,
    PropertyType,
    File: FileMock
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
  return { host, app, comp, context };
}

function call(host, method, payload, options = {}) {
  if (typeof host[method] !== 'function') {
    if (!options.silentMissing) {
      check(false, `VeloAE.${method} is exported as a function`, `typeof VeloAE.${method} === '${typeof host[method]}'`);
    }
    return { ok: false, error: `VeloAE.${method} is not a function`, missing: true };
  }
  const script = payload === undefined
    ? `VeloAE.${method}()`
    : `VeloAE.${method}(${JSON.stringify(payload)})`;
  const raw = host.evaluate(script);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    check(false, `${method} returns valid JSON string`, String(raw));
    return { ok: false, error: 'Invalid JSON' };
  }
  const serialized = JSON.stringify(parsed);
  check(serialized.indexOf('Infinity') === -1 && serialized.indexOf('NaN') === -1, `${method} returns finite JSON`);
  return parsed;
}

function linearSamples(n = 65) {
  return Array.from({ length: n }, (_, i) => i / (n - 1));
}

function elasticOvershootSamples(n = 65) {
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1);
    if (i === 0) { samples.push(0); continue; }
    if (i === n - 1) { samples.push(1); continue; }
    // Broad overshoot (~1.55 at u=0.25) and undershoot (~-0.55 at u=0.75) so any resampling grid
    // inside hostscript.jsx (12..129 samples) exercises both the upper and lower clamp.
    samples.push(u + 1.3 * Math.sin(2 * Math.PI * u));
  }
  return samples;
}

function samplePhysicsPlan() {
  return {
    plan: {
      keys: [
        { t: 6, v: 1.55, hl: [-2, 0.35], hr: [2, 0] },
        { t: 12, v: -0.45, hl: [-2, 0], hr: [2, 0.2] },
        { t: 18, v: 1.2, hl: [-2, 0.15], hr: [2, 0] }
      ],
      start: [2, 0.9],
      end: [-2, 0]
    },
    dtFrames: 24
  };
}

function gentlePhysicsPlan() {
  return {
    plan: {
      keys: [
        { t: 8, v: 0.6, hl: [-2.5, -0.15], hr: [2.5, 0.15] },
        { t: 16, v: 0.95, hl: [-2.5, -0.1], hr: [2.5, 0.05] }
      ],
      start: [2.5, 0.2],
      end: [-2.5, -0.02]
    },
    dtFrames: 24
  };
}

// ---------------------------------------------------------------------------
// ES3 Compliance Scanner (strips comments & string literals while preserving lines)
// ---------------------------------------------------------------------------

function stripCommentsAndStrings(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'code';
  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';
    if (state === 'code') {
      if (ch === '/' && next === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (ch === '/' && next === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (ch === '\'') { state = 'single'; out += ' '; i += 1; continue; }
      if (ch === '"') { state = 'double'; out += ' '; i += 1; continue; }
      out += ch;
      i += 1;
      continue;
    }
    if (state === 'line') {
      if (ch === '\n') { state = 'code'; out += '\n'; } else { out += ' '; }
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') { state = 'code'; out += '  '; i += 2; continue; }
      out += ch === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }
    if (state === 'single' || state === 'double') {
      const quote = state === 'single' ? '\'' : '"';
      if (ch === '\\') { out += '  '; i += 2; continue; }
      if (ch === quote) { state = 'code'; out += ' '; i += 1; continue; }
      out += ch === '\n' ? '\n' : ' ';
      i += 1;
    }
  }
  return out;
}

const ES3_FORBIDDEN = [
  { name: 'const ', regex: /\bconst\b/ },
  { name: 'let ', regex: /\blet\b/ },
  { name: '=>', regex: /=>/ },
  { name: '`', regex: /`/ },
  { name: 'Math.hypot', regex: /\bMath\s*\.\s*hypot\b/ },
  { name: 'Array.isArray', regex: /\bArray\s*\.\s*isArray\b/ },
  { name: '.forEach(', regex: /\.\s*forEach\s*\(/ },
  { name: '.map(', regex: /\.\s*map\s*\(/ },
  { name: '.filter(', regex: /\.\s*filter\s*\(/ }
];

function findES3Violations(source) {
  const stripped = stripCommentsAndStrings(source);
  const lines = stripped.split('\n');
  const violations = [];
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    for (const rule of ES3_FORBIDDEN) {
      const match = rule.regex.exec(lines[lineIndex]);
      if (match) {
        violations.push({ line: lineIndex + 1, token: rule.name, text: lines[lineIndex].trim() });
      }
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Scenario 0: Harness Self-Tests (verify mock AE DOM & scanner integrity)
// ---------------------------------------------------------------------------

scenario('Scenario 0: Mock AE DOM & ES3 scanner self-tests', () => {
  // KeyframeEase validation
  let threw = false;
  try { new KeyframeEase(NaN, 50); } catch (e) { threw = true; }
  check(threw, 'Mock KeyframeEase rejects NaN speed');
  threw = false;
  try { new KeyframeEase(10, 0); } catch (e) { threw = true; }
  check(threw, 'Mock KeyframeEase rejects influence below AE minimum 0.1');
  threw = false;
  try { new KeyframeEase(10, 101); } catch (e) { threw = true; }
  check(threw, 'Mock KeyframeEase rejects influence above AE maximum 100');

  // Time-reversed storage and broken nearestKeyIndex
  const rev = new Property({
    name: 'Opacity',
    times: [1, 3],
    values: [0, 100],
    stretch: -100
  });
  check(rev.times[0] === 3 && rev.times[1] === 1, 'Reversed layer stores keys latest-to-earliest in comp time', rev.times);
  check(rev.values[0] === 100 && rev.values[1] === 0, 'Reversed layer reorders values alongside times', rev.values);
  check(rev.nearestKeyIndex(1) === 1 && rev.nearestKeyIndex(2.9) === 1, 'Reversed layer nearestKeyIndex is deliberately broken to always return 1');

  rev.setValueAtTime(2, 50);
  check(JSON.stringify(rev.times) === '[3,2,1]', 'setValueAtTime on reversed layer inserts in descending comp-time order', rev.times);
  rev.removeKey(2);
  check(JSON.stringify(rev.times) === '[3,1]', 'removeKey on reversed layer removes the targeted raw index', rev.times);

  // valueAtTime linear & Bezier scalar
  const lin = new Property({
    name: 'Opacity',
    times: [0, 2],
    values: [0, 100],
    outType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR],
    inType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR]
  });
  close(lin.valueAtTime(1, true), 50, 1e-9, 'Mock valueAtTime interpolates linear scalar segment accurately');

  // Curved spatial path arc length > chord length
  const curved = new Property({
    name: 'Position',
    times: [0, 2],
    values: [[0, 0], [100, 50]],
    outSpatialTangent: [[-20, 90], [0, 0]],
    inSpatialTangent: [[0, 0], [30, -70]],
    outType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR],
    inType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR]
  });
  const mid = curved.valueAtTime(1, true);
  // Straight chord midpoint at s=0.5 is [50, 25]; the curved spatial Bezier must bow away from it.
  check(Array.isArray(mid) && vecDist(mid, [50, 25]) > 5,
    'Mock valueAtTime evaluates curved spatial Bezier path off the chord', { mid, chordMid: [50, 25] });

  // Roving rules: first/last key cannot rove
  threw = false;
  try { curved.setRovingAtKey(1, true); } catch (e) { threw = true; }
  check(threw, 'Mock setRovingAtKey rejects roving on first keyframe like real AE');

  // Locked layer & expression-enabled defaults
  const defaultLayerProp = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] });
  check(defaultLayerProp.layer.locked === false && defaultLayerProp.expressionEnabled === false,
    'Mock AVLayer.locked and Property.expressionEnabled default to false');
  const lockedExprProp = new Property({
    name: 'Opacity',
    times: [0, 1],
    values: [0, 100],
    locked: true,
    expressionEnabled: true,
    expression: 'wiggle(1, 5)'
  });
  check(lockedExprProp.layer.locked === true && lockedExprProp.expressionEnabled === true && lockedExprProp.expression === 'wiggle(1, 5)',
    'Mock Property wires locked layer and expressionEnabled/expression options');

  // ES3 scanner self-tests
  const cleanSample = [
    '// const ignored = 1; let ignored2 => `tpl`',
    '/* Math.hypot(a, b); Array.isArray(x); a.forEach(f); a.map(g); a.filter(h); */',
    'var s = "const x = a.map(f) => Math.hypot";',
    'var t = \'let y = Array.isArray(z).filter(fn)\';',
    'var outlet = 1; var complete = 2;',
    'function okES3(a) { return a instanceof Array; }'
  ].join('\n');
  check(findES3Violations(cleanSample).length === 0, 'ES3 scanner ignores comments, strings, and substring identifiers', findES3Violations(cleanSample));

  const dirtyTokens = [
    'const x = 1;',
    'let y = 2;',
    'var f = (a) => a;',
    'var s = `hello`;',
    'var d = Math.hypot(1, 2);',
    'if (Array.isArray(a)) {}',
    'a.forEach(function () {});',
    'a.map(function () {});',
    'a.filter(function () {});'
  ];
  for (const snippet of dirtyTokens) {
    const v = findES3Violations(snippet);
    check(v.length >= 1, `ES3 scanner flags forbidden token in: ${snippet}`, v);
  }
});

// ---------------------------------------------------------------------------
// Frozen Contract: Exports, Version, AUX_LABEL, inspect() fps/frameDuration
// ---------------------------------------------------------------------------

scenario('Frozen Contract: version, AUX_LABEL, exports, inspect() fps/frameDuration', () => {
  const prop = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] });
  const { host, app } = hostWith([prop], { frameDuration: 1 / 24 });

  check(host.version === EXPECTED_VERSION, `VeloAE.version === "${EXPECTED_VERSION}"`, `got ${JSON.stringify(host.version)}`);
  check(host.AUX_LABEL === 14, 'VeloAE.AUX_LABEL === 14', `got ${JSON.stringify(host.AUX_LABEL)}`);

  for (const name of ['ping', 'inspect', 'readCurve', 'apply', 'exportPresetFile', 'easeCopyCopy', 'easeCopyPaste', 'stringify']) {
    check(typeof host[name] === 'function', `Existing export VeloAE.${name} remains a function`);
  }
  for (const name of ['clearBaked', 'applyPhysics']) {
    check(typeof host[name] === 'function', `New export VeloAE.${name} is a function`);
  }

  const ping = call(host, 'ping');
  check(ping.ok && ping.engine === `VeloAE/${EXPECTED_VERSION}`, `ping() reports VeloAE/${EXPECTED_VERSION}`, ping);

  const inspection = call(host, 'inspect');
  check(inspection.ok === true, 'inspect() succeeds on valid selection', inspection);
  close(inspection.frameDuration, 1 / 24, 1e-9, 'inspect() returns comp frameDuration');
  close(inspection.fps, 24, 1e-9, 'inspect() returns comp fps');
  check(app.undoGroups === 0 && app.endGroups === 0, 'inspect() opens zero undo groups');
});

// ---------------------------------------------------------------------------
// Scenario 1: Min/Max Clamp
// ---------------------------------------------------------------------------

scenario('Scenario 1: Min/Max clamp on Opacity overshoot payloads', () => {
  const samples = elasticOvershootSamples(65);
  const rawMin = 20 + 60 * Math.min(...samples);
  const rawMax = 20 + 60 * Math.max(...samples);
  check(rawMin < 0 && rawMax > 100, 'Elastic test payload genuinely overshoots [0, 100] before clamping', { rawMin, rawMax });

  // 1a: Baked elastic apply
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [20, 80],
      hasMin: true,
      minValue: 0,
      hasMax: true,
      maxValue: 100
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'elastic', samples });
    check(result.ok === true, 'apply(elastic) succeeds on bounded Opacity', result);
    check(prop.times.length > 2, 'apply(elastic) baked intermediate keys', prop.times.length);
    const allInBounds = prop.values.every((v) => v >= 0 && v <= 100);
    check(allInBounds, 'Every baked Opacity key value is clamped within [0, 100]', prop.values);
    const hitMax = prop.values.some((v) => v === 100);
    const hitMin = prop.values.some((v) => v === 0);
    check(hitMax && hitMin, 'Baked Opacity values clamp at both upper (100) and lower (0) bounds', {
      minWritten: Math.min(...prop.values),
      maxWritten: Math.max(...prop.values)
    });
  }

  // 1b: Multi-segment native Bezier with overshoot interior anchor
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [20, 80],
      hasMin: true,
      minValue: 0,
      hasMax: true,
      maxValue: 100
    });
    const { host } = hostWith([prop]);
    const segments = [
      [[0, 0], [0.2, 0.6], [0.3, 1.4], [0.5, 1.6]],
      [[0.5, 1.6], [0.65, -0.4], [0.8, 0.4], [1, 1]]
    ];
    const result = call(host, 'apply', { mode: 'bezier', segments, hiddenAnchors: [], samples: linearSamples() });
    check(result.ok === true, 'apply(bezier segments) with overshooting interior anchor succeeds', result);
    check(prop.values.every((v) => v >= 0 && v <= 100), 'Native multi-segment anchor values are clamped within [0, 100]', prop.values);
  }

  // 1c: applyPhysics with overshooting plan keys
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [20, 80],
      hasMin: true,
      minValue: 0,
      hasMax: true,
      maxValue: 100
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'applyPhysics', samplePhysicsPlan());
    check(result.ok === true, 'applyPhysics succeeds on bounded Opacity with overshoot plan', result);
    check(prop.values.length >= 5 && prop.values.every((v) => v >= 0 && v <= 100),
      'applyPhysics clamps every written Opacity key within [0, 100]', prop.values);
  }

  // 1d: One-sided bound (hasMin only) + array property
  {
    const prop = new Property({
      name: 'Custom2D',
      matchName: 'ADBE Custom 2D',
      times: [0, 1],
      values: [[10, 20], [30, 40]],
      hasMin: true,
      minValue: 0,
      hasMax: false,
      easeDimensions: 2
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'elastic', samples });
    check(result.ok === true, 'apply(elastic) succeeds on one-sided min-bounded array property', result);
    const allAboveMin = prop.values.every((v) => Array.isArray(v) && v.every((c) => c >= 0));
    const someAboveHundred = prop.values.some((v) => Array.isArray(v) && v.some((c) => c > 20));
    check(allAboveMin && someAboveHundred, 'Array property clamps lower bound at 0 while leaving unbounded upper side free', prop.values);
  }
});

// ---------------------------------------------------------------------------
// Scenario 2: Time-Stretched Layer (layer.stretch = 200 -> 2x speed)
// ---------------------------------------------------------------------------

scenario('Scenario 2: Time-stretched layer (stretch=200 scales written ease speed by 2.0)', () => {
  const points = [0.25, 0.5, 0.75, 0.5];
  const normal = new Property({ name: 'Opacity', times: [0, 2], values: [0, 100], stretch: 100 });
  const stretched = new Property({ name: 'Opacity', times: [0, 2], values: [0, 100], stretch: 200 });
  const halfStretch = new Property({ name: 'Opacity', times: [0, 2], values: [0, 100], stretch: 50 });

  const hNormal = hostWith([normal]).host;
  const hStretched = hostWith([stretched]).host;
  const hHalf = hostWith([halfStretch]).host;

  const rNormal = call(hNormal, 'apply', { mode: 'bezier', points, samples: linearSamples() });
  const rStretched = call(hStretched, 'apply', { mode: 'bezier', points, samples: linearSamples() });
  const rHalf = call(hHalf, 'apply', { mode: 'bezier', points, samples: linearSamples() });

  check(rNormal.ok && rStretched.ok && rHalf.ok, 'apply(bezier points) succeeds on stretch=100, 200, and 50 layers', {
    rNormal, rStretched, rHalf
  });

  const baseOut = normal.outEase[0][0].speed;
  const baseIn = normal.inEase[1][0].speed;
  close(baseOut, 100, 1e-8, 'Baseline unstretched outgoing ease speed is 100');
  close(stretched.outEase[0][0].speed, baseOut * 2.0, 1e-6, 'stretch=200 outgoing ease speed is scaled by 2.0');
  close(stretched.inEase[1][0].speed, baseIn * 2.0, 1e-6, 'stretch=200 incoming ease speed is scaled by 2.0');
  close(halfStretch.outEase[0][0].speed, baseOut * 0.5, 1e-6, 'stretch=50 outgoing ease speed is scaled by 0.5');
  close(halfStretch.inEase[1][0].speed, baseIn * 0.5, 1e-6, 'stretch=50 incoming ease speed is scaled by 0.5');

  // readCurve on stretched layer should normalize back to identical comp-time Bezier handles
  const readStretched = call(hStretched, 'readCurve');
  check(readStretched.ok === true, 'readCurve() succeeds on stretch=200 layer', readStretched);
  if (readStretched.ok && readStretched.curve) {
    close(readStretched.curve.segments[0][1][0], points[0], 1e-4, 'readCurve() on stretch=200 recovers x1');
    close(readStretched.curve.segments[0][1][1], points[1], 1e-4, 'readCurve() on stretch=200 recovers y1');
    close(readStretched.curve.segments[0][2][0], points[2], 1e-4, 'readCurve() on stretch=200 recovers x2');
    close(readStretched.curve.segments[0][2][1], points[3], 1e-4, 'readCurve() on stretch=200 recovers y2');
  }

  // applyPhysics on stretch=200 vs stretch=100
  const pNormal = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100], stretch: 100 });
  const pStretched = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100], stretch: 200 });
  const prNormal = call(hostWith([pNormal]).host, 'applyPhysics', gentlePhysicsPlan());
  const prStretched = call(hostWith([pStretched]).host, 'applyPhysics', gentlePhysicsPlan());
  check(prNormal.ok && prStretched.ok, 'applyPhysics succeeds on both stretch=100 and stretch=200 layers', { prNormal, prStretched });
  if (prNormal.ok && prStretched.ok) {
    const idxN = pNormal.rawIndexAtTime(0);
    const idxS = pStretched.rawIndexAtTime(0);
    close(pStretched.outEase[idxS - 1][0].speed, pNormal.outEase[idxN - 1][0].speed * 2.0, 1e-5,
      'applyPhysics scales temporal ease speed by 2.0 on stretch=200 layer');
  }
});

// ---------------------------------------------------------------------------
// Scenario 3: Time-Reversed Layer (stretch = -100, broken nearestKeyIndex)
// ---------------------------------------------------------------------------

scenario('Scenario 3: Time-reversed layer (stretch=-100, descending keys, broken nearestKeyIndex)', () => {
  // 3a: readCurve on reversed layer with known raw layer-time eases
  {
    const rev = new Property({
      name: 'Opacity',
      times: [1, 3],
      values: [0, 100],
      stretch: -100
    });
    check(rev.nearestKeyIndex(1) === 1 && rev.nearestKeyIndex(3) === 1,
      'Precondition: reversed mock nearestKeyIndex always returns 1');

    // Raw key 1 is t=3 (v=100), raw key 2 is t=1 (v=0).
    // Comp-time outgoing at t=1 lives in raw key 2's inEase with negated speed.
    // Comp-time incoming at t=3 lives in raw key 1's outEase with negated speed.
    rev.inEase[1] = [{ speed: -50, influence: 25 }];
    rev.outEase[0] = [{ speed: -100, influence: 40 }];

    const { host } = hostWith([rev]);
    const read = call(host, 'readCurve');
    check(read.ok === true, 'readCurve() succeeds on time-reversed layer despite broken nearestKeyIndex', read);
    if (read.ok && read.curve) {
      check(JSON.stringify(read.curve.keyTimes) === '[1,3]', 'readCurve() returns keyTimes in ascending comp-time order', read.curve.keyTimes);
      check(JSON.stringify(read.curve.values) === '[0,100]', 'readCurve() returns values in ascending comp-time order', read.curve.values);
      close(read.curve.segments[0][1][0], 0.25, 1e-5, 'readCurve() swaps out ease correctly on reversed layer (x1)');
      close(read.curve.segments[0][1][1], 0.25, 1e-5, 'readCurve() swaps out ease correctly on reversed layer (y1)');
      close(read.curve.segments[0][2][0], 0.6, 1e-5, 'readCurve() swaps in ease correctly on reversed layer (x2)');
      close(read.curve.segments[0][2][1], 0.2, 1e-5, 'readCurve() swaps in ease correctly on reversed layer (y2)');
    }
  }

  // 3b: apply on reversed vs normal layer -> verify in/out swap & sign flip in raw storage
  {
    const normal = new Property({ name: 'Opacity', times: [1, 3], values: [0, 100], stretch: 100 });
    const rev = new Property({ name: 'Opacity', times: [1, 3], values: [0, 100], stretch: -100 });
    // Distinct sentinel outer eases to ensure outer sides are preserved, not clobbered
    normal.inEase[0] = [{ speed: 7, influence: 15 }];
    normal.outEase[1] = [{ speed: 9, influence: 35 }];
    // On reversed layer: comp-time inEase of earliest key (t=1, raw index 2) is raw outEase[1]
    rev.outEase[1] = [{ speed: -7, influence: 15 }];
    // Comp-time outEase of latest key (t=3, raw index 1) is raw inEase[0]
    rev.inEase[0] = [{ speed: -9, influence: 35 }];

    const points = [0.2, 0.6, 0.7, 0.3];
    const rn = call(hostWith([normal]).host, 'apply', { mode: 'bezier', points, samples: linearSamples() });
    const rr = call(hostWith([rev]).host, 'apply', { mode: 'bezier', points, samples: linearSamples() });
    check(rn.ok && rr.ok, 'apply(bezier points) succeeds on both normal and time-reversed layers', { rn, rr });

    if (rn.ok && rr.ok) {
      // Normal: key 1 (t=1) outEase is +150/20, key 2 (t=3) inEase is +116.6667/30
      close(normal.outEase[0][0].speed, 150, 1e-6, 'Normal layer outgoing speed at t=1 is +150');
      close(normal.inEase[1][0].speed, 350 / 3, 1e-6, 'Normal layer incoming speed at t=3 is +116.6667');

      // Reversed: raw key 2 (t=1) inEase holds comp-time outgoing with negated speed; raw key 1 (t=3) outEase holds comp-time incoming
      close(rev.inEase[1][0].speed, -150, 1e-6, 'Reversed layer raw inEase at t=1 (raw key 2) has negated outgoing speed -150');
      close(rev.inEase[1][0].influence, 20, 1e-6, 'Reversed layer raw inEase at t=1 has outgoing influence 20');
      close(rev.outEase[0][0].speed, -350 / 3, 1e-6, 'Reversed layer raw outEase at t=3 (raw key 1) has negated incoming speed -116.6667');
      close(rev.outEase[0][0].influence, 30, 1e-6, 'Reversed layer raw outEase at t=3 has incoming influence 30');

      // Outer eases preserved
      close(rev.outEase[1][0].speed, -7, 1e-6, 'Reversed layer preserves outer incoming ease before t=1');
      close(rev.inEase[0][0].speed, -9, 1e-6, 'Reversed layer preserves outer outgoing ease after t=3');

      // Round-trip readCurve on reversed layer recovers ascending comp times and original handles
      const roundTrip = call(hostWith([rev]).host, 'readCurve');
      check(roundTrip.ok === true, 'readCurve() round-trip succeeds after apply on reversed layer', roundTrip);
      if (roundTrip.ok && roundTrip.curve) {
        check(JSON.stringify(roundTrip.curve.keyTimes) === '[1,3]', 'Round-trip keyTimes are ascending [1, 3]', roundTrip.curve.keyTimes);
        close(roundTrip.curve.segments[0][1][0], points[0], 1e-4, 'Round-trip x1 matches on reversed layer');
        close(roundTrip.curve.segments[0][1][1], points[1], 1e-4, 'Round-trip y1 matches on reversed layer');
        close(roundTrip.curve.segments[0][2][0], points[2], 1e-4, 'Round-trip x2 matches on reversed layer');
        close(roundTrip.curve.segments[0][2][1], points[3], 1e-4, 'Round-trip y2 matches on reversed layer');
      }
    }
  }

  // 3c: applyPhysics on reversed layer with broken nearestKeyIndex
  {
    const rev = new Property({ name: 'Opacity', times: [1, 3], values: [0, 100], stretch: -100 });
    const { host } = hostWith([rev]);
    const res = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(res.ok === true, 'applyPhysics succeeds on time-reversed layer with broken nearestKeyIndex', res);
    // Raw times must remain descending in AE storage
    const isDescending = rev.times.every((t, i) => i === 0 || rev.times[i - 1] > t);
    check(isDescending && rev.times.length >= 4, 'Raw keys on reversed layer remain in descending storage order after applyPhysics', rev.times);
    // Intermediate keys must carry AUX_LABEL 14
    const intermediateLabels = rev.times
      .map((t, i) => ({ t, label: rev.labels[i] }))
      .filter((k) => Math.abs(k.t - 1) > 1e-4 && Math.abs(k.t - 3) > 1e-4)
      .map((k) => k.label);
    check(intermediateLabels.length >= 2 && intermediateLabels.every((l) => l === 14),
      'Intermediate keys created by applyPhysics on reversed layer are labeled 14', intermediateLabels);
  }
});

// ---------------------------------------------------------------------------
// Scenario 4: Spatial Position (isSpatial=true, 1 temporal ease group)
// ---------------------------------------------------------------------------

scenario('Scenario 4: Spatial Position zeroes intermediate tangents, disables roving, preserves outer tangents', () => {
  function makeSpatialPosition() {
    return new Property({
      name: 'Position',
      matchName: 'ADBE Position',
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      isSpatial: true,
      easeDimensions: 1,
      times: [0, 1],
      values: [[0, 0], [200, 100]],
      inSpatialTangent: [[15, -25], [-30, 20]],
      outSpatialTangent: [[40, 50], [-12, 34]],
      roving: [false, false]
    });
  }

  function assertSpatialInvariants(prop, label) {
    check(prop.times.length > 2, `${label}: created intermediate spatial keys`, prop.times);
    const first = 1;
    const last = prop.numKeys;
    const firstIn = prop.keyInSpatialTangent(first);
    const lastOut = prop.keyOutSpatialTangent(last);
    check(JSON.stringify(firstIn) === '[15,-25]', `${label}: preserves first key incoming spatial tangent [15, -25]`, firstIn);
    check(JSON.stringify(lastOut) === '[-12,34]', `${label}: preserves last key outgoing spatial tangent [-12, 34]`, lastOut);

    let allIntermediateZero = true;
    const badTangents = [];
    for (let k = 1; k <= prop.numKeys; k += 1) {
      const inT = prop.keyInSpatialTangent(k);
      const outT = prop.keyOutSpatialTangent(k);
      if (k > 1 && JSON.stringify(inT) !== '[0,0]') { allIntermediateZero = false; badTangents.push({ k, side: 'in', inT }); }
      if (k < prop.numKeys && JSON.stringify(outT) !== '[0,0]') { allIntermediateZero = false; badTangents.push({ k, side: 'out', outT }); }
    }
    check(allIntermediateZero, `${label}: sets all intermediate spatial tangents to [0, 0]`, badTangents);

    const rovingDisabledKeys = new Set(
      prop.calls.filter((c) => c.method === 'setRovingAtKey' && c.args[1] === false).map((c) => c.args[0])
    );
    let allRovingDisabled = true;
    const missingRoving = [];
    for (let k = 1; k <= prop.numKeys; k += 1) {
      if (!rovingDisabledKeys.has(k) && !rovingDisabledKeys.has(prop.numKeys + 1 - k)) {
        allRovingDisabled = false;
        missingRoving.push(k);
      }
    }
    check(allRovingDisabled, `${label}: calls setRovingAtKey(k, false) on all written spatial keys`, missingRoving);
    check(prop.roving.every((r) => r === false), `${label}: no written spatial key is left roving`, prop.roving);
  }

  // 4a: apply baked (elastic overshoot)
  {
    const prop = makeSpatialPosition();
    const { host } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(65) });
    check(result.ok === true, 'apply(elastic) baked succeeds on 2D Position', result);
    assertSpatialInvariants(prop, 'apply(elastic) baked');
  }

  // 4b: applyPhysics
  {
    const prop = makeSpatialPosition();
    const { host } = hostWith([prop]);
    const result = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(result.ok === true, 'applyPhysics succeeds on 2D Position', result);
    assertSpatialInvariants(prop, 'applyPhysics');
  }
});

// ---------------------------------------------------------------------------
// Scenario 5: Orientation (matchName = "ADBE Orientation")
// ---------------------------------------------------------------------------

scenario('Scenario 5: ADBE Orientation never calls setSpatialTangentsAtKey', () => {
  function makeOrientation() {
    return new Property({
      name: 'Orientation',
      matchName: 'ADBE Orientation',
      propertyValueType: PropertyValueType.ThreeD,
      isSpatial: true,
      easeDimensions: 1,
      times: [0, 1],
      values: [[0, 0, 0], [90, 180, 45]]
    });
  }

  // 5a: Native bezier segments
  {
    const ori = makeOrientation();
    const { host } = hostWith([ori]);
    const result = call(host, 'apply', {
      mode: 'bezier',
      segments: [[[0, 0], [0.25, 0.2], [0.75, 0.8], [1, 1]]],
      hiddenAnchors: [],
      samples: linearSamples()
    });
    check(result.ok === true, 'apply(bezier) succeeds on ADBE Orientation', result);
    const spatialCalls = ori.calls.filter((c) => c.method === 'setSpatialTangentsAtKey');
    check(spatialCalls.length === 0, 'apply(bezier) NEVER calls setSpatialTangentsAtKey on ADBE Orientation', spatialCalls);
  }

  // 5b: Baked elastic
  {
    const ori = makeOrientation();
    const { host } = hostWith([ori]);
    const result = call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(65) });
    check(result.ok === true, 'apply(elastic) succeeds on ADBE Orientation', result);
    const spatialCalls = ori.calls.filter((c) => c.method === 'setSpatialTangentsAtKey');
    check(spatialCalls.length === 0, 'apply(elastic) NEVER calls setSpatialTangentsAtKey on ADBE Orientation', spatialCalls);
  }

  // 5c: applyPhysics
  {
    const ori = makeOrientation();
    const { host } = hostWith([ori]);
    const result = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(result.ok === true, 'applyPhysics succeeds on ADBE Orientation', result);
    const spatialCalls = ori.calls.filter((c) => c.method === 'setSpatialTangentsAtKey');
    check(spatialCalls.length === 0, 'applyPhysics NEVER calls setSpatialTangentsAtKey on ADBE Orientation', spatialCalls);
  }
});

// ---------------------------------------------------------------------------
// Scenario 6: COLOR Property (PropertyValueType.COLOR, 255x speed, round-trip)
// ---------------------------------------------------------------------------

scenario('Scenario 6: COLOR property native ease speed is 255x naive 0..1 speed and round-trips', () => {
  // 6a: Single-channel color delta [0,0,0,1] -> [0.5,0,0,1] vs scalar 0 -> 0.5
  {
    const color = new Property({
      name: 'Color',
      matchName: 'ADBE Color Control',
      propertyValueType: PropertyValueType.COLOR,
      isSpatial: false,
      easeDimensions: 1,
      times: [0, 2],
      values: [[0, 0, 0, 1], [0.5, 0, 0, 1]]
    });
    const scalar = new Property({
      name: 'CustomScalar',
      matchName: 'ADBE Slider Control',
      propertyValueType: PropertyValueType.OneD,
      hasMin: false,
      hasMax: false,
      easeDimensions: 1,
      times: [0, 2],
      values: [0, 0.5]
    });

    const segments = [[[0, 0], [0.25, 0.4], [0.75, 0.6], [1, 1]]];
    const rc = call(hostWith([color]).host, 'apply', { mode: 'bezier', segments, hiddenAnchors: [], samples: linearSamples() });
    const rs = call(hostWith([scalar]).host, 'apply', { mode: 'bezier', segments, hiddenAnchors: [], samples: linearSamples() });
    check(rc.ok && rs.ok, 'apply(bezier segments) succeeds on COLOR and scalar properties', { rc, rs });

    if (rc.ok && rs.ok) {
      const naiveOut = scalar.outEase[0][0].speed;
      const naiveIn = scalar.inEase[1][0].speed;
      close(naiveOut, 0.4, 1e-8, 'Naive 0..1 scalar outgoing speed is 0.4');
      close(color.outEase[0][0].speed, naiveOut * 255, 1e-5, 'COLOR outgoing ease speed is 255x the naive 0..1 computation');
      close(color.inEase[1][0].speed, naiveIn * 255, 1e-5, 'COLOR incoming ease speed is 255x the naive 0..1 computation');
    }

    const readBack = call(hostWith([color]).host, 'readCurve');
    check(readBack.ok === true, 'readCurve() succeeds on COLOR property after apply', readBack);
    if (readBack.ok && readBack.curve) {
      close(readBack.curve.segments[0][1][0], 0.25, 1e-4, 'COLOR readCurve round-trips x1 within 1e-4');
      close(readBack.curve.segments[0][1][1], 0.4, 1e-4, 'COLOR readCurve round-trips y1 within 1e-4');
      close(readBack.curve.segments[0][2][0], 0.75, 1e-4, 'COLOR readCurve round-trips x2 within 1e-4');
      close(readBack.curve.segments[0][2][1], 0.6, 1e-4, 'COLOR readCurve round-trips y2 within 1e-4');
    }
  }

  // 6b: Multi-channel color delta round-trip within 1e-4
  {
    const color = new Property({
      name: 'Color',
      matchName: 'ADBE Color Control',
      propertyValueType: PropertyValueType.COLOR,
      isSpatial: false,
      easeDimensions: 1,
      times: [0, 2],
      values: [[0.1, 0.2, 0.3, 1], [0.6, 0.5, 0.8, 1]]
    });
    const segments = [[[0, 0], [0.2, 0.35], [0.65, 0.85], [1, 1]]];
    const host = hostWith([color]).host;
    const applied = call(host, 'apply', { mode: 'bezier', segments, hiddenAnchors: [], samples: linearSamples() });
    check(applied.ok === true, 'apply(bezier segments) succeeds on multi-channel COLOR change', applied);
    const readBack = call(host, 'readCurve');
    check(readBack.ok === true, 'readCurve() succeeds on multi-channel COLOR change', readBack);
    if (readBack.ok && readBack.curve) {
      close(readBack.curve.segments[0][1][0], 0.2, 1e-4, 'Multi-channel COLOR round-trips x1 within 1e-4');
      close(readBack.curve.segments[0][1][1], 0.35, 1e-4, 'Multi-channel COLOR round-trips y1 within 1e-4');
      close(readBack.curve.segments[0][2][0], 0.65, 1e-4, 'Multi-channel COLOR round-trips x2 within 1e-4');
      close(readBack.curve.segments[0][2][1], 0.85, 1e-4, 'Multi-channel COLOR round-trips y2 within 1e-4');
    }
  }
});

// ---------------------------------------------------------------------------
// Scenario 7: Spatial Arc-Length readCurve
// ---------------------------------------------------------------------------

scenario('Scenario 7: Spatial arc-length readCurve on curved motion path with unified 1-group ease', () => {
  const prop = new Property({
    name: 'Position',
    matchName: 'ADBE Position',
    propertyValueType: PropertyValueType.TwoD_SPATIAL,
    isSpatial: true,
    easeDimensions: 1,
    times: [0, 2],
    values: [[0, 0], [100, 50]],
    outSpatialTangent: [[-20, 90], [0, 0]],
    inSpatialTangent: [[0, 0], [30, -70]],
    outType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR],
    inType: [KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR]
  });

  // Measure 24-sample arc length along the curved spatial path (matching AE reference integration)
  let arcLen = 0;
  let prev = prop.valueAtTime(0, true);
  for (let i = 1; i <= 24; i += 1) {
    const cur = prop.valueAtTime((2 * i) / 24, true);
    arcLen += vecDist(prev, cur);
    prev = cur;
  }
  const chord = vecDist([0, 0], [100, 50]);
  check(arcLen > chord * 1.3, 'Precondition: curved spatial path arc length is significantly greater than chord length', { arcLen, chord });

  // Switch to BEZIER temporal ease representing [0.25, 0.4, 0.75, 0.6] using arc-length speed
  prop.outType[0] = KeyframeInterpolationType.BEZIER;
  prop.inType[1] = KeyframeInterpolationType.BEZIER;
  const speed = (0.4 / 0.25) * (arcLen / 2);
  prop.outEase[0] = [{ speed, influence: 25 }];
  prop.inEase[1] = [{ speed, influence: 25 }];

  const { host } = hostWith([prop]);
  const read = call(host, 'readCurve');
  check(read.ok === true, 'readCurve() returns ok:true on curved spatial path with 1-group temporal ease', read);
  check(!(read.error && read.error.indexOf('各数值维度的归一化曲线不同') !== -1),
    'readCurve() does NOT reject curved spatial path with "各数值维度的归一化曲线不同"', read.error);
  if (read.ok && read.curve) {
    close(read.curve.segments[0][1][0], 0.25, 0.01, 'Spatial arc-length readCurve recovers x1');
    close(read.curve.segments[0][1][1], 0.4, 0.01, 'Spatial arc-length readCurve recovers y1 using arc length (not chord or per-dim delta)');
    close(read.curve.segments[0][2][0], 0.75, 0.01, 'Spatial arc-length readCurve recovers x2');
    close(read.curve.segments[0][2][1], 0.6, 0.01, 'Spatial arc-length readCurve recovers y2 using arc length');
  }
});

// ---------------------------------------------------------------------------
// Scenario 8: Auto-Bezier & Continuous Disabled Before setTemporalEaseAtKey
// ---------------------------------------------------------------------------

scenario('Scenario 8: setTemporalContinuousAtKey(k,false) & setTemporalAutoBezierAtKey(k,false) precede setTemporalEaseAtKey', () => {
  function assertAutoBezierDisabledBeforeEase(prop, label) {
    const easeCalls = prop.calls.filter((c) => c.method === 'setTemporalEaseAtKey');
    check(easeCalls.length > 0, `${label}: called setTemporalEaseAtKey at least once`, prop.calls.map((c) => c.method));
    const seenKeys = new Set();
    const missing = [];
    for (const callEntry of easeCalls) {
      const k = callEntry.args[0];
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      const priorCont = prop.calls.some((c) => c.seq < callEntry.seq && c.method === 'setTemporalContinuousAtKey' && c.args[0] === k && c.args[1] === false);
      const priorAuto = prop.calls.some((c) => c.seq < callEntry.seq && c.method === 'setTemporalAutoBezierAtKey' && c.args[0] === k && c.args[1] === false);
      if (!priorCont || !priorAuto) missing.push({ key: k, priorCont, priorAuto });
    }
    check(missing.length === 0, `${label}: disables continuous & auto-bezier before first setTemporalEaseAtKey on every key`, missing);
    check(prop.autoBezierOverwrites.length === 0, `${label}: no setTemporalEaseAtKey call occurred while auto-bezier/continuous was still active`, prop.autoBezierOverwrites);
  }

  // 8a: Native bezier points
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [0, 100],
      temporalContinuous: [true, true],
      temporalAutoBezier: [true, true]
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'bezier', points: [0.3, 0.2, 0.7, 0.8], samples: linearSamples() });
    check(result.ok === true, 'apply(bezier points) succeeds for auto-bezier check', result);
    assertAutoBezierDisabledBeforeEase(prop, 'apply(bezier points)');
  }

  // 8b: Multi-segment native bezier
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 2],
      values: [0, 100],
      temporalContinuous: [true, true],
      temporalAutoBezier: [true, true]
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'apply', {
      mode: 'bezier',
      segments: [
        [[0, 0], [0.2, 0.1], [0.3, 0.4], [0.5, 0.5]],
        [[0.5, 0.5], [0.6, 0.6], [0.8, 0.9], [1, 1]]
      ],
      hiddenAnchors: [],
      samples: linearSamples()
    });
    check(result.ok === true, 'apply(bezier segments) succeeds for auto-bezier check', result);
    assertAutoBezierDisabledBeforeEase(prop, 'apply(bezier segments)');
  }

  // 8c: applyPhysics
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [0, 100],
      temporalContinuous: [true, true],
      temporalAutoBezier: [true, true]
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(result.ok === true, 'applyPhysics succeeds for auto-bezier check', result);
    assertAutoBezierDisabledBeforeEase(prop, 'applyPhysics');
  }
});

// ---------------------------------------------------------------------------
// Scenario 9: AUX_LABEL Preservation & clearBaked()
// ---------------------------------------------------------------------------

scenario('Scenario 9: AUX_LABEL (14) preservation, replacement, and clearBaked()', () => {
  // 9a: clearBaked removes ONLY label===14 strictly between consecutive selected non-AUX keys
  {
    const prop = new Property({
      name: 'Opacity',
      times: [-1, 0, 0.25, 0.5, 1.0, 1.5, 2, 3],
      values: [5, 0, 10, 20, 42, 60, 100, 95],
      labels: [14, 0, 14, 14, 0, 14, 0, 14],
      selectedKeys: [2, 4, 7] // t=0 (non-AUX), t=0.5 (AUX), t=2 (non-AUX)
    });
    const { host, app } = hostWith([prop]);
    const result = call(host, 'clearBaked');
    check(result.ok === true, 'clearBaked() returns ok:true', result);
    check(result.removed === 3, 'clearBaked() reports removed:3 (keys at 0.25, 0.5, 1.5)', result);
    check(result.propertyCount === 1 && Array.isArray(result.skipped), 'clearBaked() returns propertyCount and skipped array', result);

    check(JSON.stringify(prop.times) === '[-1,0,1,2,3]',
      'clearBaked() removes ONLY interior AUX keys and preserves outside AUX keys (-1, 3) and unselected user key (1.0)', prop.times);

    const userIdx = prop.rawIndexAtTime(1.0);
    check(userIdx > 0 && prop.keyValue(userIdx) === 42 && prop.keyLabel(userIdx) === 0,
      'clearBaked() preserves user unlabeled key at t=1.0 with value 42 and label 0');

    const ep0 = prop.rawIndexAtTime(0);
    const ep2 = prop.rawIndexAtTime(2);
    check(ep0 > 0 && ep2 > 0 && prop.keySelected(ep0) && prop.keySelected(ep2),
      'clearBaked() reselects endpoints t=0 and t=2 after removal', prop.selectedKeys);

    check(app.undoGroups === 1 && app.endGroups === 1 && app.undoDepth === 0 && app.maxUndoDepth === 1,
      'clearBaked() uses exactly one balanced UndoGroup', app);
  }

  // 9b: applyPhysics cleans/replaces old unselected AUX keys between selected endpoints
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 0.2, 0.4, 0.6, 0.8, 1],
      values: [0, 15, 30, 45, 60, 100],
      labels: [0, 14, 14, 14, 14, 0],
      selectedKeys: [1, 6] // only the two non-AUX endpoints selected
    });
    const { host } = hostWith([prop]);
    const result = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(result.ok === true, 'applyPhysics succeeds when unselected AUX keys sit between selected endpoints', result);
    check(result.removedKeys >= 4, 'applyPhysics reports removing old AUX keys', result);
    const strictlyIncreasing = prop.times.every((t, i) => i === 0 || t > prop.times[i - 1]);
    check(strictlyIncreasing, 'applyPhysics leaves no duplicate key times after replacing AUX keys', prop.times);
    const interiorLabels = prop.times
      .map((t, i) => ({ t, label: prop.labels[i] }))
      .filter((k) => Math.abs(k.t) > 1e-4 && Math.abs(k.t - 1) > 1e-4)
      .map((k) => k.label);
    check(interiorLabels.length >= 2 && interiorLabels.every((l) => l === 14),
      'All intermediate keys written by applyPhysics are tagged with label 14', interiorLabels);

    // clearBaked afterwards strips all baked keys back down to endpoints
    const cleared = call(host, 'clearBaked');
    check(cleared.ok === true && JSON.stringify(prop.times) === '[0,1]',
      'clearBaked() after applyPhysics restores just the two endpoint keys', { cleared, times: prop.times });
  }

  // 9c: User's unselected non-AUX key between selected endpoints is NEVER deleted
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 0.25, 0.5, 1],
      values: [0, 15, 42, 100],
      labels: [0, 14, 0, 0],
      selectedKeys: [1, 4] // t=0 and t=1 selected; t=0.5 is user's unselected key
    });
    const { host } = hostWith([prop]);
    call(host, 'applyPhysics', gentlePhysicsPlan());
    const userIdx = prop.rawIndexAtTime(0.5);
    check(userIdx > 0 && prop.keyValue(userIdx) === 42 && prop.keyLabel(userIdx) === 0,
      'applyPhysics never deletes or relabels a user unlabeled key sitting unselected between selected keys',
      { times: prop.times, values: prop.values, labels: prop.labels });
  }

  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 0.25, 0.5, 1],
      values: [0, 15, 42, 100],
      labels: [0, 14, 0, 0],
      selectedKeys: [1, 4]
    });
    const { host } = hostWith([prop]);
    call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(33) });
    const userIdx = prop.rawIndexAtTime(0.5);
    check(userIdx > 0 && prop.keyValue(userIdx) === 42 && prop.keyLabel(userIdx) === 0,
      'apply(elastic) never deletes or relabels a user unlabeled key sitting unselected between selected keys',
      { times: prop.times, values: prop.values, labels: prop.labels });
  }
});

// ---------------------------------------------------------------------------
// Scenario 10: Single Undo Group (Normal & Mid-Mutation Error Paths)
// ---------------------------------------------------------------------------

scenario('Scenario 10: Single balanced UndoGroup on all mutating calls including error paths', () => {
  function assertSingleUndo(app, props, label, expectMutation = true) {
    check(app.undoDepth === 0 && app.undoErrors.length === 0, `${label}: undo stack balanced (depth 0)`, app);
    check(app.maxUndoDepth <= 1, `${label}: never nests UndoGroups (maxUndoDepth <= 1)`, app);
    if (expectMutation) {
      check(app.undoGroups === 1 && app.endGroups === 1, `${label}: exactly one beginUndoGroup/endUndoGroup pair`, app);
    } else {
      check(app.undoGroups === app.endGroups && app.undoGroups <= 1, `${label}: zero or one balanced UndoGroup`, app);
    }
    const outside = props.flatMap((p) => p.mutationsOutsideUndo);
    check(outside.length === 0, `${label}: zero property mutations occurred outside an open UndoGroup`, outside);
  }

  // Read-only calls open 0 undo groups
  {
    const prop = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] });
    const { host, app } = hostWith([prop]);
    call(host, 'ping');
    call(host, 'inspect');
    call(host, 'readCurve');
    call(host, 'easeCopyCopy');
    check(app.undoGroups === 0 && app.endGroups === 0, 'Read-only calls (ping, inspect, readCurve, easeCopyCopy) open zero UndoGroups', app);
  }

  // Normal mutating paths
  {
    const prop = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(33) });
    check(res.ok === true, 'apply(elastic) succeeds for undo check', res);
    assertSingleUndo(app, [prop], 'apply(elastic) normal path');
  }
  {
    const prop = new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(res.ok === true, 'applyPhysics succeeds for undo check', res);
    assertSingleUndo(app, [prop], 'applyPhysics normal path');
  }
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 0.5, 1],
      values: [0, 50, 100],
      labels: [0, 14, 0],
      selectedKeys: [1, 3]
    });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'clearBaked');
    check(res.ok === true, 'clearBaked succeeds for undo check', res);
    assertSingleUndo(app, [prop], 'clearBaked normal path');
  }

  // Mid-mutation error paths: fault injected AFTER beginUndoGroup has opened
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [0, 100],
      faults: { setTemporalEaseAtKey: { after: 0, message: 'Simulated AE ease failure' } }
    });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'apply', { mode: 'bezier', points: [0.25, 0.5, 0.75, 0.5], samples: linearSamples() });
    check(res.ok === false, 'apply returns ok:false when setTemporalEaseAtKey throws mid-write', res);
    assertSingleUndo(app, [prop], 'apply mid-mutation error path');
  }
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [0, 100],
      faults: { setTemporalEaseAtKey: { after: 0, message: 'Simulated AE physics ease failure' } }
    });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'applyPhysics', gentlePhysicsPlan());
    check(res.ok === false, 'applyPhysics returns ok:false when setTemporalEaseAtKey throws mid-write', res);
    assertSingleUndo(app, [prop], 'applyPhysics mid-mutation error path');
  }
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 0.5, 1],
      values: [0, 50, 100],
      labels: [0, 14, 0],
      selectedKeys: [1, 3],
      faults: { removeKey: { after: 0, message: 'Simulated AE removeKey failure' } }
    });
    const { host, app } = hostWith([prop]);
    const res = call(host, 'clearBaked');
    check(res.ok === false, 'clearBaked returns ok:false when removeKey throws mid-write', res);
    assertSingleUndo(app, [prop], 'clearBaked mid-mutation error path');
  }
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1],
      values: [0, 100],
      faults: { setTemporalEaseAtKey: { after: 0, message: 'Simulated AE EaseCopy failure' } }
    });
    const { host, app } = hostWith([prop]);
    const copied = call(hostWith([new Property({ name: 'Opacity', times: [0, 1], values: [0, 100] })]).host, 'easeCopyCopy');
    const res = call(host, 'easeCopyPaste', { kind: 'ease', groups: copied.groups || [] });
    check(res.ok === false, 'easeCopyPaste returns ok:false when setTemporalEaseAtKey throws mid-write', res);
    assertSingleUndo(app, [prop], 'easeCopyPaste mid-mutation error path');
  }
});

// ---------------------------------------------------------------------------
// Scenario 11: ES3 Compliance Scan of hostscript.jsx
// ---------------------------------------------------------------------------

scenario('Scenario 11: hostscript.jsx ES3 compliance (no ES5+/ES6+ syntax outside comments/strings)', () => {
  const source = fs.readFileSync(HOST_JSX_PATH, 'utf8');
  const violations = findES3Violations(source);
  check(violations.length === 0,
    'hostscript.jsx contains no const, let, =>, `, Math.hypot, Array.isArray, .forEach(, .map(, .filter( outside comments/strings',
    violations);
});

// ---------------------------------------------------------------------------
// Scenario 12: Locked Layer (layer.locked = true)
// ---------------------------------------------------------------------------

const MUTATING_METHODS = new Set([
  'setValueAtTime', 'setValueAtKey', 'removeKey', 'setTemporalEaseAtKey',
  'setInterpolationTypeAtKey', 'setSpatialTangentsAtKey', 'setLabelAtKey',
  'setTemporalContinuousAtKey', 'setTemporalAutoBezierAtKey',
  'setSpatialContinuousAtKey', 'setSpatialAutoBezierAtKey', 'setRovingAtKey'
]);

function findNoticeFor(entries, propertyName, extraPattern) {
  if (!Array.isArray(entries)) return null;
  for (const entry of entries) {
    if (!entry) continue;
    const text = typeof entry === 'string' ? entry : JSON.stringify(entry);
    if (text.indexOf(propertyName) !== -1 || (extraPattern && extraPattern.test(text))) return entry;
  }
  return null;
}

function noticeReason(entry) {
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  return String(entry.reason || entry.message || entry.warning || '');
}

scenario('Scenario 12: Locked layer (layer.locked = true) is skipped while sibling unlocked properties apply', () => {
  function makePair() {
    const lockedProp = new Property({
      name: 'Opacity',
      matchName: 'ADBE Opacity',
      layer: new AVLayer({ name: 'Locked Layer', index: 1, locked: true }),
      times: [0, 1],
      values: [10, 90]
    });
    const unlockedProp = new Property({
      name: 'Slider',
      matchName: 'ADBE Slider Control',
      hasMin: false,
      hasMax: false,
      layer: new AVLayer({ name: 'Unlocked Layer', index: 2, locked: false }),
      times: [0, 1],
      values: [0, 100]
    });
    return { lockedProp, unlockedProp };
  }

  // 12a: Native bezier points
  {
    const { lockedProp, unlockedProp } = makePair();
    const { host, app } = hostWith([lockedProp, unlockedProp]);
    const result = call(host, 'apply', { mode: 'bezier', points: [0.25, 0.5, 0.75, 0.5], samples: linearSamples() });
    check(result.ok === true, '12a: apply(bezier) succeeds when one target is locked and a sibling is unlocked', result);
    const skipEntry = findNoticeFor(result.skipped, 'Opacity');
    check(!!skipEntry && noticeReason(skipEntry).trim().length > 0,
      '12a: Locked-layer target is reported in skipped[] with a non-empty reason', result.skipped);
    check(!findNoticeFor(result.skipped, 'Slider'),
      '12a: Unlocked sibling property is NOT listed in skipped[]', result.skipped);
    const lockedMutations = lockedProp.calls.filter((c) => MUTATING_METHODS.has(c.method));
    check(lockedMutations.length === 0, '12a: Locked-layer target receives zero mutating DOM calls', lockedMutations);
    check(JSON.stringify(lockedProp.values) === '[10,90]' && lockedProp.outEase[0][0].speed === 0,
      '12a: Locked-layer target values and eases remain untouched', {
        values: lockedProp.values,
        outEase: lockedProp.outEase[0]
      });
    close(unlockedProp.outEase[0][0].speed, 200, 1e-6, '12a: Unlocked sibling receives expected outgoing ease speed (200)');
    close(unlockedProp.inEase[1][0].speed, 200, 1e-6, '12a: Unlocked sibling receives expected incoming ease speed (200)');
    check(app.undoDepth === 0 && app.undoErrors.length === 0 && app.undoGroups === app.endGroups,
      '12a: Locked-layer skip keeps UndoGroup balanced', app);
  }

  // 12b: Baked elastic mode
  {
    const { lockedProp, unlockedProp } = makePair();
    const { host, app } = hostWith([lockedProp, unlockedProp]);
    const result = call(host, 'apply', { mode: 'elastic', samples: linearSamples(17) });
    check(result.ok === true, '12b: apply(elastic) succeeds when one target is locked and a sibling is unlocked', result);
    const skipEntry = findNoticeFor(result.skipped, 'Opacity');
    check(!!skipEntry && noticeReason(skipEntry).trim().length > 0,
      '12b: Locked-layer target in baked mode is reported in skipped[] with a non-empty reason', result.skipped);
    const lockedMutations = lockedProp.calls.filter((c) => MUTATING_METHODS.has(c.method));
    check(lockedMutations.length === 0 && lockedProp.times.length === 2,
      '12b: Locked-layer target receives zero baked key writes', { times: lockedProp.times, lockedMutations });
    check(unlockedProp.times.length > 2 && (unlockedProp.callCounts.setValueAtTime || 0) > 0,
      '12b: Unlocked sibling still receives baked interior keys', unlockedProp.times);
    check(app.undoDepth === 0 && app.undoErrors.length === 0 && app.undoGroups === app.endGroups,
      '12b: Locked-layer skip in baked mode keeps UndoGroup balanced', app);
  }
});

// ---------------------------------------------------------------------------
// Scenario 13: Per-Property Isolation (setValueAtTime throws on one property)
// ---------------------------------------------------------------------------

scenario('Scenario 13: Per-property isolation when setValueAtTime throws mid-apply', () => {
  function makePair() {
    const failing = new Property({
      name: 'BrokenOpacity',
      matchName: 'ADBE Opacity',
      times: [0, 1],
      values: [0, 100],
      faults: { setValueAtTime: { after: 0, message: 'Simulated AE setValueAtTime failure' } }
    });
    const healthy = new Property({
      name: 'HealthySlider',
      matchName: 'ADBE Slider Control',
      hasMin: false,
      hasMax: false,
      times: [0, 1],
      values: [0, 100]
    });
    return { failing, healthy };
  }

  function assertIsolated(result, app, failing, healthy, label) {
    const notices = []
      .concat(Array.isArray(result.skipped) ? result.skipped : [])
      .concat(Array.isArray(result.warnings) ? result.warnings : []);
    const reported = findNoticeFor(notices, 'BrokenOpacity', /setValueAtTime|Simulated AE/i);
    check(!!reported, `${label}: per-property failure is surfaced in skipped[] or warnings[]`, {
      skipped: result.skipped,
      warnings: result.warnings
    });
    check(app.undoDepth === 0 && app.undoErrors.length === 0 && app.undoGroups === app.endGroups && app.undoGroups >= 1,
      `${label}: beginUndoGroup/endUndoGroup stay balanced`, app);
    check(app.maxUndoDepth <= 1, `${label}: error isolation never nests UndoGroups`, app);
    const outside = failing.mutationsOutsideUndo.concat(healthy.mutationsOutsideUndo);
    check(outside.length === 0, `${label}: zero mutations occurred outside an open UndoGroup`, outside);
  }

  // 13a: Baked elastic mode
  {
    const { failing, healthy } = makePair();
    const { host, app } = hostWith([failing, healthy]);
    const result = call(host, 'apply', { mode: 'elastic', samples: linearSamples(17) });
    check(result.ok === true, '13a: apply(elastic) does not abort sibling properties when setValueAtTime throws', result);
    check(healthy.times.length > 2 && (healthy.callCounts.setValueAtTime || 0) > 0,
      '13a: Healthy sibling still receives baked interior keys after sibling setValueAtTime failure', {
        times: healthy.times,
        setValueAtTimeCalls: healthy.callCounts.setValueAtTime || 0
      });
    assertIsolated(result, app, failing, healthy, '13a');
  }

  // 13b: Native multi-segment bezier mode (applyMulti also writes via setValueAtTime)
  {
    const { failing, healthy } = makePair();
    const { host, app } = hostWith([failing, healthy]);
    const result = call(host, 'apply', {
      mode: 'bezier',
      segments: [[[0, 0], [0.25, 0.5], [0.75, 0.5], [1, 1]]],
      hiddenAnchors: [],
      samples: linearSamples()
    });
    check(result.ok === true, '13b: apply(bezier segments) does not abort siblings when setValueAtTime throws', result);
    check((healthy.callCounts.setTemporalEaseAtKey || 0) > 0 && healthy.outEase[0][0].speed > 0,
      '13b: Healthy sibling still receives native ease writes after sibling setValueAtTime failure', {
        setTemporalEaseCalls: healthy.callCounts.setTemporalEaseAtKey || 0,
        outSpeed: healthy.outEase[0][0].speed
      });
    assertIsolated(result, app, failing, healthy, '13b');
  }
});

// ---------------------------------------------------------------------------
// Scenario 14: Short Span (< 2 Frames) in apply Baked Mode
// ---------------------------------------------------------------------------

scenario('Scenario 14: Span shorter than 2 frames in apply baked mode creates no interior sub-frame key', () => {
  const frameDuration = 1 / 24;

  function assertZeroSubFrameKeys(prop, endTime, label) {
    const interiorTimes = prop.times.filter((t) => t > 1e-6 && t < endTime - 1e-6);
    check(prop.times.length === 2 && interiorTimes.length === 0,
      `${label}: zero interior sub-frame keys created`, prop.times);
    const subFrameWrites = prop.calls.filter(
      (c) => c.method === 'setValueAtTime' && c.args[0] > 1e-6 && c.args[0] < endTime - 1e-6
    );
    check(subFrameWrites.length === 0,
      `${label}: setValueAtTime is never called at an interior sub-frame time`, subFrameWrites);
  }

  function assertWithValidSibling(spanFrames, label) {
    const endTime = spanFrames * frameDuration;
    const shortProp = new Property({
      name: 'Opacity',
      times: [0, endTime],
      values: [0, 100]
    });
    const sibling = new Property({
      name: 'Slider',
      matchName: 'ADBE Slider Control',
      hasMin: false,
      hasMax: false,
      times: [0, 1],
      values: [0, 100]
    });
    const { host, app } = hostWith([shortProp, sibling], { frameDuration });
    const result = call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(33) });
    check(result.ok === true, `${label}: apply(elastic) succeeds on batch containing a ${spanFrames}-frame span`, result);
    assertZeroSubFrameKeys(shortProp, endTime, `${label} (${spanFrames}-frame span)`);
    check(sibling.times.length > 2 && (sibling.callCounts.setValueAtTime || 0) > 0,
      `${label}: valid 1s sibling span still receives baked interior keys`, sibling.times);
    check(app.undoDepth === 0 && app.undoErrors.length === 0 && app.undoGroups === app.endGroups,
      `${label}: UndoGroup remains balanced`, app);
  }

  assertWithValidSibling(1, '14a');
  assertWithValidSibling(1.5, '14b');

  // 14c: Standalone 1-frame span (only selected target) — must never create a sub-frame key
  {
    const endTime = frameDuration;
    const solo = new Property({
      name: 'Opacity',
      times: [0, endTime],
      values: [0, 100]
    });
    const { host, app } = hostWith([solo], { frameDuration });
    const result = call(host, 'apply', { mode: 'elastic', samples: elasticOvershootSamples(33) });
    assertZeroSubFrameKeys(solo, endTime, '14c (standalone 1-frame span)');
    const soloSkip = findNoticeFor(result.skipped, 'Opacity');
    check(
      result.ok === true || (!!soloSkip && noticeReason(soloSkip).trim().length > 0),
      '14c: standalone 1-frame span either applies cleanly or skips with a non-empty reason in skipped[]',
      result
    );
    check(app.undoDepth === 0 && app.undoErrors.length === 0 && app.undoGroups === app.endGroups,
      '14c: standalone 1-frame span keeps UndoGroup balanced', app);
  }
});

// ---------------------------------------------------------------------------
// Scenario 15: Expression-Enabled Property
// ---------------------------------------------------------------------------

scenario('Scenario 15: Expression-enabled property still writes keys and surfaces a warning', () => {
  function assertExpressionWarning(result, label) {
    const notices = []
      .concat(Array.isArray(result.warnings) ? result.warnings : [])
      .concat(Array.isArray(result.skipped) ? result.skipped : []);
    const warning = findNoticeFor(notices, 'Opacity', /expression|表达式/i);
    check(!!warning, `${label}: expression-enabled write surfaces a warning in warnings[] or skipped[]`, {
      warnings: result.warnings,
      skipped: result.skipped
    });
  }

  // 15a: Baked elastic mode
  {
    const prop = new Property({
      name: 'Opacity',
      matchName: 'ADBE Opacity',
      times: [0, 1],
      values: [0, 100],
      expressionEnabled: true,
      expression: 'wiggle(2, 15)'
    });
    const { host, app } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'elastic', samples: linearSamples(17) });
    check(result.ok === true, '15a: apply(elastic) succeeds on an expression-enabled property', result);
    check(prop.times.length > 2 && (prop.callCounts.setValueAtTime || 0) > 0,
      '15a: Expression-enabled property still writes baked keyframes', {
        keyCount: prop.times.length,
        setValueAtTimeCalls: prop.callCounts.setValueAtTime || 0
      });
    assertExpressionWarning(result, '15a');
    check(app.undoDepth === 0 && app.undoGroups === app.endGroups, '15a: UndoGroup remains balanced', app);
  }

  // 15b: Native bezier points mode
  {
    const prop = new Property({
      name: 'Opacity',
      matchName: 'ADBE Opacity',
      times: [0, 1],
      values: [0, 100],
      expressionEnabled: true,
      expression: 'time * 50'
    });
    const { host, app } = hostWith([prop]);
    const result = call(host, 'apply', { mode: 'bezier', points: [0.25, 0.5, 0.75, 0.5], samples: linearSamples() });
    check(result.ok === true, '15b: apply(bezier) succeeds on an expression-enabled property', result);
    check((prop.callCounts.setTemporalEaseAtKey || 0) > 0, '15b: Expression-enabled property still writes keyframe eases');
    close(prop.outEase[0][0].speed, 200, 1e-6, '15b: Expression-enabled property receives expected outgoing ease speed (200)');
    assertExpressionWarning(result, '15b');
    check(app.undoDepth === 0 && app.undoGroups === app.endGroups, '15b: UndoGroup remains balanced', app);
  }
});

// ---------------------------------------------------------------------------
// Scenario 16: Unified-Spatial Fallback When valueAtTime Throws
// ---------------------------------------------------------------------------

scenario('Scenario 16: Unified-spatial fallback when valueAtTime throws (arc length unavailable)', () => {
  // 16a: Pure-vertical Position move (dX = 0, dY = 800)
  {
    const vertical = new Property({
      name: 'Position',
      matchName: 'ADBE Position',
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      isSpatial: true,
      easeDimensions: 1,
      times: [0, 2],
      values: [[100, 0], [100, 800]],
      faults: { valueAtTime: { after: 0, message: 'Simulated AE valueAtTime unavailable' } }
    });
    const { host } = hostWith([vertical]);
    const result = call(host, 'apply', {
      mode: 'bezier',
      segments: [[[0, 0], [0.25, 0.5], [0.75, 0.5], [1, 1]]],
      hiddenAnchors: [],
      samples: linearSamples()
    });
    check(result.ok === true, '16a: apply(bezier segments) succeeds on pure-vertical Position when valueAtTime throws', result);
    const outSpeed = vertical.outEase[0][0].speed;
    const inSpeed = vertical.inEase[1][0].speed;
    check(typeof outSpeed === 'number' && Number.isFinite(outSpeed) && outSpeed > 0,
      '16a: Pure-vertical (dX=0, dY=800) outgoing unified-spatial speed is positive and finite (not 0)', outSpeed);
    check(typeof inSpeed === 'number' && Number.isFinite(inSpeed) && inSpeed > 0,
      '16a: Pure-vertical (dX=0, dY=800) incoming unified-spatial speed is positive and finite (not 0)', inSpeed);
    close(outSpeed, 800, 1e-5, '16a: Pure-vertical fallback outgoing speed uses chord magnitude (800 / 2s * slope 2 = 800)');
    close(inSpeed, 800, 1e-5, '16a: Pure-vertical fallback incoming speed uses chord magnitude (800)');

    const read = call(host, 'readCurve');
    check(read.ok === true, '16a: readCurve() succeeds on pure-vertical Position when valueAtTime throws', read);
    if (read.ok && read.curve) {
      close(read.curve.segments[0][1][1], 0.5, 1e-4, '16a: Pure-vertical readCurve fallback recovers y1 = 0.5 (not flat 0)');
      close(read.curve.segments[0][2][1], 0.5, 1e-4, '16a: Pure-vertical readCurve fallback recovers y2 = 0.5 (not flat 1)');
    }
  }

  // 16b: Leftward Position move (dX = -400, dY = 0)
  {
    const leftward = new Property({
      name: 'Position',
      matchName: 'ADBE Position',
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      isSpatial: true,
      easeDimensions: 1,
      times: [0, 2],
      values: [[400, 200], [0, 200]],
      faults: { valueAtTime: { after: 0, message: 'Simulated AE valueAtTime unavailable' } }
    });
    const { host } = hostWith([leftward]);
    const result = call(host, 'apply', {
      mode: 'bezier',
      segments: [[[0, 0], [0.25, 0.5], [0.75, 0.5], [1, 1]]],
      hiddenAnchors: [],
      samples: linearSamples()
    });
    check(result.ok === true, '16b: apply(bezier segments) succeeds on leftward Position when valueAtTime throws', result);
    const outSpeed = leftward.outEase[0][0].speed;
    const inSpeed = leftward.inEase[1][0].speed;
    check(typeof outSpeed === 'number' && Number.isFinite(outSpeed) && outSpeed >= 0,
      '16b: Leftward (dX=-400) outgoing unified-spatial speed is never negative', outSpeed);
    check(typeof inSpeed === 'number' && Number.isFinite(inSpeed) && inSpeed >= 0,
      '16b: Leftward (dX=-400) incoming unified-spatial speed is never negative', inSpeed);
    close(outSpeed, 400, 1e-5, '16b: Leftward fallback outgoing speed uses positive chord magnitude (400 / 2s * slope 2 = 400)');
    close(inSpeed, 400, 1e-5, '16b: Leftward fallback incoming speed uses positive chord magnitude (400)');
  }
});

// ---------------------------------------------------------------------------
// Scenario 17: inspect() Span (startTime, endTime, durationSec)
// ---------------------------------------------------------------------------

scenario('Scenario 17: inspect() returns startTime, endTime, durationSec for a valid selection', () => {
  // 17a: Selected sub-span [1, 3.5] inside a 4-key property
  {
    const prop = new Property({
      name: 'Opacity',
      times: [0, 1, 3.5, 5],
      values: [0, 20, 80, 100],
      selectedKeys: [2, 3]
    });
    const { host, app } = hostWith([prop], { frameDuration: 1 / 24 });
    const inspection = call(host, 'inspect');
    check(inspection.ok === true && inspection.canApply === true,
      '17a: inspect() succeeds on valid contiguous sub-span selection', inspection);
    close(inspection.startTime, 1, 1e-9, '17a: inspect() returns selected startTime (1s)');
    close(inspection.endTime, 3.5, 1e-9, '17a: inspect() returns selected endTime (3.5s)');
    close(inspection.durationSec, 2.5, 1e-9, '17a: inspect() returns selected durationSec (2.5s)');
    check(app.undoGroups === 0 && app.endGroups === 0, '17a: inspect() span query opens zero UndoGroups', app);
  }

  // 17b: Time-reversed layer still reports ascending comp-time span
  {
    const rev = new Property({
      name: 'Opacity',
      times: [1, 3],
      values: [0, 100],
      stretch: -100
    });
    const { host } = hostWith([rev]);
    const inspection = call(host, 'inspect');
    check(inspection.ok === true, '17b: inspect() succeeds on time-reversed layer', inspection);
    close(inspection.startTime, 1, 1e-9, '17b: inspect() on reversed layer reports comp-time startTime (1s)');
    close(inspection.endTime, 3, 1e-9, '17b: inspect() on reversed layer reports comp-time endTime (3s)');
    close(inspection.durationSec, 2, 1e-9, '17b: inspect() on reversed layer reports comp-time durationSec (2s)');
  }
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`# pass ${checks - failures.length}`);
console.log(`# fail ${failures.length}`);
if (failures.length) {
  console.log('# Failed checks:');
  for (const f of failures) {
    console.log(`#   ${f.index}. ${f.message}`);
  }
  process.exitCode = 1;
}
console.log(`1..${checks}`);
