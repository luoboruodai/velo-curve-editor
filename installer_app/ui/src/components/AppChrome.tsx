import { Button } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import type { ChipColor } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { cx } from "@/utils/cx";
import type {
  FooterBarProps,
  HostIconName,
  InfoModalProps,
  Language,
  TopBarProps,
} from "@/contracts";
import {
  IconBox,
  IconCirclePause,
  IconCube,
  IconInfo,
  IconLanguages,
  IconLockKeyhole,
  IconMoon,
  IconPackage,
  IconShieldCheck,
  IconSpline,
  IconSun,
  IconWaypoints,
  IconZap,
} from "@/icons";

/* --------------------------------------------------------------------------
 * HostGlyph — maps the five HostIconName values to Kubai line icons.
 *
 * `fromKubai` in `src/icons.tsx` renders a <span> with base classes
 * `inline-flex size-5 shrink-0 items-center justify-center leading-none` and
 * merges the incoming `className` through tailwind-merge (`cx`). Passing
 * `className` straight through (plus `inline-flex shrink-0`) means:
 *   - `className="size-5"` overrides/sets the span's size → 20×20px, SVG `size: 100%`
 *   - `className="size-4"` (or any size) replaces `size-5` cleanly via twMerge
 *   - omitted `className` still leaves the span at its default `size-5` (never 0×0)
 * ------------------------------------------------------------------------ */
const HOST_GLYPH_ICONS = {
  motion: IconSpline, // curve with control handles (After Effects motion curves)
  node: IconWaypoints, // connected nodes (TouchDesigner node networks)
  spark: IconZap, // lightning / spark (Cavalry)
  cube: IconCube, // 3D cube (Blender)
  box: IconBox, // box / package (Cinema 4D)
} satisfies Record<HostIconName, typeof IconSpline>;

export function HostGlyph({
  icon,
  className,
}: {
  icon: HostIconName;
  className?: string;
}) {
  const Icon = HOST_GLYPH_ICONS[icon] ?? IconSpline;
  return <Icon className={cx("inline-flex shrink-0", className)} />;
}

/* --------------------------------------------------------------------------
 * Bilingual copy owned locally so chrome strings never drift with edits to
 * i18n.ts. Velo is branded as the multi-host curve tool, never as an AE-only
 * offline installer.
 * ------------------------------------------------------------------------ */
const CHROME_COPY: Record<
  Language,
  {
    title: string;
    subtitle: string;
    version: string;
    osGroupLabel: string;
    light: string;
    dark: string;
    toLight: string;
    toDark: string;
    langLabel: string;
    reducedMotion: string;
    about: string;
    aboutTitle: string;
    aboutTagline: string;
    aboutIntro: string;
    hostRows: Array<{
      name: string;
      badge: string;
      detail: string;
      tone: ChipColor;
    }>;
    pillars: Array<{ title: string; body: string }>;
    simNote: string;
    close: string;
  }
