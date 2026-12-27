(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VeloModel = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MODEL = 'continuous-v3';
  var TAU = Math.PI * 2;
  var EASE_MODES = ['standard', 'linear', 'attack', 'return', 'yoyo'];
  var DEFAULTS = {
    model: MODEL,
    mode: 'bezier',
    direction: 'out',
    x1: 0.42,
    y1: 0,
    x2: 0.58,
    y2: 1,
    elastic_gain: 0.5,
    frequency: 2,
    decay: 5,
    restitution: 0.5,
    bounce_period: 0.5,
    precision: 300,
    stiff: 0.5,
    settle: 0.5,
    heavy: 0.5,
    first_bounce: 0.5,
    sparse_keys: true,
    ease_mode: 'standard',
    overshoot: 1
  };

  var PRESETS = {
    linear: { label: '线性', mode: 'bezier', points: [0, 0, 1, 1] },
    fast: { label: '快速', mode: 'bezier', points: [1 / 3, 2 / 3, 2 / 3, 1] },
    slow: { label: '缓慢', mode: 'bezier', points: [0.65, 0, 0.9, 0.3] },
    smooth: { label: '平滑', mode: 'bezier', points: [0.42, 0, 0.58, 1] },
    sine_in: { label: 'Sine In', mode: 'bezier', points: [0.47, 0, 0.745, 0.715] },
    sine_out: { label: 'Sine Out', mode: 'bezier', points: [0.39, 0.575, 0.565, 1] },
    sine_inout: { label: 'Sine I/O', mode: 'bezier', points: [0.445, 0.05, 0.55, 0.95] },
    quad_in: { label: 'Quad In', mode: 'bezier', points: [0.55, 0.085, 0.68, 0.53] },
    quad_out: { label: 'Quad Out', mode: 'bezier', points: [0.25, 0.46, 0.45, 0.94] },
    quad_inout: { label: 'Quad I/O', mode: 'bezier', points: [0.455, 0.03, 0.515, 0.955] },
    cubic_in: { label: 'Cubic In', mode: 'bezier', points: [0.55, 0.055, 0.675, 0.19] },
    cubic_out: { label: 'Cubic Out', mode: 'bezier', points: [0.215, 0.61, 0.355, 1] },
    cubic_inout: { label: 'Cubic I/O', mode: 'bezier', points: [0.645, 0.045, 0.645, 1] },
    quart_in: { label: 'Quart In', mode: 'bezier', points: [0.895, 0.03, 0.895, 0.22] },
    quart_out: { label: 'Quart Out', mode: 'bezier', points: [0.165, 0.84, 0.44, 1] },
    quart_inout: { label: 'Quart I/O', mode: 'bezier', points: [0.77, 0, 0.77, 1] },
    elastic_in: { label: 'Elastic In', mode: 'elastic', direction: 'in' },
    elastic_out: { label: 'Elastic Out', mode: 'elastic', direction: 'out' },
    elastic_inout: { label: 'Elastic I/O', mode: 'elastic', direction: 'inout' },
    bounce_in: { label: 'Bounce In', mode: 'bounce', direction: 'in' },
    bounce_out: { label: 'Bounce Out', mode: 'bounce', direction: 'out' },
    bounce_inout: { label: 'Bounce I/O', mode: 'bounce', direction: 'inout' }
  };

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, Number(value)));
  }

  function finite(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function copy(object) {
    var result = {};
    Object.keys(object || {}).forEach(function (key) { result[key] = object[key]; });
    return result;
  }

  var MAX_SEGMENTS = 16;
  var MIN_ANCHOR_GAP = 0.002;
  function normalizedPoint(value, fallback) {
    if (!(value instanceof Array) || value.length < 2) return fallback.slice();
    return [finite(value[0], fallback[0]), finite(value[1], fallback[1])];
  }

  function normalizeSegments(input) {
    var source = input.slice(0, MAX_SEGMENTS);
    var count = source.length;
    if (!count) return null;
    var raw = source.map(function (segment, index) {
      segment = segment instanceof Array ? segment : [];
      var start = index / count, end = (index + 1) / count;
      return [
        normalizedPoint(segment[0], [start, 0]),
        normalizedPoint(segment[1], [start + 1 / (3 * count), 0]),
        normalizedPoint(segment[2], [start + 2 / (3 * count), 1]),
        normalizedPoint(segment[3], [end, 1])
      ];
    });
    var anchorX = raw.slice(0, -1).map(function (segment, index) {
      return clamp(segment[3][0], 0, 1);
    }).sort(function (a, b) { return a - b; });
    var anchors = [[0, 0]];
    for (var i = 0; i < count - 1; i += 1) {
      var minimum = anchors[i][0] + 0.001;
      var maximum = 1 - (count - i - 1) * 0.001;
      anchors.push([clamp(anchorX[i], minimum, maximum), clamp(raw[i][3][1], -8, 8)]);
    }
    anchors.push([1, 1]);
    var result = [];
    for (i = 0; i < count; i += 1) {
      var startPoint = anchors[i], endPoint = anchors[i + 1];
      result.push([
        startPoint.slice(),
        [clamp(raw[i][1][0], startPoint[0], endPoint[0]), clamp(raw[i][1][1], -8, 8)],
        [clamp(raw[i][2][0], startPoint[0], endPoint[0]), clamp(raw[i][2][1], -8, 8)],
        endPoint.slice()
      ]);
    }
    return result;
  }

  function normalizedHiddenAnchors(input, segments) {
    if (!(input instanceof Array)) return [];
    var result = [];
    input.forEach(function (value) {
      var x = Number(value);
      if (!isFinite(x)) return;
      for (var i = 0; i < segments.length - 1; i += 1) {
        if (Math.abs(segments[i][3][0] - x) <= 1e-12 && !result.some(function (existing) { return Math.abs(existing - x) <= 1e-12; })) {
          result.push(segments[i][3][0]);
          break;
        }
      }
    });
    return result.sort(function (a, b) { return a - b; });
  }

  function isShapeAnchor(input, index) {
    var state = normalize(input);
    if (!state.hiddenAnchors || index <= 0 || !state.segments || index >= state.segments.length) return false;
    var x = state.segments[index - 1][3][0];
    return state.hiddenAnchors.some(function (hidden) { return Math.abs(hidden - x) <= 1e-12; });
  }

  function visibleAnchorCount(input) {
    var state = normalize(input);
    return state.segments ? state.segments.length + 1 - (state.hiddenAnchors || []).length : 2;
  }

  // Structural check only: finite points, strictly increasing connected anchors and
  // pinned [0, 0] / [1, 1] endpoints. Handle coordinates may exceed the editor's
  // [-8, 8] range (e.g. a host curve with extreme overshoot); normalize() clamps them.
  function validSegmentStructure(input) {
    if (!(input instanceof Array) || input.length < 1 || input.length > MAX_SEGMENTS) return false;
    for (var i = 0; i < input.length; i += 1) {
      var segment = input[i];
      if (!(segment instanceof Array) || segment.length !== 4) return false;
      for (var j = 0; j < 4; j += 1) {
        if (!(segment[j] instanceof Array) || segment[j].length !== 2 || !numericPoint(segment[j])) return false;
      }
      if (segment[0][0] >= segment[3][0]) return false;
      if (i > 0 && (input[i - 1][3][0] !== segment[0][0] || input[i - 1][3][1] !== segment[0][1])) return false;
    }
    return input[0][0][0] === 0 && input[0][0][1] === 0 && input[input.length - 1][3][0] === 1 && input[input.length - 1][3][1] === 1;
  }

  function validSegments(input) {
    return validSegmentStructure(input);
  }

  function numericPoint(point) {
    return typeof point[0] === 'number' && isFinite(point[0]) && typeof point[1] === 'number' && isFinite(point[1]);
  }

  function normalizeEaseMode(value) {
    if (typeof value !== 'string') return DEFAULTS.ease_mode;
    var mode = value.toLowerCase();
    return EASE_MODES.indexOf(mode) !== -1 ? mode : DEFAULTS.ease_mode;
  }

  function normalizeOvershoot(value) {
    if (value === null || value === '') return DEFAULTS.overshoot;
    return clamp(finite(value, DEFAULTS.overshoot), 0, 2);
  }

  function normalize(input) {
    var state = copy(DEFAULTS);
    input = input || {};
    Object.keys(DEFAULTS).forEach(function (key) {
      if (input[key] !== undefined) state[key] = input[key];
    });
    state.model = MODEL;
    state.mode = /^(bezier|elastic|bounce)$/.test(state.mode) ? state.mode : 'bezier';
    state.direction = /^(in|out|inout)$/.test(state.direction) ? state.direction : 'out';
    state.ease_mode = normalizeEaseMode(state.ease_mode);
    state.overshoot = normalizeOvershoot(state.overshoot);
    state.x1 = clamp(finite(state.x1, DEFAULTS.x1), 0, 1);
    state.x2 = clamp(finite(state.x2, DEFAULTS.x2), 0, 1);
    state.y1 = clamp(finite(state.y1, DEFAULTS.y1), -8, 8);
    state.y2 = clamp(finite(state.y2, DEFAULTS.y2), -8, 8);
    state.elastic_gain = clamp(finite(state.elastic_gain, 0.5), 0, 1);
    state.frequency = clamp(finite(state.frequency, 2), 0.5, 10);
    state.decay = clamp(finite(state.decay, 5), 1, 20);
    state.restitution = clamp(finite(state.restitution, 0.5), 0, Math.sqrt(0.999));
    state.bounce_period = clamp(finite(state.bounce_period, 0.5), 0.0001, 2);
    state.precision = Math.round(clamp(finite(state.precision, 300), 50, 2000));
    state.stiff = clamp(finite(state.stiff, DEFAULTS.stiff), 0, 1);
    state.settle = clamp(finite(state.settle, DEFAULTS.settle), 0, 1);
    state.heavy = clamp(finite(state.heavy, DEFAULTS.heavy), 0, 1);
    state.first_bounce = clamp(finite(state.first_bounce, DEFAULTS.first_bounce), 0, 1);
    state.sparse_keys = typeof state.sparse_keys === 'boolean' ? state.sparse_keys : DEFAULTS.sparse_keys;
    if (input.segments instanceof Array && input.segments.length) {
      state.segments = normalizeSegments(input.segments);
      state.hiddenAnchors = normalizedHiddenAnchors(input.hiddenAnchors, state.segments);
      if (!state.hiddenAnchors.length) delete state.hiddenAnchors;
    }
    return state;
  }

  function presetState(id) {
    var preset = PRESETS[id];
    if (!preset) throw new Error('Unknown Velo preset: ' + id);
    var state = normalize({ mode: preset.mode, direction: preset.direction || 'out' });
    if (preset.points) {
      state.x1 = preset.points[0];
      state.y1 = preset.points[1];
      state.x2 = preset.points[2];
      state.y2 = preset.points[3];
    }
    return state;
  }

  function endpointSpeed(x1, y1, x2, y2, end) {
    if (end) {
      var oldX1 = x1, oldY1 = y1;
      x1 = 1 - x2; y1 = 1 - y2;
      x2 = 1 - oldX1; y2 = 1 - oldY1;
    }
    var xs = [3 * x1, 3 * x2 - 6 * x1, 1 + 3 * x1 - 3 * x2];
    var ys = [3 * y1, 3 * y2 - 6 * y1, 1 + 3 * y1 - 3 * y2];
    var ix = 0, iy = 0;
    while (ix < 2 && Math.abs(xs[ix]) <= 1e-12) ix += 1;
    while (iy < 2 && Math.abs(ys[iy]) <= 1e-12) iy += 1;
    if (iy > ix) return 0;
    if (iy < ix) return ys[iy] < 0 ? -Infinity : Infinity;
    return ys[iy] / xs[ix];
  }

  // Safeguarded Newton + bisection for a monotonic cubic residual(t) = x(t) - u.
  // Callers pass a cancellation-free residual (complement form for t > 0.5) so
  // vertical tangents at x1=x2=0 and x1=x2=1 converge to full float64 precision.
  function solveCubicParameter(residual, dxAt, guess) {
    var lo = 0, hi = 1, t = clamp(guess, 0, 1);
    for (var i = 0; i < 32; i += 1) {
      var error = residual(t);
      if (error === 0) return t;
      if (error < 0) lo = t; else hi = t;
      var dx = dxAt(t);
      if (Math.abs(dx) > 1e-12 && Math.abs(error / dx) <= 1e-14) return t;
      var candidate = Math.abs(dx) > 1e-12 ? t - error / dx : (lo + hi) * 0.5;
      t = candidate > lo && candidate < hi ? candidate : (lo + hi) * 0.5;
    }
    for (var j = 0; j < 60; j += 1) {
      if (hi - lo <= 1e-15) break;
      var mid = (lo + hi) * 0.5;
      if (mid <= lo || mid >= hi) break;
      var residualMid = residual(mid);
      if (residualMid === 0) return mid;
      if (residualMid < 0) lo = mid; else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  function bezierSpeed(t, x1, y1, x2, y2, dx, dy) {
    if (Math.abs(dx) > 1e-12 || Math.abs(dy) > 1e-12) return derivativeSpeed(dx, dy);
    var mt = 1 - t;
    var d2x = 6 * (mt * (x2 - 2 * x1) + t * (1 - 2 * x2 + x1));
    var d2y = 6 * (mt * (y2 - 2 * y1) + t * (1 - 2 * y2 + y1));
    if (Math.abs(d2x) > 1e-12 || Math.abs(d2y) > 1e-12) return derivativeSpeed(d2x, d2y);
    return derivativeSpeed(6 * (1 - 3 * x2 + 3 * x1), 6 * (1 - 3 * y2 + 3 * y1));
  }

  function bezierPair(u, state) {
    var x1 = state.x1, y1 = state.y1, x2 = state.x2, y2 = state.y2;
    u = clamp(u, 0, 1);
    if (u <= 0) return [0, endpointSpeed(x1, y1, x2, y2, false)];
    if (u >= 1) return [1, endpointSpeed(x1, y1, x2, y2, true)];
    function residual(value) {
      var mv = 1 - value;
      if (value <= 0.5) return 3 * mv * mv * value * x1 + 3 * mv * value * value * x2 + value * value * value - u;
      return (1 - u) - (mv * mv * mv + 3 * mv * mv * value * (1 - x1) + 3 * mv * value * value * (1 - x2));
    }
    function dxAt(value) {
      var mv = 1 - value;
      return 3 * mv * mv * x1 + 6 * mv * value * (x2 - x1) + 3 * value * value * (1 - x2);
    }
    var t = solveCubicParameter(residual, dxAt, u);
    var mt = 1 - t;
    var derivativeX = dxAt(t);
    var derivativeY = 3 * mt * mt * y1 + 6 * mt * t * (y2 - y1) + 3 * t * t * (1 - y2);
    var value = 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t;
    return [value, bezierSpeed(t, x1, y1, x2, y2, derivativeX, derivativeY)];
  }

  function cubicPoint(segment, t) {
    var mt = 1 - t, mt2 = mt * mt, t2 = t * t;
    var p0 = segment[0], p1 = segment[1], p2 = segment[2], p3 = segment[3];
    return [
      mt2 * mt * p0[0] + 3 * mt2 * t * p1[0] + 3 * mt * t2 * p2[0] + t2 * t * p3[0],
      mt2 * mt * p0[1] + 3 * mt2 * t * p1[1] + 3 * mt * t2 * p2[1] + t2 * t * p3[1],
      3 * (mt2 * (p1[0] - p0[0]) + 2 * mt * t * (p2[0] - p1[0]) + t2 * (p3[0] - p2[0])),
      3 * (mt2 * (p1[1] - p0[1]) + 2 * mt * t * (p2[1] - p1[1]) + t2 * (p3[1] - p2[1]))
    ];
  }

  function cubicParameterAtX(segment, u) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    var x0 = segment[0][0], x1 = segment[1][0], x2 = segment[2][0], x3 = segment[3][0];
    var span = x3 - x0;
    if (!(span > 0)) return 0;
    if (u <= x0) return 0;
    if (u >= x3) return 1;
    return solveCubicParameter(function (t) {
      var mt = 1 - t;
      if (t <= 0.5) return 3 * mt * mt * t * (x1 - x0) + 3 * mt * t * t * (x2 - x0) + t * t * t * span - (u - x0);
      return (x3 - u) - (mt * mt * mt * span + 3 * mt * mt * t * (x3 - x1) + 3 * mt * t * t * (x3 - x2));
    }, function (t) {
      var mt = 1 - t;
      return 3 * (mt * mt * (x1 - x0) + 2 * mt * t * (x2 - x1) + t * t * (x3 - x2));
    }, (u - x0) / span);
  }

  function derivativeSpeed(dx, dy) {
    if (Math.abs(dx) > 1e-12) return dy / dx;
    if (Math.abs(dy) <= 1e-12) return 0;
    return dy < 0 ? -Infinity : Infinity;
  }

  function multiBezierPair(u, segments) {
    u = clamp(u, 0, 1);
    var index = 0;
    while (index < segments.length - 1 && u > segments[index][3][0]) index += 1;
    var segment = segments[index];
    var point;
    if (u <= segment[0][0]) point = cubicPoint(segment, 0);
    else if (u >= segment[3][0]) point = cubicPoint(segment, 1);
    else point = cubicPoint(segment, cubicParameterAtX(segment, u));
    return [point[1], derivativeSpeed(point[2], point[3])];
  }

  function interpolatedPoint(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function segmentSpeedAt(segment, end) {
    var point = cubicPoint(segment, end ? 1 : 0);
    return derivativeSpeed(point[2], point[3]);
  }

  function splitAt(input, u) {
    var state = normalize(input);
    if (state.mode !== 'bezier') return state;
    var segments = state.segments || [[[0, 0], [state.x1, state.y1], [state.x2, state.y2], [1, 1]]];
    if (segments.length >= MAX_SEGMENTS || u <= 0.001 || u >= 0.999) return state;
    var index = 0;
    while (index < segments.length - 1 && u > segments[index][3][0]) index += 1;
    var segment = segments[index];
    for (var anchorIndex = 0; anchorIndex < segments.length - 1; anchorIndex += 1) {
      if (Math.abs(u - segments[anchorIndex][3][0]) < MIN_ANCHOR_GAP) return state;
    }
    var t = cubicParameterAtX(segment, u);
    var q0 = interpolatedPoint(segment[0], segment[1], t);
    var q1 = interpolatedPoint(segment[1], segment[2], t);
    var q2 = interpolatedPoint(segment[2], segment[3], t);
    var r0 = interpolatedPoint(q0, q1, t);
    var r1 = interpolatedPoint(q1, q2, t);
    var anchor = interpolatedPoint(r0, r1, t);
    anchor[0] = u;
    var left = [segment[0].slice(), q0, r0, anchor.slice()];
    var right = [anchor.slice(), r1, q2, segment[3].slice()];
    var next = copy(state);
    next.segments = segments.slice(0, index).concat([left, right], segments.slice(index + 1));
    return normalize(next);
  }

  function cloneSegments(segments) {
    return segments.map(function (segment) {
      return segment.map(function (point) { return point.slice(); });
    });
  }

  function removeAnchor(input, index, preserveShape) {
    var state = normalize(input);
    if (!state.segments || index <= 0 || index >= state.segments.length) return state;
    var next = copy(state);
    if (preserveShape) {
      next.segments = cloneSegments(state.segments);
      next.hiddenAnchors = (state.hiddenAnchors || []).concat([state.segments[index - 1][3][0]]);
      return normalize(next);
    }
    var segments = cloneSegments(state.segments);
    var previous = segments[index - 1], following = segments[index];
    segments[index - 1] = [previous[0], previous[1], following[2], following[3]];
    segments.splice(index, 1);
    if (segments.length === 1) {
      next.x1 = segments[0][1][0];
      next.y1 = segments[0][1][1];
      next.x2 = segments[0][2][0];
      next.y2 = segments[0][2][1];
      delete next.segments;
      delete next.hiddenAnchors;
    } else {
      next.segments = segments;
    }
    return normalize(next);
  }

  function pointDistance(a, b) {
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }

  function limitedTangentLength(anchor, direction, length, minimumX, maximumX) {
    var limit = length;
    if (Math.abs(direction[0]) > 1e-12) {
      var xLimit = (direction[0] > 0 ? maximumX - anchor[0] : minimumX - anchor[0]) / direction[0];
      limit = Math.min(limit, xLimit);
    }
    if (Math.abs(direction[1]) > 1e-12) {
      var yLimit = (direction[1] > 0 ? 8 - anchor[1] : -8 - anchor[1]) / direction[1];
      limit = Math.min(limit, yLimit);
    }
    return Math.max(0, limit);
  }

  function continuousTangent(segments, index) {
    var previous = segments[index - 1], following = segments[index];
    var anchor = previous[3];
    var incoming = [anchor[0] - previous[2][0], anchor[1] - previous[2][1]];
    var outgoing = [following[1][0] - anchor[0], following[1][1] - anchor[1]];
    var leftLength = Math.hypot(incoming[0], incoming[1]);
    var rightLength = Math.hypot(outgoing[0], outgoing[1]);
    var x = 0, y = 0;
    if (leftLength > 1e-12) { x += incoming[0] / leftLength; y += incoming[1] / leftLength; }
    if (rightLength > 1e-12) { x += outgoing[0] / rightLength; y += outgoing[1] / rightLength; }
    var length = Math.hypot(x, y);
    if (length <= 1e-12 || Math.abs(x) <= 1e-12) {
      x = following[3][0] - previous[0][0];
      y = following[3][1] - previous[0][1];
      if (Math.abs(x) <= 1e-12) { x = 1; y = 0; }
      length = Math.hypot(x, y);
    }
    return [x / length, y / length];
  }

  function smoothAnchor(input, index) {
    var state = normalize(input);
    if (!state.segments || index <= 0 || index >= state.segments.length) return state;
    var segments = cloneSegments(state.segments);
    var previous = segments[index - 1], following = segments[index];
    var anchor = previous[3];
    var direction = continuousTangent(segments, index);
    var leftLength = pointDistance(previous[2], anchor) || (anchor[0] - previous[0][0]) / 3;
    var rightLength = pointDistance(anchor, following[1]) || (following[3][0] - anchor[0]) / 3;
    leftLength = limitedTangentLength(anchor, [-direction[0], -direction[1]], leftLength, previous[0][0], anchor[0]);
    rightLength = limitedTangentLength(anchor, direction, rightLength, anchor[0], following[3][0]);
    previous[2] = [anchor[0] - direction[0] * leftLength, anchor[1] - direction[1] * leftLength];
    following[1] = [anchor[0] + direction[0] * rightLength, anchor[1] + direction[1] * rightLength];
    var next = copy(state);
    next.segments = segments;
    return normalize(next);
  }

  function snapHandleToTangent(input, segmentIndex, pointIndex, x, y, scaleX, scaleY) {
    var state = normalize(input);
    if (!state.segments || segmentIndex < 0 || segmentIndex >= state.segments.length || (pointIndex !== 1 && pointIndex !== 2)) {
      return { point: [x, y], snapped: false };
    }
    var segments = state.segments;
    var segment = segments[segmentIndex];
    var anchor = pointIndex === 1 ? segment[0] : segment[3];
    var minimumX = segment[0][0], maximumX = segment[3][0];
    var candidate = [clamp(finite(x, anchor[0]), minimumX, maximumX), clamp(finite(y, anchor[1]), -8, 8)];
    var opposite;
    if (pointIndex === 1 && segmentIndex > 0) opposite = segments[segmentIndex - 1][2];
    else if (pointIndex === 2 && segmentIndex < segments.length - 1) opposite = segments[segmentIndex + 1][1];
    if (!opposite) return { point: candidate, snapped: false };
    var direction = [anchor[0] - opposite[0], anchor[1] - opposite[1]];
    var directionLength = Math.hypot(direction[0], direction[1]);
    if (directionLength <= 1e-12) return { point: candidate, snapped: false };
    direction = [direction[0] / directionLength, direction[1] / directionLength];
    var vector = [candidate[0] - anchor[0], candidate[1] - anchor[1]];
    var projection = vector[0] * direction[0] + vector[1] * direction[1];
    if (projection <= 0) return { point: candidate, snapped: false };
    var residualX = vector[0] - direction[0] * projection;
    var residualY = vector[1] - direction[1] * projection;
    var pixelDistance = Math.hypot(residualX * Math.max(1e-12, Math.abs(finite(scaleX, 1))), residualY * Math.max(1e-12, Math.abs(finite(scaleY, 1))));
    if (pixelDistance > 8) return { point: candidate, snapped: false };
    var length = limitedTangentLength(anchor, direction, projection, minimumX, maximumX);
    if (length <= 1e-12) return { point: candidate, snapped: false };
    return {
      point: [anchor[0] + direction[0] * length, anchor[1] + direction[1] * length],
      snapped: true
    };
  }

  function curvatureRedundant(segments, index) {
    var previous = segments[index - 1], following = segments[index];
    var anchor = previous[3];
    var leftFirst = [3 * (anchor[0] - previous[2][0]), 3 * (anchor[1] - previous[2][1])];
    var rightFirst = [3 * (following[1][0] - anchor[0]), 3 * (following[1][1] - anchor[1])];
    var leftSpeed = derivativeSpeed(leftFirst[0], leftFirst[1]);
    var rightSpeed = derivativeSpeed(rightFirst[0], rightFirst[1]);
    if (leftSpeed !== rightSpeed && (!isFinite(leftSpeed) || !isFinite(rightSpeed) || Math.abs(leftSpeed - rightSpeed) > 1e-7 * Math.max(1, Math.abs(leftSpeed), Math.abs(rightSpeed)))) return false;
    function curvature(segment, first, second) {
      var denominator = Math.pow(first[0] * first[0] + first[1] * first[1], 1.5);
      return denominator > 1e-18 ? (first[0] * second[1] - first[1] * second[0]) / denominator : 0;
    }
    var leftSecond = [6 * (anchor[0] - 2 * previous[2][0] + previous[1][0]), 6 * (anchor[1] - 2 * previous[2][1] + previous[1][1])];
    var rightSecond = [6 * (following[2][0] - 2 * following[1][0] + anchor[0]), 6 * (following[2][1] - 2 * following[1][1] + anchor[1])];
    var leftCurvature = curvature(previous, leftFirst, leftSecond);
    var rightCurvature = curvature(following, rightFirst, rightSecond);
    return Math.abs(leftCurvature - rightCurvature) <= 1e-5 * Math.max(1, Math.abs(leftCurvature), Math.abs(rightCurvature));
  }

  function automaticMotionSlope(segments, index) {
    var previous = segments[index - 1], following = segments[index];
    var anchor = previous[3];
    var leftWidth = anchor[0] - previous[0][0], rightWidth = following[3][0] - anchor[0];
    var leftSlope = (anchor[1] - previous[0][1]) / leftWidth;
    var rightSlope = (following[3][1] - anchor[1]) / rightWidth;
    var leftSpeed = derivativeSpeed(anchor[0] - previous[2][0], anchor[1] - previous[2][1]);
    var rightSpeed = derivativeSpeed(following[1][0] - anchor[0], following[1][1] - anchor[1]);
    var stopped = leftSlope * rightSlope <= 0 || leftSpeed * rightSpeed < 0 ||
      (isFinite(leftSpeed) && Math.abs(leftSpeed) < 1e-8) || (isFinite(rightSpeed) && Math.abs(rightSpeed) < 1e-8);
    if (stopped) return { slope: 0, stopped: true };
    var w1 = 2 * rightWidth + leftWidth, w2 = rightWidth + 2 * leftWidth;
    return { slope: (w1 + w2) / (w1 / leftSlope + w2 / rightSlope), stopped: false };
  }

  function smoothAllAnchors(input) {
    var state = normalize(input);
    if (!state.segments) return { state: state, removed: 0, smoothed: 0, stops: 0 };
    var next = copy(state);
    next.segments = cloneSegments(state.segments);
    var hidden = (state.hiddenAnchors || []).slice();
    for (var i = 1; i < state.segments.length; i += 1) {
      if (isShapeAnchor(state, i)) continue;
      if (curvatureRedundant(state.segments, i)) hidden.push(state.segments[i - 1][3][0]);
    }
    next.hiddenAnchors = hidden;
    var stops = 0;
    for (i = 1; i < next.segments.length; i += 1) {
      var previous = next.segments[i - 1], following = next.segments[i];
      var anchor = previous[3];
      var motion = automaticMotionSlope(next.segments, i);
      var leftWidth = anchor[0] - previous[0][0], rightWidth = following[3][0] - anchor[0];
      previous[2] = [anchor[0] - leftWidth / 3, anchor[1] - leftWidth * motion.slope / 3];
      following[1] = [anchor[0] + rightWidth / 3, anchor[1] + rightWidth * motion.slope / 3];
      if (motion.stopped) stops += 1;
    }
    return {
      state: normalize(next),
      removed: hidden.length - (state.hiddenAnchors || []).length,
      smoothed: next.segments.length - 1,
      stops: stops
    };
  }

  function bezierBreakpoints(input) {
    var state = normalize(input);
    if (state.mode !== 'bezier' || !state.segments) return [];
    var events = [];
    for (var i = 0; i < state.segments.length - 1; i += 1) {
      var left = cubicPoint(state.segments[i], 1);
      var right = cubicPoint(state.segments[i + 1], 0);
      var a = derivativeSpeed(left[2], left[3]), b = derivativeSpeed(right[2], right[3]);
      if (a === b) continue;
      if (isFinite(a) && isFinite(b) && Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b))) continue;
      events.push(state.segments[i][3][0]);
    }
    return events;
  }

  function sampleTimes(input, count) {
    var state = normalize(input);
    count = Math.max(2, Math.min(498, Math.round(count || 257)));
    var times = [];
    for (var i = 0; i < count; i += 1) times.push(i / (count - 1));
    if (state.mode === 'bezier' && state.segments) {
      for (i = 0; i < state.segments.length - 1; i += 1) {
        if (!isShapeAnchor(state, i + 1)) times.push(state.segments[i][3][0]);
      }
    }
    times.sort(function (a, b) { return a - b; });
    return times.filter(function (time, index) { return index === 0 || Math.abs(time - times[index - 1]) > 1e-12; });
  }

  var peakCache = {};
  function elasticPeak(frequency, decay) {
    frequency = clamp(finite(frequency, DEFAULTS.frequency), 0.5, 10);
    decay = clamp(finite(decay, DEFAULTS.decay), 1, 20);
    var key = frequency + ':' + decay;
    if (peakCache[key]) return peakCache[key];
    var w = TAU * frequency;
    var den = -Math.expm1(-decay);
    function raw(t) {
      var envelope = (Math.exp(-decay * t) - Math.exp(-decay)) / den;
      var slope = -decay * Math.exp(-decay * t) / den;
      return [1 - envelope * Math.cos(w * t), -slope * Math.cos(w * t) + w * envelope * Math.sin(w * t)];
    }
    var lo = 0.25 / frequency, hi = Math.min(1, 0.5 / frequency);
    if (!(lo < hi)) { lo = 0; hi = 1; }
    for (var i = 0; i < 44; i += 1) {
      var mid = (lo + hi) * 0.5;
      if (raw(mid)[1] > 0) lo = mid; else hi = mid;
    }
    var t = (lo + hi) * 0.5;
    peakCache[key] = [t, raw(t)[0]];
    return peakCache[key];
  }

  function elasticPair(t, state) {
    var f = state.frequency, d = state.decay, gain = state.elastic_gain;
    // Overshoot scales the excursion beyond 1; at the default 1 the arithmetic is untouched.
    if (state.overshoot !== undefined && state.overshoot !== 1) gain *= state.overshoot;
    t = clamp(finite(t, 0), 0, 1);
    var peak = elasticPeak(f, d);
    var den = -Math.expm1(-d);
    var envelope = d ? (Math.exp(-d * t) - Math.exp(-d)) / den : 1 - t;
    var slope = d ? -d * Math.exp(-d * t) / den : -1;
    var w = TAU * f;
    var raw = 1 - envelope * Math.cos(w * t);
    var speed = -slope * Math.cos(w * t) + w * envelope * Math.sin(w * t);
    if (t >= 1) return [1, gain * speed];
    if (t < peak[0]) {
      var scale = (1 + gain * (peak[1] - 1)) / peak[1];
      return [t <= 0 ? 0 : raw * scale, speed * scale];
    }
    return [1 + gain * (raw - 1), gain * speed];
  }

  function bounceIndex(c, d, t) {
    var arg = 1 - (1 - c) * (t / d + 0.5);
    if (!(arg > 0)) return -1;
    return Math.max(0, Math.floor(Math.log(arg) / Math.log(c) + 1e-12));
  }

  function bounceCutoff(c, d) {
    var settle = d * (1 / (1 - c) - 0.5);
    if (settle <= 1) return settle;
    var endK = bounceIndex(c, d, 1);
    if (endK < 1) return 1;
    var cutoff = d * ((1 - Math.pow(c, endK)) / (1 - c) - 0.5);
    return cutoff > 0 && cutoff <= 1 ? cutoff : 1;
  }

  function bouncePair(t, state) {
    var c = state.restitution, d = state.bounce_period;
    if (!(d > 0) || !isFinite(d)) return [1, 0];
    if (!(c >= 1e-10)) {
      if (t >= d * 0.5) return [1, 0];
      return [4 * (t / d) * (t / d), 8 * t / (d * d)];
    }
    if (!(c < 1)) c = Math.sqrt(0.999);
    var settle = d * (1 / (1 - c) - 0.5);
    if (t >= settle) return [1, 0];
    if (settle > 1 && t >= 1) return [1, 0];
    var k = bounceIndex(c, d, t);
    if (k < 0) return [1, 0];
    var ck = Math.pow(c, k);
    var offset = t / d - ((1 - ck) / (1 - c) - 0.5 + ck * 0.5);
    if (settle > 1 && k >= 1) {
      // Smooth amplitude taper: the arc that straddles t = 1 is time-compressed onto
      // [startK, 1] and scaled by smoothstep(frac), where frac is the share of the arc
      // that fits before t = 1. As the slider moves, frac sweeps 0..1 continuously so
      // arcs fade in/out instead of popping at integer endK steps.
      var startK = d * ((1 - ck) / (1 - c) - 0.5);
      var frac = (1 - startK) / (d * ck);
      if (!(frac > 0)) return [1, 0];
      if (frac < 1) {
        var taper = frac * frac * (3 - 2 * frac);
        var local = (t - startK) / (d * frac) - ck * 0.5;
        return [1 + taper * (4 * local * local - ck * ck), taper * 8 * local / (d * frac)];
      }
    }
    return [1 + 4 * offset * offset - ck * ck, 8 * offset / d];
  }

  function directedPair(t, state) {
    var base = state.mode === 'elastic' ? elasticPair : bouncePair;
    if (state.direction === 'out') return base(t, state);
    var pair;
    if (state.direction === 'in') {
      pair = base(1 - t, state);
      return [1 - pair[0], pair[1]];
    }
    if (t < 0.5) {
      pair = base(1 - 2 * t, state);
      return [(1 - pair[0]) * 0.5, pair[1]];
    }
    pair = base(2 * t - 1, state);
    return [(1 + pair[0]) * 0.5, pair[1]];
  }

  function bounceBreakpoints(input, width) {
    var state = normalize(input);
    if (state.mode !== 'bounce') return [];
    var c = state.restitution, d = state.bounce_period;
    var events = [];
    if (c < 1e-10) {
      var single = d * 0.5;
      if (single > 0 && single < 1) events.push(single);
    } else {
      var cutoff = bounceCutoff(c, d);
      var pixelU = width === undefined
        ? 2 / Math.max(128, state.precision)
        : 2 / Math.max(64, finite(width, 64) - 32);
      var amplitudeThreshold = Math.max(1e-3, pixelU * 1.5);
      for (var k = 1; k < 49; k += 1) {
        var amplitude = Math.pow(c, k);
        var t = d * ((1 - amplitude) / (1 - c) - 0.5);
        if (t >= cutoff - 1e-12 || t >= 1) break;
        if (t > 0) events.push(t);
        if (amplitude <= amplitudeThreshold || d * amplitude <= pixelU) break;
      }
      if (cutoff > 0 && cutoff < 1 && (!events.length || cutoff - events[events.length - 1] > pixelU)) events.push(cutoff);
    }
    if (state.direction === 'out') return events;
    function ascending(a, b) { return a - b; }
    if (state.direction === 'in') return events.map(function (t) { return 1 - t; }).sort(ascending);
    return events.map(function (t) { return (1 - t) * 0.5; })
      .concat(events.map(function (t) { return (1 + t) * 0.5; })).sort(ascending);
  }

  function pairAt(state, u) {
    u = clamp(u, 0, 1);
    if (state.ease_mode === 'linear') return [u, 1];
    if (state.ease_mode !== undefined && state.ease_mode !== 'standard') {
      return multiBezierPair(u, easeSegments(state));
    }
    if (state.mode === 'bezier') return state.segments ? multiBezierPair(u, state.segments) : bezierPair(u, state);
    if (u <= 0) return [0, directedPair(0, state)[1]];
    if (u >= 1) return [1, directedPair(1, state)[1]];
    return directedPair(u, state);
  }

  function valueAndSpeed(state, u) {
    return pairAt(normalize(state), u);
  }

  function sample(state, count) {
    state = normalize(state);
    count = Math.max(2, Math.round(count || 257));
    var values = [], speeds = [];
    for (var i = 0; i < count; i += 1) {
      var pair = pairAt(state, i / (count - 1));
      values.push(pair[0]);
      speeds.push(pair[1]);
    }
    values[0] = 0;
    values[count - 1] = state.ease_mode === 'yoyo' ? 0 : 1;
    return { values: values, speeds: speeds };
  }

  function reverse(state) {
    state = normalize(state);
    if (state.mode === 'bezier' && state.segments) {
      var segments = state.segments.slice().reverse().map(function (segment) {
        return segment.slice().reverse().map(function (point) { return [1 - point[0], 1 - point[1]]; });
      });
      var multi = copy(state);
      multi.segments = segments;
      if (state.hiddenAnchors) multi.hiddenAnchors = state.hiddenAnchors.map(function (x) { return 1 - x; });
      return normalize(multi);
    }
    if (state.mode === 'bezier') {
      var single = copy(state);
      single.x1 = 1 - state.x2;
      single.y1 = 1 - state.y2;
      single.x2 = 1 - state.x1;
      single.y2 = 1 - state.y1;
      return normalize(single);
    }
    var next = copy(state);
    next.direction = state.direction === 'in' ? 'out' : state.direction === 'out' ? 'in' : 'inout';
    return normalize(next);
  }

  function nativeEase(state, delta, duration) {
    state = normalize(state);
    if (state.mode !== 'bezier' || state.segments) throw new Error('Native AE temporal ease requires a single Bezier segment.');
    duration = Number(duration);
    if (!isFinite(duration) || duration <= 0) throw new Error('The selected keyframe segment must have a positive duration.');
    delta = Number(delta);
    if (!isFinite(delta)) throw new Error('The selected property must have a numeric value delta.');
    function endpoint(x, y, incoming) {
      var denominator = incoming ? 1 - x : x;
      var numerator = incoming ? 1 - y : y;
      return {
        speed: Math.abs(denominator) <= 1e-12 ? 0 : numerator / denominator * delta / duration,
        influence: clamp(denominator * 100, 0.1, 100)
      };
    }
    return { out: endpoint(state.x1, state.y1, false), in: endpoint(state.x2, state.y2, true) };
  }

  function serializable(state) {
    state = normalize(state);
    var result = {};
    Object.keys(DEFAULTS).forEach(function (key) { result[key] = state[key]; });
    if (state.segments) {
      result.segments = state.segments.map(function (segment) {
        return segment.map(function (point) { return point.slice(); });
      });
      if (state.hiddenAnchors) result.hiddenAnchors = state.hiddenAnchors.slice();
    }
    return result;
  }

  // VeloPhysics planner constants (physics-plan.js), mirrored so the preview
  // (elasticPair/bouncePair) and the sparse keyframe plan share one source of truth.
  var SPRING_CYCLE_DECAY = 0.44;
  var SPRING_ZETA = -Math.log(SPRING_CYCLE_DECAY) / Math.sqrt(Math.PI * Math.PI + Math.pow(Math.log(SPRING_CYCLE_DECAY), 2));
  var SPRING_PHASE = 0.25 - Math.asin(Math.min(0.99, SPRING_ZETA)) / TAU;
  var ELASTIC_MAIN_CYCLES = 0.28;
  var RESTITUTION_BASE = 0.2;
  var RESTITUTION_SPAN = 0.65;
  var PHYSICS_MAX_AMP = 400;

  function physicsSide(direction) {
    if (direction === 'in') return 'IN';
    if (direction === 'inout') return 'INOUT';
    return 'OUT';
  }

  // Inverts VeloPhysics.boundOut's stiff/settle/amp/main formulas so the sparse plan
  // reproduces elasticPair's period, first overshoot peak, arrival time and decay.
  function elasticPhysicsParams(state) {
    var f = state.frequency, d = state.decay, g = state.elastic_gain;
    var stiff = clamp((0.7 - 1 / f) / 0.6, 0, 1);
    var period = 0.7 - 0.6 * stiff;
    var peak = elasticPeak(f, d);
    var amp = clamp(g * Math.max(0, peak[1] - 1) / SPRING_CYCLE_DECAY, 0, PHYSICS_MAX_AMP / 100);
    var main = clamp(ELASTIC_MAIN_CYCLES / f, 0.02, 0.95);
    var relAmp = SPRING_CYCLE_DECAY * amp;
    var firstPeak = main + SPRING_PHASE * period;
    var halfPeriod = period / 2;
    var fillRatio = 0.15;
    if (relAmp > 0.01 && 1 - firstPeak > halfPeriod) {
      var halfCycles = Math.max(1, 0.85 * (1 - firstPeak) / halfPeriod);
      fillRatio = Math.min(0.9, Math.pow(0.01 / relAmp, 1 / halfCycles));
    }
    var fastRatio = Math.min(fillRatio, 0.15);
    var settle = 0;
    if (fillRatio > fastRatio + 1e-12) {
      var target = Math.exp(-0.5 * d / f);
      settle = clamp((Math.log(fillRatio) - Math.log(Math.max(1e-6, target))) / (Math.log(fillRatio) - Math.log(fastRatio)), 0, 1);
    }
    return { amp: amp * 100, stiff: stiff * 100, settle: settle * 100, main: main };
  }

  // Inverts VeloPhysics.ballTiming so fall = bounce_period / 2, arc restitution = c
  // and first-arc height = c^2, matching bouncePair.
  function bouncePhysicsParams(state) {
    var b = clamp((state.restitution - RESTITUTION_BASE) / RESTITUTION_SPAN, 0, 1) * 100;
    return { bounce: b, heavy: 50, first: b, main: clamp(state.bounce_period / 2, 0.02, 0.95) };
  }

  // Maps a Velo state to VeloPhysics' 0..100 parameter contract (amp may reach 400).
  // stiff/settle/heavy/first are derived from the preview parameters for parity;
  // direction 'inout' passes side 'INOUT' through to VeloPhysics.
  function toPhysicsParams(input) {
    var state = normalize(input);
    var elastic = elasticPhysicsParams(state);
    var bounce = bouncePhysicsParams(state);
    return {
      side: physicsSide(state.direction),
      amp: elastic.amp,
      stiff: elastic.stiff,
      settle: elastic.settle,
      bounce: bounce.bounce,
      heavy: bounce.heavy,
      'throw': 0,
      first: bounce.first,
      main: state.mode === 'bounce' ? bounce.main : elastic.main
    };
  }

  // Reports which physics slider state keys actually affect the curve for (mode, sparse, easeMode).
  // Derived keys (stiff, settle, heavy, first_bounce) are always false: the preview
  // ignores them and toPhysicsParams computes them from frequency/decay/restitution/period.
  // overshoot is live for the attack/return wheel modes and for elastic in standard mode.
  function activePhysicsControls(mode, sparse, easeMode) {
    if (mode && typeof mode === 'object') {
      if (easeMode === undefined) easeMode = mode.ease_mode;
      sparse = sparse === undefined ? mode.sparse_keys : sparse;
      mode = mode.mode;
    }
    var shape = normalizeEaseMode(easeMode);
    var elastic = mode === 'elastic', bounce = mode === 'bounce';
    return {
      elastic_gain: elastic,
      frequency: elastic,
      stiff: false,
      settle: false,
      restitution: bounce,
      bounce_period: bounce,
      heavy: false,
      first_bounce: false,
      overshoot: shape === 'attack' || shape === 'return' || (shape === 'standard' && elastic)
    };
  }

  function tryRequire(id) {
    try {
      return require(id);
    } catch (error) {
      return null;
    }
  }

  function resolvePhysics() {
    try {
      if (typeof VeloPhysics !== 'undefined' && VeloPhysics && typeof VeloPhysics.plan === 'function') return VeloPhysics;
      if (typeof require === 'function') {
        var loaded = tryRequire('./physics-plan.js');
        if (loaded && loaded.VeloPhysics && typeof loaded.VeloPhysics.plan === 'function') return loaded.VeloPhysics;
        if (loaded && typeof loaded.plan === 'function') return loaded;
      }
    } catch (error) {
      return null;
    }
    return null;
  }

  // Every genuine INOUT plan (composeInOut and the short-span midpointFallback) carries
  // a midpoint key at (dtFrames / 2, 0.5) for dv = 1. An older planner that ignores
  // side 'INOUT' would return an OUT plan instead; reject it so inout never degrades to out.
  function isInOutPlan(plan, frames) {
    if (!plan || !(plan.keys instanceof Array)) return false;
    var half = frames / 2;
    for (var i = 0; i < plan.keys.length; i += 1) {
      var key = plan.keys[i];
      if (key && typeof key.t === 'number' && typeof key.v === 'number' &&
          Math.abs(key.t - half) <= 1e-6 && Math.abs(key.v - 0.5) <= 1e-6) return true;
    }
    return false;
  }

  function physicsKind(mode) {
    if (mode === 'elastic') return 'ELASTIC';
    if (mode === 'bounce') return 'BOUNCE';
    return 'BEZIER';
  }

  // Easing-wheel params shared by physicsPlan() and the canvas preview so both render the
  // exact same curve. Wheel shapes are family-independent: only mode, side and overshoot apply.
  function easePlanParams(state) {
    return { side: physicsSide(state.direction), mode: state.ease_mode, overshoot: state.overshoot };
  }

  function easeEndValue(state) {
    return state.ease_mode === 'yoyo' ? 0 : 1;
  }

  // Canonical frame count for previewing wheel plans: large enough that VeloPhysics'
  // whole-frame key snapping vanishes, so the preview is the continuous ideal of the plan.
  var EASE_PLAN_FRAMES = 1000;

  function negateZero(value) {
    return value === 0 ? 0 : -value;
  }

  function easeAnchorTime(value, dtFrames) {
    var snapped = dtFrames >= 3 ? Math.round(value) : value;
    return clamp(snapped, 1, dtFrames - 1);
  }

  // Pure-JS mirror of VeloPhysics' easing-wheel builders (attackOut / returnOut / yoyoPlan /
  // mirror / composeInOut / planToSegments) used only when physics-plan.js is not loaded.
  function fallbackAttackOut(dv, dtFrames, overshoot) {
    var stiff = 0.5;
    var peakAmp = Math.abs(dv) * 0.22 * overshoot;
    if (peakAmp <= 1e-9 * Math.max(1, Math.abs(dv))) {
      return {
        keys: [],
        start: [dtFrames * (0.14 - 0.1 * stiff), dv * (0.62 + 0.3 * stiff)],
        end: [-dtFrames * (0.32 + 0.28 * stiff), 0]
      };
    }
    var main = easeAnchorTime(0.3 * dtFrames, dtFrames);
    var inSpan = main * 0.45;
    var slope = dv * Math.min(1.5 + 0.8 * stiff, 1.9) / main;
    var peakT = main + (dtFrames - main) * 0.32;
    var peakV = dv + (dv < 0 ? -1 : 1) * peakAmp;
    var gap = peakT - main;
    var tail = dtFrames - peakT;
    var hrX = Math.min(gap * 0.42, 0.85 * peakAmp / Math.abs(slope));
    return {
      keys: [
        { t: main, v: dv, hl: [-inSpan, -slope * inSpan], hr: [hrX, slope * hrX] },
        { t: peakT, v: peakV, hl: [-gap * 0.42, 0], hr: [tail * 0.42, 0] }
      ],
      start: [main * 0.18, dv * (0.55 + 0.35 * stiff)],
      end: [-tail * 0.42, 0]
    };
  }

  function fallbackReturnOut(dv, dtFrames, overshoot) {
    var peakAmp = Math.abs(dv) * 0.16 * overshoot;
    if (peakAmp <= 1e-9 * Math.max(1, Math.abs(dv))) {
      return { keys: [], start: [dtFrames * 0.28, dv * 0.15], end: [-dtFrames * 0.3, 0] };
    }
    var main = easeAnchorTime(0.52 * dtFrames, dtFrames);
    var inSpan = main * 0.35;
    var slope = dv * 2 / main;
    var peakT = main + (dtFrames - main) * 0.38;
    var peakV = dv + (dv < 0 ? -1 : 1) * peakAmp;
    var gap = peakT - main;
    var tail = dtFrames - peakT;
    var hrX = Math.min(gap * 0.42, 0.85 * peakAmp / Math.abs(slope));
    return {
      keys: [
        { t: main, v: dv, hl: [-inSpan, -slope * inSpan], hr: [hrX, slope * hrX] },
        { t: peakT, v: peakV, hl: [-gap * 0.42, 0], hr: [tail * 0.42, 0] }
      ],
      start: [main * 0.3, 0],
      end: [-tail * 0.42, 0]
    };
  }

  function fallbackYoyo(dtFrames, side) {
    var peakV = 1;
    var riseShare = side === 'IN' ? 0.62 : (side === 'INOUT' ? 0.5 : 0.38);
    var tUp = clamp(dtFrames * riseShare, 1, dtFrames - 1);
    var upSpan = tUp;
    var downSpan = dtFrames - tUp;
    var start, upIn, downOut, end;
    if (side === 'IN') {
      start = [upSpan * 0.42, 0];
      upIn = [-upSpan * 0.42, -peakV * 0.55];
      downOut = [downSpan * 0.45, 0];
      end = [-downSpan * 0.12, peakV * 0.45];
    } else if (side === 'INOUT') {
      start = [upSpan * 0.38, 0];
      upIn = [-upSpan * 0.38, 0];
      downOut = [downSpan * 0.38, 0];
      end = [-downSpan * 0.38, 0];
    } else {
      start = [upSpan * 0.12, peakV * 0.72];
      upIn = [-upSpan * 0.45, 0];
      downOut = [downSpan * 0.42, 0];
      end = [-downSpan * 0.42, 0];
    }
    return { keys: [{ t: tUp, v: peakV, hl: upIn, hr: downOut }], start: start, end: end };
  }

  function fallbackMirror(plan, dv, dtFrames) {
    var keys = [];
    for (var i = plan.keys.length - 1; i >= 0; i -= 1) {
      var key = plan.keys[i];
      keys.push({
        t: dtFrames - key.t,
        v: dv - key.v,
        hl: [negateZero(key.hr[0]), negateZero(key.hr[1])],
        hr: [negateZero(key.hl[0]), negateZero(key.hl[1])]
      });
    }
    return {
      keys: keys,
      start: [negateZero(plan.end[0]), negateZero(plan.end[1])],
      end: [negateZero(plan.start[0]), negateZero(plan.start[1])]
    };
  }

  function fallbackComposeInOut(outHalf, dtFrames) {
    var halfDt = dtFrames / 2;
    var halfDv = 0.5;
    var inHalf = fallbackMirror(outHalf, halfDv, halfDt);
    var keys = [];
    var i, key;
    for (i = 0; i < inHalf.keys.length; i += 1) {
      key = inHalf.keys[i];
      keys.push({ t: key.t, v: key.v, hl: key.hl.slice(), hr: key.hr.slice() });
    }
    keys.push({
      t: halfDt,
      v: halfDv,
      hl: [negateZero(outHalf.start[0]), negateZero(outHalf.start[1])],
      hr: [outHalf.start[0], outHalf.start[1]]
    });
    for (i = 0; i < outHalf.keys.length; i += 1) {
      key = outHalf.keys[i];
      keys.push({ t: halfDt + key.t, v: halfDv + key.v, hl: key.hl.slice(), hr: key.hr.slice() });
    }
    return { keys: keys, start: inHalf.start.slice(), end: outHalf.end.slice() };
  }

  function fallbackApplySide(builder, dtFrames, side, overshoot) {
    var full = builder(1, dtFrames, overshoot);
    if (side === 'IN') return fallbackMirror(full, 1, dtFrames);
    if (side !== 'INOUT') return full;
    return fallbackComposeInOut(builder(0.5, dtFrames / 2, overshoot), dtFrames);
  }

  function fallbackEasePlan(state, dtFrames) {
    var side = physicsSide(state.direction);
    if (state.ease_mode === 'linear') return { keys: [], start: [0, 0], end: [0, 0] };
    if (state.ease_mode === 'yoyo') return fallbackYoyo(dtFrames, side);
    if (state.ease_mode === 'attack') return fallbackApplySide(fallbackAttackOut, dtFrames, side, state.overshoot);
    if (state.ease_mode === 'return') return fallbackApplySide(fallbackReturnOut, dtFrames, side, state.overshoot);
    return null;
  }

  function fallbackPlanToSegments(plan, dtFrames, endValue) {
    var nodes = [{ x: 0, y: 0, hl: null, hr: plan.start }];
    var i, key;
    for (i = 0; i < plan.keys.length; i += 1) {
      key = plan.keys[i];
      nodes.push({ x: key.t / dtFrames, y: clamp(key.v, -8, 8), hl: key.hl, hr: key.hr });
    }
    nodes.push({ x: 1, y: clamp(endValue, -8, 8), hl: plan.end, hr: null });
    var segments = [];
    var a, b, p1x, p2x, p1y, p2y;
    for (i = 0; i < nodes.length - 1; i += 1) {
      a = nodes[i];
      b = nodes[i + 1];
      if (!(a.x < b.x)) return null;
      p1x = a.hr ? clamp(a.x + a.hr[0] / dtFrames, a.x, b.x) : a.x;
      p2x = b.hl ? clamp(b.x + b.hl[0] / dtFrames, a.x, b.x) : b.x;
      p1y = a.hr ? clamp(a.y + a.hr[1], -8, 8) : a.y;
      p2y = b.hl ? clamp(b.y + b.hl[1], -8, 8) : b.y;
      segments.push([[a.x, a.y], [p1x, p1y], [p2x, p2y], [b.x, b.y]]);
    }
    return segments;
  }

  var easeSegmentCache = { key: null, segments: null };

  // Piecewise-cubic segments for a non-standard easing-wheel mode. Delegates to
  // VeloPhysics.plan + planToSegments when available and falls back to the internal
  // mirror otherwise, so the canvas preview matches the plan written to AE.
  function easeSegments(state) {
    var physics = resolvePhysics();
    var key = (physics ? 'p:' : 'f:') + state.ease_mode + ':' + state.direction + ':' + state.overshoot;
    if (easeSegmentCache.key === key && easeSegmentCache.segments) return easeSegmentCache.segments;
    var endValue = easeEndValue(state);
    var segments = null;
    if (physics && typeof physics.planToSegments === 'function') {
      try {
        var plan = physics.plan(physicsKind(state.mode), 1, EASE_PLAN_FRAMES, easePlanParams(state));
        if (plan) segments = physics.planToSegments(plan, EASE_PLAN_FRAMES, endValue);
      } catch (error) {
        segments = null;
      }
    }
    if (!segments || !segments.length) {
      var fallback = fallbackEasePlan(state, EASE_PLAN_FRAMES);
      if (fallback) segments = fallbackPlanToSegments(fallback, EASE_PLAN_FRAMES, endValue);
    }
    if (!segments || !segments.length) segments = [[[0, 0], [0, 0], [1, endValue], [1, endValue]]];
    easeSegmentCache.key = key;
    easeSegmentCache.segments = segments;
    return segments;
  }

  function physicsPlan(input, dtFrames) {
    var state = normalize(input);
    var wheel = state.ease_mode !== 'standard';
    if (!wheel && state.mode === 'bezier') return null;
    var frames = Number(dtFrames);
    if (!isFinite(frames) || frames < 2) return null;
    var physics = resolvePhysics();
    if (!physics) return null;
    var params;
    if (wheel) {
      params = easePlanParams(state);
    } else {
      params = toPhysicsParams(state);
      if (state.mode === 'elastic' && state.overshoot !== 1) params.overshoot = state.overshoot;
    }
    var plan;
    try {
      plan = physics.plan(physicsKind(state.mode), 1, frames, params);
    } catch (error) {
      return null;
    }
    if (!plan) return null;
    if (!wheel && state.direction === 'inout' && !isInOutPlan(plan, frames)) return null;
    // A linear plan has zero interior keys by design; tag it so callers can tell it
    // apart from a failed plan (null) instead of treating empty keys as an error.
    if (state.ease_mode === 'linear') {
      plan = copy(plan);
      plan.linear = true;
    } else if (state.ease_mode === 'yoyo') {
      // Yoyo returns to the start value; tag it so the host moves the end key back to va.
      plan = copy(plan);
      plan.endValue = 0;
    }
    return plan;
  }

  function spanDelta(va, vb) {
    if (va instanceof Array && vb instanceof Array) {
      var sum = 0;
      var n = Math.min(va.length, vb.length);
      for (var i = 0; i < n; i += 1) {
        var diff = Number(vb[i]) - Number(va[i]);
        if (!isFinite(diff)) return NaN;
        sum += diff * diff;
      }
      return Math.sqrt(sum);
    }
    return Math.abs(Number(vb) - Number(va));
  }

  // True when a native write across a flat span (va === vb, numbers or per-dimension
  // arrays) will flatten this curve's overshoot: host ease speeds scale by (vb - va)
  // and sparse plans reject zero delta, so an overshooting curve bakes as a straight line.
  // Callers can surface i18n key 'status.flatYoyo' when this returns true.
  function flatSpanFlattensOvershoot(input, va, vb) {
    var delta = spanDelta(va, vb);
    if (!isFinite(delta) || delta > 1e-12) return false;
    var state = normalize(input);
    if ((state.ease_mode === 'attack' || state.ease_mode === 'return') && state.overshoot > 0) return true;
    var count = 65;
    for (var i = 1; i < count - 1; i += 1) {
      var value = pairAt(state, i / (count - 1))[0];
      if (value < -1e-9 || value > 1 + 1e-9) return true;
    }
    return false;
  }

  function resampleTargets(samples, count) {
    var pts = [];
    if (samples instanceof Array) {
      for (var i = 0; i < samples.length; i += 1) {
        var item = samples[i];
        var t = item instanceof Array ? Number(item[0]) : (item && typeof item === 'object' ? Number(item.t) : NaN);
        var v = item instanceof Array ? Number(item[1]) : (item && typeof item === 'object' ? Number(item.v) : NaN);
        if (isFinite(t) && isFinite(v)) pts.push([clamp(t, 0, 1), v]);
      }
    }
    if (pts.length < 2) return null;
    pts.sort(function (a, b) { return a[0] - b[0]; });
    var unique = [pts[0]];
    for (i = 1; i < pts.length; i += 1) {
      if (pts[i][0] - unique[unique.length - 1][0] > 1e-12) unique.push(pts[i]);
      else unique[unique.length - 1][1] = pts[i][1];
    }
    if (unique.length < 2 || unique[0][0] > 1e-6 || unique[unique.length - 1][0] < 1 - 1e-6) return null;
    var grid = [];
    var cursor = 0;
    for (i = 0; i < count; i += 1) {
      var u = i / (count - 1);
      while (cursor < unique.length - 2 && unique[cursor + 1][0] < u) cursor += 1;
      var a = unique[cursor], b = unique[cursor + 1];
      var span = b[0] - a[0];
      var w = span > 1e-12 ? clamp((u - a[0]) / span, 0, 1) : 0;
      grid.push(a[1] + (b[1] - a[1]) * w);
    }
    return grid;
  }

  function fitError(state, grid) {
    var sum = 0, max = 0;
    var n = grid.length;
    for (var i = 0; i < n; i += 1) {
      var diff = pairAt(state, i / (n - 1))[0] - grid[i];
      if (!isFinite(diff)) return { rms: Infinity, max: Infinity };
      sum += diff * diff;
      if (Math.abs(diff) > max) max = Math.abs(diff);
    }
    return { rms: Math.sqrt(sum / n), max: max };
  }

  var FIT_SPECS = {
    bezier: [
      { key: 'x1', step: 0.1, lo: 0, hi: 1 },
      { key: 'y1', step: 0.2, lo: -8, hi: 8 },
      { key: 'x2', step: 0.1, lo: 0, hi: 1 },
      { key: 'y2', step: 0.2, lo: -8, hi: 8 }
    ],
    elastic: [
      { key: 'frequency', step: 0.5, lo: 0.5, hi: 10 },
      { key: 'decay', step: 2, lo: 1, hi: 20 },
      { key: 'elastic_gain', step: 0.15, lo: 0, hi: 1 }
    ],
    bounce: [
      { key: 'restitution', step: 0.1, lo: 0, hi: Math.sqrt(0.999) },
      { key: 'bounce_period', step: 0.15, lo: 0.0001, hi: 2 }
    ]
  };

  function refineFit(candidate, grid, rounds) {
    var specs = FIT_SPECS[candidate.mode];
    var best = candidate;
    var bestErr = fitError(best, grid);
    for (var round = 0; round < rounds; round += 1) {
      var scale = Math.pow(0.4, round);
      var improved = true;
      var guard = 0;
      while (improved && guard < 40) {
        improved = false;
        guard += 1;
        for (var s = 0; s < specs.length; s += 1) {
          var spec = specs[s];
          var step = spec.step * scale;
          for (var dir = -1; dir <= 1; dir += 2) {
            var nextValue = clamp(best[spec.key] + dir * step, spec.lo, spec.hi);
            if (nextValue === best[spec.key]) continue;
            var trial = copy(best);
            trial[spec.key] = nextValue;
            var err = fitError(trial, grid);
            if (err.rms < bestErr.rms - 1e-12) {
              best = trial;
              bestErr = err;
              improved = true;
            }
          }
        }
      }
    }
    return { state: best, err: bestErr };
  }

  // Inverse fit: given sampled [t, v] points (t in [0, 1], e.g. from a read-back AE curve),
  // find the closest Velo state via coarse grid search + coordinate-descent refinement.
  // opts: { modes: ['bezier','elastic','bounce'], directions: ['out','in','inout'], grid: 33, rounds: 4 }
  // Returns { state, error, maxError } (error = RMS over the resampled grid), or null if
  // fewer than two finite points spanning [0, 1] are supplied.
  function fitCurveFromSamples(samples, opts) {
    opts = opts || {};
    var count = Math.round(clamp(finite(opts.grid, 33), 9, 129));
    var rounds = Math.round(clamp(finite(opts.rounds, 4), 0, 8));
    var grid = resampleTargets(samples, count);
    if (!grid) return null;
    var modes = opts.modes instanceof Array && opts.modes.length ? opts.modes : ['bezier', 'elastic', 'bounce'];
    var directions = opts.directions instanceof Array && opts.directions.length ? opts.directions : ['out', 'in', 'inout'];
    function allowed(list, value) { return list.indexOf(value) !== -1; }
    var seeds = [];
    var i, j, k, m, dir;
    if (allowed(modes, 'bezier')) {
      var xs = [0.05, 0.25, 0.5, 0.75, 0.95];
      var ys = [-0.5, 0, 0.5, 1, 1.5];
      for (dir = 0; dir < directions.length; dir += 1) {
        for (i = 0; i < xs.length; i += 1) {
          for (j = 0; j < ys.length; j += 1) {
            for (k = 0; k < xs.length; k += 1) {
              for (m = 0; m < ys.length; m += 1) {
                if (ys[j] !== 0 && ys[j] !== 1 && ys[m] !== 0 && ys[m] !== 1 && (i + k) % 2) continue;
                seeds.push(normalize({ mode: 'bezier', direction: directions[dir], x1: xs[i], y1: ys[j], x2: xs[k], y2: ys[m] }));
              }
            }
          }
        }
      }
      Object.keys(PRESETS).forEach(function (id) {
        var preset = presetState(id);
        if (preset.mode === 'bezier' && allowed(directions, preset.direction)) seeds.push(preset);
      });
    }
    if (allowed(modes, 'elastic')) {
      var freqs = [1, 1.5, 2, 3, 4.5, 7];
      var decays = [2, 5, 10, 16];
      var gains = [0.25, 0.5, 0.8, 1];
      for (dir = 0; dir < directions.length; dir += 1) {
        for (i = 0; i < freqs.length; i += 1) {
          for (j = 0; j < decays.length; j += 1) {
            for (k = 0; k < gains.length; k += 1) {
              seeds.push(normalize({ mode: 'elastic', direction: directions[dir], frequency: freqs[i], decay: decays[j], elastic_gain: gains[k] }));
            }
          }
        }
      }
    }
    if (allowed(modes, 'bounce')) {
      var cors = [0.15, 0.35, 0.55, 0.75, 0.9];
      var periods = [0.2, 0.4, 0.6, 0.9, 1.3];
      for (dir = 0; dir < directions.length; dir += 1) {
        for (i = 0; i < cors.length; i += 1) {
          for (j = 0; j < periods.length; j += 1) {
            seeds.push(normalize({ mode: 'bounce', direction: directions[dir], restitution: cors[i], bounce_period: periods[j] }));
          }
        }
      }
    }
    if (!seeds.length) return null;
    var bestByMode = {};
    for (i = 0; i < seeds.length; i += 1) {
      var seed = seeds[i];
      var err = fitError(seed, grid);
      var bucket = seed.mode + ':' + seed.direction;
      if (!bestByMode[bucket] || err.rms < bestByMode[bucket].err.rms) bestByMode[bucket] = { state: seed, err: err };
    }
    var best = null;
    Object.keys(bestByMode).forEach(function (bucket) {
      var refined = refineFit(bestByMode[bucket].state, grid, rounds);
      if (!best || refined.err.rms < best.err.rms) best = refined;
    });
    return { state: normalize(best.state), error: best.err.rms, maxError: best.err.max };
  }

  return {
    MODEL: MODEL,
    MAX_SEGMENTS: MAX_SEGMENTS,
    MIN_ANCHOR_GAP: MIN_ANCHOR_GAP,
    EASE_MODES: EASE_MODES.slice(),
    easeEndValue: easeEndValue,
    DEFAULTS: copy(DEFAULTS),
    PRESETS: PRESETS,
    clamp: clamp,
    normalize: normalize,
    presetState: presetState,
    valueAndSpeed: valueAndSpeed,
    bounceBreakpoints: bounceBreakpoints,
    bezierBreakpoints: bezierBreakpoints,
    splitAt: splitAt,
    segmentSpeedAt: segmentSpeedAt,
    removeAnchor: removeAnchor,
    smoothAnchor: smoothAnchor,
    snapHandleToTangent: snapHandleToTangent,
    smoothAllAnchors: smoothAllAnchors,
    isShapeAnchor: isShapeAnchor,
    visibleAnchorCount: visibleAnchorCount,
    sampleTimes: sampleTimes,
    validSegments: validSegments,
    validSegmentStructure: validSegmentStructure,
    sample: sample,
    reverse: reverse,
    nativeEase: nativeEase,
    serializable: serializable,
    toPhysicsParams: toPhysicsParams,
    activePhysicsControls: activePhysicsControls,
    physicsPlan: physicsPlan,
    flatSpanFlattensOvershoot: flatSpanFlattensOvershoot,
    fitCurveFromSamples: fitCurveFromSamples
  };
}));
