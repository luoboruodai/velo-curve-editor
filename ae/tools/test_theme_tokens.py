#!/usr/bin/env python3
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / 'VeloAE'
checks = 0


def check(condition, message):
    global checks
    assert condition, message
    checks += 1
    print(f'ok {checks} - {message}')


class PanelHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.parents = {}
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        element_id = attributes.get('id')
        if element_id:
            parent = self.stack[-1] if self.stack else None
            self.parents[element_id] = parent
        if tag == 'script' and attributes.get('src'):
            self.scripts.append(attributes['src'])
        if tag not in {'meta', 'link', 'input', 'br', 'hr', 'img', 'source', 'path', 'circle'}:
            self.stack.append((tag, element_id))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                return


html = (PANEL / 'index.html').read_text(encoding='utf-8')
css = (PANEL / 'css' / 'style.css').read_text(encoding='utf-8')
main = (PANEL / 'js' / 'main.js').read_text(encoding='utf-8')
theme = (PANEL / 'js' / 'theme.js').read_text(encoding='utf-8')
parsed = PanelHTML()
parsed.feed(html)

check(parsed.parents['appContainer'] == parsed.parents['settingsModal'], 'app and settings modal share the same parent')
check(parsed.parents['settingsModal'] == ('body', None), 'settings modal is a direct body child')
check(parsed.scripts.index('js/theme.js') < parsed.scripts.index('js/main.js'), 'theme module loads before main.js')
check((PANEL / 'js' / 'theme.js').is_file(), 'theme module exists as a local resource')
check('document.documentElement' in theme, 'theme tokens target the common document root')
check('window.VeloTheme = { apply };' in theme, 'the public theme API is exposed')
check('MutationObserver' not in theme and 'setInterval' not in theme and 'setTimeout' not in theme, 'theme updates use no observer or polling')
check("root.style.getPropertyValue(name) !== value" in theme, 'unchanged token values are not written')
check('--preset-box-size' not in theme, 'layout sizing stays out of the shared theme module')
controls = main.split('function updateControls()', 1)[1].split('function updatePresetSelection()', 1)[0]
check(controls.count('window.VeloTheme.apply(settings);') == 1, 'main delegates shared theme updates once per control update')
check("setStyle(ui.app, '--preset-box-size'" in controls, 'main keeps preset sizing on the app container')
for token in ('--btn-active-bg', '--accent-soft', '--btn-active-hover-bg', '--curve-color', '--panel-bg'):
    check(f"setStyle(ui.app, '{token}'" not in controls, f'app-scoped write removed for {token}')
    check(f"'{token}'" in theme, f'root theme token: {token}')
root_rule = re.search(r':root\s*\{([^}]*)\}', css, re.S).group(1)
app_rule = re.search(r'^\.app-container\s*\{([^}]*)\}', css, re.M | re.S).group(1)
check('--preset-box-size' not in root_rule, 'root has no layout sizing token')
check('--preset-box-size: 80px' in app_rule, 'app container owns the default preset size')


def declarations(selector):
    match = re.search(r'^' + re.escape(selector) + r'\s*\{([^}]*)\}', css, re.M | re.S)
    assert match, f'missing rule: {selector}'
    return match.group(1)


def selector_present(selector):
    return re.search(r'(?:^|[\s,>+~])' + re.escape(selector) + r'(?=[\s,.#:\[>+~{]|$)', css, re.M) is not None


for selector in ('.settings-tab.active', '.switch input:checked + .switch-track', '.primary-btn'):
    check('background: var(--btn-active-bg)' in declarations(selector), f'active accent: {selector}')
for selector in ('.settings-tab.active:hover', '.switch input:checked:hover + .switch-track', '.settings-panel .primary-btn:hover'):
    check('background: var(--btn-active-hover-bg)' in declarations(selector), f'themed hover: {selector}')
focus = declarations('button:focus-visible, .preset-item:focus-visible, select:focus-visible, input:focus-visible')
check('border-color: var(--btn-active-bg)' in focus and 'box-shadow: 0 0 0 1px var(--btn-active-bg)' in focus, 'control focus follows the active accent')
switch_focus = declarations('.switch input:focus-visible + .switch-track')
check(
    'box-shadow: 0 0 0 2px var(--modal-bg), 0 0 0 4px var(--btn-active-bg)' in switch_focus,
    'switch focus uses a 2-layer ring: 2px --modal-bg separation plus 4px --btn-active-bg accent',
)
check('--surface-tabs: #303030' in root_rule and 'background: var(--surface-tabs)' in declarations('.settings-tabs'), 'tab surface remains neutral (#303030 token)')
check('--surface-fieldset: #353535' in root_rule and 'background: var(--surface-fieldset)' in declarations('fieldset'), 'settings groups remain neutral (#353535 token)')
check('--surface-footer: #383838' in root_rule and 'background: var(--surface-footer)' in declarations('.settings-footer'), 'settings footer remains neutral (#383838 token)')
check('--radius-lg: 8px' in root_rule and 'border-radius: var(--radius-lg)' in declarations('.settings-panel'), 'settings panel radius is preserved (8px token)')
check('--radius-sm: 4px' in root_rule and 'border-radius: var(--radius-sm)' in declarations('.settings-tab'), 'tab radius is preserved (4px token)')

