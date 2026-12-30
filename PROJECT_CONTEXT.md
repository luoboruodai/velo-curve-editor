# Velo project context

Last updated: **2026-12-27 · AE v1.4.0 / TD v1.1.0**

This is the compact, public handoff for future agents and maintainers. It preserves product intent, architecture, verified decisions and failure boundaries without private chat logs, local paths, credentials or real user data.

## 1. Start here

Velo is a native TouchDesigner curve editor for motion designers. Its original goal is to edit a value curve while seeing its synchronized speed in the same canvas, reducing view switching and guesswork. It remains a native COMP rather than a web UI embedded in TD.

Current capabilities:

- Bezier, Elastic and Bounce models; multi-keyframe value editing and synchronized speed display.
- Flexible Bezier handles constrained by the real monotonic-time invariant rather than a legacy coordinate box.
- Built-in and user presets, EaseCopy, adaptive accent themes and native settings.
- Live CHOP output plus opt-in native Animation COMP keyframe export.

## 1A. After Effects v1.4.0

The repository also contains a separate AE CEP product. It does not turn the TD component into HTML or change the native TOX. `ae/VeloAE/` holds the local panel and ExtendScript host bridge; `ae/tools/` holds offline and package checks; `ae/tests/` holds isolated host acceptance scripts; `ae/packaging/` holds the concise offline bilingual guides.

- The manifest and host engine are `1.4.0`; TD's `VERSION` remains `1.1.0`.
- Four easing modes (Linear / Attack / Return / Yoyo) and first-class Overshoot curves sit alongside Bezier, Elastic and Bounce. Live preview writes to the selected keyframes with single-step undo and loading states; all theme presets meet WCAG AA contrast, the narrow-panel layout avoids truncation, and controls expose keyboard and screen-reader semantics.
- `readCurve()` imports selected keyframe values, times and native tangents. `Inspect` remains read-only and does not overwrite the editor. Arrays can use one shared ease object or separate dimensional eases; constant dimensions are not collapsed into a mismatched curve.
- Multi-anchor Bezier writes native keys and per-span Temporal Ease where AE supports the shape, including Position, Scale, Anchor Point and Color (no 25-key dense bake for a single segment, upward overshoot preserved), replacing redundant selected anchors. Hidden shape knots and linked spatial negative speeds use explicitly reported local sampling rather than silent native distortion.
- Elastic and Bounce write sparse physics keyframes by default; In-Out curves keep a true In-Out shape instead of degrading to Out, re-applying to the same selection is idempotent, and multi-span / multi-property speeds are preserved. Spans under two frames or impossible plans fall back to sampled keys. EaseCopy behavior is retained.
- Segment state-key serialization remains cached by segment-array reference, with scalar values always read afresh. The measured key-path timing is not a whole-AE speed claim.
- The native tab is plain `Velo`. Compact status remains next to the mode buttons; longer feedback uses a separate notification. CEP content can grow and scroll internally, but outer-window expansion is not claimed. *(v1.4.0 release record; the visible header pill is superseded in the unreleased working tree — see “Unreleased working tree on feat/installer-ui-redesign” below.)*
- Last completed gate (v1.3.0): **3,020** AE offline/package checks, **36** installer tests and **77** TouchDesigner offline regressions (8 suites); v1.4.0 gate: **3,586** AE offline/package checks (15 JS suites = 3,107 + 4 Python suites = 479), **37** installer tests, **77** TouchDesigner offline regressions (8 suites), **10/10** local macOS CEP byte-identical replacement check, and **38/38** real After Effects 2026 (`26.5.4x3`) interactive host checks against the installed `1.4.0` `hostscript.jsx`. The **11** real macOS / AE 2026 native-curve checks were recorded at v1.2.1. Test compositions and original settings are restored. Windows receives native installer build and CLI checks, not a Windows AE runtime certification.
- `ae/installer/` provides a Tkinter native UI, payload/hash verification, complete backup, rollback and restore. Its 36 tests also cover bounded backup labels, platform version inputs, ICO directory/PNG frame boundaries, assets and layout. Native macOS install/upgrade/restore is verified with real backup hashes; Chinese and English content has measured height and reduced-window scrolling checks. macOS and Windows packages must be built on their respective platforms, with bundle/PE version metadata verified during the build. Cavalry and TouchDesigner installers remain future work.
- Current installer branch note: the installer test count, theme tokens, custom widgets, layout and icon pipeline have since changed in the unreleased working-tree section below (the `core.py` transaction logic and platform build rules above remain unchanged).
- Read `ae/README.md`, `docs/RELEASE_v1.4.0.md` and `docs/VERIFICATION.md` for the exact feature and evidence boundaries.

