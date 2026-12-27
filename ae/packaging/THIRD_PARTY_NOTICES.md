# Third-party notices

## Adobe CEP bridge

The panel includes an unmodified local copy of the Adobe CEP bridge (`CSInterface.js` v12.0.0, Copyright 2020 Adobe Systems Incorporated), stored in the source repository at `ae/VeloAE/js/CSInterface.js` and packaged in the extension as `com.velo.curveeditor/js/CSInterface.js`. The original Adobe copyright and license notices are preserved at the top of that file; refer to those notices for the bridge's terms.

The bridge is bundled locally so Velo does not depend on another extension or a remote script at runtime.

## Panel runtime resources

All other files in `com.velo.curveeditor` — the manifest, HTML, CSS, curve model, physics planner, localization tables, theme helper, panel controller and ExtendScript host script — are first-party readable source files. No third-party web framework, remote font, online service, Node.js runtime or Python runtime is bundled with or required by the After Effects panel itself; the CSXS/CEF host runtime is provided by Adobe After Effects.

## Optional offline installer

The standalone macOS (`VeloInstaller.app`) and Windows (`VeloInstaller.exe`) installers are built from first-party Python standard-library code (`tkinter` UI) and packaged with PyInstaller (`ae/installer/requirements-build.txt`). Those installer binaries embed a frozen Python runtime, Tcl/Tk libraries and the PyInstaller bootloader solely to run the installer offline; none of that runtime is copied into or required by the installed CEP panel. Python, Tcl/Tk and PyInstaller remain under their respective upstream licenses (PSF License, Tcl/Tk BSD-style license, and GPLv2-or-later with the PyInstaller bootloader exception).

## Repository artwork and excluded files

The `docs/assets/velo-banner.svg` and `docs/assets/velo-features.svg` files in the source repository are original vector illustrations, not screenshots of an After Effects project or recordings of user data.

Verification scripts, test suites, private projects, logs and local debugging configuration are not part of this distribution.
