(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var report = { ok: false };
    try {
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
        report.line = error.line || 0;
    }
    var file = new File(root + "/private/verification/ae_v001_host/CEPResult.json");
    file.encoding = "UTF-8";
    file.open("w");
    file.write(VeloAE.stringify(report));
    file.close();
}());