Read next only as needed:

| Task | Entry points |
|---|---|
| Curve / output behavior | `src/python/curve_logic.py`, `src/python/curve_model.py` |
| Bezier handle issue | `src/python/bezier_handles.py`, `tools/test_velocity_editor.py` |
| Settings / native UI | `src/python/plugin_dialogs.py`, `tools/generate_ui.py` |
| Preset geometry | `src/python/preset_layout.py`, `tools/test_preset_library.py` |
| EaseCopy | `src/python/easecopy.py`, `tools/test_easecopy.py` |
| Animation export | `src/python/keyframe_export.py`, `tools/test_keyframe_export.py` |
| Build / packaging | `tools/build_tox.sh`, `tools/ui_manifest.txt`, `src/curve_editor.tox.toc` |
| Evidence / platform claims | `docs/VERIFICATION.md` |
| AE panel state, canvas and easing-mode contracts | `ae/VeloAE/js/main.js`, `ae/VeloAE/js/curve-model.js`, `ae/VeloAE/js/physics-plan.js` |
| AE panel DOM, layout and visual states | `ae/VeloAE/index.html`, `ae/VeloAE/css/style.css`, `ae/VeloAE/js/theme.js` |
| AE panel offline and package checks | `ae/tools/test_panel_ui_fixes.js`, `ae/tools/test_curve_model.js`, `ae/tools/test_panel_structure.py`, `ae/tools/test_theme_tokens.py`, `ae/tools/build_release.py` |
| Installer UI shell, bilingual copy and theme switching | `ae/installer/ui.py`, `ae/installer/core.py` |
| Installer icon generation and asset manifest | `ae/installer/icons.py`, `ae/installer/assets/manifest.json` |
| Installer core and asset regressions | `ae/installer/tests/test_core.py`, `ae/installer/tests/test_assets.py` |

### Unreleased working tree — AE panel fixes (branch feat/installer-ui-redesign)

This subsection describes **uncommitted, unreleased working-tree changes** on branch `feat/installer-ui-redesign`, based on released `v1.4.0` (`main` at commit `567f852`). Nothing in this round has been committed, tagged or released. The AE manifest and host engine remain `1.4.0` and TouchDesigner remains `1.1.0`; no new release archive or release artifact hash exists. The v1.4.0 gate numbers above and in `CHANGELOG.md` / `docs/VERIFICATION.md` are historical release evidence, not re-verification of this working tree. Multiple seats are still editing this working tree concurrently, so the verification snapshot below states exactly what was measured and when, rather than asserting a frozen release gate.

#### AE panel behaviour and product contracts (`ae/VeloAE/`)

