<div align="center">

<img src="docs/assets/velo-banner.svg" alt="Velo — Curve Editor for After Effects &amp; TouchDesigner" width="100%">

<p><strong>Shape motion with direct curve, speed, and keyframe control — local-first, offline, no account required.</strong></p>

<p>
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases"><img src="https://img.shields.io/github/v/release/luoboruodai/velo-curve-editor?style=flat-square&amp;color=4a90e2&amp;label=release" alt="GitHub release"></a>
  <a href="ae/packaging/THIRD_PARTY_NOTICES.md"><img src="https://img.shields.io/badge/license-see%20notices-6e7681?style=flat-square" alt="License and third-party notices"></a>
  <a href="#compatibility--verification"><img src="https://img.shields.io/badge/After%20Effects-2023%2B-4a4a6a?style=flat-square" alt="After Effects 2023+"></a>
  <a href="#touchdesigner-quick-start"><img src="https://img.shields.io/badge/TouchDesigner-native%20COMP-3b6e8f?style=flat-square" alt="TouchDesigner native COMP"></a>
  <a href="https://github.com/luoboruodai/velo-curve-editor/actions/workflows/ae-validation.yml"><img src="https://img.shields.io/github/actions/workflow/status/luoboruodai/velo-curve-editor/ae-validation.yml?branch=main&amp;style=flat-square&amp;label=AE%20validation" alt="AE validation workflow"></a>
  <a href="#features"><img src="https://img.shields.io/badge/UI-EN%20%C2%B7%20%E4%B8%AD%E6%96%87%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E%20%C2%B7%20%ED%95%9C%EA%B5%AD%EC%96%B4-3d7a5c?style=flat-square" alt="4-language UI"></a>
</p>

<p>
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0"><strong>Download v1.4.0</strong></a> ·
  <a href="#whats-new">What's new</a> ·
  <a href="#install">Install</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="ae/README.md">AE guide</a> ·
  <a href="docs/RELEASE_v1.4.0.md">Release notes</a>
</p>

</div>

---

Velo is a curve editor for motion designers who want real control over timing. In **After Effects** it runs as a local CEP panel with Bezier, Elastic, Bounce and Overshoot models, four easing modes (Linear, Attack, Return, Yoyo), multi-anchor editing, true derivative speed view, live preview, reusable presets and EaseCopy. In **TouchDesigner** it ships as a separate native COMP with the same curve model and a live 257-sample CHOP output.

## Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/velo-main.png" alt="Velo main curve editor with value and speed curves, preset grid and EaseCopy bar" width="100%">
      <br><sub><strong>Curve workspace</strong> — value curve over its true speed derivative, preset grid and EaseCopy</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/velo-settings.png" alt="Velo graph settings with grid, curve precision and speed-background controls" width="100%">
      <br><sub><strong>Graph settings</strong> — grid density, curve precision and speed-background intensity</sub>
    </td>
  </tr>
</table>

<sub>Screenshots show the TouchDesigner native build. The After Effects CEP panel shares the same curve model, modes, presets, EaseCopy workflow and four-language interface.</sub>

<a id="whats-new"></a>

## What's new in v1.4.0

- **Four easing modes and Overshoot** — shape any curve with Linear, Attack, Return or Yoyo easing, and use Overshoot as a first-class curve model alongside Bezier, Elastic and Bounce.
- **True In-Out sparse physics** — In-Out physics curves now write genuine In-Out sparse keyframes instead of degrading to Out. Re-applying a curve to the same selection is idempotent, and multi-span and multi-property writes keep their speeds correct.
- **Native multi-dimensional Bezier** — Position, Scale, Anchor Point and Color curves write native After Effects keyframes and Temporal Ease instead of baking a single segment into 25 dense keys, with upward overshoot preserved.
- **Live preview and accessible panel craft** — preview edits live on the selected keyframes with single-step undo, clear loading states during host calls, WCAG AA contrast across every theme preset, a narrow-panel layout that does not truncate controls, and full keyboard and screen-reader semantics.

