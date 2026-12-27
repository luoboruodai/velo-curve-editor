#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18n = require('../VeloAE/js/i18n.js');
const model = require('../VeloAE/js/curve-model.js');

const html = fs.readFileSync(path.join(__dirname, '../VeloAE/index.html'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '../VeloAE/js/main.js'), 'utf8');
const i18nSource = fs.readFileSync(path.join(__dirname, '../VeloAE/js/i18n.js'), 'utf8');
let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
  console.log(`ok ${checks} - ${message}`);
}

check(JSON.stringify(i18n.LANGUAGES) === JSON.stringify(['zh-CN', 'en', 'ja', 'ko']), 'exact four language values are exposed');
check(i18n.DEFAULT_LANGUAGE === 'zh-CN', 'Chinese is the default language');
const keys = Object.keys(i18n.dictionaries['zh-CN']).sort();
check(keys.length > 130, 'the centralized dictionary covers the full panel');
i18n.LANGUAGES.forEach((language) => {
  check(JSON.stringify(Object.keys(i18n.dictionaries[language]).sort()) === JSON.stringify(keys), `${language} has the complete translation key set`);
  check(keys.every((key) => typeof i18n.dictionaries[language][key] === 'string' && i18n.dictionaries[language][key].length > 0), `${language} has no empty translations`);
});
Object.keys(model.PRESETS).forEach((id) => {
  check(keys.includes(`preset.${id}`), `built-in preset has a centralized label: ${id}`);
});

function placeholdersOf(text) {
  const found = [];
  String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    if (!found.includes(name)) found.push(name);
    return match;
  });
  return found.sort();
}

const NEW_V130_KEYS = [
  'param.stiffness',
  'param.settle',
  'param.heavy',
  'param.firstBounce',
  'settings.sparseKeys',
  'settings.sparseKeysHint',
  'ease.clearBaked',
  'ease.clearBakedTitle',
  'status.clearingBaked',
  'status.clearedBaked',
  'status.noBakedKeys',
  'status.applyingPhysics',
  'status.appliedPhysics',
  'status.physicsFallbackBake',
  'error.invalidPhysicsPlan',
  'shortcut.playPause',
  'shortcut.reverse',
  'shortcut.smooth',
  'shortcut.read',
  'shortcut.apply'
];
NEW_V130_KEYS.forEach((key) => {
  i18n.LANGUAGES.forEach((language) => {
    const value = i18n.dictionaries[language][key];
    check(typeof value === 'string' && value.trim().length > 0, `v1.3.0 key is present and non-empty in ${language}: ${key}`);
    const rendered = i18n.t(key, {}, language);
    check(typeof rendered === 'string' && rendered.trim().length > 0 && rendered !== key, `v1.3.0 key resolves via t() in ${language}: ${key}`);
  });
});

const NEW_V140_KEYS = [
  'mode.linear',
  'mode.attack',
  'mode.return',
  'mode.yoyo',
  'param.overshoot',
  'status.flatYoyo',
  'status.previewActive',
  'confirm.deletePreset',
  'confirm.deletePresetYes',
  'confirm.resetDefaults',
  'confirm.resetDefaultsYes',
  'action.cancel',
  'tooltip.livePreview'
];
const REQUIRED_EXISTING_KEYS = [
  'status.inspecting',
  'status.applying',
  'status.reading',
  'status.readAdjusted'
];
NEW_V140_KEYS.forEach((key) => {
  check(keys.includes(key), `zh-CN key set includes v1.4.0 key: ${key}`);
});
NEW_V140_KEYS.concat(REQUIRED_EXISTING_KEYS).forEach((key) => {
  i18n.LANGUAGES.forEach((language) => {
    const value = i18n.dictionaries[language][key];
    check(typeof value === 'string' && value.trim().length > 0, `v1.4.0/required key is present and non-empty in ${language}: ${key}`);
    const rendered = i18n.t(key, {}, language);
    check(typeof rendered === 'string' && rendered.trim().length > 0 && rendered !== key, `v1.4.0/required key resolves via t() in ${language}: ${key}`);
  });
});