row = declarations('.setting-row')
check('min-width: 0' in row and 'flex-wrap: wrap' in row, 'long setting rows can shrink and wrap')
check('overflow-wrap: anywhere' in row and 'line-height: 1.4' in row, 'long setting labels wrap without fixed-height clipping')
buttons = declarations('.settings-panel button')
check('min-width: 0' in buttons and 'white-space: normal' in buttons and 'overflow-wrap: anywhere' in buttons, 'settings buttons support translated text wrapping')
check('height: auto' in declarations('.settings-panel .secondary-btn'), 'settings buttons can grow for wrapped labels')
check('flex-wrap: wrap' in declarations('.settings-button-row'), 'settings action rows wrap at narrow widths')
check('flex-wrap: wrap' in declarations('.settings-footer'), 'settings footer actions wrap at narrow widths')
tab = declarations('.settings-tab')
check('min-width: 0' in tab and 'height: auto' in tab and 'white-space: nowrap' in tab, 'compact tab labels stay on one line')
check('min-width: 0' in declarations('fieldset'), 'fieldsets do not enforce a min-content overflow width')
select = declarations('.settings-page select')
check('min-width: 0' in select and 'max-width: 100%' in select, 'selects shrink inside narrow setting rows')
slider = declarations('.setting-slider')
check('min-width: 0' in slider and 'max-width: 100%' in slider and 'flex: 0 1 170px' in slider, 'setting sliders shrink within their container')
preset_list = declarations('.preset-list')
check('grid-template-columns: repeat(2, var(--preset-box-size))' in preset_list, 'preset sidebar keeps two fixed-size columns')
check('--space-2: 8px' in root_rule and 'padding: var(--space-2)' in preset_list and 'gap: var(--space-2)' in preset_list, 'preset cards have consistent outer and inner spacing (8px token)')
check('grid-auto-rows: var(--preset-box-size)' in preset_list, 'preset row heights preserve the intended gap')
check('white-space: nowrap' in declarations('.setting-slider output'), 'numeric and percentage outputs remain on one line')
check('overflow-x: auto' in preset_list and 'scrollbar-gutter: stable' in preset_list, 'narrow sidebars scroll instead of compressing cards')
check('Math.max(112, settings.presetSize * 2 + 30)' in controls, 'preset panel width includes cards, spacing and scrollbar gutter')
horizontal_cards = declarations('.preset-bottom .preset-item, .preset-top .preset-item')
check('flex: 0 0 var(--preset-box-size)' in horizontal_cards and 'height: var(--preset-box-size)' in horizontal_cards, 'top and bottom preset cards keep their fixed sizing')
check('overflow-x: auto' in declarations('.preset-bottom .preset-list, .preset-top .preset-list'), 'horizontal preset overflow remains scrollable')

# Design-system tokens: spacing, radius, elevation, motion, status
for name, value in (('--space-1', '4px'), ('--space-2', '8px'), ('--space-3', '12px'), ('--space-4', '16px'), ('--space-5', '20px'), ('--space-6', '24px')):
    check(f'{name}: {value}' in root_rule, f'spacing scale token: {name}: {value}')
for name, value in (('--radius-sm', '4px'), ('--radius-md', '6px'), ('--radius-lg', '8px')):
    check(f'{name}: {value}' in root_rule, f'radius scale token: {name}: {value}')
for token in ('--shadow-sm', '--shadow-md', '--shadow-lg'):
    check(f'{token}:' in root_rule, f'elevation shadow token: {token}')
for name, value in (
    ('--dur-fast', '120ms'),
    ('--dur-base', '180ms'),
    ('--ease-out', 'cubic-bezier(0.2, 0, 0, 1)'),
    ('--ease-out-strong', 'cubic-bezier(0.22, 1, 0.36, 1)'),
    ('--ease-in', 'cubic-bezier(0.42, 0, 1, 1)'),
    ('--ease-menu', 'cubic-bezier(0.2, 1.45, 0.35, 1)'),
    ('--ease-overshoot', 'cubic-bezier(0.34, 1.56, 0.64, 1)'),
):
    check(f'{name}: {value}' in root_rule, f'motion token: {name}: {value}')
