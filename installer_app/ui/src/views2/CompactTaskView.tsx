import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import type { CompactTaskViewProps } from "@/contracts";
import { RADIUS, TAILWIND_SCALE } from "@/designTokens";
import { Button } from "@/components/base/buttons/button";
import { ProgressBar } from "@/components/base/progress/progress";
import { RollingNumber } from "@/components/ui/rolling-number";
import { HostGlyph } from "@/components/AppChrome";
import {
  IconCircleCheck,
  IconCircleX,
  IconFolder,
  IconInfo,
  IconShieldCheck,
  IconTriangleAlert,
} from "@/icons";
import { cx } from "@/utils/cx";
import { ProgressiveOptions } from "./ProgressiveOptions";

const COPY = {
  zh: {
    currentVersion: "当前版本",
    offlinePackage: "离线包",
    notInstalled: "未安装",
    shaVerified: "已校验",
    payloadBad: "离线包校验未通过",
    location: "安装位置",
    resetDefault: "恢复默认",
    browse: "选择",
    details: "详情",
    hideDetails: "收起详情",
    guide: "指南",
    successMessage: "安装完成。请重启 After Effects。",
    restoredMessage: "备份已恢复。请重启 After Effects。",
    idleReady: "离线包已校验，随时可以安装",
    genericError: "操作未完成，请重试",
    progressLabel: "安装进度",
    restoreBackup: "恢复备份",
    openFolder: "打开目录",
    restoreAction: "恢复",
    autoBackupNote: "恢复前会自动备份当前版本",
    install: "安装 Velo",
    update: "更新 Velo",
    reinstall: "重新安装",
    installing: "安装中…",
    restoring: "正在恢复…",
    inProgress: "接入中",
    defaultDir: "默认目录",
    noWriteNote: "暂未开放，不会向此目录写入文件",
    comingSoon: "即将开放",
    futureRelease: "后续版本开放",
  },
  en: {
    currentVersion: "Current version",
    offlinePackage: "Offline package",
    notInstalled: "Not installed",
    shaVerified: "verified",
    payloadBad: "Offline package failed verification",
    location: "Install location",
    resetDefault: "Reset default",
    browse: "Browse",
    details: "Details",
    hideDetails: "Hide details",
    guide: "Guide",
    successMessage: "Installation complete. Restart After Effects.",
    restoredMessage: "Backup restored. Restart After Effects.",
    idleReady: "Offline package verified and ready to install",
    genericError: "Could not complete. Please try again.",
    progressLabel: "Installation progress",
    restoreBackup: "Restore backup",
    openFolder: "Open folder",
    restoreAction: "Restore",
    autoBackupNote: "Current version is backed up automatically before restoring",
    install: "Install Velo",
    update: "Update Velo",
    reinstall: "Reinstall",
    installing: "Installing…",
    restoring: "Restoring…",
    inProgress: "In progress",
    defaultDir: "Default folder",
    noWriteNote: "Not available yet — nothing is written to this folder",
    comingSoon: "Coming soon",
    futureRelease: "Future release",
  },
} as const;

const CARD_STYLE = { borderRadius: RADIUS.card } as const;
const CONTROL_STYLE = { borderRadius: RADIUS.control } as const;

function formatVersion(value: string): string {
  const clean = value.trim().replace(/^v/i, "");
  if (!clean) return value;
  return /^\d/.test(clean) ? `v${clean}` : value;
}

function compareVersions(a: string, b: string): number {
  const pa = a
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => parseInt(part, 10) || 0);
  const pb = b
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => parseInt(part, 10) || 0);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function blockerMessage(blocker: string, zh: boolean): string {
  switch (blocker) {
    case "path":
      return zh ? "请选择安装目录" : "Choose an install folder";
    case "permission":
      return zh ? "此目录没有写入权限，请选择其他目录" : "No write permission · Choose another folder";
    case "payload":
      return zh ? "离线包校验未通过，无法安装" : "Offline package failed verification";
    case "unsupported":
      return zh ? "此宿主暂未开放安装" : "Installation is not available for this host";
    default:
      return blocker;
  }
}

