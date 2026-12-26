(function () {
    for (var i = 1; i <= app.project.numItems; i++) {
        var comp = app.project.item(i);
        if (!(comp instanceof CompItem) || comp.name !== "Velo_CEP_Acceptance_Comp") continue;
        var prop = comp.layer("Velo_CEP_Test").property("ADBE Transform Group").property("ADBE Opacity");
        prop.setValueAtKey(1, 25);
        prop.setTemporalEaseAtKey(1, prop.keyInTemporalEase(1), [new KeyframeEase(0, 42)]);
        prop.setTemporalEaseAtKey(2, [new KeyframeEase(0, 42)], prop.keyOutTemporalEase(2));
        prop.setSelectedAtKey(1, true); prop.setSelectedAtKey(2, true);
        comp.openInViewer();
        break;
    }
}());
