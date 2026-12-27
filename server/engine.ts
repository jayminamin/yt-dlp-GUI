import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import type { DownloadSettings, EngineStatus } from '../shared/types.ts';
import {
  sanitizeFormatId,
  sanitizeLanguageCode,
  sanitizePlaylistItems,
  sanitizeProxyUrl,
  sanitizeTimestamp,
} from './security.ts';
import {
  fetchLatestSpotdlRelease,
  findSpotdlBinary,
  installManagedSpotdl,
  type SpotdlBinaryInfo,
  type SpotdlSource,
} from './spotdl.ts';

declare const __filename: string | undefined;

const runtimeRequire = createRequire(
  pathToFileURL(
    typeof __filename === 'string'
      ? __filename
      : path.resolve(process.cwd(), 'package.json'),
  ).href,
);

const ROOT_DIR = process.cwd();
const DATA_DIR = process.env.MEDIAFORGE_DATA_DIR
  ? path.resolve(process.env.MEDIAFORGE_DATA_DIR)
  : ROOT_DIR;
const LOCAL_BIN_DIR = path.resolve(
  DATA_DIR,
  process.env.MEDIAFORGE_DATA_DIR ? 'bin' : '.bin',
);
const ENGINE_PREFS_PATH = path.join(LOCAL_BIN_DIR, 'engine-prefs.json');
const WEB_DOWNLOADS_DIR = path.resolve(
  DATA_DIR,
  process.env.MEDIAFORGE_DATA_DIR ? 'downloads' : '.downloads',
);

const IS_DESKTOP = process.env.MEDIAFORGE_DESKTOP === '1';
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let activeDownloadDir = IS_DESKTOP
  ? path.resolve(os.homedir(), 'Downloads', 'MediaForge')
  : WEB_DOWNLOADS_DIR;

let isInstalling = false;
let isUpdating = false;
let isCheckingUpdate = false;
let installError: string | null = null;
let latestYtdlpVersion: string | null = null;
let updateReleaseUrl: string | null = null;
let lastUpdateCheckAt: number | null = null;
let activeInstallPromise: Promise<EngineStatus> | null = null;
let activeUpdatePromise: Promise<EngineStatus> | null = null;
let activeCheckPromise: Promise<{ status: EngineStatus; checkError: string | null }> | null = null;
let isSpotdlInstalling = false;
let isSpotdlUpdating = false;
let isSpotdlCheckingUpdate = false;
let spotdlInstallError: string | null = null;
let latestSpotdlVersion: string | null = null;
let spotdlUpdateReleaseUrl: string | null = null;
let lastSpotdlUpdateCheckAt: number | null = null;
let activeSpotdlInstallPromise: Promise<EngineStatus> | null = null;
let activeSpotdlUpdatePromise: Promise<EngineStatus> | null = null;
let activeSpotdlCheckPromise: Promise<{ status: EngineStatus; checkError: string | null }> | null = null;
let cachedSpotdlInfo: SpotdlBinaryInfo | null = null;
let lifecycleStarted = false;
let updateCheckTimer: ReturnType<typeof setInterval> | null = null;

interface EnginePrefsFile {
  autoCheckUpdates?: boolean;
  autoRetryAttempts?: number;
  customDownloadDir?: string | null;
  spotdlEnabled?: boolean;
  spotifyClientId?: string;
  spotifyClientSecret?: string;
}

function readEnginePrefs(): EnginePrefsFile {
  try {
    if (!fs.existsSync(ENGINE_PREFS_PATH)) return {};
    return JSON.parse(fs.readFileSync(ENGINE_PREFS_PATH, 'utf8')) as EnginePrefsFile;
  } catch {
    return {};
  }
}

function writeEnginePrefs(patch: EnginePrefsFile): void {
  try {
    const current = readEnginePrefs();
    fs.mkdirSync(LOCAL_BIN_DIR, { recursive: true });
    fs.writeFileSync(
      ENGINE_PREFS_PATH,
      JSON.stringify({ ...current, ...patch }, null, 2),
      'utf8',
    );
  } catch {
    // Ignore preference write errors
  }
}

const initialPrefs = readEnginePrefs();
let autoCheckUpdates =
  typeof initialPrefs.autoCheckUpdates === 'boolean'
    ? initialPrefs.autoCheckUpdates
    : true;
let autoRetryAttempts =
  typeof initialPrefs.autoRetryAttempts === 'number' &&
  Number.isFinite(initialPrefs.autoRetryAttempts)
    ? Math.max(0, Math.min(3, Math.round(initialPrefs.autoRetryAttempts)))
    : 2;
let spotdlEnabled =
  typeof initialPrefs.spotdlEnabled === 'boolean'
    ? initialPrefs.spotdlEnabled
    : false;
let spotifyClientId =
  typeof initialPrefs.spotifyClientId === 'string'
    ? initialPrefs.spotifyClientId.trim()
    : (process.env.SPOTIFY_CLIENT_ID?.trim() ?? '');
let spotifyClientSecret =
  typeof initialPrefs.spotifyClientSecret === 'string'
    ? initialPrefs.spotifyClientSecret.trim()
    : (process.env.SPOTIFY_CLIENT_SECRET?.trim() ?? '');
let customDownloadDirSet = Boolean(
  typeof initialPrefs.customDownloadDir === 'string' &&
    initialPrefs.customDownloadDir.trim().length > 0,
);
if (customDownloadDirSet && initialPrefs.customDownloadDir) {
  activeDownloadDir = path.resolve(initialPrefs.customDownloadDir);
}