const EXPECTED_V140 = {
  'zh-CN': {
    'mode.linear': '线性',
    'mode.attack': '急袭',
    'mode.return': '回弹',
    'mode.yoyo': '往返',
    'param.overshoot': '超调',
    'status.flatYoyo': '首尾同值，超调将被压平',
    'status.previewActive': '实时预览中',
    'confirm.deletePreset': '确认删除？',
    'confirm.deletePresetYes': '删除',
    'confirm.resetDefaults': '将重置语言、主题、预设位置、网格与当前曲线。',
    'confirm.resetDefaultsYes': '恢复默认',
    'action.cancel': '取消',
    'tooltip.livePreview': '拖动时实时预览（单次撤销）'
  },
  en: {
    'mode.linear': 'Linear',
    'mode.attack': 'Attack',
    'mode.return': 'Return',
    'mode.yoyo': 'Yoyo',
    'param.overshoot': 'Overshoot',
    'status.flatYoyo': 'Start and end values match; overshoot will flatten',
    'status.previewActive': 'Live preview',
    'confirm.deletePreset': 'Delete preset?',
    'confirm.deletePresetYes': 'Delete',
    'confirm.resetDefaults': 'Resets language, theme, preset layout, grid, and the current curve.',
    'confirm.resetDefaultsYes': 'Restore defaults',
    'action.cancel': 'Cancel',
    'tooltip.livePreview': 'Live preview while dragging (single undo)'
  },
  ja: {
    'mode.linear': 'リニア',
    'mode.attack': 'アタック',
    'mode.return': '戻り',
    'mode.yoyo': '往復',
    'param.overshoot': 'オーバーシュート',
    'status.flatYoyo': '始点と終点が同値のためオーバーシュートは平坦化されます',
    'status.previewActive': 'ライブプレビュー中',
    'confirm.deletePreset': 'プリセットを削除？',
    'confirm.deletePresetYes': '削除',
    'confirm.resetDefaults': '言語・テーマ・プリセット配置・グリッド・現在のカーブをリセットします。',
    'confirm.resetDefaultsYes': '初期設定に戻す',
    'action.cancel': 'キャンセル',
    'tooltip.livePreview': 'ドラッグ中にライブプレビュー（取り消し1回）'
  },
  ko: {
    'mode.linear': '리니어',
    'mode.attack': '어택',
    'mode.return': '리턴',
    'mode.yoyo': '요요',
    'param.overshoot': '오버슈트',
    'status.flatYoyo': '시작과 끝 값이 같아 오버슈트가 평탄화됩니다',
    'status.previewActive': '실시간 미리보기',
    'confirm.deletePreset': '프리셋을 삭제할까요?',
    'confirm.deletePresetYes': '삭제',
    'confirm.resetDefaults': '언어, 테마, 프리셋 위치, 그리드 및 현재 곡선을 초기화합니다.',
    'confirm.resetDefaultsYes': '기본값 복원',
    'action.cancel': '취소',
    'tooltip.livePreview': '드래그 중 실시간 미리보기 (단일 실행 취소)'
  }
};
i18n.LANGUAGES.forEach((language) => {
  const expectedKeys = Object.keys(EXPECTED_V140[language]).sort();
  check(JSON.stringify(expectedKeys) === JSON.stringify(NEW_V140_KEYS.slice().sort()), `${language} v1.4.0 expectation table covers every new key`);
  expectedKeys.forEach((key) => {
    check(i18n.t(key, {}, language) === EXPECTED_V140[language][key], `${language} translates v1.4.0 key accurately: ${key}`);
  });
});

