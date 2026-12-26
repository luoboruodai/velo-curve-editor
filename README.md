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
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.3.0"><strong>Download v1.3.0</strong></a> ·
  <a href="#whats-new-in-v130">What's new</a> ·
  <a href="#install">Install</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="ae/README.md">AE guide</a> ·
  <a href="docs/RELEASE_v1.3.0.md">Release notes</a>
</p>

</div>

---

Velo is a curve editor for motion designers who want real control over timing. In **After Effects** it runs as a local CEP panel with Bezier, Elastic and Bounce models, multi-anchor editing, true derivative speed view, reusable presets and EaseCopy. In **TouchDesigner** it ships as a separate native COMP with the same curve model and a live 257-sample CHOP output.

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

## What's new in v1.3.0

- **Physics sparse keyframes** — Elastic and Bounce curves can be written to After Effects as sparse, editable keyframes placed at the motion's meaningful turning points instead of dense uniform samples, keeping timelines lighter and easier to retime.
- **After Effects backend hardening** — writes account for time-stretched and time-reversed layers, clamp output to a property's minimum and maximum values where After Effects defines them, and guard spatial tangents and Orientation properties against unsupported writes.
- **Clear Baked** — remove baked keys from a selected range in a single undoable action when you want to return to clean, hand-placed keyframes.
- **Refined panel craft** — keyboard shortcuts for preview, reverse, smooth and apply; tighter toolbar, status and toast behavior; and consistent copy across English, 中文, 日本語 and 한국어.

See the [v1.3.0 release notes](docs/RELEASE_v1.3.0.md) and [Changelog](CHANGELOG.md) for scope and verification status.

## Features

<div align="center">
  <img src="docs/assets/velo-features.svg" alt="Velo pillars: Native Bezier and Multi-Anchor, Physics Elastic and Bounce with sparse keys, Value and Speed dual view with Curve Read, EaseCopy and 4-language UI" width="100%">
</div>

| Area | What you can do |
|---|---|
| **Curve models** | Edit Bezier, Elastic and Bounce, reverse a curve, and inspect the true derivative rather than a decorative speed line. |
| **Multi-anchor editing** | Insert anchors without changing the existing shape (de Casteljau split), drag anchors and handles in value or speed view, snap to continuous tangents, and choose ordinary or shape-preserving deletion. |
| **After Effects output** | **Read** selected keyframe times, values and native tangents; write multi-anchor Bezier as native keys with per-span Temporal Ease where AE can represent them, in one undo group. Hidden shape knots and linked spatial negative speeds use disclosed local sampling. |
| **EaseCopy** | Copy easing or numerical values independently, preserve the target's other attribute, use passthrough where appropriate, and undo a paste as one action. |
| **Presets** | 22 built-in presets, user presets, drag-to-reorder cards, hide built-ins, and full v2 configuration export/import via the system save dialog with conflict-ID remapping. |
| **Interface** | Four languages, four preset positions, compact mode, adjustable card size and grid, in-panel color picker, reduced motion, and dismissible status notifications. |

## Install

### Option 1 — Offline installer (macOS / Windows)

1. Download the installer for your platform from the [v1.3.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.3.0):
   - **macOS:** `VeloInstaller_v1.3.0_macOS.zip` → extract and open `VeloInstaller.app`.
   - **Windows:** `VeloInstaller_v1.3.0_Windows.exe` → run it.
2. Verify the file against the matching `*_SHA256SUMS.txt` attached to the same release.
3. Follow the prompts, then save your project and **restart After Effects**.

The installer embeds the panel, verifies its payload before writing, backs up any previous `com.velo.curveeditor` folder in full, preserves local settings and presets, and rolls back on failure. It does not require administrator access and never closes After Effects for you.

> **Signing:** the macOS app is ad-hoc signed (not notarized) and the Windows executable is not Authenticode-signed, so Gatekeeper or SmartScreen may show an unidentified-developer prompt. Verify the SHA-256 checksum rather than disabling system-wide protections.

### Option 2 — Manual CEP copy