- **Status surface contract:** the persistent visible header status pill next to the curve-mode buttons is gone. In `index.html`, `#status` is `.status.header-status.sr-only` and retains `role="status"`, `aria-live="polite"` and its children (`#healthDot`, `#statusText`) as a screen-reader live region (`sr-only` in `style.css` uses standard 1 px clip rules and disables `.health-dot` animation). Every **visible** status message goes through `#statusToast` (state dot, message text, close button; `role="status"` normally and `role="alert"` on error; ~4.5 s auto-dismiss, hover/focus pause, manual close, Escape, message replacement and reduced-motion exit preserved). `renderStatus()` and toast lifecycle code tolerate missing `#status` / `#statusText` / `#healthDot` or toast sub-nodes without throwing. The native tab label remains plain `Velo` and status changes never rewrite the macOS title bar.
- **Product contract — Attack / Return / Yoyo (`急袭` / `回弹` / `往返`) are Bezier-only:**
  - Why: `curve-model.js` `fallbackEasePlan()` (and the matching `physics-plan.js` / `physicsPlan` planner) builds a **standalone AE keyframe plan** for `attack`, `return` and `yoyo` (`fallbackAttackOut` with overshoot, `fallbackReturnOut` with overshoot, `fallbackYoyo` returning to `endValue: 0`). These plans replace the curve-family shape outright — they do not modulate Elastic/Bounce amplitude, decay or restitution — so pairing them with Elastic/Bounce is a meaningless product combination. `linear` and `standard` remain available in every family.
  - UI enforcement (`main.js`): `BEZIER_ONLY_EASE_MODES = ['attack', 'return', 'yoyo']` and `easeModeAllowedForMode(mode, easeMode)` allow non-standard wheel modes only when `mode === 'bezier'`. In `updateControls()`, those three buttons get `disabled`, `aria-disabled="true"` and a four-language tooltip explaining the mode is Bezier-only; `standard` and `linear` stay enabled. Disabled buttons use `var(--subtle-color)` with `opacity: 1` instead of fading labels into illegibility. Click handlers also reject disallowed modes.
  - Normalization gate: `normalizeFamilyEaseMode(curveState)` runs inside `updateControls()` immediately after `model.normalize(state)` and coerces any illegal `elastic|bounce` + `attack|return|yoyo` state to `ease_mode = 'standard'`. Because presets, curve-mode buttons, JSON paste, host curve readback, point insertion, right-click anchor edits, Shift+click delete, drag-cancel restore, reverse and reset all funnel through `updateControls()`, every state-loading path normalizes illegal combinations back to `standard`. Presets stored with `elastic + yoyo` normalize on load without mutating the stored preset definition; Bezier wheel presets are preserved unchanged.
  - Layer boundary: the Bezier-only restriction is a **panel product contract in `main.js`**, not a change to `curve-model.js` `normalize()` or `fallbackEasePlan()`, which remain family-generic at the model layer. Host write payload generation (`livePreviewPayload`, Apply/preview plan path) already treats non-standard wheel modes as plan-driven (`payload.plan` + `dtFrames`, no hidden Bezier `segments`/`points` sent while a wheel plan drives the curve).
- **Product contract — Overshoot slider visibility and enablement (`超调` 显隐条件):**
  - `index.html` initializes `#overshootParamsPanel` with `hidden`. `updatePhysicsControls()` computes `active` for `overshoot` from `model.activePhysicsControls(state.mode, sparseKeysEnabled(), currentEaseMode()).overshoot` **after** `updateControls()` has normalized state, sets `ui.overshootPanel.hidden = !active`, and sets `slider.disabled` / `aria-disabled` to match.
  - Resulting matrix on reachable (normalized) states — **visible and enabled in exactly three combinations**:
    - `bezier + attack`
    - `bezier + return`
    - `elastic + standard`
  - Hidden and disabled in all other combinations (`bezier + standard`, `bezier + linear`, `bezier + yoyo`, `elastic + linear`, `bounce + standard`, `bounce + linear`, and any unnormalized `elastic/bounce + attack/return/yoyo` input which normalizes to `standard` first — note that an incoming `elastic + attack` becomes `elastic + standard` and therefore shows the elastic overshoot slider after normalization). `yoyo` and `linear` plans do not consume `overshoot`, and standard single-segment Bezier uses its handles rather than the overshoot scalar.
  - Non-overshoot physics sliders (`elastic_gain`, `frequency`, `decay`, `restitution`, `bounce_period`) require both `physicsControlActive(...)` and `!wheelEaseActive(state)` (where `wheelEaseActive` is `ease_mode !== 'standard'`, including `linear`). So Elastic/Bounce parameters are inactive under Linear just as they are under other plan-replacing modes.
  - Inactive styling: disabled range inputs drop the accent progress fill (`background: var(--slider-track)`, transparent `-moz-range-progress`), skip hover/active thumb scaling, use a muted thumb with no shadow and `cursor: not-allowed`, and sit in a `.control-inactive` label with muted output colour. When shown, `#overshootParamsPanel` uses a small top margin without an extra top divider line colliding with the track above it.
