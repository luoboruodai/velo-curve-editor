# Changelog

## [Unreleased]

Unreleased working-tree changes on branch `feat/installer-ui-redesign`, based on released `v1.4.0` (`main` at `567f852`). Nothing in this section is committed, tagged or released yet; the AE manifest and host engine remain `1.4.0` and TouchDesigner remains `1.1.0`. Historical release sections below are unchanged.

本节记录 `feat/installer-ui-redesign` 分支上基于已发布 `v1.4.0`（`main` 提交 `567f852`）的未提交工作区改动；尚未提交、打标签或发版，AE manifest 与宿主引擎版本仍为 `1.4.0`，TouchDesigner 仍为 `1.1.0`。下方历史发布记录保持不变。

### Added

- **Panel regression script (`ae/tools/test_panel_ui_fixes.js`):** a new offline VM/canvas-stub regression script is being added in the working tree alongside the panel fixes (present at 85 passing checks when last measured during this documentation sync; check count may still grow before commit). It covers plot/handle clipping, wheel-mode endpoint-only anchors and hit-test guards, physics handle clamping and grab-offset stability, Bezier-only button disablement and normalization across entry points, the overshoot visibility matrix, and toast-only status updates with missing header-status DOM nodes.
- **面板回归测试脚本（`ae/tools/test_panel_ui_fixes.js`）：** 工作区中随面板修复同步新增离线 VM／Canvas 桩测试脚本（本次文档同步最后实测时为 85 项通过，提交前数量仍可能继续增加），覆盖画布与手柄裁剪、非标准缓动只画真实端点锚点与命中保护、物理手柄钳制与抓取偏移稳定性、Bezier 专属按钮禁用与多入口归一化、超调显隐矩阵，以及缺少顶部状态节点时的纯通知状态反馈。

### Changed

