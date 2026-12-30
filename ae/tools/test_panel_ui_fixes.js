#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../VeloAE/js/curve-model.js');

const mainPath = path.join(__dirname, '../VeloAE/js/main.js');
const mainSource = fs.readFileSync(mainPath, 'utf8');
const i18nSource = fs.readFileSync(path.join(__dirname, '../VeloAE/js/i18n.js'), 'utf8');
const modelSource = fs.readFileSync(path.join(__dirname, '../VeloAE/js/curve-model.js'), 'utf8');
const physicsPlanSource = fs.readFileSync(path.join(__dirname, '../VeloAE/js/physics-plan.js'), 'utf8');

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
  console.log(`ok ${checks} - ${message}`);
}
function approx(actual, expected, tolerance = 1e-6) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
}
function toY(value, range, metrics) {
  return metrics.top + (1 - (value - range[0]) / (range[1] - range[0])) * metrics.height;
}
function displayRange(data, required) {
  const finite = data.filter(Number.isFinite);
  let low = Math.min(...finite, ...required);
  let high = Math.max(...finite, ...required);
  if (high - low < 0.1) { low -= 0.1; high += 0.1; }
  const padding = (high - low) * 0.08;
  return [low - padding, high + padding];
}

const CANVAS_RECT = { left: 100, top: 50, width: 440, height: 320, right: 540, bottom: 370 };
const PLOT_LEFT = 16;
const PLOT_TOP = 16;
const PLOT_WIDTH = CANVAS_RECT.width - 32;
const PLOT_HEIGHT = CANVAS_RECT.height - 32;
const HANDLE_MARGIN = 6;
const MARGIN_X = Math.min(HANDLE_MARGIN, PLOT_WIDTH / 2);
const MARGIN_Y = Math.min(HANDLE_MARGIN, PLOT_HEIGHT / 2);

function expectedValueRange(state) {
  const samples = model.sample(state, state.precision);
  const data = samples.values.slice();
  if (state.mode === 'bezier') {
    if (state.segments) state.segments.forEach((segment) => segment.forEach((point) => data.push(point[1])));
    else data.push(state.y1, state.y2);
  }
  return { samples, range: displayRange(data, [0, 1]) };
}

function matchesSelector(el, selector) {
  return String(selector).split(',').some((raw) => {
    const part = raw.trim();
    if (!part) return false;
    if (part === '[data-i18n]') return el.getAttribute('data-i18n') !== null;
    if (part === '[data-i18n-title]') return el.getAttribute('data-i18n-title') !== null;
    if (part === '[data-i18n-aria-label]') return el.getAttribute('data-i18n-aria-label') !== null;
    if (part === '[hidden]') return Boolean(el.hidden);
    if (part === '[tabindex]') return el.tabIndex !== undefined;
    if (part === 'input[type="range"]') return el.tagName === 'INPUT' && el.type === 'range';
    const tokens = part.match(/^[a-zA-Z]+|\.[^.]+/g) || [];
    return tokens.every((token) => (token[0] === '.' ? el.classList.contains(token.slice(1)) : el.tagName === token.toUpperCase()));
  });
}

function attachEventTarget(obj) {
  obj._listeners = Object.create(null);
  obj.addEventListener = (type, listener) => {
    (obj._listeners[type] || (obj._listeners[type] = [])).push(listener);
  };
  obj.removeEventListener = (type, listener) => {
    const list = obj._listeners[type] || [];
    const index = list.indexOf(listener);
    if (index >= 0) list.splice(index, 1);
  };
  return obj;
}

function emit(target, type, props) {
  const event = Object.assign({
    type,
    target,
    currentTarget: target,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this._stopped = true; }
  }, props || {});
  const pending = [];
  (target._listeners[type] || []).slice().forEach((listener) => {
    const result = listener.call(target, event);
    if (result && typeof result.then === 'function') pending.push(result);
  });
  return Promise.all(pending);
}

function createMockContext(getMainCtx) {
  const ctx = {
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    lineJoin: '',
    lineCap: '',
    globalAlpha: 1,
    events: [],
    saveStack: [],
    clipStack: [],
    lastRect: null,
    pathPoints: 0,
    clipCount: 0,
    activeClip() { return this.clipStack.length ? this.clipStack[this.clipStack.length - 1] : null; },
    saveDepth() { return this.saveStack.length; }
  };
  function record(type, extra) {
    ctx.events.push(Object.assign({
      type,
      mainClip: getMainCtx ? getMainCtx().activeClip() : null,
      mainDepth: getMainCtx ? getMainCtx().saveDepth() : 0
    }, extra || {}));
  }
  ctx.save = () => { ctx.saveStack.push(ctx.clipStack.slice()); record('save'); };
  ctx.restore = () => {
    const snapshot = ctx.saveStack.pop();
    if (snapshot) ctx.clipStack = snapshot;
    record('restore', { depth: ctx.saveStack.length, clip: ctx.activeClip() });
  };
  ctx.beginPath = () => { ctx.pathPoints = 0; ctx.lastRect = null; };
  ctx.closePath = () => {};
  ctx.rect = (x, y, w, h) => { ctx.lastRect = [x, y, w, h]; record('rect', { args: [x, y, w, h], clip: ctx.activeClip() }); };
  ctx.clip = () => {
    ctx.clipCount += 1;
    if (ctx.lastRect) ctx.clipStack.push(ctx.lastRect.slice());
    record('clip', { rect: ctx.lastRect ? ctx.lastRect.slice() : null, clip: ctx.activeClip() });
  };
  ctx.moveTo = () => { ctx.pathPoints += 1; };
  ctx.lineTo = () => { ctx.pathPoints += 1; };
  ctx.arc = (x, y, r) => { ctx.pathPoints += 1; record('arc', { args: [x, y, r], clip: ctx.activeClip() }); };
  ctx.fillRect = (x, y, w, h) => record('fillRect', { args: [x, y, w, h], clip: ctx.activeClip() });
  ctx.strokeRect = (x, y, w, h) => record('strokeRect', { args: [x, y, w, h], clip: ctx.activeClip() });
  ctx.clearRect = (x, y, w, h) => record('clearRect', { args: [x, y, w, h], clip: ctx.activeClip() });
  ctx.fill = () => record('fill', { clip: ctx.activeClip() });
  ctx.stroke = () => record('stroke', { pathPoints: ctx.pathPoints, lineWidth: ctx.lineWidth, clip: ctx.activeClip() });
  ctx.setLineDash = () => {};
  ctx.setTransform = () => {};
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  ctx.reset = () => {
    ctx.events.length = 0;
    ctx.saveStack.length = 0;
    ctx.clipStack.length = 0;
    ctx.lastRect = null;
    ctx.pathPoints = 0;
    ctx.clipCount = 0;
  };
  return ctx;
}

