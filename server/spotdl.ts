import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_SPOTDL_SETTINGS,
  type DownloadSettings,
  type MediaPreview,
  type PlaylistEntryPreview,
} from '../shared/types.ts';
import { sanitizeProxyUrl } from './security.ts';

export type SpotdlSource = 'path' | 'managed' | 'bundled' | null;

export interface SpotdlBinaryInfo {
  binPath: string;
  version: string;
  source: Exclude<SpotdlSource, null>;
}

const SPOTIFY_HOSTS = new Set([
  'open.spotify.com',
  'play.spotify.com',
  'spotify.link',
  'spotify.app.link',
]);

export function isSpotifyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    return SPOTIFY_HOSTS.has(host) || host.endsWith('.spotify.com');
  } catch {
    return false;
  }
}

export function getManagedSpotdlPath(localBinDir: string): string {
  const fileName = process.platform === 'win32' ? 'spotdl.exe' : 'spotdl';
  return path.join(localBinDir, fileName);
}

function getBundledSpotdlPath(): string | null {
  const envPath = process.env.MEDIAFORGE_SPOTDL_PATH?.trim();
  if (!envPath) return null;
  const resolved = envPath.includes(`${path.sep}app.asar${path.sep}`) || envPath.includes('/app.asar/')
    ? envPath.replace(/app\.asar([\\/])/g, 'app.asar.unpacked$1')
    : path.resolve(envPath);
  return fs.existsSync(resolved) ? resolved : null;
}

function execSpotdlVersion(binPath: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(binPath, ['--version'], {
      shell: false,
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    let output = '';
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(null);
    }, 10000);

    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && output.trim()) {
        const line = output.trim().split(/\r?\n/).find(Boolean) ?? '';
        const verMatch = line.match(/(\d+\.\d+(?:\.\d+)*)/);
        resolve(verMatch ? verMatch[1] : line.slice(0, 32));
      } else {
        resolve(null);
      }
    });
  });
}

export async function findSpotdlBinary(localBinDir: string): Promise<SpotdlBinaryInfo | null> {
  const managed = getManagedSpotdlPath(localBinDir);
  if (fs.existsSync(managed)) {
    const ver = await execSpotdlVersion(managed);
    if (ver) {
      return { binPath: managed, version: ver, source: 'managed' };
    }
  }

  const bundled = getBundledSpotdlPath();
  if (bundled) {
    const ver = await execSpotdlVersion(bundled);
    if (ver) {
      return { binPath: bundled, version: ver, source: 'bundled' };
    }
  }

  const systemCandidate = process.platform === 'win32' ? 'spotdl.exe' : 'spotdl';
  const sysVer = await execSpotdlVersion(systemCandidate);
  if (sysVer) {
    return { binPath: systemCandidate, version: sysVer, source: 'path' };
  }

  return null;
}

export async function fetchLatestSpotdlRelease(): Promise<{
  version: string;
  releaseUrl: string;
}> {
  try {
    const redirectRes = await fetch(
      'https://github.com/spotDL/spotify-downloader/releases/latest',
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
          releaseUrl: `https://github.com/spotDL/spotify-downloader/releases/tag/${encodeURIComponent(match[1])}`,
        };
      }
    }
  } catch {
    // Fall back to GitHub REST API below
  }

  const apiRes = await fetch(
    'https://api.github.com/repos/spotDL/spotify-downloader/releases/latest',
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MediaForge',
      },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!apiRes.ok) {
    throw new Error(`spotDL update check returned status ${apiRes.status}`);
  }
  const json = (await apiRes.json()) as {
    tag_name?: unknown;
    html_url?: unknown;
  };
  const tag = typeof json.tag_name === 'string' ? json.tag_name.trim() : '';
  if (!tag) {
    throw new Error('Latest spotDL release tag was unavailable.');
  }
  return {
    version: tag.replace(/^v/i, ''),
    releaseUrl:
      typeof json.html_url === 'string'
        ? json.html_url
        : `https://github.com/spotDL/spotify-downloader/releases/tag/${encodeURIComponent(tag)}`,
  };
}

interface GithubReleaseAsset {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
}

