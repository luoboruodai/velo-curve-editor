# AE Acceptance & Verification Scripts / AE 验收与验证脚本

Host and CEP acceptance scripts for the Velo After Effects panel (`ae/VeloAE/`).
Velo After Effects 面板（`ae/VeloAE/`）的宿主与 CEP 验收脚本。

> **Safety / 安全提示:** Run these scripts only in a disposable or isolated AE project. Never run them in a production project.
> 仅在可丢弃的隔离测试工程中运行这些脚本，切勿在正式工作工程中运行。

---

## Conventions / 通用约定

- **ES3 ExtendScript:** All `.jsx` files are strictly ES3. Do not use `let`/`const`, arrow functions, `JSON.*`, or ES5+ array methods.
  所有 `.jsx` 文件严格使用 ES3 ExtendScript 语法。
- **Repo root resolution / 仓库根目录:** Derived at runtime from `$.fileName` (`new File($.fileName).parent.parent.parent.fsName`). Override via the `VELO_REPO_ROOT` environment variable or `$.global.VELO_REPO_ROOT`.
  运行时通过 `$.fileName` 推导仓库根目录，也可通过环境变量 `VELO_REPO_ROOT` 或 `$.global.VELO_REPO_ROOT` 覆盖。
- **Safe host loading / 安全加载宿主脚本:** Scripts read `ae/VeloAE/jsx/hostscript.jsx` as text and `eval` it in scope, assigning `$.global.VeloAE` (avoids `$.evalFile` scope loss and modal error dialogs inside IIFEs).
  脚本读取 `hostscript.jsx` 文本后在作用域内 `eval` 并挂载到 `$.global.VeloAE`，避免 IIFE 内 `$.evalFile` 丢失作用域或弹出阻塞式错误对话框。
- **Output & error handling / 输出与错误处理:** Output directories under `private/verification/` are created recursively before writing. Every `.jsx` wraps its body in `try/catch/finally` and writes failures into its JSON report (falling back to `Folder.temp`) instead of throwing uncaught exceptions.
  写入前递归创建 `private/verification/` 下的输出目录；所有 `.jsx` 均用 `try/catch/finally` 包裹，错误写入 JSON 报告（目录不可用时回退到 `Folder.temp`），不抛出未捕获异常。

---

## Prerequisites / 前置条件

1. Adobe After Effects (tested on AE 2026 macOS; temp render path uses `Folder.temp` for cross-platform support).
   已安装 Adobe After Effects（已在 macOS AE 2026 验证；渲染临时文件使用 `Folder.temp` 以兼容 Windows）。
2. For **CEP panel tests**: install `ae/VeloAE/` (`com.velo.curveeditor`) into CEP extensions, enable `PlayerDebugMode 1`, and open `Window → Extensions → Velo`.
   **CEP 面板测试：** 安装 `com.velo.curveeditor` 扩展，开启 `PlayerDebugMode 1`，并在 AE 中打开 `窗口 → 扩展 → Velo`。
3. For **physical drag tests** (`verify_physical_drag.mjs`, macOS only):
   - Enable CEP remote debugging on port `9230` (`.debug` file or `--remote-debugging-port=9230`).
   - Grant **Accessibility / 辅助功能** permission to the terminal running `node` and `osascript`.
   - `python3` available on `PATH` (uses `drag_macos.py` with CoreGraphics `CGEvent`).
   **物理拖拽测试（仅 macOS）：** 开启 CEP 调试端口 `9230`，授予终端“辅助功能”权限，并确保 `python3` 可用。

---

## Running Scripts / 运行方式

### ExtendScript (`.jsx`) via `osascript`

Replace the path with the absolute path to the script in this repo:
将路径替换为本仓库中脚本的绝对路径：

```bash
REPO="/path/to/velo-curve-editor"

# Example: prepare CEP selection / 示例：准备 CEP 选区
osascript -e "tell application \"Adobe After Effects 2026\" to DoScriptFile \"$REPO/ae/tests/cep_selection_prepare.jsx\""

# With VELO_REPO_ROOT override (optional) / 可选：覆盖仓库根目录
VELO_REPO_ROOT="$REPO" osascript -e "tell application \"Adobe After Effects 2026\" to DoScriptFile \"$REPO/ae/tests/host_acceptance.jsx\""
```

You can also run any `.jsx` from AE via `File → Scripts → Run Script File…` (`文件 → 脚本 → 运行脚本文件…`).

### Node physical drag test (`.mjs`)