export function hasCustomDownloadDir(): boolean {
  return customDownloadDirSet;
}

export function getLocalBinDir(): string {
  return LOCAL_BIN_DIR;
}

export function isSpotdlEnabled(): boolean {
  return spotdlEnabled;
}

export function getAutoRetryAttempts(): number {
  return autoRetryAttempts;
}

export function getSpotifyCredentials(): { clientId: string; clientSecret: string } {
  return { clientId: spotifyClientId, clientSecret: spotifyClientSecret };
}

function maskClientId(id: string): string {
  if (!id) return '';
  if (id.length <= 8) return `${id.slice(0, 2)}••••`;
  return `${id.slice(0, 4)}••••${id.slice(-4)}`;
}

export async function setSpotdlEnabled(enabled: boolean): Promise<EngineStatus> {
  spotdlEnabled = Boolean(enabled);
  spotdlInstallError = null;
  writeEnginePrefs({ spotdlEnabled });

  if (spotdlEnabled) {
    const existing = await findSpotdlBinary(LOCAL_BIN_DIR);
    if (existing) {
      cachedSpotdlInfo = existing;
      if (autoCheckUpdates && !lastSpotdlUpdateCheckAt) {
        void checkForSpotdlUpdate(false);
      }
    } else {
      void installSpotdlEngine().catch(() => {
        // Error surfaced in EngineStatus.spotdlInstallError
      });
    }
  }

  return getEngineStatus();
}

export async function setSpotifyCredentials(params: {
  clientId?: string;
  clientSecret?: string;
  clear?: boolean;
}): Promise<EngineStatus> {
  if (params.clear) {
    spotifyClientId = '';
    spotifyClientSecret = '';
    writeEnginePrefs({ spotifyClientId: '', spotifyClientSecret: '' });
    return getEngineStatus();
  }

  if (typeof params.clientId === 'string') {
    spotifyClientId = params.clientId.trim().slice(0, 128);
  }
  if (typeof params.clientSecret === 'string') {
    const trimmed = params.clientSecret.trim().slice(0, 128);
    if (trimmed) {
      spotifyClientSecret = trimmed;
    }
  }
  writeEnginePrefs({ spotifyClientId, spotifyClientSecret });
  return getEngineStatus();
}

export async function installSpotdlEngine(): Promise<EngineStatus> {
  if (activeSpotdlInstallPromise) {
    return activeSpotdlInstallPromise;
  }

  activeSpotdlInstallPromise = (async () => {
    isSpotdlInstalling = true;
    spotdlInstallError = null;
    try {
      const existing = await findSpotdlBinary(LOCAL_BIN_DIR);
      if (existing) {
        cachedSpotdlInfo = existing;
      } else {
        cachedSpotdlInfo = await installManagedSpotdl(LOCAL_BIN_DIR);
      }
      return await getEngineStatus();
    } catch (error) {
      spotdlInstallError =
        error instanceof Error
          ? error.message
          : 'Unable to install spotDL automatically. You can install it via "pip install spotdl".';
      throw error;
    } finally {
      isSpotdlInstalling = false;
      activeSpotdlInstallPromise = null;
    }
  })();

  return activeSpotdlInstallPromise;
}

export async function updateSpotdlEngine(): Promise<EngineStatus> {
  if (activeSpotdlUpdatePromise) {
    return activeSpotdlUpdatePromise;
  }
  if (activeSpotdlInstallPromise) {
    return activeSpotdlInstallPromise;
  }

  activeSpotdlUpdatePromise = (async () => {
    isSpotdlUpdating = true;
    spotdlInstallError = null;
    try {
      const updated = await installManagedSpotdl(LOCAL_BIN_DIR);
      cachedSpotdlInfo = updated;
      latestSpotdlVersion = updated.version;
      lastSpotdlUpdateCheckAt = Date.now();
      return await getEngineStatus();
    } catch (error) {
      spotdlInstallError =
        error instanceof Error
          ? error.message
          : 'Unable to update spotDL automatically. You can run "pip install --upgrade spotdl".';
      throw error;
    } finally {
      isSpotdlUpdating = false;
      activeSpotdlUpdatePromise = null;
    }
  })();

  return activeSpotdlUpdatePromise;
}

export async function checkForSpotdlUpdate(
  force = false,
): Promise<{ status: EngineStatus; checkError: string | null }> {
  if (activeSpotdlCheckPromise) {
    return activeSpotdlCheckPromise;
  }

  const recentlyChecked =
    !force &&
    lastSpotdlUpdateCheckAt !== null &&
    Date.now() - lastSpotdlUpdateCheckAt < 15 * 60 * 1000;

  if (recentlyChecked) {
    return { status: await getEngineStatus(), checkError: null };
  }

  isSpotdlCheckingUpdate = true;
  activeSpotdlCheckPromise = (async () => {
    let checkError: string | null = null;
    try {
      const release = await fetchLatestSpotdlRelease();
      latestSpotdlVersion = release.version;
      spotdlUpdateReleaseUrl = release.releaseUrl;
      lastSpotdlUpdateCheckAt = Date.now();
    } catch (error) {
      checkError =
        error instanceof Error
          ? error.message
          : 'Could not reach the spotDL update server.';
    } finally {
      isSpotdlCheckingUpdate = false;
      activeSpotdlCheckPromise = null;
    }
    return { status: await getEngineStatus(), checkError };
  })();

  return activeSpotdlCheckPromise;
}

