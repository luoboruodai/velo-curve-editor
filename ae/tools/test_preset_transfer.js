#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../VeloAE/js/curve-model.js');

const source = fs.readFileSync(path.join(__dirname, '../VeloAE/js/main.js'), 'utf8');
function declaration(name) {
  const start = source.indexOf(`  function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const end = source.indexOf('\n  function ', start + 2);
  assert.ok(end > start, `${name} has a complete declaration`);
  return source.slice(start, end);
}
function translatedError(key, params) {
  const error = new Error(key);
  error.translation = { key, params: params || {} };
  return error;
}
const transfer = new Function('model', 'translatedError', `
  ${declaration('orderedPresetIds')}
  ${declaration('presetExportData')}
  ${declaration('allocateImportedId')}
  ${declaration('parsePresetImport')}
  return { orderedPresetIds, presetExportData, parsePresetImport };
`)(model, translatedError);

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
  console.log(`ok ${checks} - ${message}`);
}
function ids(used, index) {
  return `preset_user_${index}`;
}
function user(id, label = id) {
  return { id, label, state: model.serializable({ x1: 0.2, y1: 0.3, x2: 0.7, y2: 0.9 }) };
}
function rejects(data, existing, key = 'error.invalidPresetFile') {
  const before = JSON.stringify(existing);
  assert.throws(() => transfer.parsePresetImport(data, existing, ids), error => error.translation && error.translation.key === key);
  check(JSON.stringify(existing) === before, `rejected input leaves existing presets untouched: ${key}`);
}

const originalUser = user('preset_user_original', '原始 Name 프리셋');
const exported = transfer.presetExportData([originalUser], ['slow', 'slow'], ['quad_out', 'slow', 'quad_out', 'preset_user_original']);
check(exported.format === 'velo-presets' && exported.version === 2, 'export uses the complete version 2 envelope');
check(exported.presets.length === 23, 'export contains all 22 built-ins and one user preset');
check(Object.keys(model.PRESETS).every(id => exported.presets.some(entry => entry.id === id)), 'every built-in stable ID is present');
check(exported.presets.filter(entry => entry.id === 'slow').length === 1, 'built-ins are not duplicated as user presets');
check(exported.presets.find(entry => entry.id === 'linear').label === model.PRESETS.linear.label, 'built-in labels retain their original model text');
check(exported.presets.at(-1).label === originalUser.label && exported.presets.at(-1).state === originalUser.state, 'user names and state objects are exported verbatim');
check(exported.presets.filter(entry => model.PRESETS[entry.id]).every(entry => JSON.stringify(entry.state) === JSON.stringify(model.serializable(model.presetState(entry.id)))), 'built-in states come from canonical preset definitions');
check(JSON.stringify(exported.hiddenPresets) === JSON.stringify(['slow']), 'hidden built-ins are retained and deduplicated');
check(exported.presetOrder[0] === 'quad_out' && exported.presetOrder[1] === 'slow', 'custom order leads the exported order');
check(exported.presetOrder.filter(id => id === 'quad_out').length === 1, 'export order is deduplicated');
check(exported.presetOrder.length === 23 && exported.presetOrder.includes('elastic_out') && exported.presetOrder.includes('bounce_inout'), 'export order includes omitted built-ins and all current IDs');
check(exported.presetOrder.indexOf('preset_user_original') < exported.presetOrder.indexOf('linear'), 'a user preset keeps its explicit position instead of being forced last');

const roundTrip = transfer.parsePresetImport(JSON.parse(JSON.stringify(exported)), [], ids);
check(roundTrip.configuration === true && roundTrip.importedCount === 1, 'version 2 import restores configuration and counts only new user presets');
check(roundTrip.userPresets.length === 1 && roundTrip.userPresets[0].id === originalUser.id, 'round trip preserves a nonconflicting user ID');
check(roundTrip.userPresets[0].label === originalUser.label, 'round trip preserves Unicode user labels');
check(JSON.stringify(roundTrip.hiddenPresets) === JSON.stringify(exported.hiddenPresets), 'round trip restores hidden built-ins');
check(JSON.stringify(roundTrip.presetOrder) === JSON.stringify(exported.presetOrder), 'round trip restores the full order without omissions');

const existing = [user('preset_user_original', 'Keep existing'), user('preset_user_keep', 'Keep second')];
const existingBefore = JSON.stringify(existing);
const conflict = transfer.parsePresetImport(JSON.parse(JSON.stringify(exported)), existing, ids);
check(conflict.userPresets.length === 3 && conflict.userPresets[0].label === 'Keep existing' && conflict.userPresets[1].label === 'Keep second', 'an importing backup never overwrites existing user presets');
check(conflict.userPresets[2].id === 'preset_user_22' && conflict.userPresets[2].label === originalUser.label, 'a conflicting user ID is deterministically remapped');
check(conflict.presetOrder.includes('preset_user_original') && conflict.presetOrder.includes('preset_user_22'), 'order retains both the existing and remapped IDs');
check(JSON.stringify(existing) === existingBefore, 'the import parser does not mutate existing user data');

const legacyState = model.serializable({ mode: 'elastic', direction: 'inout', frequency: 3 });
const legacy = transfer.parsePresetImport([
  { name: 'TD 原始', curve: legacyState },
  { label: 'AE original', state: legacyState }
], existing, ids);
check(legacy.configuration === false && legacy.importedCount === 2, 'legacy arrays continue to import without replacing configuration');
check(legacy.userPresets.length === 4 && legacy.userPresets[2].id === 'preset_user_0' && legacy.userPresets[3].id === 'preset_user_1', 'legacy imports receive fresh IDs');
check(legacy.userPresets[2].label === 'TD 原始' && legacy.userPresets[3].label === 'AE original', 'legacy name/curve and label/state forms are both accepted');
check(legacy.hiddenPresets === undefined && legacy.presetOrder === undefined, 'legacy import does not replace hidden state or order');
const legacyObject = transfer.parsePresetImport({ format: 'velo-presets', version: 1, presets: [{ label: 'v1', state: legacyState }] }, [], ids);
check(legacyObject.configuration === false && legacyObject.userPresets.length === 1, 'the version 1 object envelope remains compatible');

rejects(null, existing);
rejects({ format: 'velo-presets', version: 3, presets: [] }, existing);
rejects({ format: 'velo-presets', version: 2, presets: exported.presets }, existing);
const missingBuiltin = JSON.parse(JSON.stringify(exported));
missingBuiltin.presets = missingBuiltin.presets.filter(entry => entry.id !== 'linear');
rejects(missingBuiltin, existing);
const duplicateBuiltin = JSON.parse(JSON.stringify(exported));
duplicateBuiltin.presets.push(duplicateBuiltin.presets[0]);
rejects(duplicateBuiltin, existing);
const invalidHidden = JSON.parse(JSON.stringify(exported));
invalidHidden.hiddenPresets = ['preset_user_original'];
rejects(invalidHidden, existing);
const invalidOrder = JSON.parse(JSON.stringify(exported));
invalidOrder.presetOrder = ['missing_id'];
rejects(invalidOrder, existing);
const invalidId = JSON.parse(JSON.stringify(exported));
invalidId.presets.at(-1).id = '__proto__';
invalidId.presetOrder = invalidId.presetOrder.map(id => id === 'preset_user_original' ? '__proto__' : id);
rejects(invalidId, existing);
const invalidState = JSON.parse(JSON.stringify(exported));
invalidState.presets.at(-1).state.x1 = 'not-a-number';
rejects(invalidState, existing);
const missingState = JSON.parse(JSON.stringify(exported));
delete missingState.presets.at(-1).state;
rejects(missingState, existing, 'error.presetMissing');
rejects([{ label: 'Over capacity', state: legacyState }], Array.from({ length: 32 }, (_, index) => user(`preset_user_${index}`)));

const incompleteOrder = JSON.parse(JSON.stringify(exported));
incompleteOrder.presetOrder = ['quad_out', 'preset_user_original', 'quad_out'];
const completed = transfer.parsePresetImport(incompleteOrder, [], ids);
check(completed.presetOrder.length === 23 && completed.presetOrder[0] === 'quad_out' && completed.presetOrder[1] === 'preset_user_original', 'import deduplicates order and appends omitted current IDs');
const duplicateHidden = JSON.parse(JSON.stringify(exported));
duplicateHidden.hiddenPresets = ['slow', 'slow', 'linear'];
const hiddenResult = transfer.parsePresetImport(duplicateHidden, [], ids);
check(JSON.stringify(hiddenResult.hiddenPresets) === JSON.stringify(['slow', 'linear']), 'valid duplicate hidden IDs are deduplicated');

const multiState = model.splitAt(model.presetState('sine_inout'), 0.5);
const multiUser = { id: 'preset_user_multi', label: 'Multi 原文', state: multiState };
const multiExport = transfer.presetExportData([multiUser], [], []);
const multiResult = transfer.parsePresetImport(JSON.parse(JSON.stringify(multiExport)), [], ids);
check(multiResult.userPresets[0].state.segments.length === 2 && model.validSegments(multiResult.userPresets[0].state.segments), 'multi-segment user presets survive the complete configuration round trip');
const invalidSegments = JSON.parse(JSON.stringify(multiExport));
invalidSegments.presets.at(-1).state.segments = [];
rejects(invalidSegments, existing);

const physicsState = model.serializable(model.normalize({
  mode: 'elastic', direction: 'out', elastic_gain: 0.42, frequency: 2.4,
  stiff: 0.73, settle: 0.21, heavy: 0.64, first_bounce: 0.88, sparse_keys: false
}));
check(['stiff', 'settle', 'heavy', 'first_bounce', 'sparse_keys'].every(key => Object.prototype.hasOwnProperty.call(model.DEFAULTS, key)), 'curve model defaults include the v1.3.0 physics fields');
const physicsUser = { id: 'preset_user_physics', label: 'Elastic 物理', state: physicsState };
const physicsExport = transfer.presetExportData([physicsUser], [], []);
const physicsResult = transfer.parsePresetImport(JSON.parse(JSON.stringify(physicsExport)), [], ids);
const restoredPhysics = physicsResult.userPresets[0].state;
check(Math.abs(restoredPhysics.stiff - 0.73) < 1e-12 && Math.abs(restoredPhysics.settle - 0.21) < 1e-12, 'stiffness and settle survive the preset export/import round trip');
check(Math.abs(restoredPhysics.heavy - 0.64) < 1e-12 && Math.abs(restoredPhysics.first_bounce - 0.88) < 1e-12, 'heavy and first_bounce survive the preset export/import round trip');
check(restoredPhysics.sparse_keys === false, 'sparse_keys=false survives the preset export/import round trip');
const sparseTrueUser = { id: 'preset_user_sparse', label: 'Bounce sparse', state: model.serializable(model.normalize({ mode: 'bounce', heavy: 0.3, first_bounce: 0.9, sparse_keys: true })) };
const sparseTrueResult = transfer.parsePresetImport(JSON.parse(JSON.stringify(transfer.presetExportData([sparseTrueUser], [], []))), [], ids);
check(sparseTrueResult.userPresets[0].state.sparse_keys === true, 'sparse_keys=true survives the preset export/import round trip');
for (const field of ['stiff', 'settle', 'heavy', 'first_bounce']) {
  const invalidNumber = JSON.parse(JSON.stringify(physicsExport));
  invalidNumber.presets.at(-1).state[field] = '0.5';
  rejects(invalidNumber, existing);
  const infiniteNumber = JSON.parse(JSON.stringify(physicsExport));
  infiniteNumber.presets.at(-1).state[field] = Infinity;
  rejects(infiniteNumber, existing);
}
const invalidSparse = JSON.parse(JSON.stringify(physicsExport));
invalidSparse.presets.at(-1).state.sparse_keys = 'yes';
rejects(invalidSparse, existing);
const invalidSparseNumber = JSON.parse(JSON.stringify(physicsExport));
invalidSparseNumber.presets.at(-1).state.sparse_keys = 1;
rejects(invalidSparseNumber, existing);

const defaultsSource = source.match(/const DEFAULT_SETTINGS = \{[\s\S]*?\};/);
check(Boolean(defaultsSource), 'DEFAULT_SETTINGS is extractable for settings migration tests');
const i18nStub = { normalizeLanguage: (value) => (['zh-CN', 'en', 'ja', 'ko'].includes(value) ? value : 'zh-CN') };
function loadWithStored(raw) {
  const localStorage = { getItem: (key) => (key === 'velo-ae-settings-v2' ? raw : null) };
  return new Function('model', 'localStorage', 'i18n', `${defaultsSource[0]}\n${declaration('loadSettings')}\nreturn loadSettings();`)(model, localStorage, i18nStub);
}
check(loadWithStored(null).sparse_keys === true, 'absent settings storage defaults sparse_keys to true');
check(loadWithStored(JSON.stringify({ language: 'en', compact: true })).sparse_keys === true, 'pre-v1.3.0 settings without sparse_keys migrate to true');
check(loadWithStored(JSON.stringify({ sparse_keys: false })).sparse_keys === false, 'an explicit stored sparse_keys=false is preserved');
check(loadWithStored(JSON.stringify({ sparse_keys: true })).sparse_keys === true, 'an explicit stored sparse_keys=true is preserved');
check(loadWithStored(JSON.stringify({ sparse_keys: 'false' })).sparse_keys === true, 'non-boolean stored sparse_keys falls back safely to the default');
check(loadWithStored('{broken json').sparse_keys === true, 'corrupt settings JSON still yields the sparse_keys default');
check(source.includes("localStorage.setItem('velo-ae-settings-v2', JSON.stringify(settings))") && source.includes('changeSettings({ sparse_keys: ui.sparseKeys.checked })'), 'the sparse-keys toggle persists through the debounced v2 settings store');

const hostStart = source.indexOf('  function escapeScriptText(');
const hostEnd = source.indexOf('\n  async function inspectHost(', hostStart);
check(hostStart >= 0 && hostEnd > hostStart, 'host bridge helpers and hostCall are extractable');
const hostSource = source.slice(hostStart, hostEnd);
function captureEvalScript(script) {
  const dispatched = [];
  const windowRef = {
    CSInterface: function CSInterface() {
      this.evalScript = (sourceText, callback) => {
        dispatched.push(sourceText);
        callback(JSON.stringify({ ok: true }));
      };
    }
  };
  const call = new Function('window', 'translatedError', `${hostSource}\nreturn hostCall;`)(windowRef, translatedError);
  return { dispatched, run: () => call(script) };
}
const { escapeScriptText, scriptJson } = new Function(`${declaration('escapeScriptText')}\n${declaration('scriptJson')}\nreturn { escapeScriptText, scriptJson };`)();
const separatorName = 'a\u2028b\u2029c';
check(JSON.stringify({ name: separatorName }).includes('\u2028') && JSON.stringify({ name: separatorName }).includes('\u2029'), 'raw JSON.stringify emits unescaped U+2028/U+2029 (the bug being guarded)');
const separatorPreset = { id: 'preset_user_sep', label: separatorName, state: model.serializable({ x1: 0.2, y1: 0.3, x2: 0.7, y2: 0.9 }) };
const separatorData = transfer.presetExportData([separatorPreset], [], []);
const separatorPayload = JSON.stringify(separatorData, null, 2);
const exportScript = `VeloAE.exportPresetFile(${scriptJson(separatorPayload)})`;
const applyArg = scriptJson({ plan: { keys: [] }, dtFrames: 60, name: separatorName });
check(escapeScriptText(scriptJson({ name: separatorName })) === scriptJson({ name: separatorName }), 'escaping is idempotent so scriptJson plus hostCall never double-escapes');
const rawInterpolations = source.match(/VeloAE\.[A-Za-z]+\(\$\{JSON\.stringify\(/g) || [];
check(rawInterpolations.length === 0, 'no VeloAE host call interpolates raw JSON.stringify into evalScript');

(async () => {
  const exportCapture = captureEvalScript(exportScript);
  await exportCapture.run();
  const exportDispatched = exportCapture.dispatched[0];
  check(!exportDispatched.includes('\u2028') && !exportDispatched.includes('\u2029'), 'exportPresetFile evalScript source contains no raw U+2028 or U+2029');
  const exportArg = exportDispatched.slice('VeloAE.exportPresetFile('.length, -1);
  check(JSON.parse(JSON.parse(exportArg)).presets.at(-1).label === separatorName, 'the escaped exportPresetFile argument round-trips back to the original preset name');
  const applyCapture = captureEvalScript(`VeloAE.applyPhysics(${applyArg})`);
  await applyCapture.run();
  check(!applyCapture.dispatched[0].includes('\u2028') && !applyCapture.dispatched[0].includes('\u2029'), 'applyPhysics evalScript source contains no raw U+2028 or U+2029');
  check(JSON.parse(applyArg).name === separatorName, 'JSON.parse of the escaped single-level argument round-trips to the original name');
  const unsafeCapture = captureEvalScript(`VeloAE.apply(${JSON.stringify({ name: separatorName })})`);
  await unsafeCapture.run();
  check(!unsafeCapture.dispatched[0].includes('\u2028') && !unsafeCapture.dispatched[0].includes('\u2029'), 'hostCall centrally escapes raw U+2028/U+2029 even if a caller forgets scriptJson');
  check(JSON.parse(unsafeCapture.dispatched[0].slice('VeloAE.apply('.length, -1)).name === separatorName, 'centrally escaped payloads still parse back to the original string');
  console.log(`1..${checks}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
