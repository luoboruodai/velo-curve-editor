<div align="center">

<img src="docs/assets/velo-banner.svg" alt="Velo — After Effects 与 TouchDesigner 曲线编辑器" width="100%">

<p><strong>直接掌控值曲线、真实速度与关键帧 —— 本地运行，完全离线，无需账户。</strong></p>

<p>
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p>
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases"><img src="https://img.shields.io/github/v/release/luoboruodai/velo-curve-editor?style=flat-square&amp;color=4a90e2&amp;label=release" alt="GitHub 发布版本"></a>
  <a href="ae/packaging/THIRD_PARTY_NOTICES.md"><img src="https://img.shields.io/badge/license-see%20notices-6e7681?style=flat-square" alt="许可与第三方声明"></a>
  <a href="#compatibility"><img src="https://img.shields.io/badge/After%20Effects-2023%2B-4a4a6a?style=flat-square" alt="After Effects 2023+"></a>
  <a href="#touchdesigner"><img src="https://img.shields.io/badge/TouchDesigner-native%20COMP-3b6e8f?style=flat-square" alt="TouchDesigner 原生 COMP"></a>
  <a href="https://github.com/luoboruodai/velo-curve-editor/actions/workflows/ae-validation.yml"><img src="https://img.shields.io/github/actions/workflow/status/luoboruodai/velo-curve-editor/ae-validation.yml?branch=main&amp;style=flat-square&amp;label=AE%20validation" alt="AE 验证工作流"></a>
  <a href="#features"><img src="https://img.shields.io/badge/UI-EN%20%C2%B7%20%E4%B8%AD%E6%96%87%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E%20%C2%B7%20%ED%95%9C%EA%B5%AD%EC%96%B4-3d7a5c?style=flat-square" alt="四语言界面"></a>
</p>

<p>
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0"><strong>下载 v1.4.0</strong></a> ·
  <a href="#whats-new">新特性</a> ·
  <a href="#install">安装</a> ·
  <a href="#shortcuts">快捷键</a> ·
  <a href="ae/README.md">AE 完整指南</a> ·
  <a href="docs/RELEASE_v1.4.0.md">版本说明</a>
</p>

</div>

---

Velo 是为动效设计师打造的曲线编辑器，让节奏控制回到自己手里。在 **After Effects** 中，它是本地运行的 CEP 面板，提供 Bezier、Elastic、Bounce 与 Overshoot（过冲）曲线、四种缓动模式（Linear／Attack／Return／Yoyo）、多点位编辑、真实导数速度视图、实时预览、预设库与 EaseCopy；在 **TouchDesigner** 中，它以独立的原生 COMP 提供同一套曲线模型与 257 样本实时 CHOP 输出。

## 界面展示

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/velo-main.png" alt="Velo 主界面：值曲线与速度背景、预设网格及 EaseCopy 栏" width="100%">
      <br><sub><strong>曲线工作区</strong> —— 值曲线叠加真实速度导数，右侧预设网格，底部 EaseCopy</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/velo-settings.png" alt="Velo 图形设置：网格、曲线精度与速度背景强度" width="100%">
      <br><sub><strong>图形设置</strong> —— 网格密度、曲线精度与速度背景强度</sub>
    </td>
  </tr>
</table>

<sub>截图为 TouchDesigner 原生版本界面。After Effects CEP 面板共享同一套曲线模型、模式、预设、EaseCopy 工作流与四语言界面。</sub>

<a id="whats-new"></a>

## v1.4.0 新特性

- **四种缓动模式与 Overshoot** —— 新增 Linear、Attack、Return、Yoyo 四种缓动模式，Overshoot（过冲）升级为与 Bezier、Elastic、Bounce 并列的一等曲线模型。
- **真正的 In-Out 稀疏物理关键帧** —— In-Out 物理曲线现在写入真正的 In-Out 稀疏关键帧，不再退化为 Out；对同一选区重复应用结果幂等；多段与多属性写入的速度计算准确。
- **原生多维 Bezier 写入** —— Position、Scale、Anchor Point 与 Color 直接写入 AE 原生关键帧与 Temporal Ease，单段曲线不再被密集烘焙为 25 个关键帧，并完整保留向上过冲。
- **实时预览与无障碍面板打磨** —— 编辑时实时预览到选中关键帧，单步撤销即可还原；宿主调用期间显示明确的加载状态；全部主题预设满足 WCAG AA 对比度；窄面板布局不再截断控件；补齐键盘与屏幕阅读器语义。