See the [v1.4.0 release notes](docs/RELEASE_v1.4.0.md) and [Changelog](CHANGELOG.md) for scope and verification status.

<a id="features"></a>

## Features

<div align="center">
  <img src="docs/assets/velo-features.svg" alt="Velo pillars: Native Bezier and Multi-Anchor, Physics Elastic and Bounce with sparse keys, Value and Speed dual view with Curve Read, EaseCopy and 4-language UI" width="100%">
</div>

| Area | What you can do |
|---|---|
| **Curve models** | Edit Bezier, Elastic, Bounce and Overshoot with Linear, Attack, Return and Yoyo easing modes, reverse a curve, and inspect the true derivative rather than a decorative speed line. |
| **Multi-anchor editing** | Insert anchors without changing the existing shape (de Casteljau split), drag anchors and handles in value or speed view, snap to continuous tangents, and choose ordinary or shape-preserving deletion. |
| **After Effects output** | **Read** selected keyframe times, values and native tangents; write multi-anchor Bezier — including Position, Scale, Anchor Point and Color — as native keys with per-span Temporal Ease where AE can represent them, and Elastic/Bounce as sparse physics keyframes by default, in one undo group. Hidden shape knots, linked spatial negative speeds and spans too short for sparse planning use disclosed local sampling. |
| **Live preview** | Preview edits on the selected keyframes as you shape the curve, with single-step undo and clear loading states while After Effects responds. |
| **EaseCopy** | Copy easing or numerical values independently, preserve the target's other attribute, use passthrough where appropriate, and undo a paste as one action. |
| **Presets** | 22 built-in presets, user presets, drag-to-reorder cards, hide built-ins, and full v2 configuration export/import via the system save dialog with conflict-ID remapping. |
| **Interface** | Four languages, four preset positions, compact mode, adjustable card size and grid, in-panel color picker, reduced motion, WCAG AA contrast across all theme presets, narrow-panel layout without truncation, keyboard and screen-reader semantics, and dismissible status notifications. |

<a id="install"></a>

## Install

### Option 1 — Offline installer (macOS / Windows)

1. Download the installer for your platform from the [v1.4.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0):
   - **macOS:** `VeloInstaller_v1.4.0_macOS.zip` → extract and open `VeloInstaller.app`.
   - **Windows:** `VeloInstaller_v1.4.0_Windows.exe` → run it.
2. Verify the file against the matching `*_SHA256SUMS.txt` attached to the same release.
3. Follow the prompts, then save your project and **restart After Effects**.

On **macOS**, `VeloInstaller.app` is a new native multi-host installer (Swift window + compact BoardUI single-task interface). On **Windows**, `VeloInstaller_v1.4.0_Windows.exe` is the native Windows installer build.

Both embed the v1.4.0 panel, verify its SHA-256 payload before writing, back up any previous `com.velo.curveeditor` folder in full, preserve local settings and presets, and roll back on failure. No administrator access is needed and they never close After Effects for you. In the macOS app, After Effects is the only host that installs in this release; TouchDesigner, Cavalry, Blender and Cinema 4D show honest roadmap views without writing files.

> **Signing:** the macOS app is ad-hoc signed (not notarized) and the Windows executable is not Authenticode-signed, so Gatekeeper or SmartScreen may show an unidentified-developer prompt. Verify the SHA-256 checksum rather than disabling system-wide protections.

### Option 2 — Manual CEP copy

