(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var report = { ok: false };
    for (var i = 1; i <= app.project.numItems; i++) {
        var comp = app.project.item(i);
        if (!(comp instanceof CompItem) || comp.name !== "Velo_CEP_Acceptance_Comp") continue;
        var prop = comp.layer("Velo_CEP_Test").property("ADBE Transform Group").property("ADBE Opacity");
        report.value = prop.keyValue(1);
        report.outSpeed = prop.keyOutTemporalEase(1)[0].speed;
        report.outInfluence = prop.keyOutTemporalEase(1)[0].influence;
        report.inSpeed = prop.keyInTemporalEase(2)[0].speed;
        report.inInfluence = prop.keyInTemporalEase(2)[0].influence;
        report.ok = true;
        break;
    }
    var file = new File(root + "/private/verification/ae_v002_host/CEPUIVerify.json");
    file.encoding = "UTF-8"; file.open("w"); file.write(VeloAE.stringify(report)); file.close();
}());
