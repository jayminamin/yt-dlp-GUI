import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import type { Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DownloadJob,
  DownloadSettings,
  JobOutputFile,
  MediaEngineType,
} from '../shared/types.ts';
import {
  buildYtdlpArgs,
  ensureFfmpegBinary,
  ensureSpotdlBinary,
  ensureYtdlpBinary,
  getActiveDownloadDir,
  getAutoRetryAttempts,
  getSpotifyCredentials,
  getWebDownloadsRoot,
  hasCustomDownloadDir,
  isSpotdlEnabled,
  summarizeQuality,
} from './engine.ts';
import { checkInternetConnectivity, isLikelyNetworkErrorText } from './connectivity.ts';
import { resolveConfinedPath, validateExternalMediaUrl } from './security.ts';
import {
  buildSpotdlArgs,
  inspectSpotifyFast,
  isSpotifyUrl,
  parseSpotdlOutputLine,
  summarizeSpotdlQuality,
} from './spotdl.ts';
import { sanitizeFolderSegment, type ZipSourceEntry } from './zip.ts';

interface InternalJob {
  seq: number;
  data: DownloadJob;
  process: ChildProcess | null;
  killTimer: ReturnType<typeof setTimeout> | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  jobDir: string;
  stagingDir: string;
}

let nextJobSeq = 1;
const jobs = new Map<string, InternalJob>();
const sseClients = new Set<Response>();
const auxiliaryProcesses = new Set<ChildProcess>();
let isShuttingDown = false;

const MAX_CONCURRENT = 2;

const ROOT_DIR = process.cwd();
const DATA_DIR = process.env.MEDIAFORGE_DATA_DIR
  ? path.resolve(process.env.MEDIAFORGE_DATA_DIR)
  : ROOT_DIR;
const STAGING_ROOT = path.join(DATA_DIR, process.env.MEDIAFORGE_DATA_DIR ? 'staging' : '.staging');
const QUEUE_STORE_PATH = path.join(
  DATA_DIR,
  process.env.MEDIAFORGE_DATA_DIR ? 'queue-jobs.json' : '.queue-jobs.json',
);

interface PersistedJobRecord {
  seq: number;
  jobDir: string;
  stagingDir?: string;
  data: DownloadJob;
}

const TEMP_EXTS = new Set([
  '.part',
  '.ytdl',
  '.tmp',
  '.temp',
  '.spotdl',
]);

const SIDECAR_ONLY_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.json',
]);

const IMAGE_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
]);

const SUBTITLE_EXTS = new Set([
  '.srt',
  '.vtt',
  '.ass',
  '.lrc',
  '.txt',
]);

const MEDIA_EXTS = new Set([
  '.mp4',
  '.mkv',
  '.webm',
  '.mov',
  '.avi',
  '.flv',
  '.m4v',
  '.ts',
  '.mp3',
  '.m4a',
  '.flac',
  '.opus',
  '.ogg',
  '.wav',
  '.aac',
]);

let lastProgressDiskSaveAt = 0;

function safeRemoveDir(dirPath: string): void {
  try {
    if (dirPath && fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

function getJobStagingDir(id: string): string {
  return path.join(STAGING_ROOT, id);
}

/**
 * Kills an arbitrary spawned child process tree (main process + helpers).
 * Uses process-group signaling on POSIX and taskkill /T /F on Windows.
 */
function killRawProcessTree(
  child: ChildProcess,
  options?: { immediateForce?: boolean; onTimer?: (timer: ReturnType<typeof setTimeout> | null) => void },
): void {
  if (child.exitCode !== null) return;

  const pid = child.pid;
  if (!pid) {
    try {
      child.kill('SIGKILL');
    } catch {
      // ignore
    }
    return;
  }

  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      });
      killer.unref();
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    return;
  }

  if (options?.immediateForce) {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // already exited
      }
    }
    return;
  }

  // POSIX: send SIGTERM to the entire detached process group first
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // already exited
    }
  }

  // Escalate to SIGKILL if anything in the group is still hanging
  const timer = setTimeout(() => {
    options?.onTimer?.(null);
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        if (child.exitCode === null) {
          child.kill('SIGKILL');
        }
      } catch {
        // already exited
      }
    }
  }, 1500);
  timer.unref();
  options?.onTimer?.(timer);
}

/**
 * Kills the entire spawned process tree (main process + ffmpeg / child helpers).
 */
function killProcessTree(entry: InternalJob, immediateForce = false): void {
  const child = entry.process;
  if (!child || child.exitCode !== null) return;

  if (entry.killTimer) {
    clearTimeout(entry.killTimer);
    entry.killTimer = null;
  }

  killRawProcessTree(child, {
    immediateForce,
    onTimer: (timer) => {
      entry.killTimer = timer;
    },
  });
}

export function registerAuxiliaryProcess(child: ChildProcess): void {
  if (child.exitCode !== null) return;
  auxiliaryProcesses.add(child);
  const cleanup = () => {
    auxiliaryProcesses.delete(child);
  };
  child.once('exit', cleanup);
  child.once('close', cleanup);
  child.once('error', cleanup);
}

export interface ActiveOperationsSummary {
  activeDownloads: number;
  queuedDownloads: number;
  activeFetches: number;
  total: number;
}

export function getActiveOperationsSummary(): ActiveOperationsSummary {
  let activeDownloads = 0;
  let queuedDownloads = 0;
  for (const entry of jobs.values()) {
    if (entry.data.status === 'downloading' || entry.data.status === 'merging') {
      activeDownloads += 1;
    } else if (entry.data.status === 'queued') {
      queuedDownloads += 1;
    }
  }
  const activeFetches = Array.from(auxiliaryProcesses).filter(
    (child) => child.exitCode === null,
  ).length;
  return {
    activeDownloads,
    queuedDownloads,
    activeFetches,
    total: activeDownloads + queuedDownloads + activeFetches,
  };
}

export async function stopAllFetches(): Promise<{ stoppedFetches: number }> {
  let stoppedFetches = 0;
  for (const child of Array.from(auxiliaryProcesses)) {
    if (child.exitCode === null) {
      stoppedFetches += 1;
      killRawProcessTree(child, { immediateForce: true });
    }
    auxiliaryProcesses.delete(child);
  }
  return { stoppedFetches };
}

