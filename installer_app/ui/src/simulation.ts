import type {
  BackupRecord,
  ErrorDescriptor,
  ErrorKind,
  HostDefinition,
  HostId,
  Language,
  RunStage,
  Scenario,
} from "./contracts";

export type {
  Scenario,
  ErrorDescriptor,
  BackupRecord,
  RunStage,
} from "./contracts";

export const SCENARIOS: Scenario[] = [
  "success",
  "writeFail",
  "permission",
  "payload",
  "debugPref",
];

/** Pure in-memory simulation state seeds. Never touches the real file system. */
export function initialInstalledByHost(): Partial<Record<HostId, string>> {
  return { afterEffects: "1.3.2" };
}

const SEED_BACKUPS: BackupRecord[] = [
  {
    id: "velo-backup-0003",
    hostId: "afterEffects",
    sourceVersion: "1.3.2",
    createdAt: "2026-12-28 14:32",
  },
  {
    id: "velo-backup-0002",
    hostId: "afterEffects",
    sourceVersion: "1.2.0",
    createdAt: "2026-11-16 10:18",
  },
  {
    id: "velo-backup-0001",
    hostId: "afterEffects",
    sourceVersion: "1.1.0",
    createdAt: "2026-10-04 09:45",
  },
];

export function initialBackups(): BackupRecord[] {
  return SEED_BACKUPS.map((item) => ({ ...item }));
}

let backupSequence = SEED_BACKUPS.length;

function nextBackupRecord(hostId: HostId, sourceVersion: string): BackupRecord {
  backupSequence += 1;
  const stamp = String(Date.now()).slice(-6);
  const now = new Date(Date.now());
  const pad = (n: number) => String(n).padStart(2, "0");
  const createdAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return {
    id: `velo-backup-${String(backupSequence).padStart(4, "0")}-${stamp}`,
    hostId,
    sourceVersion,
    createdAt,
  };
}

/**
 * Language-independent pre-flight blocker code, or null when clear to run.
 * Codes: 'unsupported' | 'path' | 'permission' | 'payload'.
 */
export function computeBlocker(
  host: HostDefinition,
  pathText: string,
  scenario: Scenario,
  payloadRepaired: boolean,
): string | null {
  if (host.stage !== "supported") return "unsupported";
  const trimmed = pathText.trim();
  if (!trimmed) return "path";
  const lower = trimmed.toLowerCase();
  if (
    scenario === "permission" ||
    lower.includes("readonly") ||
    lower.includes("read-only")
  ) {
    return "permission";
  }
  if (scenario === "payload" && !payloadRepaired) return "payload";
  return null;
}