1. Download **`VeloAE_v1.4.0_macOS_Windows.zip`** from the [v1.4.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0) (the installable panel attachment, not GitHub's automatic *Source code* archive) and check it against `VeloAE_v1.4.0_SHA256SUMS.txt`.
2. Quit After Effects, then copy `com.velo.curveeditor` from the extracted archive into your user CEP extensions folder:
   - **macOS:** `~/Library/Application Support/Adobe/CEP/extensions/`
   - **Windows:** `%APPDATA%\Adobe\CEP\extensions\`
3. Reopen After Effects and choose **Window → Extensions → Velo**.

No Node.js, Python, online account or additional extension is required — the Adobe CEP bridge is bundled locally. If your system blocks unsigned CEP panels, follow the [English offline guide](ae/packaging/README.en.md) or [中文安装指南](ae/packaging/README.md) to set `PlayerDebugMode` for your CSXS version only.

<a id="touchdesigner-quick-start"></a>

### TouchDesigner quick start

TouchDesigner uses a **separate native COMP**, not the CEP panel:

1. Download `Velo_v1.1.0_macOS_Windows.zip` from the [TouchDesigner v1.1.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0).
2. Drag `Velo.tox` into your network and connect the first CHOP output (`fade`, 257 samples, endpoints `0 → 1`).
3. Optional: use **Settings → Graph → 写入关键帧** to export a uniquely named `velo_animation[_NN]` Animation COMP with 258 `linear()` keys at frames 0–257.

Full details: [English TD documentation](README_EN.md) · [中文 TD 文档](README_CN.md). Do not copy the After Effects CEP folder into TouchDesigner or Cavalry.

<a id="keyboard-shortcuts"></a>

## Keyboard shortcuts

Available in the After Effects panel while the curve editor has focus (shortcuts are ignored while typing in a text field or while a dialog is open):

| Shortcut | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause the curve preview |
| <kbd>R</kbd> | Reverse the current curve |
| <kbd>S</kbd> | Smooth redundant anchors while keeping extrema and pauses |
| <kbd>Cmd</kbd> + <kbd>Enter</kbd> (macOS) / <kbd>Ctrl</kbd> + <kbd>Enter</kbd> (Windows) | Apply the curve to the selected AE keyframes |

Mouse helpers: **double-click** the canvas to insert a shape-preserving anchor, **right-click** an anchor for *Smooth / Shape-preserving delete / Delete*, and **Shift + right-click** to delete while preserving shape.

<a id="compatibility--verification"></a>

## Compatibility & verification

| Item | Status |
|---|---|
| **Package** | Portable CEP ZIP plus native macOS `.app` and Windows `.exe` installers; no runtime download needed. |
| **Manifest** | Declares After Effects `17.0` and later (CSXS `7.0`), which covers AE 2023+. A declared range does not mean every version was exercised. |
| **macOS host checks** | Recorded on After Effects 2026 (`26.5x89`) using isolated test compositions. See the [v1.4.0 release notes](docs/RELEASE_v1.4.0.md) for the current run. |
| **Windows** | Source, path, syntax, archive and native-installer CLI checks run on Windows CI. **This is not a Windows After Effects host validation.** |
| **TouchDesigner** | Separate native COMP at v1.1.0, verified on macOS / TouchDesigner 2025.31550; Windows TD runtime is not verified. |
| **Other host installers** | Cavalry / Blender / Cinema 4D and TD one-click installer writes are not included (shown as roadmap only). |

The [validation workflow](.github/workflows/ae-validation.yml) runs offline checks on macOS, Windows and Ubuntu. CI runners do not have After Effects installed; a green CI badge reflects offline, packaging and installer CLI checks only.

<details>
<summary><strong>Build from source</strong></summary>

<br>

Build the portable CEP archive from the repository root:

```bash
python3 ae/tools/build_release.py
```

This checks that the manifest and host versions match, validates offline guide links and archive contents, and writes the ZIP, per-file manifest and SHA-256 file into `dist/`. A failed candidate never replaces a previously valid archive.

Build the new native macOS installer (Swift `NSApplication` + BoardUI UI + `core.py` backend, offline via system `swiftc`):

```bash
cd installer_app/ui && npm ci && npm run build && cd ../..
python3 installer_app/build_app.py --skip-frontend-build --install
```

Legacy `ae/installer/` still provides the Windows native packaging pipeline (`ae/installer/build_installer.py --platform windows`, run on Windows CI):

Build the TouchDesigner TOX:

```bash
bash tools/build_tox.sh
```

</details>

<details>
<summary><strong>Development &amp; tests</strong></summary>

<br>

The panel has no runtime dependencies. Running the offline checks from source requires **Node.js 22+** and **Python 3.12+**. Run the After Effects offline suites from the repository root:

```bash
for f in ae/VeloAE/js/*.js; do node --check "$f"; done
for file in ae/tools/test_*.js; do node "$file"; done
python3 ae/tools/test_panel_structure.py
python3 ae/tools/test_theme_tokens.py
python3 ae/tools/test_td_parity.py
python3 ae/tools/test_release.py
python3 -m unittest discover -s ae/installer/tests -v
```

TouchDesigner regressions:

```bash
for test in tools/test_*.py; do python3 "$test"; done
```

</details>

<details>
<summary><strong>Project structure</strong></summary>

<br>

```text
ae/
├── VeloAE/              After Effects CEP panel (HTML/CSS/JS, ExtendScript host, CSXS manifest)
├── installer/           Offline macOS .app / Windows .exe installer and its unit tests
├── packaging/           Offline bilingual install guides and third-party notices
├── tests/               Isolated After Effects host acceptance and physical-input scripts
└── tools/               Offline JS/Python checks and deterministic release builder
src/                     TouchDesigner native COMP source
tools/                   TouchDesigner TOX build script and regression tests
docs/
├── assets/              Original SVG brand illustrations
├── images/              Interface screenshots
└── RELEASE_*.md         Versioned release notes and verification scope
```

</details>

<details>
<summary><strong>FAQ</strong></summary>

<br>

**Does Velo need an internet connection, Node.js, or Python?**
No. Editing, presets and After Effects writes all run locally inside the CEP panel. Python is only needed if you build installers from source.

**Why did part of my curve use sampled keys instead of native Temporal Ease?**
After Effects cannot represent every curve natively. Spans with shape-preserving hidden knots, or negative speeds on linked spatial properties such as Position (which AE clamps to zero), fall back to explicitly reported local sampling. Physics curves (Elastic and Bounce) write sparse keyframes by default and fall back to sampled keys only when a span is shorter than two frames or a sparse keyframe plan cannot be built.

**Where are my presets and settings stored?**
Locally on your machine. Use **Export presets** before upgrading if you want a backup; v2 exports include built-ins, user presets, hidden state and ordering.

**After Effects still shows the old panel after upgrading.**
Close and reopen **Window → Extensions → Velo** so CEP reloads the extension, or restart After Effects.

**Can I use the After Effects package in TouchDesigner or Cavalry?**
No. TouchDesigner uses its own native TOX from the v1.1.0 release, and Cavalry is not supported by this package.

</details>

---

<div align="center">

<p>
  Velo stores curves and presets locally and uses no analytics or activation service.<br>
  The bundled Adobe CEP bridge keeps its original license terms — see <a href="ae/packaging/THIRD_PARTY_NOTICES.md">third-party notices</a>.<br>
  No open-source license has been declared for Velo yet — all rights reserved until one is added.
</p>

<p>
  Bug reports and contributions are welcome via <a href="https://github.com/luoboruodai/velo-curve-editor/issues">Issues</a> — include your AE version/build, OS, reproduction steps and an isolated example (no private projects or credentials).<br>
  If Velo helps your work, a ⭐ on GitHub helps other motion designers find it · <a href="https://star-history.com/#luoboruodai/velo-curve-editor&amp;Date">Star History</a>
</p>

<p>
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/RELEASE_v1.4.0.md">v1.4.0 Release Notes</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases">All Releases</a>
</p>

</div>