check('--ease-spring' not in css, 'renamed --ease-spring token leaves no stale references')
overlay_selector = re.compile(r'(?:\.status-toast|\.toast-[\w-]+|\.modal-backdrop|#settingsModal|\.settings-panel|\.color-picker-[\w-]+|\.multi-point-[\w-]+)')
overshoot_overlays = [
    selector.strip()
    for selector, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css)
    if 'var(--ease-overshoot)' in body and overlay_selector.search(selector)
]
check(not overshoot_overlays, f'toasts and dialogs never use --ease-overshoot (long-travel bounce artifact): {overshoot_overlays}')
for token in ('--danger-color', '--danger-hover-color', '--warning-color', '--success-color', '--text-on-accent', '--accent-faint', '--handle-color'):
    check(f'{token}:' in root_rule, f'semantic theme token: {token}')
for token in ('--accent-faint', '--text-on-accent', '--handle-color'):
    check(f"'{token}'" in theme, f'theme.js writes derived token: {token}')

# Tabular-nums coverage (tip 028)
tabular_block = re.search(r'output,[\s\S]*?\.key-hint\s*\{[^}]*font-variant-numeric:\s*tabular-nums', css)
check(tabular_block is not None, 'tabular-nums rule block exists')
tabular_selectors = tabular_block.group(0)
for target in ('output', 'input[type="number"]', '#statusText', '#easeCopyCount', '#ampValue', '#freqValue', '#corValue', '#periodValue', '#stiffValue', '#settleValue', '#heavyValue', '#firstBounceValue', '#presetSizeValue', '#curvePrecisionValue', '#speedStrengthValue'):
    check(target in tabular_selectors, f'tabular-nums covers {target}')
check('min-width: 4.5ch' in declarations('.slider-only output'), 'physics value readouts reserve stable digit width')

# Reduced motion guards (tips 025, 027): stop motion but keep 150ms opacity/color fades so state changes never hard-flash
REDUCED_MOTION_FADE = (
    'animation: none !important',
    'transform: none !important',
    'transition-property: opacity, background-color, border-color, color !important',
    'transition-duration: 150ms !important',
)
project_reduce = declarations('.reduce-motion *, .reduce-motion *::before, .reduce-motion *::after')
check(
    all(rule in project_reduce for rule in REDUCED_MOTION_FADE) and 'transition: none !important' not in project_reduce,
    'project reduce-motion stops animations and transforms while keeping 150ms opacity/color fades',
)
reduce_media_blocks = re.findall(r'@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}', css)
system_block = next((block for block in reduce_media_blocks if '*::after' in block), '')
system_reduce = re.search(r'\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}', system_block)
check(
    system_reduce is not None
    and all(rule in system_reduce.group(1) for rule in REDUCED_MOTION_FADE)
    and 'transition: none !important' not in system_reduce.group(1),
    'system prefers-reduced-motion stops animations and transforms while keeping 150ms opacity/color fades',
)
check('animation: none' in declarations('.reduce-motion .health-dot'), 'project reduce-motion stops the health-dot breathing animation')
check(re.search(r'\.health-dot\s*\{[^}]*animation:\s*none\s*!important', system_block) is not None, 'system prefers-reduced-motion stops the health-dot breathing animation')

# Overlay safety (tip 026)
menu = declarations('.context-menu')
check('max-height: calc(100vh - 16px)' in menu and 'max-width: calc(100vw - 16px)' in menu and 'overflow-y: auto' in menu, 'context menu stays within 16px viewport inset and scrolls')
check('transform-origin: var(--menu-origin-x, 0) var(--menu-origin-y, 0)' in menu, 'context menu scales from its pointer origin')
for panel in ('.settings-panel', '.color-picker-panel', '.multi-point-panel'):
    check('max-height: calc(100vh - 16px)' in declarations(panel), f'{panel} stays within 16px viewport inset')
check('overflow-y: auto' in declarations('.settings-content') and 'scrollbar-gutter: stable' in declarations('.settings-content'), 'settings content scrolls internally with stable gutter')
toast = declarations('.status-toast')
check('max-height:' in toast and 'calc(100vh - 68px)' in toast, 'status toast caps height within the panel viewport')
check(re.search(r'@media\s*\(max-width:\s*520px\)[\s\S]*?\.status-toast\s*\{[^}]*width:\s*min\(300px', css) is not None, 'medium-panel toast caps width instead of spanning the full canvas')
check(re.search(r'@media\s*\(max-width:\s*380px\)[\s\S]*?\.status-toast\s*\{[^}]*top:\s*84px', css) is not None, 'very narrow panel toast drops below the wrapped two-row header')

# Elastic entrances (tip 027)
check('@keyframes velo-menu-in' in css and 'animation: velo-menu-in' in menu, 'context menu uses elastic entrance keyframes')
check('animation: velo-dialog-in' in declarations('.modal-backdrop.visible > section'), 'visible modal dialogs use elastic entrance keyframes')
check('animation: none' in declarations('.multi-point-backdrop.closing .multi-point-panel'), 'closing dialog cancels entrance animation cleanly')