function matchingRestore(events, clipIndex) {
  let depth = 1;
  for (let i = clipIndex + 1; i < events.length; i += 1) {
    if (events[i].type === 'save') depth += 1;
    else if (events[i].type === 'restore') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function createPanel(options = {}) {
  const omitIds = options.omitIds || [];
  const language = options.language || 'en';
  const reduceMotion = options.reduceMotion !== false;
  const elements = Object.create(null);
  const allElements = [];

  function makeElement(tagName) {
    const classes = new Set();
    const attributes = Object.create(null);
    const styleValues = new Map();
    const el = attachEventTarget({
      tagName: String(tagName || 'div').toUpperCase(),
      id: '',
      dataset: {},
      children: [],
      parentNode: null,
      parentElement: null,
      type: '',
      value: '',
      checked: false,
      disabled: false,
      hidden: false,
      textContent: '',
      innerHTML: '',
      tabIndex: 0,
      offsetWidth: 0,
      offsetHeight: 0,
      scrollWidth: 0,
      clientWidth: 0,
      isConnected: true,
      _removed: false,
      _rect: null,
      _ctx: null,
      style: {
        setProperty(name, value) { styleValues.set(name, String(value)); },
        getPropertyValue(name) { return styleValues.get(name) || ''; },
        removeProperty(name) { styleValues.delete(name); }
      },
      classList: {
        add(...names) { names.forEach((name) => classes.add(name)); },
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        toggle(name, force) {
          const next = force === undefined ? !classes.has(name) : Boolean(force);
          if (next) classes.add(name); else classes.delete(name);
          return next;
        },
        contains(name) { return classes.has(name); }
      },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
      hasAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name); },
      setAttribute(name, value) { attributes[name] = String(value); },
      removeAttribute(name) { delete attributes[name]; },
      appendChild(node) {
        if (node.parentNode && typeof node.parentNode.removeChild === 'function') node.parentNode.removeChild(node);
        node.parentNode = el;
        node.parentElement = el;
        node._removed = false;
        el.children.push(node);
        return node;
      },
      append(...nodes) { nodes.forEach((node) => el.appendChild(node)); },
      removeChild(node) {
        const index = el.children.indexOf(node);
        if (index >= 0) el.children.splice(index, 1);
        node.parentNode = null;
        node.parentElement = null;
        node._removed = true;
        return node;
      },
      replaceChildren(...nodes) {
        el.children.slice().forEach((child) => el.removeChild(child));
        nodes.forEach((node) => {
          if (!node) return;
          if (node.isFragment) node.children.slice().forEach((child) => el.appendChild(child));
          else el.appendChild(node);
        });
      },
      remove() { if (el.parentNode) el.parentNode.removeChild(el); else el._removed = true; },
      contains(node) {
        let current = node;
        while (current) {
          if (current === el) return true;
          current = current.parentNode;
        }
        return false;
      },
      closest(selector) {
        let current = el;
        while (current) {
          if (current.tagName && matchesSelector(current, selector)) return current;
          current = current.parentElement;
        }
        return null;
      },
      querySelectorAll(selector) {
        const out = [];
        function walk(node) {
          node.children.forEach((child) => {
            if (!child._removed && matchesSelector(child, selector)) out.push(child);
            walk(child);
          });
        }
        walk(el);
        return out;
      },
      querySelector(selector) { return el.querySelectorAll(selector)[0] || null; },
      focus() { doc.activeElement = el; },
      select() {},
      click() { emit(el, 'click'); },
      animate() { return { finished: Promise.resolve() }; },
      setPointerCapture() {},
      releasePointerCapture() {},
      hasPointerCapture() { return false; },
      getBoundingClientRect() {
        if (el._rect) return Object.assign({ right: el._rect.left + el._rect.width, bottom: el._rect.top + el._rect.height }, el._rect);
        return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
      },
      getContext() { if (!el._ctx) el._ctx = createMockContext(null); return el._ctx; }
    });
    Object.defineProperty(el, 'className', {
      get() { return Array.from(classes).join(' '); },
      set(value) {
        classes.clear();
        String(value || '').split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
      }
    });
    Object.defineProperty(el, 'title', {
      get() { return Object.prototype.hasOwnProperty.call(attributes, 'title') ? attributes.title : ''; },
      set(value) { attributes.title = String(value); }
    });
    allElements.push(el);
    return el;
  }

  const doc = attachEventTarget({
    documentElement: { lang: language, style: { setProperty() {}, getPropertyValue() { return ''; } } },
    hidden: false,
    getElementById(id) { return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null; },
    querySelectorAll(selector) { return allElements.filter((el) => !el._removed && matchesSelector(el, selector)); },
    querySelector(selector) { return doc.querySelectorAll(selector)[0] || null; },
    createElement(tag) { return makeElement(tag); },
    createDocumentFragment() { const fragment = makeElement('fragment'); fragment.isFragment = true; return fragment; },
    contains(node) { return Boolean(node); },
    elementFromPoint() { return null; },
    execCommand() { return true; }
  });
  doc.body = makeElement('body');
  doc.head = makeElement('head');
  doc.activeElement = doc.body;

  const rangeIds = new Set([
    'ampSlider', 'freqSlider', 'corSlider', 'periodSlider', 'stiffSlider', 'settleSlider', 'heavySlider',
    'firstBounceSlider', 'overshootSlider', 'presetSize', 'curvePrecision', 'speedStrength', 'colorHue'
  ]);
  const canvasIds = new Set(['curveCanvas', 'previewCanvas', 'colorField']);
  const checkboxIds = new Set(['compactToggle', 'speedToggle', 'autoApplyPreset', 'motionToggle', 'sparseKeysToggle', 'livePreviewToggle']);
  const ids = new Set([...mainSource.matchAll(/\$\('([^']+)'\)/g)].map((match) => match[1]));
  ids.forEach((id) => {
    const el = makeElement(canvasIds.has(id) ? 'canvas' : rangeIds.has(id) || checkboxIds.has(id) || id === 'bezierJsonOutput' ? 'input' : 'div');
    el.id = id;
    if (rangeIds.has(id)) {
      el.type = 'range';
      el.min = '0';
      el.max = '100';
      el.value = '50';
      const label = makeElement('label');
      el.parentNode = label;
      el.parentElement = label;
    } else if (checkboxIds.has(id)) {
      el.type = 'checkbox';
    }
    elements[id] = el;
  });
  elements.periodSlider.max = '200';
  elements.overshootSlider.max = '200';
  elements.freqSlider.min = '50';
  elements.freqSlider.max = '1000';
  elements.presetSize.max = '104';
  elements.presetSize.min = '40';
  elements.languageSelect.value = language;

  elements.curveCanvas._rect = Object.assign({}, CANVAS_RECT);
  elements.previewCanvas._rect = Object.assign({}, CANVAS_RECT);
  const curveCtx = createMockContext(null);
  const previewCtx = createMockContext(() => curveCtx);
  elements.curveCanvas._ctx = curveCtx;
  elements.previewCanvas._ctx = previewCtx;

  omitIds.forEach((id) => {
    if (elements[id]) {
      elements[id]._removed = true;
      elements[id].isConnected = false;
    }
    delete elements[id];
  });

  const modeButtons = ['bezier', 'elastic', 'bounce'].map((modeName) => {
    const button = makeElement('button');
    button.className = 'mode-btn';
    button.dataset.mode = modeName;
    return button;
  });
  const easeModes = Array.isArray(model.EASE_MODES) ? model.EASE_MODES : ['standard', 'linear', 'attack', 'return', 'yoyo'];
  const easeModeButtons = easeModes.map((easeMode) => {
    const button = makeElement('button');
    button.className = 'ease-mode-btn';
    button.dataset.easeMode = easeMode;
    button.type = 'button';
    button.setAttribute('data-i18n', `mode.${easeMode}`);
    return button;
  });
  const viewButtons = ['value', 'speed'].map((view) => {
    const button = makeElement('button');
    button.className = 'view-btn';
    button.dataset.view = view;
    return button;
  });
  const settingsTabs = ['interface', 'presets', 'theme', 'graph'].map((page) => {
    const button = makeElement('button');
    button.className = 'settings-tab';
    button.dataset.settingsPage = page;
    return button;
  });
  const settingsPages = ['interface', 'presets', 'theme', 'graph'].map((page) => {
    const section = makeElement('section');
    section.className = 'settings-page';
    section.dataset.page = page;
    return section;
  });
  const themeChoices = ['#4a90e2', '#39c5cf', '#f2b35d'].map((color) => {
    const button = makeElement('button');
    button.className = 'theme-choice';
    button.dataset.color = color;
    return button;
  });
  elements.appContainer.setAttribute('data-language', language);

  const storage = Object.assign({
    'velo-ae-settings-v2': JSON.stringify({ language, reduceMotion, compact: false }),
    'velo-ae-user-presets': JSON.stringify(options.userPresets || [])
  }, options.storage || {});
  const localStorageRef = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
    setItem(key, value) { storage[key] = String(value); },
    removeItem(key) { delete storage[key]; }
  };

  let clipboardText = '';
  let timerSeq = 0;
  let rafSeq = 0;
  let perfClock = 0;
  let themeCounter = 0;
  const timers = new Map();
  const rafCallbacks = new Map();
  const sandbox = {
    document: doc,
    localStorage: localStorageRef,
    navigator: { clipboard: { readText() { return Promise.resolve(clipboardText); } } },
    performance: { now() { perfClock += 500; return perfClock; } },
    requestAnimationFrame(callback) { rafSeq += 1; rafCallbacks.set(rafSeq, callback); return rafSeq; },
    cancelAnimationFrame(id) { rafCallbacks.delete(id); },
    setTimeout(callback, ms) { timerSeq += 1; timers.set(timerSeq, callback); return timerSeq; },
    clearTimeout(id) { timers.delete(id); },
    getComputedStyle() { return { getPropertyValue() { return ''; } }; },
    console,
    VeloTheme: { apply() {} },
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 700,
    addEventListener() {},
    removeEventListener() {},
    prompt() { return clipboardText; }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(modelSource, sandbox, { filename: 'curve-model.js' });
  vm.runInContext(i18nSource, sandbox, { filename: 'i18n.js' });
  vm.runInContext(physicsPlanSource, sandbox, { filename: 'physics-plan.js' });
  vm.runInContext(mainSource, sandbox, { filename: 'main.js' });

  const api = {
    elements,
    document: doc,
    sandbox,
    curveCtx,
    previewCtx,
    storage,
    i18n: sandbox.VeloI18n,
    state() { return JSON.parse(elements.bezierJsonOutput.value).state; },
    modeButton(modeName) { return modeButtons.find((button) => button.dataset.mode === modeName); },
    easeButton(easeMode) { return easeModeButtons.find((button) => button.dataset.easeMode === easeMode); },
    viewButton(view) { return viewButtons.find((button) => button.dataset.view === view); },
    click(el) { return emit(el, 'click'); },
    setClipboard(text) { clipboardText = String(text); },
    async pasteJson(payload) {
      clipboardText = typeof payload === 'string' ? payload : JSON.stringify(payload);
      await emit(elements.pasteBtn, 'click');
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    },
    presetButton(id) {
      return elements.presetList.querySelectorAll('.preset-item').find((item) => item.dataset.id === id) || null;
    },
    measureDraw(opts = {}) {
      const clearHover = opts.clearHover !== false;
      if (clearHover) emit(elements.curveCanvas, 'pointerleave');
      themeCounter += 1;
      elements.themeColor.value = themeCounter % 2 ? '#123456' : '#654321';
      emit(elements.themeColor, 'input');
      rafCallbacks.clear();
      curveCtx.reset();
      previewCtx.reset();
      emit(elements.fitCurveBtn, 'click');
      rafCallbacks.clear();
      return { curveEvents: curveCtx.events.slice(), previewEvents: previewCtx.events.slice() };
    },
    pointer(target, type, x, y, extra) {
      return emit(target, type, Object.assign({
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: CANVAS_RECT.left + x,
        clientY: CANVAS_RECT.top + y
      }, extra || {}));
    },
    async grab(x, y) {
      await api.pointer(elements.curveCanvas, 'pointerdown', x, y);
      return elements.curveCanvas.style.cursor === 'grabbing';
    },
    async release() {
      await emit(doc, 'pointerup', { pointerId: 1, isPrimary: true });
    },
    setSlider(id, value) {
      elements[id].value = String(value);
      emit(elements[id], 'input');
    }
  };
  return api;
}

function curvePhases(events) {
  const clips = [];
  events.forEach((event, index) => { if (event.type === 'clip') clips.push({ event, index }); });
  if (clips.length !== 2) return { clips, plotOps: [], handleOps: [], afterOps: [], restore0: -1, restore1: -1 };
  const restore0 = matchingRestore(events, clips[0].index);
  const restore1 = matchingRestore(events, clips[1].index);
  return {
    clips,
    restore0,
    restore1,
    plotOps: restore0 > clips[0].index ? events.slice(clips[0].index + 1, restore0) : [],
    handleOps: restore1 > clips[1].index ? events.slice(clips[1].index + 1, restore1) : [],
    afterOps: restore1 > 0 ? events.slice(restore1 + 1).filter((event) => ['stroke', 'fill', 'fillRect', 'arc', 'rect'].includes(event.type)) : []
  };
}

(async () => {
  // ---------------------------------------------------------------------------
  // 1. Canvas clipping in draw(): plot rect for samples, expanded rect for handles,
  //    and drawPlayhead outside any clip.
  // ---------------------------------------------------------------------------
  const clipPanel = createPanel();
  {
    const phases = curvePhases(clipPanel.measureDraw().curveEvents);
    const plotRect = [PLOT_LEFT, PLOT_TOP, PLOT_WIDTH, PLOT_HEIGHT];
    const handleRect = [PLOT_LEFT - 10, PLOT_TOP - 10, PLOT_WIDTH + 20, PLOT_HEIGHT + 20];
    check(
      phases.clips.length === 2
        && JSON.stringify(phases.clips[0].event.rect) === JSON.stringify(plotRect)
        && JSON.stringify(phases.clips[1].event.rect) === JSON.stringify(handleRect),
      'draw() clips curve strokes to exact plot rect and handles to a 10px-expanded rect'
    );
    check(
      phases.restore0 > phases.clips[0].index && phases.restore0 < phases.clips[1].index
        && phases.restore1 > phases.clips[1].index
        && clipPanel.curveCtx.saveDepth() === 0 && clipPanel.curveCtx.activeClip() === null,
      'draw() restores the plot clip before opening the handle clip and restores all saves at the end'
    );
    const sampleStrokes = phases.plotOps.filter((event) => event.type === 'stroke' && event.pathPoints >= 50);
    const handlePhaseSampleStrokes = phases.handleOps.filter((event) => event.type === 'stroke' && event.pathPoints >= 50);
    check(
      sampleStrokes.length === 2 && handlePhaseSampleStrokes.length === 0
        && sampleStrokes.every((event) => event.clip && JSON.stringify(event.clip) === JSON.stringify(plotRect)),
      'both value curve and background speed samples stroke only under the plot clip'
    );
    const anchors = phases.handleOps.filter((event) => event.type === 'fillRect' && event.args[2] === 6 && event.args[3] === 6);
    const leftAnchor = anchors[0];
    const rightAnchor = anchors[anchors.length - 1];
    const expandedClip = phases.clips[1].event.rect;
    check(
      anchors.length >= 2 && leftAnchor && rightAnchor
        && leftAnchor.args[0] < PLOT_LEFT && leftAnchor.args[0] >= expandedClip[0]
        && rightAnchor.args[0] + 6 > PLOT_LEFT + PLOT_WIDTH && rightAnchor.args[0] + 6 <= expandedClip[0] + expandedClip[2],
      'border anchors extend outside the plot box but sit fully inside the expanded handle clip'
    );
    check(
      phases.afterOps.length === 0,
      'no curve or handle drawing happens on the main canvas after the handle clip is restored'
    );
    const playheadArcs = clipPanel.previewCtx.events.filter((event) => event.type === 'arc' && event.args[2] === 5);
    check(
      playheadArcs.length >= 1
        && clipPanel.previewCtx.events.every((event) => event.mainClip === null && event.mainDepth === 0),
      'drawPlayhead paints its playhead marker while the main canvas has no active clip or pending save'
    );
    check(
      clipPanel.previewCtx.clipCount === 0 && playheadArcs.every((event) => Number.isFinite(event.args[0]) && Number.isFinite(event.args[1])),
      'playhead renders on its own unclipped canvas context with finite coordinates'
    );

    await clipPanel.click(clipPanel.viewButton('speed'));
    const speedPhases = curvePhases(clipPanel.measureDraw().curveEvents);
    const speedSampleStrokes = speedPhases.plotOps.filter((event) => event.type === 'stroke' && event.pathPoints >= 50);
    check(
      speedSampleStrokes.length === 2
        && speedSampleStrokes.every((event) => event.clip && event.clip[0] === PLOT_LEFT && event.clip[1] === PLOT_TOP && event.clip[2] === PLOT_WIDTH && event.clip[3] === PLOT_HEIGHT)
        && speedPhases.clips.length === 2,
      'speed edit view also clips both value background and speed sample strokes to the plot rect'
    );
    await clipPanel.click(clipPanel.viewButton('value'));

    // Hover ring near the left border uses the 10px margin to stay whole.
    await clipPanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bezier', x1: 0.01, y1: 0.4, x2: 0.9, y2: 0.6 } });
    const hoverState = clipPanel.state();
    const hoverMetrics = { top: PLOT_TOP, height: PLOT_HEIGHT };
    const { range: hoverRange } = expectedValueRange(hoverState);
    const hoverX = PLOT_LEFT + hoverState.x1 * PLOT_WIDTH;
    const hoverY = toY(hoverState.y1, hoverRange, hoverMetrics);
    await clipPanel.pointer(clipPanel.elements.curveCanvas, 'pointermove', hoverX, hoverY);
    const hoverPhases = curvePhases(clipPanel.measureDraw({ clearHover: false }).curveEvents);
    const rings = hoverPhases.handleOps.filter((event) => event.type === 'arc' && event.args[2] === 8);
    check(
      rings.length >= 1 && rings.every((event) => {
        const left = event.args[0] - event.args[2];
        const clip = event.clip;
        return clip && left < PLOT_LEFT && left >= clip[0] && event.args[0] + event.args[2] <= clip[0] + clip[2];
      }),
      'handle hover rings near the border extend past plot left edge yet fit inside the expanded handle clip'
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Non-standard (wheel) modes draw only the real curve endpoints and expose
  //    no grabbable ghost or stale handles.
  // ---------------------------------------------------------------------------
  const ghostPanel = createPanel();
  {
    await ghostPanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bezier', x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.7 } });
    const stdState = ghostPanel.state();
    const stdInfo = expectedValueRange(stdState);
    const stdPhases = curvePhases(ghostPanel.measureDraw().curveEvents);
    const stdAnchors = stdPhases.handleOps.filter((event) => event.type === 'fillRect' && event.args[2] === 6);
    const stdHandles = stdPhases.handleOps.filter((event) => event.type === 'arc' && event.args[2] === 5);
    check(stdAnchors.length === 2 && stdHandles.length === 2, 'standard Bezier control draws 2 endpoint anchors and 2 bezier handles (positive control)');

    const handleX = PLOT_LEFT + stdState.x1 * PLOT_WIDTH;
    const handleY = toY(stdState.y1, stdInfo.range, { top: PLOT_TOP, height: PLOT_HEIGHT });
    const grabbedStd = await ghostPanel.grab(handleX, handleY);
    await ghostPanel.release();
    check(grabbedStd && ghostPanel.elements.curveCanvas.style.cursor === '', 'findHandle hits a real Bezier handle in standard mode (positive control)');

    for (const easeMode of ['yoyo', 'attack', 'return']) {
      await ghostPanel.pasteJson({
        format: 'velo-ae-curve',
        version: 1,
        state: { mode: 'bezier', ease_mode: easeMode, x1: 0.25, y1: 0.85, x2: 0.75, y2: 0.2 }
      });
      const state = ghostPanel.state();
      check(state.ease_mode === easeMode, `Bezier + ${easeMode} wheel mode is active for handle tests`);
      const { samples, range } = expectedValueRange(state);
      const startValue = model.clamp(samples.values[0], range[0], range[1]);
      const endValue = model.clamp(samples.values[samples.values.length - 1], range[0], range[1]);
      const expectedStartY = toY(startValue, range, { top: PLOT_TOP, height: PLOT_HEIGHT });
      const expectedEndY = toY(endValue, range, { top: PLOT_TOP, height: PLOT_HEIGHT });
      const phases = curvePhases(ghostPanel.measureDraw().curveEvents);
      const anchors = phases.handleOps.filter((event) => event.type === 'fillRect' && event.args[2] === 6 && event.args[3] === 6);
      const circles = phases.handleOps.filter((event) => event.type === 'arc');
      const handleStrokes = phases.handleOps.filter((event) => event.type === 'stroke' || event.type === 'fill');
      const anchorPositions = anchors.map((event) => [event.args[0] + 3, event.args[1] + 3]);
      check(
        anchors.length === 2 && circles.length === 0 && handleStrokes.length === 0
          && approx(anchorPositions[0][0], PLOT_LEFT) && approx(anchorPositions[0][1], expectedStartY)
          && approx(anchorPositions[1][0], PLOT_LEFT + PLOT_WIDTH) && approx(anchorPositions[1][1], expectedEndY),
        `Bezier + ${easeMode} draws exactly the two real sample-curve endpoint anchors and zero handles`
      );

      const probePoints = [
        [PLOT_LEFT + PLOT_WIDTH, toY(1, range, { top: PLOT_TOP, height: PLOT_HEIGHT })],
        [PLOT_LEFT + state.x1 * PLOT_WIDTH, toY(state.y1, range, { top: PLOT_TOP, height: PLOT_HEIGHT })],
        [PLOT_LEFT + state.x2 * PLOT_WIDTH, toY(state.y2, range, { top: PLOT_TOP, height: PLOT_HEIGHT })],
        [PLOT_LEFT + 0.5 * PLOT_WIDTH, toY(samples.values[Math.floor(samples.values.length / 2)], range, { top: PLOT_TOP, height: PLOT_HEIGHT })]
      ];
      const probesInPlot = probePoints.every(([px, py]) => px >= PLOT_LEFT && px <= PLOT_LEFT + PLOT_WIDTH && py >= PLOT_TOP && py <= PLOT_TOP + PLOT_HEIGHT);
      check(probesInPlot, `Bezier + ${easeMode} ghost-handle probes lie inside the visible plot box`);
      const jsonBefore = ghostPanel.elements.bezierJsonOutput.value;
      let grabbed = false;
      for (const [px, py] of probePoints) {
        ghostPanel.elements.curveCanvas.style.cursor = '';
        await ghostPanel.grab(px, py);
        if (ghostPanel.elements.curveCanvas.style.cursor === 'grabbing') grabbed = true;
        await ghostPanel.pointer(ghostPanel.document, 'pointermove', px + 12, py - 10);
        await ghostPanel.release();
      }
      const jsonAfter = ghostPanel.elements.bezierJsonOutput.value;
      check(!grabbed && jsonAfter === jsonBefore, `findHandle misses ghost/stale handle positions in Bezier + ${easeMode} and drag does not mutate state`);
    }

    // Specifically verify yoyo end anchor is at value 0, not the stale (1,1) point.
    await ghostPanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bezier', ease_mode: 'yoyo' } });
    const yoyoState = ghostPanel.state();
    const yoyoRange = expectedValueRange(yoyoState).range;
    const yoyoPhases = curvePhases(ghostPanel.measureDraw().curveEvents);
    const yoyoAnchors = yoyoPhases.handleOps.filter((event) => event.type === 'fillRect' && event.args[2] === 6);
    const yoyoEndY = yoyoAnchors[1].args[1] + 3;
    check(
      yoyoAnchors.length === 2
        && approx(yoyoEndY, toY(0, yoyoRange, { top: PLOT_TOP, height: PLOT_HEIGHT }))
        && Math.abs(yoyoEndY - toY(1, yoyoRange, { top: PLOT_TOP, height: PLOT_HEIGHT })) > 100,
      'Bezier + yoyo marks its end at sampled value 0 rather than a ghost (1, 1) anchor'
    );

    // Multi-segment Bezier with interior anchors still shows/hits nothing in wheel mode.
    const multiBase = model.splitAt(model.normalize({ mode: 'bezier', x1: 0.2, y1: 0.2, x2: 0.8, y2: 0.9 }), 0.5);
    await ghostPanel.pasteJson({
      format: 'velo-ae-curve',
      version: 2,
      state: Object.assign(model.serializable(multiBase), { ease_mode: 'yoyo' })
    });
    const multiState = ghostPanel.state();
    check(multiState.segments && multiState.segments.length >= 2 && multiState.ease_mode === 'yoyo', 'wheel-mode fixture carries multi-segment Bezier data');
    const multiRange = expectedValueRange(multiState).range;
    const interior = multiState.segments[1][0];
    const interiorX = PLOT_LEFT + interior[0] * PLOT_WIDTH;
    const interiorY = toY(interior[1], multiRange, { top: PLOT_TOP, height: PLOT_HEIGHT });
    const multiPhases = curvePhases(ghostPanel.measureDraw().curveEvents);
    const multiAnchors = multiPhases.handleOps.filter((event) => event.type === 'fillRect' && event.args[2] === 6);
    ghostPanel.elements.curveCanvas.style.cursor = '';
    await ghostPanel.grab(interiorX, interiorY);
    const grabbedInterior = ghostPanel.elements.curveCanvas.style.cursor === 'grabbing';
    await ghostPanel.release();
    check(multiAnchors.length === 2 && !grabbedInterior, 'multi-segment Bezier + yoyo hides interior anchors and findHandle ignores them');
  }

  // ---------------------------------------------------------------------------
  // 3. Elastic / Bounce handles stay inside the plot (with margin) and grabbing
  //    a clamped handle does not make parameters jump.
  // ---------------------------------------------------------------------------
  const clampPanel = createPanel();
  {
    await clampPanel.click(clampPanel.modeButton('bounce'));
    clampPanel.setSlider('corSlider', 95);
    clampPanel.setSlider('periodSlider', 200);
    let bounceState = clampPanel.state();
    check(bounceState.bounce_period === 2 && bounceState.restitution === 0.95, 'Bounce fixture reaches period 2.0 and restitution 0.95 through sliders');

    const bounceDraw = curvePhases(clampPanel.measureDraw().curveEvents);
    const bounceCircles = bounceDraw.handleOps.filter((event) => event.type === 'arc' && event.args[2] === 5);
    const bc = bounceCircles[0] ? bounceCircles[0].args : [NaN, NaN, NaN];
    const rawBounceX = PLOT_LEFT + bounceState.bounce_period * (bounceState.restitution + 1) * 0.5 * PLOT_WIDTH;
    check(
      bounceCircles.length === 1
        && bc[0] >= PLOT_LEFT + MARGIN_X - 1e-6 && bc[0] <= PLOT_LEFT + PLOT_WIDTH - MARGIN_X + 1e-6
        && bc[1] >= PLOT_TOP + MARGIN_Y - 1e-6 && bc[1] <= PLOT_TOP + PLOT_HEIGHT - MARGIN_Y + 1e-6
        && bc[0] < rawBounceX - 100,
      'Bounce control handle with period 2.0 / high restitution is drawn clamped inside plot margins, not at raw u > 1.9'
    );
    const bounceBeforeGrab = clampPanel.state();
    const grabbedBounce = await clampPanel.grab(bc[0], bc[1]);
    const afterGrabBounce = clampPanel.state();
    check(
      grabbedBounce && approx(afterGrabBounce.bounce_period, bounceBeforeGrab.bounce_period, 1e-6) && approx(afterGrabBounce.restitution, bounceBeforeGrab.restitution, 1e-6),
      'grabbing a clamped Bounce handle leaves bounce_period and restitution unchanged on grab'
    );
    await clampPanel.pointer(clampPanel.document, 'pointermove', bc[0] - 20, bc[1]);
    const afterMoveBounce = clampPanel.state();
    await clampPanel.release();
    check(
      afterMoveBounce.bounce_period < 2 && afterMoveBounce.bounce_period > 1.75,
      'dragging a clamped Bounce handle 20px left moves bounce_period smoothly without snapping toward clamped u'
    );

    // Case where raw handle sits just outside the plot right edge but still inside the canvas rect.
    clampPanel.setSlider('periodSlider', 105.6);
    const slightState = clampPanel.state();
    const slightDraw = curvePhases(clampPanel.measureDraw().curveEvents);
    const slightCircle = slightDraw.handleOps.find((event) => event.type === 'arc' && event.args[2] === 5).args;
    const slightRawX = PLOT_LEFT + slightState.bounce_period * (slightState.restitution + 1) * 0.5 * PLOT_WIDTH;
    const plotRight = PLOT_LEFT + PLOT_WIDTH;
    check(slightRawX > plotRight && slightRawX < CANVAS_RECT.width && slightRawX - slightCircle[0] > 16, 'slightly-overhanging Bounce fixture places raw handle outside plot and >16px from clamped handle');
    const grabbedRawGhost = await clampPanel.grab(slightRawX, slightCircle[1]);
    await clampPanel.release();
    const grabbedClampedReal = await clampPanel.grab(slightCircle[0], slightCircle[1]);
    await clampPanel.release();
    check(!grabbedRawGhost && grabbedClampedReal, 'findHandle for Bounce uses the clamped handle position, not the raw overhanging position');

    // Restitution 0 puts handle Y near value 1; period 2 pushes X to the right clamp.
    clampPanel.setSlider('corSlider', 0);
    clampPanel.setSlider('periodSlider', 200);
    const highBounceCircle = curvePhases(clampPanel.measureDraw().curveEvents).handleOps.find((event) => event.type === 'arc' && event.args[2] === 5).args;
    check(
      highBounceCircle[0] >= PLOT_LEFT + MARGIN_X - 1e-6 && highBounceCircle[0] <= plotRight - MARGIN_X + 1e-6
        && highBounceCircle[1] >= PLOT_TOP + MARGIN_Y - 1e-6 && highBounceCircle[1] <= PLOT_TOP + PLOT_HEIGHT - MARGIN_Y + 1e-6,
      'Bounce handle stays inside margins across extreme restitution values too'
    );

    // Elastic: frequency 0.5 puts control at u = 1 (right edge) and decay is always at u = 1.
    await clampPanel.click(clampPanel.modeButton('elastic'));
    clampPanel.setSlider('freqSlider', 50);
    clampPanel.setSlider('ampSlider', 90);
    const elasticDraw = curvePhases(clampPanel.measureDraw().curveEvents);
    const elasticSquares = elasticDraw.handleOps.filter((event) => event.type === 'rect' && event.args[2] === 8 && event.args[3] === 8)
      .map((event) => [event.args[0] + 4, event.args[1] + 4]);
    check(
      elasticSquares.length === 2 && elasticSquares.every(([x, y]) =>
        x >= PLOT_LEFT + MARGIN_X - 1e-6 && x <= plotRight - MARGIN_X + 1e-6
        && y >= PLOT_TOP + MARGIN_Y - 1e-6 && y <= PLOT_TOP + PLOT_HEIGHT - MARGIN_Y + 1e-6)
        && elasticSquares.every(([x]) => x <= plotRight - MARGIN_X + 1e-6),
      'Elastic control and decay handles (at u = 1) are both drawn inside plot margins'
    );
    const elasticBefore = clampPanel.state();
    const grabbedElastic = await clampPanel.grab(elasticSquares[0][0], elasticSquares[0][1]);
    const elasticAfterGrab = clampPanel.state();
    await clampPanel.release();
    check(
      grabbedElastic && approx(elasticAfterGrab.frequency, elasticBefore.frequency, 1e-6) && approx(elasticAfterGrab.elastic_gain, elasticBefore.elastic_gain, 1e-6),
      'grabbing Elastic control clamped from u = 1 keeps frequency and amplitude unchanged'
    );

    await clampPanel.click(clampPanel.elements.directionBtn);
    const dirState = clampPanel.state();
    clampPanel.setSlider('ampSlider', 100);
    const inElasticSquares = curvePhases(clampPanel.measureDraw().curveEvents).handleOps
      .filter((event) => event.type === 'rect' && event.args[2] === 8 && event.args[3] === 8)
      .map((event) => [event.args[0] + 4, event.args[1] + 4]);
    check(
      dirState.direction !== 'out' && inElasticSquares.length === 2 && inElasticSquares.every(([x, y]) =>
        x >= PLOT_LEFT + MARGIN_X - 1e-6 && x <= plotRight - MARGIN_X + 1e-6
        && y >= PLOT_TOP + MARGIN_Y - 1e-6 && y <= PLOT_TOP + PLOT_HEIGHT - MARGIN_Y + 1e-6),
      'Elastic handles remain clamped inside margins after direction switch and max amplitude'
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Family / ease-mode whitelist and normalization across entry points.
  // ---------------------------------------------------------------------------
  const gatePanel = createPanel({
    userPresets: [
      { id: 'preset_user_elyoyo', label: 'Elastic Yoyo Preset', state: model.serializable({ mode: 'elastic', ease_mode: 'yoyo' }) },
      { id: 'preset_user_ellin', label: 'Elastic Linear Preset', state: model.serializable({ mode: 'elastic', ease_mode: 'linear' }) },
      { id: 'preset_user_bzyoyo', label: 'Bezier Yoyo Preset', state: model.serializable({ mode: 'bezier', ease_mode: 'yoyo' }) }
    ]
  });
  {
    for (const family of ['elastic', 'bounce']) {
      await gatePanel.click(gatePanel.modeButton(family));
      for (const easeMode of ['attack', 'return', 'yoyo']) {
        const button = gatePanel.easeButton(easeMode);
        const title = button.title || '';
        const hasExplanatoryTitle = title.includes(gatePanel.i18n.t(`mode.${easeMode}`)) && title.includes(gatePanel.i18n.t('mode.bezier'));
        check(
          button.disabled === true && button.getAttribute('aria-disabled') === 'true' && title.length > 0 && hasExplanatoryTitle,
          `${family} disables ease-mode button "${easeMode}" with aria-disabled="true" and explanatory title`
        );
      }
      const standardBtn = gatePanel.easeButton('standard');
      const linearBtn = gatePanel.easeButton('linear');
      check(
        standardBtn.disabled === false && standardBtn.getAttribute('aria-disabled') === 'false'
          && linearBtn.disabled === false && linearBtn.getAttribute('aria-disabled') === 'false',
        `${family} keeps standard and linear ease-mode buttons enabled with aria-disabled="false"`
      );
      // Programmatic click on a disabled wheel button must also be ignored.
      await gatePanel.click(gatePanel.easeButton('yoyo'));
      check(gatePanel.state().ease_mode === 'standard', `${family} click handler rejects disabled yoyo ease mode`);
    }

    await gatePanel.click(gatePanel.modeButton('bezier'));
    for (const easeMode of ['standard', 'linear', 'attack', 'return', 'yoyo']) {
      const button = gatePanel.easeButton(easeMode);
      if (button.disabled !== false || button.getAttribute('aria-disabled') !== 'false') {
        check(false, `Bezier keeps "${easeMode}" enabled`);
      }
    }
    check(true, 'Bezier keeps all five ease-mode buttons enabled with aria-disabled="false"');

    await gatePanel.click(gatePanel.easeButton('linear'));
    check(gatePanel.state().ease_mode === 'linear', 'clicking an enabled linear button still activates linear mode');

    // Mode switch normalization from Bezier wheel modes into Elastic / Bounce.
    await gatePanel.click(gatePanel.easeButton('yoyo'));
    check(gatePanel.state().ease_mode === 'yoyo', 'precondition: Bezier + yoyo selected before family switch');
    await gatePanel.click(gatePanel.modeButton('elastic'));
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'standard', 'switching Bezier + yoyo to Elastic falls back ease_mode to standard');

    await gatePanel.click(gatePanel.modeButton('bezier'));
    await gatePanel.click(gatePanel.easeButton('attack'));
    await gatePanel.click(gatePanel.modeButton('bounce'));
    const bounceAttackSwitch = gatePanel.state().ease_mode;
    await gatePanel.click(gatePanel.modeButton('bezier'));
    await gatePanel.click(gatePanel.easeButton('return'));
    await gatePanel.click(gatePanel.modeButton('elastic'));
    check(bounceAttackSwitch === 'standard' && gatePanel.state().ease_mode === 'standard', 'switching Bezier + attack to Bounce and Bezier + return to Elastic normalizes to standard');

    await gatePanel.click(gatePanel.modeButton('bezier'));
    await gatePanel.click(gatePanel.easeButton('linear'));
    await gatePanel.click(gatePanel.modeButton('elastic'));
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'linear', 'switching Bezier + linear to Elastic preserves linear ease_mode');

    // JSON paste normalization and preservation.
    await gatePanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'elastic', ease_mode: 'yoyo' } });
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'standard', 'JSON paste normalizes elastic + yoyo to elastic + standard');

    await gatePanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bounce', ease_mode: 'attack' } });
    const pasteBounceAttack = gatePanel.state().ease_mode;
    await gatePanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bounce', ease_mode: 'return' } });
    check(pasteBounceAttack === 'standard' && gatePanel.state().ease_mode === 'standard', 'JSON paste normalizes bounce + attack and bounce + return to standard');

    await gatePanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'elastic', ease_mode: 'linear' } });
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'linear', 'JSON paste preserves elastic + linear unchanged');

    await gatePanel.pasteJson({ format: 'velo-ae-curve', version: 1, state: { mode: 'bezier', ease_mode: 'yoyo' } });
    check(gatePanel.state().mode === 'bezier' && gatePanel.state().ease_mode === 'yoyo', 'JSON paste preserves bezier + yoyo unchanged');

    // Preset loading from preset list (user presets seeded in localStorage).
    await gatePanel.click(gatePanel.modeButton('elastic'));
    const elYoyoPreset = gatePanel.presetButton('preset_user_elyoyo');
    check(Boolean(elYoyoPreset), 'seeded elastic user preset is listed under elastic family');
    await gatePanel.click(elYoyoPreset);
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'standard', 'loading a user preset with mode elastic + ease_mode yoyo normalizes ease_mode to standard');

    await gatePanel.click(gatePanel.presetButton('preset_user_ellin'));
    check(gatePanel.state().mode === 'elastic' && gatePanel.state().ease_mode === 'linear', 'loading an elastic + linear user preset preserves linear');

    await gatePanel.click(gatePanel.modeButton('bezier'));
    await gatePanel.click(gatePanel.presetButton('preset_user_bzyoyo'));
    check(gatePanel.state().mode === 'bezier' && gatePanel.state().ease_mode === 'yoyo', 'loading a bezier + yoyo user preset preserves yoyo');

    // Preset file import -> preset click path also normalizes.
    const importedPayload = JSON.stringify([{ name: 'Imported Bounce Wheel', curve: { mode: 'bounce', ease_mode: 'yoyo' } }]);
    gatePanel.elements.presetFileInput.files = [{ text: async () => importedPayload }];
    await emit(gatePanel.elements.presetFileInput, 'change');
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    await gatePanel.click(gatePanel.modeButton('bounce'));
    const importedItem = gatePanel.elements.presetList.querySelectorAll('.preset-item')
      .find((item) => item.dataset.id !== 'preset_user_elyoyo' && item.querySelector('.preset-label') && item.querySelector('.preset-label').textContent === 'Imported Bounce Wheel');
    check(Boolean(importedItem), 'imported preset file adds a selectable user preset card');
    if (importedItem) await gatePanel.click(importedItem);
    check(gatePanel.state().mode === 'bounce' && gatePanel.state().ease_mode === 'standard', 'loading a preset imported with bounce + yoyo normalizes ease_mode to standard');
  }

  // ---------------------------------------------------------------------------
  // 5. Overshoot panel visibility/enabled matrix across all 9 reachable combos.
  // ---------------------------------------------------------------------------
  const matrixPanel = createPanel();
  {
    const reachable = [
      ['bezier', 'standard'], ['bezier', 'linear'], ['bezier', 'attack'], ['bezier', 'return'], ['bezier', 'yoyo'],
      ['elastic', 'standard'], ['elastic', 'linear'],
      ['bounce', 'standard'], ['bounce', 'linear']
    ];
    const shouldShow = new Set(['bezier+attack', 'bezier+return', 'elastic+standard']);
    let shownCount = 0;
    let hiddenCount = 0;
    let allReached = true;
    for (const [modeName, easeMode] of reachable) {
      await matrixPanel.click(matrixPanel.modeButton('bezier'));
      await matrixPanel.click(matrixPanel.easeButton(easeMode));
      await matrixPanel.click(matrixPanel.modeButton(modeName));
      const state = matrixPanel.state();
      if (state.mode !== modeName || state.ease_mode !== easeMode) allReached = false;
      const key = `${modeName}+${easeMode}`;
      const expectedVisible = shouldShow.has(key);
      const panelHidden = matrixPanel.elements.overshootParamsPanel.hidden;
      const sliderDisabled = matrixPanel.elements.overshootSlider.disabled;
      const ariaDisabled = matrixPanel.elements.overshootSlider.getAttribute('aria-disabled');
      const labelInactive = matrixPanel.elements.overshootSlider.closest('label').classList.contains('control-inactive');
      if (expectedVisible && !panelHidden && !sliderDisabled) shownCount += 1;
      if (!expectedVisible && panelHidden && sliderDisabled) hiddenCount += 1;
      check(
        !panelHidden === expectedVisible && sliderDisabled === !expectedVisible
          && ariaDisabled === String(!expectedVisible) && labelInactive === !expectedVisible,
        `overshoot panel matrix ${key}: ${expectedVisible ? 'visible, enabled, aria-disabled=false' : 'hidden, disabled, aria-disabled=true'}`
      );
    }
    check(allReached, 'all 9 tested (family, ease_mode) combinations are reachable through real UI clicks');
    check(shownCount === 3 && hiddenCount === 6, 'exactly 3 reachable combinations show overshoot panel and 6 hide it');
  }

  // ---------------------------------------------------------------------------
  // 6. Missing #status / #statusText / #healthDot never throw and status flows
  //    through #statusToast.
  // ---------------------------------------------------------------------------
  const headerIds = ['status', 'statusText', 'healthDot'];
  let noHeaderPanel = null;
  let startupError = null;
  try {
    noHeaderPanel = createPanel({ omitIds: headerIds });
  } catch (error) {
    startupError = error;
  }
  check(!startupError, `main.js starts normally when #status, #statusText and #healthDot are absent${startupError ? ` (${startupError.message})` : ''}`);

  if (noHeaderPanel) {
    check(
      headerIds.every((id) => noHeaderPanel.document.getElementById(id) === null) && Boolean(noHeaderPanel.elements.statusToast),
      'stub DOM really lacks #status/#statusText/#healthDot while keeping #statusToast'
    );
    await noHeaderPanel.click(noHeaderPanel.modeButton('elastic'));
    const expectedModeToast = noHeaderPanel.i18n.t('status.mode', { mode: noHeaderPanel.i18n.t('mode.elastic') });
    check(
      noHeaderPanel.elements.statusToast.hidden === false
        && noHeaderPanel.elements.toastText.textContent === expectedModeToast
        && noHeaderPanel.elements.statusToast.dataset.state === 'ready',
      'mode change without header status nodes updates #toastText and opens #statusToast'
    );

    // Warning status path via unsupported double-click anchor insertion on Elastic.
    await emit(noHeaderPanel.elements.curveCanvas, 'dblclick', { clientX: 200, clientY: 160, preventDefault() {}, stopPropagation() {} });
    check(
      noHeaderPanel.elements.statusToast.dataset.state === 'warning' && noHeaderPanel.elements.toastDot.dataset.state === 'warning'
        && noHeaderPanel.elements.toastText.textContent === noHeaderPanel.i18n.t('status.multiPointUnavailable'),
      'warning status without header nodes drives #statusToast state and #toastDot color'
    );
    await noHeaderPanel.click(noHeaderPanel.elements.multiPointClose);
    check(noHeaderPanel.elements.multiPointModal.hidden === true, 'multi-point dialog closes cleanly without header status nodes');

    // Error status path via invalid JSON paste.
    await noHeaderPanel.pasteJson('{definitely not json');
    check(
      noHeaderPanel.elements.statusToast.dataset.state === 'error'
        && noHeaderPanel.elements.statusToast.getAttribute('role') === 'alert'
        && noHeaderPanel.elements.toastText.textContent.length > 0,
      'error status without header nodes updates #statusToast to alert/error with message text'
    );

    // Preset status and dismiss lifecycle (Escape -> closeToast -> renderStatus).
    await noHeaderPanel.click(noHeaderPanel.modeButton('bezier'));
    await noHeaderPanel.click(noHeaderPanel.presetButton('smooth'));
    check(
      noHeaderPanel.elements.toastText.textContent.includes('Smooth') && noHeaderPanel.elements.statusToast.dataset.state === 'ready',
      'preset selection status renders on #statusToast without header status nodes'
    );
    await emit(noHeaderPanel.document, 'keydown', { key: 'Escape', target: noHeaderPanel.document.body });
    check(
      noHeaderPanel.elements.statusToast.hidden === true
        && noHeaderPanel.elements.toastText.textContent === noHeaderPanel.i18n.t('status.ready'),
      'dismissing toast via Escape closes #statusToast and resets status text without throwing'
    );

    // Partial omissions of each header node individually.
    for (const singleId of headerIds) {
      let singleError = null;
      let panel = null;
      try {
        panel = createPanel({ omitIds: [singleId] });
        await panel.click(panel.modeButton('bounce'));
      } catch (error) {
        singleError = error;
      }
      check(
        !singleError && panel && panel.elements.statusToast.hidden === false && panel.elements.toastText.textContent.length > 0,
        `omitting only #${singleId} keeps startup and toast status updates error-free`
      );
    }
  }

  // Positive control: with header nodes present they still update normally.
  check(
    clipPanel.elements.statusText.textContent.length > 0
      && clipPanel.elements.status.dataset.state === 'ready'
      && clipPanel.elements.healthDot.dataset.state === 'ready',
    'control panel with header status nodes present still updates header badge text and health state'
  );

  console.log(`1..${checks}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
