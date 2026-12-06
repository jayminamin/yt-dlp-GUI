import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import type { Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DownloadJob, DownloadSettings } from '../shared/types.ts';
import {
  buildYtdlpArgs,
  ensureFfmpegBinary,
  ensureYtdlpBinary,
  getActiveDownloadDir,
  getWebDownloadsRoot,
  hasCustomDownloadDir,
  summarizeQuality,
} from './engine.ts';
import { checkInternetConnectivity, isLikelyNetworkErrorText } from './connectivity.ts';
import { resolveConfinedPath } from './security.ts';

interface InternalJob {
  seq: number;
  data: DownloadJob;
  process: ChildProcess | null;
  jobDir: string;
}

let nextJobSeq = 1;
const jobs = new Map<string, InternalJob>();
const sseClients = new Set<Response>();

const MAX_CONCURRENT = 2;

const ROOT_DIR = process.cwd();
const DATA_DIR = process.env.MEDIAFORGE_DATA_DIR
  ? path.resolve(process.env.MEDIAFORGE_DATA_DIR)
  : ROOT_DIR;
const QUEUE_STORE_PATH = path.join(
  DATA_DIR,
  process.env.MEDIAFORGE_DATA_DIR ? 'queue-jobs.json' : '.queue-jobs.json',
);

interface PersistedJobRecord {
  seq: number;
  jobDir: string;
  data: DownloadJob;
}

let lastProgressDiskSaveAt = 0;

