(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
    var comp = app.project.items.addComp("Velo_CEP_Acceptance_Comp", 64, 64, 1, 0.5, 24);
    comp.openInViewer();
    var layer = comp.layers.addSolid([0.2, 0.4, 0.7], "Velo_CEP_Test", 64, 64, 1);
    var opacity = layer.property("ADBE Transform Group").property("ADBE Opacity");
    opacity.setValueAtTime(0, 0);
    opacity.setValueAtTime(1, 100);
    opacity.setSelectedAtKey(1, true);
    opacity.setSelectedAtKey(2, true);
    var file = new File(root + "/private/verification/ae_v001_host/CEPPrepare.json");
    file.encoding = "UTF-8";
    file.open("w");
    file.write(VeloAE.stringify({ ok: true, comp: comp.name, property: opacity.name, keys: opacity.numKeys, inspect: VeloAE.inspect() }));
    file.close();
}());
