# Velo Installer (native macOS, BoardUI multi-host UI)

The native desktop installer for Velo software. Replaces the previous Python/Tk installer on macOS.

## Architecture

- **Native shell** (`native/VeloInstaller.swift`): native macOS `NSApplication` window (`860×600`, minimum `800×560`), native menu bar, Dock icon, native `NSOpenPanel` folder picker, `WKWebView` loading the embedded UI. Built offline with system `swiftc`.
- **Loopback backend** (`backend/server.py`): pure Python standard library HTTP server bound only to `127.0.0.1` on a random port, protected by a per-launch random token. Wraps the repository's tested `ae/installer/core.py` transaction engine.
- **Transaction hardening** (`backend/transaction_hardening.py`): adds cross-version backup restore, writes the backup manifest before moving the original panel, tracks per-step move flags so a failed move never deletes the original installation, reports `rolledBack` from actual file-hash comparison, and drains in-flight transactions on `SIGTERM` before exiting.
- **UI** (`ui/`): React + TypeScript + BoardUI components + Cult UI `RollingNumber` + Kubai Icons (`kubai-icons`). Compact single-task layout (not a dashboard): 4/8pt spacing scale, 12/8px radius system, progressive-disclosure options, inline validation, fixed-height status slot (no layout shift), full-row clickable backups, reduced-motion support, zh/en.

## Host support status (honest boundaries)

- **After Effects**: fully supported (CEP panel `com.velo.curveeditor` v1.4.0, verified SHA-256 payload, automatic backup to `Velo-backup`, automatic rollback on failure, optional `PlayerDebugMode` for CSXS 7–12). The installer never force-quits After Effects.
- **TouchDesigner**: `Velo.tox` native component is ready in this repository; one-click installer integration is planned (`inProgress`, read-only roadmap view in the app, no writes).
- **Cavalry / Blender / Cinema 4D**: on the adapter roadmap (`planned`, read-only view only, never written to).

## Build from source (macOS)

Requires macOS with Command Line Tools (`swiftc`) and Python 3 (`/usr/bin/python3` is used at runtime). Node 20+ is needed only for building the UI.

```bash
# 1. Build UI assets
cd installer_app/ui
npm ci
npm run build
cd ../..

# 2. Build app, run isolated transaction tests, and optionally install to /Applications
python3 installer_app/build_app.py --skip-frontend-build --install
# Or without --install, output is verified under installer_app/build/VeloInstaller.app
```

`build_app.py` also builds and verifies the embedded payload from `ae/VeloAE/` using `ae/installer/build_payload.py`, runs isolated tests in temporary directories (including cross-version `1.3.0` restore and mid-transaction fault-injection rollback tests), and runs `codesign --verify --deep --strict`.

Signing is ad-hoc for local use; Apple Developer notarization is not configured.

## Icon

`icon/VeloIcon.icns` and `icon/velo-icon.svg` are drawn programmatically (`icon/draw_icon.swift`, Swift CoreGraphics vector drawing): blue squircle, white rising curve with two square anchor nodes. Regenerate the icon PNGs with `swift icon/draw_icon.swift` and pack with `iconutil`.