export async function shutdownAllOperations(options?: {
  permanent?: boolean;
  force?: boolean;
}): Promise<{ stoppedDownloads: number; stoppedFetches: number }> {
  const permanent = Boolean(options?.permanent);
  const immediateForce = Boolean(options?.force);
  isShuttingDown = true;

  let stoppedDownloads = 0;
  const dirsToClean: string[] = [];
  const waitingChildren: ChildProcess[] = [];

  for (const entry of jobs.values()) {
    clearRetryTimer(entry);
    const isActive =
      entry.data.status === 'downloading' ||
      entry.data.status === 'merging' ||
      entry.data.status === 'queued';
    if (isActive) {
      entry.data.status = 'canceled';
      entry.data.speed = '';
      entry.data.speedBytesPerSec = 0;
      entry.data.eta = '';
      entry.data.errorMessage = immediateForce
        ? 'Force stopped by user.'
        : 'Stopped when app was closed.';
      stoppedDownloads += 1;
      if (entry.stagingDir) {
        dirsToClean.push(entry.stagingDir);
      }
    }
    if (entry.process && entry.process.exitCode === null) {
      waitingChildren.push(entry.process);
      killProcessTree(entry, immediateForce);
    }
  }

  let stoppedFetches = 0;
  for (const child of Array.from(auxiliaryProcesses)) {
    if (child.exitCode === null) {
      stoppedFetches += 1;
      waitingChildren.push(child);
      killRawProcessTree(child, { immediateForce });
    }
    auxiliaryProcesses.delete(child);
  }

  if (waitingChildren.length > 0) {
    await Promise.race([
      Promise.all(
        waitingChildren.map(
          (child) =>
            new Promise<void>((resolve) => {
              if (child.exitCode !== null) {
                resolve();
                return;
              }
              child.once('exit', () => resolve());
              child.once('close', () => resolve());
            }),
        ),
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 900)),
    ]);

    // Force-kill anything still running after brief grace window
    for (const entry of jobs.values()) {
      if (entry.process && entry.process.exitCode === null) {
        killProcessTree(entry, true);
      }
    }
    for (const child of waitingChildren) {
      if (child.exitCode === null) {
        killRawProcessTree(child, { immediateForce: true });
      }
    }
  }

  for (const dir of dirsToClean) {
    safeRemoveDir(dir);
  }

  saveJobsToDisk();
  broadcastJobs();

  if (!permanent) {
    isShuttingDown = false;
  }

  return { stoppedDownloads, stoppedFetches };
}

function saveJobsToDisk(): void {
  try {
    const dir = path.dirname(QUEUE_STORE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const records: PersistedJobRecord[] = Array.from(jobs.values())
      .map((entry) => ({
        seq: entry.seq,
        jobDir: entry.jobDir,
        stagingDir: entry.stagingDir,
        data: entry.data,
      }))
      .sort((a, b) => a.seq - b.seq);
    const payload = JSON.stringify(records, null, 2);
    const tmpPath = `${QUEUE_STORE_PATH}.tmp`;
    try {
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, QUEUE_STORE_PATH);
    } catch {
      fs.writeFileSync(QUEUE_STORE_PATH, payload, 'utf8');
    }
    lastProgressDiskSaveAt = Date.now();
  } catch {
    // Ignore persistence write errors
  }
}

function maybeSaveProgressToDisk(): void {
  if (Date.now() - lastProgressDiskSaveAt >= 2000) {
    saveJobsToDisk();
  }
}

function loadJobsFromDisk(): void {
  try {
    if (!fs.existsSync(QUEUE_STORE_PATH)) return;
    const raw = fs.readFileSync(QUEUE_STORE_PATH, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;

    let maxSeq = 0;
    let hasQueued = false;
    let changedStatus = false;

    for (const item of parsed) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.seq !== 'number' ||
        typeof item.jobDir !== 'string' ||
        !item.data ||
        typeof item.data.id !== 'string'
      ) {
        continue;
      }

      const data = { ...(item.data as DownloadJob) };
      if (!data.engine) {
        data.engine = isSpotifyUrl(data.url) ? 'spotdl' : 'yt-dlp';
      }
      if (data.status === 'downloading' || data.status === 'merging') {
        data.status = 'failed';
        data.speed = '';
        data.speedBytesPerSec = 0;
        data.eta = '';
        data.errorMessage =
          data.errorMessage ||
          'Download was interrupted when the app closed. Click Retry to resume.';
        changedStatus = true;
      } else if (data.status === 'queued') {
        hasQueued = true;
      }

      const stagingDir =
        typeof item.stagingDir === 'string' && item.stagingDir
          ? item.stagingDir
          : getJobStagingDir(data.id);

      jobs.set(data.id, {
        seq: item.seq,
        jobDir: item.jobDir,
        stagingDir,
        process: null,
        killTimer: null,
        retryTimer: null,
        data,
      });
      if (item.seq > maxSeq) maxSeq = item.seq;
    }

    if (maxSeq >= nextJobSeq) {
      nextJobSeq = maxSeq + 1;
    }
    if (changedStatus) {
      saveJobsToDisk();
    }
    if (hasQueued) {
      const resumeTimer = setTimeout(() => {
        processQueue();
      }, 600);
      resumeTimer.unref();
    }
  } catch {
    // Ignore corrupt or unreadable queue store
  }
}

loadJobsFromDisk();

