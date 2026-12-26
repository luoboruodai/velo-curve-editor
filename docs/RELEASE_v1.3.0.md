# Velo AE v1.3.0

[English](#english) · [中文](#中文)

---

## 中文

Velo 1.3.0 为 After Effects 带来物理曲线稀疏关键帧、更稳健的宿主写入、Clear Baked 动作与面板细节打磨。面板完全本地运行，无需联网、账户、Node.js 或 Python。

### 本次更新

- **物理曲线稀疏关键帧**：Elastic 与 Bounce 曲线可按运动中的关键转折点写入稀疏、可继续编辑的关键帧，替代密集的均匀采样，时间轴更轻、更易于重新调速。
- **时间拉伸与倒放图层**：写入关键帧时正确换算图层的时间拉伸与倒放，曲线落在预期帧上。
- **属性范围钳制**：在 After Effects 定义了属性最小值／最大值时，写入值会被钳制在合法范围内，不再写入越界数值。
- **空间切线与 Orientation 安全**：对空间切线与 Orientation（方向）属性增加写入保护，拒绝不受支持的写入并给出明确状态提示。
- **清除烘焙（Clear Baked）**：在单个可撤销的 UndoGroup 中移除选区内的烘焙关键帧，恢复为干净的手动关键帧。
- **面板细节打磨**：
  - 快捷键：<kbd>Space</kbd> 播放／暂停预览，<kbd>R</kbd> 反向曲线，<kbd>S</kbd> 平滑冗余锚点，<kbd>Cmd</kbd>／<kbd>Ctrl</kbd> + <kbd>Enter</kbd> 应用曲线（文本框输入或弹窗打开时不触发）。
  - 收紧工具栏、状态与通知的间距和交互，统一中／英／日／韩四语言文案。

### 安装

**方式一：离线一键安装器**

- **macOS**：下载 `VeloInstaller_v1.3.0_macOS.zip`，解压后打开 `VeloInstaller.app`。
- **Windows**：下载并运行 `VeloInstaller_v1.3.0_Windows.exe`。
- 安装器内嵌面板，写入前校验载荷，默认完整备份旧面板并保留本机设置与预设，失败自动回滚；不需要管理员权限，也不会自动关闭 AE。安装完成后请保存工程并重启 After Effects。
- macOS 应用采用 ad-hoc 签名（未公证），Windows 程序未做 Authenticode 签名，系统可能提示开发者身份未知。请核对下方 SHA-256，不要关闭系统全局安全防护。

**方式二：手动安装 CEP 面板**

1. 下载 `VeloAE_v1.3.0_macOS_Windows.zip`（可安装面板附件，不是 GitHub 自动生成的 *Source code* 源码包）。
2. 退出 After Effects，将解压得到的 `com.velo.curveeditor` 复制到用户 CEP 扩展目录：
   - macOS：`~/Library/Application Support/Adobe/CEP/extensions/`
   - Windows：`%APPDATA%\Adobe\CEP\extensions\`
3. 重新打开 After Effects，选择 **窗口 → 扩展 → Velo**。若未签名面板被拦截，请按包内离线指南仅为对应 CSXS 版本设置 `PlayerDebugMode`。

### 升级说明

- 从 v1.2.x 升级时，安装器会完整备份旧版 `com.velo.curveeditor`，并保留本机设置与用户预设；如需额外保险，可在升级前使用「导出曲线预设」。
- 手动覆盖安装前建议先退出 After Effects；升级后若面板仍显示旧内容，请关闭并重新打开 **窗口 → 扩展 → Velo**，或重启 AE。
- 本版本仅面向 After Effects。TouchDesigner 继续使用独立的 [v1.1.0 原生 TOX](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0)；Cavalry 与 TouchDesigner 一键安装器尚未提供。

### 验证范围

| 层级 | 结果 |
|---|---|
| AE 离线回归与打包检查 | **3020/3020 通过**（14 个 JS 套件 2561 项 + 4 个 Python 套件 459 项） |
| 安装器事务／资源／布局测试 | **36/36 通过**（核心事务 25 + 资源与布局 11） |
| TouchDesigner 离线回归 | **77/77 通过**（8 个套件） |
| 本机 macOS CEP 替换校验 | **10/10 面板文件**与发布清单逐字节一致，无 `.debug` |
| 真实 AE 宿主交互检查（macOS） | 本版本未重新在交互式宿主中复测；既有宿主实测来自 v1.2.1（AE 2026 `26.5x89`） |
| 原生安装器构建（macOS / Windows） | 由 CI 在对应平台 runner 构建并校验 |
| Windows AE 实机与原生 UI | **未认证**（不宣称已实测） |

### 附件与校验

| 附件 | 说明 | 校验文件 |
|---|---|---|
| `VeloAE_v1.3.0_macOS_Windows.zip` | 手动安装面板与双语离线指南 | `VeloAE_v1.3.0_SHA256SUMS.txt` + `*.manifest.json` |
| `VeloInstaller_v1.3.0_macOS.zip` | 原生 macOS `.app` 安装器 | `VeloInstaller_v1.3.0_macos_SHA256SUMS.txt` |
| `VeloInstaller_v1.3.0_Windows.exe` | 原生 Windows 安装器 | `VeloInstaller_v1.3.0_windows_SHA256SUMS.txt` |

完整 SHA-256 摘要列在 Release 正文与随附的 `*_SHA256SUMS.txt` 中，请以最终附件为准。

### 已知边界

- Windows 尚未在真实 After Effects 宿主中复测，跨平台 CI 与安装器 CLI 通过不等同于 Windows AE 认证。
- 其他 AE 版本、全部物理输入组合与所有窗口尺寸未逐一覆盖。
- Cavalry 与 TouchDesigner 安装器尚未开发；不要把 AE 的 CEP 面板复制到 TD 或 Cavalry 中使用。

---

## English

Velo 1.3.0 brings physics sparse keyframes, hardened After Effects writes, a Clear Baked action and refined panel craft. The panel runs entirely locally — no internet connection, account, Node.js or Python required.

### What's new

- **Physics sparse keyframes:** Elastic and Bounce curves can be written as sparse, editable keyframes placed at the motion's meaningful turning points instead of dense uniform samples, keeping timelines lighter and easier to retime.
- **Time-stretched and time-reversed layers:** keyframe writes account for layer stretch and reverse timing so curves land on the intended frames.
- **Property range clamping:** written values are clamped to a property's minimum and maximum where After Effects defines them, rather than pushing out-of-range values.
- **Spatial tangent & Orientation safety:** spatial tangents and Orientation properties are guarded against unsupported writes, with clear status feedback instead of silent or invalid edits.
- **Clear Baked:** remove baked keyframes from the selected range in a single undoable UndoGroup, returning the property to clean, hand-placed keys.
- **Refined panel craft:**
  - Keyboard shortcuts: <kbd>Space</kbd> play/pause preview, <kbd>R</kbd> reverse, <kbd>S</kbd> smooth redundant anchors, <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + <kbd>Enter</kbd> apply (ignored while typing in a text field or while a dialog is open).
  - Tighter toolbar, status and toast spacing and behavior, with consistent copy across English, 中文, 日本語 and 한국어.

### Install

**Option 1 — Offline installer**

- **macOS:** download `VeloInstaller_v1.3.0_macOS.zip`, extract it, then open `VeloInstaller.app`.
- **Windows:** download and run `VeloInstaller_v1.3.0_Windows.exe`.
- The installer embeds the panel, verifies its payload before writing, backs up the complete previous panel by default, preserves local settings and presets, and rolls back on failure. It needs no administrator access and never closes After Effects for you. Save your project and restart After Effects after installation.
- The macOS app is ad-hoc signed (not notarized) and the Windows executable is not Authenticode-signed, so your OS may show an unidentified-developer prompt. Verify the SHA-256 below rather than disabling global security protections.

**Option 2 — Manual CEP copy**

1. Download `VeloAE_v1.3.0_macOS_Windows.zip` (the installable panel attachment, not GitHub's automatic *Source code* archive).
2. Quit After Effects, then copy `com.velo.curveeditor` from the extracted archive into your user CEP extensions folder:
   - macOS: `~/Library/Application Support/Adobe/CEP/extensions/`
   - Windows: `%APPDATA%\Adobe\CEP\extensions\`
3. Reopen After Effects and choose **Window → Extensions → Velo**. If unsigned CEP panels are blocked, follow the bundled offline guide to set `PlayerDebugMode` for your CSXS version only.

### Upgrade notes

- Upgrading from v1.2.x with the installer backs up the complete previous `com.velo.curveeditor` folder and keeps local settings and user presets. For extra safety, use **Export presets** before upgrading.
- Quit After Effects before a manual overwrite. If the panel still shows old content after upgrading, close and reopen **Window → Extensions → Velo**, or restart After Effects.
- This release targets After Effects only. TouchDesigner continues to use its separate [v1.1.0 native TOX](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0); Cavalry and TouchDesigner one-click installers are not included.

### Verification

| Layer | Result |
|---|---|
| AE offline regression & package checks | **3020/3020 pass** (2561 JS assertions in 14 suites + 459 Python checks in 4 suites) |
| Installer transaction / resource / layout tests | **36/36 pass** (25 core + 11 assets) |
| TouchDesigner offline regressions | **77/77 pass** (8 suites) |
| Local macOS CEP replacement check | **10/10 panel files** match the release manifest byte-for-byte, no `.debug` |
| Real After Effects host checks (macOS) | Not re-run in an interactive host for this release; prior host coverage is from v1.2.1 on After Effects 2026 (`26.5x89`) |
| Native installer builds (macOS / Windows) | Built and validated by CI on platform-native runners |
| Windows After Effects host & native UI | **Not certified** (not claimed) |

### Attachments & checksums

| Attachment | Description | Checksum file |
|---|---|---|
| `VeloAE_v1.3.0_macOS_Windows.zip` | Manual-install panel and bilingual offline guides | `VeloAE_v1.3.0_SHA256SUMS.txt` + `*.manifest.json` |
| `VeloInstaller_v1.3.0_macOS.zip` | Native macOS `.app` installer | `VeloInstaller_v1.3.0_macos_SHA256SUMS.txt` |
| `VeloInstaller_v1.3.0_Windows.exe` | Native Windows installer | `VeloInstaller_v1.3.0_windows_SHA256SUMS.txt` |

Full SHA-256 digests are listed in the release notes and the attached `*_SHA256SUMS.txt` files; treat the final attachments as authoritative.

### Known boundaries

- Windows has not been re-tested inside a real After Effects host; cross-platform CI and installer CLI passes do not constitute Windows AE certification.
- Other AE versions, every physical input combination and all window sizes are not exhaustively covered.
- Cavalry and TouchDesigner installers are not available; do not copy the After Effects CEP panel into TD or Cavalry.
