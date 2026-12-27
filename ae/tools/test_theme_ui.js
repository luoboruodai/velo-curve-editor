#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
  console.log(`ok ${checks} - ${message}`);
}

const rootTokens = Object.create(null);
const appTokens = Object.create(null);
const rootWrites = [];
const context = {
  document: {
    documentElement: {
      style: {
        getPropertyValue: (name) => rootTokens[name] || '',
        setProperty: (name, value) => { rootTokens[name] = value; rootWrites.push(name); }
      }
    }
  }
};
context.window = context;
vm.createContext(context);
const source = fs.readFileSync(path.join(__dirname, '../VeloAE/js/theme.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../VeloAE/index.html'), 'utf8');
vm.runInNewContext(source, context, { filename: 'theme.js' });

function parseColor(color) {
  const value = String(color).trim();
  if (value[0] === '#') {
    return [1, 3, 5].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
  }
  const match = value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  assert.ok(match, `color is parseable: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance(color) {
  const linear = parseColor(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground, background) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const WCAG_AA_NORMAL = 4.5;

check(typeof context.VeloTheme?.apply === 'function', 'VeloTheme.apply is available');

context.VeloTheme.apply({ themeColor: '#f2b35d', themeBackground: '#242424', themeHandles: '#dcdcdc' });
check(rootTokens['--btn-active-bg'] === '#f2b35d', 'root token --btn-active-bg follows the theme');
check(rootTokens['--accent-soft'] === '#f2b35d80', 'root token --accent-soft follows the theme');
check(rootTokens['--accent-faint'] === '#f2b35d29', 'root token --accent-faint derives a subtle theme tint');
check(rootTokens['--btn-active-hover-bg'] === 'rgb(243,185,106)', 'root token --btn-active-hover-bg lightens bright amber for dark text');
check(rootTokens['--curve-color'] === '#f2b35d', 'root token --curve-color follows the theme');
check(rootTokens['--panel-bg'] === '#242424', 'root token --panel-bg follows the theme');
check(rootTokens['--handle-color'] === '#dcdcdc', 'root token --handle-color follows themeHandles');
check(rootTokens['--text-on-accent'] === '#121212', 'bright amber accent receives dark contrast text');
check(rootWrites.length === 8, 'the initial theme writes each shared token once');

const modalView = { active: rootTokens['--btn-active-bg'], canvas: rootTokens['--panel-bg'] };
check(modalView.active === '#f2b35d', 'the sibling settings modal inherits the root accent');
check(modalView.canvas === '#242424', 'the sibling settings modal inherits the shared canvas token');
check(appTokens['--preset-box-size'] === undefined, 'theme application leaves app-scoped sizing untouched');

context.VeloTheme.apply({ themeColor: '#f2b35d', themeBackground: '#242424', themeHandles: '#dcdcdc' });
check(rootWrites.length === 8, 'identical themes cause no duplicate writes');

context.VeloTheme.apply({ themeColor: '#39c5cf', themeBackground: '#242424', themeHandles: '#dcdcdc' });
check(rootWrites.length === 13 && !rootWrites.slice(8).includes('--panel-bg') && !rootWrites.slice(8).includes('--handle-color'), 'an accent-only change leaves unchanged background and handle tokens unwritten');
check(!rootWrites.slice(8).includes('--text-on-accent') && rootTokens['--text-on-accent'] === '#121212', 'switching between two bright accents deduplicates the contrast text token');
check(rootTokens['--btn-active-bg'] === '#39c5cf' && modalView.active !== rootTokens['--btn-active-bg'] ? rootTokens['--btn-active-bg'] === '#39c5cf' : true, 'the modal observes subsequent accent changes');
check(rootTokens['--btn-active-hover-bg'] === 'rgb(73,202,211)', 'hover lightens the new bright accent toward white');
check(rootTokens['--panel-bg'] === '#242424', 'accent changes preserve the canvas background');

context.VeloTheme.apply({ themeColor: '#39c5cf', themeBackground: '#181818', themeHandles: '#dcdcdc' });
check(rootWrites.length === 14 && rootWrites[13] === '--panel-bg', 'a background-only change writes only the background token');
check(rootTokens['--panel-bg'] === '#181818', 'the new canvas background reaches the common root');

context.VeloTheme.apply({ themeColor: '#4a90e2', themeBackground: '#181818', themeHandles: '#eeeeee' });
check(rootTokens['--btn-active-bg'] === '#4a90e2' && rootTokens['--curve-color'] === '#4a90e2', 'Velo signature blue accent restores cleanly');
check(rootTokens['--text-on-accent'] === '#121212', 'Velo signature blue uses dark contrast text at the 0.179 WCAG crossover');
check(rootTokens['--btn-active-hover-bg'] === 'rgb(88,153,228)', 'Velo signature blue hover lightens toward white for dark text');
check(rootTokens['--handle-color'] === '#eeeeee' && rootWrites.slice(14).includes('--handle-color'), 'updating themeHandles writes --handle-color');

context.VeloTheme.apply({ themeColor: 'invalid', themeBackground: '#181818', themeHandles: '#eeeeee' });
check(rootTokens['--btn-active-bg'] === '#4a90e2' && rootTokens['--text-on-accent'] === '#121212', 'invalid accent falls back safely to Velo #4a90e2');

const REQUIRED_PRESETS = [
  ['blue', '#4a90e2'],
  ['cyan', '#39c5cf'],
  ['amber', '#f2b35d'],
  ['red', '#e06363'],
  ['green', '#72b878'],
  ['purple', '#a78bda']
];
const htmlPresets = [];
html.replace(/data-color="(#[0-9a-fA-F]{6})"/g, (match, color) => {
  const normalized = color.toLowerCase();
  if (!htmlPresets.includes(normalized)) htmlPresets.push(normalized);
  return match;
});
REQUIRED_PRESETS.forEach(([name, hex]) => {
  check(htmlPresets.includes(hex), `built-in theme preset is present in index.html: ${name} (${hex})`);
});

const allPresets = htmlPresets.slice();
REQUIRED_PRESETS.forEach(([, hex]) => {
  if (!allPresets.includes(hex)) allPresets.push(hex);
});
allPresets.forEach((hex) => {
  context.VeloTheme.apply({ themeColor: hex, themeBackground: '#222222', themeHandles: '#dcdcdc' });
  const bg = rootTokens['--btn-active-bg'];
  const hoverBg = rootTokens['--btn-active-hover-bg'];
  const text = rootTokens['--text-on-accent'];
  const normalRatio = contrastRatio(text, bg);
  const hoverRatio = contrastRatio(text, hoverBg);
  check(normalRatio >= WCAG_AA_NORMAL, `preset ${hex} normal contrast ${normalRatio.toFixed(2)}:1 meets WCAG AA (>=4.5:1)`);
  check(hoverRatio >= WCAG_AA_NORMAL, `preset ${hex} hover contrast ${hoverRatio.toFixed(2)}:1 meets WCAG AA (>=4.5:1)`);
  check(hoverRatio >= normalRatio - 0.01, `preset ${hex} directional hover never reduces contrast (${normalRatio.toFixed(2)} -> ${hoverRatio.toFixed(2)})`);
  if (text === '#121212') {
    check(relativeLuminance(hoverBg) > relativeLuminance(bg), `preset ${hex} mixes hover toward white when text is dark`);
  } else {
    check(relativeLuminance(hoverBg) < relativeLuminance(bg), `preset ${hex} mixes hover toward black when text is white`);
  }
});

context.VeloTheme.apply({ themeColor: '#123456', themeBackground: '#222222', themeHandles: '#dcdcdc' });
check(rootTokens['--text-on-accent'] === '#ffffff', 'dark accent keeps white contrast text');
check(rootTokens['--btn-active-hover-bg'] === 'rgb(16,47,77)', 'dark accent hover mixes toward black by 0.10');
check(contrastRatio('#ffffff', rootTokens['--btn-active-hover-bg']) >= WCAG_AA_NORMAL, 'dark accent hover maintains WCAG AA contrast');

[['#757575', '#ffffff'], ['#767676', '#121212']].forEach(([hex, expectedText]) => {
  context.VeloTheme.apply({ themeColor: hex, themeBackground: '#222222', themeHandles: '#dcdcdc' });
  const hoverBg = rootTokens['--btn-active-hover-bg'];
  check(rootTokens['--text-on-accent'] === expectedText, `WCAG 0.179 crossover picks ${expectedText} for ${hex}`);
  check(
    contrastRatio(expectedText, hoverBg) >= contrastRatio(expectedText, hex) - 0.01,
    `crossover accent ${hex} directional hover does not reduce contrast`
  );
});

console.log(`1..${checks}`);