export function listJobs(): DownloadJob[] {
  return Array.from(jobs.values())
    .map((entry) => entry.data)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function subscribeJobEvents(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  sseClients.add(res);
  res.write(`data: ${JSON.stringify({ type: 'snapshot', jobs: listJobs() })}\n\n`);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 20000);

  res.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

function broadcastJobs(): void {
  const payload = JSON.stringify({ type: 'snapshot', jobs: listJobs() });
  for (const client of sseClients) {
    client.write(`data: ${payload}\n\n`);
  }
}

function parseFriendlyError(rawOutput: string, engine: MediaEngineType): string {
  const text = rawOutput.toLowerCase();
  if (engine === 'spotdl') {
    if (text.includes('429') || text.includes('rate limit')) {
      return 'Spotify API rate limit reached. Add your own Spotify Client ID & Secret in Settings.';
    }
    if (text.includes('invalid client') || text.includes('unauthorized')) {
      return 'Spotify credentials appear invalid. Check your Client ID & Secret in Settings.';
    }
    if (text.includes('episode') || text.includes('show') || text.includes('podcast')) {
      return 'spotDL has limited support for Spotify podcasts. Try a music track, album, or playlist link.';
    }
    if (
      text.includes('audio provider') ||
      text.includes('lookup') ||
      text.includes('no results') ||
      text.includes('could not find')
    ) {
      return 'Could not find a matching audio stream for this Spotify track. Try a different Audio Source in Presets.';
    }
  }
  if (text.includes('unsupported url')) {
    return 'This link is not supported by the media engine.';
  }
  if (text.includes('private video') || text.includes('sign in')) {
    return 'This video is private or requires sign-in access.';
  }
  if (text.includes('video unavailable') || text.includes('not available')) {
    return 'This video is unavailable or has been removed.';
  }
  if (text.includes('http error 429') || text.includes('too many requests')) {
    return 'Rate limited by the source site. Please wait a moment and retry.';
  }
  if (isLikelyNetworkErrorText(rawOutput)) {
    return 'Could not reach the media website. Check your internet connection.';
  }
  const lines = rawOutput
    .split(/\r?\n/)
    .map((line) => line.replace(/^ERROR:\s*/i, '').replace(/\x1b\[[0-9;]*m/g, '').trim())
    .filter(Boolean);
  return lines[lines.length - 1] || 'Download could not be completed.';
}

function processQueue(): void {
  if (isShuttingDown) return;
  let activeCount = Array.from(jobs.values()).filter(
    (item) => item.data.status === 'downloading' || item.data.status === 'merging',
  ).length;

  if (activeCount >= MAX_CONCURRENT) return;

  const queuedJobs = Array.from(jobs.values())
    .filter((item) => item.data.status === 'queued' && !item.retryTimer)
    .sort((a, b) => a.seq - b.seq);

  let startedAny = false;
  for (const nextJob of queuedJobs) {
    if (activeCount >= MAX_CONCURRENT) break;
    // Claim synchronously before async binary lookup so batch enqueues cannot double-start the same job
    nextJob.data.status = 'downloading';
    nextJob.data.errorMessage = null;
    activeCount += 1;
    startedAny = true;
    void runJob(nextJob);
  }

  if (startedAny) {
    saveJobsToDisk();
    broadcastJobs();
  }
}

function parseSpeedStringToBytes(raw: string): number {
  const match = raw.trim().match(/^([\d.]+)\s*(B|KiB|KB|MiB|MB|GiB|GB)\/s$/i);
  if (!match) return 0;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = match[2].toUpperCase();
  const mult =
    unit === 'GIB'
      ? 1024 ** 3
      : unit === 'GB'
        ? 1000 ** 3
        : unit === 'MIB'
          ? 1024 ** 2
          : unit === 'MB'
            ? 1000 ** 2
            : unit === 'KIB'
              ? 1024
              : unit === 'KB'
                ? 1000
                : 1;
  return val * mult;
}

function isValidField(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return (
    trimmed.length > 0 &&
    trimmed !== 'NA' &&
    trimmed !== 'N/A' &&
    trimmed !== 'None' &&
    trimmed !== 'Unknown' &&
    !trimmed.startsWith('Unknown ')
  );
}

function clearRetryTimer(entry: InternalJob): void {
  if (entry.retryTimer) {
    clearTimeout(entry.retryTimer);
    entry.retryTimer = null;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function convertVttToPlainText(vttContent: string): string {
  const normalized = vttContent.replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const lines: string[] = [];

  for (const block of blocks) {
    const rawLines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (rawLines.length === 0) continue;
    const head = rawLines[0];
    if (
      /^WEBVTT\b/i.test(head) ||
      /^NOTE\b/i.test(head) ||
      /^STYLE\b/i.test(head) ||
      /^REGION\b/i.test(head) ||
      /^Kind:/i.test(head) ||
      /^Language:/i.test(head)
    ) {
      continue;
    }

    const textLines = rawLines.filter((line) => {
      if (/^\d+$/.test(line)) return false;
      if (line.includes('-->')) return false;
      return true;
    });

    for (const line of textLines) {
      const stripped = decodeHtmlEntities(line.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      if (!stripped) continue;
      if (lines.length === 0 || lines[lines.length - 1] !== stripped) {
        lines.push(stripped);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

function convertStagedVttsToTxt(baseDir: string): void {
  if (!fs.existsSync(baseDir)) return;
  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.vtt') {
        try {
          const content = fs.readFileSync(full, 'utf8');
          const txt = convertVttToPlainText(content);
          const txtPath = `${full.slice(0, -4)}.txt`;
          if (txt.trim()) {
            fs.writeFileSync(txtPath, txt, 'utf8');
          }
          fs.unlinkSync(full);
        } catch {
          // Leave file alone if conversion fails
        }
      }
    }
  };
  walk(baseDir);
}

function extractSourceSiteFolder(rawUrl: string, engine?: MediaEngineType): string {
  if (engine === 'spotdl') return 'Spotify';
  try {
    const host = new URL(rawUrl).hostname.replace(/^(www\.|m\.|music\.)/i, '').toLowerCase();
    if (host.includes('youtube.') || host === 'youtu.be') return 'YouTube';
    if (host.includes('spotify.')) return 'Spotify';
    if (host.includes('tiktok.')) return 'TikTok';
    if (host.includes('instagram.')) return 'Instagram';
    if (host === 'x.com' || host.includes('twitter.')) return 'X';
    if (host.includes('soundcloud.')) return 'SoundCloud';
    if (host.includes('vimeo.')) return 'Vimeo';
    if (host.includes('reddit.')) return 'Reddit';
    if (host.includes('twitch.')) return 'Twitch';
    if (host.includes('facebook.') || host === 'fb.watch') return 'Facebook';
    const label = host.split('.')[0] || 'Downloads';
    return sanitizeFolderSegment(label.charAt(0).toUpperCase() + label.slice(1), 'Web');
  } catch {
    return 'Web';
  }
}

function resolveAutoSubfolderDir(
  entry: InternalJob,
  isMultiFile: boolean,
): { targetDir: string; alreadyPlaylistScoped: boolean } {
  const mode = entry.data.settings.subfolderMode ?? 'none';
  if (mode === 'none') {
    return { targetDir: entry.jobDir, alreadyPlaylistScoped: false };
  }

  let folderName = '';
  let alreadyPlaylistScoped = false;

  if (mode === 'creator') {
    folderName = sanitizeFolderSegment(entry.data.author || 'Unknown Creator', 'Unknown Creator');
  } else if (mode === 'source') {
    folderName = extractSourceSiteFolder(entry.data.url, entry.data.engine);
  } else if (mode === 'date') {
    const now = new Date();
    folderName = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  } else if (mode === 'playlist') {
    if (isMultiFile || entry.data.settings.playlist.mode !== 'single') {
      folderName = sanitizeFolderSegment(entry.data.title || 'Playlist', 'Playlist');
      alreadyPlaylistScoped = true;
    }
  }

  if (!folderName) {
    return { targetDir: entry.jobDir, alreadyPlaylistScoped: false };
  }

  const confined = resolveConfinedPath(entry.jobDir, folderName);
  return {
    targetDir: confined ?? entry.jobDir,
    alreadyPlaylistScoped: confined ? alreadyPlaylistScoped : false,
  };
}

function collectFilesRecursively(
  baseDir: string,
  includeImages = false,
  primaryKind: 'media' | 'image' | 'subtitle' = 'media',
): Array<{ rel: string; abs: string; size: number }> {
  const results: Array<{ rel: string; abs: string; size: number }> = [];
  if (!fs.existsSync(baseDir)) return results;

  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (TEMP_EXTS.has(ext)) continue;
        if (SIDECAR_ONLY_EXTS.has(ext) && !(includeImages && IMAGE_EXTS.has(ext))) {
          continue;
        }
        try {
          const st = fs.statSync(full);
          if (st.size > 0) {
            const rel = path.relative(baseDir, full).replace(/\\/g, '/');
            results.push({ rel, abs: full, size: st.size });
          }
        } catch {
          // ignore
        }
      }
    }
  };

  walk(baseDir);

  const primarySet =
    primaryKind === 'image'
      ? IMAGE_EXTS
      : primaryKind === 'subtitle'
        ? SUBTITLE_EXTS
        : MEDIA_EXTS;

  return results.sort((a, b) => {
    const aIsPrimary = primarySet.has(path.extname(a.rel).toLowerCase());
    const bIsPrimary = primarySet.has(path.extname(b.rel).toLowerCase());
    if (aIsPrimary !== bIsPrimary) return aIsPrimary ? -1 : 1;
    return a.rel.localeCompare(b.rel);
  });
}

function moveFileSafe(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    try {
      fs.unlinkSync(src);
    } catch {
      // ignore
    }
  }
}

function resolveUniqueFilePath(targetDir: string, fileName: string): string {
  const ext = path.extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  let candidate = path.join(targetDir, fileName);
  let counter = 2;
  while (fs.existsSync(candidate) && counter < 500) {
    candidate = path.join(targetDir, `${stem} (${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}

function resolveUniqueSubdir(parentDir: string, desiredName: string): string {
  const safeName = sanitizeFolderSegment(desiredName, 'Downloads');
  let candidate = path.join(parentDir, safeName);
  let counter = 2;
  while (fs.existsSync(candidate) && counter < 500) {
    candidate = path.join(parentDir, `${safeName} (${counter})`);
    counter += 1;
  }
  return candidate;
}

function isRetryableError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  if (!lower) return true;
  const nonRetryable = [
    'canceled',
    'force stopped',
    'stopped when app was closed',
    'offline',
    'no internet',
    'unsupported',
    'not supported',
    'invalid link',
    'invalid spotify',
    'podcast',
    'episode',
    'disabled',
    'turned off',
    'sign in',
    'sign-in',
    'private',
    'region',
    'geo',
    'not found (404)',
    'http 404',
    'invalid client',
    'invalid credentials',
    'unauthorized',
    'no subtitles',
    'no thumbnail',
    'no cover art',
  ];
  return !nonRetryable.some((token) => lower.includes(token));
}

function scheduleAutoRetryIfEligible(
  jobEntry: InternalJob,
  errorMessage: string,
): boolean {
  if (isShuttingDown) return false;
  const live = jobs.get(jobEntry.data.id);
  if (!live || live.data.status === 'canceled') return false;
  const maxRetries = getAutoRetryAttempts();
  const used = live.data.retryCount ?? 0;
  if (maxRetries <= 0 || used >= maxRetries || !isRetryableError(errorMessage)) {
    return false;
  }

  safeRemoveDir(live.stagingDir);
  clearRetryTimer(live);
  live.data.retryCount = used + 1;
  live.data.status = 'queued';
  live.data.progress = 0;
  live.data.speed = '';
  live.data.speedBytesPerSec = 0;
  live.data.eta = '';
  live.data.errorMessage = null;
  saveJobsToDisk();
  broadcastJobs();

  const timer = setTimeout(() => {
    live.retryTimer = null;
    if (!isShuttingDown && live.data.status === 'queued') {
      processQueue();
    }
  }, 3000);
  timer.unref?.();
  live.retryTimer = timer;
  return true;
}

function finalizeJobOutputs(entry: InternalJob): number {
  const isThumbnailOnly = Boolean(entry.data.settings.thumbnailOnly);
  const isSubtitlesOnly = Boolean(entry.data.settings.subtitlesOnly);
  const wantsTxtTranscript =
    entry.data.settings.subtitles.format === 'txt' &&
    (isSubtitlesOnly ||
      (entry.data.settings.subtitles.enabled && !entry.data.settings.subtitles.embedInVideo));

  if (wantsTxtTranscript) {
    convertStagedVttsToTxt(entry.stagingDir);
  }

  const keepImages = isThumbnailOnly || Boolean(entry.data.settings.writeThumbnailFile);
  const primaryKind: 'media' | 'image' | 'subtitle' = isThumbnailOnly
    ? 'image'
    : isSubtitlesOnly
      ? 'subtitle'
      : 'media';

  const stagedFiles = collectFilesRecursively(entry.stagingDir, keepImages, primaryKind);
  if (stagedFiles.length === 0) {
    safeRemoveDir(entry.stagingDir);
    return 0;
  }

  const primarySet =
    primaryKind === 'image'
      ? IMAGE_EXTS
      : primaryKind === 'subtitle'
        ? SUBTITLE_EXTS
        : MEDIA_EXTS;

  const primaryMediaCount = stagedFiles.filter((f) =>
    primarySet.has(path.extname(f.rel).toLowerCase()),
  ).length;
  const isMultiFile = stagedFiles.length > 1 && primaryMediaCount > 1;
  const isDesktop = process.env.MEDIAFORGE_DESKTOP === '1';
  const useDirectFilesystemRules = isDesktop || hasCustomDownloadDir();
  const duplicateMode = entry.data.settings.duplicateMode ?? 'rename';

  const { targetDir: baseTargetDir, alreadyPlaylistScoped } = useDirectFilesystemRules
    ? resolveAutoSubfolderDir(entry, isMultiFile)
    : { targetDir: entry.jobDir, alreadyPlaylistScoped: false };

  const outputFiles: JobOutputFile[] = [];
  let outputDir = baseTargetDir;

  const placeFile = (
    srcAbs: string,
    destDir: string,
    desiredRelPath: string,
    fallbackSize: number,
  ): { destPath: string; size: number } | null => {
    const normalizedRel = desiredRelPath
      .split('/')
      .filter((seg) => seg && seg !== '.' && seg !== '..')
      .join(path.sep);
    const directDest = resolveConfinedPath(destDir, normalizedRel);
    if (!directDest) return null;

    if (useDirectFilesystemRules && fs.existsSync(directDest)) {
      if (duplicateMode === 'skip') {
        try {
          fs.unlinkSync(srcAbs);
        } catch {
          // ignore
        }
        try {
          const existingStat = fs.statSync(directDest);
          return { destPath: directDest, size: existingStat.size };
        } catch {
          return { destPath: directDest, size: fallbackSize };
        }
      }
      if (duplicateMode === 'overwrite') {
        try {
          fs.unlinkSync(directDest);
        } catch {
          // ignore
        }
        moveFileSafe(srcAbs, directDest);
        return { destPath: directDest, size: fallbackSize };
      }
      const uniqueDest = resolveUniqueFilePath(
        path.dirname(directDest),
        path.basename(directDest),
      );
      moveFileSafe(srcAbs, uniqueDest);
      return { destPath: uniqueDest, size: fallbackSize };
    }

    moveFileSafe(srcAbs, directDest);
    return { destPath: directDest, size: fallbackSize };
  };

  if (stagedFiles.length === 1) {
    const only = stagedFiles[0];
    fs.mkdirSync(baseTargetDir, { recursive: true });
    const placed = placeFile(only.abs, baseTargetDir, path.basename(only.rel), only.size);
    if (!placed) {
      safeRemoveDir(entry.stagingDir);
      return 0;
    }
    const baseName = path.basename(placed.destPath);
    outputFiles.push({
      relativePath: baseName,
      fileName: baseName,
      sizeBytes: placed.size,
      fileSize: formatBytes(placed.size),
    });
    outputDir = baseTargetDir;
    entry.data.outputFileName = baseName;
    entry.data.localFilePath = placed.destPath;
    entry.data.fileSize = formatBytes(placed.size);
  } else {
    fs.mkdirSync(baseTargetDir, { recursive: true });
    let targetSubdir = baseTargetDir;
    if (useDirectFilesystemRules && !alreadyPlaylistScoped) {
      const safeName = sanitizeFolderSegment(entry.data.title || 'Collection', 'Collection');
      targetSubdir =
        duplicateMode === 'rename'
          ? resolveUniqueSubdir(baseTargetDir, safeName)
          : path.join(baseTargetDir, safeName);
    }
    fs.mkdirSync(targetSubdir, { recursive: true });

    let totalBytes = 0;
    let firstFileAbs = '';
    let firstFileName = '';

    for (const file of stagedFiles) {
      const placed = placeFile(file.abs, targetSubdir, file.rel, file.size);
      if (!placed) continue;
      const relPosix = path.relative(targetSubdir, placed.destPath).replace(/\\/g, '/');
      const fileName = path.basename(placed.destPath);
      if (!firstFileAbs) {
        firstFileAbs = placed.destPath;
        firstFileName = fileName;
      }
      totalBytes += placed.size;
      outputFiles.push({
        relativePath: relPosix,
        fileName,
        sizeBytes: placed.size,
        fileSize: formatBytes(placed.size),
      });
    }

    outputDir = targetSubdir;
    entry.data.outputFileName = firstFileName || null;
    entry.data.localFilePath = isMultiFile ? targetSubdir : firstFileAbs || targetSubdir;
    entry.data.fileSize = formatBytes(totalBytes);
  }

  entry.data.outputFiles = outputFiles;
  entry.data.outputDir = outputDir;
  entry.data.isMultiFile = outputFiles.length > 1;
  safeRemoveDir(entry.stagingDir);
  return outputFiles.length;
}

async function runJob(jobEntry: InternalJob): Promise<void> {
  const engine: MediaEngineType =
    jobEntry.data.engine ?? (isSpotifyUrl(jobEntry.data.url) ? 'spotdl' : 'yt-dlp');
  jobEntry.data.engine = engine;

  if (!jobEntry.data.settings.network.proxyUrl) {
    let conn = await checkInternetConnectivity();
    if (!conn.online) {
      conn = await checkInternetConnectivity(true);
    }
    if (!conn.online) {
      jobEntry.data.status = 'failed';
      jobEntry.data.speed = '';
      jobEntry.data.speedBytesPerSec = 0;
      jobEntry.data.eta = '';
      jobEntry.data.errorMessage =
        "You're offline. Reconnect to download media.";
      saveJobsToDisk();
      broadcastJobs();
      processQueue();
      return;
    }
  }

  if (engine === 'spotdl' && jobEntry.data.settings.subtitlesOnly) {
    jobEntry.data.status = 'failed';
    jobEntry.data.errorMessage =
      'Subtitles-only mode is not supported for Spotify links.';
    saveJobsToDisk();
    broadcastJobs();
    processQueue();
    return;
  }

  if (engine === 'spotdl' && jobEntry.data.settings.thumbnailOnly) {
    await runThumbnailOnlySpotifyJob(jobEntry);
    return;
  }

  if (engine === 'spotdl' && !isSpotdlEnabled()) {
    jobEntry.data.status = 'failed';
    jobEntry.data.errorMessage =
      'Spotify downloads (spotDL) are disabled. Enable them in Settings to download this link.';
    saveJobsToDisk();
    broadcastJobs();
    processQueue();
    return;
  }

  let binaryPath = '';
  let ffmpegBin: string | null = null;
  let args: string[] = [];

  if (engine === 'spotdl') {
    const [spotdlInfo, resolvedFfmpeg] = await Promise.all([
      ensureSpotdlBinary(),
      findFfmpegFallbackSafe(),
    ]);
    if (jobEntry.data.status === 'canceled') {
      broadcastJobs();
      processQueue();
      return;
    }
    if (!spotdlInfo) {
      jobEntry.data.status = 'failed';
      jobEntry.data.errorMessage =
        'spotDL is not installed yet. Check Settings → Spotify (spotDL) to retry setup or install via pip.';
      saveJobsToDisk();
      broadcastJobs();
      processQueue();
      return;
    }
    binaryPath = spotdlInfo.binPath;
    ffmpegBin = resolvedFfmpeg;
    const creds = getSpotifyCredentials();
    safeRemoveDir(jobEntry.stagingDir);
    fs.mkdirSync(jobEntry.stagingDir, { recursive: true });
    args = buildSpotdlArgs({
      url: jobEntry.data.url,
      settings: jobEntry.data.settings,
      outputDir: jobEntry.stagingDir,
      ffmpegBin,
      clientId: creds.clientId || undefined,
      clientSecret: creds.clientSecret || undefined,
    });
  } else {
    const [ytdlpBin, resolvedFfmpeg] = await Promise.all([
      ensureYtdlpBinary(),
      findFfmpegFallbackSafe(),
    ]);
    if (jobEntry.data.status === 'canceled') {
      broadcastJobs();
      processQueue();
      return;
    }
    if (!ytdlpBin) {
      jobEntry.data.status = 'failed';
      jobEntry.data.errorMessage =
        'Could not automatically install yt-dlp. Check your internet connection and retry.';
      saveJobsToDisk();
      broadcastJobs();
      processQueue();
      return;
    }
    binaryPath = ytdlpBin;
    ffmpegBin = resolvedFfmpeg;
    safeRemoveDir(jobEntry.stagingDir);
    fs.mkdirSync(jobEntry.stagingDir, { recursive: true });
    args = buildYtdlpArgs(
      jobEntry.data.url,
      jobEntry.data.settings,
      jobEntry.stagingDir,
      ffmpegBin,
    );
  }

  const liveEntry = jobs.get(jobEntry.data.id);
  if (isShuttingDown || !liveEntry || liveEntry.data.status === 'canceled') {
    safeRemoveDir(jobEntry.stagingDir);
    return;
  }

  const child = spawn(binaryPath, args, {
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  jobEntry.process = child;

  let stderrBuffer = '';
  let lastProgressBroadcastAt = 0;
  let spotdlTotalTracks = 1;
  let spotdlCompletedTracks = 0;

  const emitProgressBroadcast = (force = false) => {
    const now = Date.now();
    if (force || now - lastProgressBroadcastAt >= 120) {
      lastProgressBroadcastAt = now;
      broadcastJobs();
      maybeSaveProgressToDisk();
    }
  };

  const handleSpotdlLine = (line: string, fromStderr: boolean) => {
    const event = parseSpotdlOutputLine(line);
    if (event) {
      const prevStatus = jobEntry.data.status;
      if (event.totalTracks) {
        spotdlTotalTracks = Math.max(1, event.totalTracks);
      }
      if (event.completedTrack) {
        spotdlCompletedTracks = Math.min(spotdlTotalTracks, spotdlCompletedTracks + 1);
        jobEntry.data.progress = Math.min(
          99,
          Math.round((spotdlCompletedTracks / spotdlTotalTracks) * 100),
        );
      } else if (typeof event.percent === 'number') {
        const trackProgress = event.percent / 100;
        const overall =
          ((spotdlCompletedTracks + trackProgress) / spotdlTotalTracks) * 100;
        jobEntry.data.progress = Math.max(
          jobEntry.data.progress,
          Math.min(99, overall),
        );
      }
      if (event.phase) {
        jobEntry.data.status = event.phase;
      }
      emitProgressBroadcast(prevStatus !== jobEntry.data.status || Boolean(event.completedTrack));
    }

    if (
      fromStderr ||
      /error|exception|rate limit|429|traceback|lookup|could not find|no results|unable to|failed|audio provider|skipped/i.test(
        line,
      )
    ) {
      const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
      if (clean) {
        stderrBuffer += `${clean}\n`;
        if (stderrBuffer.length > 8192) {
          stderrBuffer = stderrBuffer.slice(-8192);
        }
      }
    }
  };

  const handleYtdlpLine = (line: string, fromStderr: boolean) => {
    const trimmed = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
    if (!trimmed) return;

    if (trimmed.startsWith('MF_PROG|')) {
      const parts = trimmed.split('|');
      const percentStr = (parts[1] ?? '').replace('%', '').trim();
      const speedStr = (parts[2] ?? '').trim();
      const etaStr = (parts[3] ?? '').trim();
      const sizeStr = (parts[4] ?? '').trim();
      const phaseStr = (parts[5] ?? '').trim().toLowerCase();
      const rawSpeedNum = Number.parseFloat((parts[6] ?? '').trim());
      const downloadedStr = (parts[7] ?? '').trim();
      const downloadedBytes = Number.parseFloat((parts[8] ?? '').trim());
      const totalBytes = Number.parseFloat((parts[9] ?? '').trim());
      const totalEstBytes = Number.parseFloat((parts[10] ?? '').trim());
      const fragIdx = Number.parseFloat((parts[11] ?? '').trim());
      const fragCount = Number.parseFloat((parts[12] ?? '').trim());

      const prevStatus = jobEntry.data.status;

      let parsedPct = Number.parseFloat(percentStr);
      if (Number.isNaN(parsedPct)) {
        const denom =
          Number.isFinite(totalBytes) && totalBytes > 0
            ? totalBytes
            : Number.isFinite(totalEstBytes) && totalEstBytes > 0
              ? totalEstBytes
              : 0;
        if (Number.isFinite(downloadedBytes) && downloadedBytes > 0 && denom > 0) {
          parsedPct = (downloadedBytes / denom) * 100;
        } else if (
          Number.isFinite(fragIdx) &&
          Number.isFinite(fragCount) &&
          fragCount > 0 &&
          fragIdx >= 0
        ) {
          parsedPct = (fragIdx / fragCount) * 100;
        }
      }

      if (!Number.isNaN(parsedPct)) {
        jobEntry.data.progress = Math.max(0, Math.min(100, parsedPct));
      }

      const resolvedSpeedBytes =
        Number.isFinite(rawSpeedNum) && rawSpeedNum > 0
          ? rawSpeedNum
          : isValidField(speedStr)
            ? parseSpeedStringToBytes(speedStr)
            : 0;

      if (resolvedSpeedBytes > 0) {
        jobEntry.data.speedBytesPerSec = resolvedSpeedBytes;
        if (resolvedSpeedBytes > jobEntry.data.peakSpeedBytesPerSec) {
          jobEntry.data.peakSpeedBytesPerSec = resolvedSpeedBytes;
        }
      }

      if (isValidField(speedStr)) {
        jobEntry.data.speed = speedStr;
      } else if (resolvedSpeedBytes > 0) {
        jobEntry.data.speed = `${formatBytes(resolvedSpeedBytes)}/s`;
      }

      if (isValidField(downloadedStr)) {
        jobEntry.data.downloadedSize = downloadedStr;
      } else if (Number.isFinite(downloadedBytes) && downloadedBytes > 0) {
        jobEntry.data.downloadedSize = formatBytes(downloadedBytes);
      }

      if (isValidField(etaStr)) {
        jobEntry.data.eta = etaStr;
      }

      if (isValidField(sizeStr)) {
        jobEntry.data.fileSize = sizeStr;
      } else if (Number.isFinite(totalBytes) && totalBytes > 0) {
        jobEntry.data.fileSize = formatBytes(totalBytes);
      } else if (Number.isFinite(totalEstBytes) && totalEstBytes > 0) {
        jobEntry.data.fileSize = formatBytes(totalEstBytes);
      }

      if (phaseStr === 'finished') {
        jobEntry.data.status = 'merging';
        jobEntry.data.progress = 99;
        jobEntry.data.speed = '';
        jobEntry.data.speedBytesPerSec = 0;
        jobEntry.data.eta = '';
      } else if (phaseStr === 'downloading' || !phaseStr || phaseStr === 'na') {
        jobEntry.data.status = 'downloading';
      }

      emitProgressBroadcast(prevStatus !== jobEntry.data.status);
      return;
    }

    if (trimmed.startsWith('MF_FILE|')) {
      return;
    }

    // Fallback parser for standard yt-dlp progress lines
    const stdProg = trimmed.match(
      /^\[download\]\s+([\d.]+)%\s+of\s+~?\s*([^\s]+)(?:\s+at\s+([^\s]+))?(?:\s+ETA\s+([^\s]+))?/i,
    );
    if (stdProg) {
      const prevStatus = jobEntry.data.status;
      jobEntry.data.status = 'downloading';
      const pct = Number.parseFloat(stdProg[1]);
      if (!Number.isNaN(pct)) {
        jobEntry.data.progress = Math.max(0, Math.min(100, pct));
      }
      if (isValidField(stdProg[2])) jobEntry.data.fileSize = stdProg[2];
      if (isValidField(stdProg[3])) {
        jobEntry.data.speed = stdProg[3];
        const parsedSpeed = parseSpeedStringToBytes(stdProg[3]);
        if (parsedSpeed > 0) {
          jobEntry.data.speedBytesPerSec = parsedSpeed;
        }
      }
      if (isValidField(stdProg[4])) jobEntry.data.eta = stdProg[4];
      emitProgressBroadcast(prevStatus !== 'downloading');
      return;
    }

    if (
      trimmed.includes('[Merger]') ||
      trimmed.includes('[ExtractAudio]') ||
      trimmed.includes('[EmbedThumbnail]') ||
      trimmed.includes('[ThumbnailsConvertor]') ||
      trimmed.includes('[VideoRemuxer]') ||
      trimmed.includes('[Metadata]') ||
      trimmed.includes('[Fixup') ||
      trimmed.includes('[SponsorBlock]')
    ) {
      jobEntry.data.status = 'merging';
      jobEntry.data.speed = '';
      jobEntry.data.speedBytesPerSec = 0;
      jobEntry.data.eta = '';
      emitProgressBroadcast(true);
      return;
    }

    if (fromStderr) {
      stderrBuffer += `${trimmed}\n`;
      if (stderrBuffer.length > 8192) {
        stderrBuffer = stderrBuffer.slice(-8192);
      }
    }
  };

  const handleLine = engine === 'spotdl' ? handleSpotdlLine : handleYtdlpLine;

  let stdoutRem = '';
  child.stdout.on('data', (chunk: Buffer) => {
    const combined = stdoutRem + chunk.toString('utf8');
    const lines = combined.split(/\r?\n|\r/);
    stdoutRem = lines.pop() ?? '';
    for (const line of lines) handleLine(line, false);
  });

  let stderrRem = '';
  child.stderr.on('data', (chunk: Buffer) => {
    const combined = stderrRem + chunk.toString('utf8');
    const lines = combined.split(/\r?\n|\r/);
    stderrRem = lines.pop() ?? '';
    for (const line of lines) handleLine(line, true);
  });

  child.on('error', (err) => {
    if (jobEntry.killTimer) {
      clearTimeout(jobEntry.killTimer);
      jobEntry.killTimer = null;
    }
    jobEntry.process = null;
    safeRemoveDir(jobEntry.stagingDir);
    if (jobEntry.data.status !== 'canceled') {
      const errMsg = err.message || 'Unable to start download process.';
      if (!scheduleAutoRetryIfEligible(jobEntry, errMsg)) {
        jobEntry.data.status = 'failed';
        jobEntry.data.speed = '';
        jobEntry.data.speedBytesPerSec = 0;
        jobEntry.data.errorMessage = errMsg;
        saveJobsToDisk();
        broadcastJobs();
      }
    }
    void processQueue();
  });

  child.on('close', (code) => {
    void (async () => {
      if (jobEntry.killTimer) {
        clearTimeout(jobEntry.killTimer);
        jobEntry.killTimer = null;
      }
      if (stdoutRem) handleLine(stdoutRem, false);
      if (stderrRem) handleLine(stderrRem, true);
      jobEntry.process = null;

      if (jobEntry.data.status === 'canceled') {
        safeRemoveDir(jobEntry.stagingDir);
        broadcastJobs();
        void processQueue();
        return;
      }

      if (code === 0) {
        const savedCount = finalizeJobOutputs(jobEntry);
        if (savedCount === 0) {
          const parsed = stderrBuffer.trim()
            ? parseFriendlyError(stderrBuffer, engine)
            : '';
          const errMsg =
            parsed && parsed !== 'Download could not be completed.'
              ? parsed
              : engine === 'spotdl'
                ? 'No matching audio file was saved for this Spotify link. Try another Audio Source in Presets.'
                : jobEntry.data.settings.subtitlesOnly
                  ? 'No subtitles or transcript were available for this link.'
                  : jobEntry.data.settings.thumbnailOnly
                    ? 'No thumbnail image was available for this link.'
                    : 'No media file was saved for this link.';
          if (scheduleAutoRetryIfEligible(jobEntry, errMsg)) {
            void processQueue();
            return;
          }
          jobEntry.data.status = 'failed';
          jobEntry.data.speed = '';
          jobEntry.data.speedBytesPerSec = 0;
          jobEntry.data.eta = '';
          jobEntry.data.errorMessage = errMsg;
        } else {
          jobEntry.data.status = 'completed';
          jobEntry.data.progress = 100;
          jobEntry.data.speed = '';
          jobEntry.data.speedBytesPerSec = 0;
          jobEntry.data.eta = '';
          jobEntry.data.completedAt = Date.now();
        }
      } else {
        safeRemoveDir(jobEntry.stagingDir);
        let errMsg: string;
        if (
          !jobEntry.data.settings.network.proxyUrl &&
          isLikelyNetworkErrorText(stderrBuffer)
        ) {
          const conn = await checkInternetConnectivity(true);
          errMsg = conn.online
            ? parseFriendlyError(stderrBuffer, engine)
            : "You're offline. Reconnect to download media.";
        } else {
          errMsg = parseFriendlyError(stderrBuffer, engine);
        }
        if (scheduleAutoRetryIfEligible(jobEntry, errMsg)) {
          void processQueue();
          return;
        }
        jobEntry.data.status = 'failed';
        jobEntry.data.speed = '';
        jobEntry.data.speedBytesPerSec = 0;
        jobEntry.data.eta = '';
        jobEntry.data.errorMessage = errMsg;
      }

      saveJobsToDisk();
      broadcastJobs();
      void processQueue();
    })();
  });
}

async function runThumbnailOnlySpotifyJob(jobEntry: InternalJob): Promise<void> {
  const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
  jobEntry.data.status = 'downloading';
  jobEntry.data.progress = 15;
  jobEntry.data.speed = '';
  jobEntry.data.eta = '';
  broadcastJobs();

  const isCanceled = () =>
    isShuttingDown || jobs.get(jobEntry.data.id)?.data.status === 'canceled';

  const failJob = (message: string) => {
    safeRemoveDir(jobEntry.stagingDir);
    if (isCanceled()) return;
    jobEntry.data.status = 'failed';
    jobEntry.data.speed = '';
    jobEntry.data.speedBytesPerSec = 0;
    jobEntry.data.eta = '';
    jobEntry.data.errorMessage = message;
    saveJobsToDisk();
    broadcastJobs();
    void processQueue();
  };

  try {
    let imageUrl = jobEntry.data.thumbnail?.trim() || '';
    if (!imageUrl) {
      const fast = await inspectSpotifyFast(jobEntry.data.url);
      if (isCanceled()) {
        safeRemoveDir(jobEntry.stagingDir);
        return;
      }
      imageUrl = fast.preview?.thumbnail?.trim() || '';
      if (imageUrl && !jobEntry.data.thumbnail) {
        jobEntry.data.thumbnail = imageUrl;
      }
    }

    if (!imageUrl) {
      failJob('No cover art thumbnail was found for this Spotify link.');
      return;
    }

    const validated = validateExternalMediaUrl(imageUrl);
    if (!validated.valid) {
      failJob('Cover art URL could not be verified safely.');
      return;
    }

    const response = await fetch(validated.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });

    if (isCanceled()) {
      safeRemoveDir(jobEntry.stagingDir);
      return;
    }

    if (!response.ok) {
      failJob(`Unable to download cover art (HTTP ${response.status}).`);
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      failJob('Spotify returned an unexpected file instead of a cover art image.');
      return;
    }

    const contentLength = Number.parseInt(response.headers.get('content-length') || '0', 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
      failJob('Cover art image exceeds the 25 MB size limit.');
      return;
    }

    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
      failJob('Downloaded cover art image was empty or too large.');
      return;
    }

    if (isCanceled()) {
      safeRemoveDir(jobEntry.stagingDir);
      return;
    }

    const extFromMime = contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
        ? 'webp'
        : contentType.includes('avif')
          ? 'avif'
          : contentType.includes('gif')
            ? 'gif'
            : 'jpg';

    let baseStem = sanitizeFolderSegment(jobEntry.data.title || 'cover-art', 'cover-art');
    if (jobEntry.data.settings.restrictFilenames) {
      baseStem = baseStem.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'cover-art';
    }

    safeRemoveDir(jobEntry.stagingDir);
    fs.mkdirSync(jobEntry.stagingDir, { recursive: true });
    const rawPath = path.join(jobEntry.stagingDir, `${baseStem}.${extFromMime}`);
    fs.writeFileSync(rawPath, buf);

    const desiredFmt = jobEntry.data.settings.thumbnailFormat ?? 'jpg';
    if (desiredFmt !== 'original' && desiredFmt !== extFromMime) {
      const ffmpegBin = await findFfmpegFallbackSafe();
      if (isCanceled()) {
        safeRemoveDir(jobEntry.stagingDir);
        return;
      }
      if (ffmpegBin) {
        jobEntry.data.status = 'merging';
        jobEntry.data.progress = 80;
        broadcastJobs();
        const convertedPath = path.join(jobEntry.stagingDir, `${baseStem}.${desiredFmt}`);
        await new Promise<void>((resolve) => {
          const proc = spawn(
            ffmpegBin,
            ['-y', '-loglevel', 'error', '-i', rawPath, convertedPath],
            {
              shell: false,
              windowsHide: true,
              detached: process.platform !== 'win32',
            },
          );
          jobEntry.process = proc;
          proc.on('error', () => {
            jobEntry.process = null;
            resolve();
          });
          proc.on('close', (code) => {
            jobEntry.process = null;
            if (code === 0 && fs.existsSync(convertedPath) && fs.statSync(convertedPath).size > 0) {
              try {
                fs.unlinkSync(rawPath);
              } catch {
                // ignore
              }
            } else if (fs.existsSync(convertedPath)) {
              try {
                fs.unlinkSync(convertedPath);
              } catch {
                // ignore
              }
            }
            resolve();
          });
        });
      }
    }

    if (isCanceled()) {
      safeRemoveDir(jobEntry.stagingDir);
      return;
    }

    const savedCount = finalizeJobOutputs(jobEntry);
    if (savedCount === 0) {
      failJob('No cover art image was saved for this Spotify link.');
      return;
    }

    jobEntry.data.status = 'completed';
    jobEntry.data.progress = 100;
    jobEntry.data.speed = '';
    jobEntry.data.speedBytesPerSec = 0;
    jobEntry.data.eta = '';
    jobEntry.data.completedAt = Date.now();
    saveJobsToDisk();
    broadcastJobs();
    void processQueue();
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Timed out while downloading cover art from Spotify.'
        : err instanceof Error
          ? err.message
          : 'Unable to download Spotify cover art.';
    failJob(msg);
  }
}

async function findFfmpegFallbackSafe(): Promise<string | null> {
  try {
    return await ensureFfmpegBinary();
  } catch {
    return null;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function enqueueJob(params: {
  url: string;
  title?: string;
  author?: string;
  thumbnail?: string | null;
  settings: DownloadSettings;
}): DownloadJob {
  const id = crypto.randomUUID();
  const engine: MediaEngineType = isSpotifyUrl(params.url) ? 'spotdl' : 'yt-dlp';
  const isDesktop = process.env.MEDIAFORGE_DESKTOP === '1';
  const presetSaveDir =
    typeof params.settings.saveDir === 'string' &&
    params.settings.saveDir.trim().length > 0
      ? params.settings.saveDir.trim()
      : null;
  const jobDir = presetSaveDir
    ? presetSaveDir
    : isDesktop || hasCustomDownloadDir()
      ? getActiveDownloadDir()
      : path.join(getWebDownloadsRoot(), id);
  const stagingDir = getJobStagingDir(id);

  const job: DownloadJob = {
    id,
    url: params.url,
    title: params.title?.trim() || params.url,
    author: params.author?.trim() || (engine === 'spotdl' ? 'Spotify' : 'Media Link'),
    thumbnail: params.thumbnail ?? null,
    qualitySummary:
      engine === 'spotdl'
        ? summarizeSpotdlQuality(params.settings)
        : summarizeQuality(params.settings),
    status: 'queued',
    progress: 0,
    speed: '',
    speedBytesPerSec: 0,
    peakSpeedBytesPerSec: 0,
    downloadedSize: '',
    eta: '',
    fileSize: '—',
    outputFileName: null,
    localFilePath: null,
    outputFiles: [],
    outputDir: null,
    isMultiFile: false,
    engine,
    errorMessage: null,
    createdAt: Date.now(),
    completedAt: null,
    settings: params.settings,
  };

  const seq = nextJobSeq++;
  jobs.set(id, {
    seq,
    data: job,
    process: null,
    killTimer: null,
    retryTimer: null,
    jobDir,
    stagingDir,
  });
  saveJobsToDisk();
  broadcastJobs();
  processQueue();
  return job;
}

export function cancelJob(id: string, immediateForce = false): DownloadJob | null {
  const entry = jobs.get(id);
  if (!entry) return null;
  clearRetryTimer(entry);
  entry.data.status = 'canceled';
  entry.data.speed = '';
  entry.data.speedBytesPerSec = 0;
  entry.data.eta = '';
  killProcessTree(entry, immediateForce);
  saveJobsToDisk();
  broadcastJobs();
  void processQueue();
  return entry.data;
}

export function retryJob(id: string): DownloadJob | null {
  const entry = jobs.get(id);
  if (!entry) return null;
  clearRetryTimer(entry);
  entry.data.retryCount = 0;
  entry.data.status = 'queued';
  entry.data.progress = 0;
  entry.data.speed = '';
  entry.data.speedBytesPerSec = 0;
  entry.data.peakSpeedBytesPerSec = 0;
  entry.data.downloadedSize = '';
  entry.data.eta = '';
  entry.data.errorMessage = null;
  entry.data.outputFileName = null;
  entry.data.localFilePath = null;
  entry.data.outputFiles = [];
  entry.data.outputDir = null;
  entry.data.isMultiFile = false;
  entry.data.completedAt = null;
  saveJobsToDisk();
  broadcastJobs();
  void processQueue();
  return entry.data;
}

export function removeJob(id: string): boolean {
  const entry = jobs.get(id);
  if (!entry) return false;
  clearRetryTimer(entry);
  if (entry.process) {
    entry.data.status = 'canceled';
    killProcessTree(entry);
  }
  safeRemoveDir(entry.stagingDir);
  if (process.env.MEDIAFORGE_DESKTOP !== '1') {
    const confined = resolveConfinedPath(getWebDownloadsRoot(), id);
    if (confined && fs.existsSync(confined)) {
      safeRemoveDir(confined);
    }
  }
  jobs.delete(id);
  saveJobsToDisk();
  broadcastJobs();
  return true;
}

export function clearFinishedJobs(): void {
  let removedAny = false;
  for (const [id, entry] of jobs.entries()) {
    if (
      entry.data.status === 'completed' ||
      entry.data.status === 'failed' ||
      entry.data.status === 'canceled'
    ) {
      clearRetryTimer(entry);
      if (entry.process) {
        entry.data.status = 'canceled';
        killProcessTree(entry);
      }
      safeRemoveDir(entry.stagingDir);
      if (process.env.MEDIAFORGE_DESKTOP !== '1') {
        const confined = resolveConfinedPath(getWebDownloadsRoot(), id);
        if (confined && fs.existsSync(confined)) {
          safeRemoveDir(confined);
        }
      }
      jobs.delete(id);
      removedAny = true;
    }
  }
  if (removedAny) {
    saveJobsToDisk();
    broadcastJobs();
  }
}

export function getJobFileForDownload(
  id: string,
  requestedRelativePath?: string,
): { filePath: string; fileName: string } | null {
  const entry = jobs.get(id);
  if (!entry || entry.data.status !== 'completed') {
    return null;
  }

  const root = entry.data.outputDir || entry.jobDir;
  const targetRel = requestedRelativePath?.trim()
    ? requestedRelativePath.trim()
    : entry.data.outputFiles?.[0]?.relativePath || entry.data.outputFileName;

  if (!targetRel) return null;

  const safePath = resolveConfinedPath(root, targetRel);
  if (!safePath || !fs.existsSync(safePath)) {
    return null;
  }

  try {
    if (!fs.statSync(safePath).isFile()) return null;
  } catch {
    return null;
  }

  return {
    filePath: safePath,
    fileName: path.basename(safePath),
  };
}

export function getJobZipForDownload(
  id: string,
): { zipName: string; entries: ZipSourceEntry[] } | null {
  const entry = jobs.get(id);
  if (!entry || entry.data.status !== 'completed') {
    return null;
  }

  const root = entry.data.outputDir || entry.jobDir;
  const files = entry.data.outputFiles ?? [];
  const entries: ZipSourceEntry[] = [];

  for (const f of files) {
    const safePath = resolveConfinedPath(root, f.relativePath);
    if (!safePath || !fs.existsSync(safePath)) continue;
    try {
      const st = fs.statSync(safePath);
      if (!st.isFile()) continue;
      entries.push({
        absPath: safePath,
        entryName: f.relativePath,
        sizeBytes: st.size,
        mtime: st.mtime,
      });
    } catch {
      // skip missing
    }
  }

  if (entries.length === 0) return null;
  return {
    zipName: `${sanitizeFolderSegment(entry.data.title || 'downloads', 'downloads')}.zip`,
    entries,
  };
}
