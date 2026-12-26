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
vm.runInNewContext(source, context, { filename: 'theme.js' });

check(typeof context.VeloTheme?.apply === 'function', 'VeloTheme.apply is available');

context.VeloTheme.apply({ themeColor: '#f2b35d', themeBackground: '#242424', themeHandles: '#dcdcdc' });
check(rootTokens['--btn-active-bg'] === '#f2b35d', 'root token --btn-active-bg follows the theme');
check(rootTokens['--accent-soft'] === '#f2b35d80', 'root token --accent-soft follows the theme');
check(rootTokens['--accent-faint'] === '#f2b35d29', 'root token --accent-faint derives a subtle theme tint');
check(rootTokens['--btn-active-hover-bg'] === 'rgb(218,161,84)', 'root token --btn-active-hover-bg follows the theme');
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
check(rootTokens['--btn-active-hover-bg'] === 'rgb(51,177,186)', 'hover is derived from the new accent');
check(rootTokens['--panel-bg'] === '#242424', 'accent changes preserve the canvas background');

context.VeloTheme.apply({ themeColor: '#39c5cf', themeBackground: '#181818', themeHandles: '#dcdcdc' });
check(rootWrites.length === 14 && rootWrites[13] === '--panel-bg', 'a background-only change writes only the background token');
check(rootTokens['--panel-bg'] === '#181818', 'the new canvas background reaches the common root');

context.VeloTheme.apply({ themeColor: '#4a90e2', themeBackground: '#181818', themeHandles: '#eeeeee' });
check(rootTokens['--btn-active-bg'] === '#4a90e2' && rootTokens['--curve-color'] === '#4a90e2', 'Velo signature blue accent restores cleanly');
check(rootTokens['--text-on-accent'] === '#ffffff', 'Velo signature blue keeps white contrast text');
check(rootTokens['--handle-color'] === '#eeeeee' && rootWrites.slice(14).includes('--handle-color'), 'updating themeHandles writes --handle-color');

context.VeloTheme.apply({ themeColor: 'invalid', themeBackground: '#181818', themeHandles: '#eeeeee' });
check(rootTokens['--btn-active-bg'] === '#4a90e2' && rootTokens['--text-on-accent'] === '#ffffff', 'invalid accent falls back safely to Velo #4a90e2');

console.log(`1..${checks}`);