export async function ensureSpotdlBinary(): Promise<SpotdlBinaryInfo | null> {
  if (!spotdlEnabled) return null;
  const existing = await findSpotdlBinary(LOCAL_BIN_DIR);
  if (existing) {
    cachedSpotdlInfo = existing;
    return existing;
  }
  try {
    await installSpotdlEngine();
  } catch {
    return null;
  }
  const installed = await findSpotdlBinary(LOCAL_BIN_DIR);
  cachedSpotdlInfo = installed;
  return installed;
}

export async function setAutoCheckUpdates(enabled: boolean): Promise<EngineStatus> {
  autoCheckUpdates = Boolean(enabled);
  writeEnginePrefs({ autoCheckUpdates });

  if (autoCheckUpdates && !lastUpdateCheckAt) {
    void checkForYtdlpUpdate(false);
  }

  return getEngineStatus();
}

export async function setAutoRetryAttempts(count: number): Promise<EngineStatus> {
  autoRetryAttempts = Math.max(0, Math.min(3, Math.round(count)));
  writeEnginePrefs({ autoRetryAttempts });
  return getEngineStatus();
}

export function getWebDownloadsRoot(): string {
  fs.mkdirSync(WEB_DOWNLOADS_DIR, { recursive: true });
  return WEB_DOWNLOADS_DIR;
}

export function getActiveDownloadDir(): string {
  fs.mkdirSync(activeDownloadDir, { recursive: true });
  return activeDownloadDir;
}

export function setActiveDownloadDir(dirPath: string): string {
  const resolved = path.resolve(dirPath);
  fs.mkdirSync(resolved, { recursive: true });
  activeDownloadDir = resolved;
  customDownloadDirSet = true;
  writeEnginePrefs({ customDownloadDir: activeDownloadDir });
  return activeDownloadDir;
}

function getManagedYtdlpPath(): string {
  const fileName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  return path.join(LOCAL_BIN_DIR, fileName);
}

function getManagedFfmpegPath(): string {
  const fileName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return path.join(LOCAL_BIN_DIR, fileName);
}

function execVersion(binPath: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(binPath, args, { shell: false, windowsHide: true });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve(null);
    }, 5000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) {
        resolve(stdout.trim().split(/\r?\n/)[0] ?? null);
      } else {
        resolve(null);
      }
    });
  });
}

function resolveUnpackedAsarPath(filePath: string): string {
  return filePath.includes(`${path.sep}app.asar${path.sep}`) || filePath.includes('/app.asar/')
    ? filePath.replace(/app\.asar([\\/])/g, 'app.asar.unpacked$1')
    : filePath;
}

function getBundledFfmpegPath(): string | null {
  const envPath = process.env.MEDIAFORGE_FFMPEG_PATH?.trim();
  if (envPath) {
    const resolved = resolveUnpackedAsarPath(path.resolve(envPath));
    if (fs.existsSync(resolved)) return resolved;
  }
  try {
    const modPath = runtimeRequire('ffmpeg-static') as string | null | undefined;
    if (typeof modPath === 'string' && modPath.trim()) {
      const resolved = resolveUnpackedAsarPath(path.resolve(modPath));
      if (fs.existsSync(resolved)) return resolved;
    }
  } catch {
    // ffmpeg-static optional in environments without it
  }
  return null;
}

function getBundledYtdlpPath(): string | null {
  const envPath = process.env.MEDIAFORGE_YTDLP_PATH?.trim();
  if (envPath) {
    const resolved = resolveUnpackedAsarPath(path.resolve(envPath));
    if (fs.existsSync(resolved)) return resolved;
  }
  return null;
}

export async function findYtdlpBinary(): Promise<string | null> {
  const managed = getManagedYtdlpPath();
  if (fs.existsSync(managed)) {
    const ver = await execVersion(managed, ['--version']);
    if (ver) return managed;
  }

  const bundled = getBundledYtdlpPath();
  if (bundled) {
    const ver = await execVersion(bundled, ['--version']);
    if (ver) return bundled;
  }

  const systemCandidate = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const sysVer = await execVersion(systemCandidate, ['--version']);
  if (sysVer) return systemCandidate;

  return null;
}

export async function ensureYtdlpBinary(): Promise<string | null> {
  const existing = await findYtdlpBinary();
  if (existing) return existing;

  try {
    await installManagedYtdlp();
  } catch {
    return null;
  }
  return findYtdlpBinary();
}

export async function ensureFfmpegBinary(): Promise<string | null> {
  const existing = await findFfmpegBinary();
  if (existing) return existing;

  try {
    await installManagedYtdlp();
  } catch {
    return null;
  }
  return findFfmpegBinary();
}

export async function findFfmpegBinary(): Promise<string | null> {
  const managed = getManagedFfmpegPath();
  if (fs.existsSync(managed)) {
    const ver = await execVersion(managed, ['-version']);
    if (ver) return managed;
  }

  const bundled = getBundledFfmpegPath();
  if (bundled) {
    const ver = await execVersion(bundled, ['-version']);
    if (ver) return bundled;
  }

  const candidates =
    process.platform === 'win32'
      ? ['ffmpeg.exe']
      : ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', 'ffmpeg'];

  for (const candidate of candidates) {
    const ver = await execVersion(candidate, ['-version']);
    if (ver) return candidate;
  }

  return null;
}

function normalizeVersionTokens(version: string): number[] {
  const clean = version.trim().replace(/^v/i, '');
  return clean
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((part) => Number.parseInt(part, 10))
    .filter((num) => Number.isFinite(num));
}