const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const GRID_BUTTON_KEYS = [
  'mode.linear',
  'mode.attack',
  'mode.return',
  'mode.yoyo',
  'param.overshoot',
  'confirm.deletePresetYes',
  'action.cancel'
];
i18n.LANGUAGES.forEach((language) => {
  GRID_BUTTON_KEYS.forEach((key) => {
    const label = i18n.t(key, {}, language);
    if (CJK_PATTERN.test(label)) {
      const glyphs = label.replace(/\s+/g, '').length;
      check(glyphs <= 8, `${language} button label fits 280px 3-column grid (<=8 CJK chars, got ${glyphs}): ${key} = ${label}`);
    } else {
      check(label.length <= 12, `${language} button label fits 280px 3-column grid (<=12 Latin chars, got ${label.length}): ${key} = ${label}`);
    }
  });
});
['zh-CN', 'ja', 'ko'].forEach((language) => {
  const label = i18n.t('confirm.resetDefaultsYes', {}, language);
  const glyphs = label.replace(/\s+/g, '').length;
  check(glyphs <= 8, `${language} reset-defaults confirm button stays compact (<=8 CJK chars, got ${glyphs}): ${label}`);
});
keys.forEach((key) => {
  const expected = JSON.stringify(placeholdersOf(i18n.dictionaries['zh-CN'][key]));
  i18n.LANGUAGES.forEach((language) => {
    check(JSON.stringify(placeholdersOf(i18n.dictionaries[language][key])) === expected, `${language} preserves placeholder parity for ${key}`);
  });
});
check(JSON.stringify(placeholdersOf(i18n.dictionaries['zh-CN']['status.clearedBaked'])) === JSON.stringify(['props', 'removed']), 'status.clearedBaked declares {props} and {removed} placeholders');
check(JSON.stringify(placeholdersOf(i18n.dictionaries['zh-CN']['status.appliedPhysics'])) === JSON.stringify(['keys', 'props']), 'status.appliedPhysics declares {keys} and {props} placeholders');
i18n.LANGUAGES.forEach((language) => {
  const cleared = i18n.t('status.clearedBaked', { removed: 12, props: 3 }, language);
  check(cleared.includes('12') && cleared.includes('3') && !/\{(?:removed|props)\}/.test(cleared), `${language} interpolates status.clearedBaked values`);
  const applied = i18n.t('status.appliedPhysics', { props: 2, keys: 9 }, language);
  check(applied.includes('2') && applied.includes('9') && !/\{(?:props|keys)\}/.test(applied), `${language} interpolates status.appliedPhysics values`);
});

const representative = {
  'zh-CN': {
    'ease.pasteEase': '粘贴缓动',
    'ease.pass': '直通',
    'param.restitution': '恢复系数',
    'settings.language': '语言'
  },
  en: {
    'ease.pasteEase': 'Ease',
    'ease.pass': 'Pass',
    'param.restitution': 'Restitution',
    'settings.language': 'Language'
  },
  ja: {
    'ease.pasteEase': 'イーズ',
    'ease.pass': 'スルー',
    'param.restitution': '復元係数',
    'settings.language': '言語'
  },
  ko: {
    'ease.pasteEase': '이즈',
    'ease.pass': '스루',
    'param.restitution': '반발 계수',
    'settings.language': '언어',
    'settings.export': 'Export'
  }
};
Object.entries(representative).forEach(([language, entries]) => {
  i18n.setLanguage(language);
  Object.entries(entries).forEach(([key, expected]) => {
    check(i18n.t(key) === expected, `${language} translates ${key} accurately`);
  });
  check(i18n.t('mode.bezier') === 'Bezier' && i18n.t('mode.elastic') === 'Elastic' && i18n.t('mode.bounce') === 'Bounce', `${language} preserves technical mode names`);
});
check(i18n.dictionaries.ko['ease.passTitle'].includes(String.fromCharCode(45236, 48512)), 'Korean Pass Through help refers to interior keyframes');

['en', 'ja', 'ko'].forEach((language) => {
  i18n.setLanguage(language);
  check(i18n.t('settings.interface') === 'UI', `${language} uses the compact UI tab label`);
});
i18n.setLanguage('en');
check(i18n.t('view.value') === 'Val' && i18n.t('view.speed') === 'Spd', 'English view labels fit the compact segmented control');
check(i18n.t('view.valueTitle') === 'Edit value curve', 'compact view labels keep full title text');
[['ja', '速', '速度カーブを編集'], ['ko', '속', '속도 커브 편집']].forEach(([language, label, title]) => {
  i18n.setLanguage(language);
  check(i18n.t('view.speed') === label && i18n.t('view.speedTitle') === title, `${language} uses a one-glyph speed label with the full title`);
});
[['en', 'Inspect'], ['ja', '検査'], ['ko', '검사']].forEach(([language, expected]) => {
  i18n.setLanguage(language);
  check(i18n.t('action.inspect') === expected, `${language} uses a short inspect action`);
});
[['en', 'Import', 'Export'], ['ja', '読込', '書出'], ['ko', '가져오기', 'Export']].forEach(([language, importLabel, exportLabel]) => {
  i18n.setLanguage(language);
  check(i18n.t('settings.import') === importLabel && i18n.t('settings.export') === exportLabel, `${language} uses concise import and export actions`);
});
i18n.setLanguage('ja');
check(i18n.t('settings.interfaceTitle') === 'インターフェース設定', 'Japanese full settings heading is preserved');
check(i18n.t('settings.presetManagement') === 'プリセット管理', 'Japanese full preset heading is preserved');