function pickSpotdlAsset(assets: GithubReleaseAsset[]): GithubReleaseAsset | null {
  const candidates = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      /spotdl/i.test(a.name) &&
      !/\.sha|\.sig|\.asc|\.txt|\.md|\.whl|\.tar\.gz|\.zip$/i.test(a.name),
  );

  const platform = process.platform;
  const arch = process.arch;

  if (platform === 'win32') {
    return (
      candidates.find((a) => /win.*\.exe$/i.test(String(a.name))) ??
      candidates.find((a) => /\.exe$/i.test(String(a.name))) ??
      null
    );
  }
  if (platform === 'darwin') {
    const macCandidates = candidates.filter((a) =>
      /darwin|macos|osx|mac/i.test(String(a.name)),
    );
    if (arch === 'arm64') {
      return (
        macCandidates.find((a) => /arm64|aarch64/i.test(String(a.name))) ??
        macCandidates[0] ??
        null
      );
    }
    return (
      macCandidates.find((a) => /x86_64|amd64|x64|intel/i.test(String(a.name))) ??
      macCandidates[0] ??
      null
    );
  }
  const linuxCandidates = candidates.filter((a) => /linux/i.test(String(a.name)));
  if (arch === 'arm64') {
    return (
      linuxCandidates.find((a) => /arm64|aarch64/i.test(String(a.name))) ??
      linuxCandidates[0] ??
      null
    );
  }
  return (
    linuxCandidates.find((a) => !/arm64|aarch64/i.test(String(a.name))) ??
    linuxCandidates[0] ??
    null
  );
}

export async function installManagedSpotdl(localBinDir: string): Promise<SpotdlBinaryInfo> {
  const apiRes = await fetch(
    'https://api.github.com/repos/spotDL/spotify-downloader/releases/latest',
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MediaForge',
      },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!apiRes.ok) {
    throw new Error(`Could not fetch spotDL release info (HTTP ${apiRes.status}).`);
  }
  const release = (await apiRes.json()) as {
    tag_name?: unknown;
    assets?: unknown;
  };
  const assets = Array.isArray(release.assets)
    ? (release.assets as GithubReleaseAsset[])
    : [];
  const chosen = pickSpotdlAsset(assets);
  if (!chosen || typeof chosen.browser_download_url !== 'string') {
    throw new Error(
      `No prebuilt spotDL binary found for ${process.platform} (${process.arch}). You can install it via "pip install spotdl".`,
    );
  }

  fs.mkdirSync(localBinDir, { recursive: true });
  const targetPath = getManagedSpotdlPath(localBinDir);
  const tmpPath = `${targetPath}.${Date.now()}.tmp`;

  const dlRes = await fetch(chosen.browser_download_url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(180000),
  });
  if (!dlRes.ok) {
    throw new Error(`Failed downloading spotDL binary (HTTP ${dlRes.status}).`);
  }

  const buf = Buffer.from(await dlRes.arrayBuffer());
  if (buf.byteLength < 100_000) {
    throw new Error('Downloaded spotDL binary appears incomplete.');
  }

  fs.writeFileSync(tmpPath, buf);
  if (process.platform !== 'win32') {
    fs.chmodSync(tmpPath, 0o755);
  }
  fs.renameSync(tmpPath, targetPath);

  const version = await execSpotdlVersion(targetPath);
  if (!version) {
    throw new Error(
      'spotDL binary downloaded but could not execute on this system. Try installing via "pip install spotdl".',
    );
  }

  return { binPath: targetPath, version, source: 'managed' };
}

interface SpotdlTrackJson {
  name?: unknown;
  title?: unknown;
  artists?: unknown;
  artist?: unknown;
  album_name?: unknown;
  duration?: unknown;
  cover_url?: unknown;
  url?: unknown;
  song_id?: unknown;
  track_number?: unknown;
  list_name?: unknown;
  list_url?: unknown;
  list_position?: unknown;
  list_length?: unknown;
}

function formatArtist(track: SpotdlTrackJson): string {
  if (Array.isArray(track.artists) && track.artists.length > 0) {
    const names = track.artists
      .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      .map((a) => a.trim());
    if (names.length > 0) return names.join(', ');
  }
  if (typeof track.artist === 'string' && track.artist.trim()) {
    return track.artist.trim();
  }
  return 'Spotify Artist';
}

function formatSpotifyTitle(track: SpotdlTrackJson): string {
  if (typeof track.name === 'string' && track.name.trim()) return track.name.trim();
  if (typeof track.title === 'string' && track.title.trim()) return track.title.trim();
  return 'Spotify Track';
}