export function describeSimError(
  kind: ErrorKind,
  lang: Language,
  replaced: boolean,
): ErrorDescriptor {
  const zh = lang === "zh";
  switch (kind) {
    case "payload":
      return {
        kind,
        title: zh ? "安装包校验失败" : "Package verification failed",
        detail: zh
          ? "离线安装包完整性校验未通过，未写入任何文件，现有面板保持不变。请重新获取安装包后重试。"
          : "The offline package failed its integrity check. Nothing was written and the existing panel is unchanged. Download a fresh package and retry.",
        raw:
          "InstallError: Payload SHA-256 mismatch (CSXS/manifest.xml)\n" +
          "verify_payload() aborted before staging. Existing installation left untouched.",
        replaced,
      };
    case "permission":
      return {
        kind,
        title: zh ? "目标目录无写入权限" : "Target folder is not writable",
        detail: zh
          ? "当前用户没有该安装目录的写入权限，安装已在写入文件前停止，现有文件未被修改。请改用用户目录下的默认路径或检查文件夹权限。"
          : "Your user account cannot write to the target folder. Installation stopped before writing any files and existing files are untouched. Use the default per-user folder or check folder permissions.",
        raw:
          "PermissionError [Errno 13] (EACCES): write probe denied for target extensions directory.\n" +
          "install_panel() aborted before atomic replace. No panel files were modified.",
        replaced,
      };
    case "write":
      return {
        kind,
        title: zh ? "写入失败 · 已自动回滚" : "Write failed · Rolled back automatically",
        detail: zh
          ? "写入过程中完整性校验未通过，安装器已自动回滚并恢复原版本，现有面板文件未被改动。可重试安装或手动恢复备份。"
          : "Post-write verification failed. The installer rolled back automatically and restored the previous version; your existing panel files were not changed. You can retry or restore from a backup.",
        raw:
          "OSError: simulated post-write verification failure at replace_panel()\n" +
          "rollback: removed staged files and restored previous version from safety backup\n" +
          "transaction cleanup complete: .velo-install-* removed, existing files unchanged.",
        replaced,
      };
    case "debugPref":
      return {
        kind,
        title: zh
          ? "调试偏好未开启（面板已更新）"
          : "Debug preference off (panel updated)",
        detail: zh
          ? "面板文件已更新到目标版本，但未能自动开启 CEP 调试偏好（PlayerDebugMode）。若重启后未看到面板，请在安装器设置中开启调试偏好或按安装指南手动设置。"
          : "The panel files were updated to the target version, but the CEP debug preference (PlayerDebugMode) could not be enabled automatically. If the panel does not appear after restarting the host, enable unsigned CEP in settings or follow the install guide.",
        raw:
          "Warning: install_panel() completed (panel files replaced successfully), but writing CSXS PlayerDebugMode was declined by the OS.\n" +
          "panel_replaced=True, debug_pref_enabled=False.",
        replaced,
      };
    case "backup":
      return {
        kind,
        title: zh ? "备份不可用或不完整" : "Backup is incomplete or unavailable",
        detail: zh
          ? "所选备份的文件校验未通过，恢复操作已在开始前停止，当前面板未被改动。请选择其它备份或重新安装。"
          : "The selected backup failed file verification. Restore stopped before starting and the current panel is unchanged. Choose another backup or reinstall.",
        raw:
          "InstallError: backup hash manifest mismatch in verify_backup()\n" +
          "restore_backup() aborted before staging. Current installation left untouched.",
        replaced,
      };
    default:
      return {
        kind: "generic",
        title: zh ? "安装未完成" : "Installation did not complete",
        detail: zh
          ? "操作未能完成，临时文件已清理，现有安装保持不变。请重试或查看日志详情。"
          : "The operation did not finish. Temporary files were cleaned up and the existing installation is unchanged. Retry or inspect the raw log.",
        raw:
          "InstallError: Operation did not complete.\n" +
          "Temporary transaction directory removed; existing files remained in place.",
        replaced,
      };
  }
}

/** Cancellable timer slice. Resolves true when elapsed, false when cancelled. */
function wait(ms: number, signal: { cancelled: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.cancelled) {
      resolve(false);
      return;
    }
    const startedAt = Date.now();
    const tick = () => {
      if (signal.cancelled) {
        resolve(false);
        return;
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed >= ms) {
        resolve(true);
        return;
      }
      setTimeout(tick, Math.min(40, ms - elapsed));
    };
    setTimeout(tick, Math.min(40, ms));
  });
}

interface InstallStep {
  delay: number;
  percent: number;
  zh: string;
  en: string;
  log: string;
  phase?: RunStage;
}

