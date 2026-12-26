// Velo physics keyframe planner — damped-spring overshoot ("Elastic"), gravity bounce
// ("Bounce") and overshoot-capable Bezier splitting.
//
// Dual-environment "wheel": loaded by the CEP panel (browser), by Node tooling and by
// the After Effects ExtendScript host through $.evalFile, so the source is strictly
// ES3 (var / function only, bracket access for reserved parameter names).
//
// Plan shape:
//   { keys: [{ t, v, hl: [dx, dy], hr: [dx, dy] }], start: [dx, dy], end: [dx, dy] }
//     t     frame offset from the segment's first key (0 < t < dtFrames, increasing)
//     v     normalized value (0 at the first key, dv at the last key)
//     hl    incoming handle offset [frames, value] from the key (hl[0] <= 0)
//     hr    outgoing handle offset [frames, value] from the key (hr[0] >= 0)
//     start outgoing handle offset of the implicit first key at (0, 0)
//     end   incoming handle offset of the implicit last key at (dtFrames, dv)

var VeloPhysics = (function (root, factory) {
    var api = factory();
    if (typeof module === "object" && module && module.exports) {
        module.exports = api;
    }
    if (root && typeof root === "object") {
        root.VeloPhysics = api;
    }
    if (typeof window !== "undefined" && window && window !== root) {
        window.VeloPhysics = api;
    }
    if (typeof $ !== "undefined" && $.global && $.global !== root) {
        $.global.VeloPhysics = api;
    }
    return api;
}(
    typeof globalThis !== "undefined" ? globalThis :
        (typeof window !== "undefined" ? window :
            (typeof $ !== "undefined" && $.global ? $.global : this)),
    function () {
        "use strict";

        var VERSION = "1.3.0";

        // Spring: fraction of amplitude retained after one full oscillation.
        var SPRING_CYCLE_DECAY = 0.44;
        // Bounce: restitution spans [0.2, 0.85] as bounce goes 0..100.
        var RESTITUTION_BASE = 0.2;
        var RESTITUTION_SPAN = 0.65;
        var MAX_BOUNCE_ARCS = 12;
        var MAX_SPRING_PEAKS = 60;
        var MAX_BEZIER_PASSES = 5;
        // Circular-arc tangent ratio used on horizontal extrema handles.
        var EXTREMA_HANDLE = 1 - 2 / Math.PI;
        // VeloModel canvas limits (see curve-model.js MAX_SEGMENTS / y range).
        var MAX_PLAN_SEGMENTS = 16;
        var CANVAS_Y_LIMIT = 8;

        function isFiniteNumber(value) {
            return typeof value === "number" && isFinite(value);
        }

        function clamp(value, low, high) {
            return value < low ? low : (value > high ? high : value);
        }

        function ascending(a, b) {
            return a - b;
        }

        function signOf(value) {
            return value < 0 ? -1 : 1;
        }

        // Avoid -0 so mirrored plans compare cleanly.
        function negate(value) {
            return value === 0 ? 0 : -value;
        }

        function toFinite(raw, fallback) {
            if (raw === undefined || raw === null || raw === "") return fallback;
            var value = Number(raw);
            return isFinite(value) ? value : fallback;
        }

        // Reads params[key] by bracket access so reserved names (e.g. "throw") stay ES3-legal.
        function rangeParam(params, key, fallback, low, high) {
            var raw = params && typeof params === "object" ? params[key] : undefined;
            return clamp(toFinite(raw, fallback), low, high);
        }

        // Optional 0..1 fraction; returns null when absent or non-finite.
        function optionalFraction(params, key) {
            if (!params || typeof params !== "object") return null;
            var raw = params[key];
            if (raw === undefined || raw === null || raw === "") return null;
            var value = Number(raw);
            return isFinite(value) ? clamp(value, 0, 1) : null;
        }

        function validSpan(dtFrames) {
            return isFiniteNumber(dtFrames) && dtFrames >= 2;
        }

        function validDelta(dv) {
            return isFiniteNumber(dv) && Math.abs(dv) > 1e-12;
        }

        // Primary anchor time: snapped to whole frames for spans of 3+ frames and
        // always kept strictly inside (0, dtFrames).
        function anchorTime(value, dtFrames) {
            var snapped = dtFrames >= 3 ? Math.round(value) : value;
            return clamp(snapped, 1, dtFrames - 1);
        }

        // ---------------------------------------------------------------- Elastic

        function boundOut(dv, dtFrames, params) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;

            var amp = rangeParam(params, "amp", 100, 0, 100) / 100;
            var stiff = rangeParam(params, "stiff", 50, 0, 100) / 100;
            var settle = rangeParam(params, "settle", 50, 0, 100) / 100;
            var mainFraction = optionalFraction(params, "main");

            // Underdamped spring: losing (1 - decay) per cycle fixes the damping ratio
            // and the phase lead from the arrival key to the first overshoot peak.
            var decay = SPRING_CYCLE_DECAY;
            var logDecay = Math.log(decay);
            var zeta = -logDecay / Math.sqrt(Math.PI * Math.PI + logDecay * logDecay);
            var phase = 0.25 - Math.asin(Math.min(0.99, zeta)) / (2 * Math.PI);
            var period = Math.max(2, dtFrames * (0.7 - 0.6 * stiff));
            var halfPeriod = period / 2;

            var main = anchorTime(mainFraction === null ? 0.35 * dtFrames : mainFraction * dtFrames, dtFrames);

            var firstAmp = dv * decay * amp;
            if (Math.abs(firstAmp) <= 1e-9 * Math.max(1, Math.abs(dv))) return null;

            // Per-half-cycle decay ratio: settle = 0 stretches the tail until it reaches
            // 1% of the initial overshoot, settle = 100 snaps to a brisk 0.15 ratio.
            var relAmp = Math.abs(decay * amp);
            var firstPeak = main + phase * period;
            var fillRatio = 0.15;
            if (relAmp > 0.01 && dtFrames - firstPeak > halfPeriod) {
                var halfCycles = Math.max(1, 0.85 * (dtFrames - firstPeak) / halfPeriod);
                fillRatio = Math.min(0.9, Math.pow(0.01 / relAmp, 1 / halfCycles));
            }
            var fastRatio = Math.min(fillRatio, 0.15);
            var ratio = Math.exp(
                (1 - settle) * Math.log(Math.max(1e-6, fillRatio)) +
                settle * Math.log(Math.max(1e-6, fastRatio))
            );

            // Tail taper (1 - x^power) eases late peaks onto dv so the curve lands flat.
            var span = Math.max(1e-6, dtFrames - firstPeak);
            var taperPower = 3;
            var tailStart = 1 - halfPeriod / span;
            if (tailStart > 0 && tailStart < 1) {
                var tailAmp = relAmp * Math.pow(ratio, (span - halfPeriod) / halfPeriod);
                if (tailAmp * (1 - Math.pow(tailStart, taperPower)) > 0.03) {
                    taperPower = Math.max(0.7, Math.log(Math.max(1e-6, 1 - 0.03 / tailAmp)) / Math.log(tailStart));
                }
            }

            var peakTimes = [];
            var t = firstPeak;
            var index = 0;
            while (t < dtFrames - 1e-3 && index < MAX_SPRING_PEAKS) {
                var envelope = relAmp * Math.pow(ratio, index) * (1 - Math.pow((t - firstPeak) / span, taperPower));
                if (index > 0 && envelope < 0.001) break;
                peakTimes.push(t);
                index += 1;
                t += halfPeriod;
            }
            if (!peakTimes.length) {
                if (dtFrames - main < 1) return null;
                peakTimes = [main + (dtFrames - main) * 0.45];
                span = Math.max(1e-6, dtFrames - peakTimes[0]);
            }

            var count = peakTimes.length;
            var values = [];
            var i, progress;
            for (i = 0; i < count; i += 1) {
                progress = (peakTimes[i] - peakTimes[0]) / span;
                values.push(dv + firstAmp * Math.pow(ratio, i) * (i % 2 ? -1 : 1) * (1 - Math.pow(progress, taperPower)));
            }
            // Smoothly pull the final peak onto dv once its residual is tiny.
            if (count >= 3) {
                var residual = Math.abs(values[count - 1] - dv) / Math.max(1e-12, Math.abs(dv));
                var blend = clamp((residual - 0.004) / 0.008, 0, 1);
                values[count - 1] = dv + (values[count - 1] - dv) * blend * blend * (3 - 2 * blend);
            }

            // Launch slope from (0, 0) into the arrival key at main.
            var slope = (firstAmp / Math.sqrt(decay)) * 2 * Math.PI / period;
            var minSlope = Math.abs(dv) / Math.max(1e-9, main);
            var startOffset;
            if (Math.abs(slope) >= minSlope) {
                startOffset = main - Math.abs(dv) / Math.abs(slope);
            } else {
                slope = signOf(dv) * minSlope;
                startOffset = 0;
            }

            var inSpan = 0.5 * (main - startOffset);
            var firstOver = values[0] - dv;
            var crossTime = Math.abs(slope) > 1e-12 ? main + firstOver / slope : peakTimes[0];
            var firstLeft, mainOut;
            if (crossTime < peakTimes[0] - 0.05 * (peakTimes[0] - main)) {
                firstLeft = peakTimes[0] - crossTime;
                mainOut = 0.5 * (crossTime - main);
            } else {
                firstLeft = (peakTimes[0] - main) * 0.3;
                mainOut = Math.min((peakTimes[0] - main) * 0.45, 0.75 * Math.abs(firstOver) / Math.max(1e-12, Math.abs(slope)));
            }

            var keys = [{ t: main, v: dv, hl: [-inSpan, -slope * inSpan], hr: [mainOut, slope * mainOut] }];
            var anchors = [main].concat(peakTimes).concat([dtFrames]);
            for (i = 0; i < count; i += 1) {
                t = peakTimes[i];
                keys.push({
                    t: t,
                    v: values[i],
                    hl: [-(i === 0 ? firstLeft : (t - anchors[i]) * EXTREMA_HANDLE), 0],
                    hr: [(anchors[i + 2] - t) * EXTREMA_HANDLE, 0]
                });
            }
            return {
                keys: keys,
                start: [startOffset, 0],
                end: [-(dtFrames - peakTimes[count - 1]) * EXTREMA_HANDLE, 0]
            };
        }

        // ----------------------------------------------------------------- Bounce

        function ballTiming(dtFrames, params) {
            var bounce = rangeParam(params, "bounce", 50, 0, 100) / 100;
            var heavy = rangeParam(params, "heavy", 50, 0, 100) / 100;
            var throwRatio = rangeParam(params, "throw", 0, 0, 1);
            var firstBounce = rangeParam(params, "first", bounce * 100, 0, 100) / 100;
            var mainFraction = optionalFraction(params, "main");

            var restitution = RESTITUTION_BASE + RESTITUTION_SPAN * bounce;
            var firstRestitution = RESTITUTION_BASE + RESTITUTION_SPAN * firstBounce;
            var startShare = (1 - throwRatio) / 3;
            var mass = 1.2 - 0.4 * heavy;

            // Count arcs whose apex stays above 0.5% of the travel height.
            var significant = 0;
            while (significant < MAX_BOUNCE_ARCS && Math.pow(restitution, 2 * (significant + 1)) >= 0.005) {
                significant += 1;
            }
            var geometric = 0;
            var k;
            for (k = 0; k < significant; k += 1) geometric += Math.pow(restitution, k);

            // Longest initial fall that still leaves room for every significant arc.
            var fallMax = dtFrames / (1 + 2 * mass * firstRestitution * geometric);
            var fall = mainFraction === null ? fallMax : mainFraction * dtFrames;
            fall = anchorTime(clamp(fall, 0.02 * dtFrames, 0.95 * dtFrames), dtFrames);

            // Projectile kinematics of the initial fall: launch speed V, gravity G.
            // The second term caps apex height at the maximum-restitution rebound.
            var launch = (2 - throwRatio) / fall;
            var gravity = Math.max(
                2 * (1 - throwRatio) / (fall * fall),
                launch * launch * (RESTITUTION_BASE + RESTITUTION_SPAN) / 2,
                1e-12
            );
            var fallShape = launch / (gravity * fall);
            var fallHeight = launch * launch / (2 * gravity);
            var room = dtFrames - fall;
            var firstFlight = 2 * mass * fall * fallShape * firstRestitution;

            // Total duration of the remaining arcs when later arcs tighten by q^i.
            function totalFlight(q) {
                var arc = firstFlight;
                var sum = firstFlight;
                var i;
                for (i = 1; i < MAX_BOUNCE_ARCS; i += 1) {
                    arc *= restitution * Math.pow(q, i);
                    sum += arc;
                }
                return sum;
            }

            // Bisection solve so all arcs fit inside the remaining frames.
            var tighten = 1;
            var scale = 1;
            if (totalFlight(1) > room) {
                if (firstFlight <= room) {
                    var low = 0, high = 1, step, mid;
                    for (step = 0; step < 40; step += 1) {
                        mid = 0.5 * (low + high);
                        if (totalFlight(mid) <= room) low = mid; else high = mid;
                    }
                    tighten = low;
                } else {
                    tighten = 0;
                    scale = room / Math.max(1e-9, firstFlight);
                }
            }

            var firstScale = firstRestitution * scale;
            return {
                restitution: restitution,
                tighten: tighten,
                throwRatio: throwRatio,
                startShare: startShare,
                fall: fall,
                firstFlight: firstFlight * scale,
                firstHeight: firstScale * firstScale * fallHeight
            };
        }

        function ballOut(dv, dtFrames, params) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;

            var timing = ballTiming(dtFrames, params);
            var fall = clamp(timing.fall, 1, dtFrames - 1);
            var travel = Math.abs(dv);
            var side = dv > 0 ? -1 : 1;
            var landSlope = (2 - timing.throwRatio) * dv / fall;
            var fallIn = fall / 3;

            // First key lands on dv; each arc adds an apex key and an impact key.
            var keys = [{ t: fall, v: dv, hl: [-fallIn, -landSlope * fallIn], hr: null }];
            var ground = fall;
            var arc = timing.firstFlight;
            var height = travel * timing.firstHeight;
            var lastArc = null;
            var lastHeight = null;
            var k, decayStep;

            for (k = 1; k <= MAX_BOUNCE_ARCS; k += 1) {
                if (k > 1) {
                    decayStep = timing.restitution * Math.pow(timing.tighten, k - 1);
                    arc *= decayStep;
                    height *= decayStep * decayStep;
                }
                if (arc < 0.25 || (k > 1 && height < 0.005 * travel) || ground + arc >= dtFrames) break;
                keys.push({ t: ground + arc / 2, v: dv + side * height, hl: [-arc / 6, 0], hr: [arc / 6, 0] });
                keys.push({ t: ground + arc, v: dv, hl: [-arc / 6, side * 2 * height / 3], hr: null });
                lastArc = arc;
                lastHeight = height;
                ground += arc;
            }

            // Outgoing handles of landing keys launch into the next parabola.
            var i, node, next, span;
            for (i = 0; i < keys.length; i += 1) {
                node = keys[i];
                if (node.hr !== null) continue;
                next = i + 1 < keys.length ? keys[i + 1] : null;
                if (next) {
                    span = 2 * (next.t - node.t);
                    node.hr = [span / 6, side * 2 * Math.abs(next.v - dv) / 3];
                } else {
                    node.hr = [Math.max(0, dtFrames - node.t) / 3, 0];
                }
            }

            // Drop a trailing impact that crowds the end key so the plan settles cleanly.
            var tailTime = keys[keys.length - 1].t;
            var end;
            if (tailTime < dtFrames - 0.5) {
                end = [-(dtFrames - tailTime) / 3, 0];
            } else {
                keys.pop();
                end = lastArc !== null
                    ? [-lastArc / 6, side * 2 * lastHeight / 3]
                    : [-fallIn, -landSlope * fallIn];
            }
            return {
                keys: keys,
                start: [timing.startShare * fall, 0],
                end: end
            };
        }

        // ------------------------------------------------------------ Mirroring

        function mirror(plan, dv, dtFrames) {
            if (!plan || !(plan.keys instanceof Array) || !validSpan(dtFrames) || !isFiniteNumber(dv)) return null;
            var keys = [];
            var i, key;
            for (i = plan.keys.length - 1; i >= 0; i -= 1) {
                key = plan.keys[i];
                keys.push({
                    t: dtFrames - key.t,
                    v: dv - key.v,
                    hl: [negate(key.hr[0]), negate(key.hr[1])],
                    hr: [negate(key.hl[0]), negate(key.hl[1])]
                });
            }
            return {
                keys: keys,
                start: [negate(plan.end[0]), negate(plan.end[1])],
                end: [negate(plan.start[0]), negate(plan.start[1])]
            };
        }

        function plan(mode, dv, dtFrames, params) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;
            var kind = String(mode === undefined || mode === null ? "" : mode).toUpperCase();
            var result;
            if (kind === "ELASTIC") result = boundOut(dv, dtFrames, params);
            else if (kind === "BOUNCE") result = ballOut(dv, dtFrames, params);
            else return null;
            if (!result) return null;
            var side = params && params.side !== undefined && params.side !== null
                ? String(params.side).toUpperCase()
                : "OUT";
            return side === "IN" ? mirror(result, dv, dtFrames) : result;
        }

        // -------------------------------------------------------- Bezier split

        function mixPoint(a, b, t) {
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        }

        // de Casteljau split of a 4-point cubic at parameter t.
        function splitCubic(curve, t) {
            var p01 = mixPoint(curve[0], curve[1], t);
            var p12 = mixPoint(curve[1], curve[2], t);
            var p23 = mixPoint(curve[2], curve[3], t);
            var p012 = mixPoint(p01, p12, t);
            var p123 = mixPoint(p12, p23, t);
            var mid = mixPoint(p012, p123, t);
            return [
                [curve[0].slice(), p01, p012, mid.slice()],
                [mid.slice(), p123, p23, curve[3].slice()]
            ];
        }

        // A cubic piece needs no auxiliary keys when both inner control points stay
        // between its endpoint values; AE's 0.1-100% influence can then draw it as is.
        function controlPointsInside(curve) {
            var low = Math.min(curve[0][1], curve[3][1]) - 1e-6;
            var high = Math.max(curve[0][1], curve[3][1]) + 1e-6;
            return curve[1][1] >= low && curve[1][1] <= high && curve[2][1] >= low && curve[2][1] <= high;
        }

        // Roots of y'(t) = 3*(qa*t^2 + qb*t + qc). y(t) and y(t) - ye share this
        // derivative, so these are the extrema of both.
        function cubicExtrema(y1, y2, ye) {
            var qa = 3 * y1 - 3 * y2 + ye;
            var qb = 2 * (y2 - 2 * y1);
            var qc = y1;
            var roots = [];
            var disc, sqrtDisc;
            if (Math.abs(qa) < 1e-12) {
                if (Math.abs(qb) > 1e-12) roots.push(-qc / qb);
            } else {
                disc = qb * qb - 4 * qa * qc;
                if (disc > 1e-12) {
                    sqrtDisc = Math.sqrt(disc);
                    roots.push((-qb - sqrtDisc) / (2 * qa));
                    roots.push((-qb + sqrtDisc) / (2 * qa));
                }
            }
            return roots;
        }

        function bezierPlan(seg4, dtFrames, ye) {
            if (!validSpan(dtFrames)) return null;
            if (!(seg4 instanceof Array) || seg4.length < 4) return null;

            var endY = isFiniteNumber(ye) ? clamp(ye, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT) : 1;
            var x1 = clamp(toFinite(seg4[0], 0.42), 0, 1);
            var y1 = clamp(toFinite(seg4[1], 0), -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);
            var x2 = clamp(toFinite(seg4[2], 0.58), 0, 1);
            var y2 = clamp(toFinite(seg4[3], 1), -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);

            var whole = [[0, 0], [x1, y1], [x2, y2], [1, endY]];
            var raw = cubicExtrema(y1, y2, endY);
            var sorted = [];
            var i, root;
            for (i = 0; i < raw.length; i += 1) {
                root = raw[i];
                if (root > 1e-4 && root < 1 - 1e-4) sorted.push(root);
            }
            sorted.sort(ascending);
            var cuts = [];
            for (i = 0; i < sorted.length; i += 1) {
                if (!cuts.length || sorted[i] - cuts[cuts.length - 1] > 1e-6) cuts.push(sorted[i]);
            }

            if (!cuts.length && controlPointsInside(whole)) return null;

            var parts = [];
            var rest = whole;
            var consumed = 0;
            var pieces;
            for (i = 0; i < cuts.length; i += 1) {
                pieces = splitCubic(rest, (cuts[i] - consumed) / (1 - consumed));
                parts.push(pieces[0]);
                rest = pieces[1];
                consumed = cuts[i];
            }
            parts.push(rest);

            // Bisect any piece whose control polygon still exits its endpoint range.
            var pass, next, changed;
            for (pass = 0; pass < MAX_BEZIER_PASSES; pass += 1) {
                next = [];
                changed = false;
                for (i = 0; i < parts.length; i += 1) {
                    if (controlPointsInside(parts[i])) {
                        next.push(parts[i]);
                    } else {
                        pieces = splitCubic(parts[i], 0.5);
                        next.push(pieces[0]);
                        next.push(pieces[1]);
                        changed = true;
                    }
                }
                parts = next;
                if (!changed) break;
            }

            var keys = [];
            var current, following;
            for (i = 0; i < parts.length - 1; i += 1) {
                current = parts[i];
                following = parts[i + 1];
                keys.push({
                    t: current[3][0] * dtFrames,
                    v: current[3][1],
                    hl: [(current[2][0] - current[3][0]) * dtFrames, current[2][1] - current[3][1]],
                    hr: [(following[1][0] - following[0][0]) * dtFrames, following[1][1] - following[0][1]]
                });
            }
            var first = parts[0];
            var last = parts[parts.length - 1];
            return {
                keys: keys,
                start: [(first[1][0] - first[0][0]) * dtFrames, first[1][1] - first[0][1]],
                end: [(last[2][0] - last[3][0]) * dtFrames, last[2][1] - last[3][1]]
            };
        }

        // ------------------------------------------------------- Canvas export

        // Converts a plan into VeloModel multi-segment form: x normalized by dtFrames,
        // y in plan value space. Pass dv (or ye) as endValue when it is not 1. Plans
        // with more than MAX_PLAN_SEGMENTS - 1 keys are thinned evenly, keeping both ends.
        function planToSegments(sourcePlan, dtFrames, endValue) {
            if (!sourcePlan || !(sourcePlan.keys instanceof Array) || !validSpan(dtFrames)) return null;
            var finalY = isFiniteNumber(endValue) ? endValue : 1;
            var source = sourcePlan.keys;
            var maxKeys = MAX_PLAN_SEGMENTS - 1;
            var picked = [];
            var i, index, key, lastIndex;
            if (source.length <= maxKeys) {
                for (i = 0; i < source.length; i += 1) picked.push(source[i]);
            } else {
                lastIndex = -1;
                for (i = 0; i < maxKeys; i += 1) {
                    index = Math.round(i * (source.length - 1) / (maxKeys - 1));
                    if (index <= lastIndex) index = lastIndex + 1;
                    if (index >= source.length) break;
                    picked.push(source[index]);
                    lastIndex = index;
                }
            }

            var nodes = [{ x: 0, y: 0, hl: null, hr: sourcePlan.start }];
            for (i = 0; i < picked.length; i += 1) {
                key = picked[i];
                nodes.push({
                    x: key.t / dtFrames,
                    y: clamp(key.v, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT),
                    hl: key.hl,
                    hr: key.hr
                });
            }
            nodes.push({ x: 1, y: clamp(finalY, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT), hl: sourcePlan.end, hr: null });

            var segments = [];
            var a, b, p1x, p2x, p1y, p2y;
            for (i = 0; i < nodes.length - 1; i += 1) {
                a = nodes[i];
                b = nodes[i + 1];
                if (!(a.x < b.x)) return null;
                p1x = a.hr ? clamp(a.x + a.hr[0] / dtFrames, a.x, b.x) : a.x;
                p2x = b.hl ? clamp(b.x + b.hl[0] / dtFrames, a.x, b.x) : b.x;
                p1y = a.hr ? clamp(a.y + a.hr[1], -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT) : a.y;
                p2y = b.hl ? clamp(b.y + b.hl[1], -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT) : b.y;
                segments.push([[a.x, a.y], [p1x, p1y], [p2x, p2y], [b.x, b.y]]);
            }
            return segments;
        }

        return {
            VERSION: VERSION,
            boundOut: boundOut,
            ballOut: ballOut,
            mirror: mirror,
            plan: plan,
            bezierPlan: bezierPlan,
            planToSegments: planToSegments
        };
    }
));