完整改动范围与验证状态见 [v1.4.0 版本说明](docs/RELEASE_v1.4.0.md)与[更新日志](CHANGELOG.md)。

<a id="features"></a>

## 功能特性

<div align="center">
  <img src="docs/assets/velo-features.svg" alt="Velo 四大支柱：原生 Bezier 多点位、物理 Elastic 与 Bounce 稀疏关键帧、值／速度双视图与曲线读取、EaseCopy 与四语言界面" width="100%">
</div>

| 模块 | 能力 |
|---|---|
| **曲线模型** | 编辑 Bezier、Elastic、Bounce 与 Overshoot，搭配 Linear、Attack、Return、Yoyo 四种缓动模式，反向曲线，并查看真实导数，而不是与输出无关的装饰速度线。 |
| **多点位编辑** | 保形插点（de Casteljau 分割）、在值／速度视图拖动锚点与手柄、切线连续吸附，并可选择普通删除或保形删除。 |
| **AE 写入与读取** | **读取曲线**导入选中关键帧的时间、数值与原生切线；可表示的多段 Bezier（含 Position、Scale、Anchor Point、Color）按可见锚点写入原生关键帧与逐段 Temporal Ease；Elastic／Bounce 默认写入稀疏物理关键帧，全部一次撤销。保形隐藏节点、共享空间负速度及无法满足稀疏规划的短跨度使用明确标注的局部采样。 |
| **实时预览** | 调整曲线时实时预览到选中关键帧，支持单步撤销，并在 After Effects 响应期间显示明确的加载状态。 |
| **EaseCopy** | 分别复制缓动或数值，保留目标的另一项属性，支持直通，粘贴可一次撤销。 |
| **预设** | 22 个内置预设、用户预设、拖拽排序、隐藏内置项，以及通过系统保存对话框导出／导入完整 v2 配置，冲突 ID 自动重映射。 |
| **界面** | 四语言、四向预设位置、紧凑模式、卡片尺寸与网格调整、面板内取色器、减少动效、全部主题预设满足 WCAG AA 对比度、窄面板不截断布局、键盘与屏幕阅读器语义，以及可关闭的状态通知。 |

<a id="install"></a>

## 安装

### 方式一：离线一键安装器（macOS / Windows）

1. 从 [v1.4.0 发布页](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0)下载对应系统的安装器：
   - **macOS：** `VeloInstaller_v1.4.0_macOS.zip` → 解压后打开 `VeloInstaller.app`。
   - **Windows：** `VeloInstaller_v1.4.0_Windows.exe` → 直接运行。
2. 使用同一发布页对应的 `*_SHA256SUMS.txt` 核对文件完整性。
3. 按提示完成安装，保存工程后**重新启动 After Effects**。

**macOS** 的 `VeloInstaller.app` 是全新的原生多宿主安装器（Swift 原生窗口 + BoardUI 紧凑单任务界面，非仪表盘）。**Windows** 的 `VeloInstaller_v1.4.0_Windows.exe` 为原生 Windows 安装器构建。

两者都内嵌 v1.4.0 面板并在写入前做 SHA-256 校验，默认完整备份旧的 `com.velo.curveeditor` 目录，保留本机设置与预设，失败时自动回滚。不需要管理员权限，也不会自动关闭 After Effects。当前 macOS 新版安装器只对 After Effects 执行真实安装；TouchDesigner、Cavalry、Blender、Cinema 4D 仅展示适配路线，不写入文件。

> **签名说明：** macOS 应用采用 ad-hoc 签名（未公证），Windows 程序未做 Authenticode 签名，Gatekeeper 或 SmartScreen 可能提示开发者身份未知。请核对 SHA-256 校验值，不要关闭系统全局安全防护。

### 方式二：手动复制 CEP 面板

