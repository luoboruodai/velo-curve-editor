var VeloAE = (function () {
    var VERSION = "1.4.0";
    var AUX_LABEL = 14;
    var PREVIEW_UNDO = "Velo Preview";
    var previewActive = false;

    function stringify(value) {
        var i, parts, key;
        if (value === null || value === undefined) return "null";
        if (typeof value === "number") return isFinite(value) ? String(value) : "null";
        if (typeof value === "boolean") return value ? "true" : "false";
        if (typeof value === "string") {
            return "\"" + value.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"").replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t") + "\"";
        }
        if (value instanceof Array) {
            parts = [];
            for (i = 0; i < value.length; i++) parts.push(stringify(value[i]));
            return "[" + parts.join(",") + "]";
        }
        if (typeof value === "object") {
            parts = [];
            for (key in value) {
                if (value.hasOwnProperty(key)) parts.push(stringify(key) + ":" + stringify(value[key]));
            }
            return "{" + parts.join(",") + "}";
        }
        return "null";
    }

    // ExtendScript has no built-in serializer on older engines; keep preset export self-contained in ES3.
    function parseJson(text) {
        var at = 0, length = text.length;
        function bad() { throw new Error("预设配置格式无效 / Invalid preset data."); }
        function skip() { while (at < length && " \t\r\n".indexOf(text.charAt(at)) >= 0) at++; }
        function readString() {
            if (text.charAt(at) !== "\"") bad();
            at++;
            var out = "", ch, hex;
            while (at < length) {
                ch = text.charAt(at++);
                if (ch === "\"") return out;
                if (ch === "\\") {
                    if (at >= length) bad();
                    ch = text.charAt(at++);
                    if (ch === "\"" || ch === "\\" || ch === "/") out += ch;
                    else if (ch === "b") out += "\b";
                    else if (ch === "f") out += "\f";
                    else if (ch === "n") out += "\n";
                    else if (ch === "r") out += "\r";
                    else if (ch === "t") out += "\t";
                    else if (ch === "u") {
                        hex = text.substr(at, 4);
                        if (!/^[0-9a-fA-F]{4}$/.test(hex)) bad();
                        out += String.fromCharCode(parseInt(hex, 16));
                        at += 4;
                    } else bad();
                } else {
                    if (ch < " ") bad();
                    out += ch;
                }
            }
            bad();
            return out;
        }
        function readNumber() {
            var match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(at));
            if (!match) bad();
            at += match[0].length;
            var value = Number(match[0]);
            if (!isFinite(value)) bad();
            return value;
        }
        function readValue() {
            skip();
            var ch = text.charAt(at), out, key;
            if (ch === "\"") return readString();
            if (ch === "{") {
                at++;
                out = {};
                skip();
                if (text.charAt(at) === "}") { at++; return out; }
                for (;;) {
                    skip();
                    key = readString();
                    skip();
                    if (text.charAt(at) !== ":") bad();
                    at++;
                    out[key] = readValue();
                    skip();
                    ch = text.charAt(at++);
                    if (ch === "}") return out;
                    if (ch !== ",") bad();
                }
            }
            if (ch === "[") {
                at++;
                out = [];
                skip();
                if (text.charAt(at) === "]") { at++; return out; }
                for (;;) {
                    out.push(readValue());
                    skip();
                    ch = text.charAt(at++);
                    if (ch === "]") return out;
                    if (ch !== ",") bad();
                }
            }
            if (text.substr(at, 4) === "true") { at += 4; return true; }
            if (text.substr(at, 5) === "false") { at += 5; return false; }
            if (text.substr(at, 4) === "null") { at += 4; return null; }
            return readNumber();
        }
        var result = readValue();
        skip();
        if (at !== length) bad();
        return result;
    }

    function ok(data) {
        data = data || {};
        data.ok = true;
        return stringify(data);
    }

    function fail(error, data) {
        data = data || {};
        data.ok = false;
        data.error = String(error);
        return stringify(data);
    }

    function activeComp() {
        var comp = app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) throw new Error("请先激活一个合成 / Activate a composition first.");
        return comp;
    }

    function numeric(value) {
        return typeof value === "number" && isFinite(value);
    }

    function numericArray(value) {
        if (!(value instanceof Array) || value.length < 1) return false;
        for (var i = 0; i < value.length; i++) if (!numeric(value[i])) return false;
        return true;
    }

    function clamp(value, low, high) {
        return Math.min(high, Math.max(low, value));
    }

    function zeros(count) {
        var out = [];
        for (var i = 0; i < count; i++) out.push(0);
        return out;
    }

    function dist(a, b) {
        if (typeof a === "number") return Math.abs(b - a);
        var sum = 0;
        for (var i = 0; i < a.length; i++) sum += (b[i] - a[i]) * (b[i] - a[i]);
        return Math.sqrt(sum);
    }

    function valueKind(start, end) {
        if (numeric(start) && numeric(end)) return "scalar";
        if (numericArray(start) && numericArray(end) && start.length === end.length) return "array";
        return "unsupported";
    }

    function isOri(prop) {
        try { return prop.matchName === "ADBE Orientation"; } catch (e) { return false; }
    }

    function isColor(prop) {
        try { return typeof PropertyValueType !== "undefined" && prop.propertyValueType === PropertyValueType.COLOR; } catch (e) { return false; }
    }

    function isSpatialProp(prop) {
        try { return prop.isSpatial === true; } catch (e) { return false; }
    }

    // Orientation is spatial in AE, but writing its spatial tangents overwrites the key value itself.
    function spatialSafe(prop) {
        return isSpatialProp(prop) && !isOri(prop);
    }

    // AE stores COLOR temporal ease speed in 0..255 units/sec while keyValue is 0..1.
    function speedUnit(prop) {
        return isColor(prop) ? 255 : 1;
    }

    function keyLabel(prop, index) {
        try { return prop.keyLabel(index); } catch (e) { return -1; }
    }

    function setAuxLabel(prop, index) {
        try { prop.setLabelAtKey(index, AUX_LABEL); } catch (e) {}
    }

    // Collapses runs of selected keys whose interior keys all carry AUX_LABEL back into one
    // [startTime, endTime] span, so re-applying over an already-written span replaces its auxiliary
    // keys instead of treating every adjacent auxiliary pair as a brand new span.
    function foldAuxSpans(prop, keys, times) {
        var spans = [], endpoints = [], seen = {}, runStart = 0, i;
        function addSpan(a, b) {
            spans.push([a, b]);
            var ka = String(Math.round(a * 1000000)), kb = String(Math.round(b * 1000000));
            if (!seen[ka]) { seen[ka] = true; endpoints.push(a); }
            if (!seen[kb]) { seen[kb] = true; endpoints.push(b); }
        }
        for (i = 1; i < keys.length; i++) {
            if (keyLabel(prop, keys[i]) !== AUX_LABEL) {
                addSpan(times[runStart], times[i]);
                runStart = i;
            }
        }
        if (runStart < keys.length - 1) addSpan(times[runStart], times[keys.length - 1]);
        endpoints.sort(function (a, b) { return a - b; });
        return { spans: spans, endpoints: endpoints };
    }

    function limitValue(prop, value) {
        var low = null, high = null, i, out;
        try { if (prop.hasMin && numeric(prop.minValue)) low = prop.minValue; } catch (e1) {}
        try { if (prop.hasMax && numeric(prop.maxValue)) high = prop.maxValue; } catch (e2) {}
        if (low === null && high === null) return value;
        function bound(x) {
            if (!numeric(x)) return x;
            if (low !== null && x < low) return low;
            if (high !== null && x > high) return high;
            return x;
        }
        if (value instanceof Array) {
            out = [];
            for (i = 0; i < value.length; i++) out.push(bound(value[i]));
            return out;
        }
        return bound(value);
    }

    function layerOf(prop) {
        try {
            if (prop && typeof prop.propertyGroup === "function") return prop.propertyGroup(prop.propertyDepth);
        } catch (e) {}
        return null;
    }

    function isLayerLocked(prop) {
        try {
            var layer = layerOf(prop);
            return !!(layer && layer.locked === true);
        } catch (e) {
            return false;
        }
    }

    function hasActiveExpression(prop) {
        try {
            return prop.expressionEnabled === true;
        } catch (e) {
            return false;
        }
    }

    function layerStretch(prop) {
        var stretch = 100;
        try {
            var layer = layerOf(prop);
            if (layer && numeric(layer.stretch) && layer.stretch !== 0) stretch = layer.stretch;
        } catch (e) {}
        return stretch;
    }

    // On stretched layers AE key speeds are per second of layer time; on reversed layers keys are numbered
    // latest-to-earliest, in/out swap and nearestKeyIndex always returns 1. Present such properties in comp time.
    function wrapProperty(prop) {
        var stretch = layerStretch(prop);
        if (stretch === 100) return prop;
        var reversed = stretch < 0;
        var factor = isOri(prop) ? 1 : Math.abs(stretch) / 100;
        var flipSign = reversed && !isSpatialProp(prop) && !isColor(prop);
        function R(index) { return reversed ? prop.numKeys + 1 - index : index; }
        function convert(eases, multiplier) {
            var out = [], m = flipSign ? -multiplier : multiplier, i;
            for (i = 0; i < eases.length; i++) out.push(new KeyframeEase(eases[i].speed * m, clamp(eases[i].influence, 0.1, 100)));
            return out;
        }
        var q = {
            raw: prop,
            name: prop.name,
            numKeys: prop.numKeys,
            selectedKeys: []
        };
        var passthroughProps = ["matchName", "propertyValueType", "propertyType", "isSpatial", "parentProperty", "propertyIndex", "propertyDepth", "canVaryOverTime", "unitsText", "hasMin", "hasMax", "minValue", "maxValue", "expressionEnabled"];
        for (var p = 0; p < passthroughProps.length; p++) {
            try { q[passthroughProps[p]] = prop[passthroughProps[p]]; } catch (e0) {}
        }
        var sel = prop.selectedKeys;
        for (var i = 0; i < sel.length; i++) q.selectedKeys.push(R(sel[i]));
        q.selectedKeys.sort(function (a, b) { return a - b; });
        q.propertyGroup = function (depth) { return prop.propertyGroup(depth); };
        q.isInterpolationTypeValid = function (type) { return prop.isInterpolationTypeValid(type); };
        q.nearestKeyIndex = function (time) {
            q.numKeys = prop.numKeys;
            if (!reversed) return prop.nearestKeyIndex(time);
            var best = 1, bestDist = Infinity, idx, d;
            for (idx = 1; idx <= prop.numKeys; idx++) {
                d = Math.abs(prop.keyTime(idx) - time);
                if (d < bestDist) { bestDist = d; best = idx; }
            }
            return R(best);
        };
        q.keyTime = function (index) { q.numKeys = prop.numKeys; return prop.keyTime(R(index)); };
        q.keyValue = function (index) { q.numKeys = prop.numKeys; return prop.keyValue(R(index)); };
        q.valueAtTime = function (time, preExpression) { return prop.valueAtTime(time, preExpression); };
        q.keyLabel = function (index) { return prop.keyLabel(R(index)); };
        q.setLabelAtKey = function (index, label) { prop.setLabelAtKey(R(index), label); };
        q.keySelected = function (index) { return prop.keySelected(R(index)); };
        q.setSelectedAtKey = function (index, selected) { prop.setSelectedAtKey(R(index), selected); };
        q.setValueAtTime = function (time, value) { var r = prop.setValueAtTime(time, value); q.numKeys = prop.numKeys; return r; };
        q.setValueAtKey = function (index, value) { prop.setValueAtKey(R(index), value); };
        q.removeKey = function (index) { prop.removeKey(R(index)); q.numKeys = prop.numKeys; };
        q.keyInInterpolationType = function (index) { return reversed ? prop.keyOutInterpolationType(R(index)) : prop.keyInInterpolationType(index); };
        q.keyOutInterpolationType = function (index) { return reversed ? prop.keyInInterpolationType(R(index)) : prop.keyOutInterpolationType(index); };
        q.setInterpolationTypeAtKey = function (index, inType, outType) { prop.setInterpolationTypeAtKey(R(index), reversed ? outType : inType, reversed ? inType : outType); };
        q.keyInTemporalEase = function (index) { return convert(reversed ? prop.keyOutTemporalEase(R(index)) : prop.keyInTemporalEase(index), 1 / factor); };
        q.keyOutTemporalEase = function (index) { return convert(reversed ? prop.keyInTemporalEase(R(index)) : prop.keyOutTemporalEase(index), 1 / factor); };
        q.setTemporalEaseAtKey = function (index, inEase, outEase) { prop.setTemporalEaseAtKey(R(index), convert(reversed ? outEase : inEase, factor), convert(reversed ? inEase : outEase, factor)); };
        q.setTemporalContinuousAtKey = function (index, value) { prop.setTemporalContinuousAtKey(R(index), value); };
        q.setTemporalAutoBezierAtKey = function (index, value) { prop.setTemporalAutoBezierAtKey(R(index), value); };
        q.setRovingAtKey = function (index, value) { prop.setRovingAtKey(R(index), value); };
        q.setSpatialContinuousAtKey = function (index, value) { prop.setSpatialContinuousAtKey(R(index), value); };
        q.setSpatialAutoBezierAtKey = function (index, value) { prop.setSpatialAutoBezierAtKey(R(index), value); };
        q.keyInSpatialTangent = function (index) { return reversed ? prop.keyOutSpatialTangent(R(index)) : prop.keyInSpatialTangent(index); };
        q.keyOutSpatialTangent = function (index) { return reversed ? prop.keyInSpatialTangent(R(index)) : prop.keyOutSpatialTangent(index); };
        q.setSpatialTangentsAtKey = function (index, inTangent, outTangent) { prop.setSpatialTangentsAtKey(R(index), reversed ? outTangent : inTangent, reversed ? inTangent : outTangent); };
        return q;
    }

    // AE silently overrides setTemporalEaseAtKey when continuous / auto-bezier is still enabled on the key.
    function unlockTemporal(prop, index) {
        try { prop.setTemporalContinuousAtKey(index, false); } catch (e1) {}
        try { prop.setTemporalAutoBezierAtKey(index, false); } catch (e2) {}
    }

    function disableRoving(prop, index) {
        if (!isSpatialProp(prop)) return;
        try { prop.setRovingAtKey(index, false); } catch (e) {}
    }

    // Straighten the spatial motion path inside a written span while keeping tangents that belong to neighbouring spans.
    function flattenSpatialKey(prop, index, preserveIn, preserveOut) {
        if (!spatialSafe(prop)) return;
        try {
            var value = prop.keyValue(index);
            if (!(value instanceof Array)) return;
            var zero = zeros(value.length);
            var inTangent = preserveIn ? prop.keyInSpatialTangent(index) : zero;
            var outTangent = preserveOut ? prop.keyOutSpatialTangent(index) : zero;
            prop.setSpatialContinuousAtKey(index, false);
            prop.setSpatialAutoBezierAtKey(index, false);
            prop.setSpatialTangentsAtKey(index, inTangent, outTangent);
        } catch (e) {}
    }

    // 24-sample arc-length integration of the spatial motion path; null when valueAtTime is unavailable.
    function tryArcLength(prop, startTime, endTime) {
        if (!(endTime > startTime)) return null;
        try {
            if (typeof prop.valueAtTime !== "function") return null;
            var steps = 24, total = 0, i, current, previous = prop.valueAtTime(startTime, true);
            if (!(previous instanceof Array)) return null;
            for (i = 1; i <= steps; i++) {
                current = prop.valueAtTime(startTime + (endTime - startTime) * i / steps, true);
                if (!(current instanceof Array)) return null;
                total += dist(previous, current);
                previous = current;
            }
            return isFinite(total) ? total : null;
        } catch (e) {
            return null;
        }
    }

    function sortedSelectedKeys(prop) {
        var keys = prop.selectedKeys.slice(0);
        keys.sort(function (a, b) { return prop.keyTime(a) - prop.keyTime(b); });
        return keys;
    }

    function collectTargets() {
        var comp = activeComp();
        var selected = comp.selectedProperties;
        var targets = [], skipped = [], warnings = [];
        for (var i = 0; i < selected.length; i++) {
            var raw = selected[i];
            if (!(raw instanceof Property) || !raw.selectedKeys || raw.selectedKeys.length < 2) continue;
            if (isLayerLocked(raw)) {
                skipped.push({ property: raw.name, reason: "图层已锁定，已跳过写入；请先解锁图层 / Layer is locked; skipped. Unlock the layer first." });
                continue;
            }
            var prop = wrapProperty(raw);
            var keys = sortedSelectedKeys(prop);
            if (keys.length < 2) continue;
            var start = prop.keyValue(keys[0]);
            var end = prop.keyValue(keys[keys.length - 1]);
            var kind = valueKind(start, end);
            if (kind === "unsupported") {
                skipped.push({ property: prop.name, reason: "仅支持数值标量和等长数值数组；Shape/蒙版路径暂不写入。" });
                continue;
            }
            var contiguous = true;
            for (var j = 0; j < keys.length - 1; j++) {
                if (keys[j + 1] !== keys[j] + 1 || prop.keyTime(keys[j + 1]) <= prop.keyTime(keys[j])) contiguous = false;
            }
            if (!contiguous) {
                skipped.push({ property: prop.name, reason: "请选择时间上相邻的关键帧，不要在选区中跳过中间关键帧。" });
                continue;
            }
            if (hasActiveExpression(raw)) {
                warnings.push({ property: prop.name, code: "expressionEnabled", reason: "该属性已启用表达式，写入的关键帧可能被表达式结果覆盖 / Expression is enabled on this property; written keyframes may be overridden by the expression." });
            }
            targets.push({ property: prop, raw: raw, keys: keys, kind: kind, name: prop.name, selectTimes: [] });
        }
        return { comp: comp, targets: targets, skipped: skipped, warnings: warnings };
    }

    function ping() {
        try {
            var project = app.project;
            var item = project.activeItem;
            return ok({
                engine: "VeloAE/" + VERSION,
                HOSTEXISTS: true,
                RESULT: "READY",
                AEVERSION: app.version,
                PROJECT: project && project.file ? project.file.fsName : "",
                NUMITEMS: project ? project.numItems : 0,
                activeItem: item ? item.name : ""
            });
        } catch (error) {
            return fail(error);
        }
    }

    function inspect() {
        try {
            var selection = collectTargets();
            var properties = [];
            var segments = 0;
            var spanStart = null, spanEnd = null;
            var frameDuration = selection.comp.frameDuration;
            if (!(frameDuration > 0)) frameDuration = 1 / 24;
            for (var i = 0; i < selection.targets.length; i++) {
                var target = selection.targets[i];
                var count = target.keys.length - 1;
                var propStart = null, propEnd = null, propDuration = null;
                try {
                    var t0 = target.property.keyTime(target.keys[0]);
                    var t1 = target.property.keyTime(target.keys[count]);
                    if (numeric(t0) && numeric(t1) && t1 > t0) {
                        propStart = t0;
                        propEnd = t1;
                        propDuration = t1 - t0;
                        if (spanStart === null || t0 < spanStart) spanStart = t0;
                        if (spanEnd === null || t1 > spanEnd) spanEnd = t1;
                    }
                } catch (timeError) {}
                segments += count;
                properties.push({ name: target.name, keys: target.keys.length, segments: count, kind: target.kind, startTime: propStart, endTime: propEnd, durationSec: propDuration });
            }
            return ok({
                engine: "VeloAE/" + VERSION,
                aeVersion: app.version,
                comp: selection.comp.name,
                fps: 1 / frameDuration,
                frameDuration: frameDuration,
                canApply: selection.targets.length > 0,
                startTime: spanStart,
                endTime: spanEnd,
                durationSec: (spanStart !== null && spanEnd !== null && spanEnd > spanStart) ? spanEnd - spanStart : null,
                properties: properties,
                propertyCount: properties.length,
                segmentCount: segments,
                skipped: selection.skipped,
                warnings: selection.warnings
            });
        } catch (error) {
            return fail(error);
        }
    }

    function dimensionDelta(start, end, dimension) {
        return typeof start === "number" ? end - start : end[dimension] - start[dimension];
    }

    // Returned points are in normalized 0..1 time and value space, so x offsets use influence directly (never seconds).
    function importedHandle(ease, x, y, delta, duration, incoming, unit) {
        var influence = ease.influence / 100;
        var scale = unit || 1;
        if (!numeric(influence) || influence < 0 || influence > 1 || !numeric(ease.speed) || Math.abs(delta) <= 0.000000000001 || duration <= 0) {
            return [x + (incoming ? -1 : 1) / 3, y];
        }
        var offset = (ease.speed / scale) * duration / delta * influence;
        if (incoming) return [x - influence, y - offset];
        return [x + influence, y + offset];
    }

    // A single temporal ease group drives all dimensions together; choose the value delta matching what write uses.
    function unifiedDelta(prop, startTime, endTime, start, end, dvNorm) {
        if (isOri(prop)) return (endTime - startTime) / (Math.abs(dvNorm) > 0.000001 ? dvNorm : 1);
        if (spatialSafe(prop)) {
            var arc = tryArcLength(prop, startTime, endTime);
            if (arc !== null && arc > 0.000000000001) return arc;
        }
        return dist(start, end);
    }

    function importedSegment(prop, first, second, startTime, endTime, dvNorm) {
        var start = prop.keyValue(first), end = prop.keyValue(second);
        var dimensions = typeof start === "number" ? 1 : start.length;
        if (endTime <= startTime || (typeof end === "number" ? dimensions !== 1 : !(end instanceof Array) || end.length !== dimensions)) return { error: "关键帧数值维度无效。" };
        var duration = endTime - startTime;
        if (prop.keyOutInterpolationType(first) === KeyframeInterpolationType.HOLD || prop.keyInInterpolationType(second) === KeyframeInterpolationType.HOLD) return { error: "Hold 关键帧不能表示为连续 Bezier 曲线。" };
        var linear = prop.keyOutInterpolationType(first) === KeyframeInterpolationType.LINEAR || prop.keyInInterpolationType(second) === KeyframeInterpolationType.LINEAR;
        var outgoing = prop.keyOutTemporalEase(first), incoming = prop.keyInTemporalEase(second);
        if ((outgoing.length !== 1 && outgoing.length !== dimensions) || (incoming.length !== 1 && incoming.length !== dimensions)) return { error: "关键帧缓动维度与数值不一致。" };
        var unit = speedUnit(prop);
        // Linked spatial / COLOR / 1-group array properties share one ease across dimensions (24-sample arc length on spatial paths).
        if (dimensions > 1 && outgoing.length === 1 && incoming.length === 1) {
            var sharedDelta = unifiedDelta(prop, startTime, endTime, start, end, dvNorm);
            var sharedUnit = isOri(prop) ? 1 : unit;
            var sharedLeft = linear ? [1 / 3, 1 / 3] : importedHandle(outgoing[0], 0, 0, sharedDelta, duration, false, sharedUnit);
            var sharedRight = linear ? [2 / 3, 2 / 3] : importedHandle(incoming[0], 1, 1, sharedDelta, duration, true, sharedUnit);
            if (!numeric(sharedLeft[0]) || !numeric(sharedLeft[1]) || !numeric(sharedRight[0]) || !numeric(sharedRight[1])) return { error: "关键帧包含无法读取的非有限切线。" };
            return { points: [[0, 0], sharedLeft, sharedRight, [1, 1]], adjusted: Math.abs(sharedLeft[1]) > 8 || Math.abs(sharedRight[1]) > 8 };
        }
        var reference = null, adjusted = false, mismatch = false;
        for (var dimension = 0; dimension < dimensions; dimension++) {
            var outEase = outgoing.length === 1 ? outgoing[0] : outgoing[dimension], inEase = incoming.length === 1 ? incoming[0] : incoming[dimension];
            var delta = dimensionDelta(start, end, dimension);
            var left = [0, 0], right = [1, 1];
            if (linear) {
                left = [1 / 3, 1 / 3];
                right = [2 / 3, 2 / 3];
            } else {
                left = importedHandle(outEase, 0, 0, delta, duration, false, unit);
                right = importedHandle(inEase, 1, 1, delta, duration, true, unit);
            }
            if (!numeric(left[0]) || !numeric(left[1]) || !numeric(right[0]) || !numeric(right[1])) return { error: "关键帧包含无法读取的非有限切线。" };
            if (Math.abs(left[1]) > 8 || Math.abs(right[1]) > 8) adjusted = true;
            var segment = [[0, 0], left, right, [1, 1]];
            if (Math.abs(delta) <= 0.000000000001) continue;
            if (!reference) reference = segment;
            else {
                for (var point = 1; point < 3; point++) {
                    if (Math.abs(reference[point][0] - segment[point][0]) > 0.000001 || Math.abs(reference[point][1] - segment[point][1]) > 0.000001) mismatch = true;
                }
            }
        }
        if (mismatch) return { error: "各数值维度的归一化曲线不同，请逐个属性读取，不要压缩成一条曲线。" };
        if (!reference) reference = [[0, 0], [1 / 3, 0], [2 / 3, 1], [1, 1]];
        return { points: reference, adjusted: adjusted };
    }

    function normalizedAnchorValues(prop, keys) {
        var first = prop.keyValue(keys[0]), last = prop.keyValue(keys[keys.length - 1]);
        var dimensions = typeof first === "number" ? 1 : first.length, result = [], i;
        if (spatialSafe(prop) && keys.length > 2 && prop.keyOutTemporalEase(keys[0]).length === 1) {
            var t0 = prop.keyTime(keys[0]);
            var total = tryArcLength(prop, t0, prop.keyTime(keys[keys.length - 1]));
            if (total !== null && total > 0.000000000001) {
                var arcs = [0], arcOk = true, part;
                for (i = 1; i < keys.length - 1; i++) {
                    part = tryArcLength(prop, t0, prop.keyTime(keys[i]));
                    if (part === null) { arcOk = false; break; }
                    arcs.push(part);
                }
                if (arcOk) {
                    for (i = 0; i < arcs.length; i++) result.push(arcs[i] / total);
                    result.push(1);
                    result[0] = 0;
                    return { values: result };
                }
            }
        }
        for (i = 0; i < keys.length; i++) {
            var value = prop.keyValue(keys[i]), ratio = null;
            for (var dimension = 0; dimension < dimensions; dimension++) {
                var delta = dimensionDelta(first, last, dimension), current;
                if (Math.abs(delta) <= 0.000000000001) {
                    if (dimensionDelta(first, value, dimension) !== 0) return { error: "起止值相同但中间值不同，无法在保持端点的情况下归一化。" };
                    continue;
                }
                current = dimensionDelta(first, value, dimension) / delta;
                if (ratio === null) ratio = current;
                else if (Math.abs(ratio - current) > 0.000001) return { error: "各数值维度的归一化关键帧值不同，请逐个属性读取。" };
            }
            if (ratio === null) ratio = i === keys.length - 1 ? 1 : 0;
            result.push(ratio);
        }
        return { values: result };
    }

    function readTargetCurve(target) {
        var prop = target.property, count = target.keys.length;
        var startTime = prop.keyTime(target.keys[0]), endTime = prop.keyTime(target.keys[count - 1]);
        var duration = endTime - startTime;
        if (!(duration > 0)) return { error: "所选关键帧的时间范围无效。" };
        var normalized = normalizedAnchorValues(prop, target.keys);
        if (normalized.error) return { error: normalized.error };
        var segments = [], times = [], values = [], adjusted = false;
        for (var i = 0; i < count; i++) {
            var index = target.keys[i];
            var value = prop.keyValue(index);
            if (valueKind(value, value) === "unsupported") return { error: "中间关键帧的数值维度不一致。" };
            times.push(prop.keyTime(index));
            values.push(value);
            if (i === count - 1) continue;
            var nextTime = prop.keyTime(target.keys[i + 1]);
            var y0 = normalized.values[i], y1 = normalized.values[i + 1], delta = y1 - y0;
            var result = importedSegment(prop, index, target.keys[i + 1], prop.keyTime(index), nextTime, delta);
            if (result.error) return { error: result.error };
            var from = (times[i] - startTime) / duration, to = (nextTime - startTime) / duration;
            var points = result.points;
            segments.push([[from, y0], [from + (to - from) * points[1][0], y0 + points[1][1] * delta], [from + (to - from) * points[2][0], y0 + points[2][1] * delta], [to, y1]]);
            adjusted = adjusted || result.adjusted;
        }
        return { name: target.name, kind: target.kind, dimensions: target.kind === "scalar" ? 1 : values[0].length, segments: segments, keyTimes: times, values: values, startTime: startTime, endTime: endTime, adjusted: adjusted };
    }

    function readCurve() {
        try {
            var selection = collectTargets(), skipped = selection.skipped.slice(0), curve = null, deferred = 0;
            for (var i = 0; i < selection.targets.length; i++) {
                var target = selection.targets[i];
                var result = readTargetCurve(target);
                if (result.error) skipped.push({ property: target.name, reason: result.error });
                else if (!curve) curve = result;
                else deferred++;
            }
            if (!curve) return fail(skipped.length ? skipped[0].reason : "没有可读取的 Bezier 曲线；请选择连续数值关键帧。", { skipped: skipped, warnings: selection.warnings });
            return ok({ curve: curve, segments: curve.segments, propertyCount: selection.targets.length, deferredCount: deferred, skipped: skipped, warnings: selection.warnings });
        } catch (error) {
            return fail("读取曲线失败：" + error, { line: error.line || 0 });
        }
    }

    function sampleAt(samples, u) {
        if (u <= 0) return samples[0];
        if (u >= 1) return samples[samples.length - 1];
        var position = u * (samples.length - 1);
        var index = Math.floor(position);
        var fraction = position - index;
        return samples[index] + (samples[index + 1] - samples[index]) * fraction;
    }

    function lerp(start, end, amount) {
        if (typeof start === "number") return start + (end - start) * amount;
        var result = [];
        for (var i = 0; i < start.length; i++) result.push(start[i] + (end[i] - start[i]) * amount);
        return result;
    }

    function keyAt(prop, time) {
        var index = prop.nearestKeyIndex(time);
        if (index < 1 || index > prop.numKeys || Math.abs(prop.keyTime(index) - time) > 0.0001) throw new Error("关键帧在写入过程中失效，请撤销后重试。");
        return index;
    }

    function hasKeyAt(prop, time) {
        try {
            var index = prop.nearestKeyIndex(time);
            return index >= 1 && index <= prop.numKeys && Math.abs(prop.keyTime(index) - time) <= 0.0001;
        } catch (e) {
            return false;
        }
    }

    function reselectTargets(targets) {
        for (var i = 0; i < targets.length; i++) {
            var prop = targets[i].property, times = targets[i].selectTimes || [];
            for (var j = 0; j < times.length; j++) {
                try { prop.setSelectedAtKey(keyAt(prop, times[j]), true); } catch (e) {}
            }
        }
    }

    function easeFor(points, delta, duration, incoming, unit) {
        var x = incoming ? points[2] : points[0];
        var y = incoming ? points[3] : points[1];
        var denominator = incoming ? 1 - x : x;
        var numerator = incoming ? 1 - y : y;
        var speed = Math.abs(denominator) <= 0.000000000001 ? 0 : numerator / denominator * delta / duration * (unit || 1);
        var influence = Math.max(0.1, Math.min(100, denominator * 100));
        return new KeyframeEase(speed, influence);
    }

    function applyNative(target, startTime, endTime, points) {
        var prop = target.property;
        var startIndex = keyAt(prop, startTime);
        var endIndex = keyAt(prop, endTime);
        var startValue = prop.keyValue(startIndex);
        var endValue = prop.keyValue(endIndex);
        var duration = endTime - startTime;
        var unit = speedUnit(prop);
        unlockTemporal(prop, startIndex);
        unlockTemporal(prop, endIndex);
        disableRoving(prop, startIndex);
        disableRoving(prop, endIndex);
        prop.setInterpolationTypeAtKey(startIndex, prop.keyInInterpolationType(startIndex), KeyframeInterpolationType.BEZIER);
        prop.setInterpolationTypeAtKey(endIndex, KeyframeInterpolationType.BEZIER, prop.keyOutInterpolationType(endIndex));
        prop.setTemporalEaseAtKey(startIndex, prop.keyInTemporalEase(startIndex), [easeFor(points, endValue - startValue, duration, false, unit)]);
        prop.setTemporalEaseAtKey(endIndex, [easeFor(points, endValue - startValue, duration, true, unit)], prop.keyOutTemporalEase(endIndex));
        prop.setSelectedAtKey(startIndex, true);
        prop.setSelectedAtKey(endIndex, true);
        target.selectTimes.push(startTime);
        target.selectTimes.push(endTime);
    }

    function hiddenAt(hidden, x) {
        for (var i = 0; i < hidden.length; i++) if (Math.abs(hidden[i] - x) <= 0.000000001) return true;
        return false;
    }

    function validNativeSegments(segments, hidden) {
        if (!(segments instanceof Array) || !segments.length || segments.length > 16 || !(hidden instanceof Array) || hidden.length >= segments.length) return false;
        // Validate structure before reading endpoints so malformed segment objects fail cleanly
        // instead of throwing on segments[0][0][0].
        for (var i = 0; i < segments.length; i++) {
            var segment = segments[i];
            if (!(segment instanceof Array) || segment.length !== 4) return false;
            for (var j = 0; j < 4; j++) {
                if (!(segment[j] instanceof Array) || segment[j].length !== 2 || !numeric(segment[j][0]) || !numeric(segment[j][1]) || Math.abs(segment[j][1]) > 8) return false;
                if (segment[j][0] < segment[0][0] || segment[j][0] > segment[3][0]) return false;
            }
            if (segment[0][0] >= segment[3][0]) return false;
            if (i && (Math.abs(segments[i - 1][3][0] - segment[0][0]) > 0.000000001 || Math.abs(segments[i - 1][3][1] - segment[0][1]) > 0.000000001)) return false;
        }
        if (segments[0][0][0] !== 0 || segments[0][0][1] !== 0 || segments[segments.length - 1][3][0] !== 1 || segments[segments.length - 1][3][1] !== 1) return false;
        for (i = 0; i < hidden.length; i++) {
            var found = false;
            if (!numeric(hidden[i]) || hidden[i] <= 0 || hidden[i] >= 1) return false;
            for (var j = 0; j < segments.length - 1; j++) if (Math.abs(segments[j][3][0] - hidden[i]) <= 0.000000001) found = true;
            if (!found) return false;
            for (j = i + 1; j < hidden.length; j++) if (Math.abs(hidden[i] - hidden[j]) <= 0.000000001) return false;
        }
        return true;
    }

    // True when any control point (handle or interior anchor) leaves the span's endpoint value range,
    // i.e. the curve over- or undershoots in either direction. AE's single-group spatial ease is
    // unsigned, so such spans must be shape-preserved (baked) instead of written as native ease.
    function spanExceedsValueRange(segments, span) {
        var low = Math.min(span.fromY, span.toY) - 0.000001;
        var high = Math.max(span.fromY, span.toY) + 0.000001;
        for (var s = span.first; s <= span.last; s++) {
            var seg = segments[s];
            for (var p = 0; p < 4; p++) {
                if (seg[p][1] < low || seg[p][1] > high) return true;
            }
        }
        return false;
    }

    function multiPlan(target, payload, frameDuration) {
        var prop = target.property, segments = payload.segments, hidden = payload.hiddenAnchors;
        var startIndex = keyAt(prop, prop.keyTime(target.keys[0])), endIndex = keyAt(prop, prop.keyTime(target.keys[target.keys.length - 1]));
        var startTime = prop.keyTime(startIndex), endTime = prop.keyTime(endIndex), duration = endTime - startTime;
        if (!(duration > 0) || !(frameDuration > 0)) throw new Error("所选关键帧的时间范围无效。");
        var plan = {
            property: prop, startTime: startTime, endTime: endTime, duration: duration,
            startValue: prop.keyValue(startIndex), endValue: prop.keyValue(endIndex),
            firstInEase: prop.keyInTemporalEase(startIndex), lastOutEase: prop.keyOutTemporalEase(endIndex),
            firstInType: prop.keyInInterpolationType(startIndex), lastOutType: prop.keyOutInterpolationType(endIndex),
            beforeCount: prop.numKeys, anchors: [], spans: [], removeTimes: [], matched: 0, selectTimes: target.selectTimes
        };
        var sharedSpatial = target.kind === "array" && prop.isSpatial === true && prop.keyOutTemporalEase(startIndex).length === 1;
        var active = null;
        for (var i = 0; i < segments.length; i++) {
            if (!active) active = { first: i, from: segments[i][0][0], fromY: segments[i][0][1] };
            active.last = i;
            active.to = segments[i][3][0];
            active.toY = segments[i][3][1];
            if (!hiddenAt(hidden, active.to)) {
                active.baked = active.last > active.first;
                plan.spans.push(active);
                active = null;
            }
        }
        for (i = 0; i < plan.spans.length; i++) {
            var span = plan.spans[i], first = segments[span.first], last = segments[span.last];
            span.spatial = sharedSpatial && spanExceedsValueRange(segments, span);
            span.baked = span.baked || span.spatial;
            if (!plan.anchors.length) {
                plan.anchors.push({
                    point: first[0],
                    incoming: null,
                    outgoing: [first[1][0], first[1][1], 0, 0],
                    time: startTime,
                    frame: Math.round(startTime / frameDuration)
                });
            } else {
                plan.anchors[plan.anchors.length - 1].outgoing = [first[1][0], first[1][1], 0, 0];
            }
            var anchor = { point: last[3], incoming: [0, 0, last[2][0], last[2][1]], outgoing: null };
            anchor.time = startTime + duration * anchor.point[0];
            anchor.frame = Math.round(anchor.time / frameDuration);
            if (plan.anchors.length && plan.anchors[plan.anchors.length - 1].frame === anchor.frame) throw new Error("锚点在 AE 帧精度下过近，请拉开点位后再应用。");
            if (span.baked && anchor.frame - plan.anchors[plan.anchors.length - 1].frame < 2) throw new Error("保形区段少于一帧，无法在不重建隐藏锚点的情况下保留形状。");
            plan.anchors.push(anchor);
        }
        for (i = 1; i < target.keys.length - 1; i++) {
            var time = prop.keyTime(target.keys[i]), keep = false;
            for (var j = 0; j < plan.anchors.length; j++) if (Math.abs(plan.anchors[j].time - time) <= 0.0001) keep = true;
            if (keep) plan.matched++;
            else plan.removeTimes.push(time);
        }
        for (i = 0; i < plan.anchors.length; i++) {
            time = plan.anchors[i].time;
            if (Math.abs(time - startTime) <= 0.0001 || Math.abs(time - endTime) <= 0.0001) plan.matched++;
        }
        return plan;
    }

    function easeSideFor(points, span, plan, incoming, easeCount) {
        var start = lerp(plan.startValue, plan.endValue, span.fromY), end = lerp(plan.startValue, plan.endValue, span.toY);
        var duration = plan.duration * (span.to - span.from), valueSpan = span.toY - span.fromY;
        var x = incoming ? points[2] : points[0], y = incoming ? points[3] : points[1];
        var localX = (x - span.from) / (span.to - span.from);
        var localY = Math.abs(valueSpan) <= 0.000000000001 ? (incoming ? 1 : 0) : (y - span.fromY) / valueSpan;
        var local = incoming ? [0, 0, localX, localY] : [localX, localY, 0, 0];
        var dimensions = typeof start === "number" ? 1 : start.length;
        if (easeCount < 1 || easeCount > dimensions) throw new Error("AE 返回的缓动组数与数值维度不兼容。");
        var unit = speedUnit(plan.property);
        if (dimensions > 1 && easeCount === 1) {
            var sharedDelta = unifiedDelta(plan.property, plan.startTime + plan.duration * span.from, plan.startTime + plan.duration * span.to, start, end, valueSpan);
            if (isOri(plan.property)) {
                var oriPace = Math.abs(valueSpan) > 0.000001 ? duration / Math.abs(valueSpan) : 0;
                var oriEase = easeFor(local, oriPace, duration, incoming, 1);
                return [new KeyframeEase(Math.abs(oriEase.speed), oriEase.influence)];
            }
            // When arc-length integration is unavailable on a spatial property, unifiedDelta returns
            // Euclidean chord magnitude dist(start, end) (always >= 0) rather than X-only delta, so
            // pure-vertical moves keep non-zero speed and leftward moves never produce negative speed.
            if (spatialSafe(plan.property) && (!numeric(sharedDelta) || sharedDelta < 0)) sharedDelta = dist(start, end);
            var shared = easeFor(local, sharedDelta, duration, incoming, unit);
            return [new KeyframeEase(Math.abs(shared.speed), shared.influence)];
        }
        var result = [];
        for (var dimension = 0; dimension < dimensions; dimension++) result.push(easeFor(local, dimensionDelta(start, end, dimension), duration, incoming, unit));
        return result;
    }

    function sampleNativeSpan(plan, span, samples, frameDuration, hidden) {
        var prop = plan.property, startTime = plan.startTime + plan.duration * span.from, endTime = plan.startTime + plan.duration * span.to;
        var startIndex = keyAt(prop, startTime), endIndex = keyAt(prop, endTime), duration = endTime - startTime;
        var steps = Math.max(2, Math.ceil(duration / frameDuration)), capped = steps > 512;
        if (capped) steps = 512;
        prop.setInterpolationTypeAtKey(startIndex, prop.keyInInterpolationType(startIndex), KeyframeInterpolationType.LINEAR);
        disableRoving(prop, startIndex);
        var created = 0;
        for (var i = 1; i < steps; i++) {
            var fraction = i / steps, u = span.from + (span.to - span.from) * fraction;
            if (hiddenAt(hidden, u)) continue;
            var time = startTime + duration * fraction;
            prop.setValueAtTime(time, limitValue(prop, lerp(plan.startValue, plan.endValue, sampleAt(samples, u))));
            var index = keyAt(prop, time);
            prop.setInterpolationTypeAtKey(index, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            setAuxLabel(prop, index);
            flattenSpatialKey(prop, index, false, false);
            disableRoving(prop, index);
            prop.setSelectedAtKey(index, true);
            plan.selectTimes.push(time);
            created++;
        }
        endIndex = keyAt(prop, endTime);
        prop.setInterpolationTypeAtKey(endIndex, KeyframeInterpolationType.LINEAR, prop.keyOutInterpolationType(endIndex));
        disableRoving(prop, endIndex);
        return { created: created, capped: capped };
    }

    function applyMulti(plan, payload, frameDuration) {
        var prop = plan.property, i, index;
        var existed = [];
        for (i = 0; i < plan.anchors.length; i++) existed.push(hasKeyAt(prop, plan.anchors[i].time));
        for (i = plan.removeTimes.length - 1; i >= 0; i--) prop.removeKey(keyAt(prop, plan.removeTimes[i]));
        for (i = 0; i < plan.anchors.length; i++) {
            var anchor = plan.anchors[i];
            prop.setValueAtTime(anchor.time, limitValue(prop, lerp(plan.startValue, plan.endValue, anchor.point[1])));
            if (i > 0 && i < plan.anchors.length - 1 && !existed[i]) setAuxLabel(prop, keyAt(prop, anchor.time));
        }
        var created = 0, capped = 0, baked = 0, spatial = 0;
        for (i = 0; i < plan.spans.length; i++) {
            if (!plan.spans[i].baked) continue;
            var sampled = sampleNativeSpan(plan, plan.spans[i], payload.samples, frameDuration, payload.hiddenAnchors || []);
            created += sampled.created;
            capped += sampled.capped ? 1 : 0;
            baked++;
            if (plan.spans[i].spatial) spatial++;
        }
        for (i = 0; i < plan.anchors.length; i++) {
            index = keyAt(prop, plan.anchors[i].time);
            flattenSpatialKey(prop, index, i === 0, i === plan.anchors.length - 1);
            disableRoving(prop, index);
        }
        for (i = 0; i < plan.anchors.length; i++) {
            anchor = plan.anchors[i];
            index = keyAt(prop, anchor.time);
            var incoming = i === 0 ? plan.firstInEase : easeSideFor(anchor.incoming, plan.spans[i - 1], plan, true, prop.keyInTemporalEase(index).length);
            var outgoing = i === plan.anchors.length - 1 ? plan.lastOutEase : easeSideFor(anchor.outgoing, plan.spans[i], plan, false, prop.keyOutTemporalEase(index).length);
            var inType = i === 0 ? plan.firstInType : KeyframeInterpolationType.BEZIER;
            var outType = i === plan.anchors.length - 1 ? plan.lastOutType : KeyframeInterpolationType.BEZIER;
            unlockTemporal(prop, index);
            prop.setInterpolationTypeAtKey(index, inType, outType);
            prop.setTemporalEaseAtKey(index, incoming, outgoing);
            prop.setSelectedAtKey(index, true);
            plan.selectTimes.push(anchor.time);
        }
        created += plan.anchors.length - plan.matched;
        return { created: created, removed: plan.removeTimes.length, capped: capped, baked: baked, spatial: spatial, "native": plan.spans.length - baked, anchors: plan.anchors.length };
    }

    function applyBaked(target, startTime, endTime, samples, frameDuration, times, endNorm) {
        var prop = target.property;
        var startIndex = keyAt(prop, startTime);
        var endIndex = keyAt(prop, endTime);
        var startValue = prop.keyValue(startIndex);
        var endValue = prop.keyValue(endIndex);
        var duration = endTime - startTime;
        // A span shorter than two frames cannot hold an interior frame-aligned key; forcing steps = 2
        // would insert a sub-frame key. Skip with a bilingual reason unless explicit times were given.
        if (!times && frameDuration > 0 && duration + 0.000001 < 2 * frameDuration) {
            return { created: 0, capped: false, skipped: "区段跨度不足两帧，无法插入烘焙关键帧，已跳过 / Span too short (under 2 frames) to bake keys; skipped." };
        }
        var steps = times ? times.length - 1 : Math.max(2, Math.ceil(duration / frameDuration));
        var capped = steps > 512;
        if (capped) steps = 512;
        // Replace any previous Velo bake inside this span so repeated applies never stack keys.
        var cleared = clearAuxBetween(prop, startTime, endTime);
        if (cleared.blocked) {
            return { created: 0, capped: false, skipped: "选区端点之间存在未选中的普通关键帧，已跳过且未删除任何关键帧 / An unselected non-auxiliary key blocks the span; skipped without deleting." };
        }
        startIndex = keyAt(prop, startTime);
        endIndex = keyAt(prop, endTime);
        prop.setInterpolationTypeAtKey(startIndex, prop.keyInInterpolationType(startIndex), KeyframeInterpolationType.LINEAR);
        disableRoving(prop, startIndex);
        flattenSpatialKey(prop, startIndex, true, steps <= 1);
        for (var i = 1; i < steps; i++) {
            var u = times ? times[i] : i / steps;
            var time = startTime + duration * u;
            var value = times ? samples[i] : sampleAt(samples, u);
            prop.setValueAtTime(time, limitValue(prop, lerp(startValue, endValue, value)));
            var newIndex = keyAt(prop, time);
            prop.setInterpolationTypeAtKey(newIndex, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            setAuxLabel(prop, newIndex);
            flattenSpatialKey(prop, newIndex, false, false);
            disableRoving(prop, newIndex);
            prop.setSelectedAtKey(newIndex, true);
            target.selectTimes.push(time);
        }
        endIndex = keyAt(prop, endTime);
        // Yoyo curves return to the start value (endNorm = 0); move the end key accordingly.
        // Named endNorm to avoid shadowing the local `endValue` (the property's end key value).
        var bakedEnd = numeric(endNorm) ? endNorm : 1;
        if (Math.abs(bakedEnd - 1) > 0.000001) {
            prop.setValueAtTime(endTime, limitValue(prop, lerp(startValue, endValue, bakedEnd)));
            endIndex = keyAt(prop, endTime);
        }
        prop.setInterpolationTypeAtKey(endIndex, KeyframeInterpolationType.LINEAR, prop.keyOutInterpolationType(endIndex));
        disableRoving(prop, endIndex);
        flattenSpatialKey(prop, endIndex, steps <= 1, true);
        prop.setSelectedAtKey(startIndex, true);
        prop.setSelectedAtKey(endIndex, true);
        target.selectTimes.push(startTime);
        target.selectTimes.push(endTime);
        return { created: steps - 1, capped: capped };
    }

    function validSamples(samples, endValue) {
        if (!(samples instanceof Array) || samples.length < 2 || samples.length > 4097) return false;
        if (endValue !== undefined && !numeric(endValue)) return false;
        var expectedEnd = numeric(endValue) ? endValue : 1;
        for (var i = 0; i < samples.length; i++) if (!numeric(samples[i])) return false;
        return Math.abs(samples[0]) < 0.000001 && Math.abs(samples[samples.length - 1] - expectedEnd) < 0.000001;
    }

    function validTimes(times, samples) {
        if (!(times instanceof Array) || times.length < 2 || times.length > 513 || times.length !== samples.length) return false;
        if (times[0] !== 0 || times[times.length - 1] !== 1) return false;
        for (var i = 0; i < times.length; i++) if (!numeric(times[i]) || (i > 0 && times[i] <= times[i - 1])) return false;
        return true;
    }

    function validPoints(points) {
        if (!(points instanceof Array) || points.length !== 4) return false;
        for (var i = 0; i < 4; i++) if (!numeric(points[i])) return false;
        return points[0] >= 0 && points[0] <= 1 && points[2] >= 0 && points[2] <= 1;
    }

    function apply(payload, preview) {
        var began = false;
        if (!preview) previewActive = false;
        try {
            if (!payload || !/^(bezier|elastic|bounce)$/.test(payload.mode)) return fail("无效的曲线模式。");
            if (!validSamples(payload.samples, payload.endValue)) return fail("曲线采样无效；请重置曲线后重试。");
            var nativeMulti = payload.mode === "bezier" && payload.segments !== undefined;
            var nativeBezier = payload.mode === "bezier" && payload.points !== undefined && !nativeMulti;
            if (nativeMulti && !validNativeSegments(payload.segments, payload.hiddenAnchors || [])) return fail("多段 Bezier 锚点或手柄无效。");
            if (nativeBezier && !validPoints(payload.points)) return fail("Bezier 手柄超出 AE 原生缓动范围。");
            if (payload.times !== undefined && (nativeMulti || nativeBezier || !validTimes(payload.times, payload.samples))) return fail("多段曲线时间采样无效。");
            // Single-segment Bezier on array properties (Position/Scale/Anchor/Color) also writes native
            // keys through the multi-segment planner instead of dense baking.
            var singlePayload = nativeBezier ? {
                mode: payload.mode,
                samples: payload.samples,
                segments: [[[0, 0], [payload.points[0], payload.points[1]], [payload.points[2], payload.points[3]], [1, 1]]],
                hiddenAnchors: []
            } : null;
            var selection = collectTargets();
            if (!selection.targets.length) {
                return fail(selection.skipped.length
                    ? "没有可写入的相邻数值关键帧：" + selection.skipped[0].reason + " / No writable adjacent numeric keyframes."
                    : "请在一个或多个数值属性上选择至少两个相邻关键帧 / Select at least two adjacent keyframes on one or more numeric properties.", {
                    skipped: selection.skipped,
                    warnings: selection.warnings
                });
            }
            var skipped = selection.skipped.slice(0);
            var plans = [], planPayloads = [], writeErrors = 0, lastError = "", anyMulti = false, p;
            for (p = 0; p < selection.targets.length; p++) {
                if (!nativeMulti && !(nativeBezier && selection.targets[p].kind !== "scalar")) {
                    plans.push(null);
                    planPayloads.push(null);
                    continue;
                }
                anyMulti = true;
                var planPayload = nativeMulti ? payload : singlePayload;
                try {
                    plans.push(multiPlan(selection.targets[p], planPayload, selection.comp.frameDuration));
                    planPayloads.push(planPayload);
                } catch (planError) {
                    plans.push(null);
                    planPayloads.push(null);
                    writeErrors++;
                    lastError = String(planError);
                    skipped.push({ property: selection.targets[p].name, reason: "多段曲线规划失败，已跳过：" + planError + " / Multi-segment planning failed; skipped: " + planError });
                }
            }
            if (anyMulti && writeErrors === selection.targets.length) {
                return fail("写入失败：" + lastError + "。请在 AE 中检查状态，必要时执行一次撤销。 / Apply failed: " + lastError, {
                    skipped: skipped,
                    warnings: selection.warnings,
                    line: 0
                });
            }
            app.beginUndoGroup(preview ? PREVIEW_UNDO : "Velo AE — Apply " + payload.mode);
            began = true;
            var nativeSegments = 0, bakedSegments = 0, createdKeys = 0, removedKeys = 0, cappedSegments = 0, preservedSegments = 0, nativeAnchors = 0, appliedProperties = 0, methods = [];
            for (var i = 0; i < selection.targets.length; i++) {
                var target = selection.targets[i];
                if (planPayloads[i] && !plans[i]) continue;
                try {
                    if (plans[i]) {
                        var multi = applyMulti(plans[i], planPayloads[i], selection.comp.frameDuration);
                        nativeSegments += multi["native"];
                        bakedSegments += multi.baked;
                        preservedSegments += multi.baked;
                        createdKeys += multi.created;
                        removedKeys += multi.removed;
                        cappedSegments += multi.capped;
                        nativeAnchors += multi.anchors;
                        appliedProperties++;
                        methods.push({ property: target.name, nativeSegments: multi["native"], bakedSegments: multi.baked, spatialSegments: multi.spatial, anchors: multi.anchors });
                        continue;
                    }
                    var nativeCount = 0, bakedCount = 0;
                    if (nativeBezier && target.kind === "scalar") {
                        for (var j = 0; j < target.keys.length - 1; j++) {
                            applyNative(target, target.property.keyTime(target.keys[j]), target.property.keyTime(target.keys[j + 1]), payload.points);
                            nativeSegments++;
                            nativeCount++;
                        }
                    } else {
                        var keyTimes = [];
                        for (var m = 0; m < target.keys.length; m++) keyTimes.push(target.property.keyTime(target.keys[m]));
                        var folded = foldAuxSpans(target.property, target.keys, keyTimes);
                        for (var s = 0; s < folded.spans.length; s++) {
                            var baked = applyBaked(target, folded.spans[s][0], folded.spans[s][1], payload.samples, selection.comp.frameDuration, payload.times, payload.endValue);
                            if (baked.skipped) {
                                skipped.push({ property: target.name, reason: baked.skipped });
                                continue;
                            }
                            createdKeys += baked.created;
                            if (baked.capped) cappedSegments++;
                            bakedSegments++;
                            bakedCount++;
                        }
                    }
                    if (nativeCount + bakedCount > 0) {
                        appliedProperties++;
                        methods.push({ property: target.name, nativeSegments: nativeCount, bakedSegments: bakedCount });
                    }
                } catch (propError) {
                    writeErrors++;
                    lastError = String(propError);
                    skipped.push({ property: target.name, reason: "属性写入失败，已跳过：" + propError + " / Property write failed; skipped: " + propError });
                }
            }
            // Removing keys on one property can deselect keys on other properties in AE.
            reselectTargets(selection.targets);
            app.endUndoGroup();
            began = false;
            if (nativeSegments + bakedSegments === 0 && writeErrors > 0) {
                return fail("写入失败：" + lastError + "。请在 AE 中检查状态，必要时执行一次撤销。 / Apply failed: " + lastError, {
                    skipped: skipped,
                    warnings: selection.warnings,
                    propertyCount: 0,
                    segmentCount: 0
                });
            }
            if (preview && nativeSegments + bakedSegments > 0) previewActive = true;
            return ok({
                engine: "VeloAE/" + VERSION,
                comp: selection.comp.name,
                propertyCount: appliedProperties,
                segmentCount: nativeSegments + bakedSegments,
                nativeSegments: nativeSegments,
                bakedSegments: bakedSegments,
                shapePreservedSegments: preservedSegments,
                nativeAnchors: nativeAnchors,
                createdKeys: createdKeys,
                removedKeys: removedKeys,
                cappedSegments: cappedSegments,
                methods: methods,
                skipped: skipped,
                warnings: selection.warnings,
                message: "已应用 " + (nativeSegments + bakedSegments) + " 段曲线；可用一次撤销恢复。"
            });
        } catch (error) {
            if (began) {
                try { app.endUndoGroup(); } catch (endError) {}
            }
            return fail("写入失败：" + error + "。请在 AE 中检查状态，必要时执行一次撤销。", { line: error.line || 0 });
        }
    }

    function easeData(ease) {
        return { speed: ease.speed, influence: ease.influence };
    }

    function easeArrayData(eases) {
        var result = [];
        for (var i = 0; i < eases.length; i++) result.push(easeData(eases[i]));
        return result;
    }

    function easeTargets() {
        var comp = activeComp();
        var selected = comp.selectedProperties;
        var groups = [], skipped = [];
        for (var i = 0; i < selected.length; i++) {
            var raw = selected[i];
            if (!(raw instanceof Property) || !raw.selectedKeys || !raw.selectedKeys.length) continue;
            if (isLayerLocked(raw)) {
                skipped.push({ property: raw.name, reason: "图层已锁定，已跳过写入；请先解锁图层 / Layer is locked; skipped. Unlock the layer first." });
                continue;
            }
            var prop = wrapProperty(raw);
            var indices = sortedSelectedKeys(prop);
            if (!indices.length) continue;
            var first = prop.keyValue(indices[0]);
            var last = prop.keyValue(indices[indices.length - 1]);
            var kind = valueKind(first, last);
            if (kind === "unsupported") {
                skipped.push({ property: prop.name, reason: "EaseCopy 仅支持数值标量和等长数值数组。" });
                continue;
            }
            var keys = [];
            for (var j = 0; j < indices.length; j++) {
                var index = indices[j];
                keys.push({
                    index: index,
                    time: prop.keyTime(index),
                    value: prop.keyValue(index),
                    inEase: easeArrayData(prop.keyInTemporalEase(index)),
                    outEase: easeArrayData(prop.keyOutTemporalEase(index))
                });
            }
            groups.push({ name: prop.name, kind: kind, keys: keys, property: prop });
        }
        return { comp: comp, groups: groups, skipped: skipped };
    }

    function easeCopyCopy() {
        try {
            var selection = easeTargets();
            if (!selection.groups.length) return fail("请选择至少一个数值关键帧。", { skipped: selection.skipped });
            var count = 0, publicGroups = [];
            for (var i = 0; i < selection.groups.length; i++) {
                count += selection.groups[i].keys.length;
                publicGroups.push({ name: selection.groups[i].name, kind: selection.groups[i].kind, keys: selection.groups[i].keys });
            }
            return ok({ groups: publicGroups, keyCount: count, propertyCount: publicGroups.length, skipped: selection.skipped });
        } catch (error) { return fail("复制关键帧失败：" + error, { line: error.line || 0 }); }
    }

    function validEaseSide(side) {
        if (!(side instanceof Array) || !side.length || side.length > 16) return false;
        for (var i = 0; i < side.length; i++) {
            if (!side[i] || typeof side[i].speed !== "number" || !isFinite(side[i].speed) || typeof side[i].influence !== "number" || !isFinite(side[i].influence)) return false;
        }
        return true;
    }

    function validEaseGroups(groups, details) {
        if (!(groups instanceof Array) || groups.length < 1 || groups.length > 128) { details.reason = "groups container"; return false; }
        for (var i = 0; i < groups.length; i++) {
            var keys = groups[i] && groups[i].keys;
            if (!(keys instanceof Array) || !keys.length || keys.length > 4096) { details.reason = "keys container " + i; return false; }
            for (var j = 0; j < keys.length; j++) {
                var value = keys[j].value;
                var dimensions = 0;
                if (typeof value === "number" && isFinite(value)) dimensions = 1;
                else if (value instanceof Array && value.length) dimensions = value.length;
                if (!dimensions) { details.reason = "value dimensions " + i + "/" + j; return false; }
                if (!validEaseSide(keys[j].inEase)) { details.reason = "in ease " + i + "/" + j; return false; }
                if (!validEaseSide(keys[j].outEase)) { details.reason = "out ease " + i + "/" + j; return false; }
            }
        }
        return true;
    }

    function passthrough(prop, index) {
        if (index <= 1 || index >= prop.numKeys) return false;
        var incoming = prop.keyInTemporalEase(index), outgoing = prop.keyOutTemporalEase(index);
        for (var i = 0; i < incoming.length; i++) {
            var a = incoming[i].speed, b = outgoing[i].speed;
            if (Math.abs(a - b) > 0.00001 * Math.max(1, Math.abs(a), Math.abs(b))) return false;
        }
        return true;
    }

    function nativeEaseObjects(side, dimensions) {
        var result = [];
        for (var i = 0; i < dimensions; i++) {
            var item = side.length === 1 ? side[0] : side[i];
            result.push(new KeyframeEase(item.speed, Math.max(0.1, Math.min(100, item.influence))));
        }
        return result;
    }

    function pasteEaseSide(prop, index, incoming, side) {
        var current = incoming ? prop.keyOutTemporalEase(index) : prop.keyInTemporalEase(index);
        if (side.length !== 1 && side.length !== current.length) throw new Error("来源与目标缓动维度不一致。");
        unlockTemporal(prop, index);
        disableRoving(prop, index);
        if (incoming) prop.setInterpolationTypeAtKey(index, KeyframeInterpolationType.BEZIER, prop.keyOutInterpolationType(index));
        else prop.setInterpolationTypeAtKey(index, prop.keyInInterpolationType(index), KeyframeInterpolationType.BEZIER);
        if (incoming) prop.setTemporalEaseAtKey(index, nativeEaseObjects(side, current.length), current);
        else prop.setTemporalEaseAtKey(index, current, nativeEaseObjects(side, current.length));
    }

    function easeCopyPaste(payload) {
        var began = false;
        previewActive = false;
        try {
            var validation = { reason: "" };
            if (!payload || !/^(ease|value)$/.test(payload.kind)) return fail("EaseCopy 缓冲区为空或数据无效。");
            if (!validEaseGroups(payload.groups, validation)) return fail("EaseCopy 缓冲区为空或数据无效：" + validation.reason);
            var selection = easeTargets();
            if (!selection.groups.length) return fail("请选择要粘贴的数值关键帧。", { skipped: selection.skipped });
            if (payload.groups.length !== 1 && payload.groups.length !== selection.groups.length) return fail("目标属性数量需与复制源相同，或使用单属性来源。");
            for (var i = 0; i < selection.groups.length; i++) {
                var target = selection.groups[i];
                var sourceGroup = payload.groups[payload.groups.length === 1 ? 0 : i];
                var sourceCount = sourceGroup.keys.length;
                if (target.keys.length % sourceCount) return fail("目标关键帧数量需为 " + sourceCount + " 个或其整数倍。", { property: target.name });
                if (payload.kind === "value") {
                    for (var v = 0; v < sourceGroup.keys.length; v++) {
                        var sourceValue = sourceGroup.keys[v].value;
                        if (valueKind(sourceValue, sourceValue) !== target.kind || (sourceValue instanceof Array && sourceValue.length !== target.keys[0].value.length)) return fail("来源与目标数值维度不一致：" + target.name);
                    }
                } else {
                    for (v = 0; v < sourceGroup.keys.length; v++) {
                        var targetIndex = target.keys[v % target.keys.length].index;
                        var inDimensions = target.property.keyInTemporalEase(targetIndex).length;
                        var outDimensions = target.property.keyOutTemporalEase(targetIndex).length;
                        if ((sourceGroup.keys[v].inEase.length !== 1 && sourceGroup.keys[v].inEase.length !== inDimensions) || (sourceGroup.keys[v].outEase.length !== 1 && sourceGroup.keys[v].outEase.length !== outDimensions)) return fail("来源与目标缓动维度不一致：" + target.name);
                    }
                }
            }
            app.beginUndoGroup("Velo AE — EaseCopy " + payload.kind);
            began = true;
            var changed = 0, protectedCount = 0;
            for (i = 0; i < selection.groups.length; i++) {
                target = selection.groups[i];
                var prop = target.property;
                var source = payload.groups[payload.groups.length === 1 ? 0 : i].keys;
                var targets = target.keys;
                var protectedKeys = {};
                if (payload.preserve) {
                    for (var p = 0; p < targets.length; p++) {
                        if (passthrough(prop, targets[p].index)) { protectedKeys[targets[p].index] = true; protectedCount++; }
                    }
                }
                if (payload.kind === "value") {
                    var originalEases = [];
                    for (v = 0; v < targets.length; v++) {
                        originalEases.push({ inEase: prop.keyInTemporalEase(targets[v].index), outEase: prop.keyOutTemporalEase(targets[v].index) });
                    }
                    for (v = 0; v < targets.length; v++) {
                        if (protectedKeys[targets[v].index]) continue;
                        prop.setValueAtKey(targets[v].index, limitValue(prop, source[v % source.length].value));
                        changed++;
                    }
                    for (v = 0; v < targets.length; v++) {
                        if (protectedKeys[targets[v].index]) continue;
                        unlockTemporal(prop, targets[v].index);
                        prop.setTemporalEaseAtKey(targets[v].index, originalEases[v].inEase, originalEases[v].outEase);
                    }
                } else if (targets.length === 1) {
                    if (!protectedKeys[targets[0].index]) {
                        pasteEaseSide(prop, targets[0].index, true, source[0].inEase);
                        pasteEaseSide(prop, targets[0].index, false, source[0].outEase);
                        changed += 2;
                    }
                } else {
                    for (var s = 0; s < targets.length - 1; s++) {
                        if (protectedKeys[targets[s].index] || protectedKeys[targets[s + 1].index]) continue;
                        pasteEaseSide(prop, targets[s].index, false, source[s % source.length].outEase);
                        pasteEaseSide(prop, targets[s + 1].index, true, source[(s + 1) % source.length].inEase);
                        changed += 2;
                    }
                }
            }
            app.endUndoGroup();
            began = false;
            return ok({ changed: changed, protectedCount: protectedCount, propertyCount: selection.groups.length, skipped: selection.skipped });
        } catch (error) {
            if (began) { try { app.endUndoGroup(); } catch (endError) {} }
            return fail("EaseCopy 写入失败：" + error + "。请检查状态，必要时执行一次撤销。", { line: error.line || 0 });
        }
    }

    function exportPresetFile(payload) {
        var file = null, opened = false;
        try {
            if (typeof payload !== "string" || payload.length < 2 || payload.length > 2000000) return fail("预设配置为空或过大。");
            var data = parseJson(payload);
            if (!data || data.format !== "velo-presets" || data.version !== 2 || !(data.presets instanceof Array)) return fail("预设配置格式无效。");
            file = File.saveDialog("导出 Velo 曲线预设 / Export Velo presets", "*.json");
            if (!file) return ok({ cancelled: true });
            if (!/\.json$/i.test(file.name)) file = new File(file.fsName + ".json");
            file.encoding = "UTF-8";
            if (!file.open("w")) return fail("无法打开所选文件进行写入。");
            opened = true;
            var written = file.write(payload);
            file.close();
            opened = false;
            if (!written) return fail("无法写入所选预设文件。");
            return ok({ cancelled: false, path: file.fsName });
        } catch (error) {
            if (file && opened) { try { file.close(); } catch (closeError) {} }
            return fail("导出预设失败：" + error, { line: error.line || 0 });
        }
    }

    function clearBaked() {
        var began = false;
        previewActive = false;
        try {
            var comp = activeComp();
            var selected = comp.selectedProperties;
            var targets = [], skipped = [];
            var i, j;
            for (i = 0; i < selected.length; i++) {
                var raw = selected[i];
                if (!(raw instanceof Property) || !raw.selectedKeys || raw.selectedKeys.length < 2) continue;
                if (isLayerLocked(raw)) {
                    skipped.push({ property: raw.name, reason: "图层已锁定，已跳过写入；请先解锁图层 / Layer is locked; skipped. Unlock the layer first." });
                    continue;
                }
                var prop = wrapProperty(raw);
                var keys = sortedSelectedKeys(prop);
                if (keys.length < 2) continue;
                var anchorTimes = [];
                for (j = 0; j < keys.length; j++) {
                    if (keyLabel(prop, keys[j]) !== AUX_LABEL) anchorTimes.push(prop.keyTime(keys[j]));
                }
                if (anchorTimes.length < 2) {
                    skipped.push({ property: prop.name, reason: "需要至少两个选中的非辅助关键帧作为端点 / Need at least two selected non-auxiliary keys as endpoints." });
                    continue;
                }
                targets.push({ property: prop, name: prop.name, anchorTimes: anchorTimes, selectTimes: anchorTimes.slice(0) });
            }
            if (!targets.length) return ok({ removed: 0, propertyCount: 0, skipped: skipped });
            app.beginUndoGroup("Velo AE — Clear Baked");
            began = true;
            var removed = 0;
            for (i = 0; i < targets.length; i++) {
                var target = targets[i];
                var p = target.property;
                var foreign = 0;
                for (var a = target.anchorTimes.length - 2; a >= 0; a--) {
                    var ka = keyAt(p, target.anchorTimes[a]), kb = keyAt(p, target.anchorTimes[a + 1]), k;
                    for (k = kb - 1; k > ka; k--) {
                        if (keyLabel(p, k) === AUX_LABEL) {
                            p.removeKey(k);
                            removed++;
                        } else {
                            foreign++;
                        }
                    }
                }
                if (foreign) {
                    skipped.push({ property: target.name, reason: "保留了 " + foreign + " 个未选中的普通关键帧（仅删除 Velo 辅助关键帧） / Kept " + foreign + " unselected non-auxiliary key(s)." });
                }
            }
            reselectTargets(targets);
            app.endUndoGroup();
            began = false;
            return ok({ removed: removed, propertyCount: targets.length, skipped: skipped });
        } catch (error) {
            if (began) { try { app.endUndoGroup(); } catch (endError) {} }
            return fail("清理烘焙关键帧失败：" + error + "。请检查状态，必要时执行一次撤销。 / Clear baked keys failed: " + error, { line: error.line || 0 });
        }
    }

    function validHandlePair(pair) {
        return pair instanceof Array && pair.length === 2 && numeric(pair[0]) && numeric(pair[1]);
    }

    function validPhysicsPayload(payload) {
        if (!payload || typeof payload !== "object") return "物理曲线参数为空 / Physics payload is empty.";
        if (!numeric(payload.dtFrames) || payload.dtFrames < 2) return "物理曲线帧长需不小于 2 帧 / dtFrames must be a finite number >= 2.";
        var plan = payload.plan;
        if (!plan || typeof plan !== "object") return "物理曲线计划无效 / Physics plan is missing.";
        if (!(plan.keys instanceof Array) || plan.keys.length > 64) return "物理关键帧需为不超过 64 个的数组 / Physics keys must be an array of at most 64 items.";
        if (!validHandlePair(plan.start) || !validHandlePair(plan.end)) return "物理曲线端点手柄无效 / Physics start/end handles must be finite [dx, dy] pairs.";
        var previous = 0;
        for (var i = 0; i < plan.keys.length; i++) {
            var key = plan.keys[i];
            if (!key || typeof key !== "object") return "物理关键帧格式无效 / Physics key #" + i + " is invalid.";
            if (!numeric(key.t) || !numeric(key.v)) return "物理关键帧包含非有限数值 / Physics key #" + i + " has non-finite t or v.";
            if (!(key.t > 0 && key.t < payload.dtFrames)) return "物理关键帧时间需位于 (0, dtFrames) 内 / Physics key #" + i + " t must lie inside (0, dtFrames).";
            if (i > 0 && !(key.t > previous)) return "物理关键帧时间必须严格递增 / Physics key times must be strictly increasing.";
            if (!validHandlePair(key.hl) || !validHandlePair(key.hr)) return "物理关键帧手柄无效 / Physics key #" + i + " handles must be finite [dx, dy] pairs.";
            previous = key.t;
        }
        if (plan.endValue !== undefined && !numeric(plan.endValue)) return "物理曲线终值无效 / Physics plan endValue must be finite.";
        return null;
    }

    function physicsTargets() {
        var comp = activeComp();
        var selected = comp.selectedProperties;
        var targets = [], skipped = [], warnings = [];
        for (var i = 0; i < selected.length; i++) {
            var raw = selected[i];
            if (!(raw instanceof Property) || !raw.selectedKeys || raw.selectedKeys.length < 2) continue;
            if (isLayerLocked(raw)) {
                skipped.push({ property: raw.name, reason: "图层已锁定，已跳过写入；请先解锁图层 / Layer is locked; skipped. Unlock the layer first." });
                continue;
            }
            var prop = wrapProperty(raw);
            var keys = sortedSelectedKeys(prop);
            if (keys.length < 2) continue;
            var kind = valueKind(prop.keyValue(keys[0]), prop.keyValue(keys[keys.length - 1]));
            if (kind === "unsupported") {
                skipped.push({ property: prop.name, reason: "仅支持数值标量和等长数值数组；Shape/蒙版路径暂不写入。 / Only numeric scalars and equal-length arrays are supported." });
                continue;
            }
            var times = [], ordered = true;
            for (var j = 0; j < keys.length; j++) {
                var time = prop.keyTime(keys[j]);
                if (j > 0 && !(time > times[j - 1])) ordered = false;
                times.push(time);
            }
            if (!ordered) {
                skipped.push({ property: prop.name, reason: "所选关键帧时间顺序无效 / Selected key times are not strictly increasing." });
                continue;
            }
            if (hasActiveExpression(raw)) {
                warnings.push({ property: prop.name, code: "expressionEnabled", reason: "该属性已启用表达式，写入的关键帧可能被表达式结果覆盖 / Expression is enabled on this property; written keyframes may be overridden by the expression." });
            }
            var folded = foldAuxSpans(prop, keys, times);
            targets.push({ property: prop, raw: raw, keys: keys, times: folded.endpoints, spans: folded.spans, kind: kind, name: prop.name, selectTimes: folded.endpoints.slice(0) });
        }
        return { comp: comp, targets: targets, skipped: skipped, warnings: warnings };
    }

    // Removes Velo auxiliary keys strictly between ta and tb; refuses to touch any unselected non-AUX key.
    function clearAuxBetween(prop, ta, tb) {
        var ka = keyAt(prop, ta), kb = keyAt(prop, tb), k, removed = 0;
        if (kb <= ka + 1) return { removed: 0, blocked: false };
        for (k = ka + 1; k < kb; k++) {
            if (keyLabel(prop, k) !== AUX_LABEL) return { removed: 0, blocked: true };
        }
        for (k = kb - 1; k > ka; k--) {
            prop.removeKey(k);
            removed++;
        }
        return { removed: removed, blocked: false };
    }

    // va/vb are the WHOLE-SPAN endpoint values: plan handles are expressed in fractions of the whole-span
    // value change, so using a sub-segment delta here would rescale every key after the first one.
    function physicsEases(prop, va, vb, dvNorm, segSec, easeCount, slopePerSec, influence, unit) {
        var dimensions = typeof va === "number" ? 1 : va.length, out = [], i, delta;
        if (isOri(prop)) {
            // Orientation speed is unitless (1 = pace of a linear segment over its normalized value change).
            var pace = Math.abs(dvNorm) > 0.000001 ? segSec / Math.abs(dvNorm) : 0;
            return [new KeyframeEase(Math.abs(slopePerSec) * pace, influence)];
        }
        if (easeCount < 1 || easeCount > dimensions) throw new Error("AE 返回的缓动组数与数值维度不兼容。");
        if (dimensions > 1 && easeCount === 1) {
            // Unified single-group ease (spatial Position, Color): whole-span chord magnitude.
            return [new KeyframeEase(Math.abs(slopePerSec) * dist(va, vb) * unit, influence)];
        }
        for (i = 0; i < dimensions; i++) {
            delta = (typeof va === "number" ? vb - va : vb[i] - va[i]) * unit;
            out.push(new KeyframeEase(slopePerSec * delta, influence));
        }
        return out;
    }

    // planFrames is the plan's own frame base (key.t range); spanFrames is this span's real length in
    // comp frames. Keeping them separate makes speeds and influences independent of a stale dtFrames.
    function applyPhysicsSpan(target, ta, tb, plan, planFrames, spanFrames, fps) {
        var prop = target.property;
        var spanSec = tb - ta;
        if (!(spanSec > 0)) return { skipped: "区段时间范围无效 / Invalid segment time range." };
        if (!(planFrames > 0) || !(spanFrames > 0)) return { skipped: "区段帧长无效 / Invalid segment frame span." };
        var frameScale = spanFrames / planFrames;
        var nodes = [{ t: 0, v: 0, hl: null, hr: plan.start, aux: false }];
        var i, key, minGap = planFrames;
        for (i = 0; i < plan.keys.length; i++) {
            key = plan.keys[i];
            nodes.push({ t: key.t, v: key.v, hl: key.hl, hr: key.hr, aux: true });
        }
        // Yoyo plans carry endValue = 0 (return to start); everything else ends at the target value (1).
        var planEndValue = numeric(plan.endValue) ? plan.endValue : 1;
        nodes.push({ t: planFrames, v: planEndValue, hl: plan.end, hr: null, aux: false });
        for (i = 0; i < nodes.length - 1; i++) minGap = Math.min(minGap, nodes[i + 1].t - nodes[i].t);
        if (minGap * frameScale / fps < 0.0002) return { skipped: "区段过短，无法容纳物理关键帧 / Segment is too short to hold physics keys." };

        var cleared = clearAuxBetween(prop, ta, tb);
        if (cleared.blocked) {
            return { skipped: "选区端点之间存在未选中的普通关键帧，已跳过且未删除任何关键帧 / An unselected non-auxiliary key blocks the span; skipped without deleting." };
        }

        var ka = keyAt(prop, ta), kb = keyAt(prop, tb);
        var va = prop.keyValue(ka), vb = prop.keyValue(kb);
        var nodeKeys = [], created = 0, time, index;
        for (i = 0; i < nodes.length; i++) {
            time = i === 0 ? ta : (i === nodes.length - 1 ? tb : ta + nodes[i].t / planFrames * spanSec);
            if (nodes[i].aux) {
                prop.setValueAtTime(time, limitValue(prop, lerp(va, vb, nodes[i].v)));
                target.selectTimes.push(time);
                created++;
            } else if (i === nodes.length - 1 && Math.abs(planEndValue - 1) > 0.000001) {
                // Yoyo: move the span's end key back to the start value inside the same undo group.
                prop.setValueAtTime(time, limitValue(prop, lerp(va, vb, planEndValue)));
            }
            nodeKeys.push(keyAt(prop, time));
        }
        for (i = 0; i < nodeKeys.length; i++) {
            flattenSpatialKey(prop, nodeKeys[i], i === 0, i === nodeKeys.length - 1);
        }
        var unit = speedUnit(prop);
        // A linear wheel plan (0 interior keys) must write true LINEAR interpolation, not a
        // zero-speed 0.1%-influence Bezier approximation; AE also rejects ease writes on LINEAR sides.
        var linearPlan = plan.linear === true || plan.mode === "linear";
        for (i = 0; i < nodes.length; i++) {
            index = nodeKeys[i];
            var inEases = prop.keyInTemporalEase(index), outEases = prop.keyOutTemporalEase(index);
            var nextIn = inEases, nextOut = outEases;
            var inType = prop.keyInInterpolationType(index), outType = prop.keyOutInterpolationType(index);
            var segFrames, ax, influence, slope;
            if (linearPlan) {
                unlockTemporal(prop, index);
                disableRoving(prop, index);
                prop.setInterpolationTypeAtKey(
                    index,
                    i > 0 ? KeyframeInterpolationType.LINEAR : inType,
                    i < nodes.length - 1 ? KeyframeInterpolationType.LINEAR : outType
                );
                if (nodes[i].aux) setAuxLabel(prop, index);
                continue;
            }
            if (i > 0) {
                segFrames = (nodes[i].t - nodes[i - 1].t) * frameScale;
                ax = Math.max(Math.abs(nodes[i].hl[0]) * frameScale, 0.001 * segFrames);
                influence = clamp(ax / segFrames * 100, 0.1, 100);
                // Incoming handles have negative dx: tangent slope arriving at the key is dy / (-ax),
                // in normalized value per comp second because ax and segFrames are both in comp frames.
                slope = nodes[i].hl[1] / (-ax) * fps;
                nextIn = physicsEases(prop, va, vb, nodes[i].v - nodes[i - 1].v, segFrames / fps, inEases.length, slope, influence, unit);
                inType = KeyframeInterpolationType.BEZIER;
            }
            if (i < nodes.length - 1) {
                segFrames = (nodes[i + 1].t - nodes[i].t) * frameScale;
                ax = Math.max(Math.abs(nodes[i].hr[0]) * frameScale, 0.001 * segFrames);
                influence = clamp(ax / segFrames * 100, 0.1, 100);
                slope = nodes[i].hr[1] / ax * fps;
                nextOut = physicsEases(prop, va, vb, nodes[i + 1].v - nodes[i].v, segFrames / fps, outEases.length, slope, influence, unit);
                outType = KeyframeInterpolationType.BEZIER;
            }
            unlockTemporal(prop, index);
            disableRoving(prop, index);
            prop.setInterpolationTypeAtKey(index, inType, outType);
            prop.setTemporalEaseAtKey(index, nextIn, nextOut);
            // Aux keys stay selected so a follow-up baked/multi apply still sees a contiguous selection;
            // foldAuxSpans() is what keeps repeat applies from treating aux pairs as new spans.
            if (nodes[i].aux) setAuxLabel(prop, index);
        }
        target.selectTimes.push(ta);
        target.selectTimes.push(tb);
        return { created: created, removed: cleared.removed };
    }

    function applyPhysics(payload, preview) {
        var began = false;
        if (!preview) previewActive = false;
        try {
            var invalid = validPhysicsPayload(payload);
            if (invalid) return fail(invalid);
            var selection = physicsTargets();
            if (!selection.targets.length) {
                return fail(selection.skipped.length
                    ? "没有可写入的数值关键帧：" + selection.skipped[0].reason + " / No writable numeric keyframes."
                    : "请在一个或多个数值属性上选择至少两个关键帧 / Select at least two keyframes on one or more numeric properties.", {
                    skipped: selection.skipped,
                    warnings: selection.warnings
                });
            }
            var frameDuration = selection.comp.frameDuration;
            if (!(frameDuration > 0)) return fail("合成帧速率无效 / Invalid composition frame duration.");
            var fps = 1 / frameDuration;
            var planFrames = payload.dtFrames;
            var skipped = selection.skipped.slice(0);
            var createdKeys = 0, removedKeys = 0, propertyCount = 0, segmentCount = 0, writeErrors = 0, lastError = "";
            app.beginUndoGroup(preview ? PREVIEW_UNDO : "Velo AE — Apply Physics");
            began = true;
            for (var i = 0; i < selection.targets.length; i++) {
                var target = selection.targets[i];
                var done = 0;
                try {
                    for (var j = 0; j < target.spans.length; j++) {
                        var ta = target.spans[j][0], tb = target.spans[j][1];
                        var result = applyPhysicsSpan(target, ta, tb, payload.plan, planFrames, (tb - ta) * fps, fps);
                        if (result.skipped) {
                            skipped.push({ property: target.name, reason: result.skipped });
                            continue;
                        }
                        createdKeys += result.created;
                        removedKeys += result.removed;
                        segmentCount++;
                        done++;
                    }
                } catch (propError) {
                    writeErrors++;
                    lastError = String(propError);
                    skipped.push({ property: target.name, reason: "物理曲线属性写入失败，已跳过：" + propError + " / Physics write failed on property; skipped: " + propError });
                }
                if (done) propertyCount++;
            }
            reselectTargets(selection.targets);
            app.endUndoGroup();
            began = false;
            if (segmentCount === 0 && writeErrors > 0) {
                return fail("物理曲线写入失败：" + lastError + "。请在 AE 中检查状态，必要时执行一次撤销。 / Apply physics failed: " + lastError, {
                    skipped: skipped,
                    warnings: selection.warnings,
                    propertyCount: 0,
                    segmentCount: 0,
                    line: 0
                });
            }
            if (preview && segmentCount > 0) previewActive = true;
            return ok({
                engine: "VeloAE/" + VERSION,
                comp: selection.comp.name,
                createdKeys: createdKeys,
                removedKeys: removedKeys,
                propertyCount: propertyCount,
                segmentCount: segmentCount,
                skipped: skipped,
                warnings: selection.warnings,
                message: "已写入 " + segmentCount + " 段物理曲线（新增 " + createdKeys + " 个辅助关键帧）；可用一次撤销恢复。"
            });
        } catch (error) {
            if (began) { try { app.endUndoGroup(); } catch (endError) {} }
            return fail("物理曲线写入失败：" + error + "。请在 AE 中检查状态，必要时执行一次撤销。 / Apply physics failed: " + error, { line: error.line || 0 });
        }
    }

    // Live-preview entry point: accepts the same payload as apply() (mode/samples/segments/points) or
    // applyPhysics() ({ plan, dtFrames }), either as an object literal or a JSON string. Everything is
    // wrapped in a single "Velo Preview" undo group so revertPreview() can undo it in one step.
    function applyPreview(payloadJson) {
        try {
            var payload = typeof payloadJson === "string" ? parseJson(payloadJson) : payloadJson;
            if (!payload || typeof payload !== "object") return fail("预览参数无效 / Invalid preview payload.");
            if (payload.plan !== undefined || payload.dtFrames !== undefined) return applyPhysics(payload, true);
            return apply(payload, true);
        } catch (error) {
            return fail("预览写入失败：" + error + " / Preview failed: " + error, { line: error.line || 0 });
        }
    }

    function revertPreview() {
        try {
            if (!previewActive) return ok({ reverted: false });
            // After Effects ExtendScript has no app.undo(); command 16 is Edit > Undo.
            if (typeof app.executeCommand === "function") {
                app.executeCommand(16);
            } else if (typeof app.undo === "function") {
                app.undo();
            } else {
                return fail("当前宿主不支持脚本撤销 / Undo is unavailable in this host.", { reverted: false });
            }
            previewActive = false;
            return ok({ reverted: true });
        } catch (error) {
            return fail("撤销预览失败：" + error + " / Revert preview failed: " + error, { reverted: false, line: error.line || 0 });
        }
    }

    return {
        ping: ping,
        inspect: inspect,
        readCurve: readCurve,
        apply: apply,
        applyPhysics: applyPhysics,
        applyPreview: applyPreview,
        revertPreview: revertPreview,
        clearBaked: clearBaked,
        exportPresetFile: exportPresetFile,
        easeCopyCopy: easeCopyCopy,
        easeCopyPaste: easeCopyPaste,
        stringify: stringify,
        version: VERSION,
        AUX_LABEL: AUX_LABEL
    };
}());

"VeloAE host ready";
