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
    var report = { ok: false };
    try {
        var root = veloRepoRoot();
        outDir = veloEnsureFolder(new Folder(root + "/private/verification/ae_v001_host"));
        VeloAE = veloLoadHost(root);
        var active = app.project.activeItem;
        report.activeItem = active ? active.name : "";
        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
            if (app.project.item(i).name === "Velo_CEP_Acceptance_Comp") { comp = app.project.item(i); break; }
        }
        if (!comp) throw new Error("CEP acceptance composition is missing");
        var prop = comp.layer("Velo_CEP_Test").property("ADBE Transform Group").property("ADBE Opacity");
        report.comp = comp.name;
        report.keys = prop.numKeys;
        report.startValue = prop.keyValue(1);
        report.endValue = prop.keyValue(2);
        report.outSpeed = prop.keyOutTemporalEase(1)[0].speed;
        report.outInfluence = prop.keyOutTemporalEase(1)[0].influence;
        report.inSpeed = prop.keyInTemporalEase(2)[0].speed;
        report.inInfluence = prop.keyInTemporalEase(2)[0].influence;
        report.interpolation = prop.keyOutInterpolationType(1);
        report.ok = comp.name === "Velo_CEP_Acceptance_Comp" && prop.numKeys === 2 && prop.keyValue(1) === 0 && prop.keyValue(2) === 100 && Math.abs(report.outSpeed) < 0.000001 && Math.abs(report.inSpeed) < 0.000001 && Math.abs(report.outInfluence - 42) < 0.001 && Math.abs(report.inInfluence - 42) < 0.001;
        if (report.ok) {
            app.executeCommand(16);
            report.undoRestored = Math.abs(prop.keyOutTemporalEase(1)[0].speed - 100) < 0.001 && prop.numKeys === 2;
        }
    } catch (error) {
        report.error = String(error);
        report.line = (error && error.line) || 0;
    } finally {
        try { veloWriteFile(outDir, "CEPResult.json", veloJson(report)); }
        catch (writeError) { $.writeln("CEPResult.json write failed: " + writeError); }
    }
}());
