(function () {
  'use strict';

  const root = document.documentElement;
  const HEX_COLOR = /^#[0-9a-f]{6}$/i;

  function setToken(name, value) {
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  }

  function rgb(hex) {
    return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  }

  function mixColor(background, accent, amount) {
    const a = rgb(background), b = rgb(accent);
    return `rgb(${a.map((value, index) => Math.round(value + (b[index] - value) * amount)).join(',')})`;
  }

  function contrastText(hex) {
    const linear = rgb(hex).map((channel) => {
      const value = channel / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    return luminance > 0.179 ? '#121212' : '#ffffff';
  }

  function apply(settings) {
    const accent = HEX_COLOR.test(settings.themeColor) ? settings.themeColor : '#4a90e2';
    const textOnAccent = contrastText(accent);
    const hoverBg = textOnAccent === '#121212' ? mixColor(accent, '#ffffff', 0.08) : mixColor(accent, '#000000', 0.1);
    setToken('--btn-active-bg', accent);
    setToken('--accent-soft', `${accent}80`);
    setToken('--accent-faint', `${accent}29`);
    setToken('--btn-active-hover-bg', hoverBg);
    setToken('--text-on-accent', textOnAccent);
    setToken('--curve-color', accent);
    if (HEX_COLOR.test(settings.themeBackground)) setToken('--panel-bg', settings.themeBackground);
    if (HEX_COLOR.test(settings.themeHandles)) setToken('--handle-color', settings.themeHandles);
  }

  window.VeloTheme = { apply };
}());
