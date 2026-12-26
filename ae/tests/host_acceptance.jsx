(function () {
    var root = "/Users/vibecoding_prj/td仿ae拉曲线插件";
    var outDir = new Folder(root + "/private/verification/ae_v001_host");
    if (!outDir.exists) outDir.create();
    var report = { started: new Date().toString(), aeVersion: app.version, tests: [], cleanup: [] };
    var comp = null;
    var folder = null;
    var testSolid = null;
    var original = app.project.activeItem;
    var renderItems = [];
    var samples = [];
    var i;

    function write(name, text) {
        var file = new File(outDir.fsName + "/" + name);
        file.encoding = "UTF-8";
        file.open("w");
        file.write(text);
        file.close();
    }
    function parse(result) {
        return eval("(" + result + ")");
    }
    function test(name, fn) {
        try {
            fn();
            report.tests.push({ name: name, ok: true });
        } catch (error) {
            report.tests.push({ name: name, ok: false, error: String(error), line: error.line || 0 });
        }
    }
    function check(condition, message) {
        if (!condition) throw new Error(message);
    }
    function pair(prop, first, last) {
        prop.setSelectedAtKey(first, true);
        prop.setSelectedAtKey(last, true);
    }
    function undoOnce() {
        app.executeCommand(16);
    }
    function smooth() {
        return { mode: "bezier", points: [0.42, 0, 0.58, 1], samples: samples };
    }
    function baked() {
        return { mode: "elastic", samples: samples };
    }
    for (i = 0; i <= 256; i++) samples.push(i / 256);

    try {
        $.evalFile(root + "/ae/VeloAE/jsx/hostscript.jsx");
        folder = app.project.items.addFolder("Velo_AE_Acceptance_Temp");
        comp = app.project.items.addComp("Velo_AE_Acceptance_Comp", 64, 64, 1, 0.5, 24);
        comp.parentFolder = folder;
        comp.openInViewer();
        var layer = comp.layers.addSolid([0.2, 0.4, 0.7], "Velo_Test", 64, 64, 1);
        testSolid = layer.source;
        var opacity = layer.property("ADBE Transform Group").property("ADBE Opacity");
        var position = layer.property("ADBE Transform Group").property("ADBE Position");
        opacity.setValueAtTime(0, 0);
        opacity.setValueAtTime(1, 100);
        position.setValueAtTime(0, [10, 20]);
        position.setValueAtTime(1, [54, 44]);

        test("host ping and inspect", function () {
            var ping = parse(VeloAE.ping());
            check(ping.ok && ping.HOSTEXISTS && ping.AEVERSION === app.version, "ping did not identify the running AE host");
            pair(opacity, 1, 2);
            var inspected = parse(VeloAE.inspect());
            check(inspected.ok && inspected.canApply && inspected.propertyCount === 1 && inspected.segmentCount === 1, "inspect did not find the scalar segment");
        });

        test("scalar Bezier uses native Temporal Ease and one undo restores it", function () {
            pair(opacity, 1, 2);
            var originalSpeed = opacity.keyOutTemporalEase(1)[0].speed;
            var applied = parse(VeloAE.apply(smooth()));
            check(applied.ok && applied.nativeSegments === 1 && applied.bakedSegments === 0 && applied.createdKeys === 0, "unexpected native apply result: " + VeloAE.stringify(applied));
            check(opacity.numKeys === 2 && opacity.keyOutInterpolationType(1) === KeyframeInterpolationType.BEZIER, "native Bezier changed key count or interpolation");
            check(Math.abs(opacity.keyOutTemporalEase(1)[0].speed) < 0.000001, "smooth native ease did not reach zero speed");
            undoOnce();
            check(opacity.numKeys === 2 && opacity.keyValue(1) === 0 && opacity.keyValue(2) === 100, "undo did not restore scalar values");
            check(Math.abs(opacity.keyOutTemporalEase(1)[0].speed - originalSpeed) < 0.0001, "one undo did not restore the original Temporal Ease");
        });

        test("multi-property baked array write and one-group undo", function () {
            pair(opacity, 1, 2);
            pair(position, 1, 2);
            var applied = parse(VeloAE.apply(baked()));
            check(applied.ok && applied.propertyCount === 2 && applied.bakedSegments === 2 && applied.createdKeys > 0, "unexpected multi-property result: " + VeloAE.stringify(applied));
            check(opacity.numKeys > 2 && position.numKeys > 2, "Elastic did not bake both scalar and array properties: " + VeloAE.stringify(applied));
            check(position.keyValue(1)[0] === 10 && position.keyValue(position.numKeys)[1] === 44, "array endpoints changed");
            undoOnce();
            check(opacity.numKeys === 2 && position.numKeys === 2, "one undo did not restore both key counts");
            check(position.keyValue(1)[0] === 10 && position.keyValue(2)[0] === 54 && opacity.keyValue(2) === 100, "one undo did not restore all original values");
        });

        test("no selected keys and non-contiguous selection are rejected without writes", function () {
            layer.selected = false;
            var none = parse(VeloAE.apply(smooth()));
            check(!none.ok && opacity.numKeys === 2 && position.numKeys === 2, "empty selection was not rejected safely");
            opacity.setValueAtTime(0.5, 50);
            pair(opacity, 1, 3);
            var skipped = parse(VeloAE.apply(smooth()));
            check(!skipped.ok && opacity.numKeys === 3, "non-contiguous selection was not rejected safely");
            opacity.removeKey(2);
        });

        test("shape path is rejected with an explicit reason", function () {
            var mask = comp.layer("Velo_Test").property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
            var path = mask.property("ADBE Mask Shape");
            var shape = new Shape();
            shape.vertices = [[0, 0], [20, 0], [20, 20]];
            shape.closed = true;
            path.setValueAtTime(0, shape);
            path.setValueAtTime(1, shape);
            pair(path, 1, 2);
            var result = parse(VeloAE.apply(smooth()));
            check(!result.ok && result.skipped.length > 0 && path.numKeys === 2, "unsupported Shape path was not rejected explicitly");
        });

        test("invalid payloads do not write", function () {
            pair(opacity, 1, 2);
            var result = parse(VeloAE.apply({ mode: "bezier", points: [-1, 0, 0.5, 1], samples: samples }));
            check(!result.ok && opacity.numKeys === 2, "out-of-range Bezier handles were accepted");
            result = parse(VeloAE.apply({ mode: "elastic", samples: [0, 0.5] }));
            check(!result.ok && opacity.numKeys === 2, "invalid samples were accepted");
        });

        test("small composition renders to a non-empty movie", function () {
            pair(opacity, 1, 2);
            pair(position, 1, 2);
            var applied = parse(VeloAE.apply(baked()));
            check(applied.ok, "could not prepare the render composition");
            var temporary = new File("/tmp/velo_ae_acceptance.mp4");
            var output = new File(outDir.fsName + "/Acceptance.mp4");
            if (temporary.exists) temporary.remove();
            if (output.exists) output.remove();
            var before = app.project.renderQueue.numItems;
            var item = app.project.renderQueue.items.add(comp);
            renderItems.push(item);
            report.outputTemplates = item.outputModule(1).templates;
            item.outputModule(1).file = temporary;
            app.project.renderQueue.render();
            check(temporary.exists && temporary.length > 1000, "render did not produce a non-empty movie");
            check(temporary.copy(output.fsName), "could not copy the rendered movie into the verification directory");
            temporary.remove();
            check(output.exists && output.length > 1000, "verification movie copy is missing or empty");
            report.render = { path: output.fsName, bytes: output.length, width: comp.width, height: comp.height, duration: comp.duration, frameRate: comp.frameRate, previousQueueItems: before };
        });
    } catch (error) {
        report.fatal = { error: String(error), line: error.line || 0 };
    } finally {
        try {
            for (i = app.project.renderQueue.numItems; i >= 1; i--) {
                var queued = app.project.renderQueue.item(i);
                for (var j = 0; j < renderItems.length; j++) {
                    if (queued === renderItems[j]) { queued.remove(); report.cleanup.push("removed acceptance render queue item " + i); break; }
                }
            }
        } catch (error) { report.cleanup.push("render queue cleanup: " + error); }
        try { if (comp) { comp.remove(); report.cleanup.push("removed acceptance composition"); } } catch (error) { report.cleanup.push("composition cleanup: " + error); }
        try { if (testSolid) { testSolid.remove(); report.cleanup.push("removed acceptance solid source"); } } catch (error) { report.cleanup.push("solid cleanup: " + error); }
        try { if (folder) { folder.remove(); report.cleanup.push("removed acceptance folder"); } } catch (error) { report.cleanup.push("folder cleanup: " + error); }
        try { if (original && original.parentFolder) original.openInViewer(); } catch (error) { report.cleanup.push("original viewer restore: " + error); }
        report.remainingProjectItems = app.project.numItems;
        report.finished = new Date().toString();
        write("Acceptance.json", VeloAE.stringify(report));
        write("Cleanup.log", report.cleanup.join("\n"));
    }
}());