function saveJobsToDisk(): void {
  try {
    const dir = path.dirname(QUEUE_STORE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const records: PersistedJobRecord[] = Array.from(jobs.values())
      .map((entry) => ({
        seq: entry.seq,
        jobDir: entry.jobDir,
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

      jobs.set(data.id, {
        seq: item.seq,
        jobDir: item.jobDir,
        process: null,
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

function parseFriendlyError(rawOutput: string): string {
  const text = rawOutput.toLowerCase();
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
    .map((line) => line.replace(/^ERROR:\s*/i, '').trim())
    .filter(Boolean);
  return lines[lines.length - 1] || 'Download could not be completed.';
}

function processQueue(): void {
  let activeCount = Array.from(jobs.values()).filter(
    (item) => item.data.status === 'downloading' || item.data.status === 'merging',
  ).length;

  if (activeCount >= MAX_CONCURRENT) return;

  const queuedJobs = Array.from(jobs.values())
    .filter((item) => item.data.status === 'queued')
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

async function runJob(jobEntry: InternalJob): Promise<void> {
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

  const [ytdlpBin, ffmpegBin] = await Promise.all([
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
    jobEntry.data.errorMessage = 'Could not automatically install yt-dlp. Check your internet connection and retry.';
    saveJobsToDisk();
    broadcastJobs();
    processQueue();
    return;
  }

  fs.mkdirSync(jobEntry.jobDir, { recursive: true });

  const args = buildYtdlpArgs(
    jobEntry.data.url,
    jobEntry.data.settings,
    jobEntry.jobDir,
    ffmpegBin,
  );

  const jobStartedAt = Date.now();

  const child = spawn(ytdlpBin, args, {
    shell: false,
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  jobEntry.process = child;

  let stderrBuffer = '';
  let printedFilePath = '';
  let lastProgressBroadcastAt = 0;

  const emitProgressBroadcast = (force = false) => {
    const now = Date.now();
    if (force || now - lastProgressBroadcastAt >= 120) {
      lastProgressBroadcastAt = now;
      broadcastJobs();
      maybeSaveProgressToDisk();
    }
  };

  const handleLine = (line: string, fromStderr: boolean) => {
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
      printedFilePath = trimmed.slice('MF_FILE|'.length).trim();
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
    jobEntry.process = null;
    if (jobEntry.data.status !== 'canceled') {
      jobEntry.data.status = 'failed';
      jobEntry.data.speed = '';
      jobEntry.data.speedBytesPerSec = 0;
      jobEntry.data.errorMessage = err.message || 'Unable to start download process.';
      saveJobsToDisk();
      broadcastJobs();
    }
    void processQueue();
  });

  child.on('close', (code) => {
    void (async () => {
      if (stdoutRem) handleLine(stdoutRem, false);
      if (stderrRem) handleLine(stderrRem, true);
      jobEntry.process = null;

      if (jobEntry.data.status === 'canceled') {
        broadcastJobs();
        void processQueue();
        return;
      }

      if (code === 0) {
        let finalFile = printedFilePath;
        if (!finalFile || !fs.existsSync(finalFile)) {
          const ignoredExts = new Set([
            '.part',
            '.ytdl',
            '.tmp',
            '.temp',
            '.jpg',
            '.jpeg',
            '.png',
            '.webp',
            '.srt',
            '.vtt',
            '.ass',
            '.description',
            '.json',
          ]);
          const candidates = fs.existsSync(jobEntry.jobDir)
            ? fs
                .readdirSync(jobEntry.jobDir)
                .filter((f) => {
                  const ext = path.extname(f).toLowerCase();
                  return !ignoredExts.has(ext);
                })
                .map((f) => {
                  const full = path.join(jobEntry.jobDir, f);
                  try {
                    const st = fs.statSync(full);
                    return st.isFile() ? { full, stat: st } : null;
                  } catch {
                    return null;
                  }
                })
                .filter((item): item is { full: string; stat: fs.Stats } =>
                  Boolean(item && item.stat.mtimeMs >= jobStartedAt - 5000),
                )
                .sort((a, b) => {
                  const timeDiff = b.stat.mtimeMs - a.stat.mtimeMs;
                  if (Math.abs(timeDiff) > 2000) return timeDiff;
                  return b.stat.size - a.stat.size;
                })
            : [];
          if (candidates.length > 0) {
            finalFile = candidates[0].full;
          }
        }

        if (finalFile && fs.existsSync(finalFile)) {
          const stat = fs.statSync(finalFile);
          jobEntry.data.outputFileName = path.basename(finalFile);
          jobEntry.data.localFilePath = finalFile;
          jobEntry.data.fileSize = formatBytes(stat.size);
        }

        jobEntry.data.status = 'completed';
        jobEntry.data.progress = 100;
        jobEntry.data.speed = '';
        jobEntry.data.speedBytesPerSec = 0;
        jobEntry.data.eta = '';
        jobEntry.data.completedAt = Date.now();
      } else {
        jobEntry.data.status = 'failed';
        jobEntry.data.speed = '';
        jobEntry.data.speedBytesPerSec = 0;
        jobEntry.data.eta = '';
        if (
          !jobEntry.data.settings.network.proxyUrl &&
          isLikelyNetworkErrorText(stderrBuffer)
        ) {
          const conn = await checkInternetConnectivity(true);
          jobEntry.data.errorMessage = conn.online
            ? parseFriendlyError(stderrBuffer)
            : "You're offline. Reconnect to download media.";
        } else {
          jobEntry.data.errorMessage = parseFriendlyError(stderrBuffer);
        }
      }

      saveJobsToDisk();
      broadcastJobs();
      void processQueue();
    })();
  });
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

  const job: DownloadJob = {
    id,
    url: params.url,
    title: params.title?.trim() || params.url,
    author: params.author?.trim() || 'Media Link',
    thumbnail: params.thumbnail ?? null,
    qualitySummary: summarizeQuality(params.settings),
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
    errorMessage: null,
    createdAt: Date.now(),
    completedAt: null,
    settings: params.settings,
  };

  const seq = nextJobSeq++;
  jobs.set(id, { seq, data: job, process: null, jobDir });
  saveJobsToDisk();
  broadcastJobs();
  processQueue();
  return job;
}

export function cancelJob(id: string): DownloadJob | null {
  const entry = jobs.get(id);
  if (!entry) return null;
  entry.data.status = 'canceled';
  if (entry.process) {
    entry.process.kill('SIGTERM');
  }
  saveJobsToDisk();
  broadcastJobs();
  void processQueue();
  return entry.data;
}

export function retryJob(id: string): DownloadJob | null {
  const entry = jobs.get(id);
  if (!entry) return null;
  entry.data.status = 'queued';
  entry.data.progress = 0;
  entry.data.speed = '';
  entry.data.speedBytesPerSec = 0;
  entry.data.peakSpeedBytesPerSec = 0;
  entry.data.downloadedSize = '';
  entry.data.eta = '';
  entry.data.errorMessage = null;
  entry.data.completedAt = null;
  saveJobsToDisk();
  broadcastJobs();
  void processQueue();
  return entry.data;
}

export function removeJob(id: string): boolean {
  const entry = jobs.get(id);
  if (!entry) return false;
  if (entry.process) {
    entry.data.status = 'canceled';
    entry.process.kill('SIGTERM');
  }
  if (process.env.MEDIAFORGE_DESKTOP !== '1') {
    const confined = resolveConfinedPath(getWebDownloadsRoot(), id);
    if (confined && fs.existsSync(confined)) {
      fs.rmSync(confined, { recursive: true, force: true });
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
      const entryProcess = entry.process;
      if (entryProcess) {
        entry.data.status = 'canceled';
        entryProcess.kill('SIGTERM');
      }
      if (process.env.MEDIAFORGE_DESKTOP !== '1') {
        const confined = resolveConfinedPath(getWebDownloadsRoot(), id);
        if (confined && fs.existsSync(confined)) {
          fs.rmSync(confined, { recursive: true, force: true });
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

export function getJobFileForDownload(id: string): { filePath: string; fileName: string } | null {
  const entry = jobs.get(id);
  if (!entry || entry.data.status !== 'completed' || !entry.data.outputFileName) {
    return null;
  }

  const root = entry.jobDir;

  const safePath = resolveConfinedPath(root, entry.data.outputFileName);
  if (!safePath || !fs.existsSync(safePath)) {
    return null;
  }

  return {
    filePath: safePath,
    fileName: entry.data.outputFileName,
  };
}