- **Canvas rendering, clipping and handle interaction boundaries:**
  - Plot vs handle clipping: `draw()` wraps value/speed curve strokes (`drawSamples`) in an exact plot rectangle clip (`metrics.left, metrics.top, metrics.width, metrics.height`), then restores and draws `drawHandles()` under a separate 10 px expanded clip so border anchors and hover rings stay whole without curve lines painting over neighbouring UI. The preview playhead uses its own canvas/context and is not clipped by the main canvas saves.
  - Non-standard easing (`wheelEaseActive`) draws from `model.sample()` rather than stored Bezier segments or physics formulas. `drawHandles()` for wheel modes draws **only two anchors at the real sampled curve endpoints** (value view uses `samples.values[0]` and last `samples.values`; Bezier speed view uses `samples.speeds` endpoints over `speedRange`) and **zero handles**. This removes the phantom `(1, 1)` anchor and horizontal tail on Yoyo (`yoyo` end sample is `0`, so the right endpoint is drawn at start value) and stops attack/return/linear from showing stale `(x1,y1)`/`(x2,y2)` handles that do not shape the curve.
  - Non-wheel-only editing guards: `handlePointFor()` and `findHandle()` return `null` in wheel modes, so stale or ghost handles cannot be hovered or dragged and the canvas cursor does not switch to grab over them. Double-click anchor insertion shows the current mode status instead of splitting invisible segments; right-click context anchor lookup and anchor actions (`smooth`/`remove`) are ignored and the menu is closed; `smoothAllAnchors` (`Smooth`) is a no-op in wheel modes; `updateAnchorLayout()` treats wheel modes as 2-anchor layouts (no multi-anchor extra panel height, closes open anchor menu). Standard Bezier (`bezier + standard`) keeps full double-click de Casteljau insert, handle drag, context menu, preserve-delete and smoothing.
  - Reverse and preserve-insert edge cases: `reverseCurve()` on Bezier wheel modes also flips `state.direction` (`in ↔ out`, `inout` stays `inout`) alongside `model.reverse(state)` so the visible wheel curve actually reverses direction rather than only editing hidden segments. Point insertion on a non-standard mode is blocked before splitting.
  - Physics handle clamping and no-jump grab: `physicsHandlePoints(metrics)` and `clampHandlePoint(x, y, metrics)` clamp Elastic control/decay and Bounce control handle centres to `[left + marginX, left + width - marginX]` and `[top + marginY, top + height - marginY]` with `margin = min(6, halfDimension)` (fits inside the 8 px handle half-size + clip margin), shared by drawing, `handlePointFor()` and `findHandle()` so hit-testing matches the drawn position. `u = 1` elastic decay and `u > 1` long-period bounce handles no longer hang over the right edge. On pointer down, `grabOffsetX = rawX - clamp01(pointerU)` is stored on `drag` and added back during `updateFromPointer` (clamped to valid `u` ranges `0.05..1` for frequency `x` and `0.0001..2` for bounce period `x`), so grabbing a handle that is already pinned at the plot margin does not snap `frequency` or `bounce_period` to the clamped coordinate.
- **Visual language callback to v1.3.0 flat restraint (`style.css`):**
  - `.action-btn` base rules and transition list drop the v1.4.0 multi-layer inset emboss shadows and match the v1.3.0 flat 1 px border / `var(--btn-bg)` treatment. `#applyBtn` base rule returns to the v1.3.0 `box-shadow: var(--shadow-sm)` without inset highlight/bevel stacks; hover uses a soft `0 2px 8px var(--accent-soft)` glow and active press keeps the simple `translateY(1px)`.
  - Easing-mode selector is visually subordinate to the primary curve-mode bar: 24 px button height (was 28 px), `11px` font size, active state uses `background: var(--accent-faint)`, `color: var(--text-color)` and a 1 px inset `var(--accent-soft)` hairline instead of a solid accent block with `--shadow-sm`. Primary `.mode-btn.active` keeps the solid accent treatment.
  - Narrow wrapping avoids empty grid cells: the 5-button `.action-btn-group` uses a 6-column grid at container width `<= 360px` (fallback `@media (max-width: 376px)`; plain 3-column grid only in the non-container-query `<= 520px` intermediate band) with buttons 1–3 spanning 2 columns and buttons 4–5 spanning 3 (balanced 3-over-2). `.ease-mode-group` uses the same 6-column 3-over-2 grid at `<= 320px` (container or fallback media query) instead of a plain 3-column wrap with an empty third row slot. At viewport `<= 520px`, `.header` may wrap and host action buttons share width (`#inspectBtn, #readCurveBtn` `flex: 1 1 0`, `#applyBtn` `flex: 1.4 1 0; min-width: 64px`); at `<= 380px`, `#statusToast` moves down below the wrapped header (`top: 84px`) with a bounded max height so it does not cover the second header row.
  - Focus and disabled legibility: `button:disabled` base opacity is raised `0.42 → 0.58`; disabled `.ease-mode-btn` overrides to `opacity: 1` and `var(--subtle-color)` text. Keyboard `:focus-visible` uses a 2 px accent outline with 2 px offset (and `z-index: 2` on buttons/presets) rather than competing `box-shadow` rings on buttons/selects/text-like inputs; range and checkbox controls keep their thumb/track focus rings.
  - Progressive continuous corners: an `@supports (corner-shape: superellipse(1.25))` block opts eligible controls, cards, canvas and toast into `corner-shape: superellipse(1.25)` on supporting engines while explicitly keeping `corner-shape: round` on range tracks, switch tracks/knobs and status dots; older CEP Chromium keeps ordinary `border-radius`. Not claimed as visually verified inside a real CEP host in this round.