# Thin overlay scrollbars (tip 032)
check('--scrollbar-size: 6px' in root_rule and 'width: var(--scrollbar-size)' in declarations('::-webkit-scrollbar'), 'thin 6px scrollbar token is applied')
check('scrollbar-width: thin' in declarations('.preset-list, .settings-content, .color-picker-content, .context-menu, .status-toast, .multi-point-message'), 'scrolling regions declare thin scrollbars')

# De-crowding & choice controls (tips 020, 033)
check('border: 0' in declarations('fieldset'), 'settings fieldsets use surface tint instead of box-in-box border')
check('.easecopy-actions button:not(:disabled):hover' in css and '.action-btn:not(:disabled):hover' in css, 'disabled buttons do not show interactive hover state')
danger_hover = declarations('.anchor-context-menu .danger-item:not(:disabled):hover, .context-menu .danger-item:not(:disabled):hover')
check(
    'background: var(--danger-soft)' in danger_hover
    and 'color: var(--danger-hover-color)' in danger_hover
    and 'background: var(--danger-color)' not in danger_hover,
    'destructive context menu item hovers with a --danger-soft tint and --danger-hover-color text instead of a solid fill',
)
check('--danger-soft: rgba(255, 107, 100, 0.14)' in root_rule, 'danger tint token: --danger-soft: rgba(255, 107, 100, 0.14)')
check('--danger-hover-color: #ffa8a2' in root_rule, 'danger hover text token: --danger-hover-color: #ffa8a2')


def _srgb_channel(value):
    channel = value / 255.0
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def _relative_luminance(hex_color):
    digits = hex_color.lstrip('#')
    red, green, blue = (int(digits[index:index + 2], 16) for index in (0, 2, 4))
    return 0.2126 * _srgb_channel(red) + 0.7152 * _srgb_channel(green) + 0.0722 * _srgb_channel(blue)


def _contrast_ratio(foreground, background):
    lum_a, lum_b = _relative_luminance(foreground), _relative_luminance(background)
    return (max(lum_a, lum_b) + 0.05) / (min(lum_a, lum_b) + 0.05)


def _root_hex(token):
    match = re.search(rf'{re.escape(token)}:\s*(#[0-9a-fA-F]{{6}})\b', root_rule)
    assert match, f'missing 6-digit hex token: {token}'
    return match.group(1)


danger_hex = _root_hex('--danger-color')
danger_hover_hex = _root_hex('--danger-hover-color')


def _composite(fg_hex, alpha, bg_hex):
    fg = tuple(int(fg_hex.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4))
    bg = tuple(int(bg_hex.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4))
    return '#' + ''.join(f'{round(alpha * f + (1 - alpha) * b):02x}' for f, b in zip(fg, bg))


for surface_token in ('--modal-bg', '--surface-tabs'):
    surface_hex = _root_hex(surface_token)
    ratio = _contrast_ratio(danger_hex, surface_hex)
    check(ratio >= 4.5, f'WCAG AA contrast: --danger-color ({danger_hex}) on {surface_token} ({surface_hex}) is {ratio:.2f}:1 (>= 4.5:1)')
    tinted = _composite('#ff6b64', 0.14, surface_hex)
    hover_ratio = _contrast_ratio(danger_hover_hex, tinted)
    check(hover_ratio >= 4.5, f'WCAG AA hover contrast: --danger-hover-color ({danger_hover_hex}) on --danger-soft over {surface_token} ({tinted}) is {hover_ratio:.2f}:1 (>= 4.5:1)')
check('align-items: baseline' in declarations('.slider-only label'), 'slider label and numeric output align on baseline')

# v1.3.0 frozen selectors & overflow resilience (tip 029)
check(selector_present('.param-subgroup') and selector_present('#clearBakedBtn') and selector_present('.key-hint'), 'v1.3.0 frozen selectors (.param-subgroup, #clearBakedBtn, .key-hint) are styled')
for slider_id in ('#stiffSlider', '#settleSlider', '#heavySlider', '#firstBounceSlider'):
    check(slider_id in css, f'v1.3.0 slider styled: {slider_id}')
check('button:nth-child(4):nth-last-child(3)' in css, 'narrow EaseCopy grid supports both 5- and 6-button rows')
for selector in ('.mode-btn', '.action-btn'):
    rule = declarations(selector)
    check('min-width: 0' in rule and 'text-overflow: ellipsis' in rule, f'flex text overflow truncates cleanly: {selector}')
for selector in ('#applyBtn', '.direction-btn', '.preset-label'):
    rule = declarations(selector)
    check('overflow: hidden' in rule and 'text-overflow: ellipsis' in rule, f'bounded-width control truncates cleanly: {selector}')

print(f'1..{checks}')
