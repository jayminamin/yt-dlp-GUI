import type {
  DownloadJob,
  DownloadSettings,
  EngineStatus,
  MediaPreview,
} from '../../shared/types';

export interface ActiveOperationsSummary {
  activeDownloads: number;
  queuedDownloads: number;
  activeFetches: number;
  total: number;
}

export interface DesktopBridge {
  isDesktop: boolean;
  platform?: string;
  selectFolder: () => Promise<string | null>;
  showInFolder: (filePath: string) => Promise<void>;
  openFile: (filePath: string) => Promise<void>;
  openFolder?: (folderPath?: string) => Promise<void>;
  setTitleBarTheme?: (isDark: boolean) => Promise<void>;
  onConfirmQuitRequest?: (
    callback: (summary: ActiveOperationsSummary) => void,
  ) => () => void;
  respondQuitConfirm?: (confirmed: boolean) => Promise<void>;
}

declare global {
  interface Window {
    mediaforgeDesktop?: DesktopBridge;
  }
}

export interface ConnectivityStatus {
  online: boolean;
  checkedAt: number;
}

export class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    const code = data && typeof data.code === 'string' ? data.code : undefined;
    throw new ApiError(message, code);
  }
  return data as T;
}

export async function fetchConnectivityStatus(
  force = false,
): Promise<ConnectivityStatus> {
  const query = force ? '?force=1' : '';
  const res = await fetch(`/api/connectivity${query}`);
  return parseJsonResponse<ConnectivityStatus>(res);
}

export async function fetchEngineStatus(): Promise<EngineStatus> {
  const res = await fetch('/api/engine/status');
  return parseJsonResponse<EngineStatus>(res);
}

export async function installMediaEngine(): Promise<EngineStatus> {
  const res = await fetch('/api/engine/install', { method: 'POST' });
  return parseJsonResponse<EngineStatus>(res);
}

export async function updateMediaEngine(): Promise<EngineStatus> {
  const res = await fetch('/api/engine/update', { method: 'POST' });
  return parseJsonResponse<EngineStatus>(res);
}

export async function checkMediaEngineUpdates(): Promise<
  EngineStatus & { checkError?: string | null }
> {
  const res = await fetch('/api/engine/check-update', { method: 'POST' });
  return parseJsonResponse<EngineStatus & { checkError?: string | null }>(res);
}

export async function updateEnginePreferences(prefs: {
  autoCheckUpdates?: boolean;
  autoRetryAttempts?: number;
}): Promise<EngineStatus> {
  const res = await fetch('/api/engine/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(prefs),
  });
  return parseJsonResponse<EngineStatus>(res);
}

export async function fetchSupportedExtractors(): Promise<{
  extractors: string[];
  fromEngine: boolean;
}> {
  const res = await fetch('/api/engine/extractors');
  return parseJsonResponse<{ extractors: string[]; fromEngine: boolean }>(res);
}

export async function toggleSpotdlEngine(enabled: boolean): Promise<EngineStatus> {
  const res = await fetch('/api/engine/spotdl/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return parseJsonResponse<EngineStatus>(res);
}

export async function installSpotdlEngine(): Promise<EngineStatus> {
  const res = await fetch('/api/engine/spotdl/install', { method: 'POST' });
  return parseJsonResponse<EngineStatus>(res);
}

export async function updateSpotdlEngine(): Promise<EngineStatus> {
  const res = await fetch('/api/engine/spotdl/update', { method: 'POST' });
  return parseJsonResponse<EngineStatus>(res);
}

export async function checkSpotdlEngineUpdates(): Promise<
  EngineStatus & { checkError?: string | null }
> {
  const res = await fetch('/api/engine/spotdl/check-update', { method: 'POST' });
  return parseJsonResponse<EngineStatus & { checkError?: string | null }>(res);
}

export async function saveSpotifyCredentials(payload: {
  clientId?: string;
  clientSecret?: string;
  clear?: boolean;
}): Promise<EngineStatus> {
  const res = await fetch('/api/engine/spotdl/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<EngineStatus>(res);
}

export function isSpotifyLink(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'open.spotify.com' ||
      host === 'play.spotify.com' ||
      host === 'spotify.link' ||
      host === 'spotify.app.link' ||
      host.endsWith('.spotify.com')
    );
  } catch {
    return false;
  }
}

