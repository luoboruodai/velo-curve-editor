import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, ModalHeader, ModalBody, ModalFooter } from "@/components/base/modal/modal";
import { Button } from "@/components/base/buttons/button";
import type { ErrorDescriptor, HostId, InstallOptions, Language, OsPlatform, RunStage } from "./contracts";
import { HOSTS, HOST_BY_ID, defaultPathFor } from "./hosts";
import { runSimulatedInstall, runSimulatedRestore } from "./simulation";
import { CompactHeader } from "./views2/CompactHeader";
import { HostStrip } from "./views2/HostStrip";
import { CompactTaskView } from "./views2/CompactTaskView";
import { AboutModal } from "./components/AppChrome";
import { copyFor } from "./copy";
import {
  LIVE_AVAILABLE,
  liveGetJob,
  liveGetState,
  liveRevealInFinder,
  liveStartInstall,
  liveStartRestore,
  nativePickFolder,
} from "./liveBridge";

export default function App() {
  const [lang, setLang] = useState<Language>("zh");
  const [dark, setDark] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const os: OsPlatform = "macos";
  const [selected, setSelected] = useState<HostId>(() => {
    const h = new URLSearchParams(window.location.search).get("host");
    return h && HOST_BY_ID[h as HostId] ? (h as HostId) : "afterEffects";
  });
  const [mode, setMode] = useState<"live" | "sim">(LIVE_AVAILABLE ? "live" : "sim");
  const isLive = mode === "live" && LIVE_AVAILABLE;

  const [liveInstalled, setLiveInstalled] = useState<string | null>(null);
  const [simInstalled, setSimInstalled] = useState<string | null>("1.3.2");
  const [livePayloadOk, setLivePayloadOk] = useState(true);
  const [livePayloadFiles, setLivePayloadFiles] = useState<number | undefined>(undefined);
  const [liveRootWritable, setLiveRootWritable] = useState<boolean | null>(null);
  const [liveBackups, setLiveBackups] = useState<Array<{ id: string; path: string; sourceVersion: string; createdAt: string }>>([]);
  const [simBackups] = useState<Array<{ id: string; path: string; sourceVersion: string; createdAt: string }>>([
    { id: "b1", path: "Velo-backup/sample-1", sourceVersion: "1.3.2", createdAt: "2026-12-20 10:08" },
  ]);

  const [options, setOptions] = useState<InstallOptions>({
    backupBeforeInstall: true,
    allowUnsignedCep: false,
    csxsVersion: "7",
  });

  const [stage, setStage] = useState<RunStage>("idle");
  const [percent, setPercent] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState<ErrorDescriptor | null>(null);
  const [pathOverride, setPathOverride] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"about" | "guide" | null>(null);

  const runSignal = useRef<{ cancelled: boolean }>({ cancelled: false });
  const liveTimer = useRef<number | null>(null);
  const stateReqSeq = useRef(0);
  const langRef = useRef(lang);
  langRef.current = lang;

  const stopLive = useCallback(() => {
    if (liveTimer.current !== null) {
      window.clearTimeout(liveTimer.current);
      liveTimer.current = null;
    }
  }, []);

  const resetRun = useCallback(() => {
    runSignal.current.cancelled = true;
    stopLive();
    setStage("idle");
    setPercent(0);
    setError(null);
    setStatusMessage("");
  }, [stopLive]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reducedMotion);
  }, [reducedMotion]);
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);
  useEffect(
    () => () => {
      runSignal.current.cancelled = true;
      stopLive();
    },
    [stopLive],
  );

  const activeHost = HOST_BY_ID[selected];
  const defaultRoot = defaultPathFor(activeHost, os);
  const effectivePath = selected === "afterEffects" && pathOverride !== null ? pathOverride : defaultRoot;

  const refreshLive = useCallback(async (root: string) => {
    const seq = ++stateReqSeq.current;
    const st = await liveGetState(root);
    if (seq !== stateReqSeq.current) return null;
    setLiveInstalled(st.installedVersion);
    setLiveRootWritable(st.rootWritable === undefined ? true : st.rootWritable);
    setLivePayloadOk(st.payload.ok);
    setLivePayloadFiles(st.payload.files);
    setLiveBackups(
      st.backups.map((b) => ({
        id: b.path,
        path: b.path,
        sourceVersion: b.sourceVersion ?? "?",
        createdAt: b.createdAt.replace("T", " ").slice(0, 19),
      })),
    );
    return st;
  }, []);

  useEffect(() => {
    if (!isLive || selected !== "afterEffects") return;
    let cancelled = false;
    setStage("idle");
    setPercent(0);
    setError(null);
    const busyMsg = langRef.current === "zh" ? "正在检测目录…" : "Checking folder…";
    setStatusMessage(busyMsg);
    setLiveRootWritable(null);
    const timer = window.setTimeout(() => {
      refreshLive(effectivePath)
        .then((st) => {
          if (st && !cancelled) {
            setStatusMessage((prev) => (prev === busyMsg ? "" : prev));
          }
        })
        .catch((e) => {
          if (!cancelled) {
            setLiveRootWritable(false);
            setStatusMessage(langRef.current === "zh" ? `无法检查目录：${String(e.message || e)}` : `Folder check failed: ${String(e.message || e)}`);
          }
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectivePath, isLive, refreshLive, selected]);

  const isBusy = stage === "detecting" || stage === "installing" || stage === "rollingBack";
  const isBusyRef = useRef(false);
  isBusyRef.current = isBusy;

  const selectHost = useCallback(
    (id: HostId) => {
      if (id === selected || isBusyRef.current) return;
      resetRun();
      setSelected(id);
    },
    [resetRun, selected],
  );

  const pollLiveJob = useCallback(
    async (jobId: string) => {
      const tick = async () => {
        try {
          const job = await liveGetJob(jobId);
          setPercent(job.percent);
          setStatusMessage(job.message);
          if (job.status === "running") {
            liveTimer.current = window.setTimeout(() => void tick(), 250);
            return;
          }
          setPercent(100);
          if (job.status === "done") {
            setStage(job.kind === "restore" ? "restored" : "success");
            setError(null);
            setStatusMessage(job.kind === "restore" ? copyFor(lang).restoreDone : job.message);
          } else if (job.status === "partial") {
            setStage("success");
            setError({
              kind: "debugPref",
              title: copyFor(lang).partialTitle,
              detail: job.error || job.message,
              raw: job.error || job.message,
              replaced: true,
            });
            setStatusMessage(job.message);
          } else {
            setStage("error");
            setError({
              kind: "write",
              title: copyFor(lang).installingBusy,
              detail: job.error || job.message,
              raw: job.error || job.message,
              replaced: false,
            });
            setStatusMessage(job.message);
          }
          try {
            await refreshLive(effectivePath);
          } catch {
            // keep job result on screen even if follow-up state fetch fails
          }
        } catch (err) {
          setStage("error");
          setError({
            kind: "generic",
            title: lang === "zh" ? "与本地服务通信中断" : "Backend connection lost",
            detail: String((err as Error).message || err),
            raw: String((err as Error).stack || err),
            replaced: false,
          });
        }
      };
      await tick();
    },
    [effectivePath, lang, refreshLive],
  );

  const startInstall = useCallback(async () => {
    if (activeHost.stage !== "supported") return;
    if (isLive) {
      if (!effectivePath.trim()) return;
      stopLive();
      setError(null);
      setPercent(0);
      setStage("installing");
      try {
        const jobId = await liveStartInstall({
          root: effectivePath.trim(),
          backup: options.backupBeforeInstall,
          csxs: options.allowUnsignedCep,
          csxsVersion: options.csxsVersion,
          lang,
        });
        await pollLiveJob(jobId);
      } catch (err) {
        setStage("error");
        setError({
          kind: "generic",
          title: lang === "zh" ? "无法启动安装" : "Could not start install",
          detail: String((err as Error).message || err),
          raw: String((err as Error).stack || err),
          replaced: false,
        });
      }
      return;
    }

    // Simulation mode
    runSignal.current.cancelled = true;
    const signal = { cancelled: false };
    runSignal.current = signal;
    setError(null);
    setPercent(0);
    setStage("installing");
    const result = await runSimulatedInstall({
      host: activeHost,
      scenario: "success",
      doBackup: options.backupBeforeInstall,
      installed: simInstalled,
      pathText: effectivePath,
      allowUnsignedCep: options.allowUnsignedCep,
      csxsVersion: options.csxsVersion,
      payloadRepaired: true,
      lang,
      signal,
      onProgress: (pct, message, _log, phase) => {
        if (signal.cancelled) return;
        setPercent(pct);
        setStatusMessage(message);
        setStage(phase ?? "installing");
      },
    });
    if (signal.cancelled) return;
    setPercent(100);
    setStage(result.finalStage);
    if (result.installed) setSimInstalled(result.installed);
    setStatusMessage(result.ok ? (lang === "zh" ? "模拟完成，未写入文件。" : "Demo finished — no files were written.") : (result.error?.detail ?? statusMessage));
    setError(result.error);
  }, [activeHost, effectivePath, isLive, lang, options, pollLiveJob, simInstalled, stopLive]);

  const startRestore = useCallback(
    async (backupPath?: string) => {
      if (activeHost.stage !== "supported") return;
      if (isLive) {
        const bp = backupPath || liveBackups[0]?.path;
        if (!bp) return;
        stopLive();
        setError(null);
        setPercent(0);
        setStage("installing");
        setStatusMessage(copyFor(lang).restoringBusy);
        try {
          const jobId = await liveStartRestore({ root: effectivePath, backupPath: bp, lang });
          await pollLiveJob(jobId);
        } catch (err) {
          setStage("error");
          setError({
            kind: "backup",
            title: lang === "zh" ? "恢复失败" : "Restore failed",
            detail: String((err as Error).message || err),
            raw: String((err as Error).stack || err),
            replaced: false,
          });
        }
        return;
      }
      const bkp = simBackups[0];
      if (!bkp) return;
      runSignal.current.cancelled = true;
      const signal = { cancelled: false };
      runSignal.current = signal;
      setError(null);
      setPercent(0);
      setStage("installing");
      const ok = await runSimulatedRestore({
        host: activeHost,
        backup: { id: bkp.id, hostId: "afterEffects", sourceVersion: bkp.sourceVersion, createdAt: bkp.createdAt },
        lang,
        signal,
        onProgress: (pct, msg) => {
          if (signal.cancelled) return;
          setPercent(pct);
          setStatusMessage(msg);
        },
      });
      if (signal.cancelled) return;
      if (ok) {
        setSimInstalled(bkp.sourceVersion);
        setStage("restored");
        setPercent(100);
        setStatusMessage(copyFor(lang).restoreDone);
      } else {
        setStage("idle");
      }
    },
    [activeHost, effectivePath, isLive, lang, liveBackups, pollLiveJob, simBackups, stopLive],
  );

  const blocker = useMemo(() => {
    if (activeHost.stage !== "supported") return null;
    if (!effectivePath.trim()) return lang === "zh" ? "先选择一个有效的安装目录" : "Choose a valid folder first";
    if (isLive && liveRootWritable === false) {
      return lang === "zh" ? "该目录不可写，请更换目录" : "Folder is not writable";
    }
    return null;
  }, [activeHost.stage, effectivePath, isLive, lang, liveRootWritable]);

  const backups = activeHost.id === "afterEffects" ? (isLive ? liveBackups : simBackups) : [];
  const c = copyFor(lang);

  return (
    <div className="flex h-screen flex-col bg-background-secondary-default text-text-primary">
      <CompactHeader
        lang={lang}
        iconUrl="velo-icon.png"
        dark={dark}
        reducedMotion={reducedMotion}
        liveSupported={false}
        live={isLive}
        onToggleDark={() => setDark((d) => !d)}
        onToggleLang={() => setLang((l) => (l === "zh" ? "en" : "zh"))}
        onToggleMotion={() => setReducedMotion((m) => !m)}
        onToggleLive={() => {
          if (isBusyRef.current) return;
          resetRun();
          setMode(isLive ? "sim" : "live");
        }}
        onOpenAbout={() => setDialog("about")}
        onOpenGuide={() => setDialog("guide")}
      />

      <HostStrip lang={lang} hosts={HOSTS} selected={selected} onSelect={selectHost} disabled={isBusy} />

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <CompactTaskView
          lang={lang}
          host={activeHost}
          os={os}
          installed={activeHost.id === "afterEffects" ? (isLive ? liveInstalled : simInstalled) : null}
          stage={stage}
          percent={percent}
          statusMessage={statusMessage}
          error={error}
          blocker={blocker}
          isLive={isLive}
          options={options}
          onOptionsChange={(patch) => setOptions((prev) => ({ ...prev, ...patch }))}
          pathText={effectivePath}
          onPathChange={(value) => {
            if (activeHost.id === "afterEffects") setPathOverride(value);
          }}
          onInstall={() => void startInstall()}
          onRestore={(bp) => void startRestore(bp)}
          onOpenGuide={() => setDialog("guide")}
          backups={backups}
          payloadOk={activeHost.id === "afterEffects" && isLive ? livePayloadOk : true}
          payloadFiles={activeHost.id === "afterEffects" && isLive ? livePayloadFiles : undefined}
          onPickFolder={() => {
            nativePickFolder((picked) => {
              setPathOverride(picked);
            });
          }}
          onRevealInFinder={(path) => {
            void liveRevealInFinder(path).catch(() => {});
          }}
        />
      </main>

      <footer className="flex items-center justify-between px-4 pb-2 pt-0 text-caption-1-regular text-text-secondary">
        <span className="truncate" title={statusMessage}>
          {statusMessage || (isLive ? c.liveModeLabel : c.previewModeLabel)}
        </span>
        <span className="shrink-0 tabular-nums">v1.4.0</span>
      </footer>

      {dialog === "about" ? <AboutModal lang={lang} isOpen={true} onOpenChange={(open) => !open && setDialog(null)} /> : null}
      {dialog === "guide" ? (
        <Modal isOpen={true} onOpenChange={(open) => !open && setDialog(null)} size="md">
          <ModalHeader title={c.guide} />
          <ModalBody>
            <ul className="list-disc space-y-2 ps-4 text-body-2-regular text-text-secondary">
              <li>
                {lang === "zh"
                  ? "安装会写入所选目录。替换前默认先备份到 Velo-backup，异常自动回滚。"
                  : "Install writes to the selected folder, backs up first, and rolls back on failure."}
              </li>
              <li>{c.restoreHint}。</li>
              <li>{lang === "zh" ? "安装后请重启 After Effects。" : "Restart After Effects after installing."}</li>
            </ul>
          </ModalBody>
          <ModalFooter>
            <Button variant="primary" size="small" onClick={() => setDialog(null)}>
              {c.close}
            </Button>
          </ModalFooter>
        </Modal>
      ) : null}
    </div>
  );
}
