// Velo physics keyframe planner — damped-spring overshoot ("Elastic"), gravity bounce
// ("Bounce"), overshoot-capable Bezier splitting and the four-mode easing wheel
// ("linear", "attack", "return", "yoyo") with OUT / IN / INOUT composition.
//
// Dual-environment "wheel": loaded by the CEP panel (browser), by Node tooling and by
// the After Effects ExtendScript host through $.evalFile, so the source is strictly
// ES3 (var / function only, bracket access for reserved parameter names).
//
// Plan shape:
//   { keys: [{ t, v, hl: [dx, dy], hr: [dx, dy] }], start: [dx, dy], end: [dx, dy] }
//     t     frame offset from the segment's first key (0 < t < dtFrames, increasing)
//     v     normalized value (0 at the first key, dv at the last key; yoyo returns to 0)
//     hl    incoming handle offset [frames, value] from the key (hl[0] <= 0)
//     hr    outgoing handle offset [frames, value] from the key (hr[0] >= 0)
//     start outgoing handle offset of the implicit first key at (0, 0)
//     end   incoming handle offset of the implicit last key at (dtFrames, dv)
//   keys holds at most MAX_PLAN_KEYS (64) entries, matching host validPhysicsPayload.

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

        var VERSION = "1.4.0";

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
        // Host validPhysicsPayload accepts at most 64 sparse keys per plan.
        var MAX_PLAN_KEYS = 64;
        // INOUT joins two halves plus one midpoint key: 2 * 31 + 1 = 63 <= 64.
        var MAX_HALF_KEYS = 31;
        var MAX_AMP = 400;
        var MAX_OVERSHOOT = 2;

        // Reason codes reported by planDetailed / framesFromSpanDetailed when a plan is null.
        var REASONS = {
            INVALID_SPAN: "invalid-span",
            SPAN_TOO_SHORT: "span-too-short",
            INVALID_FPS: "invalid-fps",
            INVALID_DELTA: "invalid-delta",
            UNKNOWN_KIND: "unknown-kind",
            UNKNOWN_MODE: "unknown-mode",
            INVALID_BEZIER: "invalid-bezier",
            DEGENERATE: "degenerate",
            NO_SPLIT_NEEDED: "no-split-needed"
        };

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

        // Overshoot amount in [0, MAX_OVERSHOOT]; absent or non-finite input keeps fallback.
        function overshootParam(params, fallback) {
            if (!params || typeof params !== "object") return fallback;
            var raw = params.overshoot;
            if (raw === undefined || raw === null || raw === "") return fallback;
            var value = Number(raw);
            return isFinite(value) ? clamp(value, 0, MAX_OVERSHOOT) : fallback;
        }

        // Normalized easing-wheel mode ("" when omitted so legacy planning stays untouched).
        function modeParam(params) {
            if (!params || typeof params !== "object") return "";
            var raw = params.mode;
            if (raw === undefined || raw === null) return "";
            return String(raw).toLowerCase();
        }

        // Normalized side: OUT (default and unknown values), IN or INOUT.
        function sideParam(params) {
            if (!params || typeof params !== "object" || params.side === undefined || params.side === null) {
                return "OUT";
            }
            var raw = String(params.side).toUpperCase();
            return raw === "IN" || raw === "INOUT" ? raw : "OUT";
        }

        // Exact frame count for a known span; refuses to guess when span or fps is unknown.
        function framesFromSpanDetailed(spanSec, fps) {
            var seconds = toFinite(spanSec, NaN);
            if (!isFiniteNumber(seconds) || !(seconds > 0)) return { frames: null, reason: REASONS.INVALID_SPAN };
            var rate = toFinite(fps, NaN);
            if (!isFiniteNumber(rate) || !(rate > 0)) return { frames: null, reason: REASONS.INVALID_FPS };
            var exact = seconds * rate;
            if (!isFiniteNumber(exact)) return { frames: null, reason: REASONS.INVALID_SPAN };
            var frames = Math.round(exact);
            if (frames < 2) return { frames: null, reason: REASONS.SPAN_TOO_SHORT };
            return { frames: frames, reason: null };
        }

        function framesFromSpan(spanSec, fps) {
            return framesFromSpanDetailed(spanSec, fps).frames;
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

            var amp = rangeParam(params, "amp", 100, 0, MAX_AMP) / 100;
            var overshoot = overshootParam(params, 1);
            var effectiveAmp = overshoot === 1 ? amp : amp * overshoot;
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

            var firstAmp = dv * decay * effectiveAmp;
            if (Math.abs(firstAmp) <= 1e-9 * Math.max(1, Math.abs(dv))) return null;

            // Per-half-cycle decay ratio: settle = 0 stretches the tail until it reaches
            // 1% of the initial overshoot, settle = 100 snaps to a brisk 0.15 ratio.
            var relAmp = Math.abs(decay * effectiveAmp);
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

        // -------------------------------------------------- IN-OUT composition

        // Evenly thins an oversized key list, keeping both end keys. Dropping interior
        // keys only widens neighbour gaps, so existing handle lengths stay in bounds.
        function thinKeys(keys, maxCount) {
            if (!(keys instanceof Array) || keys.length <= maxCount || maxCount < 2) return keys;
            var picked = [];
            var lastIndex = -1;
            var i, index;
            for (i = 0; i < maxCount; i += 1) {
                index = Math.round(i * (keys.length - 1) / (maxCount - 1));
                if (index <= lastIndex) index = lastIndex + 1;
                if (index >= keys.length) break;
                picked.push(keys[index]);
                lastIndex = index;
            }
            return picked;
        }

        function capPlan(sourcePlan) {
            if (!sourcePlan || !(sourcePlan.keys instanceof Array)) return null;
            if (sourcePlan.keys.length <= MAX_PLAN_KEYS) return sourcePlan;
            return {
                keys: thinKeys(sourcePlan.keys, MAX_PLAN_KEYS),
                start: sourcePlan.start,
                end: sourcePlan.end
            };
        }

        // Scales a plan's values and vertical handle offsets by factor (horizontal
        // offsets and times are untouched). Returns the input untouched for factor 1.
        function scalePlanValues(sourcePlan, factor) {
            if (!sourcePlan || !(sourcePlan.keys instanceof Array)) return null;
            if (factor === 1) return sourcePlan;
            var keys = [];
            var i, key;
            for (i = 0; i < sourcePlan.keys.length; i += 1) {
                key = sourcePlan.keys[i];
                keys.push({
                    t: key.t,
                    v: key.v * factor,
                    hl: [key.hl[0], key.hl[1] * factor],
                    hr: [key.hr[0], key.hr[1] * factor]
                });
            }
            return {
                keys: keys,
                start: [sourcePlan.start[0], sourcePlan.start[1] * factor],
                end: [sourcePlan.end[0], sourcePlan.end[1] * factor]
            };
        }

        // Minimal C1-continuous S-curve for spans too short to hold two 2-frame halves.
        function midpointFallback(dv, dtFrames) {
            var mid = dtFrames / 2;
            var handle = mid * 0.5;
            return {
                keys: [{ t: mid, v: dv / 2, hl: [-handle, 0], hr: [handle, 0] }],
                start: [handle, 0],
                end: [-handle, 0]
            };
        }

        // Joins an OUT half plan (spanning [0, dtFrames / 2] with delta dv / 2) with its
        // own mirror: IN half on [0, dt/2] over [0, dv/2], OUT half on [dt/2, dt] over
        // [dv/2, dv]. The shared midpoint key takes hl = -outHalf.start and hr = +outHalf.start,
        // so both one-sided cubic derivatives match exactly (C1 continuity).
        function composeInOut(outHalf, dv, dtFrames) {
            if (!outHalf || !(outHalf.keys instanceof Array) || !validSpan(dtFrames) || !isFiniteNumber(dv)) return null;
            var halfDt = dtFrames / 2;
            var halfDv = dv / 2;
            var halfKeys = thinKeys(outHalf.keys, MAX_HALF_KEYS);
            var trimmed = { keys: halfKeys, start: outHalf.start, end: outHalf.end };
            var inHalf = mirror(trimmed, halfDv, halfDt);
            if (!inHalf) return null;

            var keys = [];
            var i, key;
            for (i = 0; i < inHalf.keys.length; i += 1) {
                key = inHalf.keys[i];
                keys.push({ t: key.t, v: key.v, hl: key.hl.slice(), hr: key.hr.slice() });
            }
            keys.push({
                t: halfDt,
                v: halfDv,
                hl: [negate(outHalf.start[0]), negate(outHalf.start[1])],
                hr: [outHalf.start[0], outHalf.start[1]]
            });
            for (i = 0; i < halfKeys.length; i += 1) {
                key = halfKeys[i];
                keys.push({ t: halfDt + key.t, v: halfDv + key.v, hl: key.hl.slice(), hr: key.hr.slice() });
            }
            return {
                keys: keys,
                start: inHalf.start.slice(),
                end: outHalf.end.slice()
            };
        }

        // Applies OUT / IN / INOUT to an OUT builder whose values scale linearly in dv.
        function applySide(builder, dv, dtFrames, params, side) {
            var full = builder(dv, dtFrames, params);
            if (!full) return null;
            if (side === "IN") return capPlan(mirror(full, dv, dtFrames));
            if (side !== "INOUT") return capPlan(full);
            if (dtFrames < 4) return midpointFallback(dv, dtFrames);
            var halfDt = dtFrames / 2;
            var half = builder(dv / 2, halfDt, params);
            if (!half) return null;
            return composeInOut(half, dv, dtFrames);
        }

        // ----------------------------------------------------- Easing wheel modes

        // Straight interpolation between the two endpoints; no auxiliary keys.
        function linearPlan() {
            return { keys: [], start: [0, 0], end: [0, 0] };
        }

        // Attack: steep front-loaded launch with a long flat settle and optional overshoot.
        function attackOut(dv, dtFrames, params) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;
            var stiff = rangeParam(params, "stiff", 50, 0, 100) / 100;
            var overshoot = overshootParam(params, 0);
            var mainFraction = optionalFraction(params, "main");
            var peakAmp = Math.abs(dv) * 0.22 * overshoot;

            if (peakAmp <= 1e-9 * Math.max(1, Math.abs(dv))) {
                return {
                    keys: [],
                    start: [dtFrames * (0.14 - 0.1 * stiff), dv * (0.62 + 0.3 * stiff)],
                    end: [-dtFrames * (0.32 + 0.28 * stiff), 0]
                };
            }

            var main = anchorTime(mainFraction === null ? 0.3 * dtFrames : mainFraction * dtFrames, dtFrames);
            var inSpan = main * 0.45;
            var slope = dv * Math.min(1.5 + 0.8 * stiff, 1.9) / main;
            var peakT = main + (dtFrames - main) * 0.32;
            var peakV = dv + signOf(dv) * peakAmp;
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

        // Return: crosses the target, overshoots past it, then returns onto it (back family).
        function returnOut(dv, dtFrames, params) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;
            var overshoot = overshootParam(params, 1);
            var mainFraction = optionalFraction(params, "main");
            var peakAmp = Math.abs(dv) * 0.16 * overshoot;

            if (peakAmp <= 1e-9 * Math.max(1, Math.abs(dv))) {
                return {
                    keys: [],
                    start: [dtFrames * 0.28, dv * 0.15],
                    end: [-dtFrames * 0.3, 0]
                };
            }

            var main = anchorTime(mainFraction === null ? 0.52 * dtFrames : mainFraction * dtFrames, dtFrames);
            var inSpan = main * 0.35;
            var slope = dv * 2 / main;
            var peakT = main + (dtFrames - main) * 0.38;
            var peakV = dv + signOf(dv) * peakAmp;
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

        // Yoyo: rises from 0 to dv * peak, holds flat for hold * dtFrames, then returns
        // to 0 at dtFrames. The implicit last endpoint value is 0 (back to start).
        function yoyoPlan(dv, dtFrames, params, side) {
            if (!validSpan(dtFrames) || !validDelta(dv)) return null;
            var peakScale = rangeParam(params, "peak", 1, 0, 2);
            var holdFrac = rangeParam(params, "hold", 0, 0, 0.8);
            var peakV = dv * peakScale;
            if (Math.abs(peakV) <= 1e-9 * Math.max(1, Math.abs(dv))) return null;

            var maxHold = Math.max(0, dtFrames - 2);
            var holdSpan = clamp(dtFrames * holdFrac, 0, maxHold);
            var travel = dtFrames - holdSpan;
            var riseShare = side === "IN" ? 0.62 : (side === "INOUT" ? 0.5 : 0.38);
            var tUp = clamp(travel * riseShare, 1, travel - 1);
            var tDown = tUp + holdSpan;
            var split = tDown - tUp >= 1e-6;
            if (!split) tDown = tUp;

            var upSpan = tUp;
            var downSpan = dtFrames - tDown;
            var start, upIn, downOut, end;
            if (side === "IN") {
                start = [upSpan * 0.42, 0];
                upIn = [-upSpan * 0.42, -peakV * 0.55];
                downOut = [downSpan * 0.45, 0];
                end = [-downSpan * 0.12, peakV * 0.45];
            } else if (side === "INOUT") {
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

            if (!split) {
                return {
                    keys: [{ t: tUp, v: peakV, hl: upIn, hr: downOut }],
                    start: start,
                    end: end,
                    // Yoyo returns to the start value, so the span's end key moves back to 0.
                    endValue: 0
                };
            }
            var holdHandle = holdSpan * 0.4;
            return {
                keys: [
                    { t: tUp, v: peakV, hl: upIn, hr: [holdHandle, 0] },
                    { t: tDown, v: peakV, hl: [-holdHandle, 0], hr: downOut }
                ],
                start: start,
                end: end,
                endValue: 0
            };
        }

        // -------------------------------------------------------------- Planner

        function bezierSource(params) {
            if (params && typeof params === "object") {
                if (params.seg4 !== undefined && params.seg4 !== null) return params.seg4;
                if (params.points !== undefined && params.points !== null) return params.points;
            }
            return [0.34, 0, 0.64, 1.56];
        }

        function bezierSidePlan(seg4, dv, dtFrames, params, side) {
            var full = scalePlanValues(bezierPlan(seg4, dtFrames, 1, params), dv);
            if (!full) return null;
            if (side === "IN") return capPlan(mirror(full, dv, dtFrames));
            if (side !== "INOUT") return capPlan(full);
            if (dtFrames < 4) return midpointFallback(dv, dtFrames);
            var halfDt = dtFrames / 2;
            var half = scalePlanValues(bezierPlan(seg4, halfDt, 1, params), dv / 2);
            if (!half) return null;
            return composeInOut(half, dv, dtFrames);
        }

        // Plans sparse keys and reports why a null plan was returned. When dtFrames is
        // omitted it is resolved only from explicit params.spanSec + params.fps; an
        // unknown span yields null with a reason code instead of assuming a default.
        function planDetailed(mode, dv, dtFrames, params) {
            var hasParams = params && typeof params === "object";
            var frames = dtFrames;
            if (frames === undefined || frames === null) {
                var resolved = framesFromSpanDetailed(
                    hasParams ? params.spanSec : undefined,
                    hasParams ? params.fps : undefined
                );
                if (resolved.frames === null) return { plan: null, reason: resolved.reason };
                frames = resolved.frames;
            }
            if (!validSpan(frames)) return { plan: null, reason: REASONS.INVALID_SPAN };
            if (!validDelta(dv)) return { plan: null, reason: REASONS.INVALID_DELTA };

            var kind = String(mode === undefined || mode === null ? "" : mode).toUpperCase();
            var shape = modeParam(params);
            if (!shape) {
                if (kind === "LINEAR" || kind === "ATTACK" || kind === "RETURN" || kind === "YOYO") {
                    shape = kind.toLowerCase();
                    kind = "ELASTIC";
                }
            } else if (shape !== "linear" && shape !== "attack" && shape !== "return" && shape !== "yoyo") {
                return { plan: null, reason: REASONS.UNKNOWN_MODE };
            }
            if (kind !== "ELASTIC" && kind !== "BOUNCE" && kind !== "BEZIER") {
                return { plan: null, reason: REASONS.UNKNOWN_KIND };
            }

            var side = sideParam(params);
            var result;
            if (shape === "linear") return { plan: linearPlan(), reason: null };
            if (shape === "yoyo") {
                result = yoyoPlan(dv, frames, params, side);
                return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.DEGENERATE };
            }
            if (shape === "attack") {
                result = applySide(attackOut, dv, frames, params, side);
                return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.DEGENERATE };
            }
            if (shape === "return") {
                result = applySide(returnOut, dv, frames, params, side);
                return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.DEGENERATE };
            }
            if (kind === "ELASTIC") {
                result = applySide(boundOut, dv, frames, params, side);
                return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.DEGENERATE };
            }
            if (kind === "BOUNCE") {
                result = applySide(ballOut, dv, frames, params, side);
                return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.DEGENERATE };
            }
            var seg4 = bezierSource(params);
            if (!(seg4 instanceof Array) || seg4.length < 4) return { plan: null, reason: REASONS.INVALID_BEZIER };
            result = bezierSidePlan(seg4, dv, frames, params, side);
            return result ? { plan: result, reason: null } : { plan: null, reason: REASONS.NO_SPLIT_NEEDED };
        }

        function plan(mode, dv, dtFrames, params) {
            return planDetailed(mode, dv, dtFrames, params).plan;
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

        // Optional params (4th argument, or 3rd when ye is omitted): params.overshoot in
        // [0, 2] scales the control-point excursion beyond the [0, endY] chord (1 = as drawn).
        function bezierPlan(seg4, dtFrames, ye, params) {
            if (!validSpan(dtFrames)) return null;
            if (!(seg4 instanceof Array) || seg4.length < 4) return null;

            var options = params;
            var rawEnd = ye;
            if (rawEnd && typeof rawEnd === "object" && options === undefined) {
                options = rawEnd;
                rawEnd = undefined;
            }
            var endY = isFiniteNumber(rawEnd) ? clamp(rawEnd, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT) : 1;
            var x1 = clamp(toFinite(seg4[0], 0.42), 0, 1);
            var y1 = clamp(toFinite(seg4[1], 0), -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);
            var x2 = clamp(toFinite(seg4[2], 0.58), 0, 1);
            var y2 = clamp(toFinite(seg4[3], 1), -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);

            var overshoot = overshootParam(options, 1);
            if (overshoot !== 1) {
                y1 = clamp(y1 * overshoot, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);
                y2 = clamp(endY + (y2 - endY) * overshoot, -CANVAS_Y_LIMIT, CANVAS_Y_LIMIT);
            }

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
            REASONS: REASONS,
            MAX_PLAN_KEYS: MAX_PLAN_KEYS,
            MAX_AMP: MAX_AMP,
            MAX_OVERSHOOT: MAX_OVERSHOOT,
            boundOut: boundOut,
            ballOut: ballOut,
            mirror: mirror,
            composeInOut: composeInOut,
            attackOut: attackOut,
            returnOut: returnOut,
            yoyoPlan: yoyoPlan,
            framesFromSpan: framesFromSpan,
            framesFromSpanDetailed: framesFromSpanDetailed,
            plan: plan,
            planDetailed: planDetailed,
            bezierPlan: bezierPlan,
            planToSegments: planToSegments
        };
    }
));
