# Changelog

## [1.4.0] - 2026-12-27

### Added

- **Four easing modes (AE):** Linear, Attack, Return and Yoyo modes shape how a curve travels between keyframes.
- **Overshoot curve model (AE):** Overshoot joins Bezier, Elastic and Bounce as a first-class curve model.
- **Live preview with single-step undo (AE):** preview curve edits directly on the selected keyframes and revert the preview in one undo step, with explicit loading states while After Effects responds.
- **四种缓动模式（AE）：** 新增 Linear、Attack、Return、Yoyo 四种缓动模式。
- **Overshoot 曲线模型（AE）：** Overshoot（过冲）升级为与 Bezier、Elastic、Bounce 并列的一等曲线模型。
- **实时预览与单步撤销（AE）：** 编辑曲线时实时预览到选中关键帧，一次撤销即可还原；After Effects 响应期间显示明确的加载状态。

### Changed

- **Native multi-dimensional Bezier (AE):** Position, Scale, Anchor Point and Color curves write native keyframes and Temporal Ease instead of baking a single segment into 25 dense keys, with upward overshoot preserved.
- **Accessibility and narrow-panel layout (AE):** all theme presets meet WCAG AA contrast, narrow panels lay out controls without truncation, and interactive controls expose keyboard and screen-reader semantics.
- **原生多维 Bezier（AE）：** Position、Scale、Anchor Point 与 Color 直接写入原生关键帧与 Temporal Ease，单段不再烘焙为 25 个密集关键帧，并保留向上过冲。
- **无障碍与窄面板布局（AE）：** 全部主题预设满足 WCAG AA 对比度，窄面板下控件不再截断，交互控件补齐键盘与屏幕阅读器语义。

### Fixed

- **True In-Out sparse physics (AE):** In-Out Elastic and Bounce curves write genuine In-Out sparse keyframes instead of degrading to Out.
- **Idempotent re-apply (AE):** re-applying a curve to the same selection no longer accumulates duplicate keys or drifts.
- **Multi-span and multi-property speeds (AE):** written keyframe speeds stay correct across multiple spans and multiple properties.
- **Preview revert on After Effects 2026 (AE):** `revertPreview()` now uses Edit > Undo (`app.executeCommand(16)`) instead of `app.undo()`, which does not exist in After Effects 2026 ExtendScript.
- **Yoyo end value (AE):** Yoyo plans and dense-bake fallbacks declare `endValue: 0`, so the end key returns to the start value instead of staying at the target.
- **True Linear interpolation (AE):** Linear mode writes genuine `LINEAR` keyframes instead of a zero-speed, 0.1%-influence Bezier approximation.
- **Multi-segment payload validation (AE):** malformed `segments` payloads are rejected with a clear bilingual error instead of throwing inside After Effects.
- **Python 3.9 compatibility (installer & tools):** LF-only writes use `Path.open(..., newline='\n')`, which works on macOS system Python 3.9.
- **真正的 In-Out 稀疏物理（AE）：** In-Out 的 Elastic 与 Bounce 曲线写入真正的 In-Out 稀疏关键帧，不再退化为 Out。
- **重复应用幂等（AE）：** 对同一选区重复应用曲线不再累积重复关键帧或产生偏移。
- **多段与多属性速度（AE）：** 多段与多属性写入的关键帧速度保持准确。
- **AE 2026 预览还原（AE）：** `revertPreview()` 改用「编辑 > 撤销」（`app.executeCommand(16)`），修复 AE 2026 ExtendScript 无 `app.undo()` 导致的报错。
- **Yoyo 终值（AE）：** Yoyo 稀疏计划与密集烘焙回退显式声明 `endValue: 0`，终点关键帧正确回到起始值。
- **真正的 Linear 插值（AE）：** Linear 模式写入原生 `LINEAR` 关键帧，不再以 0 速度／0.1% 影响的贝塞尔近似。
- **多段载荷校验（AE）：** 非法 `segments` 载荷返回明确的中英双语错误，不再在 AE 内部抛异常。
- **Python 3.9 兼容（安装器与工具）：** LF 写出改用 `Path.open(..., newline='\n')`，兼容 macOS 自带 Python 3.9。