export async function runSimulatedInstall(opts: {
  host: HostDefinition;
  scenario: Scenario;
  doBackup: boolean;
  installed: string | null;
  lang: Language;
  pathText?: string;
  allowUnsignedCep?: boolean;
  csxsVersion?: string;
  payloadRepaired?: boolean;
  onProgress: (percent: number, message: string, logLine?: string, phase?: RunStage) => void;
  signal: { cancelled: boolean };
}): Promise<{
  ok: boolean;
  finalStage: RunStage;
  installed: string | null;
  error: ErrorDescriptor | null;
  newBackup?: BackupRecord;
}> {
  const { host, scenario, doBackup, installed, lang, onProgress, signal } = opts;
  const zh = lang === "zh";
  const targetVersion = host.targetVersion;
  const cancelledResult = () => ({
    ok: false,
    finalStage: "idle" as RunStage,
    installed,
    error: null,
  });

  if (signal.cancelled) return cancelledResult();

  const emit = (step: InstallStep): boolean => {
    if (signal.cancelled) return false;
    onProgress(
      step.percent,
      zh ? step.zh : step.en,
      step.log,
      step.phase,
    );
    return !signal.cancelled;
  };

  const runSteps = async (steps: InstallStep[]): Promise<boolean> => {
    for (const step of steps) {
      if (!(await wait(step.delay, signal))) return false;
      if (!emit(step)) return false;
    }
    return !signal.cancelled;
  };

  const willBackup = doBackup && installed !== null;
  const submittedPath = (opts.pathText ?? "").trim() || host.defaultPaths.macos;
  const csxs = opts.csxsVersion ?? "7";
  const prepStep: InstallStep = willBackup
    ? {
        delay: 300,
        percent: 32,
        zh: `正在备份当前版本 v${installed}…`,
        en: `Backing up current version v${installed}…`,
        log: `target=${submittedPath} backup_before_install=true source=${installed}`,
      }
    : {
        delay: 300,
        percent: 32,
        zh: "首次安装，正在准备暂存目录…",
        en: "Fresh install — preparing staging folder…",
        log: `target=${submittedPath} backup_before_install=skipped`,
      };

  const makeNewBackup = (): BackupRecord | undefined =>
    willBackup && installed !== null
      ? nextBackupRecord(host.id, installed)
      : undefined;

  if (scenario === "payload" && !opts.payloadRepaired) {
    const steps: InstallStep[] = [
      {
        delay: 550,
        percent: 8,
        zh: `正在检测 ${host.name} 安装目录…`,
        en: `Checking ${host.name} install folder…`,
        log: `scenario=payload host=${host.id}`,
      },
      {
        delay: 600,
        percent: 20,
        zh: "正在计算离线安装包 SHA-256 校验和…",
        en: "Computing payload SHA-256 checksums…",
        log: "verify_payload(): hashing package files",
      },
      {
        delay: 650,
        percent: 32,
        zh: "发现安装包文件哈希与清单不一致…",
        en: "Package hash differs from manifest…",
        log: "checksum mismatch: manifest expectation != actual",
      },
      {
        delay: 550,
        percent: 38,
        zh: "已停止安装并清理校验临时文件（未写入目标目录）…",
        en: "Stopping and cleaning temp files (nothing written to target)…",
        log: "payload rejected before staging; existing files untouched",
      },
    ];
    if (!(await runSteps(steps))) return cancelledResult();
    return {
      ok: false,
      finalStage: "error",
      installed,
      error: describeSimError("payload", lang, false),
    };
  }

  if (scenario === "permission") {
    const steps: InstallStep[] = [
      {
        delay: 550,
        percent: 8,
        zh: `正在检测 ${host.name} 安装目录…`,
        en: `Checking ${host.name} install folder…`,
        log: `scenario=permission host=${host.id}`,
      },
      {
        delay: 600,
        percent: 20,
        zh: "离线安装包校验通过",
        en: "Offline package verified",
        log: "verify_payload(): OK",
      },
      {
        delay: 600,
        percent: 30,
        zh: "正在探测目标目录写入权限…",
        en: "Probing write permission on target folder…",
        log: "write_probe() -> EACCES",
      },
      {
        delay: 600,
        percent: 35,
        zh: "写入权限不足，未修改任何现有文件",
        en: "Permission denied — no existing files modified",
        log: "aborting before atomic replace",
      },
    ];
    if (!(await runSteps(steps))) return cancelledResult();
    return {
      ok: false,
      finalStage: "error",
      installed,
      error: describeSimError("permission", lang, false),
    };
  }

  if (scenario === "writeFail") {
    const steps: InstallStep[] = [
      {
        delay: 300,
        percent: 8,
        zh: `正在检测 ${host.name} 安装目录…`,
        en: `Checking ${host.name} install folder…`,
        log: `scenario=writeFail host=${host.id}`,
      },
      {
        delay: 300,
        percent: 20,
        zh: "离线安装包校验通过",
        en: "Offline package verified",
        log: "verify_payload(): OK",
      },
      { ...prepStep, delay: 300 },
      {
        delay: 300,
        percent: 50,
        zh: "正在写入面板文件…",
        en: "Writing panel files…",
        log: `writing payload ${host.packageFormat} -> target`,
      },
      {
        delay: 300,
        percent: 66,
        zh: "写入后校验失败，准备回滚…",
        en: "Post-write verification failed — preparing rollback…",
        log: "replace_panel() verify failed; entering rollingBack",
        phase: "rollingBack",
      },
      {
        delay: 250,
        percent: 76,
        zh: "正在回滚：移除已写入的不完整文件…",
        en: "Rolling back: removing incomplete staged files…",
        phase: "rollingBack",
        log: "runStage=rollingBack step=1/3 remove partial target",
      },
      {
        delay: 250,
        percent: 86,
        zh: installed
          ? `正在回滚：从安全备份恢复 v${installed}…`
          : "正在回滚：清理首次安装残留目录…",
        en: installed
          ? `Rolling back: restoring v${installed} from safety backup…`
          : "Rolling back: cleaning fresh-install staging…",
        log: "runStage=rollingBack step=2/3 restore previous state",
      },
      {
        delay: 250,
        percent: 94,
        zh: "回滚完成：已恢复原状，现有文件未被改动",
        en: "Rollback complete: previous state restored, existing files unchanged",
        log: "runStage=rollingBack step=3/3 rollback verified",
        phase: "rollingBack",
      },
    ];
    if (!(await runSteps(steps))) return cancelledResult();
    await wait(150, signal);
    if (signal.cancelled) return cancelledResult();
    return {
      ok: false,
      finalStage: "error",
      installed,
      error: describeSimError("write", lang, false),
    };
  }

  if (scenario === "debugPref") {
    const steps: InstallStep[] = [
      {
        delay: 260,
        percent: 8,
        zh: `正在检测 ${host.name} 安装目录…`,
        en: `Checking ${host.name} install folder…`,
        log: `scenario=debugPref host=${host.id}`,
      },
      {
        delay: 260,
        percent: 20,
        zh: "离线安装包校验通过",
        en: "Offline package verified",
        log: "verify_payload(): OK",
      },
      { ...prepStep, delay: 260 },
      {
        delay: 300,
        percent: 52,
        zh: "正在写入面板文件到目标目录…",
        en: "Writing panel files to target folder…",
        log: `install_panel() -> v${targetVersion}`,
      },
      {
        delay: 300,
        percent: 72,
        zh: "写入后文件哈希校验通过",
        en: "Post-write file hashes verified",
        log: "verify_written_files(): OK",
      },
      {
        delay: 260,
        percent: 88,
        zh: `面板文件已更新至 v${targetVersion}`,
        en: `Panel files updated to v${targetVersion}`,
        log: `panel_replaced=true version=${targetVersion}`,
      },
      {
        delay: 260,
        percent: 96,
        zh: `正在为 CSXS.${csxs} 开启 PlayerDebugMode 调试偏好…`,
        en: `Attempting to enable PlayerDebugMode for CSXS.${csxs}…`,
        log: `set_csxs_debug_mode(CSXS.${csxs}) -> PlayerDebugMode denied by simulated OS`,
      },
      {
        delay: 240,
        percent: 100,
        zh: `面板已更新至 v${targetVersion}，但调试偏好未自动开启`,
        en: `Panel updated to v${targetVersion}, but debug preference is not enabled`,
        log: "debug_pref_enabled=false panel_replaced=true",
      },
    ];
    if (!(await runSteps(steps))) return cancelledResult();
    const backupRecord = makeNewBackup();
    return {
      ok: true,
      finalStage: "success",
      installed: targetVersion,
      error: { ...describeSimError("debugPref", lang, true), raw: `${describeSimError("debugPref", lang, true).raw}\nCSXS version selected: ${csxs} (allowUnsignedCep=${opts.allowUnsignedCep === true})` },
      ...(backupRecord ? { newBackup: backupRecord } : {}),
    };
  }

  // scenario === "success"
  const steps: InstallStep[] = [
    {
      delay: 280,
      percent: 8,
      zh: `正在检测 ${host.name} 安装目录…`,
      en: `Checking ${host.name} install folder…`,
      log: `scenario=success host=${host.id} target=v${targetVersion}`,
    },
    {
      delay: 280,
      percent: 20,
      zh: "离线安装包与清单校验通过",
      en: "Offline package and manifest verified",
      log: "verify_payload(): OK (SHA-256 matched)",
    },
    { ...prepStep, delay: 280 },
    {
      delay: 330,
      percent: 52,
      zh: `正在写入 v${targetVersion} 面板文件…`,
      en: `Writing v${targetVersion} panel files…`,
      log: `install_panel() -> ${host.shortName} extensions folder`,
    },
    {
      delay: 330,
      percent: 72,
      zh: "写入后文件哈希校验通过",
      en: "Post-write file hashes verified",
      log: "verify_written_files(): all hashes match",
    },
    ...(opts.allowUnsignedCep
      ? [{
          delay: 240,
          percent: 80,
          zh: `正在为 CSXS.${csxs} 写入 PlayerDebugMode 调试偏好…`,
          en: `Setting PlayerDebugMode for CSXS.${csxs}…`,
          log: `set_csxs_debug_mode(CSXS.${csxs}, true) -> OK`,
        }]
      : []),
    {
      delay: 280,
      percent: 88,
      zh: "正在清理临时安装目录…",
      en: "Cleaning temporary install directory…",
      log: "cleanup(.velo-install-*) -> OK",
    },
    {
      delay: 300,
      percent: 100,
      zh: `安装完成（v${targetVersion}）· 请重启 ${host.shortName}`,
      en: `Install complete (v${targetVersion}) · Restart ${host.shortName}`,
      log: `done version=${targetVersion}`,
    },
  ];
  if (!(await runSteps(steps))) return cancelledResult();
  const backupRecord = makeNewBackup();
  return {
    ok: true,
    finalStage: "success",
    installed: targetVersion,
    error: null,
    ...(backupRecord ? { newBackup: backupRecord } : {}),
  };
}