check(i18n.t('ease.count', { count: 3, properties: 2 }, 'en') === 'Keyframes 3 · Properties 2', 'dynamic count interpolation uses supplied values');
check(i18n.t('error.presetMissing', { index: 4 }, 'ja') === 'プリセット 4 に名前またはカーブがありません。', 'error interpolation preserves the preset index');
check(i18n.t('status.exported', { count: 5 }, 'zh-CN') === '已导出 5 个曲线预设', 'Chinese status interpolation remains intact');
check(i18n.t('settings.open', {}, 'unknown') === '设置', 'an unknown requested language falls back to Chinese');
check(i18n.setLanguage('fr') === 'zh-CN' && i18n.getLanguage() === 'zh-CN', 'setLanguage normalizes unsupported values');
check(i18n.t('missing.translation.key') === 'missing.translation.key', 'an unknown key remains visible for diagnosis');
check(i18n.t('status.saved', { label: 'Keep 原文' }, 'en') === 'Saved Keep 原文', 'interpolation does not alter user text');
check(i18n.t('status.saved', {}, 'en') === 'Saved {label}', 'missing interpolation values remain explicit');

i18n.LANGUAGES.forEach((language) => {
  i18n.setLanguage(language);
  check(i18n.presetLabel('preset_user_custom', 'My プリセット 원문') === 'My プリセット 원문', `${language} preserves custom preset names verbatim`);
});
i18n.setLanguage('en');
check(i18n.presetLabel('smooth', '平滑') === 'Smooth', 'built-in preset labels use the active language');
i18n.setLanguage('ja');
check(i18n.presetLabel('linear', '线性') === 'リニア', 'built-in labels can differ from model storage labels');
check(model.PRESETS.smooth.label === '平滑' && model.PRESETS.linear.label === '线性', 'display translation does not mutate model preset data');

const htmlKeys = [];
html.replace(/data-i18n(?:-title|-aria-label)?=["']([^"']+)["']/g, (match, key) => {
  htmlKeys.push(key);
  return match;
});
check(htmlKeys.length >= 70, 'static text, titles, and aria labels use translation markers');
htmlKeys.forEach((key) => check(keys.includes(key), `HTML translation key exists: ${key}`));
htmlKeys.forEach((key) => {
  check(i18n.LANGUAGES.every((language) => typeof i18n.dictionaries[language][key] === 'string' && i18n.dictionaries[language][key].trim().length > 0), `HTML data-i18n* key is non-empty in all locales: ${key}`);
});
[
  'param.stiffness',
  'param.settle',
  'param.heavy',
  'param.firstBounce',
  'settings.sparseKeys',
  'ease.clearBaked',
  'ease.clearBakedTitle'
].forEach((key) => {
  check(htmlKeys.includes(key), `index.html binds new v1.3.0 translation key: ${key}`);
});
const mainKeys = [];
main.replace(/'((?:status|error|ease|mode|view|direction|param|preset|settings|action|curve|canvas|preview|speed|group|location|theme|prompt|anchor|color|dialog|shortcut|confirm|tooltip)\.[A-Za-z0-9_]+)'/g, (match, key) => {
  mainKeys.push(key);
  return match;
});
mainKeys.forEach((key) => check(keys.includes(key), `main.js translation key exists: ${key}`));