- **Installer bilingual copy audit (`TEXT` zh/en):** shortened labels and actionable messages (`CSXS 版本` / `CSXS version`, `备份位置：` / `Backup saved to:`, `选择其他备份` / `Choose another backup`, `未安装` / `Not installed`, `·`-separated status and error phrases). Restore confirmation matches the backup checkbox (`confirmRestoreKeep` promises backing up the current panel only when enabled; `confirmRestore` otherwise). Backup naming, bounded labels and the install/backup/rollback/restore logic in `core.py` are unchanged.
- **安装器中英文案审计（`TEXT`）：** 精简标签并改为可执行提示（`CSXS 版本` / `CSXS version`、`备份位置：` / `Backup saved to:`、`选择其他备份` / `Choose another backup`、`未安装` / `Not installed` 及 `·` 分隔的状态与错误短语）。恢复确认文案与备份勾选框一致（仅勾选时 `confirmRestoreKeep` 才承诺先备份当前面板，否则用 `confirmRestore`）。备份命名、有界标签以及 `core.py` 的安装／备份／回滚／恢复逻辑未改动。
- **Application icon refresh (`ae/installer/icons.py` and `ae/installer/assets/`):** regenerated squircle-ground icons with an amber easing curve, off-white start keyframe and mint end keyframe, using per-size optical specs (small sizes thicken strokes, omit tangent handles and snap anchors to pixels). Refreshes `icon16.png`–`icon1024.png`, `icon32.ppm`, `Velo.iconset/*` (10 files), `Velo.ico` (7 PNG-compressed sizes, 16–256 px), macOS `Velo.icns` and `assets/manifest.json` byte/SHA-256 entries.
- **应用图标刷新（`ae/installer/icons.py` 与 `ae/installer/assets/`）：** 重新生成圆角连续曲率底形、琥珀缓动曲线、起始白点与终点薄荷绿点的图标，按尺寸设置光学参数（小尺寸加粗笔画、省略切线手柄并将锚点对齐像素）。同步更新 `icon16.png`–`icon1024.png`、`icon32.ppm`、`Velo.iconset/*`（10 个文件）、`Velo.ico`（7 个 PNG 压缩尺寸，16–256px）、macOS `Velo.icns` 以及 `assets/manifest.json` 的字节数／SHA-256 条目。
- **Installer package status and local-only preview:** installer backup/rollback semantics, offline guides and packaging contracts are unchanged. A local browser-based visual comparison mock-up used during design exploration is gitignored and excluded from the public repository and release packages; external reference-product or design-kit names are not part of this release.
- **安装器范围与本地预览边界：** 安装器备份／回滚语义、离线指南与打包契约保持不变。设计探索阶段使用的本地网页视觉对照稿已被 gitignore 忽略，不进入公开仓库与发布包；公开文档不记录外部参考产品或设计套件名称。
- **Header status pill removed; visible status unified on toast (AE):** `#status` is now an `.sr-only` element (`role="status"`, `aria-live="polite"`) for assistive-technology announcements instead of a visible "● 就绪" pill beside the Bezier button. All visible status, warning and error feedback is carried by `#statusToast` (status dot, message, close button; `role="alert"` on error; ~4.5 s auto-dismiss with hover/focus pause, Escape, manual close, replacement and reduced motion). Status updates also tolerate missing header-status or toast child nodes. Native tab text remains `Velo` and never rewrites the macOS title bar.
- **去掉顶部常驻状态胶囊，可见提示统一走通知（AE）：** `#status` 改为 `.sr-only` 无障碍 live region（保留 `role="status"`、`aria-live="polite"`），不再在 Bezier 按钮旁显示常驻「● 就绪」胶囊；所有可见状态、提醒与错误统一由 `#statusToast` 承载（状态点、消息与关闭按钮，错误时 `role="alert"`，约 4.5 秒自动退出，悬停／聚焦暂停，支持 Escape、手动关闭、消息替换与减少动效）。缺少顶部状态或通知子节点时状态更新也不抛错。原生标签仍为纯 `Velo`，不改写 macOS 标题栏。
- **Bezier-only product contract for Attack / Return / Yoyo (急袭／回弹／往返 仅适用 Bezier，AE):** these three modes produce their own AE keyframe plans (`curve-model.js` `fallbackEasePlan()` / physics planner) that define the curve shape instead of modulating Elastic/Bounce physics parameters, so they are restricted to the `bezier` curve family. Under Elastic or Bounce the three buttons are `disabled` (`aria-disabled="true"`, localized four-language tooltip, legible `subtle-color` styling at full opacity) and click handlers reject them, while `standard` and `linear` stay enabled in every family. `normalizeFamilyEaseMode()` inside `updateControls()` normalizes any disallowed `ease_mode` to `standard` on every state entry path (mode switch, preset load, JSON paste, host curve readback, point insertion, drag-cancel restore, reverse, reset, etc.). Enforcement lives in panel controller `main.js`; `model.normalize()` and model plan helpers remain family-generic.
- **急袭／回弹／往返仅适用 Bezier 的产品契约（AE）：** 三种模式各自生成独立的 AE 关键帧计划（`curve-model.js` `fallbackEasePlan()`／物理规划器），直接定义曲线形态而非调制 Elastic/Bounce 物理参数，因此限定在 `bezier` 曲线族使用。在 Elastic 或 Bounce 下，这三个按钮置灰禁用（`aria-disabled="true"`、四语言说明提示、`subtle-color` 全不透明可读样式），点击处理同样拒绝非法选择；`standard` 与 `linear` 在所有曲线族保持可用。`updateControls()` 内的 `normalizeFamilyEaseMode()` 在切换曲线族、载入预设、粘贴 JSON、宿主读取曲线、插点、拖拽取消恢复、反向、重置等所有状态入口将非法组合归一为 `standard`。该约束落在面板控制器 `main.js` 层，`model.normalize()` 与模型层计划函数仍保持通用性。
- **Contextual Overshoot slider visibility (超调滑块显隐，AE):** `#overshootParamsPanel` now starts `hidden` and `updatePhysicsControls()` shows it with the slider enabled in exactly three normalized combinations — `bezier + attack`, `bezier + return` and `elastic + standard` — and hides and disables it in all other combinations (`bezier + standard`, `bezier + linear`, `bezier + yoyo`, `bounce` modes, `elastic + linear`, etc.). Raw `elastic + attack/return` inputs first normalize to `elastic + standard` and therefore show the elastic overshoot control afterwards. Non-overshoot Elastic/Bounce sliders are active only when their family parameters apply and no non-standard easing plan (`wheelEaseActive`, including `linear`) replaces the curve.
- **超调滑块按模式显隐（AE）：** `#overshootParamsPanel` 初始为 `hidden`，`updatePhysicsControls()` 在归一化后的状态上仅在三种组合显示并启用滑块：`bezier + attack`、`bezier + return`、`elastic + standard`；其余组合一律隐藏并禁用（含 `bezier + standard`、`bezier + linear`、`bezier + yoyo`、各 `bounce` 组合、`elastic + linear` 等）。外部传入的原始 `elastic + attack/return` 会先归一为 `elastic + standard`，随后按弹性标准模式显示超调。非超调的 Elastic/Bounce 滑块仅在对应曲线族参数生效且未被非标准缓动计划（`wheelEaseActive`，含 `linear`）接管曲线时启用。
- **Wheel-mode canvas rendering and editing scope (AE):** when `ease_mode !== 'standard'`, the canvas renders the generated curve from `model.sample()` and draws **only the two real sampled endpoints** as anchors (Yoyo's end sample is `0`, not `1`), hiding stored Bezier handles, interior multi-segment anchors and physics handles. `findHandle()` and `handlePointFor()` return `null` in these modes; double-click anchor insertion, anchor right-click menu/actions and Smooth-all do not mutate the hidden curve; multi-anchor extra panel height is not reserved. Reverse on Bezier wheel modes also flips `direction` (`in ↔ out`, `inout` unchanged) so the visible curve reverses. Standard Bezier (`bezier + standard`) editing is unchanged.
- **非标准缓动模式的画布绘制与编辑边界（AE）：** 当 `ease_mode !== 'standard'` 时，画布绘制 `model.sample()` 生成的曲线，只画**两个真实采样端点**锚点（Yoyo 末端采样值为 `0` 而非 `1`），不再绘制存储的 Bezier 手柄、多段内部锚点或物理手柄。这些模式下 `findHandle()` 与 `handlePointFor()` 返回 `null`，双击插点、右键锚点菜单／操作与整体平滑不会修改隐藏曲线，也不再预留多锚点额外面板高度。Bezier 非标准模式下执行「反向」会同时翻转方向（`in ↔ out`，`inout` 不变），让可见曲线真实反向。标准 Bezier（`bezier + standard`）编辑行为不变。
- **Flat visual language callback to v1.3.0 and narrow-panel polish (AE):** `.action-btn` and `#applyBtn` drop the v1.4.0 multi-layer inset emboss shadows (returning to the v1.3.0 flat base rules with `var(--shadow-sm)` on Apply and a soft accent hover glow). The easing-mode row sits one tier below the primary curve-mode bar: 24 px buttons, 11 px labels and an accent-faint tinted active state with a hairline instead of a solid accent fill. Narrow layouts use balanced 3-over-2 grids on a 6-column track without an empty trailing cell: `.action-btn-group` at container width `<= 360px` (fallback viewport `<= 376px`, between plain 3-column bands) and `.ease-mode-group` at `<= 320px`. Header wrap and host-action flex ratios (`#applyBtn` `flex: 1.4 1 0`, minimum 64 px) are tuned at `<= 520px`, and at `<= 380px` the toast moves below the wrapped header (`top: 84px`) so it does not overlap the second header row; continuous corners (`corner-shape: superellipse(1.25)`) apply only where `@supports` allows, keeping `round` on slider/switch tracks, knobs and status dots.
- **布局与视觉回调 v1.3.0 扁平克制风格及窄宽打磨（AE）：** `.action-btn` 与 `#applyBtn` 去掉 v1.4.0 多层内阴影浮雕（回到 v1.3.0 扁平基础样式，`Apply` 保留 `var(--shadow-sm)` 与 hover 柔和强调色光晕）。缓动模式行降为曲线主模式栏下方的次级控件：按钮高 24px、字号 11px，选中态用浅强调色底与细描边替代实色块。窄宽在 6 列网格上按均衡的 3+2 排布且不留空格：操作按钮行在容器宽 `<= 360px`（不支持容器查询时回退视口 `<= 376px`，中间 `<= 520px` 带宽保留普通三列）生效，缓动模式行在 `<= 320px` 生效。`<= 520px` 同步微调顶栏换行与宿主操作按钮 flex 比例（`#applyBtn` `flex: 1.4 1 0`、最小宽 64px），`<= 380px` 时通知下移至换行后的顶栏下方（`top: 84px`）避免遮挡第二行控件；连续圆角（`corner-shape: superellipse(1.25)`）仅在 `@supports` 支持的引擎启用，滑块／开关轨道、旋钮与状态圆点保持 `round`。
- **Focus, disabled-button and disabled-slider legibility (AE):** keyboard `:focus-visible` uses a 2 px accent outline with 2 px offset (range/checkbox controls keep thumb/track rings). `button:disabled` base opacity rises from 0.42 to 0.58, while disabled `.ease-mode-btn` keeps full opacity and `var(--subtle-color)` text. Disabled range sliders lose the accent progress fill and hover/active thumb scaling and show muted track/thumb styling with `cursor: not-allowed`, and inactive slider labels dim their value output.
- **焦点环、禁用按钮与禁用滑块可读性（AE）：** 键盘 `:focus-visible` 改为 2px 强调色外描边、偏移 2px（滑块与开关保留滑钮／轨道焦点样式）。`button:disabled` 基础不透明度由 0.42 提至 0.58，禁用的 `.ease-mode-btn` 保持全不透明并使用 `var(--subtle-color)` 文字。禁用的滑块去掉强调色填充与 hover／按下放大效果，使用灰色轨道与滑钮及 `cursor: not-allowed`，非激活滑块标签的输出数值同步弱化。

### Fixed

- **Curve strokes and handles overflowing the plot (AE):** value and speed curve strokes are now painted inside an exact plot-rectangle canvas clip, so curves leaving a fixed drag viewport cannot draw over surrounding controls. Handles draw under a separate 10 px expanded clip so border anchors and hover rings remain complete without leaking across the panel, and the preview playhead draws on its own unclipped canvas context.
- **曲线与手柄溢出绘图区（AE）：** 值曲线与速度曲线描边限制在精确 plot 矩形裁剪内，固定拖拽视口下曲线越界也不会画到周围控件上。手柄使用外扩 10px 的独立裁剪区域，既保证边界锚点与悬停圆环完整，又不越界到面板其他区域；预览光点在独立画布上下文中绘制、不受主画布裁剪影响。
- **Ghost `(1,1)` anchor and horizontal tail on Bezier + Yoyo / wheel modes (AE):** non-standard Bezier modes no longer render stored multi-anchor knots or a stale `(1, 1)` endpoint with a horizontal tail beside Yoyo's return-to-start curve; anchor markers sit at the actual first and last sampled values. Clicking, dragging, right-clicking or double-clicking stale positions no longer mutates invisible stored segments while a wheel plan drives the curve.
- **Bezier＋往返等非标准模式的多余 `(1,1)` 锚点与水平尾巴（AE）：** 非标准 Bezier 模式不再绘制存储的多段节点、陈旧 `(1,1)` 终点锚点或往返曲线旁的水平尾巴，锚点只落在真实首尾采样值上；在由缓动计划驱动曲线的状态下，点击、拖拽、右键或双击陈旧手柄位置不再误改隐藏的存储分段。
- **Elastic/Bounce handle overflow and grab jump (AE):** Elastic control/decay and Bounce control handles are clamped inside plot margins (`physicsHandlePoints()` / `clampHandlePoint()`) for both rendering and hit-testing, fixing decay at `u = 1` and long bounce periods (`u > 1`) hanging past the right edge. Dragging records `grabOffsetX` from the raw handle position so grabbing an edge-clamped handle does not snap `frequency` or `bounce_period` before moving it.
- **Elastic/Bounce 手柄贴边溢出与抓取跳变（AE）：** Elastic 控制／衰减手柄与 Bounce 控制手柄在绘制与命中检测中统一钳制在 plot 边距内（`physicsHandlePoints()`／`clampHandlePoint()`），修复 `u = 1` 衰减手柄与长周期（`u > 1`）Bounce 手柄悬出右边界的问题。按下拖拽时记录相对原始位置的 `grabOffsetX`，抓取已贴边钳制的手柄不会在起手瞬间把频率或周期跳到钳制坐标。
- **Inaccurate installer status on post-install debug failure (installer):** when panel files have already been replaced and `enable_debug_preference` subsequently fails, `describe_error(..., panel_replaced=True)` now reports that the panel was updated but the debug preference could not be enabled (settings and presets unchanged, retry offered), instead of claiming the current panel was left untouched. Mode/ease-mode switch status notifications also pass nested i18n key objects resolved by `renderStatus()`, keeping messages consistent with the active language.
- **安装后调试偏好写入失败时误报「未改动」（安装器）：** 当面板文件已经完成替换、随后 `enable_debug_preference` 失败时，`describe_error(..., panel_replaced=True)` 如实提示「面板已更新，但调试偏好未开启（设置与预设未改动）」并提供重试，不再错误声称当前面板完全未改动。模式／缓动模式切换的状态通知改为传递嵌套 i18n 键对象并由 `renderStatus()` 解析，使提示文案与当前语言一致。

### Verification

Recorded on macOS during this documentation sync against an **uncommitted, actively edited working tree** (sibling seats were adding tests and styles while these docs were written; no code or tests were modified by this seat):

- **AE offline & package suites (`ae/tools/`):** all **16 JS suites** currently present in the working tree (the 15 pre-existing suites plus `ae/tools/test_panel_ui_fixes.js`, last measured at **85/85** checks) and all **4 Python suites** exited **0** in a sequential run. Summed from each script's final TAP `1..N` plan line, that is **3,195 JS (3,110 pre-existing + 85 new) + 479 Python = 3,674** checks; `test_panel_ui_fixes.js` may still gain checks before commit. v1.4.0's historical sections below keep their recorded **3,586** (3,107 + 479) release figure unchanged. These are Node VM / Canvas / DOM stub checks, not real CEP Chromium rendering or native pointer evidence.
- **TouchDesigner offline suites (`tools/test_*.py`, `src/` and `tools/` unchanged this round):** **77/77 pass** in the latest sequential run. Earlier under concurrent load, `tools/test_performance.py::test_hardened_extreme_sampling_stays_fast_and_finite` exceeded its `< 1.0 s` wall-clock assertion (~1.68 s and ~2.23 s observed); it passes without competing load.
- **Not verified / not claimed:** no interactive After Effects host retest of these changes on **After Effects 2026 or After Effects 2027** (v1.4.0's **38/38** AE 2026 interactive checks and **10/10** macOS CEP byte-identical replacement checks apply to the released `1.4.0` panel only); no rebuilt `.app` / `.exe` installer bundles and no native GUI install/upgrade/restore runs of the redesigned installer; **no Windows native installer UI, Windows runtime or Windows AE host verification**; screen-reader announcement and continuous-corner rendering inside a real CEP host remain unverified. No release date, release tag, release archive or new release artifact SHA-256 exists for this section.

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

- AE offline & package checks: **3,586** (15 JS suites = 3,107 + 4 Python suites = 479)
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
