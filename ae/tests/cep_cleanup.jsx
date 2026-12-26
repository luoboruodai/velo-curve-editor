(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var original = app.project.item(1);
    if (original && original.name === "Velo_CEP_Acceptance_Comp") original = null;
    var removed = [];
    for (var i = app.project.numItems; i >= 1; i--) {
        var item = app.project.item(i);
        if (item.name === "Velo_CEP_Acceptance_Comp" || item.name === "Velo_CEP_Test") {
            removed.push(item.name);
            item.remove();
        }
    }
    if (original) original.openInViewer();
    var file = new File(root + "/private/verification/ae_v001_host/CEPCleanup.json");
    file.encoding = "UTF-8";
    file.open("w");
    file.write(VeloAE.stringify({ removed: removed, remainingProjectItems: app.project.numItems, renderQueueItems: app.project.renderQueue.numItems }));
    file.close();
}());