export async function inspectSpotifyWithSpotdl(params: {
  spotdlBin: string;
  url: string;
  ffmpegBin: string | null;
  clientId?: string;
  clientSecret?: string;
}): Promise<MediaPreview> {
  const tmpFile = path.join(
    os.tmpdir(),
    `mediaforge-spotdl-${crypto.randomUUID()}.spotdl`,
  );

  const args = ['save', params.url, '--save-file', tmpFile];
  if (params.ffmpegBin) {
    args.push('--ffmpeg', params.ffmpegBin);
  }
  if (params.clientId && params.clientSecret) {
    args.push('--client-id', params.clientId, '--client-secret', params.clientSecret);
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(params.spotdlBin, args, {
        shell: false,
        windowsHide: true,
        env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
      });
      let stderr = '';
      let stdout = '';
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        reject(new Error('Fetching Spotify metadata timed out. Please try again.'));
      }, 45000);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(err.message || 'Unable to launch spotDL.'));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || !fs.existsSync(tmpFile)) {
          const combined = `${stderr}\n${stdout}`;
          if (/429|rate limit/i.test(combined)) {
            reject(
              new Error(
                'Spotify API rate limit reached. Add your own Spotify Client ID & Secret in Settings.',
              ),
            );
            return;
          }
          const clean = combined
            .split(/\r?\n/)
            .map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim())
            .filter(Boolean)
            .pop();
          reject(new Error(clean || 'Unable to read details for that Spotify link.'));
          return;
        }
        resolve();
      });
    });

    const rawText = fs.readFileSync(tmpFile, 'utf8');
    const parsed = JSON.parse(rawText) as unknown;
    const tracks = Array.isArray(parsed)
      ? (parsed as SpotdlTrackJson[]).filter((t) => t && typeof t === 'object')
      : [];

    if (tracks.length === 0) {
      throw new Error('No tracks were found for that Spotify link.');
    }

    const first = tracks[0];
    const isPlaylist =
      tracks.length > 1 ||
      /\/(playlist|album)\//i.test(params.url);

    const playlistEntries: PlaylistEntryPreview[] = isPlaylist
      ? tracks.slice(0, 100).map((t, idx) => ({
          index:
            typeof t.list_position === 'number' && t.list_position > 0
              ? t.list_position
              : idx + 1,
          id: typeof t.song_id === 'string' && t.song_id ? t.song_id : `sp-${idx + 1}`,
          title: formatSpotifyTitle(t),
          author: formatArtist(t),
          durationSeconds:
            typeof t.duration === 'number' && Number.isFinite(t.duration)
              ? Math.round(t.duration)
              : null,
          thumbnail: typeof t.cover_url === 'string' ? t.cover_url : null,
          webpageUrl: typeof t.url === 'string' && t.url ? t.url : params.url,
        }))
      : [];

    const collectionTitle =
      isPlaylist && typeof first.list_name === 'string' && first.list_name.trim()
        ? first.list_name.trim()
        : isPlaylist && typeof first.album_name === 'string' && first.album_name.trim() && /\/album\//i.test(params.url)
          ? first.album_name.trim()
          : formatSpotifyTitle(first);

    const collectionAuthor =
      isPlaylist && /\/playlist\//i.test(params.url)
        ? 'Spotify Playlist'
        : formatArtist(first);

    return {
      id:
        typeof first.song_id === 'string' && first.song_id
          ? first.song_id
          : `spotify-${Date.now()}`,
      title: collectionTitle,
      author: collectionAuthor,
      durationSeconds:
        typeof first.duration === 'number' && Number.isFinite(first.duration)
          ? Math.round(first.duration)
          : null,
      thumbnail: typeof first.cover_url === 'string' ? first.cover_url : null,
      webpageUrl: params.url,
      extractor: 'Spotify',
      isPlaylist,
      playlistCount: isPlaylist ? tracks.length : null,
      ...(playlistEntries.length > 0 ? { playlistEntries } : {}),
      chapters: [],
      subtitles: [],
      formats: [],
      engine: 'spotdl',
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore temp cleanup errors
    }
  }
}