```bash
node ae/tests/verify_physical_drag.mjs

# Optional overrides / 可选环境变量
VELO_CDP_PORT=9230 \
VELO_AE_BOUNDS="52,104,1440,900" \
VELO_AE_TITLEBAR=28 \
node ae/tests/verify_physical_drag.mjs
```

---

## Script Reference / 脚本清单

| Script / 脚本 | Purpose / 用途 | Output / 输出 |
| --- | --- | --- |
| `host_acceptance.jsx` | Self-contained host acceptance: ping/inspect, scalar native Bezier + 1 undo, multi-property Elastic bake + 1 undo, empty/non-contiguous/shape/invalid-payload rejection, and a 64×64 H.264 render (temp file in `Folder.temp`). Cleans up its own comp/folder/solid/queue item. / 自包含宿主验收：ping/inspect、标量原生 Bezier 与单次撤销、多属性 Elastic 烘焙与单次撤销、异常选区/路径/载荷拒绝、64×64 H.264 渲染；结束后自动清理。 | `private/verification/ae_v001_host/Acceptance.json`, `Cleanup.log`, `Acceptance.mp4` |
| `inspect_acceptance_cleanup.jsx` | Snapshots project items before/after and removes any leftover `Velo_AE_Acceptance_*` / `Velo_Test` items from an interrupted `host_acceptance.jsx` run. / 快照工程条目并清理 `host_acceptance.jsx` 中断后残留的测试合成/文件夹/固态层。 | `private/verification/ae_v001_host/ProjectInventory.json` |
| `easecopy_acceptance.jsx` | Self-contained host EaseCopy acceptance: scalar copy, ease paste + undo, integer-multiple value paste + undo, non-multiple rejection, passthrough protection, and array dimension validation. Cleans up automatically. / 自包含 EaseCopy 宿主验收：标量复制、粘贴缓动/数值与单次撤销、非整数倍拒绝、直通保护、数组维度校验；结束后自动清理。 | `private/verification/ae_v002_host/EaseCopyAcceptance.json` |
| `cep_selection_prepare.jsx` | Creates `Velo_CEP_Acceptance_Comp` with `Velo_CEP_Test` solid, adds two Opacity keys (0 → 100), and selects both for panel interaction. / 创建 `Velo_CEP_Acceptance_Comp` 与 `Velo_CEP_Test` 固态层，添加两个不透明度关键帧（0 → 100）并选中，供面板操作。 | `private/verification/ae_v001_host/CEPPrepare.json` |
| `cep_mutate_for_easecopy.jsx` | Mutates `Velo_CEP_Acceptance_Comp` Opacity (key 1 = 25, out/in ease speed 0 / influence 42) and selects both keys to prepare an EaseCopy UI copy/paste check. / 修改测试合成的不透明度数值与缓动（速度 0、影响 42）并选中两个关键帧，供 EaseCopy UI 测试使用。 | `private/verification/ae_v002_host/CEPMutate.json` |
| `cep_verify.jsx` | Verifies the CEP panel applied the expected 42/42 native Bezier ease to `Velo_CEP_Acceptance_Comp` Opacity, then tests single-step undo (`undoRestored`). / 验证 CEP 面板是否将 42/42 原生 Bezier 缓动写入测试合成，并执行一次撤销验证恢复。 | `private/verification/ae_v001_host/CEPResult.json` |
| `cep_verify_easecopy_ui.jsx` | Reads back `Velo_CEP_Acceptance_Comp` Opacity value and in/out ease after EaseCopy UI panel actions. / 在面板执行 EaseCopy 操作后，回读测试合成的不透明度数值与入/出缓动。 | `private/verification/ae_v002_host/CEPUIVerify.json` |
| `cep_cleanup.jsx` | Removes `Velo_CEP_Acceptance_Comp` and `Velo_CEP_Test` created by `cep_selection_prepare.jsx` and restores the previous viewer. / 删除 `cep_selection_prepare.jsx` 创建的测试合成与固态层，并恢复之前的查看器。 | `private/verification/ae_v001_host/CEPCleanup.json` |
| `save_panel_reload_copy.jsx` | **DANGEROUS / 危险：** Saves the current AE project to `PanelReload.aep` via `app.project.save(...)` to test panel reload persistence. Guarded by `CONFIRM_SAVE = false`. / **危险：** 通过 `app.project.save(...)` 将当前工程另存为 `PanelReload.aep` 以测试面板重载；默认由 `CONFIRM_SAVE = false` 拦截。 | `private/verification/ae_v002_host/PanelReloadSave.json` (+ `PanelReload.aep` if confirmed) |
| `verify_physical_drag.mjs` | Drives real macOS mouse drags on Bezier / Speed / Elastic / Bounce handles via CDP + `drag_macos.py`, reading AE window bounds dynamically (no hardcoded offsets). / 通过 CDP + `drag_macos.py` 对 Bezier / Speed / Elastic / Bounce 手柄执行真实 macOS 鼠标拖拽，动态读取 AE 窗口坐标（无硬编码偏移）。 | `private/verification/ae_v003_drag.json` |
| `drag_macos.py` | Helper called by `verify_physical_drag.mjs`: posts a 12-step CoreGraphics left-button mouse drag from `(x1, y1)` to `(x2, y2)`. / 供 `verify_physical_drag.mjs` 调用的辅助脚本：使用 CoreGraphics 发送 12 步左键拖拽事件。 | stdout/exit code only |