### Verification

- AE offline & package checks: **3,585** (15 JS suites = 3,106 + 4 Python suites = 479)
- Installer transaction / resource / layout tests: **37/37**
- TouchDesigner offline regressions: **77/77** (8 suites)
- Local macOS CEP replacement check: **10/10** panel files byte-identical
- Real After Effects host checks (macOS): **38/38** on After Effects 2026 (`26.5.4x3`)
- Windows After Effects host validation: not claimed

## [1.3.0] - 2026-12-27

### Added

- **Physics sparse keyframes (AE):** Elastic and Bounce curves can be written to After Effects as sparse, editable keyframes placed at meaningful turning points of the motion instead of dense uniform samples, keeping timelines lighter and easier to retime.
- **Clear Baked (AE):** a dedicated action removes baked keyframes from the selected range in a single undoable UndoGroup, returning the property to clean, hand-placed keys.
- **Keyboard shortcuts (AE panel):** <kbd>Space</kbd> toggles curve preview, <kbd>R</kbd> reverses the curve, <kbd>S</kbd> smooths redundant anchors, and <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + <kbd>Enter</kbd> applies the curve to the selected keyframes. Shortcuts are ignored while typing in a text field or while a dialog is open.
- **物理曲线稀疏关键帧（AE）：** Elastic 与 Bounce 曲线可按运动中的关键转折点写入稀疏、可继续编辑的关键帧，替代密集的均匀采样，时间轴更轻、更易于重新调速。
- **清除烘焙（AE）：** 新增 Clear Baked 动作，在单个可撤销的 UndoGroup 中移除选区内的烘焙关键帧，恢复为干净的手动关键帧。
- **面板快捷键（AE）：** <kbd>Space</kbd> 播放／暂停预览，<kbd>R</kbd> 反向曲线，<kbd>S</kbd> 平滑冗余锚点，<kbd>Cmd</kbd>／<kbd>Ctrl</kbd> + <kbd>Enter</kbd> 应用曲线；文本框输入或弹窗打开时不触发。

### Changed

- **Refined panel craft:** tightened toolbar, status and toast spacing and behavior, clarified control states, and aligned copy across English, 中文, 日本語 and 한국어.
- **Public documentation:** redesigned the bilingual repository landing pages, hero banner and feature overview for v1.3.0.
- **面板细节打磨：** 收紧工具栏、状态与通知的间距和交互，明确控件状态，并统一中／英／日／韩四语言文案。
- **公开文档：** 重新设计双语仓库首页、顶部品牌图与功能概览。

### Fixed

- **Time-stretched and time-reversed layers (AE):** keyframe writes now account for layer stretch and reverse timing so curves land on the intended frames.
- **Property range clamping (AE):** written values are clamped to a property's minimum and maximum where After Effects defines them, instead of pushing out-of-range values.
- **Spatial tangent & Orientation safety (AE):** guarded spatial tangents and Orientation properties against unsupported writes, with clear status feedback rather than silent or invalid edits.
- **时间拉伸与倒放图层（AE）：** 写入关键帧时正确换算图层拉伸与倒放时间，曲线落在预期帧上。
- **属性范围钳制（AE）：** 在 AE 定义了属性上下限时将写入值钳制在合法范围内，不再写入越界数值。
- **空间切线与 Orientation 安全（AE）：** 对空间切线与 Orientation（方向）属性增加写入保护，拒绝不受支持的写入并给出明确状态提示。
- **Installer privacy scan (macOS CI):** the archive scanner no longer flags CPython's own bundled runtime strings (such as the `ntpath` doctest `C:/Users/Barney` or toolchain `/private/tmp` build flags) inside `base_library.zip` and `Contents/Frameworks`, while keeping full checks on all first-party payload files, member names, credentials and workstation paths.
- **安装器隐私扫描（macOS CI）：** 归档扫描不再把打包运行时自带的 CPython 字符串（如 `ntpath` doctest 中的 `C:/Users/Barney`、工具链 `/private/tmp` 构建参数）误判为泄露；第一方面板文件、成员路径、凭据与本机路径检查保持完整。