export function isNewerYtdlpVersion(
  latest: string | null,
  current: string | null,
): boolean {
  if (!latest || !current) return false;
  const cleanLatest = latest.trim().replace(/^v/i, '');
  const cleanCurrent = current.trim().replace(/^v/i, '');
  if (!cleanLatest || !cleanCurrent || cleanLatest === cleanCurrent) {
    return false;
  }

  const a = normalizeVersionTokens(cleanLatest);
  const b = normalizeVersionTokens(cleanCurrent);
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }

  return cleanLatest > cleanCurrent;
}

export async function getEngineStatus(): Promise<EngineStatus> {
  const [ytdlpBin, ffmpegBin, spotdlInfo] = await Promise.all([
    findYtdlpBinary(),
    findFfmpegBinary(),
    spotdlEnabled
      ? findSpotdlBinary(LOCAL_BIN_DIR).catch(() => null)
      : Promise.resolve(cachedSpotdlInfo),
  ]);

  if (spotdlEnabled) {
    cachedSpotdlInfo = spotdlInfo;
  }

  const [ytdlpVersion, ffmpegVersion] = await Promise.all([
    ytdlpBin ? execVersion(ytdlpBin, ['--version']) : Promise.resolve(null),
    ffmpegBin ? execVersion(ffmpegBin, ['-version']) : Promise.resolve(null),
  ]);

  const cleanFfmpegVer = ffmpegVersion
    ? ffmpegVersion.replace(/^ffmpeg version\s+/i, '').split(' ')[0] ?? ffmpegVersion
    : null;

  const ytdlpReady = Boolean(ytdlpBin && ytdlpVersion);
  const updateAvailable =
    ytdlpReady && isNewerYtdlpVersion(latestYtdlpVersion, ytdlpVersion);

  const effectiveSpotdl = spotdlEnabled ? spotdlInfo : null;
  const spotdlSource: SpotdlSource = effectiveSpotdl ? effectiveSpotdl.source : null;
  const spotdlUpdateAvailable = Boolean(
    spotdlEnabled &&
      effectiveSpotdl?.version &&
      isNewerYtdlpVersion(latestSpotdlVersion, effectiveSpotdl.version),
  );

  return {
    ytdlpReady,
    ffmpegReady: Boolean(ffmpegBin && cleanFfmpegVer),
    ytdlpVersion,
    ffmpegVersion: cleanFfmpegVer,
    platform: process.platform,
    isDesktop: IS_DESKTOP,
    defaultDownloadDir: IS_DESKTOP
      ? path.resolve(os.homedir(), 'Downloads', 'MediaForge')
      : path.resolve(os.homedir(), 'Downloads'),
    activeDownloadDir:
      IS_DESKTOP || customDownloadDirSet
        ? getActiveDownloadDir()
        : path.resolve(os.homedir(), 'Downloads'),
    installing: isInstalling,
    updating: isUpdating,
    installError,
    latestYtdlpVersion,
    updateAvailable,
    checkingUpdate: isCheckingUpdate,
    lastUpdateCheckAt,
    autoCheckUpdates,
    autoRetryAttempts,
    updateReleaseUrl,
    spotdlEnabled,
    spotdlReady: Boolean(effectiveSpotdl),
    spotdlVersion: effectiveSpotdl?.version ?? null,
    spotdlSource,
    spotdlInstalling: isSpotdlInstalling,
    spotdlUpdating: isSpotdlUpdating,
    spotdlCheckingUpdate: isSpotdlCheckingUpdate,
    spotdlInstallError,
    latestSpotdlVersion,
    spotdlUpdateAvailable,
    spotdlUpdateReleaseUrl,
    spotifyCredentialsConfigured: Boolean(spotifyClientId && spotifyClientSecret),
    spotifyClientIdPreview: maskClientId(spotifyClientId),
  };
}

function getYtdlpCandidateAssetNames(): string[] {
  if (process.platform === 'win32') return ['yt-dlp.exe'];
  if (process.platform === 'darwin') return ['yt-dlp_macos'];
  if (process.arch === 'arm64') return ['yt-dlp', 'yt-dlp_linux_aarch64'];
  return ['yt-dlp', 'yt-dlp_linux'];
}