1. 从 [v1.4.0 发布页](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.4.0)下载 **`VeloAE_v1.4.0_macOS_Windows.zip`**（这是可安装面板附件，不是 GitHub 自动生成的 *Source code* 源码包），并用 `VeloAE_v1.4.0_SHA256SUMS.txt` 核对。
2. 退出 After Effects，将解压得到的 `com.velo.curveeditor` 文件夹复制到用户 CEP 扩展目录：
   - **macOS：** `~/Library/Application Support/Adobe/CEP/extensions/`
   - **Windows：** `%APPDATA%\Adobe\CEP\extensions\`
3. 重新打开 After Effects，选择 **窗口 → 扩展 → Velo**。

使用时不需要 Node.js、Python、在线账户或其他扩展，Adobe CEP 桥库已随面板本地提供。若系统拦截未签名的 CEP 面板，请按[中文离线安装指南](ae/packaging/README.md)或 [English guide](ae/packaging/README.en.md) 仅为对应 CSXS 版本设置 `PlayerDebugMode`。

<a id="touchdesigner"></a>

### TouchDesigner 快速开始

TouchDesigner 使用**独立的原生 COMP**，而不是 CEP 面板：

1. 从 [TouchDesigner v1.1.0 发布页](https://github.com/luoboruodai/velo-curve-editor/releases/tag/v1.1.0)下载 `Velo_v1.1.0_macOS_Windows.zip`。
2. 将 `Velo.tox` 拖入网络，连接第一个 CHOP 输出（`fade` 通道，257 个样本，首尾 `0 → 1`）。
3. 可选：使用 **设置 → 图形 → 写入关键帧**，导出唯一命名的 `velo_animation[_NN]` Animation COMP（0–257 帧共 258 个 `linear()` 关键帧）。

完整说明：[中文 TD 文档](README_CN.md) · [English TD documentation](README_EN.md)。请勿将 AE 的 CEP 文件夹复制到 TouchDesigner 或 Cavalry 中使用。

<a id="shortcuts"></a>

## 快捷键

在 After Effects 面板中、曲线编辑区获得焦点时可用（在文本框输入或弹窗打开时不会触发）：

| 快捷键 | 功能 |
|---|---|
| <kbd>Space</kbd> | 播放／暂停曲线预览 |
| <kbd>R</kbd> | 反向当前曲线 |
| <kbd>S</kbd> | 平滑冗余锚点，保留极值与停顿 |
| <kbd>Cmd</kbd> + <kbd>Enter</kbd>（macOS）/ <kbd>Ctrl</kbd> + <kbd>Enter</kbd>（Windows） | 将曲线应用到选中的 AE 关键帧 |

鼠标辅助：在画布**双击**保形插点；在锚点上**右键**打开「平滑点位／保形删除／删除点位」菜单；**Shift + 右键**直接保形删除。

<a id="compatibility"></a>

## 兼容性与验证边界

| 项目 | 状态 |
|---|---|
| **安装包** | 通用 CEP ZIP，以及 macOS `.app` 和 Windows `.exe` 原生安装器；无需下载运行时。 |
| **清单声明** | 声明支持 After Effects `17.0` 及以上（CSXS `7.0`），涵盖 AE 2023+；声明范围不等于每个版本均已实测。 |
| **macOS 宿主** | 已在 After Effects 2026（`26.5x89`）的隔离测试合成中验收；本轮结果见 [v1.4.0 版本说明](docs/RELEASE_v1.4.0.md)。 |
| **Windows** | 在 Windows CI 执行源码、路径、语法、归档与原生安装器 CLI 检查，**不等同于 Windows AE 实机验收**。 |
| **TouchDesigner** | 独立的 v1.1.0 原生 COMP，已在 macOS / TouchDesigner 2025.31550 验证；Windows TD 运行时尚未实测。 |
| **其他宿主安装器** | Cavalry／Blender／Cinema 4D 与 TD 一键写入暂未开放（界面内仅展示路线）。 |

[验证工作流](.github/workflows/ae-validation.yml)在 macOS、Windows 与 Ubuntu 上运行离线检查。CI 运行环境未安装 After Effects，绿色徽章仅代表离线、打包与安装器 CLI 检查通过。

<details>
<summary><strong>从源码构建</strong></summary>

<br>

在仓库根目录构建通用 CEP 归档：

```bash
python3 ae/tools/build_release.py
```

脚本会核对清单与宿主版本一致、验证离线指南链接与归档内容，并将 ZIP、逐文件清单和 SHA-256 文件写入 `dist/`。候选构建失败不会覆盖已有有效归档。

在目标系统上构建原生离线安装器（建议 Python 3.12）：

```bash
python3 -m pip install -r ae/installer/requirements-build.txt
python3 -m unittest discover -s ae/installer/tests -v
python3 ae/installer/build_installer.py --platform macos   # 仅在 macOS
python3 ae/installer/build_installer.py --platform windows # 仅在 Windows
```

构建 TouchDesigner TOX：

```bash
bash tools/build_tox.sh
```

</details>

<details>
<summary><strong>开发与测试</strong></summary>

<br>

面板运行时无外部依赖。从源码运行离线检查需要 **Node.js 22+** 与 **Python 3.12+**。在仓库根目录运行 After Effects 离线测试：

```bash
for f in ae/VeloAE/js/*.js; do node --check "$f"; done
for file in ae/tools/test_*.js; do node "$file"; done
python3 ae/tools/test_panel_structure.py
python3 ae/tools/test_theme_tokens.py
python3 ae/tools/test_td_parity.py
python3 ae/tools/test_release.py
python3 -m unittest discover -s ae/installer/tests -v
```

TouchDesigner 回归测试：

```bash
for test in tools/test_*.py; do python3 "$test"; done
```

</details>

<details>
<summary><strong>项目结构</strong></summary>

<br>

```text
ae/
├── VeloAE/              After Effects CEP 面板（HTML/CSS/JS、ExtendScript 宿主、CSXS 清单）
├── installer/           macOS .app / Windows .exe 离线安装器及单元测试
├── packaging/           离线双语安装指南与第三方声明
├── tests/               隔离的 After Effects 宿主验收与物理输入脚本
└── tools/               离线 JS/Python 检查与可重复发布构建脚本
src/                     TouchDesigner 原生 COMP 源码
tools/                   TouchDesigner TOX 构建脚本与回归测试
docs/
├── assets/              原创 SVG 品牌插图
├── images/              界面截图
└── RELEASE_*.md         各版本发布说明与验证范围
```

</details>

<details>
<summary><strong>常见问题</strong></summary>

<br>

**Velo 需要联网、Node.js 或 Python 吗？**
不需要。曲线编辑、预设存储与 After Effects 写入全部在本地 CEP 面板内完成。只有从源码构建安装器时才需要 Python。

**为什么部分曲线段写成了采样关键帧，而不是原生 Temporal Ease？**
After Effects 无法原生表示所有曲线。包含保形隐藏节点的分段，以及共享空间属性（如 Position，AE 会把负速度钳为零）上的负速度区段，会回退到明确标注的局部采样。物理曲线（Elastic 与 Bounce）默认写入稀疏关键帧，仅在跨度不足两帧或无法生成稀疏规划时才回退为采样关键帧。

**预设和设置保存在哪里？**
保存在本机。升级前如需备份，请使用「导出曲线预设」；v2 导出包含内置预设、用户预设、隐藏状态与排序。

**升级后面板仍显示旧版本？**
关闭并重新打开 **窗口 → 扩展 → Velo** 让 CEP 重新加载，或重启 After Effects。

**AE 安装包能用在 TouchDesigner 或 Cavalry 吗？**
不能。TouchDesigner 请使用 v1.1.0 发布页的独立原生 TOX；本安装包不支持 Cavalry。

</details>

---

<div align="center">

<p>
  Velo 的曲线与预设均保存在本地，不接入任何统计或激活服务。<br>
  随附的 Adobe CEP 桥库保留其原始许可条款，详见<a href="ae/packaging/THIRD_PARTY_NOTICES.md">第三方声明</a>。<br>
  Velo 尚未声明开源许可证 —— 在添加许可证前保留所有权利。
</p>

<p>
  欢迎通过 <a href="https://github.com/luoboruodai/velo-curve-editor/issues">Issues</a> 反馈问题或参与贡献 —— 请附上 AE 版本／build、操作系统、复现步骤与隔离示例（请勿上传私有工程或凭据）。<br>
  如果 Velo 对你有帮助，欢迎点一个 ⭐ 让更多动效设计师看到 · <a href="https://star-history.com/#luoboruodai/velo-curve-editor&amp;Date">Star History</a>
</p>

<p>
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="docs/RELEASE_v1.4.0.md">v1.4.0 版本说明</a> ·
  <a href="README.md">English</a> ·
  <a href="https://github.com/luoboruodai/velo-curve-editor/releases">全部版本</a>
</p>

</div>