> = {
  zh: {
    title: "Velo 安装器",
    subtitle: "跨宿主曲线工具 · 离线安装包",
    version: "v1.4.0",
    osGroupLabel: "目标操作系统",
    light: "浅色",
    dark: "深色",
    toLight: "切换为浅色外观",
    toDark: "切换为深色外观",
    langLabel: "切换界面语言",
    reducedMotion: "减少动态效果",
    about: "关于",
    aboutTitle: "关于 Velo 安装器",
    aboutTagline: "跨宿主动画曲线工具 · 多宿主离线安装器",
    aboutIntro:
      "Velo 是一款跨宿主动画曲线工具，把一致的速度曲线与缓动编辑体验带到不同的创作软件中。本安装器是面向多宿主的独立离线安装应用，如实展示各宿主的适配进度。",
    hostRows: [
      {
        name: "After Effects",
        badge: "已发布",
        detail: "v1.4.0 CEP 离线包已发布，可直接安装并享受备份与回滚保护。",
        tone: "lime",
      },
      {
        name: "TouchDesigner",
        badge: "原生组件已就绪",
        detail: "原生 .tox 组件已就绪，可手动导入网络使用；安装器一键写入接入中。",
        tone: "blue",
      },
      {
        name: "Cavalry / Blender / Cinema 4D",
        badge: "适配路线中",
        detail: "三者均在适配路线（规划）阶段，暂无安装包，安装器不会向这些宿主写入文件。",
        tone: "neutral",
      },
    ],
    pillars: [
      {
        title: "纯离线安装",
        body: "安装包在本地核对清单与文件哈希，安装过程完全不需要网络连接。",
      },
      {
        title: "备份与自动回滚",
        body: "替换前完整备份旧面板；写入失败时自动回滚到安装前状态，也可从已校验备份手动恢复。",
      },
      {
        title: "不强制关闭宿主",
        body: "绝不静默退出 After Effects 或任何宿主软件，也不会关闭正在编辑的工程；安装后由你自行重启宿主或重开面板。",
      },
    ],
    simNote: "网页端为纯前端交互模拟：不访问宿主软件，不写入真实磁盘目录。",
    close: "关闭",
  },
  en: {
    title: "Velo Installer",
    subtitle: "Cross-host motion curves · Offline installer package",
    version: "v1.4.0",
    osGroupLabel: "Target operating system",
    light: "Light",
    dark: "Dark",
    toLight: "Switch to light appearance",
    toDark: "Switch to dark appearance",
    langLabel: "Switch interface language",
    reducedMotion: "Reduced motion",
    about: "About",
    aboutTitle: "About Velo Installer",
    aboutTagline: "Cross-host motion curves · Multi-host offline installer",
    aboutIntro:
      "Velo is a cross-host animation curve tool that brings consistent velocity-curve and easing editing to creative software. This installer is a standalone offline app for multiple hosts and reports each host's real adapter stage honestly.",
    hostRows: [
      {
        name: "After Effects",
        badge: "Released",
        detail: "The v1.4.0 CEP offline package is released and installable, with backup and rollback.",
        tone: "lime",
      },
      {
        name: "TouchDesigner",
        badge: "Native component ready",
        detail: "The native .tox COMP is ready to drag into a network manually; one-click install integration is in progress.",
        tone: "blue",
      },
      {
        name: "Cavalry / Blender / Cinema 4D",
        badge: "On roadmap",
        detail: "All three are on the adaptation roadmap (planned) — no package exists yet and nothing is written to these hosts.",
        tone: "neutral",
      },
    ],
    pillars: [
      {
        title: "100% offline install",
        body: "Packages are verified locally against their manifest and file hashes — no network connection is required.",
      },
      {
        title: "Backup & auto-rollback",
        body: "Existing panels are backed up before replacement. Failed writes roll back automatically, and verified backups can be restored manually.",
      },
      {
        title: "Never force-quits hosts",
        body: "Never silently quits After Effects or any other host app, and never closes open projects. Restart the host or reopen the panel on your own terms.",
      },
    ],
    simNote: "Web preview is a pure front-end simulation: it never touches host apps or real folders.",
    close: "Close",
  },
};

const PILLAR_ICONS = [IconPackage, IconShieldCheck, IconLockKeyhole] as const;

/* --------------------------------------------------------------------------
 * TopBar — Velo multi-host brand + OS, theme, language, motion & about controls
 * ------------------------------------------------------------------------ */