async function fetchLatestYtdlpRelease(): Promise<{
  version: string;
  releaseUrl: string;
}> {
  try {
    const redirectRes = await fetch(
      'https://github.com/yt-dlp/yt-dlp/releases/latest',
      {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      },
    );
    const location = redirectRes.headers.get('location');
    if (location) {
      const match = location.match(/\/releases\/tag\/([^/?#]+)/i);
      if (match && match[1]) {
        const version = decodeURIComponent(match[1]).replace(/^v/i, '');
        return {
          version,
          releaseUrl: `https://github.com/yt-dlp/yt-dlp/releases/tag/${encodeURIComponent(match[1])}`,
        };
      }
    }
  } catch {
    // Fall back to GitHub REST API below
  }

  const apiRes = await fetch(
    'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest',
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MediaForge',
      },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!apiRes.ok) {
    throw new Error(`Update check returned status ${apiRes.status}`);
  }
  const json = (await apiRes.json()) as {
    tag_name?: unknown;
    html_url?: unknown;
  };
  const tag = typeof json.tag_name === 'string' ? json.tag_name.trim() : '';
  if (!tag) {
    throw new Error('Latest yt-dlp release tag was unavailable.');
  }
  return {
    version: tag.replace(/^v/i, ''),
    releaseUrl:
      typeof json.html_url === 'string'
        ? json.html_url
        : `https://github.com/yt-dlp/yt-dlp/releases/tag/${encodeURIComponent(tag)}`,
  };
}

let cachedExtractors: string[] | null = null;

async function downloadAndVerifyYtdlpBinary(): Promise<string> {
  fs.mkdirSync(LOCAL_BIN_DIR, { recursive: true });
  const candidates = getYtdlpCandidateAssetNames();
  const targetPath = getManagedYtdlpPath();
  const tempPath = `${targetPath}.tmp-${Date.now()}`;
  let lastError: Error | null = null;

  for (const assetName of candidates) {
    const downloadUrl = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${assetName}`;
    try {
      const response = await fetch(downloadUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(90000),
      });

      if (!response.ok) {
        throw new Error(`Download returned status ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength < 100_000) {
        throw new Error('Downloaded yt-dlp binary appears incomplete.');
      }

      fs.writeFileSync(tempPath, Buffer.from(arrayBuffer));
      if (process.platform !== 'win32') {
        fs.chmodSync(tempPath, 0o755);
      }

      const verifiedVersion = await execVersion(tempPath, ['--version']);
      if (!verifiedVersion) {
        throw new Error(`Downloaded ${assetName} could not run on this system.`);
      }

      fs.renameSync(tempPath, targetPath);
      cachedExtractors = null;
      return verifiedVersion;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  throw lastError ?? new Error('Unable to download yt-dlp.');
}

const FFMPEG_STATIC_RELEASE_TAG = 'b6.1.1';

function getFfmpegStaticAssetCandidates(): string[] {
  const p = process.platform;
  const a = process.arch;
  if (p === 'darwin' && a === 'arm64') {
    return ['ffmpeg-darwin-arm64.gz', 'ffmpeg-darwin-x64.gz'];
  }
  return [`ffmpeg-${p}-${a}.gz`];
}

async function downloadAndVerifyFfmpegBinary(): Promise<string> {
  fs.mkdirSync(LOCAL_BIN_DIR, { recursive: true });
  const candidates = getFfmpegStaticAssetCandidates();
  const targetPath = getManagedFfmpegPath();
  const tempPath = `${targetPath}.tmp-${Date.now()}`;
  let lastError: Error | null = null;

  for (const assetName of candidates) {
    const downloadUrl = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_STATIC_RELEASE_TAG}/${assetName}`;
    try {
      const response = await fetch(downloadUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(120000),
      });

      if (!response.ok) {
        throw new Error(`FFmpeg download returned status ${response.status}`);
      }

      const compressed = Buffer.from(await response.arrayBuffer());
      const binaryBuf = zlib.gunzipSync(compressed);
      if (binaryBuf.byteLength < 1_000_000) {
        throw new Error('Downloaded FFmpeg binary appears incomplete.');
      }

      fs.writeFileSync(tempPath, binaryBuf);
      if (process.platform !== 'win32') {
        fs.chmodSync(tempPath, 0o755);
      }

      const verifiedVersion = await execVersion(tempPath, ['-version']);
      if (!verifiedVersion) {
        throw new Error(`Downloaded ${assetName} could not run on this system.`);
      }

      fs.renameSync(tempPath, targetPath);
      return verifiedVersion;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  throw lastError ?? new Error('Unable to download FFmpeg.');
}

function seedBundledBinariesToUserData(): void {
  if (!IS_DESKTOP && !process.env.MEDIAFORGE_DATA_DIR) return;
  try {
    fs.mkdirSync(LOCAL_BIN_DIR, { recursive: true });
    const managedYtdlp = getManagedYtdlpPath();
    if (!fs.existsSync(managedYtdlp)) {
      const bundledYtdlp = getBundledYtdlpPath();
      if (bundledYtdlp && fs.existsSync(bundledYtdlp)) {
        fs.copyFileSync(bundledYtdlp, managedYtdlp);
        if (process.platform !== 'win32') {
          fs.chmodSync(managedYtdlp, 0o755);
        }
      }
    }
  } catch {
    // Non-fatal: will fall back to bundled path or network download
  }
}

export async function installManagedYtdlp(): Promise<EngineStatus> {
  if (activeInstallPromise) {
    return activeInstallPromise;
  }

  isInstalling = true;
  installError = null;
  activeInstallPromise = (async () => {
    try {
      seedBundledBinariesToUserData();

      const [existingYtdlp, existingFfmpeg] = await Promise.all([
        findYtdlpBinary(),
        findFfmpegBinary(),
      ]);

      const tasks: Promise<unknown>[] = [];

      if (!existingYtdlp) {
        tasks.push(
          downloadAndVerifyYtdlpBinary().then((installedVersion) => {
            latestYtdlpVersion = installedVersion;
            lastUpdateCheckAt = Date.now();
          }),
        );
      }

      if (!existingFfmpeg) {
        tasks.push(downloadAndVerifyFfmpegBinary());
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      return await getEngineStatus();
    } catch (err) {
      installError =
        err instanceof Error
          ? err.message
          : 'Automatic engine setup failed. Check your internet connection.';
      throw err;
    } finally {
      isInstalling = false;
      activeInstallPromise = null;
    }
  })();

  return activeInstallPromise;
}

export async function updateManagedYtdlp(): Promise<EngineStatus> {
  if (activeUpdatePromise) {
    return activeUpdatePromise;
  }
  if (activeInstallPromise) {
    return activeInstallPromise;
  }

  isUpdating = true;
  installError = null;
  activeUpdatePromise = (async () => {
    try {
      const installedVersion = await downloadAndVerifyYtdlpBinary();
      latestYtdlpVersion = installedVersion;
      lastUpdateCheckAt = Date.now();
      return await getEngineStatus();
    } catch (err) {
      installError =
        err instanceof Error
          ? err.message
          : 'Unable to update yt-dlp. Check your internet connection.';
      throw err;
    } finally {
      isUpdating = false;
      activeUpdatePromise = null;
    }
  })();

  return activeUpdatePromise;
}

export async function checkForYtdlpUpdate(
  force = false,
): Promise<{ status: EngineStatus; checkError: string | null }> {
  if (activeCheckPromise) {
    return activeCheckPromise;
  }

  const recentlyChecked =
    !force &&
    lastUpdateCheckAt !== null &&
    Date.now() - lastUpdateCheckAt < 15 * 60 * 1000;

  if (recentlyChecked) {
    return { status: await getEngineStatus(), checkError: null };
  }

  isCheckingUpdate = true;
  activeCheckPromise = (async () => {
    let checkError: string | null = null;
    try {
      const release = await fetchLatestYtdlpRelease();
      latestYtdlpVersion = release.version;
      updateReleaseUrl = release.releaseUrl;
      lastUpdateCheckAt = Date.now();
    } catch (err) {
      checkError =
        err instanceof Error
          ? err.message
          : 'Could not reach the yt-dlp update server.';
    } finally {
      isCheckingUpdate = false;
      activeCheckPromise = null;
    }
    return { status: await getEngineStatus(), checkError };
  })();

  return activeCheckPromise;
}

export function startEngineLifecycle(): void {
  if (lifecycleStarted) return;
  lifecycleStarted = true;

  void (async () => {
    seedBundledBinariesToUserData();
    const [existingYtdlp, existingFfmpeg] = await Promise.all([
      findYtdlpBinary(),
      findFfmpegBinary(),
    ]);

    if (!existingYtdlp || !existingFfmpeg) {
      try {
        await installManagedYtdlp();
      } catch {
        // Error captured in installError for UI retry prompt
      }
    } else if (autoCheckUpdates) {
      await Promise.all([
        checkForYtdlpUpdate(true),
        spotdlEnabled ? checkForSpotdlUpdate(true) : Promise.resolve(),
      ]);
    }
  })();

  updateCheckTimer = setInterval(() => {
    if (!autoCheckUpdates) return;
    void (async () => {
      const existing = await findYtdlpBinary();
      if (existing) {
        await checkForYtdlpUpdate(true);
      }
      if (spotdlEnabled) {
        await checkForSpotdlUpdate(true);
      }
    })();
  }, UPDATE_CHECK_INTERVAL_MS);
  updateCheckTimer.unref();
}

export async function getSupportedExtractors(): Promise<{
  extractors: string[];
  fromEngine: boolean;
}> {
  if (cachedExtractors && cachedExtractors.length > 0) {
    return { extractors: cachedExtractors, fromEngine: true };
  }

  const ytdlpBin = await findYtdlpBinary();
  if (!ytdlpBin) {
    return { extractors: [], fromEngine: false };
  }

  return new Promise((resolve) => {
    const child = spawn(ytdlpBin, ['--list-extractors'], {
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ extractors: [], fromEngine: false });
    }, 10000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve({ extractors: [], fromEngine: false });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) {
        const list = Array.from(
          new Set(
            stdout
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter((line) => line && !line.includes('BROKEN')),
          ),
        );
        cachedExtractors = list;
        resolve({ extractors: list, fromEngine: true });
      } else {
        resolve({ extractors: [], fromEngine: false });
      }
    });
  });
}

export function buildYtdlpArgs(
  url: string,
  settings: DownloadSettings,
  outputDir: string,
  ffmpegBin: string | null,
): string[] {
  const args: string[] = [
    '--no-warnings',
    '--newline',
    '--progress',
    '--no-simulate',
    '--progress-template',
    'download:MF_PROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._total_bytes_estimate_str)s|%(progress.status)s|%(progress.speed)s|%(progress._downloaded_bytes_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.fragment_index)s|%(progress.fragment_count)s',
    '--print',
    'after_move:MF_FILE|%(filepath)s',
  ];

  if (ffmpegBin && path.isAbsolute(ffmpegBin)) {
    args.push('--ffmpeg-location', path.dirname(ffmpegBin));
  }

  // Playlist mode
  if (settings.playlist.mode === 'all') {
    args.push('--yes-playlist');
  } else if (settings.playlist.mode === 'range') {
    args.push('--yes-playlist');
    const items = sanitizePlaylistItems(settings.playlist.items);
    if (items) {
      args.push('--playlist-items', items);
    }
  } else {
    args.push('--no-playlist');
  }

  if (settings.playlist.reverse && settings.playlist.mode !== 'single') {
    args.push('--playlist-reverse');
  }

  // Output filename template
  let outputTemplate = '%(title).120B.%(ext)s';
  if (settings.filenameStyle === 'creator_title') {
    outputTemplate = '%(uploader).50B - %(title).100B.%(ext)s';
  } else if (
    settings.filenameStyle === 'title_quality' &&
    !settings.thumbnailOnly &&
    !settings.subtitlesOnly
  ) {
    outputTemplate = '%(title).100B [%(height)sp].%(ext)s';
  } else if (settings.filenameStyle === 'playlist_title') {
    outputTemplate = '%(playlist_index)02d - %(title).100B.%(ext)s';
  } else if (settings.filenameStyle === 'date_title') {
    outputTemplate = '%(upload_date)s - %(title).100B.%(ext)s';
  }
  args.push('-o', path.join(outputDir, outputTemplate));

  if (settings.restrictFilenames) {
    args.push('--restrict-filenames');
  }

  // Thumbnail-only mode: skip video/audio streams and fetch artwork only
  if (settings.thumbnailOnly) {
    args.push(
      '--skip-download',
      '--write-thumbnail',
      '--no-write-info-json',
      '--ignore-no-formats-error',
    );
    const thumbFmt = settings.thumbnailFormat ?? 'jpg';
    if (thumbFmt !== 'original' && ffmpegBin) {
      args.push('--convert-thumbnails', thumbFmt);
    }
    if (settings.writeDescriptionFile) {
      args.push('--write-description');
    }
    if (settings.network.rateLimit) {
      args.push('--limit-rate', settings.network.rateLimit);
    }
    if (settings.network.cookiesBrowser !== 'none') {
      args.push('--cookies-from-browser', settings.network.cookiesBrowser);
    }
    const safeProxy = sanitizeProxyUrl(settings.network.proxyUrl);
    if (safeProxy) {
      args.push('--proxy', safeProxy);
    }
    args.push('--', url);
    return args;
  }

  // Subtitles / Transcript only mode: skip video/audio streams and fetch captions only
  if (settings.subtitlesOnly) {
    const lang = sanitizeLanguageCode(settings.subtitles.language);
    const convertFormat =
      settings.subtitles.format === 'txt' ? 'vtt' : settings.subtitles.format;
    args.push(
      '--skip-download',
      '--write-subs',
      '--sub-langs',
      lang,
      '--no-write-info-json',
      '--ignore-no-formats-error',
    );
    if (settings.subtitles.includeAutoGenerated) {
      args.push('--write-auto-subs');
    }
    args.push('--convert-subs', convertFormat);
    if (settings.writeDescriptionFile) {
      args.push('--write-description');
    }
    if (settings.network.rateLimit) {
      args.push('--limit-rate', settings.network.rateLimit);
    }
    if (settings.network.cookiesBrowser !== 'none') {
      args.push('--cookies-from-browser', settings.network.cookiesBrowser);
    }
    const safeProxy = sanitizeProxyUrl(settings.network.proxyUrl);
    if (safeProxy) {
      args.push('--proxy', safeProxy);
    }
    args.push('--', url);
    return args;
  }

  // Format & Codec selection
  const isAudioPreset =
    settings.quality === 'audio_mp3' ||
    settings.quality === 'audio_flac' ||
    settings.quality === 'audio_m4a' ||
    settings.container === 'mp3' ||
    settings.container === 'm4a' ||
    settings.container === 'flac' ||
    settings.container === 'opus' ||
    settings.container === 'wav';

  if (isAudioPreset) {
    const audioContainer =
      settings.container === 'mp3' ||
      settings.container === 'm4a' ||
      settings.container === 'flac' ||
      settings.container === 'opus' ||
      settings.container === 'wav'
        ? settings.container
        : settings.quality === 'audio_flac'
          ? 'flac'
          : settings.quality === 'audio_m4a'
            ? 'm4a'
            : 'mp3';
    args.push('-f', 'bestaudio/best', '-x', '--audio-format', audioContainer);

    const qualityMap: Record<DownloadSettings['audioQuality'], string> = {
      best: '0',
      '256k': '256K',
      '192k': '192K',
      '128k': '128K',
    };
    args.push('--audio-quality', qualityMap[settings.audioQuality] ?? '0');
  } else {
    const vid = sanitizeFormatId(settings.selectedVideoFormatId);
    const aid = sanitizeFormatId(settings.selectedAudioFormatId);
    const withAudio = settings.includeAudio !== false;

    if (settings.quality === 'custom' && (vid || aid)) {
      if (vid && aid && withAudio) {
        args.push('-f', `${vid}+${aid}/bestvideo+bestaudio/best`);
      } else if (vid) {
        args.push('-f', withAudio ? `${vid}+bestaudio/best` : `${vid}/bestvideo`);
      } else {
        args.push('-f', aid);
      }
    } else if (settings.quality === '2160') {
      args.push(
        '-f',
        withAudio
          ? 'bestvideo[height<=2160]+bestaudio/best[height<=2160]/best'
          : 'bestvideo[height<=2160]/bestvideo',
      );
    } else if (settings.quality === '1440') {
      args.push(
        '-f',
        withAudio
          ? 'bestvideo[height<=1440]+bestaudio/best[height<=1440]/best'
          : 'bestvideo[height<=1440]/bestvideo',
      );
    } else if (settings.quality === '1080') {
      args.push(
        '-f',
        withAudio
          ? 'bestvideo[height<=1080]+bestaudio/best[height<=1080]/best'
          : 'bestvideo[height<=1080]/bestvideo',
      );
    } else if (settings.quality === '720') {
      args.push(
        '-f',
        withAudio
          ? 'bestvideo[height<=720]+bestaudio/best[height<=720]/best'
          : 'bestvideo[height<=720]/bestvideo',
      );
    } else if (settings.quality === '480') {
      args.push(
        '-f',
        withAudio
          ? 'bestvideo[height<=480]+bestaudio/best[height<=480]/best'
          : 'bestvideo[height<=480]/bestvideo',
      );
    } else {
      args.push('-f', withAudio ? 'bestvideo+bestaudio/best' : 'bestvideo');
    }

    if (settings.videoCodec !== 'auto') {
      const sortMap: Record<Exclude<DownloadSettings['videoCodec'], 'auto'>, string> = {
        h264: 'vcodec:h264,res,acodec:aac',
        hevc: 'vcodec:h265,res',
        av1: 'vcodec:av01,res',
        vp9: 'vcodec:vp9,res',
      };
      args.push('-S', sortMap[settings.videoCodec]);
    }

    const videoContainer =
      settings.container === 'mkv' || settings.container === 'webm'
        ? settings.container
        : 'mp4';
    args.push('--merge-output-format', videoContainer);
  }

  // Subtitles
  if (settings.subtitles.enabled && !isAudioPreset) {
    const lang = sanitizeLanguageCode(settings.subtitles.language);
    args.push('--write-subs', '--sub-langs', lang);
    if (settings.subtitles.includeAutoGenerated) {
      args.push('--write-auto-subs');
    }
    if (settings.subtitles.embedInVideo) {
      args.push('--embed-subs');
    } else {
      args.push(
        '--convert-subs',
        settings.subtitles.format === 'txt' ? 'vtt' : settings.subtitles.format,
      );
    }
  }

  // Clip trimming
  if (settings.trim.enabled) {
    const start = sanitizeTimestamp(settings.trim.startTime) || '00:00';
    const end = sanitizeTimestamp(settings.trim.endTime) || 'inf';
    args.push('--download-sections', `*${start}-${end}`, '--force-keyframes-at-cuts');
  }

  // SponsorBlock
  if (settings.sponsorBlock.mode !== 'off' && settings.sponsorBlock.categories.length > 0) {
    const cats = settings.sponsorBlock.categories.join(',');
    if (settings.sponsorBlock.mode === 'remove') {
      args.push('--sponsorblock-remove', cats);
    } else if (settings.sponsorBlock.mode === 'mark') {
      args.push('--sponsorblock-mark', cats);
    }
  }

  // Chapters, Metadata & Thumbnails
  if (settings.embedMetadata) {
    args.push('--embed-metadata');
  }
  if (settings.embedThumbnail && settings.container !== 'webm' && settings.container !== 'wav') {
    args.push('--embed-thumbnail');
  }
  if (settings.writeThumbnailFile) {
    args.push('--write-thumbnail');
    const thumbFmt = settings.thumbnailFormat ?? 'jpg';
    if (thumbFmt !== 'original' && ffmpegBin) {
      args.push('--convert-thumbnails', thumbFmt);
    }
  }
  if (settings.writeDescriptionFile) {
    args.push('--write-description');
  }
  if (settings.embedChapters && !isAudioPreset) {
    args.push('--embed-chapters');
  }
  if (settings.splitChapters) {
    args.push('--split-chapters');
  }

  // Network & Auth
  if (settings.network.rateLimit) {
    args.push('--limit-rate', settings.network.rateLimit);
  }
  if (settings.network.concurrentFragments > 1) {
    args.push('--concurrent-fragments', String(settings.network.concurrentFragments));
  }
  if (settings.network.cookiesBrowser !== 'none') {
    args.push('--cookies-from-browser', settings.network.cookiesBrowser);
  }
  const safeProxy = sanitizeProxyUrl(settings.network.proxyUrl);
  if (safeProxy) {
    args.push('--proxy', safeProxy);
  }
  if (settings.network.liveFromStart) {
    args.push('--live-from-start');
  }

  args.push('--', url);
  return args;
}

export function summarizeQuality(settings: DownloadSettings): string {
  if (settings.subtitlesOnly) {
    const fmt = settings.subtitles.format;
    return fmt === 'txt' ? 'Transcript · TXT' : `Subtitles · ${fmt.toUpperCase()}`;
  }
  if (settings.thumbnailOnly) {
    const thumbFmt = settings.thumbnailFormat ?? 'jpg';
    return thumbFmt === 'original'
      ? 'Thumbnail · Original'
      : `Thumbnail · ${thumbFmt.toUpperCase()}`;
  }
  const parts: string[] = [];
  const audioOnly =
    settings.quality.startsWith('audio_') ||
    settings.container === 'mp3' ||
    settings.container === 'm4a' ||
    settings.container === 'flac' ||
    settings.container === 'opus' ||
    settings.container === 'wav';

  if (audioOnly) {
    parts.push(
      settings.container === 'flac'
        ? 'FLAC Lossless'
        : `${settings.container.toUpperCase()} Audio`,
    );
  } else if (settings.quality === 'custom') {
    parts.push(`Custom ${settings.container.toUpperCase()}`);
  } else if (settings.quality === 'best') {
    parts.push(`Best ${settings.container.toUpperCase()}`);
  } else {
    parts.push(`${settings.quality}p ${settings.container.toUpperCase()}`);
  }

  if (settings.videoCodec !== 'auto' && !audioOnly) {
    parts.push(settings.videoCodec.toUpperCase());
  }
  if (!audioOnly && settings.includeAudio === false) {
    parts.push('No Audio');
  }
  if (settings.subtitles.enabled && !audioOnly) parts.push('Subtitles');
  if (settings.sponsorBlock.mode === 'remove') parts.push('SponsorBlock');
  if (settings.trim.enabled) parts.push('Trimmed');
  if (settings.splitChapters) parts.push('Split Chapters');
  return parts.join(' · ');
}
