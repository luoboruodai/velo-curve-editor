#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const model = require('../VeloAE/js/curve-model.js');
const source = fs.readFileSync(require('node:path').join(__dirname, '../VeloAE/js/main.js'), 'utf8');
function declaration(name) {
  const start = source.indexOf(`  function ${name}(`);
  assert(start >= 0, `${name} exists`);
  const end = source.indexOf('\n  function ', start + 2);
  assert(end > start, `${name} has a complete declaration`);
  return source.slice(start, end);
}
let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
  console.log(`ok ${checks} - ${message}`);
}
function difference(a, b) {
  return Math.max(...a.map((value, index) => Math.abs(value - b[index])));
}

const base = model.splitAt(model.splitAt(model.presetState('sine_inout'), 0.6), 0.3);
const preserved = model.removeAnchor(base, 1, true);
const before = model.sample(preserved, 1001);
const hiddenX = base.segments[0][3][0];
const near = model.splitAt(preserved, hiddenX + 0.001);
check(near.segments.length === preserved.segments.length && near.hiddenAnchors.length === 1, 'near-duplicate insertion leaves the preserved segments unchanged');
check(difference(before.values, model.sample(near, 1001).values) === 0 && difference(before.speeds, model.sample(near, 1001).speeds) === 0, 'near-duplicate insertion keeps value and speed samples exactly identical');
const allowed = model.splitAt(preserved, hiddenX + 0.003);
check(allowed.segments.length === preserved.segments.length + 1 && allowed.hiddenAnchors.length === 1, 'a sufficiently separated insertion keeps the original shape-knot identity');
check(difference(before.values, model.sample(allowed, 1001).values) < 1e-6 && difference(before.speeds, model.sample(allowed, 1001).speeds) < 1e-5, 'allowed insertion preserves the curve within the measured tolerance');

const firstSegment = base.segments[0];
const expectedStart = (() => {
  const dx = 3 * (firstSegment[1][0] - firstSegment[0][0]), dy = 3 * (firstSegment[1][1] - firstSegment[0][1]);
  return dy / dx;
})();
check(model.segmentSpeedAt(firstSegment, 0) === expectedStart, 'segment start speed uses the true right derivative');
const expectedEnd = (() => {
  const dx = 3 * (firstSegment[3][0] - firstSegment[2][0]), dy = 3 * (firstSegment[3][1] - firstSegment[2][1]);
  return dy / dx;
})();
check(model.segmentSpeedAt(firstSegment, 1) === expectedEnd, 'segment end speed uses the true left derivative');

const { toY, multiBezierPositions } = new Function('model', 'state', 'editView', `${declaration('toY')}\n${declaration('multiBezierPositions')}\nreturn { toY, multiBezierPositions };`)(model, base, 'speed');
const metrics = { left: 16, top: 16, width: 320, height: 400, valueRange: [0, 1], speedRange: [-2, 2] };
const anchors = multiBezierPositions(metrics);
check(anchors[1].incoming && anchors[1].outgoing, 'interior anchors expose both speed handles');
check(anchors[0].outgoing && anchors[anchors.length - 1].incoming, 'endpoints expose their corresponding speed handles');
const expectedOutgoingY = toY(model.clamp(model.segmentSpeedAt(base.segments[1], 0), -2, 2), [-2, 2], metrics);
check(anchors[1].outgoing[1] === expectedOutgoingY, 'speed handle Y maps the segment start derivative instead of the value control Y');
const expectedIncomingY = toY(model.clamp(model.segmentSpeedAt(base.segments[0], 1), -2, 2), [-2, 2], metrics);
check(anchors[1].incoming[1] === expectedIncomingY, 'speed handle Y maps the segment end derivative instead of the value control Y');
const findHandleBody = source.slice(source.indexOf('  function findHandle('), source.indexOf('  function updateFromPointer('));
check(!findHandleBody.includes("if (editView !== 'value') return null"), 'speed view handles participate in hit testing');
check(source.includes('handleY = anchor[1] + (pointIndex === 1 ? 1 : -1) * y * (handleX - anchor[0]) / 3'), 'speed dragging maps derivative speed back to the value handle');
check(source.includes('minimumX = pointIndex === 1 ? segment[0][0] + gap') && source.includes('maximumX = pointIndex === 2 ? segment[3][0] - gap'), 'multi-handle dragging keeps a positive time-direction margin');

const { statusHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.ready', isError: false });
check(statusHealth() === 'ready', 'ready status uses the green breathing dot');
const { statusHealth: warningHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.pointTooClose', isError: false });
check(warningHealth() === 'warning', 'near-duplicate and unsupported-mode warnings use the yellow dot');
const { statusHealth: busyHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.applying', isError: false });
check(busyHealth() === 'busy', 'host activity uses the yellow busy dot');
const { statusHealth: errorHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.invalidCurveJson', isError: true });
check(errorHealth() === 'error', 'errors use the red dot');
check(source.includes('function openMultiPointDialog') && source.includes('function switchToMultiPointValue'), 'unsupported modes open a dedicated multi-anchor dialog with a switch action');
check(source.includes('ui.statusText.textContent') && source.includes('ui.healthDot.dataset.state'), 'status text and health color update independently');
const css = fs.readFileSync(require('node:path').join(__dirname, '../VeloAE/css/style.css'), 'utf8');
check(css.includes('@keyframes health-breathe') && css.includes('.reduce-motion .health-dot { animation: none; }'), 'breathing is CSS-driven and disabled by the project reduced-motion setting');
check(css.includes('@media (prefers-reduced-motion: reduce) { .health-dot { animation: none; } }'), 'system reduced-motion also disables breathing');

const { statusHealth: physicsBusyHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.applyingPhysics', isError: false });
const { statusHealth: clearBusyHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.clearingBaked', isError: false });
const { statusHealth: fallbackHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.physicsFallbackBake', isError: false });
const { statusHealth: noBakedHealth } = new Function('currentStatus', `${declaration('statusHealth')}\nreturn { statusHealth };`)({ key: 'status.noBakedKeys', isError: false });
check(physicsBusyHealth() === 'busy' && clearBusyHealth() === 'busy', 'physics apply and clear-baked report busy health');
check(fallbackHealth() === 'warning' && noBakedHealth() === 'warning', 'bake fallback and empty clear-baked report warning health');

const span = new Function(`
  ${declaration('inspectionDurationSec')}
  ${declaration('inspectionSpanFrames')}
  ${declaration('resolvePlanFrames')}
  return { inspectionDurationSec, inspectionSpanFrames, resolvePlanFrames };
`)();
check(span.inspectionSpanFrames({ fps: 30, durationSec: 1.5 }) === 45, 'span frames multiply exact durationSec by fps');
check(span.inspectionSpanFrames({ frameDuration: 1 / 24, properties: [{ duration: 1 }, { duration: 2.5 }] }) === 60, 'span frames derive fps from frameDuration and take the longest property span');
check(span.inspectionSpanFrames({ fps: 30, startTime: 1, endTime: 3 }) === 60, 'span frames accept startTime/endTime pairs');
check(span.inspectionSpanFrames({ fps: 30, dtFrames: 48 }) === 48, 'explicit dtFrames wins over duration math');
check(span.inspectionSpanFrames({ fps: 30, canApply: true, properties: [{ name: 'Position', keys: 2, segments: 1, kind: 'array' }] }) === null, 'an fps-only inspection reports an unknown exact span');
check(span.resolvePlanFrames({ fps: 30, canApply: true }, 2) === 60, 'an fps-only inspection plans at the preview span in comp frames');
check(span.resolvePlanFrames({ frameDuration: 1 / 25 }, 1.6) === 40, 'fps derived from frameDuration also yields a fallback plan span');
check(span.resolvePlanFrames({ fps: 30, durationSec: 1 }, 2) === 30, 'an exact selection span beats the preview fallback');
check(span.resolvePlanFrames({ fps: 1 }, 0.5) === 2, 'fallback plan spans never drop below the 2-frame host minimum');
check(span.resolvePlanFrames(null, 2) === null && span.resolvePlanFrames({}, 2) === null, 'without fps the plan span stays unknown so apply falls back to baking');

const { physicsPlanState } = new Function(`${declaration('validHandlePair')}\n${declaration('physicsPlanState')}\nreturn { physicsPlanState };`)();
const realPlan = model.physicsPlan(model.presetState('elastic_out'), 60);
check(physicsPlanState(realPlan) === 'ready', 'a real VeloModel.physicsPlan output passes panel validation');
check(physicsPlanState(null) === 'empty' && physicsPlanState({ keys: [] }) === 'empty', 'missing or empty plans route to the dense-bake fallback');
check(physicsPlanState({ keys: [{ t: 5, v: 1, hl: [-1, 0], hr: [1, 0] }], start: [1, 0], end: [-1, 0] }) === 'ready', 'a well-formed minimal plan is ready');
check(physicsPlanState({ keys: [{ t: NaN, v: 1, hl: [-1, 0], hr: [1, 0] }], start: [1, 0], end: [-1, 0] }) === 'invalid', 'non-finite key times are rejected before calling AE');
check(physicsPlanState({ keys: [{ t: 5, v: 1 }], start: [1, 0], end: [-1, 0] }) === 'invalid', 'keys missing handle pairs are rejected before calling AE');
check(physicsPlanState({ keys: [{ t: 5, v: 1, hl: [-1, 0], hr: [1, 0] }, { t: 5, v: 0.5, hl: [-1, 0], hr: [1, 0] }], start: [1, 0], end: [-1, 0] }) === 'invalid', 'non-increasing key times are rejected before calling AE');
check(physicsPlanState({ keys: [{ t: 5, v: 1, hl: [-1, 0], hr: [1, 0] }], start: null, end: [-1, 0] }) === 'invalid', 'missing endpoint handles are rejected before calling AE');

const { formatDecimal2 } = new Function(`${declaration('formatDecimal2')}\nreturn { formatDecimal2 };`)();
check(formatDecimal2(0) === '0.00' && formatDecimal2(1) === '1.00' && formatDecimal2(0.5) === '0.50' && formatDecimal2(0.236) === '0.24', 'physics readouts keep a fixed two-decimal width');

function fakeMenu(width, height) {
  const props = new Map();
  return {
    hidden: true,
    offsetWidth: width,
    offsetHeight: height,
    scrollWidth: width,
    scrollHeight: height,
    style: { left: '', top: '', setProperty(name, value) { props.set(name, value); }, getPropertyValue(name) { return props.get(name) || ''; } }
  };
}
const menuWindow = { innerWidth: 360, innerHeight: 520 };
const { placeContextMenu } = new Function('model', 'window', `${declaration('placeContextMenu')}\nreturn { placeContextMenu };`)(model, menuWindow);
const normalMenu = fakeMenu(148, 64);
const normalPlacement = placeContextMenu(normalMenu, 40, 60, { width: 150, height: 90 });
check(normalMenu.hidden === false && normalPlacement.x === 40 && normalPlacement.y === 60, 'a context menu with room opens at the pointer');
check(normalPlacement.originX === 'left' && normalPlacement.originY === 'top' && normalMenu.style.getPropertyValue('--menu-origin-x') === 'left' && normalMenu.style.getPropertyValue('--menu-origin-y') === 'top', 'an unflipped menu animates from its top-left origin');
const cornerMenu = fakeMenu(148, 90);
const cornerPlacement = placeContextMenu(cornerMenu, 340, 500, { width: 150, height: 90 });
check(cornerPlacement.x === 192 && cornerPlacement.y === 410 && cornerPlacement.originX === 'right' && cornerPlacement.originY === 'bottom', 'a menu overflowing the bottom-right corner flips back across the pointer');
check(cornerMenu.style.getPropertyValue('--menu-origin-x') === 'right' && cornerMenu.style.getPropertyValue('--menu-origin-y') === 'bottom', 'a flipped menu exposes its bottom-right transform origin');
const tinyWindow = { innerWidth: 120, innerHeight: 70 };
const { placeContextMenu: placeTiny } = new Function('model', 'window', `${declaration('placeContextMenu')}\nreturn { placeContextMenu };`)(model, tinyWindow);
const tinyPlacement = placeTiny(fakeMenu(176, 132), 100, 60, { width: 188, height: 132 });
check(tinyPlacement.x === 8 && tinyPlacement.y === 8, 'a menu larger than the viewport clamps to the 8px margin');
const unmeasuredMenu = fakeMenu(0, 0);
const unmeasuredPlacement = placeContextMenu(unmeasuredMenu, 350, 510, { width: 150, height: 90 });
check(unmeasuredPlacement.x === 200 && unmeasuredPlacement.y === 420 && unmeasuredPlacement.originX === 'right' && unmeasuredPlacement.originY === 'bottom', 'fallback dimensions still flip and clamp before layout metrics exist');

const shortcutCalls = [];
const shortcutState = { modalHidden: true, colorEditor: null, multiPointOpen: false, applyDisabled: false, smoothDisabled: false };
const shortcutApi = new Function('document', 'ui', 'colorEditorRef', 'multiPointRef', 'applyHost', 'togglePreviewPlayback', 'reverseCurve', 'smoothAllCurve', `
  ${declaration('isTextEntryTarget')}
  function isModalOpen() {
    return Boolean(colorEditorRef.value || multiPointRef.value || (ui.modal && !ui.modal.hidden));
  }
  ${declaration('handleGlobalShortcut')}
  return { isTextEntryTarget, handleGlobalShortcut };
`)(
  { body: { tagName: 'BODY' }, documentElement: { tagName: 'HTML' } },
  { modal: { get hidden() { return shortcutState.modalHidden; } }, apply: { get disabled() { return shortcutState.applyDisabled; } }, smoothAll: { get disabled() { return shortcutState.smoothDisabled; } } },
  { get value() { return shortcutState.colorEditor; } },
  { get value() { return shortcutState.multiPointOpen; } },
  () => shortcutCalls.push('apply'),
  () => shortcutCalls.push('play'),
  () => shortcutCalls.push('reverse'),
  () => shortcutCalls.push('smooth')
);
const bodyTarget = { tagName: 'BODY' };
check(shortcutApi.isTextEntryTarget({ tagName: 'INPUT' }) && shortcutApi.isTextEntryTarget({ tagName: 'textarea' }) && shortcutApi.isTextEntryTarget({ tagName: 'SELECT' }) && shortcutApi.isTextEntryTarget({ tagName: 'DIV', isContentEditable: true }), 'text inputs, selects and editable nodes suppress shortcuts');
check(!shortcutApi.isTextEntryTarget(bodyTarget) && !shortcutApi.isTextEntryTarget(null), 'non-editable targets allow shortcuts');
check(shortcutApi.handleGlobalShortcut({ key: ' ', target: bodyTarget }) === true && shortcutApi.handleGlobalShortcut({ key: 'r', target: bodyTarget }) === true && shortcutApi.handleGlobalShortcut({ key: 'Enter', metaKey: true, target: bodyTarget }) === true && shortcutApi.handleGlobalShortcut({ key: 'Enter', ctrlKey: true, target: bodyTarget }) === true, 'Space, R and Cmd/Ctrl+Enter are handled from the panel body');
check(JSON.stringify(shortcutCalls) === JSON.stringify(['play', 'reverse', 'apply', 'apply']), 'handled shortcuts dispatch play/pause, reverse and apply in order');
shortcutCalls.length = 0;
check(shortcutApi.handleGlobalShortcut({ key: 'r', target: { tagName: 'INPUT' } }) === false && shortcutApi.handleGlobalShortcut({ key: ' ', target: { tagName: 'TEXTAREA' } }) === false, 'typing in inputs never triggers shortcuts');
shortcutState.modalHidden = false;
check(shortcutApi.handleGlobalShortcut({ key: 'r', target: bodyTarget }) === false, 'an open settings dialog suppresses shortcuts');
shortcutState.modalHidden = true;
shortcutState.colorEditor = { target: 'themeColor' };
check(shortcutApi.handleGlobalShortcut({ key: ' ', target: bodyTarget }) === false, 'an open color picker suppresses shortcuts');
shortcutState.colorEditor = null;
shortcutState.multiPointOpen = true;
check(shortcutApi.handleGlobalShortcut({ key: 'r', target: bodyTarget }) === false, 'an open multi-point dialog suppresses shortcuts');
shortcutState.multiPointOpen = false;
shortcutState.smoothDisabled = true;
check(shortcutApi.handleGlobalShortcut({ key: 's', target: bodyTarget }) === false, 'S is ignored when Smooth All is disabled');
shortcutState.smoothDisabled = false;
check(shortcutApi.handleGlobalShortcut({ key: 's', target: bodyTarget }) === true, 'S triggers Smooth All when available');
shortcutState.applyDisabled = true;
check(shortcutApi.handleGlobalShortcut({ key: 'Enter', ctrlKey: true, target: bodyTarget }) === false, 'Cmd/Ctrl+Enter is ignored when Apply is disabled');
check(shortcutApi.handleGlobalShortcut({ key: 'r', metaKey: true, target: bodyTarget }) === false && shortcutApi.handleGlobalShortcut({ key: 's', ctrlKey: true, target: bodyTarget }) === false && shortcutApi.handleGlobalShortcut({ key: 'R', shiftKey: true, target: bodyTarget }) === false, 'browser-reserved modified keys are left untouched');
check(JSON.stringify(shortcutCalls) === JSON.stringify(['smooth']), 'only the enabled unmodified shortcut fired');

const i18n = require('../VeloAE/js/i18n.js');
const healthFor = (status) => new Function('currentStatus', `${declaration('statusHealth')}\nreturn statusHealth();`)(status);
check(healthFor({ key: 'status.applied', isError: false, warnings: ['Expression enabled on Position'] }) === 'warning', 'host warnings on apply switch the health dot to warning');
check(healthFor({ key: 'status.appliedPhysics', isError: false, warnings: ['Layer "Text 1" is locked'] }) === 'warning', 'host warnings on applyPhysics switch the health dot to warning');
check(healthFor({ key: 'status.appliedPhysics', isError: false, warnings: [] }) === 'ready', 'an empty warnings array keeps the green ready dot');
check(healthFor({ key: 'status.applied', isError: false, warnings: 'not-an-array' }) === 'ready', 'a non-array warnings field is ignored defensively');
check(healthFor({ key: 'status.applied', isError: true, warnings: ['warn'] }) === 'error', 'errors still outrank host warnings');
check(healthFor({ key: 'status.applyingPhysics', isError: false, warnings: ['warn'] }) === 'busy', 'in-flight busy state still outranks host warnings');

const noticesApi = new Function(`${declaration('normalizeNoticeList')}\n${declaration('hostWarnings')}\n${declaration('hostNotices')}\nreturn { normalizeNoticeList, hostWarnings, hostNotices };`)();
check(JSON.stringify(noticesApi.hostWarnings({ warnings: undefined })) === '[]' && JSON.stringify(noticesApi.hostWarnings({ warnings: 'locked' })) === '[]' && JSON.stringify(noticesApi.hostWarnings(null)) === '[]', 'missing or non-array host warnings normalize to an empty list');
check(JSON.stringify(noticesApi.hostWarnings({ warnings: ['Span too short', '  ', { property: 'Opacity', reason: 'Expression enabled' }, { message: 'Locked layer' }, 7, null] })) === JSON.stringify(['Span too short', 'Opacity: Expression enabled', 'Locked layer']), 'host warnings normalize strings and property/reason objects and drop blanks');
check(JSON.stringify(noticesApi.hostNotices({ skipped: [{ property: 'Shape 1', reason: 'Locked' }] })) === JSON.stringify(['Shape 1: Locked']), 'host skipped entries normalize into readable notices');

function fakeStatusUi() {
  const node = () => ({ textContent: '', title: '', dataset: {}, classList: { toggle() {} }, setAttribute() {} });
  return { statusText: node(), status: node(), healthDot: node(), toastText: node(), toast: node(), toastDot: node() };
}
function renderWith(status) {
  const ui = fakeStatusUi();
  new Function('currentStatus', 'i18n', 'ui', `${declaration('statusHealth')}\n${declaration('renderStatus')}\nrenderStatus();`)(status, i18n, ui);
  return ui;
}
i18n.setLanguage('en');
const warnedUi = renderWith({
  key: 'status.appliedPhysics',
  params: { props: 2, keys: 4 },
  isError: false,
  warnings: ['Position: Expression enabled'],
  notices: ['Text 1: Locked layer skipped']
});
check(warnedUi.healthDot.dataset.state === 'warning' && warnedUi.toastDot.dataset.state === 'warning', 'a warned apply renders the yellow warning dot on both header and toast');
check(warnedUi.statusText.textContent === i18n.t('status.compactWarning'), 'a warned apply shows the compact warning label in the header');
check(warnedUi.toastText.textContent.includes('Position: Expression enabled') && warnedUi.toastText.textContent.includes('Text 1: Locked layer skipped'), 'the toast surfaces both host warning and skipped detail text');
const cleanUi = renderWith({ key: 'status.appliedPhysics', params: { props: 2, keys: 4 }, isError: false, warnings: [], notices: [] });
check(cleanUi.healthDot.dataset.state === 'ready' && cleanUi.toastText.textContent === i18n.t('status.appliedPhysics', { props: 2, keys: 4 }), 'a warning-free apply keeps the green dot and unchanged toast text');

const physicsStart = source.indexOf('  async function applyPhysicsPlan(');
const physicsEnd = source.indexOf('\n  async function clearBakedKeys(', physicsStart);
check(physicsStart >= 0 && physicsEnd > physicsStart, 'applyPhysicsPlan is extractable for host-warning integration');
async function runPhysicsApply(response) {
  const captured = [];
  const sent = [];
  const fn = new Function('showStatus', 'hostCall', 'translatedError', `
    ${declaration('escapeScriptText')}
    ${declaration('scriptJson')}
    ${declaration('normalizeNoticeList')}
    ${declaration('hostWarnings')}
    ${declaration('hostNotices')}
    ${source.slice(physicsStart, physicsEnd)}
    return applyPhysicsPlan;
  `)(
    (key, params, isError, hostDetail) => captured.push({ key, params, isError, hostDetail }),
    async (script) => { sent.push(script); return response; },
    (key) => new Error(key)
  );
  await fn(model.physicsPlan(model.presetState('elastic_out'), 60), 60);
  return { captured, sent };
}
(async () => {
  const warned = await runPhysicsApply({ ok: true, propertyCount: 2, createdKeys: 4, warnings: ['Opacity: Expression enabled'], skipped: [{ property: 'Text 1', reason: 'Locked layer' }] });
  const finalWarned = warned.captured.at(-1);
  check(warned.sent[0].startsWith('VeloAE.applyPhysics({') && finalWarned.key === 'status.appliedPhysics', 'applyPhysicsPlan dispatches a safe script and reports status.appliedPhysics');
  check(JSON.stringify(finalWarned.hostDetail.warnings) === JSON.stringify(['Opacity: Expression enabled']) && JSON.stringify(finalWarned.hostDetail.notices) === JSON.stringify(['Text 1: Locked layer']), 'applyPhysicsPlan forwards host warnings and skipped entries to the status line');
  check(healthFor({ key: finalWarned.key, isError: false, warnings: finalWarned.hostDetail.warnings }) === 'warning', 'a warned applyPhysics response ends on the yellow warning dot');
  const clean = await runPhysicsApply({ ok: true, propertyCount: 1, createdKeys: 4 });
  check(healthFor({ key: clean.captured.at(-1).key, isError: false, warnings: clean.captured.at(-1).hostDetail.warnings }) === 'ready', 'a response without warnings ends on the green ready dot');
  const malformed = await runPhysicsApply({ ok: true, propertyCount: 1, createdKeys: 4, warnings: 'locked', skipped: null });
  check(malformed.captured.at(-1).hostDetail.warnings.length === 0 && malformed.captured.at(-1).hostDetail.notices.length === 0, 'malformed host warnings/skipped fields never throw or false-alarm');
  check(source.includes('const hostDetail = { warnings: hostWarnings(result), notices: hostNotices(result) };') && (source.match(/false, hostDetail\)/g) || []).length === 4, 'applyHost forwards host warnings through every apply status branch');
  console.log(`1..${checks}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
