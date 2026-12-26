(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var before = [], after = [], removed = [];
    var i, item;
    for (i = 1; i <= app.project.numItems; i++) before.push({ index: i, name: app.project.item(i).name, type: app.project.item(i).typeName });
    for (i = app.project.numItems; i >= 1; i--) {
        item = app.project.item(i);
        if (item.name === "Velo_AE_Acceptance_Comp" || item.name === "Velo_AE_Acceptance_Temp" || item.name === "Velo_Test") {
            removed.push(item.name);
            item.remove();
        }
    }
    for (i = 1; i <= app.project.numItems; i++) after.push({ index: i, name: app.project.item(i).name, type: app.project.item(i).typeName });
    var file = new File(root + "/private/verification/ae_v001_host/ProjectInventory.json");
    file.encoding = "UTF-8";
    file.open("w");
    file.write(VeloAE.stringify({ before: before, removed: removed, after: after, renderQueueItems: app.project.renderQueue.numItems }));
    file.close();
}());
