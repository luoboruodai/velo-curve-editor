import type { HostDefinition, HostId, OsPlatform } from "./contracts";

/**
 * Multi-host catalog for the Velo installer.
 * Only After Effects is released and installable today; TouchDesigner has a
 * ready native .tox in the repo whose installer flow is still being wired up;
 * Cavalry, Blender and Cinema 4D are roadmap-only and must never be installed.
 */
export const HOSTS: HostDefinition[] = [
  {
    id: "afterEffects",
    name: "After Effects",
    shortName: "AE",
    vendor: "Adobe",
    icon: "motion",
    stage: "supported",
    packageFormat: ".cep · CEP 面板", packageFormatEn: '.cep · CEP panel',
    targetVersion: "1.4.0",
    defaultPaths: {
      macos: "~/Library/Application Support/Adobe/CEP/extensions",
      windows: "%APPDATA%\\Adobe\\CEP\\extensions",
    },
    description: {
      zh: "在 AE 里编辑和套用缓动曲线。",
      en: "Apply motion curves to After Effects keyframes.",
    },
    roadmap: {
      zh: [
        "v1.4.0 离线包已发布，可直接安装。",
        "后续跟进新版 AE 兼容性。",
        "CEP 离线包，支持备份和回滚。",
      ],
      en: [
        "v1.4.0 offline package is ready to install.",
        "Next: keep up with new AE versions.",
        ".cep package with backup and rollback.",
      ],
    },
    usesCepOptions: true,
    readiness: 100,
  },
  {
    id: "touchdesigner",
    name: "TouchDesigner",
    shortName: "TD",
    vendor: "Derivative",
    icon: "node",
    stage: "inProgress",
    packageFormat: ".tox · 原生组件", packageFormatEn: '.tox · Native component',
    targetVersion: "1.1.0",
    defaultPaths: {
      macos: "~/Documents/Derivative/TouchDesigner/Velo/",
      windows: "%USERPROFILE%\\Documents\\Derivative\\TouchDesigner\\Velo\\",
    },
    description: {
      zh: "在 TD 里用原生曲线组件拉曲线。",
      en: "Use Velo's curve COMP in TouchDesigner.",
    },
    roadmap: {
      zh: [
        "Velo.tox 拖进 TD 就能用。",
        "下一步接入一键导入，当前不自动写入。",
        "macOS 已实测，Windows 待实测。",
      ],
      en: [
        "Drag Velo.tox into TD to use it today.",
        "One-click import is next; nothing is written yet.",
        "Tested on macOS; Windows still needs testing.",
      ],
    },
    usesCepOptions: false,
    readiness: 65,
  },
  {
    id: "cavalry",
    name: "Cavalry",
    shortName: "Cavalry",
    vendor: "Cavalry",
    icon: "spark",
    stage: "planned",
    packageFormat: "脚本组件 · 规划中", packageFormatEn: 'Script bundle · Planned',
    targetVersion: "待定",
    defaultPaths: {
      macos: "~/Library/Application Support/Cavalry/scripts/",
      windows: "%APPDATA%\\Cavalry\\scripts\\",
    },
    description: {
      zh: "计划为 Cavalry 加曲线工具。",
      en: "Planned: Velo curve tools for Cavalry.",
    },
    roadmap: {
      zh: [
        "还不能安装，不会写入文件。",
        "下一步研究脚本和关键帧怎么写。",
        "尚未实测，安装目录仅为占位。",
      ],
      en: [
        "Not installable yet. Nothing will be written.",
        "Next: research curve scripts and keyframes.",
        "Not tested yet; folder path is a placeholder.",
      ],
    },
    usesCepOptions: false,
    readiness: 25,
  },
  {
    id: "blender",
    name: "Blender",
    shortName: "Blender",
    vendor: "Blender Foundation",
    icon: "cube",
    stage: "planned",
    packageFormat: ".py Add-on · 规划中", packageFormatEn: '.py Add-on · Planned',
    targetVersion: "待定",
    defaultPaths: {
      macos: "~/Library/Application Support/Blender/4.2/scripts/addons/",
      windows: "%APPDATA%\\Blender Foundation\\Blender\\4.2\\scripts\\addons\\",
    },
    description: {
      zh: "计划为 Blender 加曲线工具。",
      en: "Planned: Velo curve tools for Blender.",
    },
    roadmap: {
      zh: [
        "还不能安装，不会写入文件。",
        "下一步研究怎么在 Blender 里调曲线。",
        "尚未实测，安装目录仅为占位。",
      ],
      en: [
        "Not installable yet. Nothing will be written.",
        "Next: work out curve editing in Blender.",
        "Not tested yet; folder path is a placeholder.",
      ],
    },
    usesCepOptions: false,
    readiness: 20,
  },
  {
    id: "cinema4d",
    name: "Cinema 4D",
    shortName: "C4D",
    vendor: "Maxon",
    icon: "box",
    stage: "planned",
    packageFormat: ".pyp 插件 · 规划中", packageFormatEn: '.pyp plugin · Planned',
    targetVersion: "待定",
    defaultPaths: {
      macos: "~/Library/Preferences/Maxon/Cinema 4D 2025/plugins/",
      windows: "%APPDATA%\\Maxon\\Cinema 4D 2025\\plugins\\",
    },
    description: {
      zh: "计划为 Cinema 4D 加曲线工具。",
      en: "Planned: Velo curve tools for Cinema 4D.",
    },
    roadmap: {
      zh: [
        "还不能安装，不会写入文件。",
        "下一步研究关键帧和手柄怎么改。",
        "尚未实测，安装目录仅为占位。",
      ],
      en: [
        "Not installable yet. Nothing will be written.",
        "Next: explore editing keyframes and curve handles.",
        "Not tested yet; folder path is a placeholder.",
      ],
    },
    usesCepOptions: false,
    readiness: 20,
  },
];

export const HOST_BY_ID: Record<HostId, HostDefinition> = HOSTS.reduce(
  (acc, host) => {
    acc[host.id] = host;
    return acc;
  },
  {} as Record<HostId, HostDefinition>,
);

export const SUPPORTED_HOST_IDS: HostId[] = HOSTS.filter(
  (host) => host.stage === "supported",
).map((host) => host.id);

export const PLANNED_OR_PROGRESS_HOST_IDS: HostId[] = HOSTS.filter(
  (host) => host.stage !== "supported",
).map((host) => host.id);

export function defaultPathFor(host: HostDefinition, os: OsPlatform): string {
  return host.defaultPaths[os];
}