export function TopBar({
  lang,
  dark,
  reducedMotion,
  os,
  onToggleDark,
  onToggleLang,
  onToggleMotion,
  onOsChange,
  onOpenAbout,
  liveMode,
}: TopBarProps) {
  const copy = CHROME_COPY[lang];

  return (
    <header className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-separator-border bg-background-primary-default px-4 py-3 text-text-primary sm:px-6">
      {/* Left: Velo brand block */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="kubai-surface flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-500 text-text-white shadow-xs">
          <IconSpline className="size-6 text-text-white" aria-hidden />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title-2-semibold tracking-tight text-text-primary">
              {copy.title}
            </h1>
            <Chip variant="caption" color="blue" className="tabular-nums">
              {copy.version}
            </Chip>
            {liveMode?.live ? (
              <Chip variant="caption" color="lime">
                {lang === "zh" ? "实时安装模式 · 写入真实目录" : "Live install · writes to target"}
              </Chip>
            ) : (
              <Chip variant="caption" color="yellow">
                {lang === "zh" ? "交互预览 · 不写入磁盘" : "Preview · no disk writes"}
              </Chip>
            )}
          </div>
          <p className="text-body-2-regular text-text-secondary">{copy.subtitle}</p>
        </div>
      </div>

      {/* Right: chrome controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={copy.osGroupLabel}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-separator-border bg-background-secondary-default p-1"
        >
          <Button
            type="button"
            size="small"
            variant={os === "macos" ? "primary" : "secondary"}
            aria-pressed={os === "macos"}
            onClick={() => onOsChange("macos")}
          >
            macOS
          </Button>
          <Button
            type="button"
            size="small"
            variant={os === "windows" ? "primary" : "secondary"}
            aria-pressed={os === "windows"}
            onClick={() => onOsChange("windows")}
          >
            Windows
          </Button>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="small"
          leadingIcon={dark ? IconSun : IconMoon}
          onClick={onToggleDark}
          aria-label={dark ? copy.toLight : copy.toDark}
          title={dark ? copy.toLight : copy.toDark}
        >
          {dark ? copy.light : copy.dark}
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="small"
          leadingIcon={IconLanguages}
          onClick={onToggleLang}
          aria-label={copy.langLabel}
          title={copy.langLabel}
        >
          {lang === "zh" ? "English" : "中文"}
        </Button>

        <Button
          type="button"
          variant={reducedMotion ? "primary" : "secondary"}
          size="small"
          leadingIcon={IconCirclePause}
          onClick={onToggleMotion}
          aria-pressed={reducedMotion}
          title={copy.reducedMotion}
        >
          {copy.reducedMotion}
        </Button>

        {liveMode?.supported ? (
            <Button variant={liveMode.live ? "secondary" : "secondary"} size="small" onClick={liveMode.onToggle}>
              {liveMode.live ? (lang === "zh" ? "预览模拟" : "Preview demo") : (lang === "zh" ? "返回实时安装" : "Back to live")}
            </Button>
          ) : null}
          <Button
          type="button"
          variant="secondary"
          size="small"
          leadingIcon={IconInfo}
          onClick={onOpenAbout}
        >
          {copy.about}
        </Button>
      </div>
    </header>
  );
}

/* --------------------------------------------------------------------------
 * FooterBar — thin bottom status strip
 * ------------------------------------------------------------------------ */
export function FooterBar({
  lang,
  stage,
  statusText,
  statusTone,
  supportedCount,
  plannedCount,
}: FooterBarProps) {
  const autoDot: "green" | "yellow" | "indigo" =
    stage === "error"
      ? "yellow"
      : stage === "detecting" || stage === "installing" || stage === "rollingBack"
        ? "indigo"
        : "green";
  const dotColor = statusTone ?? autoDot;

  const summary =
    lang === "zh"
      ? `已支持宿主 ${supportedCount} 个 · 适配路线 ${plannedCount} 个 · 纯离线安装，不静默关闭宿主软件`
      : `${supportedCount} supported hosts · ${plannedCount} on the roadmap · Offline install only — never silently closes host apps`;

  return (
    <footer className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-t border-separator-border bg-background-primary-default px-4 py-2.5 text-caption-1-regular text-text-secondary sm:px-6">
      <div
        role="status"
        aria-live="polite"
        className="flex min-w-0 items-center gap-2"
      >
        <StatusDot color={dotColor} className="shrink-0" />
        <span className="truncate" title={statusText}>
          {statusText}
        </span>
      </div>
      <p className="ms-auto text-end text-caption-1-regular text-text-tertiary tabular-nums">
        {summary}
      </p>
    </footer>
  );
}

/* --------------------------------------------------------------------------
 * AboutModal — controlled BoardUI Modal describing Velo & safety guarantees
 * ------------------------------------------------------------------------ */
export function AboutModal({ lang, isOpen, onOpenChange }: InfoModalProps) {
  const copy = CHROME_COPY[lang];

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      aria-label={copy.aboutTitle}
    >
      <ModalHeader
        title={copy.aboutTitle}
        description={copy.aboutTagline}
        icon={IconSpline}
        closeLabel={copy.close}
      />
      <ModalBody>
        <div className="flex flex-col gap-4 text-text-primary">
          <p className="text-body-2-regular text-text-secondary">{copy.aboutIntro}</p>

          <ul className="flex flex-col gap-2">
            {copy.hostRows.map((row) => (
              <li
                key={row.name}
                className="flex items-start justify-between gap-4 rounded-lg border border-separator-border bg-background-secondary-default px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-body-2-medium text-text-primary">{row.name}</div>
                  <p className="mt-1 text-caption-1-regular text-text-secondary">
                    {row.detail}
                  </p>
                </div>
                <span className="shrink-0 text-caption-1-regular text-text-secondary">{row.badge}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2">
            {copy.pillars.map((pillar, index) => {
              const Icon = PILLAR_ICONS[index] ?? IconShieldCheck;
              return (
                <div key={pillar.title} className="flex items-start gap-3">
                  <span className="mt-0 flex size-8 shrink-0 items-center justify-center rounded-lg bg-notification-information-background text-notification-information-foreground">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <div className="text-body-2-medium text-text-primary">{pillar.title}</div>
                    <p className="text-caption-1-regular text-text-secondary">{pillar.body}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="rounded-lg bg-background-secondary-default px-3 py-2 text-caption-1-regular text-text-tertiary">
            {copy.simNote}
          </p>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button
          type="button"
          variant="primary"
          size="small"
          onClick={() => onOpenChange(false)}
        >
          {copy.close}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
