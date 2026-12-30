/**
 * Shared frozen contracts for the multi-host Velo Installer app UI.
 * Owned by the lead architect (6.3). Subagent seats MUST import from here
 * and MUST NOT modify this file.
 */
import type { Language } from "./i18n";

export type { Language };

/** Five target host applications for Velo. */
export type HostId = "afterEffects" | "touchdesigner" | "cavalry" | "blender" | "cinema4d";

export type OsPlatform = "macos" | "windows";

/** How far the Velo installer supports this host. Never fake support. */
export type SupportStage = "supported" | "inProgress" | "planned";

export type HostIconName =
  | "motion"
  | "node"
  | "spark"
  | "cube"
  | "box";

export interface HostDefinition {
  id: HostId;
  /** English product name, e.g. "After Effects". */
  name: string;
  /** Short name for sidebar chips, e.g. "AE". */
  shortName: string;
  vendor: string;
  icon: HostIconName;
  stage: SupportStage;
  /** Package format label, e.g. ".cep · CEP 扩展" or ".tox · 原生组件". */
  packageFormat: string;
  /** English package format label (optional; falls back to packageFormat). */
  packageFormatEn?: string;
  targetVersion: string;
  defaultPaths: Record<OsPlatform, string>;
  /** Bilingual one-line description of Velo inside this host. */
  description: { zh: string; en: string };
  /** Bilingual roadmap / adapter notes (3 short bullets each). */
  roadmap: { zh: string[]; en: string[] };
  /** Whether CEP unsigned / CSXS options apply (only AE). */
  usesCepOptions: boolean;
  /** Rough adapter readiness 0..100 for the overview meter (honest estimate). */
  readiness: number;
}

export type RunStage =
  | "idle"
  | "detecting"
  | "installing"
  | "rollingBack"
  | "success"
  | "restored"
  | "error";

export type ErrorKind = "payload" | "permission" | "write" | "debugPref" | "backup" | "generic";

export interface ErrorDescriptor {
  kind: ErrorKind;
  title: string;
  detail: string;
  raw: string;
  /** True when the panel/component was already replaced before failure. */
  replaced: boolean;
}

export type Scenario =
  | "success"
  | "writeFail"
  | "permission"
  | "payload"
  | "debugPref";

export interface InstallOptions {
  backupBeforeInstall: boolean;
  allowUnsignedCep: boolean;
  csxsVersion: string;
}

export interface BackupRecord {
  id: string;
  hostId: HostId;
  sourceVersion: string;
  createdAt: string;
}

/* ---------------- View component prop contracts ---------------- */

export interface HostSidebarProps {
  lang: Language;
  selected: "all" | HostId;
  onSelect: (target: "all" | HostId) => void;
  hosts: HostDefinition[];
  installedByHost: Partial<Record<HostId, string>>;
  stageByHost: Partial<Record<HostId, RunStage>>;
}

export interface HostOverviewProps {
  liveMode?: boolean;
  lang: Language;
  hosts: HostDefinition[];
  installedByHost: Partial<Record<HostId, string>>;
  os: OsPlatform;
  onSelectHost: (id: HostId) => void;
  onQuickInstall: (id: HostId) => void;
}


export interface LiveViewState {
  payloadOk: boolean;
  payloadError?: string | null;
  payloadFiles?: number;
  backups: Array<{ path: string; sourceVersion: string | null; createdAt: string }>;
  onPickFolder: () => void;
  onRevealInFinder: (path: string) => void;
  onRestoreBackup: (path: string) => void;
}

export interface InstallWorkspaceProps {
  lang: Language;
  host: HostDefinition;
  os: OsPlatform;
  installed: string | null;
  stage: RunStage;
  percent: number;
  statusMessage: string;
  logs: string[];
  options: InstallOptions;
  onOptionsChange: (patch: Partial<InstallOptions>) => void;
  pathText: string;
  onPathChange: (value: string) => void;
  error: ErrorDescriptor | null;
  blocker: string | null;
  backups: BackupRecord[];
  scenario: Scenario;
  onScenarioChange: (s: Scenario) => void;
  onDetect: () => void;
  onInstall: () => void;
  onRestore: () => void;
  onOpenGuide: () => void;
  liveView?: LiveViewState;
}

export interface TopBarProps {
  lang: Language;
  dark: boolean;
  reducedMotion: boolean;
  os: OsPlatform;
  onToggleDark: () => void;
  onToggleLang: () => void;
  onToggleMotion: () => void;
  onOsChange: (os: OsPlatform) => void;
  onOpenAbout: () => void;
  liveMode?: { supported: boolean; live: boolean; onToggle: () => void };
}

export interface FooterBarProps {
  lang: Language;
  stage: RunStage;
  statusText: string;
  statusTone?: "green" | "yellow" | "indigo";
  supportedCount: number;
  plannedCount: number;
}

export interface InfoModalProps {
  lang: Language;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

/* ================= Compact non-dashboard contracts (v2) ================= */

export interface CompactHeaderProps {
  lang: Language;
  iconUrl: string;
  dark: boolean;
  reducedMotion: boolean;
  liveSupported: boolean;
  live: boolean;
  onToggleDark: () => void;
  onToggleLang: () => void;
  onToggleMotion: () => void;
  onToggleLive: () => void;
  onOpenAbout: () => void;
  onOpenGuide: () => void;
}

export interface HostStripProps {
  lang: Language;
  hosts: HostDefinition[];
  selected: HostId;
  onSelect: (id: HostId) => void;
  disabled?: boolean;
}

export interface CompactTaskViewProps {
  lang: Language;
  host: HostDefinition;
  os: OsPlatform;
  installed: string | null;
  stage: RunStage;
  percent: number;
  statusMessage: string;
  error: ErrorDescriptor | null;
  blocker: string | null;
  isLive: boolean;
  options: InstallOptions;
  onOptionsChange: (patch: Partial<InstallOptions>) => void;
  pathText: string;
  onPathChange: (value: string) => void;
  onInstall: () => void;
  onRestore: (backupPath?: string) => void;
  onOpenGuide: () => void;
  backups: Array<{ id: string; path: string; sourceVersion: string; createdAt: string }>;
  payloadOk: boolean;
  payloadFiles?: number;
  onPickFolder?: () => void;
  onRevealInFinder?: (path: string) => void;
}

export interface ProgressiveOptionsProps {
  lang: Language;
  host: HostDefinition;
  options: InstallOptions;
  onOptionsChange: (patch: Partial<InstallOptions>) => void;
  disabled?: boolean;
}