### Verification

- AE offline & package checks: 3020/3020 pass (2561 JS assertions across 14 suites + 459 Python checks across 4 suites)
- Installer transaction / resource / layout tests: 36/36 pass (25 core + 11 assets)
- TouchDesigner offline regressions: 77/77 pass (8 suites)
- Local macOS CEP install: replaced from the release ZIP, 10/10 panel files verified byte-for-byte against `VeloAE_v1.3.0_macOS_Windows.manifest.json`
- Real After Effects host checks (macOS): not re-run in an interactive host for this release; prior host coverage is from v1.2.1 on After Effects 2026 (`26.5x89`)
- Windows After Effects host validation: not claimed

## [1.2.1] - 2026-11-06

### English

- Added a separate **Read** action for selected AE keyframes, restoring times, values and native tangents without replacing the editor during a read-only inspection.
- Multi-anchor Bezier now writes native keyframes and Temporal Ease for scalars and compatible arrays, replacing redundant selected anchors rather than baking the whole curve. Shape-preserving hidden knots and linked spatial negative speeds use explicitly reported local sampling fallbacks.
- Added the offline Velo installer for AE on macOS and Windows, with embedded payload verification, complete backups, rollback on failure and restore support. Platform version metadata is synchronized, compact backup details use a height-adaptive, scrollable layout, and the Windows ICO uses validated directory entries and complete PNG frames. Cavalry and TouchDesigner installers remain future work.
- Added 1,015 AE offline checks, 69 TD checks and installer-specific tests. Real macOS / AE 2026 validation covers 11 native-curve cases. Windows native build and CLI validation are separate from a Windows AE host test.

### 中文

- 新增独立“读取曲线”动作，读取 AE 选中关键帧的时间、数值和原生切线；“检查目标”继续只检查选区，不覆盖编辑器。
- 多点位 Bezier 为标量和兼容数组写入原生关键帧及 Temporal Ease，并替换选区内的冗余锚点，不再默认把整段曲线烘焙成采样点。保形隐藏节点与共享空间属性的负速度使用明确标注的局部采样回退。
- 新增 macOS／Windows 的 AE 离线安装器，内嵌载荷校验、完整备份、失败回滚与恢复；同步平台版本信息，以简短备份提示和自适应滚动布局保持操作可达，并校验 Windows ICO 目录项及完整 PNG 帧。Cavalry 与 TouchDesigner 安装器仍是后续工作。
- 新增 1,015 项 AE 离线检查、69 项 TD 检查及安装器专项测试；macOS / AE 2026 完成 11 组原生曲线实测。Windows 原生构建与 CLI 验证不等同于 Windows AE 宿主实测。

## [1.2.0] - 2026-11-06

### English

- Added the local AE CEP curve editor with Bezier, Elastic and Bounce, true speed derivatives, multi-point shape-preserving editing and adaptive smoothing.
- Added scalar native Temporal Ease, sampled multi-property application, EaseCopy, full preset import/export, themes and four interface languages.
- Native save/cancel uses the system file dialog. Invalid preset files leave existing configurations untouched; clipboard permission failures reach the existing fallbacks.
- The native tab remains plain `Velo`; compact status and separate notifications do not rewrite the macOS title bar.
- Segment state-key caching removes repeated serialization while preserving correct invalidation. Package builds are deterministic, validated and documented in `docs/RELEASE_v1.2.0.md`.
- Real validation uses macOS / After Effects 2026 (`26.5x89`) and isolated data. Windows receives static and package checks, not a Windows AE host certification.
- TouchDesigner remains at v1.1.0; this AE release does not replace its TOX or history. A one-click cross-host installer is not included.

### 中文