function fakeElement(attributes, textContent) {
  const values = Object.assign({}, attributes);
  return {
    textContent: textContent || '',
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : null; },
    setAttribute(name, value) { values[name] = String(value); }
  };
}
const app = fakeElement({ 'data-language': 'zh-CN' });
const textNode = fakeElement({ 'data-i18n': 'settings.open' }, '设置');
const titleNode = fakeElement({ 'data-i18n-title': 'ease.pasteEaseTitle', title: '只粘贴缓动，保留数值' });
const ariaNode = fakeElement({ 'data-i18n-aria-label': 'canvas.aria', 'aria-label': '值曲线和背景速度曲线' });
const documentRef = {
  documentElement: { lang: 'zh-CN' },
  getElementById(id) { return id === 'appContainer' ? app : null; },
  querySelectorAll() { return [textNode, titleNode, ariaNode]; }
};
i18n.apply(documentRef, 'ja');
check(documentRef.documentElement.lang === 'ja' && app.getAttribute('data-language') === 'ja', 'language apply updates root lang and app data-language');
check(textNode.textContent === '設定', 'language apply updates static text');
check(titleNode.getAttribute('title') === 'イーズのみを貼り付け、値を保持', 'language apply updates title text');
check(ariaNode.getAttribute('aria-label') === '値カーブと背景の速度カーブ', 'language apply updates aria text');
i18n.apply(documentRef, 'en');
check(documentRef.documentElement.lang === 'en' && app.getAttribute('data-language') === 'en' && textNode.textContent === 'Settings', 'subsequent language changes update the same nodes');
check(!/MutationObserver|setInterval/.test(i18nSource + main), 'translation uses no observer or polling');

