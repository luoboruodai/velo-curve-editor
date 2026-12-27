# Velo AE v1.4.0

[English](#english) · [中文](#中文)

---

## 中文

Velo 1.4.0 为 After Effects 带来四种缓动模式与一等 Overshoot 曲线、真正的 In-Out 稀疏物理关键帧、Position／Scale／Anchor Point／Color 的原生多维 Bezier 写入，以及带单步撤销的实时预览与全面无障碍打磨。面板完全本地运行，无需联网、账户、Node.js 或 Python。

### 本次更新

- **四种缓动模式**：新增 Linear、Attack、Return、Yoyo 四种缓动模式，用于控制曲线在关键帧之间的行进方式。
- **Overshoot 曲线**：Overshoot（过冲）升级为与 Bezier、Elastic、Bounce 并列的一等曲线模型。
- **真正的 In-Out 稀疏物理关键帧**：In-Out 的 Elastic 与 Bounce 曲线写入真正的 In-Out 稀疏关键帧，不再退化为 Out；跨度不足两帧或无法规划时仍按既有规则回退为采样关键帧。
- **幂等重复应用与准确速度**：对同一选区重复应用曲线结果幂等，不再累积重复关键帧或产生偏移；多段与多属性写入的关键帧速度保持准确。
- **原生多维 Bezier 写入**：Position、Scale、Anchor Point 与 Color 直接写入原生关键帧与 Temporal Ease，单段曲线不再被密集烘焙为 25 个关键帧，并完整保留向上过冲。
- **实时预览与面板无障碍**：
  - 编辑曲线时实时预览到选中关键帧，单步撤销即可还原；宿主调用期间显示明确的加载状态。
  - 全部主题预设满足 WCAG AA 对比度；窄面板布局不再截断控件；交互控件补齐键盘与屏幕阅读器语义。

### 安装

**方式一：离线一键安装器**

- **macOS**：下载 `VeloInstaller_v1.4.0_macOS.zip`，解压后打开 `VeloInstaller.app`。
- **Windows**：下载并运行 `VeloInstaller_v1.4.0_Windows.exe`。
- 安装器内嵌面板，写入前校验载荷，默认完整备份旧面板并保留本机设置与预设，失败自动回滚；不需要管理员权限，也不会自动关闭 AE。安装完成后请保存工程并重启 After Effects。
- macOS 应用采用 ad-hoc 签名（未公证），Windows 程序未做 Authenticode 签名，系统可能提示开发者身份未知。请核对下方 SHA-256，不要关闭系统全局安全防护。

**方式二：手动安装 CEP 面板**

1. 下载 `VeloAE_v1.4.0_macOS_Windows.zip`（可安装面板附件，不是 GitHub 自动生成的 *Source code* 源码包）。
2. 退出 After Effects，将解压得到的 `com.velo.curveeditor` 复制到用户 CEP 扩展目录：
   - macOS：`~/Library/Application Support/Adobe/CEP/extensions/`
   - Windows：`%APPDATA%\Adobe\CEP\extensions\`
3. 重新打开 After Effects，选择 **窗口 → 扩展 → Velo**。若未签名面板被拦截，请按包内离线指南仅为对应 CSXS 版本设置 `PlayerDebugMode`。

### 升级说明

- 从 v1.2.x／v1.3.x 升级时，安装器会完整备份旧版 `com.velo.curveeditor`，并保留本机设置与用户预设；如需额外保险，可在升级前使用「导出曲线预设」。
- 手动覆盖安装前建议先退出 After Effects；升级后若面板仍显示旧内容，请关闭并重新打开 **窗口 → 扩展 → Velo**，或重启 AE。
- 本版本仅面向 After Effects。TouchDesigner 继续使用独立的 [v1.1.0 原生 TOX](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0)；Cavalry 与 TouchDesigner 一键安装器尚未提供。

### 验证范围

| 层级 | 结果 |
|---|---|
| AE 离线回归与打包检查 | **3,586** 项（15 个 JS 套件 3,107 + 4 个 Python 套件 479，含 TouchDesigner 数值对齐 32/32 与多版本打包校验） |
| 安装器事务／资源／布局测试 | **37/37**（`test_core` 25 + `test_assets` 12） |
| TouchDesigner 离线回归 | **77/77**（8 个套件） |
| 本机 macOS CEP 替换校验 | **10/10** 面板文件逐字节一致（`1.3.0` → `1.4.0`，旧版已备份） |
| 真实 AE 宿主交互检查（macOS） | **38/38**（After Effects 2026 `26.5.4x3`，加载本机已安装的 `1.4.0` `hostscript.jsx` 实测） |
| 原生安装器构建（macOS / Windows） | 由 CI 在对应平台 runner 构建并校验 |
| Windows AE 实机与原生 UI | **未认证**（不宣称已实测） |

### 附件与校验

| 附件 | 说明 | 校验文件 |
|---|---|---|
| `VeloAE_v1.4.0_macOS_Windows.zip` | 手动安装面板与双语离线指南 | `VeloAE_v1.4.0_SHA256SUMS.txt` + `*.manifest.json` |
| `VeloInstaller_v1.4.0_macOS.zip` | 原生 macOS `.app` 安装器 | `VeloInstaller_v1.4.0_macos_SHA256SUMS.txt` |
| `VeloInstaller_v1.4.0_Windows.exe` | 原生 Windows 安装器 | `VeloInstaller_v1.4.0_windows_SHA256SUMS.txt` |

完整 SHA-256 摘要列在 Release 正文与随附的 `*_SHA256SUMS.txt` 中，请以最终附件为准。

### 已知边界

- Windows 尚未在真实 After Effects 宿主中复测，跨平台 CI 与安装器 CLI 通过不等同于 Windows AE 认证。
- 其他 AE 版本、全部物理输入组合与所有窗口尺寸未逐一覆盖。
- 保形隐藏节点、共享空间属性（如 Position）的负速度区段，以及跨度不足两帧或无法规划的物理曲线段，仍按明确标注的局部采样写入。
- Cavalry 与 TouchDesigner 安装器尚未开发；不要把 AE 的 CEP 面板复制到 TD 或 Cavalry 中使用。

---

## English

Velo 1.4.0 brings four easing modes and first-class Overshoot curves, true In-Out sparse physics keyframes, native multi-dimensional Bezier writes on Position, Scale, Anchor Point and Color, and live preview with single-step undo alongside an accessibility pass across the whole panel. The panel runs entirely locally — no internet connection, account, Node.js or Python required.

### What's new

- **Four easing modes:** Linear, Attack, Return and Yoyo modes shape how a curve travels between keyframes.
- **Overshoot curves:** Overshoot joins Bezier, Elastic and Bounce as a first-class curve model.
- **True In-Out sparse physics:** In-Out Elastic and Bounce curves write genuine In-Out sparse keyframes instead of degrading to Out. Spans shorter than two frames, or plans that cannot be built, still fall back to sampled keys as before.
- **Idempotent re-apply and accurate speeds:** re-applying a curve to the same selection is idempotent — no duplicate keys or drift — and multi-span and multi-property writes keep their keyframe speeds correct.
- **Native multi-dimensional Bezier:** Position, Scale, Anchor Point and Color curves write native keyframes and Temporal Ease instead of baking a single segment into 25 dense keys, with upward overshoot preserved.
- **Live preview and panel accessibility:**
  - Preview curve edits live on the selected keyframes with single-step undo, and clear loading states while After Effects responds.
  - WCAG AA contrast across all theme presets, a narrow-panel layout that does not truncate controls, and keyboard and screen-reader semantics on interactive controls.

### Install

**Option 1 — Offline installer**

- **macOS:** download `VeloInstaller_v1.4.0_macOS.zip`, extract it, then open `VeloInstaller.app`.
- **Windows:** download and run `VeloInstaller_v1.4.0_Windows.exe`.
- The installer embeds the panel, verifies its payload before writing, backs up the complete previous panel by default, preserves local settings and presets, and rolls back on failure. It needs no administrator access and never closes After Effects for you. Save your project and restart After Effects after installation.
- The macOS app is ad-hoc signed (not notarized) and the Windows executable is not Authenticode-signed, so your OS may show an unidentified-developer prompt. Verify the SHA-256 below rather than disabling global security protections.

**Option 2 — Manual CEP copy**

1. Download `VeloAE_v1.4.0_macOS_Windows.zip` (the installable panel attachment, not GitHub's automatic *Source code* archive).
2. Quit After Effects, then copy `com.velo.curveeditor` from the extracted archive into your user CEP extensions folder:
   - macOS: `~/Library/Application Support/Adobe/CEP/extensions/`
   - Windows: `%APPDATA%\Adobe\CEP\extensions\`
3. Reopen After Effects and choose **Window → Extensions → Velo**. If unsigned CEP panels are blocked, follow the bundled offline guide to set `PlayerDebugMode` for your CSXS version only.

### Upgrade notes

- Upgrading from v1.2.x or v1.3.x with the installer backs up the complete previous `com.velo.curveeditor` folder and keeps local settings and user presets. For extra safety, use **Export presets** before upgrading.
- Quit After Effects before a manual overwrite. If the panel still shows old content after upgrading, close and reopen **Window → Extensions → Velo**, or restart After Effects.
- This release targets After Effects only. TouchDesigner continues to use its separate [v1.1.0 native TOX](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0); Cavalry and TouchDesigner one-click installers are not included.

### Verification

| Layer | Result |
|---|---|
| AE offline regression & package checks | **3,586** (15 JS suites = 3,107 + 4 Python suites = 479, incl. TouchDesigner numeric parity 32/32 and multi-version packaging checks) |
| Installer transaction / resource / layout tests | **37/37** (`test_core` 25 + `test_assets` 12) |
| TouchDesigner offline regressions | **77/77** (8 suites) |
| Local macOS CEP replacement check | **10/10** panel files byte-identical (`1.3.0` → `1.4.0`, previous build backed up) |
| Real After Effects host checks (macOS) | **38/38** on After Effects 2026 (`26.5.4x3`) running the locally installed `1.4.0` `hostscript.jsx` |
| Native installer builds (macOS / Windows) | Built and validated by CI on platform-native runners |
| Windows After Effects host & native UI | **Not certified** (not claimed) |

### Attachments & checksums

| Attachment | Description | Checksum file |
|---|---|---|
| `VeloAE_v1.4.0_macOS_Windows.zip` | Manual-install panel and bilingual offline guides | `VeloAE_v1.4.0_SHA256SUMS.txt` + `*.manifest.json` |
| `VeloInstaller_v1.4.0_macOS.zip` | Native macOS `.app` installer | `VeloInstaller_v1.4.0_macos_SHA256SUMS.txt` |
| `VeloInstaller_v1.4.0_Windows.exe` | Native Windows installer | `VeloInstaller_v1.4.0_windows_SHA256SUMS.txt` |

Full SHA-256 digests are listed in the release notes and the attached `*_SHA256SUMS.txt` files; treat the final attachments as authoritative.

### Known boundaries

- Windows has not been re-tested inside a real After Effects host; cross-platform CI and installer CLI passes do not constitute Windows AE certification.
- Other AE versions, every physical input combination and all window sizes are not exhaustively covered.
- Spans with shape-preserving hidden knots, negative speeds on shared spatial properties such as Position, and physics spans under two frames or without a valid sparse plan still use explicitly reported local sampling.
- Cavalry and TouchDesigner installers are not available; do not copy the After Effects CEP panel into TD or Cavalry.
