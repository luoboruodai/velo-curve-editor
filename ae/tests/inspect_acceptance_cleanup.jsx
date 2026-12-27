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
    var report = { ok: false, before: [], removed: [], after: [] };
    try {
        var root = veloRepoRoot();
        outDir = veloEnsureFolder(new Folder(root + "/private/verification/ae_v001_host"));
        VeloAE = veloLoadHost(root);
        var i, item;
        for (i = 1; i <= app.project.numItems; i++) report.before.push({ index: i, name: app.project.item(i).name, type: app.project.item(i).typeName });
        for (i = app.project.numItems; i >= 1; i--) {
            item = app.project.item(i);
            if (item.name === "Velo_AE_Acceptance_Comp" || item.name === "Velo_AE_Acceptance_Temp" || item.name === "Velo_Test") {
                report.removed.push(item.name);
                item.remove();
            }
        }
        for (i = 1; i <= app.project.numItems; i++) report.after.push({ index: i, name: app.project.item(i).name, type: app.project.item(i).typeName });
        report.renderQueueItems = app.project.renderQueue.numItems;
        report.ok = true;
    } catch (error) {
        report.error = String(error);
        report.line = (error && error.line) || 0;
    } finally {
        try { veloWriteFile(outDir, "ProjectInventory.json", veloJson(report)); }
        catch (writeError) { $.writeln("ProjectInventory.json write failed: " + writeError); }
    }
}());
