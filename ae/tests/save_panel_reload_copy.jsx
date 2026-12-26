(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var target = new File(root + "/private/verification/ae_v002_host/PanelReload.aep");
    var result = { saved: false, target: target.fsName };
    try {
        app.project.save(target);
        result.saved = app.project.file && app.project.file.fsName === target.fsName;
        result.projectItems = app.project.numItems;
    } catch (error) { result.error = String(error); }
    var log = new File(root + "/private/verification/ae_v002_host/PanelReloadSave.json");
    log.encoding = "UTF-8";
    log.open("w");
    log.write(VeloAE.stringify(result));
    log.close();
}());