export function resolveSpotdlAudioFormat(settings: DownloadSettings): string {
  if (
    settings.container === 'mp3' ||
    settings.container === 'flac' ||
    settings.container === 'm4a' ||
    settings.container === 'opus' ||
    settings.container === 'wav'
  ) {
    return settings.container;
  }
  if (settings.quality === 'audio_flac') return 'flac';
  if (settings.quality === 'audio_m4a') return 'm4a';
  return 'mp3';
}

export function buildSpotdlArgs(params: {
  url: string;
  settings: DownloadSettings;
  outputDir: string;
  ffmpegBin: string | null;
  clientId?: string;
  clientSecret?: string;
}): string[] {
  const { url, settings, outputDir, ffmpegBin, clientId, clientSecret } = params;
  const sp = { ...DEFAULT_SPOTDL_SETTINGS, ...(settings.spotdl ?? {}) };
  const format = resolveSpotdlAudioFormat(settings);

  let template = '{artists} - {title}.{output-ext}';
  if (settings.filenameStyle === 'title') {
    template = '{title}.{output-ext}';
  } else if (settings.filenameStyle === 'playlist_title') {
    template = '{list-position} - {title}.{output-ext}';
  } else if (settings.filenameStyle === 'date_title') {
    template = '{year} - {title}.{output-ext}';
  }

  const args: string[] = [
    'download',
    url,
    '--format',
    format,
    '--output',
    path.join(outputDir, template),
    '--audio',
    sp.audioProvider || 'youtube-music',
    '--overwrite',
    'skip',
    '--simple-tui',
  ];

  if (format !== 'flac' && format !== 'wav') {
    const bitrateMap: Record<DownloadSettings['audioQuality'], string> = {
      best: '320k',
      '256k': '256k',
      '192k': '192k',
      '128k': '128k',
    };
    args.push('--bitrate', bitrateMap[settings.audioQuality] ?? '320k');
  }

  if (sp.lyricsEnabled) {
    args.push('--lyrics', sp.lyricsProvider || 'genius');
  } else {
    args.push('--lyrics', 'none');
  }

  if (settings.restrictFilenames) {
    args.push('--restrict', 'ascii');
  }

  if (ffmpegBin) {
    args.push('--ffmpeg', ffmpegBin);
  }

  if (clientId && clientSecret) {
    args.push('--client-id', clientId, '--client-secret', clientSecret);
  }

  const safeProxy = sanitizeProxyUrl(settings.network.proxyUrl);
  if (safeProxy) {
    args.push('--proxy', safeProxy);
  }

  return args;
}

export interface SpotdlProgressEvent {
  phase?: 'downloading' | 'merging';
  trackDelta?: number;
  totalTracks?: number;
  completedTrack?: boolean;
  percent?: number;
}

export function parseSpotdlOutputLine(line: string): SpotdlProgressEvent | null {
  const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
  if (!clean) return null;

  const foundMatch = clean.match(/Found\s+(\d+)\s+songs?/i);
  if (foundMatch) {
    const total = Number.parseInt(foundMatch[1], 10);
    if (Number.isFinite(total) && total > 0) {
      return { phase: 'downloading', totalTracks: total };
    }
  }

  const pctMatch = clean.match(/(\d{1,3}(?:\.\d+)?)%/);
  if (/Converting|Embedding|Metadata/i.test(clean)) {
    return { phase: 'merging', percent: pctMatch ? Number.parseFloat(pctMatch[1]) : undefined };
  }

  if (/^(Downloaded|Skipping|Skipped)\b/i.test(clean)) {
    return { phase: 'downloading', completedTrack: true };
  }

  if (pctMatch) {
    const pct = Number.parseFloat(pctMatch[1]);
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
      return { phase: 'downloading', percent: pct };
    }
  }

  return null;
}

export function summarizeSpotdlQuality(settings: DownloadSettings): string {
  const sp = { ...DEFAULT_SPOTDL_SETTINGS, ...(settings.spotdl ?? {}) };
  const format = resolveSpotdlAudioFormat(settings);
  const parts: string[] = [
    format === 'flac' ? 'Spotify · FLAC Lossless' : `Spotify · ${format.toUpperCase()}`,
  ];
  if (sp.audioProvider && sp.audioProvider !== 'youtube-music') {
    parts.push(sp.audioProvider);
  }
  if (sp.lyricsEnabled) {
    parts.push('Lyrics');
  }
  return parts.join(' · ');
}
