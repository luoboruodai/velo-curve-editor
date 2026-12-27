(function () {
    function veloRepoRoot() {
        var override = "";
        try {
            if (typeof $.global.VELO_REPO_ROOT === "string" && $.global.VELO_REPO_ROOT) {
                override = $.global.VELO_REPO_ROOT;
            }
        } catch (e1) {}
        if (!override) {
            try {
                var envRoot = $.getenv("VELO_REPO_ROOT");
                if (envRoot) override = String(envRoot);
            } catch (e2) {}
        }
        if (override) return override.replace(/[\/\\]+$/, "");
        if (!$.fileName) throw new Error("Cannot resolve repo root: $.fileName is empty (set VELO_REPO_ROOT).");
        var scriptFile = new File($.fileName);
        if (!scriptFile.parent || !scriptFile.parent.parent || !scriptFile.parent.parent.parent) {
            throw new Error("Cannot resolve repo root from $.fileName: " + $.fileName);
        }
        return scriptFile.parent.parent.parent.fsName;
    }
    function veloEnsureFolder(folder) {
        if (!folder.exists) folder.create();
        if (!folder.exists) throw new Error("Could not create directory: " + folder.fsName);
        return folder;
    }
    function veloJson(value) {
        if ($.global.VeloAE && typeof $.global.VeloAE.stringify === "function") {
            return $.global.VeloAE.stringify(value);
        }
        var i, parts, key;
        if (value === null || value === undefined) return "null";
        if (typeof value === "number") return isFinite(value) ? String(value) : "null";
        if (typeof value === "boolean") return value ? "true" : "false";
        if (typeof value === "string") {
            return "\"" + value.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"").replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t") + "\"";
        }
        if (value instanceof Array) {
            parts = [];
            for (i = 0; i < value.length; i++) parts.push(veloJson(value[i]));
            return "[" + parts.join(",") + "]";
        }
        if (typeof value === "object") {
            parts = [];
            for (key in value) {
                if (value.hasOwnProperty(key)) parts.push(veloJson(key) + ":" + veloJson(value[key]));
            }
            return "{" + parts.join(",") + "}";
        }
        return "null";
    }
    function veloWriteFile(folder, name, text) {
        var targetFolder = folder || Folder.temp;
        var file = new File(targetFolder.fsName + "/" + name);
        try {
            veloEnsureFolder(targetFolder);
            file.encoding = "UTF-8";
            if (!file.open("w")) throw new Error("open(w) failed for " + file.fsName);
            file.write(text);
            file.close();
            return file;
        } catch (primaryError) {
            try { file.close(); } catch (closeError) {}
            if (targetFolder.fsName === Folder.temp.fsName) throw primaryError;
            var fallback = new File(Folder.temp.fsName + "/" + name);
            fallback.encoding = "UTF-8";
            if (!fallback.open("w")) throw primaryError;
            fallback.write(text);
            fallback.close();
            return fallback;
        }
    }
    function veloLoadHost(root) {
        var hostFile = new File(root + "/ae/VeloAE/jsx/hostscript.jsx");
        if (!hostFile.exists) throw new Error("Missing hostscript: " + hostFile.fsName);
        hostFile.encoding = "UTF-8";
        if (!hostFile.open("r")) throw new Error("Cannot open hostscript: " + hostFile.fsName);
        var source = hostFile.read();
        hostFile.close();
        var api = eval(source + "\nVeloAE;");
        if (!api) throw new Error("hostscript.jsx did not expose VeloAE");
        $.global.VeloAE = api;
        return api;
    }

    var VeloAE = null;
    var outDir = null;
    var report = { aeVersion: app.version, tests: [], cleanup: [] };
    var comp = null, folder = null, solid = null;
    function parse(value) { return eval("(" + value + ")"); }
    function write() {
        return veloWriteFile(outDir, "EaseCopyAcceptance.json", veloJson(report));
    }
    function check(value, message) { if (!value) throw new Error(message); }
    function test(name, fn) {
        try { fn(); report.tests.push({ name: name, ok: true }); }
        catch (error) { report.tests.push({ name: name, ok: false, error: String(error), line: (error && error.line) || 0 }); }
    }
    function select(prop, indices) {
        prop.propertyGroup(2).selected = false;
        for (var i = 0; i < indices.length; i++) prop.setSelectedAtKey(indices[i], true);
    }
    function ease(prop, index, speed, influence) {
        prop.setTemporalEaseAtKey(index, [new KeyframeEase(speed, influence)], [new KeyframeEase(speed, influence)]);
    }
    try {
        var root = veloRepoRoot();
        outDir = veloEnsureFolder(new Folder(root + "/private/verification/ae_v002_host"));
        VeloAE = veloLoadHost(root);
        folder = app.project.items.addFolder("Velo_EaseCopy_Temp");
        comp = app.project.items.addComp("Velo_EaseCopy_Comp", 64, 64, 1, 2, 24);
        comp.parentFolder = folder; comp.openInViewer();
        var layer = comp.layers.addSolid([0.2, 0.4, 0.7], "Velo_EaseCopy_Test", 64, 64, 1);
        solid = layer.source;
        var opacity = layer.property("ADBE Transform Group").property("ADBE Opacity");
        var position = layer.property("ADBE Transform Group").property("ADBE Position");
        var times = [0, 0.5, 1, 1.5], values = [0, 40, 80, 100];
        for (var i = 0; i < 4; i++) opacity.setValueAtTime(times[i], values[i]);
        position.setValueAtTime(0, [10, 20]); position.setValueAtTime(1, [54, 44]);
        var copied = null;

        test("copy selected scalar keys returns values and native ease", function () {
            select(opacity, [1, 2]);
            copied = parse(VeloAE.easeCopyCopy());
            check(copied.ok && copied.groups.length === 1 && copied.groups[0].keys.length === 2, "copy did not return one two-key group");
            check(copied.groups[0].keys[1].value === 40 && copied.groups[0].keys[0].outEase.length === 1, "copied values/ease are incorrect");
            report.copied = copied;
        });

        test("ease paste preserves values and one undo restores ease", function () {
            select(opacity, [1, 2]);
            var originalSpeed = opacity.keyOutTemporalEase(1)[0].speed;
            var payload = { kind: "ease", preserve: false, groups: copied.groups };
            payload.groups[0].keys[0].outEase[0].speed = 0;
            payload.groups[0].keys[1].inEase[0].speed = 0;
            payload.groups[0].keys[0].outEase[0].influence = 42;
            payload.groups[0].keys[1].inEase[0].influence = 42;
            var result = parse(VeloAE.easeCopyPaste(payload));
            check((report.lastResult = result) && result.ok && result.changed === 2 && opacity.keyValue(2) === 40, "ease paste failed or changed values");
            report.easeAfter = { outSpeed: opacity.keyOutTemporalEase(1)[0].speed, outInfluence: opacity.keyOutTemporalEase(1)[0].influence, inSpeed: opacity.keyInTemporalEase(2)[0].speed, inInfluence: opacity.keyInTemporalEase(2)[0].influence };
            check(Math.abs(opacity.keyOutTemporalEase(1)[0].speed) < 0.000001 && Math.abs(opacity.keyInTemporalEase(2)[0].influence - 42) < 0.001, "native ease was not pasted");
            app.executeCommand(16);
            check(Math.abs(opacity.keyOutTemporalEase(1)[0].speed - originalSpeed) < 0.001, "one undo did not restore ease");
        });

        test("integer-multiple value paste preserves ease and undo restores values", function () {
            select(opacity, [1, 2, 3, 4]);
            var originalEase = opacity.keyOutTemporalEase(1)[0].speed;
            var result = parse(VeloAE.easeCopyPaste({ kind: "value", preserve: false, groups: copied.groups }));
            check((report.lastResult = result) && result.ok && result.changed === 4, "integer-multiple value paste failed");
            check(opacity.keyValue(1) === 0 && opacity.keyValue(2) === 40 && opacity.keyValue(3) === 0 && opacity.keyValue(4) === 40, "source values were not repeated");
            check(opacity.keyOutTemporalEase(1)[0].speed === originalEase, "value paste changed ease");
            app.executeCommand(16);
            check(opacity.keyValue(3) === 80 && opacity.keyValue(4) === 100, "one undo did not restore original values");
        });

        test("non-multiple target is rejected before writing", function () {
            select(opacity, [1, 2, 3]);
            var before = opacity.keyValue(3);
            var result = parse(VeloAE.easeCopyPaste({ kind: "value", preserve: false, groups: copied.groups }));
            check(!result.ok && opacity.keyValue(3) === before, "non-multiple target changed values");
        });

        test("passthrough preserves continuous key and adjacent ease", function () {
            ease(opacity, 2, 20, 33);
            select(opacity, [1, 2, 3, 4]);
            var before = opacity.keyValue(2);
            var result = parse(VeloAE.easeCopyPaste({ kind: "value", preserve: true, groups: copied.groups }));
            check(result.ok && result.protectedCount === 1 && opacity.keyValue(2) === before, "continuous key was not preserved: " + VeloAE.stringify(result));
            check(opacity.keyValue(1) === 0 && opacity.keyValue(3) === 0 && opacity.keyValue(4) === 40, "unprotected values were not pasted");
            app.executeCommand(16);
        });

        test("array values copy and paste with dimension validation", function () {
            select(position, [1, 2]);
            var arrayCopy = parse(VeloAE.easeCopyCopy());
            check(arrayCopy.ok && arrayCopy.groups[0].kind === "array", "array copy failed");
            var result = parse(VeloAE.easeCopyPaste({ kind: "value", preserve: false, groups: arrayCopy.groups }));
            check(result.ok && position.keyValue(1)[0] === 10 && position.keyValue(2)[1] === 44, "array value paste failed: " + VeloAE.stringify(result));
            var invalid = parse(VeloAE.easeCopyPaste({ kind: "value", preserve: false, groups: copied.groups }));
            check(!invalid.ok && position.keyValue(1)[0] === 10, "scalar source was accepted for an array target");
        });
    } catch (error) {
        report.fatal = { error: String(error), line: (error && error.line) || 0 };
    } finally {
        try { if (comp) { comp.remove(); report.cleanup.push("removed comp"); } } catch (error) { report.cleanup.push("comp cleanup: " + error); }
        try { if (solid) { solid.remove(); report.cleanup.push("removed solid"); } } catch (error) { report.cleanup.push("solid cleanup: " + error); }
        try { if (folder) { folder.remove(); report.cleanup.push("removed folder"); } } catch (error) { report.cleanup.push("folder cleanup: " + error); }
        try {
            report.remainingProjectItems = app.project.numItems;
            report.renderQueueItems = app.project.renderQueue.numItems;
        } catch (error) { report.cleanup.push("counts: " + error); }
        try { write(); } catch (error) { $.writeln("EaseCopyAcceptance.json write failed: " + error); }
    }
}());