export async function runSimulatedRestore(opts: {
  host: HostDefinition;
  backup: BackupRecord;
  lang?: Language;
  onProgress: (percent: number, message: string) => void;
  signal: { cancelled: boolean };
}): Promise<boolean> {
  const { host, backup, onProgress, signal } = opts;
  const en = opts.lang === "en";
  if (signal.cancelled || backup.hostId !== host.id) return false;

  const steps: Array<{ delay: number; percent: number; message: string }> = [
    {
      delay: 350,
      percent: 12,
      message: en ? `Verifying backup v${backup.sourceVersion} integrity` : `校验备份 v${backup.sourceVersion} 完整性`,
    },
    {
      delay: 450,
      percent: 36,
      message: en ? `Preparing staging folder for ${host.shortName}` : `为 ${host.shortName} 准备恢复暂存目录`,
    },
    {
      delay: 450,
      percent: 64,
      message: en ? `Writing backup files v${backup.sourceVersion}` : `写回备份文件 v${backup.sourceVersion}`,
    },
    {
      delay: 400,
      percent: 88,
      message: en ? "Post-restore verification passed" : "恢复后校验通过",
    },
    {
      delay: 350,
      percent: 100,
      message: `已恢复至 v${backup.sourceVersion}，请重启 ${host.shortName} · Restored — please restart`,
    },
  ];

  for (const step of steps) {
    if (!(await wait(step.delay, signal))) return false;
    if (signal.cancelled) return false;
    onProgress(step.percent, step.message);
  }
  return !signal.cancelled;
}