function readReducedMotion(): boolean {
  const classReduced =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("reduce-motion");
  const mediaReduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return classReduced || mediaReduced;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(readReducedMotion);

  useEffect(() => {
    const update = () => setReduced(readReducedMotion());
    update();

    const media =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    media?.addEventListener("change", update);

    const observer =
      typeof MutationObserver !== "undefined" && typeof document !== "undefined"
        ? new MutationObserver(update)
        : null;
    if (observer && typeof document !== "undefined") {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }

    return () => {
      media?.removeEventListener("change", update);
      observer?.disconnect();
    };
  }, []);

  return reduced;
}

const formatPercent = (n: number) => `${String(Math.round(n))}%`;

export function CompactTaskView(props: CompactTaskViewProps) {
  const {
    lang,
    host,
    os,
    installed,
    stage,
    percent,
    statusMessage,
    error,
    blocker,
    options,
    onOptionsChange,
    pathText,
    onPathChange,
    onInstall,
    onRestore,
    onOpenGuide,
    backups,
    payloadOk,
    onPickFolder,
    onRevealInFinder,
  } = props;

  const zh = lang === "zh";
  const copy = zh ? COPY.zh : COPY.en;
  const reducedMotion = useReducedMotion();

  const [backupsOpen, setBackupsOpen] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const pathInputId = useId();
  const pathErrorId = useId();
  const backupListId = useId();

  useEffect(() => {
    setShowRaw(false);
  }, [stage, error]);

  useEffect(() => {
    setBackupsOpen(false);
  }, [host.id]);

  const isSupported = host.stage === "supported";
  const isBusy = stage === "detecting" || stage === "installing" || stage === "rollingBack";
  const clampedPercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const targetLabel = formatVersion(host.targetVersion);
  const packageLabel = zh ? host.packageFormat : (host.packageFormatEn ?? host.packageFormat);
  const defaultDir = host.defaultPaths[os];
  const isOlderInstalled = Boolean(installed && compareVersions(installed, host.targetVersion) < 0);

  const isPartial = stage === "success" && error !== null;
  const isFailure =
    !isPartial && (stage === "error" || (error !== null && error.replaced === false));

  const isRestoringRun =
    stage === "rollingBack" || (isBusy && /恢复|restor/i.test(statusMessage));
  let primaryLabel: string = copy.install;
  if (isBusy) {
    primaryLabel = isRestoringRun ? copy.restoring : copy.installing;
  } else if (!installed) {
    primaryLabel = copy.install;
  } else if (compareVersions(installed, host.targetVersion) < 0) {
    primaryLabel = copy.update;
  } else {
    primaryLabel = copy.reinstall;
  }

  const showBackups = isSupported && backupsOpen && backups.length > 0 && !isBusy;
  const blockerText = blocker ? blockerMessage(blocker, zh) : "";
  const packageValue = `${targetLabel} · SHA-256 ${copy.shaVerified}`;

  const headerNode = (
    <div className="flex min-w-0 items-center gap-2">
      <HostGlyph icon={host.icon} className="size-4 shrink-0 text-text-secondary" />
      <h2 className={cx("shrink-0", TAILWIND_SCALE.title)}>{host.name}</h2>
      <span
        className={cx("min-w-0 truncate", TAILWIND_SCALE.caption)}
        title={packageLabel}
      >
        {packageLabel}
      </span>
    </div>
  );

  let statusNode: ReactNode;
  if (!isSupported) {
    statusNode = (
      <ul className="flex h-full flex-col justify-center gap-2 overflow-hidden px-3">
        {host.roadmap[lang].slice(0, 2).map((item) => (
          <li
            key={item}
            className="flex items-start gap-2 text-body-2-regular text-text-secondary"
          >
            <span aria-hidden className="shrink-0 text-text-tertiary">
              ·
            </span>
            <span className="line-clamp-2 min-w-0 flex-1">{item}</span>
          </li>
        ))}
      </ul>
    );
  } else if (isBusy) {
    const busyText = statusMessage || primaryLabel;
    statusNode = (
      <div className="flex h-full flex-col justify-center gap-3">
        <ProgressBar
          value={clampedPercent}
          showValueLabel={false}
          size="sm"
          aria-label={copy.progressLabel}
          className="gap-0"
        />
        <div className="flex items-center justify-between gap-4">
          <p className={cx("min-w-0 flex-1 truncate", TAILWIND_SCALE.caption)} title={busyText}>
            {busyText}
          </p>
          <span className="w-12 shrink-0 text-right tabular-nums text-caption-1-medium text-text-primary">
            {reducedMotion ? (
              `${String(Math.round(clampedPercent))}%`
            ) : (
              <span className="tabular-nums">
                <RollingNumber value={clampedPercent} format={formatPercent} />
              </span>
            )}
          </span>
        </div>
      </div>
    );
  } else if (showRaw && error) {
    statusNode = (
      <div
        className="flex h-full items-start gap-2 overflow-hidden rounded-lg bg-background-secondary-default p-2"
        style={CONTROL_STYLE}
      >
        <pre className="h-full overflow-auto whitespace-pre-wrap font-mono text-caption-1-regular min-w-0 flex-1 break-words text-text-secondary">
          {error.raw || error.detail}
        </pre>
        <Button
          variant="secondary"
          size="small"
          onClick={() => setShowRaw(false)}
          className="shrink-0 rounded-lg"
          style={CONTROL_STYLE}
        >
          {copy.hideDetails}
        </Button>
      </div>
    );
  } else if (isPartial || isFailure) {
    const detailText = error?.detail || error?.title || statusMessage || copy.genericError;
    statusNode = (
      <div
        className={cx(
          "flex h-full items-center gap-3 overflow-hidden px-3 py-2",
          TAILWIND_SCALE.innerBlock,
        )}
        style={CONTROL_STYLE}
      >
        {isPartial ? (
          <IconTriangleAlert aria-hidden className="size-4 shrink-0 text-status-yellow-text" />
        ) : (
          <IconCircleX aria-hidden className="size-4 shrink-0 text-status-rose-text" />
        )}
        <p
          className="line-clamp-2 min-w-0 flex-1 text-body-2-regular text-text-primary"
          title={detailText}
        >
          {detailText}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {error?.kind === "debugPref" ? (
            <Button
              variant="ghost"
              size="small"
              onClick={onOpenGuide}
              className="bg-transparent text-text-secondary shadow-none hover:bg-background-secondary-default rounded-lg"
              style={CONTROL_STYLE}
            >
              {copy.guide}
            </Button>
          ) : null}
          {error ? (
            <Button
              variant="secondary"
              size="small"
              onClick={() => setShowRaw((prev) => !prev)}
              className="rounded-lg"
              style={CONTROL_STYLE}
            >
              {copy.details}
            </Button>
          ) : null}
        </div>
      </div>
    );
  } else if (stage === "success" || stage === "restored") {
    statusNode = (
      <div
        className={cx("flex h-full items-center gap-2 px-3 py-2", TAILWIND_SCALE.innerBlock)}
        style={CONTROL_STYLE}
      >
        <IconCircleCheck aria-hidden className="size-4 shrink-0 text-status-lime-text" />
        <p role="status" className="min-w-0 flex-1 truncate text-body-2-medium text-text-primary">
          {stage === "restored" ? copy.restoredMessage : copy.successMessage}
        </p>
      </div>
    );
  } else {
    const idleText = !payloadOk ? copy.payloadBad : statusMessage || copy.idleReady;
    statusNode = (
      <div className="flex h-full items-center gap-2 px-3">
        {payloadOk ? (
          <IconShieldCheck aria-hidden className="size-4 shrink-0 text-text-secondary" />
        ) : (
          <IconInfo aria-hidden className="size-4 shrink-0 text-status-rose-text" />
        )}
        <p className={cx("min-w-0 flex-1 truncate", TAILWIND_SCALE.muted)} title={idleText}>
          {idleText}
        </p>
      </div>
    );
  }

  return (
    <div className="px-4 pt-2 pb-4">
      <section
        className={cx("velo-card flex flex-col p-4", TAILWIND_SCALE.card)}
        style={CARD_STYLE}
      >
        {headerNode}

        {isSupported ? (
          <>
            <div className="mt-2 space-y-1">
              <div className="flex items-baseline gap-4">
                <span className={cx("w-24 shrink-0 truncate", TAILWIND_SCALE.caption)}>
                  {copy.currentVersion}
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={cx(TAILWIND_SCALE.body, TAILWIND_SCALE.nums)}>
                    {installed ? formatVersion(installed) : copy.notInstalled}
                  </span>
                  {isOlderInstalled ? (
                    <span className={cx(TAILWIND_SCALE.caption, TAILWIND_SCALE.nums)}>
                      {zh ? `将升级到 ${targetLabel}` : `Upgrade to ${targetLabel}`}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-baseline gap-4">
                <span className={cx("w-24 shrink-0 truncate", TAILWIND_SCALE.caption)}>
                  {copy.offlinePackage}
                </span>
                {payloadOk ? (
                  <span
                    className={cx(
                      "min-w-0 flex-1 truncate",
                      TAILWIND_SCALE.body,
                      TAILWIND_SCALE.nums,
                    )}
                    title={packageValue}
                  >
                    {packageValue}
                  </span>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-body-2-regular text-status-rose-text">
                    {copy.payloadBad}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor={pathInputId} className={TAILWIND_SCALE.label}>
                  {copy.location}
                </label>
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => onPathChange(host.defaultPaths[os])}
                  className="bg-transparent text-text-secondary shadow-none hover:bg-background-secondary-default rounded-lg"
                  style={CONTROL_STYLE}
                >
                  {copy.resetDefault}
                </Button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div
                  className={cx(
                    "flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-background-primary-default px-3 transition-colors",
                    blocker
                      ? "border-status-rose-text"
                      : "border-border-button-default focus-within:border-border-focus-ring",
                  )}
                  style={CONTROL_STYLE}
                >
                  <IconFolder aria-hidden className="size-4 shrink-0 text-text-secondary" />
                  <input
                    id={pathInputId}
                    type="text"
                    dir="ltr"
                    value={pathText}
                    disabled={isBusy}
                    title={pathText}
                    aria-invalid={Boolean(blocker)}
                    aria-describedby={blocker ? pathErrorId : undefined}
                    onChange={(e) => onPathChange(e.target.value)}
                    className="min-w-0 flex-1 bg-transparent font-normal text-body-2-regular text-text-primary outline-none placeholder:text-text-tertiary disabled:cursor-not-allowed"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="medium"
                  disabled={isBusy}
                  onClick={() => {
                    if (onPickFolder) {
                      onPickFolder();
                    } else {
                      onPathChange(pathText);
                    }
                  }}
                  className="shrink-0 rounded-lg"
                  style={CONTROL_STYLE}
                >
                  {copy.browse}
                </Button>
              </div>
              {blocker ? (
                <p
                  id={pathErrorId}
                  role="alert"
                  title={blockerText}
                  className="mt-1 text-caption-1-regular text-status-rose-text truncate"
                >
                  {blockerText}
                </p>
              ) : null}
            </div>

            <div className="mt-4">
              <ProgressiveOptions
                lang={lang}
                host={host}
                options={options}
                onOptionsChange={onOptionsChange}
                disabled={isBusy}
              />
            </div>
          </>
        ) : (
          <div className="mt-2 space-y-2">
            <div className="flex items-baseline gap-4">
              <span className={cx("w-24 shrink-0 truncate", TAILWIND_SCALE.caption)}>
                {copy.currentVersion}
              </span>
              <span className={cx("min-w-0 flex-1 truncate", TAILWIND_SCALE.body, TAILWIND_SCALE.nums)}>
                {installed
                  ? formatVersion(installed)
                  : host.stage === "inProgress"
                    ? copy.inProgress
                    : copy.notInstalled}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <span className={cx("w-24 shrink-0 truncate", TAILWIND_SCALE.caption)}>
                {copy.defaultDir}
              </span>
              <p
                dir="ltr"
                title={defaultDir}
                className={cx("min-w-0 flex-1 truncate", TAILWIND_SCALE.body, TAILWIND_SCALE.nums)}
              >
                {defaultDir}
              </p>
            </div>
          </div>
        )}

        <div className="mt-4 mb-4 h-24 overflow-hidden">
          {isSupported && showBackups ? (
            <div id={backupListId} className="flex h-full flex-col rounded-lg bg-background-secondary-default p-2">
              <div className="flex items-center justify-between px-2 pb-1 text-caption-1-regular text-text-secondary">
                <span className="truncate">{copy.autoBackupNote}</span>
                <button type="button" onClick={() => setBackupsOpen(false)} className="shrink-0 text-caption-1-medium text-text-primary underline-offset-2 hover:underline">{zh ? "收起" : "Hide"}</button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
{backups.map((b) => (
                <button
                  key={b.id || b.path}
                  type="button"
                  disabled={isBusy}
                  title={b.path}
                  onClick={() => {
                    onRestore(b.path);
                    setBackupsOpen(false);
                  }}
                  className="velo-row flex w-full items-center justify-between rounded-lg px-3 py-2 text-left"
                  style={CONTROL_STYLE}
                >
                  <span className="min-w-0 truncate tabular-nums text-body-2-regular text-text-primary">
                    {formatVersion(b.sourceVersion)} · {b.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                  <span className="shrink-0 text-caption-1-regular text-text-secondary">
                    {copy.restoreAction}
                  </span>
                </button>
              ))}
              </div>
            </div>
          ) : (
            statusNode
          )}
        </div>

        {isSupported ? (
          <div className="mt-auto flex items-center justify-between gap-4 border-t border-border-button-default pt-4">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="small"
                disabled={backups.length === 0 || isBusy}
                aria-expanded={showBackups}
                aria-controls={backupListId}
                onClick={() => setBackupsOpen((prev) => !prev)}
                className="bg-transparent text-text-secondary shadow-none hover:bg-background-secondary-default rounded-lg"
                style={CONTROL_STYLE}
              >
                {copy.restoreBackup}
              </Button>
              {onRevealInFinder ? (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={!pathText.trim()}
                  onClick={() => onRevealInFinder(pathText)}
                  className="bg-transparent text-text-secondary shadow-none hover:bg-background-secondary-default rounded-lg"
                  style={CONTROL_STYLE}
                >
                  {copy.openFolder}
                </Button>
              ) : null}
            </div>
            <Button
              variant="primary"
              size="medium"
              disabled={isBusy || Boolean(blocker) || !payloadOk}
              onClick={onInstall}
              className="min-w-32 shrink-0 rounded-lg"
              style={CONTROL_STYLE}
            >
              {primaryLabel}
            </Button>
          </div>
        ) : (
          <div className="mt-auto flex items-center justify-between gap-4 border-t border-border-button-default pt-4">
            <p className="min-w-0 text-caption-1-regular text-text-secondary">
              {copy.noWriteNote}
            </p>
            <Button
              variant="primary"
              size="medium"
              disabled
              className="min-w-32 shrink-0 rounded-lg"
              style={CONTROL_STYLE}
            >
              {host.stage === "inProgress" ? copy.comingSoon : copy.futureRelease}
            </Button>
          </div>
        )}

      </section>
    </div>
  );
}