function declaration(name) {
  const start = main.indexOf(`  function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const end = main.indexOf('\n  function ', start + 2);
  assert.ok(end > start, `${name} has a complete declaration`);
  return main.slice(start, end);
}
const defaultsSource = main.match(/  const DEFAULT_SETTINGS = \{[\s\S]*?\n  \};/)[0];
function settingsLoader(raw) {
  const localStorage = { getItem(key) { return key === 'velo-ae-settings-v2' ? raw : null; } };
  return new Function('model', 'localStorage', 'i18n', `${defaultsSource}\n${declaration('loadSettings')}\nreturn loadSettings();`)(model, localStorage, i18n);
}
const legacy = settingsLoader(JSON.stringify({ compact: true, location: 'left', themeColor: '#123456', futurePreference: 'keep' }));
check(legacy.language === 'zh-CN', 'legacy settings without language default to Chinese');
check(legacy.compact === true && legacy.location === 'left' && legacy.themeColor === '#123456', 'legacy preferences remain unchanged');
check(legacy.futurePreference === 'keep', 'unknown future settings survive the merge');
i18n.LANGUAGES.forEach((language) => {
  const loaded = settingsLoader(JSON.stringify({ language, compact: true }));
  check(loaded.language === language && loaded.compact === true, `valid stored language is preserved: ${language}`);
});
['fr', '', null, 42].forEach((language) => {
  check(settingsLoader(JSON.stringify({ language })).language === 'zh-CN', `invalid stored language falls back: ${String(language)}`);
});
const malformed = settingsLoader('{not-json');
check(malformed.language === 'zh-CN' && malformed.location === 'right', 'malformed settings retain all defaults including language');
check(/settings = Object\.assign\(\{\}, settings, next\);/.test(main), 'setting changes merge with existing preferences');
check(/settings = Object\.assign\(\{\}, DEFAULT_SETTINGS\);/.test(main), 'restore defaults uses the shared default object');
check(/language: 'zh-CN'/.test(defaultsSource), 'restore defaults returns to Chinese');

const controls = declaration('updateControls');
const controlText = declaration('updateControlText');
check(!controls.includes('i18n.apply'), 'drag-time control updates do not retranslate the document');
check(controlText.includes('nextKey === controlTextKey') && controlText.includes('settings.compact') && controlText.includes('state.direction'), 'dynamic labels are cached by language and relevant control state');
check(declaration('applyLanguage').includes('renderStatus();') && declaration('applyLanguage').includes('updateEaseBuffer();'), 'language changes refresh current status and EaseCopy counts');
check(/label: i18n\.presetLabel\(id, preset\.label\)/.test(main) && /label: preset\.label, state: preset\.state/.test(main), 'only built-in preset labels are translated');
check(!/stateText[\s\S]*i18n/.test(declaration('stateText')), 'curve JSON serialization has no translation path');

function integrationElement(tagName) {
  const attributes = {};
  const listeners = {};
  const classes = new Set();
  const styleValues = new Map();
  const context2d = new Proxy({}, {
    get(target, key) {
      if (!(key in target)) target[key] = () => {};
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  return {
    tagName,
    children: [],
    dataset: {},
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    textContent: '',
    innerHTML: '',
    title: '',
    className: '',
    style: {
      getPropertyValue(name) { return styleValues.get(name) || ''; },
      setProperty(name, value) { styleValues.set(name, String(value)); }
    },
    classList: {
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    addEventListener(type, listener) { (listeners[type] || (listeners[type] = [])).push(listener); },
    dispatch(type) { (listeners[type] || []).forEach((listener) => listener({ target: this })); },
    listenerCount(type) { return (listeners[type] || []).length; },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    setAttribute(name, value) { attributes[name] = String(value); },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); return node; },
    replaceChildren(fragment) { this.children = fragment.children.slice(); },
    remove() {},
    select() {},
    click() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 80, height: 80 }; },
    getContext() { return context2d; }
  };
}

const elements = {};
html.replace(/id="([^"]+)"/g, (match, id) => {
  elements[id] = integrationElement();
  return match;
});
const modeButtons = ['bezier', 'elastic', 'bounce'].map((mode) => {
  const button = integrationElement('button');
  button.dataset.mode = mode;
  return button;
});
const viewButtons = ['value', 'speed'].map((view) => {
  const button = integrationElement('button');
  button.dataset.view = view;
  return button;
});
const settingsTabs = ['interface', 'presets', 'theme', 'graph'].map((page) => {
  const button = integrationElement('button');
  button.dataset.settingsPage = page;
  return button;
});
const settingsPages = ['interface', 'presets', 'theme', 'graph'].map((page) => {
  const section = integrationElement('section');
  section.dataset.page = page;
  return section;
});
const themeChoices = ['#4a90e2', '#39c5cf', '#f2b35d'].map((color) => {
  const button = integrationElement('button');
  button.dataset.color = color;
  return button;
});
elements.settingsTitle.setAttribute('data-i18n', 'settings.open');
elements.easeCopyEaseBtn.setAttribute('data-i18n', 'ease.pasteEase');
elements.easeCopyPassBtn.setAttribute('data-i18n', 'ease.pass');
elements.appContainer.setAttribute('data-language', 'zh-CN');
const documentElement = { lang: 'zh-CN' };
const integrationDocument = {
  documentElement,
  hidden: false,
  body: integrationElement('body'),
  getElementById(id) { return elements[id] || null; },
  querySelectorAll(selector) {
    if (selector === '.mode-btn') return modeButtons;
    if (selector === '.view-btn') return viewButtons;
    if (selector === '.settings-tab') return settingsTabs;
    if (selector === '.settings-page') return settingsPages;
    if (selector === '.theme-choice') return themeChoices;
    if (selector === '.preset-item') return elements.presetList.children;
    return Object.values(elements).filter((element) => ['data-i18n', 'data-i18n-title', 'data-i18n-aria-label'].some((name) => element.getAttribute(name)));
  },
  createDocumentFragment() { return integrationElement('fragment'); },
  createElement(tagName) { return integrationElement(tagName); },
  addEventListener() {},
  execCommand() { return true; }
};
const customState = model.serializable(model.normalize({}));
const storage = {
  'velo-ae-settings-v2': JSON.stringify({ language: 'en', compact: true, themeColor: '#123456' }),
  'velo-ae-user-presets': JSON.stringify([{ id: 'preset_user_keep', label: 'Keep 原文', state: customState }])
};
const localStorageRef = {
  getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
  setItem(key, value) { storage[key] = String(value); }
};
const timers = new Map();
let timerId = 0;
let animationId = 0;
const themeSnapshots = [];
const windowRef = {
  VeloModel: model,
  VeloI18n: i18n,
  VeloTheme: { apply(settings) { themeSnapshots.push(Object.assign({}, settings)); } },
  devicePixelRatio: 1,
  innerWidth: 800,
  innerHeight: 700,
  addEventListener() {}
};
require('node:vm').runInNewContext(main, {
  window: windowRef,
  document: integrationDocument,
  localStorage: localStorageRef,
  navigator: {},
  performance: { now() { return 0; } },
  requestAnimationFrame() { animationId += 1; return animationId; },
  cancelAnimationFrame() {},
  setTimeout(callback) { timerId += 1; timers.set(timerId, callback); return timerId; },
  clearTimeout(id) { timers.delete(id); },
  getComputedStyle() { return { getPropertyValue() { return ''; } }; }
}, { filename: 'main.js' });

function presetText(id) {
  const button = elements.presetList.children.find((entry) => entry.dataset.id === id);
  return button ? button.children[1].textContent : null;
}
function flushTimers() {
  const callbacks = Array.from(timers.values());
  timers.clear();
  callbacks.forEach((callback) => callback());
}
const initialJson = elements.bezierJsonOutput.value;
check(documentElement.lang === 'en' && elements.appContainer.getAttribute('data-language') === 'en', 'main initializes from the stored language');
check(elements.languageSelect.value === 'en' && elements.settingsTitle.textContent === 'Settings', 'main synchronizes the language control and static text');
check(presetText('smooth') === 'Smooth' && presetText('preset_user_keep') === 'Keep 原文', 'main renders translated built-ins and untouched user presets');
const scenarios = [
  { language: 'ja', title: '設定', ready: '準備完了', pasteEase: 'イーズ', smooth: 'スムーズ' },
  { language: 'ko', title: '설정', ready: '준비 완료', pasteEase: '이즈', smooth: '부드러움' },
  { language: 'zh-CN', title: '设置', ready: '就绪', pasteEase: '粘贴缓动', smooth: '平滑' },
  { language: 'en', title: 'Settings', ready: 'Ready', pasteEase: 'Ease', smooth: 'Smooth' }
];
scenarios.forEach((scenario) => {
  elements.languageSelect.value = scenario.language;
  elements.languageSelect.dispatch('change');
  flushTimers();
  check(documentElement.lang === scenario.language && elements.appContainer.getAttribute('data-language') === scenario.language, `change event updates root language: ${scenario.language}`);
  check(elements.settingsTitle.textContent === scenario.title && elements.statusText.textContent === scenario.ready, `change event updates static and dynamic text: ${scenario.language}`);
  check(elements.easeCopyEaseBtn.textContent === scenario.pasteEase, `change event updates EaseCopy: ${scenario.language}`);
  check(presetText('smooth') === scenario.smooth && presetText('preset_user_keep') === 'Keep 原文', `change event refreshes only built-in names: ${scenario.language}`);
  check(elements.bezierJsonOutput.value === initialJson, `change event preserves curve JSON: ${scenario.language}`);
  const saved = JSON.parse(storage['velo-ae-settings-v2']);
  check(saved.language === scenario.language && saved.compact === true && saved.themeColor === '#123456', `change event merges persisted preferences: ${scenario.language}`);
});
check(elements.languageSelect.listenerCount('change') === 1, 'repeated language changes do not add listeners');
check(themeSnapshots.every((settings) => settings.themeColor === '#123456'), 'language changes never fall back to a default theme');

elements.presetList.children.find((entry) => entry.dataset.id === 'smooth').dispatch('click');
check(elements.statusText.textContent === 'Ready' && elements.toastText.textContent === 'Preset · Smooth', 'selecting Smooth keeps the header compact while the toast carries the full localized preset');
elements.languageSelect.value = 'zh-CN';
elements.languageSelect.dispatch('change');
check(elements.toastText.textContent === '预设 · 平滑', 'an unexpired built-in preset status is retranslated in the toast on language change');
elements.presetList.children.find((entry) => entry.dataset.id === 'preset_user_keep').dispatch('click');
check(elements.toastText.textContent === '预设 · Keep 原文', 'selecting a user preset keeps its original name in the toast');
elements.languageSelect.value = 'en';
elements.languageSelect.dispatch('change');
check(elements.toastText.textContent === 'Preset · Keep 原文', 'an unexpired user preset status never translates the custom name in the toast');
check(elements.languageSelect.listenerCount('change') === 1, 'preset status regressions add no duplicate language listeners');

console.log(`1..${checks}`);