- 新增本地 AE CEP 曲线编辑器，支持 Bezier、Elastic、Bounce、真实速度导数、多段保形编辑与自适应平滑。
- 支持标量原生 Temporal Ease、多属性采样应用、EaseCopy、完整预设导入导出、主题与四语言界面。
- 原生保存／取消使用系统文件窗口；非法预设文件不修改现有配置，剪贴板权限被拒绝时进入既有回退。
- 原生标签保持纯 `Velo`，紧凑状态与独立通知不改写 macOS 标题栏。
- 分段状态键缓存减少重复序列化并保持正确失效。构建可重复、经过校验，详见 `docs/RELEASE_v1.2.0.md`。
- 在 macOS / After Effects 2026（`26.5x89`）使用隔离数据实测；Windows 仅做静态与打包检查，不宣称 Windows AE 宿主认证。
- TouchDesigner 保持 v1.1.0，本 AE 版本不替换其 TOX 或历史，也不包含跨宿主一键安装器。


## [1.1.0] - 2026-10-21

### English

- Added **Settings → Graph → 写入关键帧** for opt-in native animation authoring.
- Exports the current curve to a uniquely named `velo_animation[_NN]` Animation COMP without overwriting existing animation nodes.
- Writes one `fade` channel with 258 `linear()` keys at frames 0–257, including both endpoints.
- Preserves the live output contract: one `fade` channel, 257 samples and endpoints `0 → 1`.
- Added offline export regressions and native TouchDesigner verification of the settings action, Animation COMP, channel and editable `keys` table.
- Added bilingual release documentation and a compact architecture / troubleshooting handoff for future maintainers.
- 69 offline regressions pass. Windows receives the same native TOX but remains runtime-unverified in this environment.

### 中文

- 新增 **设置 → 图形 → 写入关键帧**，按需创建原生动画数据。
- 将当前曲线导出为唯一命名的 `velo_animation[_NN]` Animation COMP，不覆盖已有动画节点。
- 写入一个 `fade` 通道，包含 0–257 帧共 258 个 `linear()` 关键帧（含首尾）。
- 保持实时输出契约：单通道 `fade`、257 样本、首尾 `0 → 1`。
- 新增离线导出回归，并在原生 TD 中验证设置按钮、Animation COMP、通道和可编辑 `keys` 表。
- 新增双语发布文档，以及面向后续维护者的精简架构与堵点交接。
- 69 项离线回归通过。Windows 提供同一原生 TOX，但本环境仍未进行运行实测。

## [1.0.0] - 2026-10-21

### English

First public release of Velo, a native TouchDesigner curve editor.

- Bezier, Elastic and Bounce curve models with multi-keyframe editing and synchronized speed visualization.
- Flexible monotonic-safe Bezier handles, fit-view support and a 257-sample `fade` CHOP output.
- Built-in and user presets with ordering, deletion and import/export.
- EaseCopy with range copy, integer-multiple paste, ease/value separation, passthrough preservation and buffer clearing.
- Adaptive themes, white handles and knobs, translucent view tools and redesigned settings/captions.
- 67 offline regressions, deterministic repeated builds and native macOS TouchDesigner verification.
- One native TOX package for macOS and Windows. Windows runtime verification is not claimed.

### 中文

Velo 首个公开发布版本，一款原生 TouchDesigner 曲线编辑器。

- Bezier、Elastic、Bounce 三类曲线，多关键帧编辑与同步速度显示。
- 保持时间正向的自由拉杆、视口适配，以及 257 样本的 `fade` CHOP 输出。
- 内置和用户预设，支持排序、删除与导入导出。
- EaseCopy 支持范围复制、整数倍粘贴、缓动／数值分离、保留直通及清空。
- 自适应主题、白色拉杆旋钮、半透明工具条与重新协调的设置页。
- 67 项离线回归、重复一致构建及 macOS 原生 TD 验证。
- 同一原生 TOX 同时提供 macOS 与 Windows；不宣称 Windows 已实测。