1. Download **`VeloAE_v1.3.0_macOS_Windows.zip`** from the [v1.3.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.3.0) (the installable panel attachment, not GitHub's automatic *Source code* archive) and check it against `VeloAE_v1.3.0_SHA256SUMS.txt`.
2. Quit After Effects, then copy `com.velo.curveeditor` from the extracted archive into your user CEP extensions folder:
   - **macOS:** `~/Library/Application Support/Adobe/CEP/extensions/`
   - **Windows:** `%APPDATA%\Adobe\CEP\extensions\`
3. Reopen After Effects and choose **Window → Extensions → Velo**.

No Node.js, Python, online account or additional extension is required — the Adobe CEP bridge is bundled locally. If your system blocks unsigned CEP panels, follow the [English offline guide](ae/packaging/README.en.md) or [中文安装指南](ae/packaging/README.md) to set `PlayerDebugMode` for your CSXS version only.

### TouchDesigner quick start

TouchDesigner uses a **separate native COMP**, not the CEP panel:

1. Download `Velo_v1.1.0_macOS_Windows.zip` from the [TouchDesigner v1.1.0 release](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0).
2. Drag `Velo.tox` into your network and connect the first CHOP output (`fade`, 257 samples, endpoints `0 → 1`).
3. Optional: use **Settings → Graph → 写入关键帧** to export a uniquely named `velo_animation[_NN]` Animation COMP with 258 `linear()` keys at frames 0–257.

Full details: [English TD documentation](README_EN.md) · [中文 TD 文档](README_CN.md). Do not copy the After Effects CEP folder into TouchDesigner or Cavalry.

## Keyboard shortcuts

Available in the After Effects panel while the curve editor has focus (shortcuts are ignored while typing in a text field or while a dialog is open):

| Shortcut | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause the curve preview |
| <kbd>R</kbd> | Reverse the current curve |
| <kbd>S</kbd> | Smooth redundant anchors while keeping extrema and pauses |
| <kbd>Cmd</kbd> + <kbd>Enter</kbd> (macOS) / <kbd>Ctrl</kbd> + <kbd>Enter</kbd> (Windows) | Apply the curve to the selected AE keyframes |

Mouse helpers: **double-click** the canvas to insert a shape-preserving anchor, **right-click** an anchor for *Smooth / Shape-preserving delete / Delete*, and **Shift + right-click** to delete while preserving shape.

## Compatibility & verification

| Item | Status |
|---|---|
| **Package** | Portable CEP ZIP plus native macOS `.app` and Windows `.exe` installers; no runtime download needed. |
| **Manifest** | Declares After Effects `17.0` and later (CSXS `7.0`), which covers AE 2023+. A declared range does not mean every version was exercised. |
| **macOS host checks** | Recorded on After Effects 2026 (`26.5x89`) using isolated test compositions. See the [v1.3.0 release notes](docs/RELEASE_v1.3.0.md) for the current run. |
| **Windows** | Source, path, syntax, archive and native-installer CLI checks run on Windows CI. **This is not a Windows After Effects host validation.** |
| **TouchDesigner** | Separate native COMP at v1.1.0, verified on macOS / TouchDesigner 2025.31550; Windows TD runtime is not verified. |
| **Cavalry / TD installers** | Not included. |

The [validation workflow](.github/workflows/ae-validation.yml) runs offline checks on macOS, Windows and Ubuntu. CI runners do not have After Effects installed; a green CI badge reflects offline, packaging and installer CLI checks only.

<details>
<summary><strong>Build from source</strong></summary>

<br>

Build the portable CEP archive from the repository root:

```bash
python3 ae/tools/build_release.py
```

This checks that the manifest and host versions match, validates offline guide links and archive contents, and writes the ZIP, per-file manifest and SHA-256 file into `dist/`. A failed candidate never replaces a previously valid archive.

Build the native offline installer on its target OS (Python 3.12 recommended):

```bash
python3 -m pip install -r ae/installer/requirements-build.txt
python3 -m unittest discover -s ae/installer/tests -v
python3 ae/installer/build_installer.py --platform macos   # run on macOS
python3 ae/installer/build_installer.py --platform windows # run on Windows
```

Build the TouchDesigner TOX:

```bash
bash tools/build_tox.sh
```

</details>

<details>
<summary><strong>Development &amp; tests</strong></summary>

<br>

The panel has no runtime dependencies. Run the After Effects offline suites from the repository root:

```bash
node --check ae/VeloAE/js/main.js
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
After Effects cannot represent every curve natively. Spans with shape-preserving hidden knots, physics curves, or negative speeds on linked spatial properties such as Position (which AE clamps to zero) fall back to explicitly reported local sampling.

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
  <a href="docs/RELEASE_v1.3.0.md">v1.3.0 Release Notes</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases">All Releases</a>
</p>

</div>