---

## Recommended Run Order / 推荐执行顺序

### 1. Standalone host acceptance / 独立宿主验收

```bash
osascript -e "tell application \"Adobe After Effects 2026\" to DoScriptFile \"$REPO/ae/tests/host_acceptance.jsx\""
# If a previous run was interrupted / 若上次运行中断，可执行清理：
osascript -e "tell application \"Adobe After Effects 2026\" to DoScriptFile \"$REPO/ae/tests/inspect_acceptance_cleanup.jsx\""

osascript -e "tell application \"Adobe After Effects 2026\" to DoScriptFile \"$REPO/ae/tests/easecopy_acceptance.jsx\""
```

### 2. CEP panel Apply flow / CEP 面板 Apply 流程

`cep_selection_prepare.jsx` → **panel actions** (in Velo: set Bezier 0.42/0.58, click Apply) → `cep_verify.jsx` → `cep_cleanup.jsx`

1. Run `cep_selection_prepare.jsx`.
2. In the Velo CEP panel, configure a smooth Bezier curve (influence 42%) and click **Apply**.
   在 Velo 面板中设置平滑 Bezier 曲线（影响 42%）并点击 **Apply**。
3. Run `cep_verify.jsx` to check `CEPResult.json` (`ok: true`, `undoRestored: true`).
4. Run `cep_cleanup.jsx` to remove the test comp.

### 3. CEP EaseCopy UI flow / CEP EaseCopy UI 流程

`cep_selection_prepare.jsx` → `cep_mutate_for_easecopy.jsx` → **panel EaseCopy actions** (Copy / Paste Ease / Paste Value) → `cep_verify_easecopy_ui.jsx` → `cep_cleanup.jsx`

### 4. Physical drag verification (macOS) / 物理拖拽验证（macOS）

With AE open, the Velo panel visible, and CEP debug port `9230` active:
确保 AE 已打开、Velo 面板可见且 CEP 调试端口 `9230` 已启用：

```bash
node ae/tests/verify_physical_drag.mjs
```

Environment variables for `verify_physical_drag.mjs`:

- `VELO_CDP_PORT` — CDP port (default `9230`).
- `VELO_AE_BOUNDS` — Manual window bounds `"x,y,width,height"` (skips `osascript` lookup).
- `VELO_AE_TITLEBAR` — macOS window title-bar height in px added to `bounds.y` (default `28`; set `0` if `VELO_AE_BOUNDS` already points at the web content origin).
- `VELO_AE_PROCESS` — System Events process name (default `"After Effects"`).
- `VELO_REPO_ROOT` — Override repo root (default derived from `import.meta.dirname`).

---

## ⚠️ Warning: `save_panel_reload_copy.jsx` / 危险脚本警告

`save_panel_reload_copy.jsx` calls `app.project.save(target)`. In After Effects, `app.project.save(file)` **changes the active project's file path** to `PanelReload.aep`. If you press `Cmd+S` afterwards, AE saves into that verification copy instead of your original `.aep`.

`save_panel_reload_copy.jsx` 调用 `app.project.save(target)`，这会**把当前 AE 工程的文件路径改写为** `PanelReload.aep`；此后按 `Cmd+S` 会保存到该验证副本而非你的原工程。

- By default, `var CONFIRM_SAVE = false;` at the top of the script aborts the save and writes `{ "saved": false, "aborted": true, ... }` to `PanelReloadSave.json`.
  默认情况下，脚本顶部的 `var CONFIRM_SAVE = false;` 会阻止保存，并在 `PanelReloadSave.json` 中记录 `{ "saved": false, "aborted": true, ... }`。
- Only set `CONFIRM_SAVE = true` inside a disposable test project, and revert it to `false` immediately afterwards.
  仅在一次性测试工程中临时改为 `CONFIRM_SAVE = true`，用完后立即改回 `false`。