#### Unreleased verification snapshot and non-claims (macOS working tree)

These checks were executed by this documentation seat on this Mac without editing code or tests. Because sibling seats are still adding tests and styles in the same working tree, numbers are reported with their exact scope and snapshot behaviour:

- **AE offline and package suites (latest sequential run):** all **16 JS suites** currently in `ae/tools/` (the 15 pre-existing suites plus the sibling test seat's new `ae/tools/test_panel_ui_fixes.js`, last measured at **85/85** checks, `1..85`, exit 0) and all **4 Python suites** exited **0**. Summing each script's final TAP `1..N` plan line gives **3,195 JS (3,110 pre-existing + 85 new) + 479 Python = 3,674** checks. (v1.4.0's historical docs record 3,107 + 479 = 3,586; those historical sections are left untouched, and `test_panel_ui_fixes.js` may still grow before commit — re-run everything for the final gate.) `test_panel_ui_fixes.js` covers plot/handle clipping, wheel endpoint-only rendering and ghost-handle hit guards, physics handle clamp/no-jump grab, Bezier-only button disablement and cross-entry normalization (mode switch, preset load, JSON paste, click rejection), the overshoot matrix (exactly 3 visible+enabled combinations out of 9 tested), and toast-only status updates with missing `#status` DOM nodes. All of these are Node VM / Canvas / DOM stub checks, not CEP runtime checks.
- **Installer suite (unchanged from `v1.4.0`):** `ae/installer/` is byte-identical to `HEAD`; its 37 tests (`test_core` 25 + `test_assets` 12) are unchanged.
- **TouchDesigner offline suites (`src/` and `tools/` unchanged this round):** all 8 suites (`tools/test_*.py`) passed **77/77** in the latest sequential run. Earlier under concurrent load, `tools/test_performance.py::test_hardened_extreme_sampling_stays_fast_and_finite` failed its `< 1.0 s` wall-clock assertion (observed ~1.68 s and ~2.23 s) and passed on re-run without competing load. This is load-sensitive timing, not a TD math regression from this branch.
- **Not verified and explicitly not claimed:**
  - **No interactive After Effects host retest** of these modified panel files on **After Effects 2026 or After Effects 2027**. The **38/38** AE 2026 interactive checks and **10/10** local macOS CEP byte-identical replacement in v1.4.0 evidence belong to the released `1.4.0` panel, not this working tree. Canvas visuals, screen-reader announcement of the `sr-only` live region and physical pointer feel inside real CEP Chromium remain unverified this round.
  - **Installer unchanged this round:** `ae/installer/` is untouched relative to `v1.4.0`; no new installer bundles were built or tested.
  - **No Windows runtime claims:** Windows native installer UI, Windows reduce-motion/theme detection on real Windows, Windows installer CLI runs on this branch and Windows AE host validation are all unverified here. Offline Python tests on macOS do not substitute for Windows native runs.
  - **No release metadata invented:** there is no release date, release tag, release archive or new release SHA-256 for this round, and this seat made no git commits, tags or pushes.

## 2. Non-negotiable contracts

- Native TD nodes only; no WebRender, HTML browser, external frontend runtime or TD global-theme modification.
- First output remains one `fade` CHOP channel with 257 samples and endpoints `0 → 1`.
- Display, editing, EaseCopy, reversal, export and CHOP lookup use the same sampling model.
- Existing custom parameters and parent-parameter synchronization remain compatible.
- Real user presets and projects are never test fixtures or public release content.
- macOS / TouchDesigner 2025.31550 is the verified environment. Windows receives the same native TOX but is not runtime-verified here.

## 3. Architecture and data flow

1. **State**: `curve_logic.py` normalizes component state and coordinates actions, caches and synchronization. Internal JSON DATs hold state and presets without adding fragile host parameters.
2. **Mathematics**: `curve_model.py` evaluates Bezier / Elastic / Bounce curves. `bezier_handles.py` protects finite coordinates and monotonic time.
3. **Display**: `graph_engine.py` generates native Script SOP geometry for grid, value, speed, handles, anchors and playhead. Geometry and Render TOPs feed the native panel.
4. **Native UI**: `plugin_dialogs.py` owns settings layout and dispatch. `preset_layout.py` owns stable card geometry. `generate_ui.py` manages native node files and manifest entries.
5. **EaseCopy**: `easecopy.py` handles single-key or range copy, integer-multiple paste, ease/value separation, passthrough preservation and buffer clearing.
6. **Output**: `curve_values` produces the live `fade` channel; `out1` preserves the downstream contract.
7. **Optional authoring**: `keyframe_export.py` converts `out1` to an Animation COMP and writes explicit linear keys.

### Keyframe export details

**Settings → Graph → 写入关键帧** is an explicit action, not a background replacement for live output.

- `convertToKeyframes(tolerance=0.001)` creates the native animation structure.
- `setKeyframe(..., channel='fade', function='linear()')` writes the sampled values.
- The verified `keys` table has **258 data keys at frames 0–257**, including both endpoints; this is distinct from the live output's 257 samples.
- `velo_animation[_NN]` is allocated among the current component's direct children to avoid overwriting an existing animation node.
- Native evidence covers the real settings action, Animation COMP, `fade` channel and editable `keys` table. Manual dragging inside Animation Editor is a separate, unclaimed test.

## 4. Design intent and interaction decisions

- **Direct manipulation first**: dragging a value curve immediately updates its speed background; the auxiliary layer must not steal input.
- **One mathematical truth**: speed and value are not separate approximations. Speed has its own vertical scale and zero baseline.
- **Dense but quiet**: neutral surfaces, compact native controls, readable captions and limited accent color support a professional tool rather than a marketing page.
- **Stable layout**: preset columns do not collapse based on the number of items on the last page. EaseCopy uses a status row and a separate action row below primary actions.
- **Role-based themes**: accent color affects curves, thumbnails, selection and functional icons. Neutral surfaces, danger states, true swatches and default white handles / knobs retain their own semantics.
- **Settings structure**: switches need visible on/off tracks and white knobs; section captions are transparent and separated from the first content row.
- **Material honesty**: translucent fills and thin borders provide a glass-like layer, not a claim of real-time background blur.
- **Host workflow over AE imitation**: the live CHOP output does not need an AE-style Apply button. Native keyframe export is an explicit additional workflow.

## 5. Verified troubleshooting record

### Foundation and build

| Symptom / risk | Verified cause | Resolution / reusable decision |
|---|---|---|
| Binary TOX was impractical to edit as text | TD's expanded format has its own headers and file contract | Use `toeexpand` / `toecollapse`; preserve the 27-byte `.text` header and big-endian payload length, then verify by re-expansion and diff |
| Non-ASCII source path failed in tooling | The TD expansion path could not open some Chinese filenames | Build through an ASCII-named copy and compare hashes |
| Second generation could omit nodes | Managed TOC / manifest registration was not idempotent | Re-register managed files on every generation; run generation and build twice, then compare expanded identity |
| A DAT approached 65,535 bytes | Curve, UI and math code accumulated in one payload | Split by stable responsibility and update generator, build mapping, TOC and host module references together |
| `loadTox` module lookup failed | The real component could be a child of the loaded wrapper | Inspect the actual loaded subtree before resolving the component and DAT modules |
| Canvas freedom conflicted with parameter behavior | Parameter min / max / normalized ranges still clamped values | Use the real Par API and over-range readback, not `.cparm` text guesses |
| Value direction flip left interactions reversed | Render and input used different coordinate conventions | Migrate value, speed, thumbnails, hit tests and drag mapping together |
| Multi-row preset clicks hit the wrong card | Render TOP bottom-origin and COMP top-origin Y coordinates were mixed | Apply one explicit per-cell Y conversion to thumbnails, borders, labels and hit tests; test a second-row card |

### U020–U029 visual and interaction refinement

| Stage | Problem | Final resolution |
|---|---|---|
| U020 | Preset deletion left stale rendering and ambiguous action layers | Recompute page / layout, invalidate catalogue and selection rendering in order, and separate background, text and hit layers |
| U021 | The last remaining preset stretched after deletion | Keep stable column counts and integer row-width allocation; compare the surviving card's actual rectangle before and after deletion |
| U021–U022 | EaseCopy competed with primary actions | Keep it in a lower advanced-tool region with a title / buffer-count row and a separate action row |
| U022 | Computed 4 px gaps rendered as 3 px | TD panel parameters rounded fractional widths; use integer allocation and inspect actual rectangles |
| U023 | Bezier handles were unnecessarily restricted | Use the cubic X-derivative minimum for monotonic time, allow finite Y / crossing, and fall back along the drag path to the nearest valid X |
| U023 | Released out-of-view handles became unreachable | Fit includes anchors and handles; releasing outside expands rather than shrinks the viewport |
| U024 | Theme changes left stale blue elements | Unify color roles, include theme in cache keys and update popover / hover targets from the same source |
| U024–U025 | White controls were incorrectly tinted | Keep default handles, anchors and knobs on an independent white role; custom handle colors still take precedence |
| U025–U026 | Off switches and sliders disappeared into the surface | Give off tracks a dark fill and border, on tracks the accent role and knobs a stable contrasting white |
| U026–U027 | Section captions looked like duplicate tabs | Use transparent in-section captions with independent spacing before the first content row; fix structure before color |
| U028 | Public release risked private material and platform overclaim | Use a separate public clone, explicit file staging, source / archive scans and downloaded-artifact hash verification |
| U029 | Project knowledge was dispersed across iterations | Preserve symptom → root cause → fix → evidence → reusable principle; do not turn project-specific colors or sizes into generic rules |

### U030–U031 actual TD control and authoring

| Stage | Question | Evidence and boundary |
|---|---|---|
| U030 | Does the live CHOP output really control TD? | A physical `constant1 → level1` chain used an expression reading `CurveEditor/out1`; 36 samples and rendered alpha frames confirmed nonlinear parameter evaluation and visible control. This did not prove keyframe authoring |
| U031 | Can Velo create native animation keys? | The real settings action created an Animation COMP and editable `keys` table with 258 linear keys and one `fade` channel. Unique naming and unchanged user presets were checked. Animation Editor dragging was not separately tested |

## 6. Verification model

Use separate evidence layers:

1. **Offline**: mathematics, state, layout, EaseCopy, export calls and failure paths.
2. **Build**: Python payloads synchronize into native DATs; repeated builds have identical hashes and expanded-source identity.
3. **Native host**: the actual TOX loads in TouchDesigner and the affected action executes.
4. **Physical interaction / render**: real pointer, keyboard, parameter evaluation or rendered pixels when required by the change.

Current TouchDesigner regression baseline: **77 offline regressions across 8 suites** (69 at the v1.1.0 release), deterministic repeated builds and native macOS checks. Do not convert a successful build into a claim of native interaction, or a native `keys` table inspection into a claim of manual Animation Editor dragging.

## 7. Change and release checklist

1. Read the current request and preserve existing user work; do not rerun completed releases merely because a chat was resumed.
2. Make the smallest coherent source / generator / manifest change.
3. Run affected offline tests and actual TOX host checks.
4. Update `VERSION`, bilingual README files, changelog, verification and this context when behavior or evidence changes.
5. Stage only public source, documents, synthetic media and native artifacts. Scan file contents and archive members for private paths, test hooks and credentials.
6. Freeze the tested commit and artifacts, create the tag / release, then download the actual attachments and compare SHA-256 and archive membership.
7. Record unresolved platform and interaction boundaries explicitly.

## 8. Deliberately not generalized

The current gray values, component dimensions, button captions, QA names, hashes and local evidence paths are project-specific. They are not reusable design laws. Likewise, native keyframe creation does not imply every Animation Editor interaction has been tested, and a Windows package does not imply Windows runtime verification.