export async function updateSaveFolder(
  folderPath: string,
  persist = true,
): Promise<{ activeDownloadDir: string }> {
  const res = await fetch('/api/settings/folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath, persist }),
  });
  return parseJsonResponse<{ activeDownloadDir: string }>(res);
}

export async function browseSaveFolder(persist = true): Promise<{
  supported: boolean;
  canceled?: boolean;
  headless?: boolean;
  activeDownloadDir?: string;
}> {
  const res = await fetch('/api/settings/browse-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persist }),
  });
  return parseJsonResponse<{
    supported: boolean;
    canceled?: boolean;
    headless?: boolean;
    activeDownloadDir?: string;
  }>(res);
}

export interface DeviceFolderListing {
  currentDir: string;
  parentDir: string | null;
  homeDir: string;
  activeDownloadDir: string;
  folders: Array<{ name: string; path: string }>;
}

export async function listDeviceFolders(dir?: string): Promise<DeviceFolderListing> {
  const query = dir ? `?dir=${encodeURIComponent(dir)}` : '';
  const res = await fetch(`/api/settings/folders${query}`);
  return parseJsonResponse<DeviceFolderListing>(res);
}

export async function createDeviceFolder(
  parentDir: string,
  name: string,
): Promise<{ name: string; path: string }> {
  const res = await fetch('/api/settings/folders/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentDir, name }),
  });
  return parseJsonResponse<{ name: string; path: string }>(res);
}

export async function openDownloadFolderOnDevice(): Promise<{
  opened: boolean;
  path: string;
  headless?: boolean;
}> {
  const res = await fetch('/api/settings/open-folder', { method: 'POST' });
  return parseJsonResponse<{ opened: boolean; path: string; headless?: boolean }>(res);
}

export async function inspectMediaUrl(
  url: string,
  hasProxy = false,
  signal?: AbortSignal,
): Promise<MediaPreview> {
  const res = await fetch('/api/inspect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, hasProxy }),
    signal,
  });
  return parseJsonResponse<MediaPreview>(res);
}

export async function enqueueDownloads(
  items: Array<{
    url: string;
    title?: string;
    author?: string;
    thumbnail?: string | null;
  }>,
  settings: DownloadSettings,
): Promise<{ jobs: DownloadJob[] }> {
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, settings }),
  });
  return parseJsonResponse<{ jobs: DownloadJob[] }>(res);
}

export async function cancelDownloadJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
  await parseJsonResponse(res);
}

export async function retryDownloadJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/retry`, {
    method: 'POST',
  });
  await parseJsonResponse(res);
}

export async function removeDownloadJob(id: string): Promise<void> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseJsonResponse(res);
}

export async function clearFinishedDownloadJobs(): Promise<void> {
  const res = await fetch('/api/jobs/clear-finished', { method: 'POST' });
  await parseJsonResponse(res);
}

export async function fetchActiveOperations(): Promise<ActiveOperationsSummary> {
  const res = await fetch('/api/operations/active');
  return parseJsonResponse<ActiveOperationsSummary>(res);
}

export async function shutdownAllOperations(
  permanent = false,
  force = false,
): Promise<{ ok: boolean; stoppedDownloads: number; stoppedFetches: number }> {
  const res = await fetch('/api/operations/shutdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ permanent, force }),
  });
  return parseJsonResponse<{
    ok: boolean;
    stoppedDownloads: number;
    stoppedFetches: number;
  }>(res);
}

export async function stopAllOperations(): Promise<{
  ok: boolean;
  stoppedDownloads: number;
  stoppedFetches: number;
}> {
  const res = await fetch('/api/operations/stop-all', { method: 'POST' });
  return parseJsonResponse<{
    ok: boolean;
    stoppedDownloads: number;
    stoppedFetches: number;
  }>(res);
}

export async function stopAllFetches(): Promise<{
  ok: boolean;
  stoppedFetches: number;
}> {
  const res = await fetch('/api/operations/stop-fetches', { method: 'POST' });
  return parseJsonResponse<{ ok: boolean; stoppedFetches: number }>(res);
}

export function subscribeToJobUpdates(
  onSnapshot: (jobs: DownloadJob[]) => void,
): () => void {
  const source = new EventSource('/api/jobs/events');

  source.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as {
        type?: string;
        jobs?: DownloadJob[];
      };
      if (parsed.type === 'snapshot' && Array.isArray(parsed.jobs)) {
        onSnapshot(parsed.jobs);
      }
    } catch {
      // Ignore malformed SSE keepalive frames
    }
  };

  return () => {
    source.close();
  };
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
