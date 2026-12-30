/** Bridge to the native macOS VeloInstaller app's loopback Python backend. */

export interface LiveBackupItem {
  path: string;
  sourceVersion: string | null;
  createdAt: string;
}

export interface LiveState {
  version: string;
  payload: { ok: boolean; version?: string; files?: number; error?: string };
  root: string;
  defaultRoot: string;
  target: string;
  installedVersion: string | null;
  backups: LiveBackupItem[];
  rootWritable?: boolean;
  rootError?: string | null;
}

export interface LiveJob {
  id: string;
  kind: string;
  status: "running" | "done" | "partial" | "error";
  percent: number;
  message: string;
  result: {
    action: string;
    version: string | null;
    target: string;
    backup: string | null;
    files: number;
  } | null;
  error: string | null;
  rolledBack: boolean;
}

const LIVE = (window as unknown as { __VELO_LIVE__?: { token: string } }).__VELO_LIVE__;
export const LIVE_AVAILABLE = Boolean(LIVE && LIVE.token);

function headers(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-Velo-Token": LIVE ? LIVE.token : "",
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: headers() });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data && data.error) || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function liveGetState(root?: string): Promise<LiveState> {
  const q = root && root.trim() ? `?root=${encodeURIComponent(root)}` : "";
  return request<LiveState>(`/api/state${q}`);
}

export async function liveStartInstall(params: {
  root: string;
  backup: boolean;
  csxs: boolean;
  csxsVersion: string;
  lang: string;
}): Promise<string> {
  const r = await request<{ jobId: string }>("/api/install", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return r.jobId;
}

export async function liveStartRestore(params: {
  root: string;
  backupPath: string;
  lang: string;
}): Promise<string> {
  const r = await request<{ jobId: string }>("/api/restore", {
    method: "POST",
    body: JSON.stringify({ ...params }),
  });
  return r.jobId;
}

export async function liveGetJob(id: string): Promise<LiveJob> {
  return request<LiveJob>(`/api/job?id=${encodeURIComponent(id)}`);
}

export function nativePickFolder(onPicked: (path: string) => void): boolean {
  const w = window as unknown as {
    webkit?: { messageHandlers?: { veloNative?: { postMessage: (m: unknown) => void } } };
    __veloOnFolderPicked?: (path: string) => void;
  };
  w.__veloOnFolderPicked = (path: string) => {
    onPicked(path);
  };
  if (w.webkit?.messageHandlers?.veloNative) {
    w.webkit.messageHandlers.veloNative.postMessage({ action: "pickFolder" });
    return true;
  }
  return false;
}

export async function liveRevealInFinder(path: string): Promise<void> {
  await request("/api/reveal", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}
