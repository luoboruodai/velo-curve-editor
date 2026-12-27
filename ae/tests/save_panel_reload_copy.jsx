// ============================================================================
// WARNING / 危险操作警告
// This script calls app.project.save(...), which REPLACES the current After
// Effects project's file path with private/verification/ae_v002_host/PanelReload.aep.
// Any subsequent Save (Cmd+S / Ctrl+S) in AE will overwrite that verification
// copy instead of your original .aep project. Only run this on a disposable or
// isolated test project.
//
// 本脚本会调用 app.project.save(...)，将当前 After Effects 工程的文件路径改写为
// private/verification/ae_v002_host/PanelReload.aep。之后在 AE 中执行保存
// （Cmd+S / Ctrl+S）会覆盖该验证副本，而不是你的原工程文件。请仅在可丢弃的
// 隔离测试工程中运行。
//
// To proceed intentionally, change CONFIRM_SAVE below from false to true.
// 如确需执行，请将下方的 CONFIRM_SAVE 从 false 改为 true。
// ============================================================================
var CONFIRM_SAVE = false;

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
    var result = { saved: false, aborted: false };
    try {
        var root = veloRepoRoot();
        outDir = veloEnsureFolder(new Folder(root + "/private/verification/ae_v002_host"));
        var target = new File(outDir.fsName + "/PanelReload.aep");
        result.target = target.fsName;
        if (CONFIRM_SAVE !== true) {
            result.aborted = true;
            result.reason = "Aborted: app.project.save() rewrites the current project path. Set CONFIRM_SAVE = true in save_panel_reload_copy.jsx to proceed.";
        } else {
            VeloAE = veloLoadHost(root);
            app.project.save(target);
            result.saved = !!(app.project.file && app.project.file.fsName === target.fsName);
            result.projectItems = app.project.numItems;
        }
    } catch (error) {
        result.error = String(error);
        result.line = (error && error.line) || 0;
    } finally {
        try { veloWriteFile(outDir, "PanelReloadSave.json", veloJson(result)); }
        catch (writeError) { $.writeln("PanelReloadSave.json write failed: " + writeError); }
    }
}());
