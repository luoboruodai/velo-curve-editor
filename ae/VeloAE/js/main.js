(function () {
  'use strict';

  const model = window.VeloModel;
  if (!model) throw new Error('Velo curve model is unavailable.');
  const i18n = window.VeloI18n;
  if (!i18n) throw new Error('Velo i18n is unavailable.');

  const $ = (id) => document.getElementById(id);
  const ui = {
    app: $('appContainer'), canvas: $('curveCanvas'), wrapper: $('canvasWrapper'),
    speedInfo: $('speedInfo'), direction: $('directionBtn'), settings: $('settingsBtn'),
    json: $('bezierJsonOutput'), copy: $('copyJsonBtn'),
    bezierPanel: $('bezierDataPanel'), elasticPanel: $('elasticParamsPanel'), bouncePanel: $('bounceParamsPanel'),
    amp: $('ampSlider'), freq: $('freqSlider'), cor: $('corSlider'), period: $('periodSlider'),
    paste: $('pasteBtn'), reset: $('resetBtn'), reverse: $('reverseBtn'), smoothAll: $('smoothAllBtn'), save: $('savePresetBtn'),
    inspect: $('inspectBtn'), read: $('readCurveBtn'), apply: $('applyBtn'), status: $('status'),
    presetPanel: $('presetPanel'), presetList: $('presetList'), resizer: $('panelResizer'),
    modal: $('settingsModal'), closeSettings: $('closeSettingsBtn'), location: $('presetLocation'), language: $('languageSelect'),
    compact: $('compactToggle'), speed: $('speedToggle'), autoInspect: $('autoApplyPreset'), defaults: $('resetDefaultsBtn'),
    motion: $('motionToggle'), presetSize: $('presetSize'), presetSizeValue: $('presetSizeValue'), restorePresets: $('restorePresetsBtn'),
    viewGroup: $('viewGroup'), contextMenu: $('presetContextMenu'), presetHide: $('presetHideBtn'), presetDelete: $('presetDeleteBtn'),
    anchorMenu: $('anchorContextMenu'), anchorSmooth: $('anchorSmoothBtn'), anchorPreserveDelete: $('anchorPreserveDeleteBtn'), anchorDelete: $('anchorDeleteBtn'), snapHint: $('tangentSnapHint'),
    easeCount: $('easeCopyCount'), easeCopy: $('easeCopyCopyBtn'), easePaste: $('easeCopyEaseBtn'), valuePaste: $('easeCopyValueBtn'),
    easePass: $('easeCopyPassBtn'), easeClear: $('easeCopyClearBtn'), clearBaked: $('clearBakedBtn'),
    ampValue: $('ampValue'), freqValue: $('freqValue'), corValue: $('corValue'), periodValue: $('periodValue'),
    stiff: $('stiffSlider'), settle: $('settleSlider'), heavy: $('heavySlider'), firstBounce: $('firstBounceSlider'),
    stiffValue: $('stiffValue'), settleValue: $('settleValue'), heavyValue: $('heavyValue'), firstBounceValue: $('firstBounceValue'),
    easeModeGroup: $('easeModeGroup'), overshootPanel: $('overshootParamsPanel'), overshoot: $('overshootSlider'), overshootValue: $('overshootValue'),
    sparseKeys: $('sparseKeysToggle'),
    preview: $('previewCanvas'), previewPlay: $('previewPlayBtn'), previewDuration: $('previewDuration'),
    doneSettings: $('doneSettingsBtn'), importPresets: $('importPresetsBtn'), exportPresets: $('exportPresetsBtn'), presetFile: $('presetFileInput'), exportPath: $('presetExportPath'),
    themeColor: $('themeColor'), themeBackground: $('themeBackground'), themeHandles: $('themeHandles'),
    gridX: $('gridX'), gridY: $('gridY'), precision: $('curvePrecision'), precisionValue: $('curvePrecisionValue'),
    speedStrength: $('speedStrength'), speedStrengthValue: $('speedStrengthValue'), fitCurve: $('fitCurveBtn'),
    colorModal: $('colorPickerModal'), colorClose: $('colorPickerClose'), colorField: $('colorField'), colorHue: $('colorHue'),
    colorHex: $('colorHex'), colorR: $('colorR'), colorG: $('colorG'), colorB: $('colorB'),
    colorPreview: $('colorPreview'), colorError: $('colorError'), colorCancel: $('colorPickerCancel'), colorApply: $('colorPickerApply'),
    multiModal: $('multiPointModal'), multiMessage: $('multiPointMessage'), multiClose: $('multiPointClose'),
    multiCancel: $('multiPointCancel'), multiSwitch: $('multiPointSwitch'),
    statusText: $('statusText'), healthDot: $('healthDot'),
    toast: $('statusToast'), toastDot: $('toastDot'), toastText: $('toastText'), toastClose: $('toastClose'),
    dragReadout: $('dragReadout'), livePreview: $('livePreviewToggle')
  };

  const DEFAULT_SETTINGS = {
    compact: false, location: 'right', language: 'zh-CN', showSpeed: true, autoInspect: true, presetSize: 80, reduceMotion: false,
    themeColor: '#4a90e2', themeBackground: '#222222', themeHandles: '#dcdcdc',
    gridX: 4, gridY: 4, precision: 300, speedStrength: 0.28, sparse_keys: true, livePreview: false
  };
  let state = model.normalize({});
  let settings = loadSettings();
  let settingsSaveTimer = null;
  let hostInspection = null;
  let clearBakedBusy = false;
  let preview = { playing: true, time: 0, duration: 2, frame: 0, lastTime: null, lastDraw: 0, u: 0, lastPaintKey: null, resumeAfterMotion: false };
  let drag = null;
  let resizeDrag = null;
  let statusTimer = null;
  let currentStatus = { key: 'status.ready', params: {}, isError: false, warnings: [], notices: [] };
  let controlTextKey = '';
  let selectedPresetId = 'smooth';
  let editView = 'value';
  let contextPresetId = null;
  let contextAnchorIndex = null;
  let anchorWindowExtra = 0;
  let colorEditor = null;
  let multiPointOpen = false;
  let multiPointClosing = false;
  let multiPointCloseTimer = 0;
  let multiPointFocusReturn = null;
  let toastOpen = false;
  let toastClosing = false;
  let toastCloseTimer = 0;
  let toastRemaining = 4500;
  let toastStartedAt = 0;
  let easeBuffer = null;
  let preservePassthrough = false;
  let userPresets = loadUserPresets();
  let hiddenPresets = loadStoredArray('velo-ae-hidden-presets');
  let presetOrder = loadStoredArray('velo-ae-preset-order');
  let presetCanvases = new Map();
  let thumbnailSampleCache = new Map();
  let thumbnailFrame = 0;
  let hoverTarget = null;
  let livePreviewSupport = null;
  let livePreviewTimer = null;
  let livePreviewActive = false;
  let livePreviewQueue = Promise.resolve();
  let sliderGestureBefore = null;
  let settingsClosing = false;
  let settingsCloseTimer = 0;
  let resetConfirm = null;
  let presetDeleteArmed = false;
  let presetDeleteTimer = 0;
  let presetDeleteCancel = null;
  let presetDropIndicator = null;
  let cancelActivePresetDrag = null;

  function loadSettings() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem('velo-ae-settings-v2') || '{}'); } catch (error) { stored = {}; }
    const result = Object.assign({}, DEFAULT_SETTINGS, stored);
    result.location = ['right', 'left', 'top', 'bottom'].includes(result.location) ? result.location : 'right';
    result.language = i18n.normalizeLanguage(result.language);
    ['compact', 'showSpeed', 'autoInspect', 'reduceMotion', 'livePreview'].forEach((key) => { result[key] = Boolean(result[key]); });
    result.sparse_keys = typeof stored.sparse_keys === 'boolean' ? stored.sparse_keys : DEFAULT_SETTINGS.sparse_keys;
    result.presetSize = model.clamp(Number(result.presetSize) || 80, 40, 104);
    result.gridX = Math.round(model.clamp(Number(result.gridX) || 4, 1, 20));
    result.gridY = Math.round(model.clamp(Number(result.gridY) || 4, 1, 20));
    result.precision = Math.round(model.clamp(Number(result.precision) || 300, 50, 1000));
    result.speedStrength = model.clamp(Number(result.speedStrength) || 0.28, 0.05, 0.65);
    ['themeColor', 'themeBackground', 'themeHandles'].forEach((key) => {
      if (!/^#[0-9a-f]{6}$/i.test(result[key])) result[key] = DEFAULT_SETTINGS[key];
    });
    return result;
  }

  function flushSettings() {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
    try { localStorage.setItem('velo-ae-settings-v2', JSON.stringify(settings)); } catch (error) { /* storage is optional */ }
  }

  function saveSettings() {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(flushSettings, 80);
  }

  function loadUserPresets() {
    try {
      const value = JSON.parse(localStorage.getItem('velo-ae-user-presets') || '[]');
      return Array.isArray(value) ? value.filter((entry) => entry && entry.state && entry.label).slice(0, 32) : [];
    } catch (error) {
      return [];
    }
  }

  function saveUserPresets() {
    try { localStorage.setItem('velo-ae-user-presets', JSON.stringify(userPresets)); } catch (error) { /* storage is optional */ }
  }

  function loadStoredArray(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];
    } catch (error) { return []; }
  }

  function storeArray(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* storage is optional */ }
  }

  function statusHealth() {
    if (currentStatus.isError) return 'error';
    if (['status.inspecting', 'status.reading', 'status.applying', 'status.applyingPhysics', 'status.clearingBaked'].includes(currentStatus.key)) return 'busy';
    if (Array.isArray(currentStatus.warnings) && currentStatus.warnings.length) return 'warning';
    if (['status.pointTooClose', 'status.pointLimit', 'status.multiPointUnavailable', 'status.browserPreview', 'status.browserNoWrite', 'status.inspectUnavailable', 'status.inspectUnavailableSkipped', 'status.readDeferred', 'status.readAdjusted', 'status.appliedMixed', 'status.physicsFallbackBake', 'status.noBakedKeys'].includes(currentStatus.key)) return 'warning';
    return 'ready';
  }

  function normalizeNoticeList(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    value.forEach((entry) => {
      let text = '';
      if (typeof entry === 'string') text = entry.trim();
      else if (entry && typeof entry === 'object') {
        const reason = typeof entry.reason === 'string' ? entry.reason.trim()
          : (typeof entry.message === 'string' ? entry.message.trim() : '');
        const prop = typeof entry.property === 'string' ? entry.property.trim() : '';
        text = prop && reason ? `${prop}: ${reason}` : (reason || prop);
      }
      if (text) out.push(text);
    });
    return out;
  }

  function hostWarnings(result) {
    return result && typeof result === 'object' ? normalizeNoticeList(result.warnings) : [];
  }

  function hostNotices(result) {
    return result && typeof result === 'object' ? normalizeNoticeList(result.skipped) : [];
  }

  function renderStatus() {
    const params = {};
    Object.keys(currentStatus.params).forEach((key) => {
      const value = currentStatus.params[key];
      params[key] = value && typeof value === 'object' && value.key ? i18n.t(value.key, value.params) : value;
    });
    const baseText = i18n.t(currentStatus.key, params);
    const extra = [
      ...(Array.isArray(currentStatus.warnings) ? currentStatus.warnings : []),
      ...(Array.isArray(currentStatus.notices) ? currentStatus.notices : [])
    ];
    const text = extra.length ? `${baseText} · ${extra.join(' · ')}` : baseText;
    const health = statusHealth();
    const compactKey = currentStatus.key === 'status.ready'
      ? 'status.ready'
      : ({ warning: 'status.compactWarning', busy: 'status.compactBusy', error: 'status.compactError' }[health] || 'status.ready');
    const compactText = i18n.t(compactKey);
    // The header badge (#status / #statusText / #healthDot) is visually hidden and may be
    // dropped from the DOM; the toast carries every visible status on its own.
    if (ui.statusText && ui.statusText.textContent !== compactText) ui.statusText.textContent = compactText;
    if (ui.status) {
      ui.status.title = text;
      ui.status.classList.toggle('error', currentStatus.isError);
      ui.status.dataset.state = health;
    }
    if (ui.healthDot) ui.healthDot.dataset.state = health;
    if (ui.toastText && ui.toastText.textContent !== text) ui.toastText.textContent = text;
    if (ui.toast) {
      ui.toast.dataset.state = health;
      ui.toast.setAttribute('role', currentStatus.isError ? 'alert' : 'status');
    }
    if (ui.toastDot) ui.toastDot.dataset.state = health;
  }

  function scheduleToastDismiss() {
    clearTimeout(statusTimer);
    toastStartedAt = Date.now();
    statusTimer = setTimeout(closeToast, toastRemaining);
  }

  function pauseToastDismiss() {
    if (!toastOpen || toastClosing || statusTimer === null) return;
    clearTimeout(statusTimer);
    statusTimer = null;
    toastRemaining = Math.max(0, toastRemaining - (Date.now() - toastStartedAt));
  }

  function resumeToastDismiss() {
    if (toastOpen && !toastClosing) scheduleToastDismiss();
  }

  function finishToastClose() {
    clearTimeout(toastCloseTimer);
    toastCloseTimer = 0;
    toastOpen = false;
    toastClosing = false;
    if (ui.toast) {
      ui.toast.classList.remove('visible', 'closing');
      ui.toast.hidden = true;
    }
    currentStatus = { key: 'status.ready', params: {}, isError: false, warnings: [], notices: [] };
    renderStatus();
  }

  function closeToast() {
    if (!toastOpen || toastClosing) return;
    clearTimeout(statusTimer);
    statusTimer = null;
    toastClosing = true;
    if (ui.toast) ui.toast.classList.remove('visible');
    if (multiPointReducedMotion() || !ui.toast) {
      finishToastClose();
      return;
    }
    ui.toast.classList.add('closing');
    toastCloseTimer = setTimeout(finishToastClose, 160);
  }

  function showStatus(key, params, isError, hostDetail) {
    clearTimeout(statusTimer);
    statusTimer = null;
    const warnings = hostDetail && Array.isArray(hostDetail.warnings) ? hostDetail.warnings : [];
    const notices = hostDetail && Array.isArray(hostDetail.notices) ? hostDetail.notices : [];
    currentStatus = { key, params: params || {}, isError: Boolean(isError), warnings, notices };
    if (key === 'status.ready') {
      if (toastOpen) closeToast();
      else renderStatus();
      return;
    }
    toastRemaining = 4500;
    toastOpen = true;
    toastClosing = false;
    clearTimeout(toastCloseTimer);
    toastCloseTimer = 0;
    renderStatus();
    if (!ui.toast) return;
    const wasHidden = ui.toast.hidden;
    ui.toast.hidden = false;
    ui.toast.classList.remove('closing');
    if (!multiPointReducedMotion() && wasHidden) void ui.toast.offsetWidth;
    ui.toast.classList.add('visible');
    scheduleToastDismiss();
  }

  if (ui.toastClose) ui.toastClose.addEventListener('click', closeToast);
  if (ui.toast) {
    ui.toast.addEventListener('pointerenter', pauseToastDismiss);
    ui.toast.addEventListener('pointerleave', resumeToastDismiss);
    ui.toast.addEventListener('focusin', pauseToastDismiss);
    ui.toast.addEventListener('focusout', resumeToastDismiss);
  }

  function translatedError(key, params) {
    const error = new Error(key);
    error.translation = { key, params: params || {} };
    return error;
  }

  function showError(error, prefix) {
    const detail = error && error.translation ? error.translation : { key: 'status.raw', params: { text: error && error.message ? error.message : String(error) } };
    showStatus(prefix, { detail }, true);
  }

  function applyLanguage(language) {
    i18n.setLanguage(language);
    i18n.apply(document);
    renderStatus();
    updateEaseBuffer();
    updatePreviewButton();
  }

  // Translate through VeloI18n and fall back to readable text when a key has not landed yet.
  function t(key, fallback, params) {
    const text = i18n.t(key, params);
    return text === key && fallback !== undefined ? fallback : text;
  }

  function clamp01(value) { return model.clamp(value, 0, 1); }
  function stateText() { return JSON.stringify({ format: 'velo-ae-curve', version: state.segments ? 2 : 1, state: model.serializable(state) }); }
  function sameState(other) { return JSON.stringify(model.serializable(other)) === JSON.stringify(model.serializable(state)); }
  function setStyle(element, property, value) {
    if (element.style.getPropertyValue(property) !== value) element.style.setProperty(property, value);
  }
  function setValue(element, value) {
    if (!element) return;
    const text = String(value);
    if (element.value !== text) element.value = text;
  }
  function setChecked(element, value) {
    if (!element) return;
    const checked = Boolean(value);
    if (element.checked !== checked) element.checked = checked;
  }
  function token(name) { return getComputedStyle(ui.app).getPropertyValue(name).trim(); }
  function mixColor(background, accent, amount) {
    function rgb(hex) { return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)); }
    const a = rgb(background), b = rgb(accent);
    return `rgb(${a.map((value, index) => Math.round(value + (b[index] - value) * amount)).join(',')})`;
  }

  const PHYSICS_PREVIEW_FRAMES = 60;

  function physicsScalar(curveState, key) {
    const fallback = Object.prototype.hasOwnProperty.call(model.DEFAULTS, key) ? model.DEFAULTS[key] : 0.5;
    const raw = curveState && curveState[key] !== undefined ? curveState[key] : fallback;
    const value = Number(raw);
    return model.clamp(Number.isFinite(value) ? value : fallback, 0, 1);
  }

  function formatDecimal2(value) {
    const number = Number(value);
    return (Number.isFinite(number) ? number : 0.5).toFixed(2);
  }

  // Easing-wheel helpers. Feature-detected so an older curve-model.js without EASE_MODES or
  // state.ease_mode keeps behaving exactly as before.
  function currentEaseMode() {
    const modes = Array.isArray(model.EASE_MODES) ? model.EASE_MODES : ['standard', 'linear', 'attack', 'return', 'yoyo'];
    const mode = state && state.ease_mode;
    return typeof mode === 'string' && modes.includes(mode) ? mode : 'standard';
  }

  function wheelEaseActive(curveState) {
    const target = curveState || state;
    return Boolean(target && typeof target.ease_mode === 'string' && target.ease_mode !== 'standard');
  }

  // curve-model's fallbackEasePlan() gives attack/return/yoyo their own keyframe plans that
  // replace the curve family outright, so Elastic/Bounce parameters never take part. Keep those
  // modes Bezier-only; standard and linear stay available in every family.
  const BEZIER_ONLY_EASE_MODES = ['attack', 'return', 'yoyo'];

  function easeModeAllowedForMode(mode, easeMode) {
    return mode === 'bezier' || !BEZIER_ONLY_EASE_MODES.includes(easeMode);
  }

  // Single normalization gate for every state entry point (mode switch, preset, JSON paste,
  // host read, drag cancel): Elastic/Bounce can never keep a Bezier-only wheel mode.
  function normalizeFamilyEaseMode(curveState) {
    if (curveState && !easeModeAllowedForMode(curveState.mode, curveState.ease_mode)) curveState.ease_mode = 'standard';
    return curveState;
  }

  function easeModeUnavailableTitle(easeMode) {
    const templates = {
      'zh-CN': '{mode}仅适用于 {bezier} 曲线',
      en: '{mode} is only available for {bezier} curves',
      ja: '{mode}は {bezier} カーブ専用です',
      ko: '{mode}은(는) {bezier} 곡선에서만 사용할 수 있습니다'
    };
    const template = templates[i18n.getLanguage()] || templates.en;
    return template
      .replace('{mode}', i18n.t(`mode.${easeMode}`))
      .replace('{bezier}', i18n.t('mode.bezier'));
  }

  // state.overshoot spans 0..2 (not 0..1), so physicsScalar() cannot be reused for it.
  function overshootScalar(curveState) {
    const fallback = Object.prototype.hasOwnProperty.call(model.DEFAULTS, 'overshoot') ? Number(model.DEFAULTS.overshoot) : 1;
    const safeFallback = Number.isFinite(fallback) ? fallback : 1;
    const raw = curveState && curveState.overshoot !== undefined ? Number(curveState.overshoot) : safeFallback;
    return model.clamp(Number.isFinite(raw) ? raw : safeFallback, 0, 2);
  }

  function sparseKeysEnabled() {
    return settings.sparse_keys !== false;
  }

  function overlaySpanFrames() {
    const frames = resolvePlanFrames(hostInspection, preview.duration);
    return frames !== null && frames >= 2 ? frames : PHYSICS_PREVIEW_FRAMES;
  }

  function physicsOverlayKeys(curveState, dtFrames) {
    if (!curveState || (curveState.mode !== 'elastic' && curveState.mode !== 'bounce' && !wheelEaseActive(curveState))) return [];
    if (!sparseKeysEnabled()) return [];
    const plan = physicsPlanFor(curveState, dtFrames);
    if (!physicsPlanReady(plan)) return [];
    return plan.keys.filter((key) => key.t >= 0 && key.t <= dtFrames);
  }

  function drawPhysicsOverlay(ctx, metrics) {
    if (state.mode !== 'elastic' && state.mode !== 'bounce' && !wheelEaseActive(state)) return;
    if (!sparseKeysEnabled()) return;
    if (settings.compact || metrics.width < 120 || metrics.height < 90) return;
    const dtFrames = overlaySpanFrames();
    const keys = physicsOverlayKeys(state, dtFrames);
    if (!keys.length) return;
    const reduced = multiPointReducedMotion();
    const radius = reduced ? 2.6 : 3.4;
    const fill = mixColor(settings.themeBackground, settings.themeColor, reduced ? 0.35 : 0.55);
    const stroke = mixColor(settings.themeBackground, settings.themeHandles, 0.45);
    ctx.save();
    keys.forEach((key) => {
      const x = metrics.left + (key.t / dtFrames) * metrics.width;
      const y = toY(key.v, metrics.valueRange, metrics);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < metrics.left - 1 || x > metrics.left + metrics.width + 1) return;
      if (y < metrics.top - 1 || y > metrics.top + metrics.height + 1) return;
      ctx.beginPath();
      ctx.moveTo(x, y - radius);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius);
      ctx.lineTo(x - radius, y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    ctx.restore();
  }

  function displayRange(data, required) {
    const finite = data.filter(Number.isFinite);
    let low = Math.min(...finite, ...required);
    let high = Math.max(...finite, ...required);
    if (high - low < 0.1) { low -= 0.1; high += 0.1; }
    const padding = (high - low) * 0.08;
    return [low - padding, high + padding];
  }

  function speedFitRange(data) {
    const finite = data.filter(Number.isFinite);
    const low = Math.min(0, ...finite);
    const high = Math.max(0, ...finite);
    const padding = Math.max(high - low, 0.4) * 0.28;
    return [low - padding, high + padding];
  }

  function speedPointerValue(speed, pointerY, metrics) {
    return Math.abs(pointerY - toY(0, metrics.speedRange, metrics)) <= 8 ? 0 : speed;
  }

  let metricsCache = null;
  let segmentsKeyCache = { reference: null, key: '' };
  let drawFrame = 0;
  let lastPointerMoveTime = -Infinity;
  let speedViewRange = null;
  let speedViewRangeStateKey = null;

  function curveStateKey() {
    const scalarKey = Object.keys(model.DEFAULTS).map((key) => state[key]).join('|');
    if (!state.segments) return scalarKey;
    if (segmentsKeyCache.reference !== state.segments) {
      segmentsKeyCache = { reference: state.segments, key: JSON.stringify(state.segments) };
    }
    return `${scalarKey}|${segmentsKeyCache.key}`;
  }

  function speedDragRange(data, drag) {
    return drag.speedRange.slice();
  }

  function speedEditorRange(speeds, stateKey) {
    if (drag && drag.speedRange) return speedDragRange(speeds, drag);
    if (!speedViewRange || speedViewRangeStateKey !== stateKey) {
      speedViewRange = speedFitRange(speeds);
      speedViewRangeStateKey = stateKey;
    }
    return speedViewRange;
  }

  function bezierValueData(state, values) {
    const data = values.slice();
    if (state.mode !== 'bezier') return data;
    if (state.segments) {
      state.segments.forEach((segment) => segment.forEach((point) => data.push(point[1])));
    } else {
      data.push(state.y1, state.y2);
    }
    return data;
  }

  function graphMetrics() {
    const rect = ui.canvas.getBoundingClientRect();
    const stateKey = curveStateKey();
    const viewKey = `${editView}|${speedViewRange ? speedViewRange.join(',') : 'fit'}|${drag && drag.speedRange ? drag.kind : ''}`;
    const cacheKey = `${stateKey}|${viewKey}`;
    if (metricsCache && metricsCache.stateKey === cacheKey &&
      metricsCache.rect.left === rect.left && metricsCache.rect.top === rect.top &&
      metricsCache.rect.width === rect.width && metricsCache.rect.height === rect.height) return metricsCache;
    let sampleCache = metricsCache && metricsCache.stateKey === cacheKey ? metricsCache : null;
    if (!sampleCache) {
      const samples = model.sample(state, state.precision);
      const speedView = state.mode === 'bezier' && editView === 'speed';
      sampleCache = {
        samples,
        valueRange: displayRange(bezierValueData(state, samples.values), [0, 1]),
        speedRange: speedView ? speedEditorRange(samples.speeds, stateKey) : displayRange(samples.speeds, [0])
      };
    }
    metricsCache = Object.assign({}, sampleCache, {
      stateKey: cacheKey,
      rect,
      left: 16,
      top: 16,
      width: Math.max(1, rect.width - 32),
      height: Math.max(1, rect.height - 32),
      speedBreakpoints: state.mode === 'bezier' ? model.bezierBreakpoints(state) : model.bounceBreakpoints(state, rect.width)
    });
    return metricsCache;
  }

  function syncCanvasSize() {
    const rect = ui.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (ui.canvas.width !== width || ui.canvas.height !== height) {
      ui.canvas.width = width;
      ui.canvas.height = height;
    }
    const ctx = ui.canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function drawLine(ctx, points, color, width) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach((point) => ctx.lineTo(point[0], point[1]));
    ctx.stroke();
  }

  function gridYLines(metrics, gridY) {
    const bottom = metrics.top + metrics.height;
    const zeroY = Math.max(metrics.top, Math.min(bottom, toY(0, metrics.speedRange, metrics)));
    const count = Math.max(1, Math.round(gridY));
    const lowerCount = Math.max(2, Math.round(count * (bottom - zeroY) / metrics.height));
    const upperCount = Math.max(count > 3 ? 2 : 1, count - lowerCount);
    const lines = [];
    for (let i = 0; i <= upperCount; i += 1) lines.push(zeroY - (zeroY - metrics.top) * i / upperCount);
    for (let i = 1; i <= lowerCount; i += 1) lines.push(zeroY + (bottom - zeroY) * i / lowerCount);
    return lines;
  }

  function drawGrid(ctx, metrics) {
    const { left, top, width, height } = metrics;
    for (let i = 0; i <= settings.gridX; i += 1) {
      const x = left + width * i / settings.gridX;
      drawLine(ctx, [[x, top], [x, top + height]], '#303030', 1);
    }
    const speedView = state.mode === 'bezier' && editView === 'speed';
    if (speedView) {
      gridYLines(metrics, settings.gridY).forEach((y) => drawLine(ctx, [[left, y], [left + width, y]], '#303030', 1));
    } else {
      for (let i = 0; i <= settings.gridY; i += 1) {
        const y = top + height * i / settings.gridY;
        drawLine(ctx, [[left, y], [left + width, y]], '#303030', 1);
      }
      if (metrics.valueRange && typeof ctx.fillRect === 'function') {
        const bottom = top + height;
        const oneY = model.clamp(toY(1, metrics.valueRange, metrics), top, bottom);
        const zeroY = model.clamp(toY(0, metrics.valueRange, metrics), top, bottom);
        ctx.fillStyle = 'rgba(255,255,255,0.025)';
        if (oneY > top) ctx.fillRect(left, top, width, oneY - top);
        if (zeroY < bottom) ctx.fillRect(left, zeroY, width, bottom - zeroY);
        const dashed = typeof ctx.save === 'function' && typeof ctx.setLineDash === 'function';
        if (dashed) { ctx.save(); ctx.setLineDash([4, 4]); }
        drawLine(ctx, [[left, oneY], [left + width, oneY]], '#484848', 1);
        drawLine(ctx, [[left, zeroY], [left + width, zeroY]], '#484848', 1);
        if (dashed) ctx.restore();
      }
    }
    ctx.strokeStyle = '#484848';
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, width, height);
    if (settings.showSpeed || (state.mode === 'bezier' && editView === 'speed')) {
      const y = toY(0, metrics.speedRange, metrics);
      const snapping = drag && drag.snapZero;
      drawLine(ctx, [[left, y], [left + width, y]], snapping ? token('--btn-active-bg') : '#3a454d', snapping ? 1.5 : 1);
    }
  }

  function toY(value, range, metrics) {
    return metrics.top + (1 - (value - range[0]) / (range[1] - range[0])) * metrics.height;
  }

  function drawSamples(ctx, samples, color, width, metrics, speed) {
    if (!samples.length) return;
    const range = speed ? metrics.speedRange : metrics.valueRange;
    const breakpoints = speed ? metrics.speedBreakpoints : null;
    let breakpointIndex = 0;
    let hasPoint = false;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let index = 0; index < samples.length; index += 1) {
      const u = index / (samples.length - 1);
      const x = metrics.left + u * metrics.width;
      let separated = !Number.isFinite(samples[index]);
      if (breakpoints && index > 0) {
        const previous = (index - 1) / (samples.length - 1);
        while (breakpointIndex < breakpoints.length && breakpoints[breakpointIndex] <= previous) breakpointIndex += 1;
        if (breakpointIndex < breakpoints.length && breakpoints[breakpointIndex] <= u) {
          separated = true;
          while (breakpointIndex < breakpoints.length && breakpoints[breakpointIndex] <= u) breakpointIndex += 1;
        }
      }
      if (!Number.isFinite(samples[index])) {
        hasPoint = false;
        continue;
      }
      const y = toY(samples[index], range, metrics);
      if (!hasPoint || separated) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      hasPoint = true;
    }
    ctx.stroke();
  }

  function nearPoint(x, y, px, py) {
    return Number.isFinite(px) && Number.isFinite(py) && Math.hypot(px - x, py - y) < 1.5;
  }

  function pointInteraction(x, y) {
    if (drag && nearPoint(x, y, drag.handleX, drag.handleY)) return 'drag';
    if (hoverTarget && nearPoint(x, y, hoverTarget.x, hoverTarget.y)) return 'hover';
    return '';
  }

  function drawHoverRing(ctx, x, y) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = token('--btn-active-bg');
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawAnchor(ctx, x, y, active) {
    if (active === 'hover' || active === 'drag') drawHoverRing(ctx, x, y);
    ctx.fillStyle = active === 'drag' ? token('--btn-active-bg') : settings.themeHandles;
    ctx.fillRect(x - 3, y - 3, 6, 6);
  }

  function drawHandle(ctx, x, y, square, active) {
    if (active === 'hover') drawHoverRing(ctx, x, y);
    ctx.beginPath();
    if (square) ctx.rect(x - 4, y - 4, 8, 8);
    else ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = active === 'drag' ? token('--btn-active-bg') : settings.themeBackground;
    ctx.fill();
    ctx.strokeStyle = active === 'drag' ? token('--btn-active-bg') : settings.themeHandles;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function bezierHandlePositions(metrics) {
    const speedView = editView === 'speed';
    const range = speedView ? metrics.speedRange : metrics.valueRange;
    const values = speedView ? metrics.samples.speeds : metrics.samples.values;
    const startValue = Number.isNaN(values[0]) ? 0 : model.clamp(values[0], range[0], range[1]);
    const endValue = Number.isNaN(values[values.length - 1]) ? 0 : model.clamp(values[values.length - 1], range[0], range[1]);
    const startY = toY(startValue, range, metrics);
    const endY = toY(endValue, range, metrics);
    const firstY = speedView ? startY : toY(state.y1, range, metrics);
    const secondY = speedView ? endY : toY(state.y2, range, metrics);
    return {
      start: [metrics.left, startY],
      end: [metrics.left + metrics.width, endY],
      first: [metrics.left + state.x1 * metrics.width, firstY],
      second: [metrics.left + state.x2 * metrics.width, secondY]
    };
  }

  function multiBezierPositions(metrics) {
    const segments = state.segments;
    const speedView = editView === 'speed';
    return segments.map((segment, index) => {
      const previous = index > 0 ? segments[index - 1] : null;
      const point = index === 0 ? segment[0] : previous[3];
      const speed = model.valueAndSpeed(state, point[0])[1];
      const range = speedView ? metrics.speedRange : metrics.valueRange;
      const value = speedView ? speed : point[1];
      const anchor = {
        index,
        point: [metrics.left + point[0] * metrics.width, toY(model.clamp(value, range[0], range[1]), range, metrics)]
      };
      if (previous) {
        const handle = previous[2];
        const handleSpeed = speedView ? model.segmentSpeedAt(previous, 1) : null;
        anchor.incoming = [metrics.left + handle[0] * metrics.width, toY(speedView ? model.clamp(handleSpeed, range[0], range[1]) : handle[1], range, metrics)];
      }
      const handle = segment[1];
      const handleSpeed = speedView ? model.segmentSpeedAt(segment, 0) : null;
      anchor.outgoing = [metrics.left + handle[0] * metrics.width, toY(speedView ? model.clamp(handleSpeed, range[0], range[1]) : handle[1], range, metrics)];
      return anchor;
    }).concat({
      index: segments.length,
      point: (() => {
        const point = segments[segments.length - 1][3];
        if (!speedView) return [metrics.left + metrics.width, toY(point[1], metrics.valueRange, metrics)];
        const speed = model.valueAndSpeed(state, 1)[1];
        return [metrics.left + metrics.width, toY(model.clamp(speed, metrics.speedRange[0], metrics.speedRange[1]), metrics.speedRange, metrics)];
      })(),
      incoming: (() => {
        const last = segments[segments.length - 1], handle = last[2];
        if (!speedView) return [metrics.left + handle[0] * metrics.width, toY(handle[1], metrics.valueRange, metrics)];
        const speed = model.segmentSpeedAt(last, 1);
        return [metrics.left + handle[0] * metrics.width, toY(model.clamp(speed, metrics.speedRange[0], metrics.speedRange[1]), metrics.speedRange, metrics)];
      })()
    }).filter((anchor) => !model.isShapeAnchor(state, anchor.index));
  }

  function drawHandles(ctx, metrics) {
    // Easing-wheel modes draw a generated curve from model.sample() rather than the stored
    // Bezier segments or physics handles; showing those would plant stale anchors (e.g. at
    // (1, 1) for yoyo) and misleading handles, so only the real curve endpoints are marked.
    if (wheelEaseActive(state)) {
      const speedView = state.mode === 'bezier' && editView === 'speed';
      const values = speedView ? metrics.samples.speeds : metrics.samples.values;
      const range = speedView ? metrics.speedRange : metrics.valueRange;
      const startValue = Number.isNaN(values[0]) ? 0 : model.clamp(values[0], range[0], range[1]);
      const endValue = Number.isNaN(values[values.length - 1]) ? 0 : model.clamp(values[values.length - 1], range[0], range[1]);
      drawAnchor(ctx, metrics.left, toY(startValue, range, metrics));
      drawAnchor(ctx, metrics.left + metrics.width, toY(endValue, range, metrics));
      return;
    }
    if (state.mode === 'bezier' && state.segments) {
      const anchors = multiBezierPositions(metrics);
      const snappingIndex = drag && drag.snapTangent ? drag.segmentIndex + (drag.pointIndex === 2 ? 1 : 0) : -1;
      if (anchors.length) {
        anchors.forEach((anchor) => {
          const highlighted = anchor.index === snappingIndex;
          const color = highlighted ? token('--btn-active-bg') : '#777777';
          const width = highlighted ? 1.7 : 1;
          if (anchor.incoming) drawLine(ctx, [anchor.point, anchor.incoming], color, width);
          if (anchor.outgoing) drawLine(ctx, [anchor.point, anchor.outgoing], color, width);
        });
      }
      anchors.forEach((anchor) => {
        drawAnchor(ctx, anchor.point[0], anchor.point[1], pointInteraction(anchor.point[0], anchor.point[1]));
        if (anchor.index === snappingIndex) {
          ctx.beginPath();
          ctx.arc(anchor.point[0], anchor.point[1], 9, 0, Math.PI * 2);
          ctx.strokeStyle = token('--btn-active-bg');
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      });
      if (anchors.length) {
        anchors.forEach((anchor) => {
          if (anchor.incoming) drawHandle(ctx, anchor.incoming[0], anchor.incoming[1], false, pointInteraction(anchor.incoming[0], anchor.incoming[1]));
          if (anchor.outgoing) drawHandle(ctx, anchor.outgoing[0], anchor.outgoing[1], false, pointInteraction(anchor.outgoing[0], anchor.outgoing[1]));
        });
      }
      return;
    }
    const points = state.mode === 'bezier' ? bezierHandlePositions(metrics) : null;
    const start = points ? points.start : [metrics.left, toY(metrics.samples.values[0], metrics.valueRange, metrics)];
    const end = points ? points.end : [metrics.left + metrics.width, toY(metrics.samples.values[metrics.samples.values.length - 1], metrics.valueRange, metrics)];
    drawAnchor(ctx, start[0], start[1]);
    drawAnchor(ctx, end[0], end[1]);
    if (points) {
      drawLine(ctx, [points.start, points.first], '#777777', 1);
      drawLine(ctx, [points.end, points.second], '#777777', 1);
      drawHandle(ctx, points.first[0], points.first[1], false, pointInteraction(points.first[0], points.first[1]));
      drawHandle(ctx, points.second[0], points.second[1], false, pointInteraction(points.second[0], points.second[1]));
    } else if (state.mode === 'elastic') {
      const handles = physicsHandlePoints(metrics);
      const control = handles.control;
      const decay = handles.decay;
      drawLine(ctx, [[control[0], metrics.top + metrics.height], control], '#555555', 1);
      drawLine(ctx, [[decay[0], metrics.top + metrics.height], decay], '#555555', 1);
      drawHandle(ctx, control[0], control[1], true, pointInteraction(control[0], control[1]));
      drawHandle(ctx, decay[0], decay[1], true, pointInteraction(decay[0], decay[1]));
    } else {
      const handles = physicsHandlePoints(metrics);
      const point = handles.control;
      drawLine(ctx, [[point[0], metrics.top + metrics.height], point], '#555555', 1);
      drawHandle(ctx, point[0], point[1], false, pointInteraction(point[0], point[1]));
    }
  }

  function draw() {
    if (drawFrame) cancelAnimationFrame(drawFrame);
    drawFrame = 0;
    const ctx = syncCanvasSize();
    const metrics = graphMetrics();
    ctx.clearRect(0, 0, metrics.rect.width, metrics.rect.height);
    ctx.fillStyle = settings.themeBackground;
    ctx.fillRect(0, 0, metrics.rect.width, metrics.rect.height);
    drawGrid(ctx, metrics);
    drawPhysicsOverlay(ctx, metrics);
    const speedView = state.mode === 'bezier' && editView === 'speed';
    // Curve strokes never paint outside the plot box (e.g. a speed curve leaving a fixed
    // drag viewport); handles get a small margin so border anchors and hover rings stay whole.
    ctx.save();
    ctx.beginPath();
    ctx.rect(metrics.left, metrics.top, metrics.width, metrics.height);
    ctx.clip();
    if (speedView) {
      drawSamples(ctx, metrics.samples.values, mixColor(settings.themeBackground, settings.themeColor, 0.2), 1.1, metrics, false);
      drawSamples(ctx, metrics.samples.speeds, settings.themeColor, 1.8, metrics, true);
    } else {
      if (settings.showSpeed) drawSamples(ctx, metrics.samples.speeds, mixColor(settings.themeBackground, settings.themeColor, settings.speedStrength), 1.2, metrics, true);
      drawSamples(ctx, metrics.samples.values, settings.themeColor, 1.7, metrics, false);
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(metrics.left - 10, metrics.top - 10, metrics.width + 20, metrics.height + 20);
    ctx.clip();
    drawHandles(ctx, metrics);
    ctx.restore();
    drawPlayhead();
  }

  function requestDraw() {
    if (!drawFrame) drawFrame = requestAnimationFrame(draw);
  }

  function sampleSeries(values, u) {
    const position = model.clamp(u, 0, 1) * (values.length - 1);
    const index = Math.floor(position);
    const fraction = position - index;
    return values[index] + (values[Math.min(values.length - 1, index + 1)] - values[index]) * fraction;
  }

  function previewPoint() {
    const metrics = graphMetrics();
    const speedView = state.mode === 'bezier' && editView === 'speed';
    const series = speedView ? metrics.samples.speeds : metrics.samples.values;
    const range = speedView ? metrics.speedRange : metrics.valueRange;
    const value = sampleSeries(series, preview.u);
    return {
      x: metrics.left + preview.u * metrics.width,
      y: toY(value, range, metrics),
      rect: metrics.rect
    };
  }

  function drawPlayhead() {
    const rect = ui.preview.getBoundingClientRect();
    const point = previewPoint();
    const visible = Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.x <= rect.width && point.y >= 0 && point.y <= rect.height;
    const key = visible
      ? [point.x, point.y, rect.width, rect.height, settings.themeColor, settings.themeHandles, window.devicePixelRatio || 1].join('|')
      : 'outside';
    if (preview.lastPaintKey === key) return;
    preview.lastPaintKey = key;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (ui.preview.width !== width || ui.preview.height !== height) {
      ui.preview.width = width;
      ui.preview.height = height;
    }
    const ctx = ui.preview.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!visible) return;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = settings.themeHandles;
    ctx.fill();
    ctx.strokeStyle = settings.themeColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(point.x - 8, point.y);
    ctx.lineTo(point.x + 8, point.y);
    ctx.moveTo(point.x, point.y - 8);
    ctx.lineTo(point.x, point.y + 8);
    ctx.strokeStyle = 'rgba(220,220,220,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function updatePreviewButton() {
    ui.previewPlay.innerHTML = preview.playing
      ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>'
      : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5 13 8l-9 5.5z"/></svg>';
    const label = i18n.t(preview.playing ? 'preview.pause' : 'preview.play');
    if (ui.previewPlay.title !== label) ui.previewPlay.title = label;
    if (ui.previewPlay.getAttribute('aria-label') !== label) ui.previewPlay.setAttribute('aria-label', label);
  }

  function startPreview() {
    preview.playing = true;
    preview.lastTime = null;
    updatePreviewButton();
    if (!preview.frame && !document.hidden) preview.frame = requestAnimationFrame(previewTick);
  }

  function pausePreview() {
    preview.playing = false;
    if (preview.frame) cancelAnimationFrame(preview.frame);
    preview.frame = 0;
    preview.lastTime = null;
    updatePreviewButton();
    drawPlayhead();
  }

  function previewTick(now) {
    preview.frame = 0;
    if (!preview.playing || document.hidden) { preview.lastTime = null; return; }
    const dt = preview.lastTime === null ? 0 : Math.min(0.1, Math.max(0, (now - preview.lastTime) / 1000));
    preview.lastTime = now;
    preview.time += dt;
    if (now - preview.lastDraw >= 33) {
      preview.u = model.clamp((preview.time % (preview.duration + 0.8) - 0.08) / preview.duration, 0, 1);
      preview.lastDraw = now;
      drawPlayhead();
    }
    if (preview.playing) preview.frame = requestAnimationFrame(previewTick);
  }

  function updateControlText() {
    const nextKey = [i18n.getLanguage(), settings.compact, state.direction].join('|');
    if (nextKey === controlTextKey) return;
    controlTextKey = nextKey;
    document.querySelectorAll('.mode-btn').forEach((button) => {
      const label = i18n.t(`mode.${button.dataset.mode}${settings.compact ? 'Compact' : ''}`);
      if (button.textContent !== label) button.textContent = label;
    });
    document.querySelectorAll('.view-btn').forEach((button) => {
      const label = i18n.t(`view.${button.dataset.view}`);
      if (button.textContent !== label) button.textContent = label;
    });
    const direction = i18n.t(`direction.${state.direction}`);
    if (ui.direction.textContent !== direction) ui.direction.textContent = direction;
  }

  function updateAnchorLayout() {
    const multi = state.mode === 'bezier' && Boolean(state.segments) && !wheelEaseActive(state);
    if (!multi || editView !== 'value') closeAnchorMenu();
    const count = multi ? model.visibleAnchorCount(state) : 2;
    const extra = multi ? Math.min(180, Math.max(0, count - 4) * 36) : 0;
    setStyle(ui.app, '--anchor-extra-height', `${extra}px`);
    ui.app.classList.toggle('anchor-expanded', extra > 0);
    document.body.classList.toggle('anchor-expanded', extra > 0);
    ui.smoothAll.disabled = !multi || editView !== 'value' || count < 3;
    ui.snapHint.hidden = !(drag && drag.snapTangent);
    if (extra !== anchorWindowExtra) {
      const delta = extra - anchorWindowExtra;
      anchorWindowExtra = extra;
      if (window.__adobe_cep__ && window.CSInterface) {
        const maximum = Math.max(420, window.screen.availHeight - 60);
        const target = Math.round(Math.min(maximum, Math.max(420, window.innerHeight + delta)));
        if (target !== window.innerHeight) {
          try { new window.CSInterface().resizeContent(window.outerWidth, target); } catch (error) { /* docked panels use internal scrolling */ }
        }
      }
    }
  }

  const PHYSICS_SLIDER_ALIASES = {
    amp: ['elastic_gain', 'amplitude', 'amp', 'gain'],
    freq: ['frequency', 'freq'],
    stiff: ['stiff', 'stiffness'],
    settle: ['settle', 'damping'],
    cor: ['restitution', 'cor'],
    period: ['bounce_period', 'period'],
    heavy: ['heavy', 'mass'],
    firstBounce: ['first_bounce', 'firstBounce'],
    overshoot: ['overshoot']
  };

  function physicsControlActive(controls, aliases) {
    if (Array.isArray(controls)) return aliases.some((name) => controls.includes(name));
    if (!controls || typeof controls !== 'object') return true;
    for (let i = 0; i < aliases.length; i += 1) {
      if (Object.prototype.hasOwnProperty.call(controls, aliases[i])) return Boolean(controls[aliases[i]]);
    }
    return true;
  }

  // Seat 3 reports which sliders actually affect the current mode/sparse combination; dead
  // sliders are disabled and dimmed instead of silently doing nothing. Feature-detected so an
  // older curve-model.js keeps every slider live.
  function updatePhysicsControlAvailability() {
    if (typeof model.activePhysicsControls !== 'function') return;
    let controls = null;
    try { controls = model.activePhysicsControls(state.mode, sparseKeysEnabled(), currentEaseMode()); } catch (error) { return; }
    if (!controls) return;
    // Linear replaces the curve family with a straight line, so the Elastic/Bounce sliders have
    // no effect while it is active (attack/return/yoyo are Bezier-only and normalized away).
    const wheel = wheelEaseActive(state);
    Object.keys(PHYSICS_SLIDER_ALIASES).forEach((key) => {
      const slider = ui[key];
      if (!slider) return;
      // overshoot is opt-in: an older curve-model that omits the flag leaves it inactive
      // rather than showing a live slider that would not affect the curve.
      const active = key === 'overshoot'
        ? Boolean(!Array.isArray(controls) && typeof controls === 'object' && controls.overshoot === true)
        : physicsControlActive(controls, PHYSICS_SLIDER_ALIASES[key]) && !wheel;
      if (key === 'overshoot' && ui.overshootPanel) ui.overshootPanel.hidden = !active;
      slider.disabled = !active;
      slider.setAttribute('aria-disabled', String(!active));
      const label = typeof slider.closest === 'function' ? slider.closest('label') : null;
      if (!label) return;
      label.classList.toggle('control-inactive', !active);
      label.style.opacity = active ? '' : '0.42';
    });
  }

  function updateRangeFill(element) {
    if (!element || !element.style || typeof element.style.setProperty !== 'function') return;
    const min = Number(element.min), max = Number(element.max), value = Number(element.value);
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(value)) return;
    element.style.setProperty('--fill', `${model.clamp((value - min) / (max - min) * 100, 0, 100)}%`);
  }

  function syncAllRangeFills() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('input[type="range"]').forEach(updateRangeFill);
  }

  function setSwitch(element, checked) {
    if (!element) return;
    setChecked(element, checked);
    element.setAttribute('aria-checked', String(Boolean(checked)));
  }

  function applySettings() {
    setValue(ui.location, settings.location);
    setValue(ui.language, settings.language);
    setSwitch(ui.compact, settings.compact);
    setSwitch(ui.speed, settings.showSpeed);
    setSwitch(ui.autoInspect, settings.autoInspect);
    setSwitch(ui.motion, settings.reduceMotion);
    setSwitch(ui.sparseKeys, settings.sparse_keys);
    setSwitch(ui.livePreview, settings.livePreview);
    setValue(ui.presetSize, settings.presetSize);
    setValue(ui.presetSizeValue, settings.presetSize);
    setValue(ui.themeColor, settings.themeColor);
    setValue(ui.themeBackground, settings.themeBackground);
    setValue(ui.themeHandles, settings.themeHandles);
    setValue(ui.gridX, settings.gridX);
    setValue(ui.gridY, settings.gridY);
    setValue(ui.precision, settings.precision);
    setValue(ui.precisionValue, settings.precision);
    setValue(ui.speedStrength, Math.round(settings.speedStrength * 100));
    setValue(ui.speedStrengthValue, `${Math.round(settings.speedStrength * 100)}%`);
  }

  function updateControls() {
    state = normalizeFamilyEaseMode(model.normalize(state));
    state.precision = settings.precision;
    state.sparse_keys = settings.sparse_keys;
    updateAnchorLayout();
    updateControlText();
    document.querySelectorAll('.mode-btn').forEach((button) => {
      const active = button.dataset.mode === state.mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('.view-btn').forEach((button) => {
      const active = button.dataset.view === editView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const easeMode = currentEaseMode();
    document.querySelectorAll('.ease-mode-btn').forEach((button) => {
      const active = button.dataset.easeMode === easeMode;
      const unavailable = !easeModeAllowedForMode(state.mode, button.dataset.easeMode);
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.disabled = unavailable;
      button.setAttribute('aria-disabled', String(unavailable));
      if (unavailable) button.title = easeModeUnavailableTitle(button.dataset.easeMode);
      else if (button.title && !button.getAttribute('data-i18n-title')) button.title = '';
    });
    ui.viewGroup.hidden = state.mode !== 'bezier';
    // Easing-wheel shapes honor In / Out / In Out in every curve mode, including Bezier.
    ui.direction.hidden = state.mode === 'bezier' && easeMode === 'standard';
    ui.bezierPanel.hidden = state.mode !== 'bezier';
    ui.elasticPanel.hidden = state.mode !== 'elastic';
    ui.bouncePanel.hidden = state.mode !== 'bounce';
    setValue(ui.amp, Math.round(state.elastic_gain * 100));
    setValue(ui.freq, Math.round(state.frequency * 100));
    setValue(ui.cor, Math.round(state.restitution * 100));
    setValue(ui.period, Math.round(state.bounce_period * 100));
    setValue(ui.ampValue, state.elastic_gain.toFixed(2));
    setValue(ui.freqValue, state.frequency.toFixed(2));
    setValue(ui.corValue, state.restitution.toFixed(2));
    setValue(ui.periodValue, state.bounce_period.toFixed(2));
    const stiff = physicsScalar(state, 'stiff');
    const settle = physicsScalar(state, 'settle');
    const heavy = physicsScalar(state, 'heavy');
    const firstBounce = physicsScalar(state, 'first_bounce');
    setValue(ui.stiff, Math.round(stiff * 100));
    setValue(ui.settle, Math.round(settle * 100));
    setValue(ui.heavy, Math.round(heavy * 100));
    setValue(ui.firstBounce, Math.round(firstBounce * 100));
    setValue(ui.stiffValue, formatDecimal2(stiff));
    setValue(ui.settleValue, formatDecimal2(settle));
    setValue(ui.heavyValue, formatDecimal2(heavy));
    setValue(ui.firstBounceValue, formatDecimal2(firstBounce));
    const overshoot = overshootScalar(state);
    setValue(ui.overshoot, Math.round(overshoot * 100));
    setValue(ui.overshootValue, formatDecimal2(overshoot));
    const jsonText = stateText();
    if (ui.json.value !== jsonText) ui.json.value = jsonText;
    ui.speedInfo.hidden = true;
    ui.app.classList.toggle('compact-mode', settings.compact);
    ui.app.classList.toggle('preset-right', settings.location === 'right');
    ui.app.classList.toggle('preset-left', settings.location === 'left');
    ui.app.classList.toggle('preset-top', settings.location === 'top');
    ui.app.classList.toggle('preset-bottom', settings.location === 'bottom');
    ui.app.classList.toggle('reduce-motion', settings.reduceMotion);
    ui.multiModal.classList.toggle('reduce-motion', settings.reduceMotion);
    if (ui.toast) ui.toast.classList.toggle('reduce-motion', settings.reduceMotion);
    setStyle(ui.app, '--preset-box-size', `${settings.presetSize}px`);
    window.VeloTheme.apply(settings);
    const presetBasis = `${['right', 'left'].includes(settings.location)
      ? Math.max(112, settings.presetSize * 2 + 30) : Math.max(112, settings.presetSize + 24)}px`;
    // A custom property lets the narrow-viewport media query override the basis; an inline
    // flexBasis would win over every stylesheet rule.
    setStyle(ui.presetPanel, '--preset-basis', presetBasis);
    applySettings();
    updatePhysicsControlAvailability();
    syncAllRangeFills();
    settleMultiPointMotion();
    requestDraw();
  }

  function updatePresetSelection() {
    document.querySelectorAll('.preset-item').forEach((item) => {
      item.classList.toggle('selected', item.dataset.id === selectedPresetId);
    });
  }

  function clearPresetSelection() {
    if (selectedPresetId === null) return;
    selectedPresetId = null;
    updatePresetSelection();
  }

  function thumbnailSamples(presetState) {
    const key = JSON.stringify(model.serializable(presetState));
    if (!thumbnailSampleCache.has(key)) thumbnailSampleCache.set(key, model.sample(presetState, 65).values);
    return thumbnailSampleCache.get(key);
  }

  function renderThumbnail(canvas, presetState) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) return;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const values = thumbnailSamples(presetState);
    const range = displayRange(values, [0, 1]);
    const points = values.map((value, index) => [6 + index / 64 * (rect.width - 12), 6 + (1 - (value - range[0]) / (range[1] - range[0])) * (rect.height - 26)]);
    drawLine(ctx, points, settings.themeColor, 1.4);
    [points[0], points[points.length - 1]].forEach((point) => {
      ctx.beginPath();
      ctx.arc(point[0], point[1], 2, 0, Math.PI * 2);
      ctx.fillStyle = settings.themeColor;
      ctx.fill();
    });
  }

  function refreshPresetThumbnails() {
    if (settings.compact) return;
    presetCanvases.forEach((presetState, canvas) => renderThumbnail(canvas, presetState));
  }

  function schedulePresetThumbnails() {
    if (thumbnailFrame) return;
    thumbnailFrame = requestAnimationFrame(() => {
      thumbnailFrame = 0;
      refreshPresetThumbnails();
    });
  }

  function capturePresetRects() {
    const rects = new Map();
    if (!ui.presetList || typeof ui.presetList.querySelectorAll !== 'function') return rects;
    ui.presetList.querySelectorAll('.preset-item').forEach((item) => {
      if (item.dataset && item.dataset.id && typeof item.getBoundingClientRect === 'function') {
        rects.set(item.dataset.id, item.getBoundingClientRect());
      }
    });
    return rects;
  }

  // FLIP: cards slide from their previous slot into the new order instead of snapping.
  function animatePresetFlip(previousRects) {
    if (!previousRects || !previousRects.size || multiPointReducedMotion()) return;
    if (!ui.presetList || typeof ui.presetList.querySelectorAll !== 'function') return;
    ui.presetList.querySelectorAll('.preset-item').forEach((item) => {
      const first = previousRects.get(item.dataset.id);
      if (!first || typeof item.animate !== 'function' || typeof item.getBoundingClientRect !== 'function') return;
      const last = item.getBoundingClientRect();
      const dx = first.left - last.left, dy = first.top - last.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      item.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    });
  }

  function ensurePresetDropIndicator() {
    if (presetDropIndicator && presetDropIndicator.isConnected !== false) return presetDropIndicator;
    if (!ui.presetList || typeof document.createElement !== 'function' || typeof ui.presetList.appendChild !== 'function') return null;
    const line = document.createElement('div');
    line.className = 'preset-drop-indicator';
    line.setAttribute('aria-hidden', 'true');
    line.hidden = true;
    line.style.position = 'absolute';
    line.style.height = '2px';
    line.style.borderRadius = '1px';
    line.style.pointerEvents = 'none';
    line.style.zIndex = '3';
    line.style.background = 'var(--btn-active-bg)';
    ui.presetList.appendChild(line);
    if (typeof getComputedStyle === 'function') {
      const computed = getComputedStyle(ui.presetList);
      if (computed && computed.position === 'static') ui.presetList.style.position = 'relative';
    }
    presetDropIndicator = line;
    return line;
  }

  function showPresetDropIndicator(targetButton, after) {
    const line = ensurePresetDropIndicator();
    if (!line || !targetButton || !ui.presetList) return;
    const listRect = ui.presetList.getBoundingClientRect();
    const rect = targetButton.getBoundingClientRect();
    const top = (after ? rect.bottom : rect.top) - listRect.top + (ui.presetList.scrollTop || 0) - 1;
    line.style.left = `${Math.max(0, rect.left - listRect.left)}px`;
    line.style.width = `${Math.max(0, rect.width)}px`;
    line.style.top = `${Math.round(top)}px`;
    line.hidden = false;
  }

  function hidePresetDropIndicator() {
    if (presetDropIndicator) presetDropIndicator.hidden = true;
  }

  function dropAfterTarget(targetButton, clientY) {
    if (!targetButton || typeof targetButton.getBoundingClientRect !== 'function') return false;
    const rect = targetButton.getBoundingClientRect();
    return clientY > rect.top + rect.height / 2;
  }

  function reorderPreset(source, target, entries, after) {
    if (!source || source === target || !entries.some((entry) => entry.id === source) || !entries.some((entry) => entry.id === target)) return;
    const previousRects = capturePresetRects();
    presetOrder = entries.map((item) => item.id).filter((id) => id !== source);
    const index = presetOrder.indexOf(target);
    presetOrder.splice(after ? index + 1 : index, 0, source);
    storeArray('velo-ae-preset-order', presetOrder);
    renderPresetList(previousRects);
  }

  // Native title tooltips on every card are noise; only truncated labels get one.
  function syncPresetTooltips() {
    if (!ui.presetList || typeof ui.presetList.querySelectorAll !== 'function') return;
    ui.presetList.querySelectorAll('.preset-item').forEach((item) => {
      const label = typeof item.querySelector === 'function' ? item.querySelector('.preset-label') : null;
      if (!label) return;
      if (label.scrollWidth > label.clientWidth) item.title = label.textContent;
      else if (typeof item.removeAttribute === 'function') item.removeAttribute('title');
      else item.title = '';
    });
  }

  let presetPointerDrag = null;
  let suppressPresetClick = false;

  function startPresetPointerDrag(event, entry, button, entries) {
    if (presetPointerDrag || event.button !== 0 || event.isPrimary === false) return;
    const pointerId = event.pointerId;
    let active = false;
    let targetId = null;
    let dropAfter = false;
    presetPointerDrag = { pointerId, button };
    try { button.setPointerCapture(pointerId); } catch (error) { /* pointerup on the card remains available */ }

    function finish(cancelled, pointEvent) {
      if (!presetPointerDrag || presetPointerDrag.pointerId !== pointerId) return;
      const target = !cancelled && pointEvent && document.elementFromPoint(pointEvent.clientX, pointEvent.clientY);
      const targetButton = target && target.closest('.preset-item');
      if (targetButton && ui.presetList.contains(targetButton)) {
        targetId = targetButton.dataset.id;
        dropAfter = dropAfterTarget(targetButton, pointEvent.clientY);
      } else if (!cancelled) {
        targetId = null;
      }
      if (active && pointEvent && pointEvent.cancelable !== false) pointEvent.preventDefault();
      presetPointerDrag = null;
      cancelActivePresetDrag = null;
      button.classList.remove('dragging');
      hidePresetDropIndicator();
      try { if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId); } catch (error) { /* capture is optional */ }
      if (!active) return;
      suppressPresetClick = true;
      setTimeout(() => { suppressPresetClick = false; }, 0);
      if (!cancelled) reorderPreset(entry.id, targetId, entries, dropAfter);
    }
    cancelActivePresetDrag = () => finish(true);
    button.addEventListener('pointermove', (moveEvent) => {
      if (!presetPointerDrag || presetPointerDrag.pointerId !== pointerId) return;
      if (!active && Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY) < 6) return;
      active = true;
      moveEvent.preventDefault();
      button.classList.add('dragging');
      const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
      const targetButton = target && target.closest('.preset-item');
      targetId = targetButton && ui.presetList.contains(targetButton) ? targetButton.dataset.id : null;
      if (targetButton && targetId !== entry.id) {
        dropAfter = dropAfterTarget(targetButton, moveEvent.clientY);
        showPresetDropIndicator(targetButton, dropAfter);
      } else {
        hidePresetDropIndicator();
      }
    });
    button.addEventListener('pointerup', (upEvent) => finish(false, upEvent));
    button.addEventListener('pointercancel', () => finish(true));
    button.addEventListener('lostpointercapture', () => finish(true));
  }

  function renderPresetList(flipFrom) {
    if (thumbnailFrame) cancelAnimationFrame(thumbnailFrame);
    thumbnailFrame = 0;
    presetCanvases = new Map();
    hidePresetDropIndicator();
    const fragment = document.createDocumentFragment();
    const entries = Object.entries(model.PRESETS).filter(([, preset]) => preset.mode === state.mode).map(([id, preset]) => ({ id, label: i18n.presetLabel(id, preset.label), state: model.presetState(id) }));
    userPresets.filter((preset) => model.normalize(preset.state).mode === state.mode).forEach((preset) => entries.push({ id: preset.id, label: preset.label, state: preset.state }));
    entries.sort((a, b) => {
      const ai = presetOrder.indexOf(a.id), bi = presetOrder.indexOf(b.id);
      return (ai < 0 ? 10000 : ai) - (bi < 0 ? 10000 : bi);
    });
    entries.filter((entry) => entry.state.mode === state.mode && !hiddenPresets.includes(entry.id)).forEach((entry) => {
      const button = document.createElement('button');
      button.className = 'preset-item';
      button.type = 'button';
      button.draggable = !window.CSInterface;
      button.dataset.id = entry.id;
      const canvas = document.createElement('canvas');
      const label = document.createElement('span');
      label.className = 'preset-label';
      label.textContent = entry.label;
      button.append(canvas, label);
      fragment.appendChild(button);
      presetCanvases.set(canvas, entry.state);
      button.addEventListener('click', (event) => {
        if (suppressPresetClick) {
          event.preventDefault();
          suppressPresetClick = false;
          return;
        }
        applyPreset(entry.id);
      });
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        contextPresetId = entry.id;
        disarmPresetDelete();
        ui.presetHide.hidden = !model.PRESETS[entry.id];
        ui.presetDelete.hidden = Boolean(model.PRESETS[entry.id]);
        closeAnchorMenu();
        placeContextMenu(ui.contextMenu, event.clientX, event.clientY, { width: 150, height: 90 });
      });
      if (window.CSInterface) button.addEventListener('pointerdown', (event) => startPresetPointerDrag(event, entry, button, entries));
      button.addEventListener('dragstart', (event) => {
        button.classList.add('dragging');
        event.dataTransfer.setData('text/x-velo-preset', entry.id);
      });
      button.addEventListener('dragend', () => {
        button.classList.remove('dragging');
        hidePresetDropIndicator();
      });
      button.addEventListener('dragover', (event) => {
        event.preventDefault();
        if (button.classList.contains('dragging')) return;
        showPresetDropIndicator(button, dropAfterTarget(button, event.clientY));
      });
      button.addEventListener('dragleave', hidePresetDropIndicator);
      button.addEventListener('drop', (event) => {
        event.preventDefault();
        const after = dropAfterTarget(button, event.clientY);
        hidePresetDropIndicator();
        reorderPreset(event.dataTransfer.getData('text/x-velo-preset'), entry.id, entries, after);
      });
    });
    ui.presetList.replaceChildren(fragment);
    presetDropIndicator = null;
    refreshPresetThumbnails();
    updatePresetSelection();
    syncPresetTooltips();
    animatePresetFlip(flipFrom);
  }

  function applyPreset(id) {
    const builtin = model.PRESETS[id];
    if (builtin) state = model.presetState(id);
    else {
      const custom = userPresets.find((preset) => preset.id === id);
      if (!custom) return;
      state = model.normalize(custom.state);
    }
    selectedPresetId = id;
    updatePresetSelection();
    updateControls();
    const label = builtin ? { key: `preset.${id}` } : userPresets.find((preset) => preset.id === id).label;
    showStatus('status.preset', { label });
  }

  // Structural check only (shape + finite numbers); value ranges are left to model.normalize.
  function structuralSegments(segments) {
    if (!Array.isArray(segments) || segments.length < 1) return false;
    return segments.every((segment) => Array.isArray(segment) && segment.length === 4
      && segment.every((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1])));
  }

  function segmentsExceedEditorRange(segments) {
    return Array.isArray(segments) && segments.some((segment) => Array.isArray(segment)
      && segment.some((point) => Array.isArray(point) && (point[0] < 0 || point[0] > 1 || point[1] < -8 || point[1] > 8)));
  }

  let spinnerStyleInjected = false;

  function ensureSpinnerKeyframes() {
    if (spinnerStyleInjected || !document.head || typeof document.createElement !== 'function') return;
    spinnerStyleInjected = true;
    const style = document.createElement('style');
    style.textContent = '@keyframes velo-btn-spin { to { transform: rotate(360deg); } } .reduce-motion .btn-spinner { animation-duration: 1600ms; }';
    document.head.appendChild(style);
  }

  function createButtonSpinner() {
    const spinner = document.createElement('span');
    spinner.className = 'btn-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    spinner.style.display = 'inline-block';
    spinner.style.width = '12px';
    spinner.style.height = '12px';
    spinner.style.marginRight = '6px';
    spinner.style.border = '1.5px solid currentColor';
    spinner.style.borderRightColor = 'transparent';
    spinner.style.borderRadius = '50%';
    spinner.style.verticalAlign = '-2px';
    spinner.style.animation = 'velo-btn-spin 700ms linear infinite';
    return spinner;
  }

  // Disable + lock width immediately so the button never shifts; only surface the spinner and
  // busy status after 300 ms, and keep the spinner up at least 500 ms once it appears.
  async function withButtonLoading(button, statusKey, task) {
    if (!button) return task();
    const previousMinWidth = button.style.minWidth || '';
    const width = button.offsetWidth;
    if (width) button.style.minWidth = `${width}px`;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    let spinner = null;
    let shownAt = 0;
    const timer = setTimeout(() => {
      shownAt = Date.now();
      showStatus(statusKey);
      if (typeof button.insertBefore === 'function') {
        ensureSpinnerKeyframes();
        spinner = createButtonSpinner();
        button.insertBefore(spinner, button.firstChild || null);
      }
    }, 300);
    try {
      return await task();
    } finally {
      clearTimeout(timer);
      if (shownAt) {
        const remaining = 500 - (Date.now() - shownAt);
        if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
      }
      if (spinner && typeof spinner.remove === 'function') spinner.remove();
      button.style.minWidth = previousMinWidth;
      button.disabled = false;
      if (typeof button.removeAttribute === 'function') button.removeAttribute('aria-busy');
    }
  }

  // ExtendScript's ES3 parser treats raw U+2028 / U+2029 as line terminators, which breaks any
  // string literal carrying them (preset names, property names). Escape them everywhere a script
  // is serialized or dispatched; the escape is idempotent so double-passing never corrupts text.
  function escapeScriptText(text) {
    return String(text).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }

  function scriptJson(value, space) {
    return escapeScriptText(JSON.stringify(value, null, space));
  }

  function hostCall(script) {
    return new Promise((resolve, reject) => {
      if (!window.CSInterface) { resolve(null); return; }
      const cs = new window.CSInterface();
      cs.evalScript(escapeScriptText(script), (result) => {
        if (result === undefined || result === null || result === '') { reject(translatedError('error.emptyHostResult')); return; }
        try { resolve(JSON.parse(result)); } catch (error) { reject(translatedError('error.invalidHostResponse', { detail: String(result).slice(0, 240) })); }
      });
    });
  }

  async function inspectHost(options) {
    const run = async () => {
      try {
        const result = await hostCall('VeloAE.inspect()');
        if (!result) { showStatus('status.browserPreview'); return null; }
        if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.inspectFailed');
        const skipped = (result.skipped || []).length;
        const key = result.canApply
          ? (skipped ? 'status.inspectReadySkipped' : 'status.inspectReady')
          : (skipped ? 'status.inspectUnavailableSkipped' : 'status.inspectUnavailable');
        showStatus(key, { propertyCount: result.propertyCount, segmentCount: result.segmentCount, skipped }, !result.canApply);
        hostInspection = result;
        requestDraw();
        return result;
      } catch (error) {
        hostInspection = null;
        requestDraw();
        showError(error, 'error.inspect');
        return null;
      }
    };
    if (options && options.loading === false) return run();
    if (ui.inspect && ui.inspect.disabled) return null;
    return withButtonLoading(ui.inspect, 'status.inspecting', run);
  }

  function inspectionDurationSec(inspection) {
    if (!inspection || typeof inspection !== 'object') return null;
    const direct = [inspection.durationSec, inspection.duration, inspection.spanSec, inspection.span];
    for (let i = 0; i < direct.length; i += 1) {
      if (Number.isFinite(direct[i]) && direct[i] > 0) return direct[i];
    }
    if (Number.isFinite(inspection.startTime) && Number.isFinite(inspection.endTime) && inspection.endTime > inspection.startTime) {
      return inspection.endTime - inspection.startTime;
    }
    const properties = Array.isArray(inspection.properties) ? inspection.properties : [];
    let longest = null;
    properties.forEach((prop) => {
      if (!prop || typeof prop !== 'object') return;
      let value = null;
      const candidates = [prop.durationSec, prop.duration, prop.spanSec, prop.span];
      for (let i = 0; i < candidates.length; i += 1) {
        if (Number.isFinite(candidates[i]) && candidates[i] > 0) { value = candidates[i]; break; }
      }
      if (value === null && Number.isFinite(prop.startTime) && Number.isFinite(prop.endTime) && prop.endTime > prop.startTime) {
        value = prop.endTime - prop.startTime;
      }
      if (value !== null && (longest === null || value > longest)) longest = value;
    });
    return longest;
  }

  function inspectionSpanFrames(inspection) {
    if (!inspection || typeof inspection !== 'object') return null;
    const directFrames = [inspection.dtFrames, inspection.spanFrames, inspection.frames];
    for (let i = 0; i < directFrames.length; i += 1) {
      if (Number.isFinite(directFrames[i]) && directFrames[i] > 0) return Math.round(directFrames[i]);
    }
    const properties = Array.isArray(inspection.properties) ? inspection.properties : [];
    let longestFrames = null;
    properties.forEach((prop) => {
      if (!prop || typeof prop !== 'object') return;
      const candidates = [prop.dtFrames, prop.spanFrames, prop.frames];
      for (let i = 0; i < candidates.length; i += 1) {
        if (Number.isFinite(candidates[i]) && candidates[i] > 0) {
          if (longestFrames === null || candidates[i] > longestFrames) longestFrames = candidates[i];
          break;
        }
      }
    });
    if (longestFrames !== null) return Math.round(longestFrames);
    const fps = Number.isFinite(inspection.fps) && inspection.fps > 0
      ? inspection.fps
      : (Number.isFinite(inspection.frameDuration) && inspection.frameDuration > 0 ? 1 / inspection.frameDuration : null);
    const durationSec = inspectionDurationSec(inspection);
    if (fps === null || durationSec === null) return null;
    const frames = Math.round(durationSec * fps);
    return frames > 0 ? frames : null;
  }

  // VeloPhysics plans in normalized time and VeloAE.applyPhysics rescales the plan onto
  // each real segment span, so when inspect() reports fps without a selection duration we
  // plan at the preview span in comp frames instead of giving up on sparse keys.
  function resolvePlanFrames(inspection, fallbackSec) {
    const exact = inspectionSpanFrames(inspection);
    if (exact !== null) return exact;
    if (!inspection || typeof inspection !== 'object') return null;
    const fps = Number.isFinite(inspection.fps) && inspection.fps > 0
      ? inspection.fps
      : (Number.isFinite(inspection.frameDuration) && inspection.frameDuration > 0 ? 1 / inspection.frameDuration : null);
    if (fps === null) return null;
    const seconds = Number.isFinite(fallbackSec) && fallbackSec > 0 ? fallbackSec : 2;
    const frames = Math.round(seconds * fps);
    return frames >= 2 ? frames : 2;
  }

  function physicsPlanFor(curveState, dtFrames) {
    if (!curveState) return null;
    // Non-standard easing-wheel shapes produce a sparse plan in every curve mode, Bezier included.
    const wheel = wheelEaseActive(curveState);
    if (!wheel && curveState.mode !== 'elastic' && curveState.mode !== 'bounce') return null;
    const frames = Math.round(Number(dtFrames));
    if (!Number.isFinite(frames) || frames < 2) return null;
    if (typeof model.physicsPlan === 'function') return model.physicsPlan(curveState, frames);
    const physics = window.VeloPhysics;
    if (!physics || typeof physics.plan !== 'function') return null;
    const params = wheel
      ? {
        side: curveState.direction === 'in' ? 'IN' : (curveState.direction === 'inout' ? 'INOUT' : 'OUT'),
        mode: curveState.ease_mode,
        overshoot: overshootScalar(curveState)
      }
      : (typeof model.toPhysicsParams === 'function'
        ? model.toPhysicsParams(curveState)
        : {
          direction: curveState.direction,
          amplitude: curveState.elastic_gain,
          frequency: curveState.frequency,
          decay: curveState.decay,
          stiff: physicsScalar(curveState, 'stiff'),
          settle: physicsScalar(curveState, 'settle'),
          restitution: curveState.restitution,
          period: curveState.bounce_period,
          heavy: physicsScalar(curveState, 'heavy'),
          first_bounce: physicsScalar(curveState, 'first_bounce')
        });
    return physics.plan(curveState.mode, 1, frames, params);
  }

  function validHandlePair(pair) {
    return Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]);
  }

  function physicsPlanState(plan) {
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.keys) || plan.keys.length === 0) return 'empty';
    if (plan.keys.length > 64) return 'invalid';
    if (!validHandlePair(plan.start) || !validHandlePair(plan.end)) return 'invalid';
    let previous = -Infinity;
    for (let i = 0; i < plan.keys.length; i += 1) {
      const key = plan.keys[i];
      if (!key || typeof key !== 'object' || !Number.isFinite(key.t) || !Number.isFinite(key.v)) return 'invalid';
      if (!(key.t > previous)) return 'invalid';
      if (!validHandlePair(key.hl) || !validHandlePair(key.hr)) return 'invalid';
      previous = key.t;
    }
    return 'ready';
  }

  // A linear easing-wheel plan has zero interior keys by design: VeloModel tags it with
  // plan.linear = true, and VeloAE.applyPhysics writes [t=0, t=dtFrames] from start/end handles,
  // producing a plain linear ease. Untagged empty plans stay 'empty' and fall back to baking.
  function isLinearPhysicsPlan(plan) {
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.keys) || plan.keys.length !== 0) return false;
    if (plan.linear !== true && plan.mode !== 'linear') return false;
    return validHandlePair(plan.start) && validHandlePair(plan.end);
  }

  function physicsPlanReady(plan) {
    return physicsPlanState(plan) === 'ready' || isLinearPhysicsPlan(plan);
  }

  // Returns false when the installed host script has no VeloAE.applyPhysics so the caller
  // can fall back to dense baking instead of surfacing a raw ExtendScript error.
  async function applyPhysicsPlan(plan, dtFrames) {
    showStatus('status.applyingPhysics');
    let result;
    try {
      result = await hostCall(`VeloAE.applyPhysics(${scriptJson({ plan, dtFrames })})`);
    } catch (error) {
      if (/applyPhysics/i.test(String(error && error.message))) return false;
      throw error;
    }
    if (!result) { showStatus('status.browserNoWrite'); return true; }
    if (!result.ok) {
      const message = String(result.error || '');
      if (/applyPhysics/i.test(message) && /undefined|not a function|missing/i.test(message)) return false;
      throw result.error ? new Error(result.error) : translatedError('error.invalidPhysicsPlan');
    }
    showStatus('status.appliedPhysics', { props: result.propertyCount, keys: result.createdKeys }, false, { warnings: hostWarnings(result), notices: hostNotices(result) });
    return true;
  }

  async function clearBakedKeys() {
    if (clearBakedBusy) return;
    clearBakedBusy = true;
    if (ui.clearBaked) ui.clearBaked.disabled = true;
    showStatus('status.clearingBaked');
    try {
      const result = await hostCall('VeloAE.clearBaked()');
      if (!result) { showStatus('status.browserNoWrite', {}, true); return; }
      if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.applyFailed');
      const removed = Number.isFinite(result.removed) ? result.removed : 0;
      const props = Number.isFinite(result.propertyCount) ? result.propertyCount : 0;
      if (removed > 0) showStatus('status.clearedBaked', { removed, props });
      else showStatus('status.noBakedKeys');
    } catch (error) {
      showError(error, 'error.apply');
    } finally {
      clearBakedBusy = false;
      if (ui.clearBaked) ui.clearBaked.disabled = false;
    }
  }

  async function readHostCurve() {
    if (ui.read && ui.read.disabled) return;
    await withButtonLoading(ui.read, 'status.reading', async () => {
      try {
        const result = await hostCall('VeloAE.readCurve()');
        if (!result) { showStatus('status.browserPreview'); return; }
        if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.invalidCurveJson');
        const rawSegments = result.curve && result.curve.segments;
        if (!result.curve || !structuralSegments(rawSegments)) throw translatedError('error.invalidCurveJson');
        const adjusted = Boolean(result.adjusted || result.curve.adjusted || segmentsExceedEditorRange(rawSegments));
        state = model.normalize({ mode: 'bezier', segments: rawSegments });
        editView = 'value';
        speedViewRange = null;
        clearPresetSelection();
        updateControls();
        const params = { name: result.curve.name, keys: (result.curve.keyTimes || []).length, deferred: result.deferredCount };
        const key = adjusted ? 'status.readAdjusted' : (result.deferredCount ? 'status.readDeferred' : 'status.read');
        showStatus(key, params);
      } catch (error) {
        showError(error, 'error.read');
      }
    });
  }

  function livePreviewEnabled() {
    return Boolean(settings.livePreview && window.CSInterface && livePreviewSupport !== false);
  }

  // Superset payload: applyPreview hosts that mirror VeloAE.apply read mode/samples/points/segments,
  // physics-aware hosts can also read plan/dtFrames.
  function livePreviewPayload() {
    const payload = { mode: state.mode, samples: model.sample(state, state.segments ? 1025 : 257).values };
    const wheel = wheelEaseActive(state);
    if (state.mode === 'bezier' && !wheel && state.segments) {
      payload.segments = model.serializable(state).segments;
      payload.hiddenAnchors = state.hiddenAnchors || [];
    } else if (state.mode === 'bezier' && !wheel) {
      payload.points = [state.x1, state.y1, state.x2, state.y2];
    } else if (sparseKeysEnabled()) {
      const dtFrames = resolvePlanFrames(hostInspection, preview.duration);
      const plan = dtFrames === null ? null : physicsPlanFor(state, dtFrames);
      if (physicsPlanReady(plan)) {
        payload.plan = plan;
        payload.dtFrames = dtFrames;
      }
    }
    return payload;
  }

  async function runLivePreview() {
    if (!livePreviewEnabled()) return;
    try {
      if (livePreviewActive) {
        await hostCall('VeloAE.revertPreview()');
        livePreviewActive = false;
      }
      const result = await hostCall(`VeloAE.applyPreview(${scriptJson(livePreviewPayload())})`);
      if (!result || result.ok === false) {
        livePreviewSupport = false;
        return;
      }
      livePreviewSupport = true;
      livePreviewActive = true;
    } catch (error) {
      // Older host without applyPreview/revertPreview: disable silently for this session.
      livePreviewSupport = false;
      livePreviewActive = false;
    }
  }

  function scheduleLivePreview() {
    if (!livePreviewEnabled()) return;
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(() => {
      livePreviewTimer = null;
      livePreviewQueue = livePreviewQueue.then(runLivePreview, runLivePreview);
    }, 120);
  }

  // Revert any live preview before the real write so the whole gesture is one AE undo step.
  function commitLivePreview() {
    clearTimeout(livePreviewTimer);
    livePreviewTimer = null;
    livePreviewQueue = livePreviewQueue.then(async () => {
      if (!livePreviewActive) return;
      try { await hostCall('VeloAE.revertPreview()'); } catch (error) { livePreviewSupport = false; }
      livePreviewActive = false;
    }, async () => {});
    return livePreviewQueue;
  }

  function finishGesturePreview(changed) {
    if (!livePreviewActive && livePreviewTimer === null) return;
    if (!changed || !livePreviewEnabled()) { commitLivePreview(); return; }
    commitLivePreview().then(() => applyHost());
  }

  async function applyHost() {
    if (ui.apply && ui.apply.disabled) return;
    await withButtonLoading(ui.apply, 'status.applying', async () => {
      try {
        await commitLivePreview();
        let inspection = null;
        if (settings.autoInspect) {
          inspection = await inspectHost({ loading: false });
          if (inspection && !inspection.canApply) return;
        }
        const wheel = wheelEaseActive(state);
        const physicsMode = state.mode === 'elastic' || state.mode === 'bounce' || wheel;
        const sparseRequested = physicsMode && sparseKeysEnabled() && Boolean(window.CSInterface);
        let fallbackBake = false;
        if (sparseRequested) {
          let dtFrames = resolvePlanFrames(inspection || hostInspection, preview.duration);
          if (dtFrames === null && !inspection) {
            inspection = await inspectHost({ loading: false });
            if (inspection && !inspection.canApply) return;
            dtFrames = resolvePlanFrames(inspection, preview.duration);
          }
          const plan = dtFrames === null ? null : physicsPlanFor(state, dtFrames);
          const planState = physicsPlanState(plan);
          if (planState === 'invalid') throw translatedError('error.invalidPhysicsPlan');
          if (physicsPlanReady(plan) && await applyPhysicsPlan(plan, dtFrames)) return;
          fallbackBake = true;
        }
        const payload = {
          mode: state.mode,
          samples: model.sample(state, state.segments ? 1025 : 257).values,
          endValue: typeof model.easeEndValue === 'function' ? model.easeEndValue(state) : 1
        };
        if (state.mode === 'bezier' && !wheel && state.segments) {
          payload.segments = model.serializable(state).segments;
          payload.hiddenAnchors = state.hiddenAnchors || [];
        } else if (state.mode === 'bezier' && !wheel) {
          payload.points = [state.x1, state.y1, state.x2, state.y2];
        }
        const result = await hostCall(`VeloAE.apply(${scriptJson(payload)})`);
        if (!result) { showStatus('status.browserNoWrite'); return; }
        if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.applyFailed');
        const hostDetail = { warnings: hostWarnings(result), notices: hostNotices(result) };
        if (fallbackBake) {
          showStatus('status.physicsFallbackBake', { segmentCount: result.segmentCount, createdKeys: result.createdKeys }, false, hostDetail);
        } else if (result.shapePreservedSegments) {
          showStatus('status.appliedMixed', result, false, hostDetail);
        } else if (result.nativeSegments) {
          showStatus('status.appliedNative', result, false, hostDetail);
        } else {
          showStatus('status.applied', { segmentCount: result.segmentCount, createdKeys: result.createdKeys }, false, hostDetail);
        }
      } catch (error) {
        showError(error, 'error.apply');
      }
    });
  }

  function updateEaseBuffer() {
    const count = easeBuffer ? easeBuffer.groups.reduce((sum, group) => sum + group.keys.length, 0) : 0;
    const text = easeBuffer ? i18n.t('ease.count', { count, properties: easeBuffer.groups.length }) : i18n.t('ease.emptyCount');
    if (ui.easeCount.textContent !== text) ui.easeCount.textContent = text;
    ui.easePaste.disabled = !easeBuffer;
    ui.valuePaste.disabled = !easeBuffer;
    ui.easeClear.disabled = !easeBuffer;
    ui.easePass.setAttribute('aria-pressed', String(preservePassthrough));
  }

  // One-shot confirmation pulse on the EaseCopy counter; slider readouts stay unanimated.
  function pulseEaseCount() {
    const node = ui.easeCount;
    if (!node || multiPointReducedMotion()) return;
    if (typeof node.animate === 'function') {
      node.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
        { duration: 240, easing: 'ease-out' }
      );
      return;
    }
    node.style.transition = 'transform 120ms ease-out';
    node.style.transform = 'scale(1.12)';
    setTimeout(() => { node.style.transform = 'scale(1)'; }, 120);
    setTimeout(() => { node.style.transition = ''; node.style.transform = ''; }, 260);
  }

  async function copyEaseKeyframes() {
    try {
      const result = await hostCall('VeloAE.easeCopyCopy()');
      if (!result) { showStatus('status.browserPreview', {}, true); return; }
      if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.copyKeysFailed');
      easeBuffer = { format: 'velo-ae-easecopy', version: 1, groups: result.groups };
      updateEaseBuffer();
      pulseEaseCount();
      showStatus('status.easeCopied', { count: result.keyCount });
    } catch (error) { showError(error, 'error.easeCopy'); }
  }

  async function pasteEaseKeyframes(kind) {
    if (!easeBuffer) { showStatus('status.easeEmpty', {}, true); return; }
    try {
      const payload = { kind, preserve: preservePassthrough, groups: easeBuffer.groups };
      const result = await hostCall(`VeloAE.easeCopyPaste(${scriptJson(payload)})`);
      if (!result) { showStatus('status.browserNoWrite', {}, true); return; }
      if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.pasteKeysFailed');
      showStatus(kind === 'ease' ? 'status.easePastedEase' : 'status.easePastedValue', { count: result.changed });
    } catch (error) { showError(error, 'error.easePaste'); }
  }

  function copyText(text) {
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      return copied ? Promise.resolve() : Promise.reject(translatedError('error.copyFailed'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { return navigator.clipboard.writeText(text).catch(fallback); } catch (error) { return fallback(); }
    }
    return fallback();
  }

  function readText() {
    const fallback = () => Promise.resolve(window.prompt(i18n.t('prompt.pasteJson'), ''));
    if (navigator.clipboard && navigator.clipboard.readText) {
      try { return navigator.clipboard.readText().catch(fallback); } catch (error) { return fallback(); }
    }
    return fallback();
  }

  const HANDLE_HIT_RADIUS = 16;

  // Physics handles are 8px squares (or r=5 circles); keep a half-handle margin inside the
  // plot so decay (u = 1) and long bounce periods (u > 1) never hang over the right edge.
  function clampHandlePoint(x, y, metrics) {
    const marginX = Math.min(6, metrics.width / 2);
    const marginY = Math.min(6, metrics.height / 2);
    return [
      model.clamp(x, metrics.left + marginX, metrics.left + metrics.width - marginX),
      model.clamp(y, metrics.top + marginY, metrics.top + metrics.height - marginY)
    ];
  }

  function rawPhysicsHandleX(kind) {
    if (kind === 'elastic_control') return 0.5 / state.frequency;
    if (kind === 'bounce_control') return state.bounce_period * (state.restitution + 1) * 0.5;
    return null;
  }

  function physicsHandlePoints(metrics) {
    const range = metrics.valueRange;
    if (state.mode === 'elastic') {
      const gain = state.elastic_gain;
      return {
        control: clampHandlePoint(metrics.left + rawPhysicsHandleX('elastic_control') * metrics.width, toY(state.direction === 'in' ? gain : 1 - gain, range, metrics), metrics),
        decay: clampHandlePoint(metrics.left + metrics.width, toY((state.decay - 1) / 19, range, metrics), metrics)
      };
    }
    if (state.mode === 'bounce') {
      const c = state.restitution;
      return {
        control: clampHandlePoint(metrics.left + rawPhysicsHandleX('bounce_control') * metrics.width, toY(1 - c * c, range, metrics), metrics)
      };
    }
    return null;
  }

  function handlePointFor(target, metrics) {
    if (!target || wheelEaseActive(state)) return null;
    if (target.kind === 'multiHandle') {
      const anchor = multiBezierPositions(metrics).find((item) => item.index === target.segmentIndex + (target.pointIndex === 2 ? 1 : 0));
      if (!anchor) return null;
      return target.pointIndex === 2 ? anchor.incoming : anchor.outgoing;
    }
    if (target.kind === 'multiAnchor') {
      const anchor = multiBezierPositions(metrics).find((item) => item.index === target.anchorIndex);
      return anchor ? anchor.point : null;
    }
    if (target.kind === 'bezier1' || target.kind === 'bezier2') {
      const points = bezierHandlePositions(metrics);
      return target.kind === 'bezier1' ? points.first : points.second;
    }
    if (target.kind === 'elastic_control' || target.kind === 'elastic_decay' || target.kind === 'bounce_control') {
      const handles = physicsHandlePoints(metrics);
      if (!handles) return null;
      return target.kind === 'elastic_decay' ? handles.decay : handles.control;
    }
    return null;
  }

  function dragReadoutText() {
    if (!drag) return '';
    if (drag.kind === 'bezier1' || drag.kind === 'bezier2') {
      const suffix = drag.kind === 'bezier1' ? '1' : '2';
      const x = state['x' + suffix], y = state['y' + suffix];
      return editView === 'speed' ? `v ${y.toFixed(3)}` : `x${suffix} ${x.toFixed(3)}   y${suffix} ${y.toFixed(3)}`;
    }
    if (drag.kind === 'multiHandle') {
      const segment = state.segments && state.segments[drag.segmentIndex];
      const point = segment && segment[drag.pointIndex];
      if (!point) return '';
      if (editView === 'speed') return `v ${model.segmentSpeedAt(segment, drag.pointIndex === 1 ? 0 : 1).toFixed(3)}`;
      return `x ${point[0].toFixed(3)}   y ${point[1].toFixed(3)}`;
    }
    if (drag.kind === 'multiAnchor') {
      const segment = state.segments && state.segments[drag.anchorIndex];
      return segment ? `x ${segment[0][0].toFixed(3)}   y ${segment[0][1].toFixed(3)}` : '';
    }
    if (drag.kind === 'elastic_control') {
      return `${t('param.amplitude', 'Amplitude')} ${state.elastic_gain.toFixed(2)}   ${t('param.frequency', 'Frequency')} ${state.frequency.toFixed(2)}`;
    }
    if (drag.kind === 'elastic_decay') {
      return `Decay ${state.decay.toFixed(1)}`;
    }
    if (drag.kind === 'bounce_control') {
      return `${t('param.restitution', 'Restitution')} ${state.restitution.toFixed(2)}   ${t('param.period', 'Period')} ${state.bounce_period.toFixed(2)}`;
    }
    return '';
  }

  function ensureDragReadout() {
    let node = ui.dragReadout;
    if (node && node.isConnected !== false) return node;
    if (!ui.wrapper || typeof document.createElement !== 'function' || typeof ui.wrapper.appendChild !== 'function') return null;
    node = document.createElement('div');
    node.id = 'dragReadout';
    node.className = 'drag-readout';
    node.setAttribute('aria-hidden', 'true');
    node.hidden = true;
    node.style.position = 'absolute';
    node.style.left = '0';
    node.style.top = '0';
    node.style.padding = '3px 7px';
    node.style.borderRadius = '6px';
    node.style.fontSize = '11px';
    node.style.lineHeight = '1.3';
    node.style.fontVariantNumeric = 'tabular-nums';
    node.style.pointerEvents = 'none';
    node.style.zIndex = '4';
    node.style.whiteSpace = 'nowrap';
    node.style.color = 'var(--text-primary, #e6e6e6)';
    node.style.background = 'var(--bg-elevated, rgba(34,34,34,0.92))';
    node.style.border = '1px solid var(--border-color, #484848)';
    ui.wrapper.appendChild(node);
    ui.dragReadout = node;
    return node;
  }

  function updateDragReadout(metrics, localX, localY) {
    const node = ensureDragReadout();
    if (!node) return;
    const text = dragReadoutText();
    if (!text) { node.hidden = true; return; }
    node.textContent = text;
    node.hidden = false;
    const width = node.offsetWidth || 88;
    const height = node.offsetHeight || 20;
    const maxX = Math.max(8, metrics.rect.width - width - 8);
    const maxY = Math.max(8, metrics.rect.height - height - 8);
    const x = model.clamp(localX + 12, 8, maxX);
    const y = model.clamp(localY - 28, 8, maxY);
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(y)}px`;
  }

  function hideDragReadout() {
    if (ui.dragReadout) ui.dragReadout.hidden = true;
  }

  function findHandle(x, y) {
    const metrics = graphMetrics();
    const candidates = [];
    // Wheel ease shapes are generated from ease_mode + direction + overshoot; stored Bezier
    // and physics handles do not drive them, so nothing on the curve is draggable.
    if (wheelEaseActive(state)) return null;
    if (state.mode === 'bezier' && state.segments) {
      multiBezierPositions(metrics).forEach((anchor) => {
        if (anchor.incoming) candidates.push({ kind: 'multiHandle', segmentIndex: anchor.index - 1, pointIndex: 2, x: anchor.incoming[0], y: anchor.incoming[1] });
        if (anchor.outgoing) candidates.push({ kind: 'multiHandle', segmentIndex: anchor.index, pointIndex: 1, x: anchor.outgoing[0], y: anchor.outgoing[1] });
        if (anchor.index > 0 && anchor.index < state.segments.length) candidates.push({ kind: 'multiAnchor', anchorIndex: anchor.index, x: anchor.point[0], y: anchor.point[1] });
      });
    } else if (state.mode === 'bezier') {
      const points = bezierHandlePositions(metrics);
      candidates.push({ kind: 'bezier1', x: points.first[0], y: points.first[1] });
      candidates.push({ kind: 'bezier2', x: points.second[0], y: points.second[1] });
    } else if (state.mode === 'elastic') {
      const handles = physicsHandlePoints(metrics);
      candidates.push({ kind: 'elastic_control', x: handles.control[0], y: handles.control[1] });
      candidates.push({ kind: 'elastic_decay', x: handles.decay[0], y: handles.decay[1] });
    } else {
      const handles = physicsHandlePoints(metrics);
      candidates.push({ kind: 'bounce_control', x: handles.control[0], y: handles.control[1] });
    }
    let nearest = null;
    let distance = Infinity;
    candidates.forEach((candidate) => {
      const current = Math.hypot(x - candidate.x, y - candidate.y);
      if (current < distance) { nearest = candidate; distance = current; }
    });
    return distance <= HANDLE_HIT_RADIUS ? nearest : null;
  }

  function updateFromPointer(event) {
    if (event.type === 'mousemove' && performance.now() - lastPointerMoveTime < 400) return;
    if (event.type === 'pointermove') lastPointerMoveTime = performance.now();
    const pointerId = event.pointerId === undefined ? 1 : event.pointerId;
    if (!drag || pointerId !== drag.pointerId || event.isPrimary === false) return;
    const metrics = graphMetrics();
    const x = clamp01((event.clientX - metrics.rect.left - metrics.left) / metrics.width);
    const speedView = state.mode === 'bezier' && editView === 'speed';
    const range = speedView ? metrics.speedRange : metrics.valueRange;
    const pointerY = event.clientY - metrics.rect.top;
    const rawY = range[0] + (1 - (pointerY - metrics.top) / metrics.height) * (range[1] - range[0]);
    const y = speedView ? speedPointerValue(rawY, pointerY, metrics) : rawY;
    if (speedView) drag.snapZero = Math.abs(pointerY - toY(0, metrics.speedRange, metrics)) <= 8;
    drag.snapTangent = false;
    if (drag.kind === 'multiHandle') {
      const segment = state.segments[drag.segmentIndex], pointIndex = drag.pointIndex;
      const gap = Math.min(0.001, (segment[3][0] - segment[0][0]) * 0.01);
      const minimumX = pointIndex === 1 ? segment[0][0] + gap : segment[0][0];
      const maximumX = pointIndex === 2 ? segment[3][0] - gap : segment[3][0];
      const handleX = model.clamp(x, minimumX, maximumX);
      let handleY = y;
      if (speedView) {
        const anchor = pointIndex === 1 ? segment[0] : segment[3];
        handleY = anchor[1] + (pointIndex === 1 ? 1 : -1) * y * (handleX - anchor[0]) / 3;
      }
      const snapRange = speedView ? metrics.valueRange : range;
      const snap = model.snapHandleToTangent(state, drag.segmentIndex, pointIndex, handleX, model.clamp(handleY, -8, 8), metrics.width, metrics.height / (snapRange[1] - snapRange[0]));
      segment[pointIndex] = [model.clamp(snap.point[0], minimumX, maximumX), snap.point[1]];
      drag.snapTangent = snap.snapped;
      if (snap.snapped) {
        const anchorIndex = drag.segmentIndex + (drag.pointIndex === 2 ? 1 : 0);
        const anchor = multiBezierPositions(metrics).find((item) => item.index === anchorIndex);
        if (anchor) {
          ui.snapHint.style.left = `${model.clamp(anchor.point[0] + 12, 8, Math.max(8, metrics.rect.width - 104))}px`;
          ui.snapHint.style.top = `${model.clamp(anchor.point[1] - 30, 8, Math.max(8, metrics.rect.height - 30))}px`;
        }
      }
    } else if (drag.kind === 'multiAnchor') {
      const index = drag.anchorIndex;
      const previous = state.segments[index - 1], following = state.segments[index];
      const old = previous[3];
      const nextX = model.clamp(x, previous[0][0] + 0.001, following[3][0] - 0.001);
      const nextY = model.clamp(y, -8, 8);
      const dx = nextX - old[0], dy = nextY - old[1];
      previous[3] = [nextX, nextY];
      following[0] = [nextX, nextY];
      previous[2] = [model.clamp(previous[2][0] + dx, previous[0][0], nextX), model.clamp(previous[2][1] + dy, -8, 8)];
      following[1] = [model.clamp(following[1][0] + dx, nextX, following[3][0]), model.clamp(following[1][1] + dy, -8, 8)];
    } else if (drag.kind === 'bezier1' || drag.kind === 'bezier2') {
      const suffix = drag.kind === 'bezier1' ? '1' : '2';
      state['x' + suffix] = x;
      if (speedView && suffix === '1') state.y1 = model.clamp(y * x, -8, 8);
      else if (speedView) state.y2 = model.clamp(1 - y * (1 - x), -8, 8);
      else state['y' + suffix] = model.clamp(y, -8, 8);
    } else if (drag.kind === 'elastic_control') {
      const ux = model.clamp(x + (drag.grabOffsetX || 0), 0.05, 1);
      state.frequency = 0.5 / Math.max(0.001, ux);
      state.elastic_gain = state.direction === 'in' ? clamp01(y) : 1 - clamp01(y);
    } else if (drag.kind === 'elastic_decay') {
      state.decay = state.direction === 'in' ? 19 * (1 - clamp01(y)) + 1 : 19 * clamp01(y) + 1;
    } else {
      const ux = model.clamp(x + (drag.grabOffsetX || 0), 0.0001, 2);
      const restitution = Math.sqrt(1 - clamp01(y));
      state.restitution = model.clamp(restitution, 0, Math.sqrt(0.999));
      state.bounce_period = 2 * ux / (state.restitution + 1);
    }
    clearPresetSelection();
    const handlePoint = handlePointFor(drag, metrics);
    if (handlePoint) { drag.handleX = handlePoint[0]; drag.handleY = handlePoint[1]; }
    drag.pointerX = event.clientX - metrics.rect.left;
    drag.pointerY = pointerY;
    updateControls();
    updateDragReadout(metrics, drag.pointerX, drag.pointerY);
    scheduleLivePreview();
  }

  function updateCanvasHover(event) {
    if (drag) return;
    const rect = ui.canvas.getBoundingClientRect();
    const handle = findHandle(event.clientX - rect.left, event.clientY - rect.top);
    const changed = Boolean(handle) !== Boolean(hoverTarget)
      || (handle && hoverTarget && (handle.x !== hoverTarget.x || handle.y !== hoverTarget.y));
    hoverTarget = handle;
    ui.canvas.style.cursor = handle ? 'grab' : '';
    if (changed) requestDraw();
  }

  function clearCanvasHover() {
    if (!hoverTarget) return;
    hoverTarget = null;
    if (!drag) ui.canvas.style.cursor = '';
    requestDraw();
  }

  function startDrag(event) {
    if (drag || event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
    const rect = ui.canvas.getBoundingClientRect();
    const handle = findHandle(event.clientX - rect.left, event.clientY - rect.top);
    if (!handle) return;
    event.preventDefault();
    drag = Object.assign({}, handle, { before: stateText(), pointerId: event.pointerId === undefined ? 1 : event.pointerId });
    hoverTarget = null;
    ui.canvas.style.cursor = 'grabbing';
    const metrics = graphMetrics();
    if (state.mode === 'bezier' && editView === 'speed') {
      drag.speedRange = metrics.speedRange.slice();
    }
    // A physics handle clamped to the plot edge sits left of its raw u; keep that offset so
    // grabbing it does not snap frequency or bounce_period to the clamped position.
    const rawX = rawPhysicsHandleX(handle.kind);
    if (rawX !== null && metrics.width > 0) {
      drag.grabOffsetX = rawX - clamp01((event.clientX - rect.left - metrics.left) / metrics.width);
    }
    try { ui.canvas.setPointerCapture(drag.pointerId); } catch (error) { /* document-level move/up remains available */ }
    updateFromPointer(event);
  }

  const systemMotionPreference = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function multiPointReducedMotion() {
    return settings.reduceMotion || Boolean(systemMotionPreference && systemMotionPreference.matches);
  }

  function finishMultiPointClose() {
    clearTimeout(multiPointCloseTimer);
    multiPointCloseTimer = 0;
    multiPointOpen = false;
    multiPointClosing = false;
    ui.multiModal.classList.remove('opening', 'visible', 'closing');
    ui.multiModal.hidden = true;
    const previous = multiPointFocusReturn;
    multiPointFocusReturn = null;
    const target = previous && previous.isConnected && previous !== document.body ? previous : document.querySelector('.mode-btn.active');
    if (target && target.isConnected) {
      try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
    }
  }

  function settleMultiPointMotion() {
    if (multiPointClosing && multiPointReducedMotion()) finishMultiPointClose();
    if (toastClosing && multiPointReducedMotion()) finishToastClose();
  }

  if (systemMotionPreference) {
    if (systemMotionPreference.addEventListener) systemMotionPreference.addEventListener('change', settleMultiPointMotion);
    else if (systemMotionPreference.addListener) systemMotionPreference.addListener(settleMultiPointMotion);
  }

  function openMultiPointDialog() {
    if (multiPointOpen && !multiPointClosing) return;
    clearTimeout(multiPointCloseTimer);
    multiPointCloseTimer = 0;
    closeAnchorMenu();
    ui.contextMenu.hidden = true;
    if (!multiPointOpen) multiPointFocusReturn = document.activeElement;
    multiPointOpen = true;
    multiPointClosing = false;
    ui.multiMessage.textContent = i18n.t('dialog.multiPointMode');
    const wasHidden = ui.multiModal.hidden;
    ui.multiModal.hidden = false;
    ui.multiModal.classList.remove('closing');
    ui.multiModal.classList.add('opening');
    if (!multiPointReducedMotion() && wasHidden) void ui.multiModal.offsetWidth;
    ui.multiModal.classList.add('visible');
    ui.multiModal.classList.remove('opening');
    ui.multiSwitch.focus();
    showStatus('status.multiPointUnavailable');
  }

  function closeMultiPointDialog() {
    if (!multiPointOpen || multiPointClosing) return;
    multiPointClosing = true;
    clearTimeout(multiPointCloseTimer);
    ui.multiModal.classList.remove('opening', 'visible');
    if (multiPointReducedMotion()) {
      finishMultiPointClose();
      return;
    }
    ui.multiModal.classList.add('closing');
    multiPointCloseTimer = setTimeout(finishMultiPointClose, 160);
  }

  function switchToMultiPointValue() {
    if (!multiPointOpen || multiPointClosing) return;
    state.mode = 'bezier';
    editView = 'value';
    closeMultiPointDialog();
    clearPresetSelection();
    updateControls();
    renderPresetList();
    showStatus('status.multiPointReady');
  }

  ui.multiClose.addEventListener('click', closeMultiPointDialog);
  ui.multiCancel.addEventListener('click', closeMultiPointDialog);
  ui.multiSwitch.addEventListener('click', switchToMultiPointValue);
  ui.multiModal.addEventListener('click', (event) => { if (event.target === ui.multiModal) closeMultiPointDialog(); });

  function addPoint(event) {
    if (drag) return;
    if (state.mode !== 'bezier') {
      openMultiPointDialog();
      return;
    }
    // Wheel ease shapes ignore state.segments, so splitting would mutate an invisible curve.
    if (state.ease_mode && state.ease_mode !== 'standard') {
      showStatus('status.mode', { mode: { key: `mode.${state.ease_mode}` } });
      return;
    }
    const rect = ui.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    if (findHandle(x, y)) return;
    const metrics = graphMetrics();
    const u = (x - metrics.left) / metrics.width;
    if (u <= 0 || u >= 1) return;
    event.preventDefault();
    const before = state.segments ? state.segments.length : 1;
    const next = model.splitAt(state, u);
    if ((next.segments ? next.segments.length : 1) === before) {
      if (before >= model.MAX_SEGMENTS) showStatus('status.pointLimit', { count: model.MAX_SEGMENTS + 1 }, true);
      else showStatus('status.pointTooClose');
      return;
    }
    state = next;
    clearPresetSelection();
    updateControls();
    showStatus('status.pointAdded', { count: model.visibleAnchorCount(state) });
  }

  function closeAnchorMenu() {
    ui.anchorMenu.hidden = true;
    contextAnchorIndex = null;
  }

  function placeContextMenu(menu, clientX, clientY, fallbackSize) {
    if (!menu) return { x: 0, y: 0, originX: 'left', originY: 'top' };
    const margin = 8;
    const fallback = fallbackSize || { width: 176, height: 132 };
    menu.hidden = false;
    const measuredWidth = Math.max(menu.offsetWidth || 0, menu.scrollWidth || 0);
    const measuredHeight = Math.max(menu.offsetHeight || 0, menu.scrollHeight || 0);
    const width = measuredWidth > 0 ? measuredWidth : fallback.width;
    const height = measuredHeight > 0 ? measuredHeight : fallback.height;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const flipX = clientX + width + margin > viewportWidth && clientX - width - margin >= 0;
    const flipY = clientY + height + margin > viewportHeight && clientY - height - margin >= 0;
    const maxX = Math.max(margin, viewportWidth - width - margin);
    const maxY = Math.max(margin, viewportHeight - height - margin);
    const x = model.clamp(flipX ? clientX - width : clientX, margin, maxX);
    const y = model.clamp(flipY ? clientY - height : clientY, margin, maxY);
    const originX = flipX || (clientX + width + margin > viewportWidth && x + width <= clientX + margin) ? 'right' : 'left';
    const originY = flipY || (clientY + height + margin > viewportHeight && y + height <= clientY + margin) ? 'bottom' : 'top';
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(y)}px`;
    menu.style.setProperty('--menu-origin-x', originX);
    menu.style.setProperty('--menu-origin-y', originY);
    return { x, y, originX, originY };
  }

  function applyAnchorAction(action) {
    if (contextAnchorIndex === null || wheelEaseActive(state)) return;
    const index = contextAnchorIndex;
    if (action === 'smooth') state = model.smoothAnchor(state, index);
    else state = model.removeAnchor(state, index, action === 'preserve');
    closeAnchorMenu();
    clearPresetSelection();
    updateControls();
    if (action === 'smooth') showStatus('status.pointSmoothed');
    else if (action === 'preserve') showStatus('status.pointPreserved', { count: model.visibleAnchorCount(state) });
    else showStatus('status.pointDeleted');
  }

  function deletePoint(event) {
    if (state.mode !== 'bezier' || !state.segments || editView !== 'value' || wheelEaseActive(state)) {
      closeAnchorMenu();
      return;
    }
    const rect = ui.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const metrics = graphMetrics();
    const anchors = multiBezierPositions(metrics);
    let nearest = null, distance = Infinity;
    anchors.slice(1, -1).forEach((anchor) => {
      const current = Math.hypot(x - anchor.point[0], y - anchor.point[1]);
      if (current < distance) { nearest = anchor; distance = current; }
    });
    if (!nearest || distance > HANDLE_HIT_RADIUS) { closeAnchorMenu(); return; }
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) {
      state = model.removeAnchor(state, nearest.index, true);
      closeAnchorMenu();
      clearPresetSelection();
      updateControls();
      showStatus('status.pointPreserved', { count: model.visibleAnchorCount(state) });
      return;
    }
    contextAnchorIndex = nearest.index;
    ui.contextMenu.hidden = true;
    placeContextMenu(ui.anchorMenu, event.clientX, event.clientY, { width: 188, height: 132 });
  }

  ui.canvas.addEventListener('pointerdown', startDrag);
  ui.canvas.addEventListener('mousedown', startDrag);
  ui.canvas.addEventListener('pointermove', updateCanvasHover);
  ui.canvas.addEventListener('pointerleave', clearCanvasHover);
  ui.canvas.addEventListener('dblclick', addPoint);
  ui.canvas.addEventListener('contextmenu', deletePoint);
  document.addEventListener('pointermove', updateFromPointer);
  document.addEventListener('mousemove', updateFromPointer);
  function finishDrag(cancel) {
    if (!drag) return;
    const before = drag.before;
    const pointerId = drag.pointerId;
    const initialSpeedRange = drag.speedRange;
    const tangentSnapped = Boolean(drag.snapTangent);
    const finalSpeedRange = initialSpeedRange && !cancel ? graphMetrics().speedRange.slice() : null;
    if (initialSpeedRange) speedViewRange = cancel ? initialSpeedRange.slice() : finalSpeedRange;
    drag = null;
    ui.canvas.style.cursor = '';
    hideDragReadout();
    ui.snapHint.hidden = true;
    try { if (ui.canvas.hasPointerCapture(pointerId)) ui.canvas.releasePointerCapture(pointerId); } catch (error) { /* capture is optional */ }
    if (cancel) {
      const parsed = JSON.parse(before);
      state = model.normalize(parsed.state);
      updateControls();
      showStatus('status.dragCancelled');
    } else {
      requestDraw();
    }
    if (!cancel && tangentSnapped) showStatus('status.tangentSnapped');
    if (initialSpeedRange) speedViewRangeStateKey = curveStateKey();
    finishGesturePreview(!cancel && stateText() !== before);
  }
  document.addEventListener('pointerup', () => finishDrag(false));
  document.addEventListener('pointercancel', () => finishDrag(true));
  document.addEventListener('mouseup', () => finishDrag(false));
  ui.canvas.addEventListener('lostpointercapture', () => finishDrag(false));
  function changeSettings(patch) {
    const next = Object.assign({}, patch);
    if (next.language !== undefined) next.language = i18n.normalizeLanguage(next.language);
    const languageChanged = next.language !== undefined && next.language !== settings.language;
    const refreshThumbnails = ['themeColor', 'presetSize', 'location'].some((key) => next[key] !== undefined && next[key] !== settings[key]);
    settings = Object.assign({}, settings, next);
    if (languageChanged) applyLanguage(settings.language);
    saveSettings();
    updateControls();
    if (languageChanged) renderPresetList();
    if (refreshThumbnails) schedulePresetThumbnails();
  }

  function setSettingsPage(page) {
    document.querySelectorAll('.settings-tab').forEach((button) => {
      const active = button.dataset.settingsPage === page;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.settings-page').forEach((section) => { section.hidden = section.dataset.page !== page; });
  }

  function handleSettingsTabKeydown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const tabs = Array.from(document.querySelectorAll('.settings-tab'));
    const index = tabs.indexOf(event.currentTarget);
    if (index < 0 || tabs.length < 2) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(index + step + tabs.length) % tabs.length];
    setSettingsPage(next.dataset.settingsPage);
    next.focus();
  }

  function orderedPresetIds(order, userEntries) {
    const result = [];
    const seen = new Set();
    const available = new Set(Object.keys(model.PRESETS));
    userEntries.forEach((entry) => available.add(entry.id));
    function add(id) {
      if (typeof id !== 'string' || seen.has(id) || !available.has(id)) return;
      seen.add(id);
      result.push(id);
    }
    (Array.isArray(order) ? order : []).forEach(add);
    Object.keys(model.PRESETS).forEach(add);
    userEntries.forEach((entry) => add(entry.id));
    return result;
  }

  function presetExportData(userEntries, hiddenIds, order, exportedSettings) {
    const presets = Object.entries(model.PRESETS).map(([id, preset]) => ({
      id, label: preset.label, state: model.serializable(model.presetState(id))
    }));
    userEntries.forEach((entry) => presets.push({ id: entry.id, label: entry.label, state: entry.state }));
    const hiddenPresets = [];
    (Array.isArray(hiddenIds) ? hiddenIds : []).forEach((id) => {
      if (model.PRESETS[id] && !hiddenPresets.includes(id)) hiddenPresets.push(id);
    });
    const data = { format: 'velo-presets', version: 2, presets, hiddenPresets, presetOrder: orderedPresetIds(order, userEntries) };
    if (exportedSettings && typeof exportedSettings === 'object') {
      data.settings = { livePreview: Boolean(exportedSettings.livePreview) };
    }
    return data;
  }

  function allocateImportedId(usedIds, index) {
    const base = `preset_user_${Date.now()}_${index}`;
    let id = base;
    let suffix = 1;
    while (usedIds.has(id)) {
      id = `${base}_${suffix}`;
      suffix += 1;
    }
    return id;
  }

  function parsePresetImport(data, existing, idFactory) {
    const complete = Boolean(data && !Array.isArray(data) && typeof data === 'object' && data.format === 'velo-presets' && data.version === 2);
    if (!complete && data && !Array.isArray(data) && typeof data === 'object' && data.version !== undefined && data.version !== 1) {
      throw translatedError('error.invalidPresetFile');
    }
    const entries = Array.isArray(data) ? data : data && typeof data === 'object' ? data.presets : null;
    if (!Array.isArray(entries)) throw translatedError('error.invalidPresetFile');
    if (complete && (!Array.isArray(data.hiddenPresets) || !Array.isArray(data.presetOrder))) throw translatedError('error.invalidPresetFile');
    if (complete && data.settings !== undefined && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) {
      throw translatedError('error.invalidPresetFile');
    }

    const builtinIds = new Set(Object.keys(model.PRESETS));
    const easeModes = Array.isArray(model.EASE_MODES) ? model.EASE_MODES : null;
    const fileIds = new Set();
    const foundBuiltins = new Set();
    const usedIds = new Set(existing.map((entry) => entry.id));
    builtinIds.forEach((id) => usedIds.add(id));
    const idMap = new Map();
    const imported = [];
    const makeId = idFactory || allocateImportedId;
    const numericFields = ['x1', 'y1', 'x2', 'y2', 'elastic_gain', 'frequency', 'decay', 'restitution', 'bounce_period', 'precision', 'stiff', 'settle', 'heavy', 'first_bounce', 'overshoot'];

    entries.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw translatedError('error.presetMissing', { index: index + 1 });
      const curve = complete ? entry.state : entry.state || entry.curve;
      const label = complete ? entry.label : entry.label || entry.name;
      if (!curve || typeof curve !== 'object' || Array.isArray(curve) || typeof label !== 'string' || !label.trim()) {
        throw translatedError('error.presetMissing', { index: index + 1 });
      }
      if (complete) {
        if (typeof entry.id !== 'string' || !entry.id || fileIds.has(entry.id)) throw translatedError('error.invalidPresetFile');
        if (!builtinIds.has(entry.id) && !/^preset_user_[A-Za-z0-9_-]+$/.test(entry.id)) throw translatedError('error.invalidPresetFile');
        if (curve.mode !== undefined && !['bezier', 'elastic', 'bounce'].includes(curve.mode)) throw translatedError('error.invalidPresetFile');
        if (curve.direction !== undefined && !['in', 'out', 'inout'].includes(curve.direction)) throw translatedError('error.invalidPresetFile');
        numericFields.forEach((key) => {
          if (curve[key] !== undefined && (typeof curve[key] !== 'number' || !isFinite(curve[key]))) throw translatedError('error.invalidPresetFile');
        });
        if (curve.sparse_keys !== undefined && typeof curve.sparse_keys !== 'boolean') throw translatedError('error.invalidPresetFile');
        if (easeModes && curve.ease_mode !== undefined && !easeModes.includes(curve.ease_mode)) throw translatedError('error.invalidPresetFile');
        if (curve.segments !== undefined && !model.validSegments(curve.segments)) throw translatedError('error.invalidPresetFile');
        fileIds.add(entry.id);
      }
      const serialized = model.serializable(curve);
      if (complete && builtinIds.has(entry.id)) {
        foundBuiltins.add(entry.id);
        idMap.set(entry.id, entry.id);
        return;
      }
      let id = complete && !usedIds.has(entry.id) ? entry.id : makeId(usedIds, index);
      usedIds.add(id);
      imported.push({ id, label: label.slice(0, 80), state: serialized });
      if (complete) idMap.set(entry.id, id);
    });

    const userPresets = existing.concat(imported);
    if (userPresets.length > 32) throw translatedError('error.invalidPresetFile');
    if (!complete) return { userPresets, importedCount: imported.length, configuration: false };
    if (foundBuiltins.size !== builtinIds.size || Array.from(builtinIds).some((id) => !foundBuiltins.has(id))) throw translatedError('error.invalidPresetFile');

    const hiddenPresets = [];
    data.hiddenPresets.forEach((id) => {
      if (typeof id !== 'string' || !builtinIds.has(id)) throw translatedError('error.invalidPresetFile');
      if (!hiddenPresets.includes(id)) hiddenPresets.push(id);
    });
    const mappedOrder = data.presetOrder.map((id) => {
      if (typeof id !== 'string' || !idMap.has(id)) throw translatedError('error.invalidPresetFile');
      return idMap.get(id);
    });
    const importedSettings = data.settings && typeof data.settings.livePreview === 'boolean'
      ? { livePreview: data.settings.livePreview }
      : null;
    return {
      userPresets,
      hiddenPresets,
      presetOrder: orderedPresetIds(mappedOrder, userPresets),
      importedCount: imported.length,
      configuration: true,
      settings: importedSettings
    };
  }

  async function exportPresets() {
    const data = presetExportData(userPresets, hiddenPresets, presetOrder, settings);
    const payload = JSON.stringify(data, null, 2);
    ui.exportPresets.disabled = true;
    try {
      const result = await hostCall(`VeloAE.exportPresetFile(${scriptJson(payload)})`);
      if (result) {
        if (!result.ok) throw result.error ? new Error(result.error) : translatedError('error.exportFailed');
        if (result.cancelled) {
          showStatus('status.exportCancelled');
          return;
        }
        ui.exportPath.hidden = false;
        ui.exportPath.textContent = i18n.t('status.exportedAt', { path: result.path });
        ui.exportPath.title = result.path;
        showStatus('status.exportedAt', { path: result.path });
        return;
      }
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Velo_Presets.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showStatus('status.exported', { count: data.presets.length });
    } catch (error) {
      showError(error, 'error.export');
    } finally {
      ui.exportPresets.disabled = false;
    }
  }

  async function importPresets(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const next = parsePresetImport(data, userPresets);
      userPresets = next.userPresets;
      if (next.configuration) {
        hiddenPresets = next.hiddenPresets;
        presetOrder = next.presetOrder;
        if (next.settings && typeof next.settings.livePreview === 'boolean' && next.settings.livePreview !== settings.livePreview) {
          if (!next.settings.livePreview) commitLivePreview();
          changeSettings({ livePreview: next.settings.livePreview });
        }
      }
      saveUserPresets();
      if (next.configuration) {
        storeArray('velo-ae-hidden-presets', hiddenPresets);
        storeArray('velo-ae-preset-order', presetOrder);
      }
      renderPresetList();
      showStatus('status.imported', { count: next.importedCount });
    } catch (error) {
      showError(error, 'error.import');
    } finally {
      ui.presetFile.value = '';
    }
  }

  function colorRgbToHex(rgb) {
    return `#${rgb.map((value) => Math.round(model.clamp(value, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
  }

  function colorHexToRgb(value) {
    const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
    if (!match) return null;
    let text = match[1];
    if (text.length === 3) text = text.split('').map((character) => character + character).join('');
    return [0, 2, 4].map((offset) => parseInt(text.slice(offset, offset + 2), 16));
  }

  function colorRgbToHsv(rgb) {
    const values = rgb.map((value) => value / 255);
    const maximum = Math.max(...values), minimum = Math.min(...values), delta = maximum - minimum;
    let hue = 0;
    if (delta) {
      const [r, g, b] = values;
      if (maximum === r) hue = (g - b) / delta % 6;
      else if (maximum === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue /= 6;
      if (hue < 0) hue += 1;
    }
    return { h: hue, s: maximum ? delta / maximum : 0, v: maximum };
  }

  function colorHsvToRgb(hsv) {
    const h = (hsv.h % 1) * 6, s = hsv.s, v = hsv.v;
    const index = Math.floor(h), fraction = h - index;
    const p = v * (1 - s), q = v * (1 - fraction * s), t = v * (1 - (1 - fraction) * s);
    const choices = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]];
    return choices[index % 6].map((value) => Math.round(value * 255));
  }

  function drawColorField() {
    if (!colorEditor) return;
    const canvas = ui.colorField, ctx = canvas.getContext('2d');
    const hsv = colorEditor.hsv;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = `hsl(${hsv.h * 360},100%,50%)`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const white = ctx.createLinearGradient(0, 0, canvas.width, 0);
    white.addColorStop(0, '#ffffff');
    white.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = white;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const black = ctx.createLinearGradient(0, 0, 0, canvas.height);
    black.addColorStop(0, 'rgba(0,0,0,0)');
    black.addColorStop(1, '#000000');
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const x = hsv.s * canvas.width, y = (1 - hsv.v) * canvas.height;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function updateColorDraft(skipHexInput) {
    if (!colorEditor) return;
    const rgb = colorHsvToRgb(colorEditor.hsv);
    colorEditor.hex = colorRgbToHex(rgb);
    setValue(ui.colorHue, Math.round(colorEditor.hsv.h * 360));
    setValue(ui.colorR, rgb[0]);
    setValue(ui.colorG, rgb[1]);
    setValue(ui.colorB, rgb[2]);
    if (!skipHexInput) setValue(ui.colorHex, colorEditor.hex);
    ui.colorPreview.style.background = colorEditor.hex;
    ui.colorError.hidden = true;
    ui.colorApply.disabled = false;
    drawColorField();
    settings[colorEditor.target] = colorEditor.hex;
    updateControls();
    schedulePresetThumbnails();
  }

  function setColorDraft(value, skipHexInput) {
    if (!colorEditor) return false;
    const rgb = colorHexToRgb(value);
    if (!rgb) {
      ui.colorError.hidden = false;
      ui.colorApply.disabled = true;
      return false;
    }
    colorEditor.hsv = colorRgbToHsv(rgb);
    updateColorDraft(skipHexInput);
    return true;
  }

  function openColorPicker(target) {
    closeAnchorMenu();
    ui.contextMenu.hidden = true;
    colorEditor = { target, original: settings[target], hex: settings[target], hsv: colorRgbToHsv(colorHexToRgb(settings[target])), fieldDragging: false };
    ui.colorModal.hidden = false;
    ui.colorModal.classList.add('visible');
    updateColorDraft(false);
    setTimeout(() => { if (colorEditor) { ui.colorHex.focus(); ui.colorHex.select(); } }, 0);
  }

  function closeColorPicker(apply) {
    if (!colorEditor) return;
    const target = colorEditor.target, original = colorEditor.original, value = colorEditor.hex;
    const shouldApply = apply && !ui.colorApply.disabled;
    ui.colorModal.classList.remove('visible');
    ui.colorModal.hidden = true;
    colorEditor = null;
    if (shouldApply) {
      settings[target] = value;
      changeSettings({ [target]: value });
      showStatus('status.colorApplied', { value });
    } else {
      settings[target] = original;
      updateControls();
      schedulePresetThumbnails();
      showStatus('status.colorCancelled');
    }
    ui[target].focus();
  }

  function updateColorField(event) {
    if (!colorEditor) return;
    const rect = ui.colorField.getBoundingClientRect();
    colorEditor.hsv.s = clamp01((event.clientX - rect.left) / rect.width);
    colorEditor.hsv.v = 1 - clamp01((event.clientY - rect.top) / rect.height);
    updateColorDraft(false);
  }

  [ui.themeColor, ui.themeBackground, ui.themeHandles].forEach((input) => {
    input.addEventListener('click', (event) => {
      event.preventDefault();
      openColorPicker(input.id);
    });
  });
  ui.colorHue.addEventListener('input', () => {
    if (!colorEditor) return;
    colorEditor.hsv.h = model.clamp(Number(ui.colorHue.value) / 360, 0, 1);
    updateColorDraft(false);
  });
  ui.colorHex.addEventListener('input', () => setColorDraft(ui.colorHex.value, true));
  [ui.colorR, ui.colorG, ui.colorB].forEach((input) => {
    input.addEventListener('input', () => {
      if (!colorEditor) return;
      const rgb = [ui.colorR, ui.colorG, ui.colorB].map((field) => Number(field.value));
      if (rgb.every((value) => Number.isFinite(value))) setColorDraft(colorRgbToHex(rgb), false);
    });
  });
  document.querySelectorAll('.color-swatches button').forEach((button) => {
    button.addEventListener('click', () => setColorDraft(button.dataset.color, false));
  });
  ui.colorField.addEventListener('pointerdown', (event) => {
    if (!colorEditor) return;
    event.preventDefault();
    colorEditor.fieldDragging = true;
    try { ui.colorField.setPointerCapture(event.pointerId); } catch (error) { /* capture is optional */ }
    updateColorField(event);
  });
  ui.colorField.addEventListener('pointermove', (event) => {
    if (colorEditor && colorEditor.fieldDragging) updateColorField(event);
  });
  ui.colorField.addEventListener('pointerup', () => { if (colorEditor) colorEditor.fieldDragging = false; });
  ui.colorField.addEventListener('pointercancel', () => { if (colorEditor) colorEditor.fieldDragging = false; });
  ui.colorClose.addEventListener('click', () => closeColorPicker(false));
  ui.colorCancel.addEventListener('click', () => closeColorPicker(false));
  ui.colorApply.addEventListener('click', () => closeColorPicker(true));
  ui.colorModal.addEventListener('click', (event) => { if (event.target === ui.colorModal) closeColorPicker(false); });

  function isTextEntryTarget(target) {
    if (!target || target === document.body || target === document.documentElement) return false;
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(target.isContentEditable);
  }

  function isModalOpen() {
    return Boolean(colorEditor || multiPointOpen || (ui.modal && !ui.modal.hidden));
  }

  function togglePreviewPlayback() {
    preview.resumeAfterMotion = false;
    if (preview.playing) pausePreview();
    else startPreview();
  }

  function reverseCurve() {
    // A Bezier wheel curve is shaped by direction, not by the stored segments, so flip
    // direction too; otherwise Reverse would only edit the hidden Bezier curve.
    if (wheelEaseActive(state) && state.mode === 'bezier') {
      state.direction = state.direction === 'in' ? 'out' : state.direction === 'out' ? 'in' : 'inout';
    }
    state = model.reverse(state);
    closeAnchorMenu();
    clearPresetSelection();
    updateControls();
    showStatus('status.reversed');
  }

  function smoothAllCurve() {
    if (wheelEaseActive(state)) return;
    const result = model.smoothAllAnchors(state);
    state = result.state;
    closeAnchorMenu();
    clearPresetSelection();
    updateControls();
    showStatus('status.allSmoothed', { removed: result.removed, stops: result.stops });
  }

  function handleGlobalShortcut(event) {
    if (isTextEntryTarget(event.target) || isModalOpen()) return false;
    if (event.isComposing) return false;
    const key = event.key;
    const modified = Boolean(event.metaKey || event.ctrlKey);
    if (modified && !event.altKey && !event.shiftKey && key === 'Enter') {
      if (ui.apply && ui.apply.disabled) return false;
      applyHost();
      return true;
    }
    if (modified || event.altKey) return false;
    if (key === ' ' || key === 'Spacebar') {
      togglePreviewPlayback();
      return true;
    }
    if (event.shiftKey) return false;
    if (key === 'r' || key === 'R') {
      reverseCurve();
      return true;
    }
    if (key === 's' || key === 'S') {
      if (ui.smoothAll && ui.smoothAll.disabled) return false;
      smoothAllCurve();
      return true;
    }
    return false;
  }

  function focusableItems(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    const selector = 'a[href], button, input, select, textarea, [tabindex]';
    return Array.from(container.querySelectorAll(selector)).filter((item) => {
      if (item.disabled || item.type === 'hidden' || item.tabIndex < 0) return false;
      if (typeof item.closest === 'function' && item.closest('[hidden]')) return false;
      return item.offsetParent !== null || item === document.activeElement;
    });
  }

  function trapFocus(container, event) {
    const items = focusableItems(container);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !container.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !container.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  function openSettings() {
    closeAnchorMenu();
    disarmPresetDelete();
    ui.contextMenu.hidden = true;
    clearTimeout(settingsCloseTimer);
    settingsCloseTimer = 0;
    settingsClosing = false;
    ui.modal.classList.remove('closing');
    const wasHidden = ui.modal.hidden;
    ui.modal.hidden = false;
    ui.modal.classList.add('visible');
    const activeTab = typeof document.querySelector === 'function' ? document.querySelector('.settings-tab.active') : null;
    setSettingsPage((activeTab && activeTab.dataset && activeTab.dataset.settingsPage) || 'interface');
    if (wasHidden && ui.closeSettings) {
      try { ui.closeSettings.focus({ preventScroll: true }); } catch (error) { ui.closeSettings.focus(); }
    }
  }

  function finishSettingsClose() {
    clearTimeout(settingsCloseTimer);
    settingsCloseTimer = 0;
    settingsClosing = false;
    ui.modal.classList.remove('visible', 'closing');
    ui.modal.hidden = true;
    if (ui.settings && ui.settings.isConnected !== false) {
      try { ui.settings.focus({ preventScroll: true }); } catch (error) { ui.settings.focus(); }
    }
  }

  function closeSettings() {
    flushSettings();
    if (resetConfirm) closeResetConfirm();
    ui.modal.classList.remove('visible');
    if (multiPointReducedMotion() || ui.modal.hidden) {
      finishSettingsClose();
      return;
    }
    settingsClosing = true;
    ui.modal.classList.add('closing');
    clearTimeout(settingsCloseTimer);
    settingsCloseTimer = setTimeout(finishSettingsClose, 160);
  }

  function resetDefaultsSummary() {
    const theme = colorRgbToHex(colorHexToRgb(DEFAULT_SETTINGS.themeColor));
    const items = [
      `${t('settings.language', 'Language')}: ${DEFAULT_SETTINGS.language}`,
      `${t('settings.presetLocation', 'Preset location')}: ${t(`location.${DEFAULT_SETTINGS.location}`, DEFAULT_SETTINGS.location)}`,
      `${t('settings.curveColor', 'Curve color')}: ${theme}`,
      `${t('settings.cardSize', 'Card size')}: ${DEFAULT_SETTINGS.presetSize}`,
      `${t('settings.grid', 'Grid')}: ${DEFAULT_SETTINGS.gridX} × ${DEFAULT_SETTINGS.gridY}`
    ];
    return `${t('confirm.resetDefaults', 'Resets language, theme, preset layout, grid, and the current curve.')}\n\n• ${items.join('\n• ')}`;
  }

  function applyDefaultSettings() {
    commitLivePreview();
    settings = Object.assign({}, DEFAULT_SETTINGS);
    saveSettings();
    state = model.normalize({});
    selectedPresetId = 'smooth';
    editView = 'value';
    preview.time = 0;
    preview.u = 0;
    preview.duration = 2;
    ui.previewDuration.value = '2.0';
    pausePreview();
    startPreview();
    applyLanguage(settings.language);
    updateControls();
    renderPresetList();
    closeSettings();
    showStatus('status.defaultsRestored');
  }

  function closeResetConfirm() {
    if (!resetConfirm) return;
    resetConfirm.remove();
    resetConfirm = null;
    ui.modal.removeEventListener('keydown', handleResetConfirmKeydown, true);
    if (ui.defaults && ui.modal.classList.contains('visible')) ui.defaults.focus();
  }

  function handleResetConfirmKeydown(event) {
    if (!resetConfirm) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeResetConfirm();
    } else if (event.key === 'Tab') {
      trapFocus(resetConfirm, event);
    }
  }

  // Small dark confirm card layered above the settings modal, listing what "restore defaults" resets.
  function openResetConfirm() {
    if (resetConfirm) return;
    const card = document.createElement('div');
    card.className = 'modal-backdrop visible confirm-backdrop';
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.style.position = 'fixed';
    card.style.inset = '0';
    card.style.zIndex = '60';
    card.style.display = 'flex';
    card.style.alignItems = 'center';
    card.style.justifyContent = 'center';
    card.style.background = 'rgba(0,0,0,0.45)';
    const panel = document.createElement('div');
    panel.className = 'modal-card confirm-card';
    panel.style.maxWidth = '320px';
    panel.style.width = 'calc(100% - 32px)';
    panel.style.padding = '16px';
    panel.style.borderRadius = '10px';
    panel.style.background = 'var(--bg-panel, #2a2a2a)';
    panel.style.border = '1px solid var(--border-color, #484848)';
    panel.style.color = 'var(--text-primary, #e6e6e6)';
    const title = document.createElement('h3');
    title.style.margin = '0 0 8px';
    title.style.fontSize = '13px';
    title.textContent = t('settings.restoreDefaults', 'Restore defaults');
    const body = document.createElement('p');
    body.style.margin = '0 0 14px';
    body.style.fontSize = '12px';
    body.style.lineHeight = '1.6';
    body.style.whiteSpace = 'pre-line';
    body.style.fontVariantNumeric = 'tabular-nums';
    body.textContent = resetDefaultsSummary();
    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.justifyContent = 'flex-end';
    actions.style.gap = '8px';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn-secondary';
    cancel.textContent = t('action.cancel', 'Cancel');
    cancel.addEventListener('click', closeResetConfirm);
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'btn-danger';
    confirm.textContent = t('confirm.resetDefaultsYes', 'Restore defaults');
    confirm.style.background = '#c0392b';
    confirm.style.borderColor = '#c0392b';
    confirm.style.color = '#ffffff';
    confirm.addEventListener('click', () => {
      closeResetConfirm();
      applyDefaultSettings();
    });
    actions.append(cancel, confirm);
    panel.append(title, body, actions);
    card.appendChild(panel);
    card.addEventListener('click', (event) => { if (event.target === card) closeResetConfirm(); });
    document.body.appendChild(card);
    resetConfirm = card;
    ui.modal.addEventListener('keydown', handleResetConfirmKeydown, true);
    cancel.focus();
  }

  function disarmPresetDelete() {
    clearTimeout(presetDeleteTimer);
    presetDeleteTimer = 0;
    presetDeleteArmed = false;
    ui.presetDelete.textContent = i18n.t('preset.delete');
    ui.presetDelete.style.color = '';
    ui.presetDelete.style.fontWeight = '';
    if (presetDeleteCancel && presetDeleteCancel.parentNode) presetDeleteCancel.remove();
    presetDeleteCancel = null;
  }

  // Inline two-step confirm inside the preset context menu: first click turns the item red and
  // reveals a Cancel row; it auto-resets after 4 s.
  function armPresetDelete() {
    presetDeleteArmed = true;
    ui.presetDelete.textContent = t('confirm.deletePreset', 'Delete preset?');
    ui.presetDelete.style.color = '#ff6b5e';
    ui.presetDelete.style.fontWeight = '600';
    if (!presetDeleteCancel) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'context-menu-item';
      cancel.textContent = t('action.cancel', 'Cancel');
      cancel.addEventListener('click', (event) => {
        event.stopPropagation();
        disarmPresetDelete();
        ui.contextMenu.hidden = true;
      });
      ui.contextMenu.appendChild(cancel);
      presetDeleteCancel = cancel;
    }
    const menuLeft = parseFloat(ui.contextMenu.style.left) || 0;
    const menuTop = parseFloat(ui.contextMenu.style.top) || 0;
    placeContextMenu(ui.contextMenu, menuLeft, menuTop, { width: 150, height: 120 });
    clearTimeout(presetDeleteTimer);
    presetDeleteTimer = setTimeout(() => {
      disarmPresetDelete();
      ui.contextMenu.hidden = true;
    }, 4000);
  }

  function deleteContextPreset() {
    userPresets = userPresets.filter((preset) => preset.id !== contextPresetId);
    if (selectedPresetId === contextPresetId) selectedPresetId = null;
    saveUserPresets();
    disarmPresetDelete();
    ui.contextMenu.hidden = true;
    renderPresetList();
  }

  document.addEventListener('keydown', (event) => {
    if (colorEditor && event.key === 'Tab') {
      if (!ui.colorModal.contains(document.activeElement)) {
        event.preventDefault();
        const items = focusableItems(ui.colorModal);
        if (items[0]) items[0].focus();
      } else {
        trapFocus(ui.colorModal, event);
      }
      return;
    }
    if (event.key === 'Escape' && colorEditor) {
      event.preventDefault();
      closeColorPicker(false);
      return;
    }
    if (multiPointOpen && event.key === 'Tab') {
      trapFocus(ui.multiModal, event);
      return;
    }
    if (event.key === 'Escape' && multiPointOpen) {
      event.preventDefault();
      closeMultiPointDialog();
      return;
    }
    if (!resetConfirm && event.key === 'Tab' && ui.modal.classList.contains('visible') && !ui.modal.hidden) {
      trapFocus(ui.modal, event);
      return;
    }
    if (event.key === 'Escape' && toastOpen && !toastClosing && !resetConfirm) {
      event.preventDefault();
      closeToast();
      return;
    }
    if (event.key !== 'Escape') {
      if (handleGlobalShortcut(event)) event.preventDefault();
      return;
    }
    if (cancelActivePresetDrag) { event.preventDefault(); cancelActivePresetDrag(); }
    else if (drag) { event.preventDefault(); finishDrag(true); }
    else if (!ui.anchorMenu.hidden) { event.preventDefault(); closeAnchorMenu(); }
    else if (!ui.contextMenu.hidden) { event.preventDefault(); disarmPresetDelete(); ui.contextMenu.hidden = true; }
    else if (ui.modal.classList.contains('visible') && !settingsClosing) closeSettings();
  });

  document.querySelectorAll('.mode-btn').forEach((button) => {
    button.addEventListener('click', () => {
      state.mode = button.dataset.mode;
      clearPresetSelection();
      // updateControls() normalizes ease_mode, so switching from Bezier + attack/return/yoyo
      // into Elastic/Bounce falls back to standard instead of an inert combination.
      updateControls();
      renderPresetList();
      showStatus('status.mode', { mode: { key: `mode.${state.mode}` } });
    });
  });
  document.querySelectorAll('.ease-mode-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.easeMode;
      if (!next || next === currentEaseMode() || !easeModeAllowedForMode(state.mode, next)) return;
      state.ease_mode = next;
      clearPresetSelection();
      updateControls();
      scheduleLivePreview();
      showStatus('status.mode', { mode: { key: `mode.${currentEaseMode()}` } });
    });
  });
  document.querySelectorAll('.view-btn').forEach((button) => {
    button.addEventListener('click', () => { editView = button.dataset.view; updateControls(); });
  });
  ui.direction.addEventListener('click', () => {
    const directions = ['out', 'in', 'inout'];
    state.direction = directions[(directions.indexOf(state.direction) + 1) % directions.length];
    clearPresetSelection();
    updateControls();
  });
  ui.settings.addEventListener('click', openSettings);
  ui.closeSettings.addEventListener('click', closeSettings);
  ui.modal.addEventListener('click', (event) => { if (event.target === ui.modal) closeSettings(); });
  document.querySelectorAll('.settings-tab').forEach((button) => {
    button.addEventListener('click', () => setSettingsPage(button.dataset.settingsPage));
    button.addEventListener('keydown', handleSettingsTabKeydown);
  });
  ui.language.addEventListener('change', () => changeSettings({ language: ui.language.value }));
  ui.location.addEventListener('change', () => changeSettings({ location: ui.location.value }));
  ui.compact.addEventListener('change', () => changeSettings({ compact: ui.compact.checked }));
  ui.speed.addEventListener('change', () => changeSettings({ showSpeed: ui.speed.checked }));
  ui.motion.addEventListener('change', () => {
    if (ui.motion.checked) {
      preview.resumeAfterMotion = preview.playing;
      pausePreview();
    } else if (preview.resumeAfterMotion) {
      preview.resumeAfterMotion = false;
      startPreview();
    }
    changeSettings({ reduceMotion: ui.motion.checked });
  });
  ui.presetSize.addEventListener('input', () => changeSettings({ presetSize: Number(ui.presetSize.value) }));
  ui.autoInspect.addEventListener('change', () => changeSettings({ autoInspect: ui.autoInspect.checked }));
  if (ui.sparseKeys) ui.sparseKeys.addEventListener('change', () => changeSettings({ sparse_keys: ui.sparseKeys.checked }));
  if (ui.livePreview) ui.livePreview.addEventListener('change', () => {
    if (!ui.livePreview.checked) commitLivePreview();
    changeSettings({ livePreview: ui.livePreview.checked });
  });
  ui.themeColor.addEventListener('input', () => changeSettings({ themeColor: ui.themeColor.value }));
  ui.themeBackground.addEventListener('input', () => changeSettings({ themeBackground: ui.themeBackground.value }));
  ui.themeHandles.addEventListener('input', () => changeSettings({ themeHandles: ui.themeHandles.value }));
  document.querySelectorAll('.theme-choice').forEach((button) => button.addEventListener('click', () => changeSettings({ themeColor: button.dataset.color })));
  ui.gridX.addEventListener('input', () => changeSettings({ gridX: Math.round(model.clamp(Number(ui.gridX.value) || 4, 1, 20)) }));
  ui.gridY.addEventListener('input', () => changeSettings({ gridY: Math.round(model.clamp(Number(ui.gridY.value) || 4, 1, 20)) }));
  ui.precision.addEventListener('input', () => changeSettings({ precision: Math.round(Number(ui.precision.value)) }));
  ui.speedStrength.addEventListener('input', () => changeSettings({ speedStrength: Number(ui.speedStrength.value) / 100 }));
  ui.fitCurve.addEventListener('click', () => { speedViewRange = null; draw(); showStatus('status.fitted'); });
  ui.doneSettings.addEventListener('click', closeSettings);
  ui.importPresets.addEventListener('click', () => ui.presetFile.click());
  ui.presetFile.addEventListener('change', () => { if (ui.presetFile.files[0]) importPresets(ui.presetFile.files[0]); });
  ui.exportPresets.addEventListener('click', exportPresets);
  ui.restorePresets.addEventListener('click', () => { hiddenPresets = []; storeArray('velo-ae-hidden-presets', hiddenPresets); renderPresetList(); showStatus('status.hiddenRestored'); });
  ui.defaults.addEventListener('click', openResetConfirm);
  ui.presetHide.addEventListener('click', () => {
    if (contextPresetId && model.PRESETS[contextPresetId] && !hiddenPresets.includes(contextPresetId)) hiddenPresets.push(contextPresetId);
    storeArray('velo-ae-hidden-presets', hiddenPresets);
    disarmPresetDelete();
    ui.contextMenu.hidden = true;
    renderPresetList();
  });
  ui.presetDelete.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!contextPresetId || model.PRESETS[contextPresetId]) return;
    if (!presetDeleteArmed) { armPresetDelete(); return; }
    deleteContextPreset();
  });
  document.addEventListener('click', (event) => {
    if (!ui.contextMenu.contains(event.target)) {
      disarmPresetDelete();
      ui.contextMenu.hidden = true;
    }
    if (!ui.anchorMenu.contains(event.target)) closeAnchorMenu();
  });

  function bindCurveSlider(slider, applyValue) {
    if (!slider) return;
    slider.addEventListener('input', () => {
      if (sliderGestureBefore === null) sliderGestureBefore = stateText();
      applyValue();
      clearPresetSelection();
      updateControls();
      scheduleLivePreview();
    });
    slider.addEventListener('change', () => {
      const changed = sliderGestureBefore !== null && sliderGestureBefore !== stateText();
      sliderGestureBefore = null;
      finishGesturePreview(changed);
    });
  }

  bindCurveSlider(ui.amp, () => { state.elastic_gain = Number(ui.amp.value) / 100; });
  bindCurveSlider(ui.freq, () => { state.frequency = Number(ui.freq.value) / 100; });
  bindCurveSlider(ui.cor, () => { state.restitution = Number(ui.cor.value) / 100; });
  bindCurveSlider(ui.period, () => { state.bounce_period = Number(ui.period.value) / 100; });
  bindCurveSlider(ui.overshoot, () => {
    const value = overshootScalar({ overshoot: Number(ui.overshoot.value) / 100 });
    state.overshoot = value;
    setValue(ui.overshootValue, formatDecimal2(value));
  });
  [
    { slider: ui.stiff, output: ui.stiffValue, key: 'stiff' },
    { slider: ui.settle, output: ui.settleValue, key: 'settle' },
    { slider: ui.heavy, output: ui.heavyValue, key: 'heavy' },
    { slider: ui.firstBounce, output: ui.firstBounceValue, key: 'first_bounce' }
  ].forEach((binding) => {
    bindCurveSlider(binding.slider, () => {
      const value = physicsScalar({ [binding.key]: Number(binding.slider.value) / 100 }, binding.key);
      state[binding.key] = value;
      setValue(binding.output, formatDecimal2(value));
    });
  });

  // Keep the --fill custom property on every range input in sync with its value.
  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target && target.type === 'range') updateRangeFill(target);
  });

  ui.copy.addEventListener('click', async () => {
    try { await copyText(stateText()); showStatus('status.jsonCopied'); } catch (error) { showError(error, 'error.copy'); }
  });
  ui.paste.addEventListener('click', async () => {
    try {
      const text = await readText();
      const payload = JSON.parse(text);
      if (!payload || payload.format !== 'velo-ae-curve' || ![1, 2].includes(payload.version) || !payload.state) throw translatedError('error.invalidCurveJson');
      if (payload.state.segments && (payload.version !== 2 || !model.validSegments(payload.state.segments))) throw translatedError('error.invalidCurveJson');
      state = model.normalize(payload.state);
      clearPresetSelection();
      updateControls();
      showStatus('status.curvePasted');
    } catch (error) {
      showError(error, 'error.paste');
    }
  });
  ui.reset.addEventListener('click', () => {
    const mode = state.mode;
    state = model.normalize({ mode });
    selectedPresetId = ({ bezier: 'smooth', elastic: 'elastic_out', bounce: 'bounce_out' })[mode];
    updateControls();
    renderPresetList();
    showStatus('status.reset');
  });
  ui.reverse.addEventListener('click', reverseCurve);
  ui.smoothAll.addEventListener('click', smoothAllCurve);
  ui.anchorSmooth.addEventListener('click', () => applyAnchorAction('smooth'));
  ui.anchorPreserveDelete.addEventListener('click', () => applyAnchorAction('preserve'));
  ui.anchorDelete.addEventListener('click', () => applyAnchorAction('delete'));
  ui.save.addEventListener('click', () => {
    const id = `preset_user_${Date.now()}`;
    const label = `User ${String(userPresets.length + 1).padStart(2, '0')}`;
    userPresets.push({ id, label, state: model.serializable(state) });
    if (userPresets.length > 32) userPresets = userPresets.slice(-32);
    selectedPresetId = id;
    saveUserPresets();
    renderPresetList();
    showStatus('status.saved', { label });
  });
  ui.easeCopy.addEventListener('click', copyEaseKeyframes);
  ui.easePaste.addEventListener('click', () => pasteEaseKeyframes('ease'));
  ui.valuePaste.addEventListener('click', () => pasteEaseKeyframes('value'));
  ui.easePass.addEventListener('click', () => { preservePassthrough = !preservePassthrough; updateEaseBuffer(); showStatus(preservePassthrough ? 'status.easePreserve' : 'status.easeOverwrite'); });
  ui.easeClear.addEventListener('click', () => { easeBuffer = null; updateEaseBuffer(); showStatus('status.easeCleared'); });
  if (ui.clearBaked) ui.clearBaked.addEventListener('click', clearBakedKeys);
  ui.previewPlay.addEventListener('click', () => {
    preview.resumeAfterMotion = false;
    if (preview.playing) pausePreview();
    else startPreview();
  });
  ui.previewDuration.addEventListener('change', () => {
    const value = Number(ui.previewDuration.value);
    preview.duration = model.clamp(Number.isFinite(value) ? value : 2, 0.1, 60);
    ui.previewDuration.value = preview.duration.toFixed(1);
    preview.u = model.clamp((preview.time % (preview.duration + 0.8) - 0.08) / preview.duration, 0, 1);
    drawPlayhead();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushSettings();
      if (preview.frame) cancelAnimationFrame(preview.frame);
      preview.frame = 0;
      preview.lastTime = null;
    } else {
      schedulePresetThumbnails();
      if (preview.playing && !preview.frame) {
        preview.lastTime = null;
        preview.frame = requestAnimationFrame(previewTick);
      }
    }
  });
  ui.read.addEventListener('click', readHostCurve);
  ui.inspect.addEventListener('click', inspectHost);
  ui.apply.addEventListener('click', applyHost);

  ui.resizer.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    resizeDrag = { x: event.clientX, y: event.clientY, width: ui.presetPanel.getBoundingClientRect().width, height: ui.presetPanel.getBoundingClientRect().height };
    ui.resizer.setPointerCapture(event.pointerId);
  });
  ui.resizer.addEventListener('pointermove', (event) => {
    if (!resizeDrag) return;
    if (['right', 'left'].includes(settings.location)) {
      const delta = settings.location === 'right' ? resizeDrag.x - event.clientX : event.clientX - resizeDrag.x;
      const next = resizeDrag.width + delta;
      setStyle(ui.presetPanel, '--preset-basis', `${model.clamp(next, 140, 360)}px`);
    } else {
      const delta = settings.location === 'top' ? event.clientY - resizeDrag.y : resizeDrag.y - event.clientY;
      const next = resizeDrag.height + delta;
      setStyle(ui.presetPanel, '--preset-basis', `${model.clamp(next, 110, 320)}px`);
    }
    requestDraw();
    schedulePresetThumbnails();
  });
  ui.resizer.addEventListener('pointerup', () => { resizeDrag = null; draw(); schedulePresetThumbnails(); syncPresetTooltips(); });
  ui.resizer.addEventListener('pointercancel', () => { resizeDrag = null; schedulePresetThumbnails(); syncPresetTooltips(); });

  if (window.ResizeObserver) new ResizeObserver(requestDraw).observe(ui.wrapper);
  window.addEventListener('resize', () => { requestDraw(); schedulePresetThumbnails(); syncPresetTooltips(); });
  window.addEventListener('pagehide', () => { flushSettings(); commitLivePreview(); });
  window.addEventListener('error', (event) => showError(event.error || event.message, 'error.runtime'));

  // Lightweight tooltip for icon-only buttons: 500 ms rest delay, 0 ms when hopping between
  // neighbours inside the same group, 400 ms leave grace, 140 ms in / 60 ms out, immediate on
  // keyboard focus. Text comes from aria-label (moved off native title so no double tooltip).
  const iconTooltip = {
    node: null, target: null, lastTarget: null, showTimer: 0, hideTimer: 0, graceUntil: 0, keyboard: false
  };

  function ensureIconTooltip() {
    if (iconTooltip.node && iconTooltip.node.isConnected !== false) return iconTooltip.node;
    if (!document.body || typeof document.createElement !== 'function') return null;
    const node = document.createElement('div');
    node.className = 'icon-tooltip';
    node.setAttribute('role', 'tooltip');
    node.hidden = true;
    node.style.position = 'fixed';
    node.style.zIndex = '80';
    node.style.padding = '4px 8px';
    node.style.borderRadius = '6px';
    node.style.fontSize = '11px';
    node.style.lineHeight = '1.4';
    node.style.whiteSpace = 'nowrap';
    node.style.pointerEvents = 'none';
    node.style.color = 'var(--text-primary, #e6e6e6)';
    node.style.background = 'var(--bg-elevated, #2a2a2a)';
    node.style.border = '1px solid var(--border-color, #484848)';
    node.style.opacity = '0';
    document.body.appendChild(node);
    iconTooltip.node = node;
    return node;
  }

  function tooltipText(button) {
    if (!button || typeof button.getAttribute !== 'function') return '';
    return (button.getAttribute('aria-label') || button.getAttribute('data-tooltip') || button.title || '').trim();
  }

  function positionIconTooltip(button) {
    const node = iconTooltip.node;
    if (!node || !button || typeof button.getBoundingClientRect !== 'function') return;
    const rect = button.getBoundingClientRect();
    const width = node.offsetWidth || 60;
    const height = node.offsetHeight || 22;
    const below = rect.bottom + 6 + height <= window.innerHeight - 4;
    const left = model.clamp(rect.left + rect.width / 2 - width / 2, 6, Math.max(6, window.innerWidth - width - 6));
    const top = below ? rect.bottom + 6 : Math.max(6, rect.top - height - 6);
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;
  }

  function showIconTooltip(button) {
    const text = tooltipText(button);
    const node = text ? ensureIconTooltip() : null;
    if (!node) return;
    clearTimeout(iconTooltip.hideTimer);
    iconTooltip.hideTimer = 0;
    if (iconTooltip.target !== button || node.hidden) {
      node.textContent = text;
      node.hidden = false;
      iconTooltip.target = button;
      positionIconTooltip(button);
      node.style.transition = 'none';
      node.style.opacity = '0';
      if (!multiPointReducedMotion()) void node.offsetWidth;
    }
    node.style.transition = multiPointReducedMotion() ? 'none' : 'opacity 140ms ease-out';
    node.style.opacity = '1';
  }

  function hideIconTooltip() {
    const node = iconTooltip.node;
    clearTimeout(iconTooltip.showTimer);
    clearTimeout(iconTooltip.hideTimer);
    iconTooltip.showTimer = 0;
    iconTooltip.target = null;
    if (!node || node.hidden) return;
    node.style.transition = multiPointReducedMotion() ? 'none' : 'opacity 60ms ease-in';
    node.style.opacity = '0';
    iconTooltip.hideTimer = setTimeout(() => {
      iconTooltip.hideTimer = 0;
      if (!iconTooltip.target) node.hidden = true;
    }, multiPointReducedMotion() ? 0 : 60);
  }

  function sameTooltipGroup(a, b) {
    if (!a || !b || typeof a.parentElement !== 'object' || !a.parentElement) return false;
    return a.parentElement === b.parentElement;
  }

  function setupIconTooltips() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.addEventListener('keydown', () => { iconTooltip.keyboard = true; }, true);
    document.addEventListener('pointerdown', () => { iconTooltip.keyboard = false; hideIconTooltip(); }, true);
    document.querySelectorAll('button').forEach((button) => {
      if (button.title && !button.getAttribute('data-tooltip')) {
        button.setAttribute('data-tooltip', button.title);
        if (typeof button.removeAttribute === 'function') button.removeAttribute('title');
      }
      const iconOnly = Boolean(button.getAttribute('aria-label') || button.getAttribute('data-tooltip'))
        && !String(button.textContent || '').trim();
      if (!iconOnly) return;
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'touch' || button.disabled) return;
        clearTimeout(iconTooltip.showTimer);
        const instant = iconTooltip.target && iconTooltip.target !== button && sameTooltipGroup(iconTooltip.target, button);
        const inGrace = iconTooltip.lastTarget && sameTooltipGroup(iconTooltip.lastTarget, button) && Date.now() < iconTooltip.graceUntil;
        if (instant || inGrace) { showIconTooltip(button); return; }
        iconTooltip.showTimer = setTimeout(() => { iconTooltip.showTimer = 0; showIconTooltip(button); }, 500);
      });
      button.addEventListener('pointerleave', () => {
        clearTimeout(iconTooltip.showTimer);
        iconTooltip.showTimer = 0;
        if (iconTooltip.target === button) {
          iconTooltip.lastTarget = button;
          iconTooltip.graceUntil = Date.now() + 400;
          hideIconTooltip();
        }
      });
      button.addEventListener('focus', () => {
        if (!iconTooltip.keyboard || button.disabled) return;
        const focusVisible = typeof button.matches === 'function' ? button.matches(':focus-visible') : true;
        if (!focusVisible) return;
        clearTimeout(iconTooltip.showTimer);
        showIconTooltip(button);
      });
      button.addEventListener('blur', hideIconTooltip);
    });
  }

  applyLanguage(settings.language);
  setSettingsPage('interface');
  updateControls();
  renderPresetList();
  setupIconTooltips();
  if (!settings.reduceMotion) startPreview();
}());
