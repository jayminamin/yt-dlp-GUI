import { spawn } from 'node:child_process';
import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALL_SPONSORBLOCK_CATEGORIES,
  DEFAULT_SETTINGS,
  DEFAULT_SPOTDL_SETTINGS,
  type DownloadSettings,
  type MediaChapter,
  type MediaFormat,
  type MediaPreview,
  type MediaSubtitleOption,
  type PlaylistEntryPreview,
  type SponsorBlockCategory,
  type SpotdlAudioProvider,
  type SpotdlLyricsProvider,
} from './shared/types.ts';
import {
  checkForSpotdlUpdate,
  checkForYtdlpUpdate,
  ensureFfmpegBinary,
  ensureSpotdlBinary,
  ensureYtdlpBinary,
  getActiveDownloadDir,
  getEngineStatus,
  getSpotifyCredentials,
  getSupportedExtractors,
  hasCustomDownloadDir,
  installManagedYtdlp,
  installSpotdlEngine,
  isSpotdlEnabled,
  setActiveDownloadDir,
  setAutoCheckUpdates,
  setAutoRetryAttempts,
  setSpotdlEnabled,
  setSpotifyCredentials,
  startEngineLifecycle,
  updateManagedYtdlp,
  updateSpotdlEngine,
} from './server/engine.ts';
import {
  cancelJob,
  clearFinishedJobs,
  enqueueJob,
  getActiveOperationsSummary,
  getJobFileForDownload,
  getJobZipForDownload,
  listJobs,
  registerAuxiliaryProcess,
  removeJob,
  retryJob,
  shutdownAllOperations,
  stopAllFetches,
  subscribeJobEvents,
} from './server/jobs.ts';
import {
  checkInternetConnectivity,
  isLikelyNetworkErrorText,
} from './server/connectivity.ts';
import {
  resolveConfinedPath,
  sanitizeFormatId,
  sanitizeLanguageCode,
  sanitizePlaylistItems,
  sanitizeProxyUrl,
  sanitizeTimestamp,
  validateExternalMediaUrl,
} from './server/security.ts';
import {
  inspectSpotifyFast,
  inspectSpotifyWithSpotdl,
  isSpotifyUrl,
  validateSpotifyLinkSupport,
} from './server/spotdl.ts';
import { streamZipToResponse } from './server/zip.ts';

function normalizeSettings(raw: unknown): DownloadSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<DownloadSettings>;
  const validQualities = new Set([
    'best',
    '2160',
    '1440',
    '1080',
    '720',
    '480',
    'audio_mp3',
    'audio_flac',
    'audio_m4a',
    'custom',
  ]);
  const validCodecs = new Set(['auto', 'h264', 'hevc', 'av1', 'vp9']);
  const validContainers = new Set([
    'mp4',
    'mkv',
    'webm',
    'mp3',
    'm4a',
    'flac',
    'opus',
    'wav',
  ]);
  const validAudioQualities = new Set(['best', '256k', '192k', '128k']);
  const validSubFormats = new Set(['srt', 'vtt', 'ass', 'txt']);
  const validSubfolderModes = new Set(['none', 'playlist', 'creator', 'source', 'date']);
  const validDuplicateModes = new Set(['rename', 'overwrite', 'skip']);
  const validSbModes = new Set(['off', 'remove', 'mark']);
  const validSbCategories = new Set(ALL_SPONSORBLOCK_CATEGORIES.map((c) => c.id));
  const validPlaylistModes = new Set(['single', 'all', 'range']);
  const validBrowsers = new Set([
    'none',
    'chrome',
    'firefox',
    'safari',
    'edge',
    'brave',
  ]);
  const validRateLimits = new Set(['', '1M', '5M', '10M', '25M']);
  const validStyles = new Set([
    'title',
    'creator_title',
    'title_quality',
    'playlist_title',
    'date_title',
  ]);

  const quality = validQualities.has(input.quality as string)
    ? (input.quality as DownloadSettings['quality'])
    : DEFAULT_SETTINGS.quality;
  const videoCodec = validCodecs.has(input.videoCodec as string)
    ? (input.videoCodec as DownloadSettings['videoCodec'])
    : DEFAULT_SETTINGS.videoCodec;
  const container = validContainers.has(input.container as string)
    ? (input.container as DownloadSettings['container'])
    : DEFAULT_SETTINGS.container;
  const audioQuality = validAudioQualities.has(input.audioQuality as string)
    ? (input.audioQuality as DownloadSettings['audioQuality'])
    : DEFAULT_SETTINGS.audioQuality;
  const subFormat = validSubFormats.has(input.subtitles?.format as string)
    ? (input.subtitles!.format as DownloadSettings['subtitles']['format'])
    : DEFAULT_SETTINGS.subtitles.format;
  const sbMode = validSbModes.has(input.sponsorBlock?.mode as string)
    ? (input.sponsorBlock!.mode as DownloadSettings['sponsorBlock']['mode'])
    : DEFAULT_SETTINGS.sponsorBlock.mode;
  const sbCategories = Array.isArray(input.sponsorBlock?.categories)
    ? (input.sponsorBlock!.categories.filter((c) =>
        validSbCategories.has(c as SponsorBlockCategory),
      ) as SponsorBlockCategory[])
    : DEFAULT_SETTINGS.sponsorBlock.categories;
  const playlistMode = validPlaylistModes.has(input.playlist?.mode as string)
    ? (input.playlist!.mode as DownloadSettings['playlist']['mode'])
    : DEFAULT_SETTINGS.playlist.mode;
  const cookiesBrowser = validBrowsers.has(input.network?.cookiesBrowser as string)
    ? (input.network!.cookiesBrowser as DownloadSettings['network']['cookiesBrowser'])
    : DEFAULT_SETTINGS.network.cookiesBrowser;
  const rateLimit = validRateLimits.has(input.network?.rateLimit as string)
    ? (input.network!.rateLimit as string)
    : DEFAULT_SETTINGS.network.rateLimit;
  const concurrentFragments = Math.min(
    16,
    Math.max(
      1,
      Number.isFinite(input.network?.concurrentFragments)
        ? Math.round(input.network!.concurrentFragments)
        : DEFAULT_SETTINGS.network.concurrentFragments,
    ),
  );
  const filenameStyle = validStyles.has(input.filenameStyle as string)
    ? (input.filenameStyle as DownloadSettings['filenameStyle'])
    : DEFAULT_SETTINGS.filenameStyle;

  return {
    quality,
    videoCodec,
    selectedVideoFormatId: sanitizeFormatId(input.selectedVideoFormatId ?? ''),
    selectedAudioFormatId: sanitizeFormatId(input.selectedAudioFormatId ?? ''),
    container,
    audioQuality,
    includeAudio:
      input.includeAudio === undefined ? true : Boolean(input.includeAudio),
    subtitles: {
      enabled: Boolean(input.subtitles?.enabled),
      language: sanitizeLanguageCode(input.subtitles?.language ?? 'en'),
      includeAutoGenerated: Boolean(input.subtitles?.includeAutoGenerated),
      embedInVideo:
        input.subtitles?.embedInVideo === undefined
          ? true
          : Boolean(input.subtitles.embedInVideo),
      format: subFormat,
    },
    sponsorBlock: {
      mode: sbMode,
      categories: sbCategories,
    },
    trim: {
      enabled: Boolean(input.trim?.enabled),
      startTime: sanitizeTimestamp(input.trim?.startTime ?? ''),
      endTime: sanitizeTimestamp(input.trim?.endTime ?? ''),
    },
    playlist: {
      mode: playlistMode,
      items: sanitizePlaylistItems(input.playlist?.items ?? ''),
      reverse: Boolean(input.playlist?.reverse),
    },
    network: {
      rateLimit,
      concurrentFragments,
      cookiesBrowser,
      proxyUrl: sanitizeProxyUrl(input.network?.proxyUrl ?? ''),
      liveFromStart: Boolean(input.network?.liveFromStart),
    },
    embedMetadata:
      input.embedMetadata === undefined ? true : Boolean(input.embedMetadata),
    embedThumbnail:
      input.embedThumbnail === undefined ? true : Boolean(input.embedThumbnail),
    writeThumbnailFile: Boolean(input.writeThumbnailFile),
    thumbnailOnly: Boolean(input.thumbnailOnly),
    thumbnailFormat:
      input.thumbnailFormat === 'jpg' ||
      input.thumbnailFormat === 'png' ||
      input.thumbnailFormat === 'webp' ||
      input.thumbnailFormat === 'original'
        ? input.thumbnailFormat
        : 'jpg',
    subtitlesOnly: Boolean(input.subtitlesOnly),
    subfolderMode: validSubfolderModes.has(input.subfolderMode as string)
      ? (input.subfolderMode as DownloadSettings['subfolderMode'])
      : 'none',
    duplicateMode: validDuplicateModes.has(input.duplicateMode as string)
      ? (input.duplicateMode as DownloadSettings['duplicateMode'])
      : 'rename',
    writeDescriptionFile: Boolean(input.writeDescriptionFile),
    embedChapters:
      input.embedChapters === undefined ? true : Boolean(input.embedChapters),
    splitChapters: Boolean(input.splitChapters),
    restrictFilenames: Boolean(input.restrictFilenames),
    filenameStyle,
    saveDir: (() => {
      const raw = typeof input.saveDir === 'string' ? input.saveDir.trim() : '';
      if (!raw) return '';
      const homeDir = path.resolve(os.homedir());
      const expanded =
        raw === '~'
          ? homeDir
          : raw.startsWith('~/') || raw.startsWith('~\\')
            ? path.join(homeDir, raw.slice(2))
            : path.isAbsolute(raw)
              ? raw
              : path.join(homeDir, raw);
      const resolved = path.resolve(expanded);
      if (resolved === homeDir) return homeDir;
      return resolveConfinedPath(homeDir, path.relative(homeDir, resolved)) ?? '';
    })(),
    spotdl: (() => {
      const validProviders = new Set(['youtube-music', 'youtube', 'soundcloud', 'bandcamp']);
      const validLyrics = new Set(['genius', 'musixmatch', 'azlyrics', 'synced']);
      const rawSp = input.spotdl;
      return {
        audioProvider: validProviders.has(rawSp?.audioProvider as string)
          ? (rawSp!.audioProvider as SpotdlAudioProvider)
          : DEFAULT_SPOTDL_SETTINGS.audioProvider,
        lyricsEnabled: Boolean(rawSp?.lyricsEnabled),
        lyricsProvider: validLyrics.has(rawSp?.lyricsProvider as string)
          ? (rawSp!.lyricsProvider as SpotdlLyricsProvider)
          : DEFAULT_SPOTDL_SETTINGS.lyricsProvider,
      };
    })(),
  };
}

function extractThumbnailUrl(obj: Record<string, unknown> | undefined): string | null {
  if (!obj) return null;
  if (typeof obj.thumbnail === 'string' && obj.thumbnail.trim()) {
    return obj.thumbnail;
  }
  if (Array.isArray(obj.thumbnails)) {
    for (let i = obj.thumbnails.length - 1; i >= 0; i -= 1) {
      const candidate = obj.thumbnails[i] as Record<string, unknown> | undefined;
      if (candidate && typeof candidate.url === 'string' && candidate.url.trim()) {
        return candidate.url;
      }
    }
  }
  return null;
}

function hasPlaylistHint(rawUrl: string): { isPlaylistUrl: boolean; hasSingleItem: boolean } {
  try {
    const parsed = new URL(rawUrl);
    const hasListParam =
      parsed.searchParams.has('list') || parsed.searchParams.has('playlist');
    const pathLower = parsed.pathname.toLowerCase();
    const hasPlaylistPath =
      pathLower.includes('/playlist') ||
      pathLower.includes('/playlists/') ||
      pathLower.includes('/sets/') ||
      pathLower.includes('/album/');
    const hasSingleItem =
      parsed.searchParams.has('v') ||
      parsed.hostname.toLowerCase().includes('youtu.be');
    return {
      isPlaylistUrl: hasListParam || hasPlaylistPath,
      hasSingleItem: hasSingleItem && !hasPlaylistPath,
    };
  } catch {
    return { isPlaylistUrl: false, hasSingleItem: false };
  }
}

function normalizeInspectedJson(rawJson: Record<string, unknown>, fallbackUrl: string): MediaPreview {
  const isPlaylist =
    rawJson._type === 'playlist' || Array.isArray(rawJson.entries);
  const entries = Array.isArray(rawJson.entries)
    ? (rawJson.entries as Record<string, unknown>[]).filter(Boolean)
    : [];

  const primary = isPlaylist && entries.length > 0 ? entries[0] : rawJson;

  const rawFormats = Array.isArray(primary.formats)
    ? (primary.formats as Record<string, unknown>[])
    : [];

  const formats: MediaFormat[] = rawFormats
    .filter((f) => f && typeof f.format_id === 'string' && f.ext !== 'mhtml')
    .map((f) => {
      const vcodec = typeof f.vcodec === 'string' && f.vcodec !== 'none' ? f.vcodec : null;
      const acodec = typeof f.acodec === 'string' && f.acodec !== 'none' ? f.acodec : null;
      const kind: MediaFormat['kind'] =
        vcodec && acodec ? 'combined' : vcodec ? 'video' : 'audio';
      const height = typeof f.height === 'number' ? f.height : null;
      const fps = typeof f.fps === 'number' ? Math.round(f.fps) : null;
      const tbr = typeof f.tbr === 'number' ? Math.round(f.tbr) : null;
      const filesizeBytes =
        typeof f.filesize === 'number'
          ? f.filesize
          : typeof f.filesize_approx === 'number'
            ? f.filesize_approx
            : null;
      const ext = typeof f.ext === 'string' ? f.ext : 'mp4';

      const resolution =
        kind === 'audio'
          ? 'Audio'
          : height
            ? `${height}p`
            : typeof f.resolution === 'string'
              ? f.resolution
              : 'Video';

      const qualityParts: string[] = [];
      if (kind === 'audio') {
        qualityParts.push(tbr ? `${tbr} kbps` : 'Audio Stream');
      } else {
        qualityParts.push(resolution);
        if (fps && fps > 30) qualityParts.push(`${fps}fps`);
      }
      qualityParts.push(ext.toUpperCase());

      return {
        formatId: String(f.format_id),
        ext,
        kind,
        resolution,
        height,
        fps,
        vcodec,
        acodec,
        tbr,
        filesizeBytes,
        qualityLabel: qualityParts.join(' · '),
      };
    })
    .sort((a, b) => {
      if ((b.height ?? 0) !== (a.height ?? 0)) {
        return (b.height ?? 0) - (a.height ?? 0);
      }
      return (b.tbr ?? 0) - (a.tbr ?? 0);
    });

  const chapters: MediaChapter[] = Array.isArray(primary.chapters)
    ? (primary.chapters as Record<string, unknown>[]).map((c) => ({
        title: typeof c.title === 'string' ? c.title : 'Chapter',
        startTime: typeof c.start_time === 'number' ? c.start_time : 0,
        endTime: typeof c.end_time === 'number' ? c.end_time : 0,
      }))
    : [];

  const subtitles: MediaSubtitleOption[] = [];
  const seenLangs = new Set<string>();

  const manualSubs =
    primary.subtitles && typeof primary.subtitles === 'object'
      ? (primary.subtitles as Record<string, unknown>)
      : {};
  for (const code of Object.keys(manualSubs)) {
    if (code === 'live_chat') continue;
    seenLangs.add(code);
    const items = Array.isArray(manualSubs[code]) ? (manualSubs[code] as Record<string, unknown>[]) : [];
    const name =
      items[0] && typeof items[0].name === 'string'
        ? items[0].name
        : code.toUpperCase();
    subtitles.push({ code, name, isAutoGenerated: false });
  }

  const autoSubs =
    primary.automatic_captions && typeof primary.automatic_captions === 'object'
      ? (primary.automatic_captions as Record<string, unknown>)
      : {};
  for (const code of Object.keys(autoSubs)) {
    if (seenLangs.has(code) || code === 'live_chat') continue;
    const items = Array.isArray(autoSubs[code]) ? (autoSubs[code] as Record<string, unknown>[]) : [];
    const name =
      items[0] && typeof items[0].name === 'string'
        ? `${items[0].name} (Auto)`
        : `${code.toUpperCase()} (Auto)`;
    subtitles.push({ code, name, isAutoGenerated: true });
  }

  const playlistCount = isPlaylist
    ? typeof rawJson.playlist_count === 'number' && rawJson.playlist_count > 0
      ? rawJson.playlist_count
      : entries.length > 0
        ? entries.length
        : null
    : null;

  const playlistEntries: PlaylistEntryPreview[] = isPlaylist
    ? entries.slice(0, 100).map((entry, idx) => {
        const entryId = String(entry.id ?? `entry-${idx + 1}`);
        const extractorLower = String(
          entry.ie_key ?? rawJson.extractor_key ?? rawJson.extractor ?? '',
        ).toLowerCase();
        const rawEntryUrl =
          typeof entry.webpage_url === 'string' && /^https?:\/\//i.test(entry.webpage_url)
            ? entry.webpage_url
            : typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url)
              ? entry.url
              : extractorLower.includes('youtube') && /^[a-zA-Z0-9_-]{11}$/.test(entryId)
                ? `https://www.youtube.com/watch?v=${entryId}`
                : fallbackUrl;
        const thumb =
          extractThumbnailUrl(entry) ??
          (extractorLower.includes('youtube') && /^[a-zA-Z0-9_-]{11}$/.test(entryId)
            ? `https://i.ytimg.com/vi/${entryId}/mqdefault.jpg`
            : extractThumbnailUrl(rawJson));

        return {
          index:
            typeof entry.playlist_index === 'number' && entry.playlist_index > 0
              ? entry.playlist_index
              : idx + 1,
          id: entryId,
          title: String(entry.title ?? `Video ${idx + 1}`),
          author: String(
            entry.uploader ??
              entry.channel ??
              rawJson.uploader ??
              rawJson.channel ??
              'Creator',
          ),
          durationSeconds:
            typeof entry.duration === 'number' ? Math.round(entry.duration) : null,
          thumbnail: thumb ?? null,
          webpageUrl: rawEntryUrl,
        };
      })
    : [];

  const rawExtractor = String(
    rawJson.extractor_key ?? rawJson.extractor ?? 'Media',
  ).trim();
  const formattedExtractor = /^youtube(?:tab|:tab|playlist)?$/i.test(rawExtractor)
    ? 'YouTube'
    : rawExtractor || 'Media';

  return {
    id: String(rawJson.id ?? primary.id ?? 'media'),
    title: String(rawJson.title ?? primary.title ?? 'Untitled Media'),
    author: String(
      rawJson.uploader ??
        rawJson.channel ??
        primary.uploader ??
        primary.channel ??
        'Unknown Creator',
    ),
    durationSeconds:
      typeof primary.duration === 'number' ? Math.round(primary.duration) : null,
    thumbnail:
      extractThumbnailUrl(rawJson) ?? extractThumbnailUrl(primary) ?? null,
    webpageUrl: String(rawJson.webpage_url ?? fallbackUrl),
    extractor: formattedExtractor,
    isPlaylist,
    playlistCount,
    ...(playlistEntries.length > 0 ? { playlistEntries } : {}),
    chapters,
    subtitles: subtitles.slice(0, 40),
    formats,
    engine: 'yt-dlp',
  };
}

function runYtdlpJson(
  ytdlpBin: string,
  args: string[],
  timeoutMs = 35000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlpBin, args, {
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
      },
    });
    registerAuxiliaryProcess(child);
    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      if (process.platform !== 'win32' && child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      } else {
        child.kill('SIGKILL');
      }
      reject(new Error('Fetching video details timed out. Please try again.'));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(err.message || 'Could not launch media engine.'));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 || !stdout.trim()) {
        const cleanErr = stderr
          .split(/\r?\n/)
          .map((l) => l.replace(/^ERROR:\s*/i, '').trim())
          .filter(Boolean)
          .pop();
        reject(
          new Error(
            cleanErr || 'Unable to read media details from that link.',
          ),
        );
        return;
      }

      try {
        resolve(JSON.parse(stdout) as Record<string, unknown>);
      } catch {
        reject(new Error('Received unreadable video metadata from the source.'));
      }
    });
  });
}

async function inspectUrlWithYtdlp(ytdlpBin: string, url: string): Promise<MediaPreview> {
  const hint = hasPlaylistHint(url);

  if (!hint.isPlaylistUrl) {
    const rawJson = await runYtdlpJson(ytdlpBin, [
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--skip-download',
      '--',
      url,
    ]);
    return normalizeInspectedJson(rawJson, url);
  }

  if (hint.hasSingleItem) {
    const [singleResult, playlistResult] = await Promise.allSettled([
      runYtdlpJson(ytdlpBin, [
        '--dump-single-json',
        '--no-warnings',
        '--no-playlist',
        '--skip-download',
        '--',
        url,
      ]),
      runYtdlpJson(ytdlpBin, [
        '--dump-single-json',
        '--no-warnings',
        '--yes-playlist',
        '--flat-playlist',
        '--playlist-end',
        '100',
        '--skip-download',
        '--',
        url,
      ]),
    ]);

    if (singleResult.status === 'fulfilled') {
      const preview = normalizeInspectedJson(singleResult.value, url);
      if (playlistResult.status === 'fulfilled') {
        const playlistInfo = normalizeInspectedJson(playlistResult.value, url);
        return {
          ...preview,
          isPlaylist: true,
          playlistCount: playlistInfo.playlistCount ?? preview.playlistCount,
          playlistEntries: playlistInfo.playlistEntries,
        };
      }
      return {
        ...preview,
        isPlaylist: true,
      };
    }

    if (playlistResult.status === 'fulfilled') {
      return normalizeInspectedJson(playlistResult.value, url);
    }

    throw singleResult.reason;
  }

  try {
    const rawJson = await runYtdlpJson(ytdlpBin, [
      '--dump-single-json',
      '--no-warnings',
      '--yes-playlist',
      '--flat-playlist',
      '--playlist-end',
      '100',
      '--skip-download',
      '--',
      url,
    ]);
    return normalizeInspectedJson(rawJson, url);
  } catch {
    const fallbackJson = await runYtdlpJson(ytdlpBin, [
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--skip-download',
      '--',
      url,
    ]);
    return normalizeInspectedJson(fallbackJson, url);
  }
}

export async function createAppServer(): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  startEngineLifecycle();

  app.get('/api/connectivity', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const status = await checkInternetConnectivity(force);
    res.json(status);
  });

  app.get('/api/engine/status', async (_req, res) => {
    try {
      const status = await getEngineStatus();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to check media engine status.',
      });
    }
  });

  app.post('/api/engine/install', async (_req, res) => {
    try {
      const status = await installManagedYtdlp();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Automatic yt-dlp setup failed. Check network connectivity.',
      });
    }
  });

  app.post('/api/engine/update', async (_req, res) => {
    try {
      const status = await updateManagedYtdlp();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to update yt-dlp. Check network connectivity.',
      });
    }
  });

  app.post('/api/engine/check-update', async (_req, res) => {
    try {
      const result = await checkForYtdlpUpdate(true);
      res.json({
        ...result.status,
        checkError: result.checkError,
      });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to check for yt-dlp updates.',
      });
    }
  });

  app.post('/api/engine/preferences', async (req, res) => {
    const hasAutoCheck = req.body?.autoCheckUpdates !== undefined;
    const hasAutoRetry = req.body?.autoRetryAttempts !== undefined;
    if (!hasAutoCheck && !hasAutoRetry) {
      res.status(400).json({ error: 'No valid preference field provided.' });
      return;
    }
    if (hasAutoCheck && typeof req.body.autoCheckUpdates !== 'boolean') {
      res.status(400).json({ error: 'Invalid autoCheckUpdates preference value.' });
      return;
    }
    if (
      hasAutoRetry &&
      (typeof req.body.autoRetryAttempts !== 'number' ||
        !Number.isFinite(req.body.autoRetryAttempts) ||
        req.body.autoRetryAttempts < 0 ||
        req.body.autoRetryAttempts > 3)
    ) {
      res.status(400).json({ error: 'Invalid autoRetryAttempts value (expected 0–3).' });
      return;
    }
    try {
      let status = null;
      if (hasAutoCheck) {
        status = await setAutoCheckUpdates(req.body.autoCheckUpdates);
      }
      if (hasAutoRetry) {
        status = await setAutoRetryAttempts(Math.round(req.body.autoRetryAttempts));
      }
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to save engine preferences.',
      });
    }
  });

  app.post('/api/engine/spotdl/toggle', async (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'Invalid spotDL toggle value.' });
      return;
    }
    try {
      const status = await setSpotdlEnabled(req.body.enabled);
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to update spotDL preference.',
      });
    }
  });

  app.post('/api/engine/spotdl/install', async (_req, res) => {
    try {
      const status = await installSpotdlEngine();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Automatic spotDL setup failed. You can install it via "pip install spotdl".',
      });
    }
  });

  app.post('/api/engine/spotdl/update', async (_req, res) => {
    try {
      const status = await updateSpotdlEngine();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to update spotDL. Check network connectivity.',
      });
    }
  });

  app.post('/api/engine/spotdl/check-update', async (_req, res) => {
    try {
      const result = await checkForSpotdlUpdate(true);
      res.json({
        ...result.status,
        checkError: result.checkError,
      });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to check for spotDL updates.',
      });
    }
  });

  app.post('/api/engine/spotdl/credentials', async (req, res) => {
    try {
      const status = await setSpotifyCredentials({
        clientId: typeof req.body?.clientId === 'string' ? req.body.clientId : undefined,
        clientSecret:
          typeof req.body?.clientSecret === 'string' ? req.body.clientSecret : undefined,
        clear: Boolean(req.body?.clear),
      });
      res.json(status);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to save Spotify API credentials.',
      });
    }
  });

  app.get('/api/engine/extractors', async (_req, res) => {
    try {
      const data = await getSupportedExtractors();
      res.json(data);
    } catch {
      res.json({ extractors: [], fromEngine: false });
    }
  });

  const resolveHomeConfinedDir = (rawInput?: string): string | null => {
    const homeDir = path.resolve(os.homedir());
    const rawPath = typeof rawInput === 'string' ? rawInput.trim() : '';
    if (!rawPath || rawPath === '~') return homeDir;

    const expanded =
      rawPath.startsWith('~/') || rawPath.startsWith('~\\')
        ? path.join(homeDir, rawPath.slice(2))
        : path.isAbsolute(rawPath)
          ? rawPath
          : path.join(homeDir, rawPath);

    const resolved = path.resolve(expanded);
    if (resolved === homeDir) return homeDir;
    return resolveConfinedPath(homeDir, path.relative(homeDir, resolved));
  };

  const runNativeFolderPicker = (): Promise<
    | { supported: true; canceled: false; path: string }
    | { supported: true; canceled: true }
    | { supported: false }
  > => {
    return new Promise((resolve) => {
      let command = '';
      let args: string[] = [];

      if (process.platform === 'darwin') {
        command = 'osascript';
        args = [
          '-e',
          'POSIX path of (choose folder with prompt "Choose Download Folder")',
        ];
      } else if (process.platform === 'win32') {
        command = 'powershell';
        args = [
          '-NoProfile',
          '-Command',
          '$app = New-Object -ComObject Shell.Application; $f = $app.BrowseForFolder(0, "Choose Download Folder", 0); if ($f) { $f.Self.Path }',
        ];
      } else if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
        command = 'zenity';
        args = [
          '--file-selection',
          '--directory',
          '--title=Choose Download Folder',
        ];
      } else {
        resolve({ supported: false });
        return;
      }

      const child = spawn(command, args, { shell: false, windowsHide: true });
      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', () => {
        resolve({ supported: false });
      });
      child.on('close', (code) => {
        const picked = stdout.trim().replace(/\/+$/, '');
        if (code === 0 && picked) {
          resolve({ supported: true, canceled: false, path: picked });
          return;
        }
        if (
          code === 1 ||
          stderr.includes('-128') ||
          stderr.toLowerCase().includes('cancel')
        ) {
          resolve({ supported: true, canceled: true });
          return;
        }
        resolve({ supported: false });
      });
    });
  };

  app.post('/api/settings/folder', async (req, res) => {
    const rawPath =
      typeof req.body?.folderPath === 'string' ? req.body.folderPath.trim() : '';
    const persist = req.body?.persist !== false;
    if (!rawPath) {
      res.status(400).json({ error: 'Please enter or select a valid folder path.' });
      return;
    }

    const normalized = resolveHomeConfinedDir(rawPath);
    if (!normalized) {
      res.status(400).json({ error: 'Save folder must reside inside your user directory.' });
      return;
    }

    try {
      fs.mkdirSync(normalized, { recursive: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : 'Unable to access folder.',
      });
      return;
    }

    const activeDownloadDir = persist
      ? setActiveDownloadDir(normalized)
      : normalized;
    res.json({ activeDownloadDir });
  });

  app.post('/api/settings/browse-folder', async (req, res) => {
    const persist = req.body?.persist !== false;
    const result = await runNativeFolderPicker();
    if (!result.supported) {
      res.json({ supported: false, headless: true });
      return;
    }
    if (result.canceled) {
      res.json({ supported: true, canceled: true });
      return;
    }
    const normalized = resolveHomeConfinedDir(result.path);
    if (!normalized) {
      res.status(400).json({ error: 'Save folder must reside inside your user directory.' });
      return;
    }
    try {
      fs.mkdirSync(normalized, { recursive: true });
    } catch {
      // Ignore directory creation failure
    }
    const activeDownloadDir = persist
      ? setActiveDownloadDir(normalized)
      : normalized;
    res.json({
      supported: true,
      canceled: false,
      activeDownloadDir,
    });
  });

  app.get('/api/settings/folders', (req, res) => {
    const homeDir = path.resolve(os.homedir());
    const requested =
      typeof req.query.dir === 'string' ? req.query.dir : getActiveDownloadDir();
    let targetDir = resolveHomeConfinedDir(requested) ?? homeDir;

    if (!fs.existsSync(targetDir)) {
      targetDir = homeDir;
    }

    try {
      const stat = fs.statSync(targetDir);
      if (!stat.isDirectory()) {
        targetDir = homeDir;
      }
    } catch {
      targetDir = homeDir;
    }

    let folders: Array<{ name: string; path: string }> = [];
    try {
      const entries = fs.readdirSync(targetDir, { withFileTypes: true });
      folders = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => ({
          name: entry.name,
          path: path.join(targetDir, entry.name),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      folders = [];
    }

    const parentCandidate = path.dirname(targetDir);
    const parentDir =
      targetDir === homeDir
        ? null
        : resolveHomeConfinedDir(parentCandidate) ?? homeDir;

    res.json({
      currentDir: targetDir,
      parentDir,
      homeDir,
      activeDownloadDir: getActiveDownloadDir(),
      folders,
    });
  });

  app.post('/api/settings/folders/create', (req, res) => {
    const rawParent =
      typeof req.body?.parentDir === 'string' ? req.body.parentDir : '';
    const rawName =
      typeof req.body?.name === 'string' ? req.body.name.trim() : '';

    if (!rawName || /[\\/]/.test(rawName) || rawName === '.' || rawName === '..') {
      res.status(400).json({ error: 'Enter a valid folder name.' });
      return;
    }

    const parentDir = resolveHomeConfinedDir(rawParent) ?? path.resolve(os.homedir());
    const newDir = resolveConfinedPath(parentDir, rawName);
    if (!newDir) {
      res.status(400).json({ error: 'Invalid folder location.' });
      return;
    }

    try {
      fs.mkdirSync(newDir, { recursive: true });
      res.status(201).json({ name: rawName, path: newDir });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to create folder.',
      });
    }
  });

  app.post('/api/settings/open-folder', (_req, res) => {
    const targetDir =
      process.env.MEDIAFORGE_DESKTOP === '1' || hasCustomDownloadDir()
        ? getActiveDownloadDir()
        : path.resolve(os.homedir(), 'Downloads');

    try {
      fs.mkdirSync(targetDir, { recursive: true });
    } catch {
      // Ignore directory creation errors
    }

    if (process.platform === 'darwin') {
      const child = spawn('open', [targetDir], { detached: true, stdio: 'ignore' });
      child.unref();
      res.json({ opened: true, path: targetDir });
      return;
    }

    if (process.platform === 'win32') {
      const child = spawn('explorer', [targetDir], { detached: true, stdio: 'ignore' });
      child.unref();
      res.json({ opened: true, path: targetDir });
      return;
    }

    if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
      const child = spawn('xdg-open', [targetDir], { detached: true, stdio: 'ignore' });
      child.unref();
      res.json({ opened: true, path: targetDir });
      return;
    }

    res.json({ opened: false, path: targetDir, headless: true });
  });

  app.post('/api/inspect', async (req, res) => {
    const check = validateExternalMediaUrl(req.body?.url);
    if (!check.valid) {
      res.status(400).json({ error: check.reason });
      return;
    }

    const hasProxy = Boolean(req.body?.hasProxy);
    if (!hasProxy) {
      let conn = await checkInternetConnectivity();
      if (!conn.online) {
        conn = await checkInternetConnectivity(true);
      }
      if (!conn.online) {
        res.status(503).json({
          error:
            "You're offline. Reconnect to fetch links and download media.",
          code: 'OFFLINE',
        });
        return;
      }
    }

    if (isSpotifyUrl(check.url)) {
      if (!isSpotdlEnabled()) {
        res.status(403).json({
          error:
            'Spotify downloads are turned off. Enable spotDL in Settings to fetch Spotify links.',
          code: 'SPOTDL_DISABLED',
        });
        return;
      }

      const supportCheck = validateSpotifyLinkSupport(check.url);
      if (!supportCheck.supported) {
        res.status(422).json({ error: supportCheck.reason });
        return;
      }

      // Try fast public embed/oEmbed preview first — does not wait for spotDL binary setup
      const fast = await inspectSpotifyFast(check.url);
      if (fast.preview) {
        res.json(fast.preview);
        return;
      }

      const [spotdlInfo, ffmpegBin] = await Promise.all([
        ensureSpotdlBinary(),
        ensureFfmpegBinary().catch(() => null),
      ]);
      if (!spotdlInfo) {
        res.status(503).json({
          error:
            'Unable to set up spotDL automatically. Retry in Settings or install it via "pip install spotdl".',
          code: 'SPOTDL_MISSING',
        });
        return;
      }

      const creds = getSpotifyCredentials();
      try {
        const preview = await inspectSpotifyWithSpotdl({
          spotdlBin: spotdlInfo.binPath,
          url: fast.lookupUrl,
          ffmpegBin,
          clientId: creds.clientId || undefined,
          clientSecret: creds.clientSecret || undefined,
          skipFastPath: true,
          onProcessSpawn: (child) => registerAuxiliaryProcess(child),
        });
        res.json(preview);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Could not fetch details for that Spotify link.';
        res.status(422).json({ error: message });
      }
      return;
    }

    const ytdlpBin = await ensureYtdlpBinary();
    if (!ytdlpBin) {
      res.status(503).json({
        error: 'Unable to automatically install yt-dlp. Check your internet connection and click Retry Setup.',
        code: 'ENGINE_MISSING',
      });
      return;
    }

    try {
      const preview = await inspectUrlWithYtdlp(ytdlpBin, check.url);
      res.json(preview);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not fetch details for that link.';
      if (!hasProxy && isLikelyNetworkErrorText(message)) {
        const conn = await checkInternetConnectivity(true);
        if (!conn.online) {
          res.status(503).json({
            error:
              "You're offline. Reconnect to fetch links and download media.",
            code: 'OFFLINE',
          });
          return;
        }
      }
      res.status(422).json({ error: message });
    }
  });

  app.get('/api/operations/active', (_req, res) => {
    res.json(getActiveOperationsSummary());
  });

  app.post('/api/operations/shutdown', async (req, res) => {
    const permanent =
      req.body?.permanent === true || req.query.permanent === '1';
    const force = req.body?.force === true || req.query.force === '1';
    try {
      const result = await shutdownAllOperations({ permanent, force });
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to stop active operations.',
      });
    }
  });

  app.post('/api/operations/stop-all', async (_req, res) => {
    try {
      const result = await shutdownAllOperations({ permanent: false, force: true });
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to force stop active operations.',
      });
    }
  });

  app.post('/api/operations/stop-fetches', async (_req, res) => {
    try {
      const result = await stopAllFetches();
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to stop active link fetches.',
      });
    }
  });

  app.get('/api/jobs', (_req, res) => {
    res.json({ jobs: listJobs() });
  });

  app.get('/api/jobs/events', (req, res) => {
    subscribeJobEvents(res);
  });

  app.post('/api/jobs', async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0 || items.length > 100) {
      res.status(400).json({
        error: 'Provide between 1 and 100 valid media links per request.',
      });
      return;
    }

    const validatedItems: Array<{
      url: string;
      title?: string;
      author?: string;
      thumbnail: string | null;
    }> = [];

    for (const rawItem of items) {
      const urlCheck = validateExternalMediaUrl(rawItem?.url);
      if (!urlCheck.valid) {
        res.status(400).json({ error: urlCheck.reason });
        return;
      }
      validatedItems.push({
        url: urlCheck.url,
        title: typeof rawItem?.title === 'string' ? rawItem.title : undefined,
        author: typeof rawItem?.author === 'string' ? rawItem.author : undefined,
        thumbnail:
          typeof rawItem?.thumbnail === 'string' ? rawItem.thumbnail : null,
      });
    }

    const hasSpotifyItem = validatedItems.some((item) => isSpotifyUrl(item.url));
    if (hasSpotifyItem && !isSpotdlEnabled()) {
      res.status(403).json({
        error:
          'Spotify downloads are disabled. Enable spotDL in Settings before queuing Spotify links.',
        code: 'SPOTDL_DISABLED',
      });
      return;
    }
    for (const item of validatedItems) {
      if (isSpotifyUrl(item.url)) {
        const supportCheck = validateSpotifyLinkSupport(item.url);
        if (!supportCheck.supported) {
          res.status(422).json({ error: supportCheck.reason });
          return;
        }
      }
    }

    const settings = normalizeSettings(req.body?.settings);
    if (!settings.network.proxyUrl) {
      let conn = await checkInternetConnectivity();
      if (!conn.online) {
        conn = await checkInternetConnectivity(true);
      }
      if (!conn.online) {
        res.status(503).json({
          error: "You're offline. Reconnect to download media.",
          code: 'OFFLINE',
        });
        return;
      }
    }

    const created = validatedItems.map((item) =>
      enqueueJob({
        ...item,
        settings,
      }),
    );

    res.status(201).json({ jobs: created });
  });

  app.post('/api/jobs/:id/cancel', (req, res) => {
    const force = req.body?.force === true || req.query.force === '1';
    const updated = cancelJob(req.params.id, force);
    if (!updated) {
      res.status(404).json({ error: 'Download job not found.' });
      return;
    }
    res.json({ job: updated });
  });

  app.post('/api/jobs/:id/retry', (req, res) => {
    const updated = retryJob(req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Download job not found.' });
      return;
    }
    res.json({ job: updated });
  });

  app.post('/api/jobs/clear-finished', (_req, res) => {
    clearFinishedJobs();
    res.json({ jobs: listJobs() });
  });

  app.delete('/api/jobs/:id', (req, res) => {
    const removed = removeJob(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Download job not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/jobs/:id/file', (req, res) => {
    const requestedFile =
      typeof req.query.file === 'string' ? req.query.file : undefined;
    const fileInfo = getJobFileForDownload(req.params.id, requestedFile);
    if (!fileInfo) {
      res.status(404).json({ error: 'Downloaded file is not available.' });
      return;
    }
    res.download(fileInfo.filePath, fileInfo.fileName);
  });

  app.get('/api/jobs/:id/zip', async (req, res) => {
    const zipInfo = getJobZipForDownload(req.params.id);
    if (!zipInfo) {
      res.status(404).json({ error: 'No downloaded files available for ZIP export.' });
      return;
    }
    try {
      await streamZipToResponse(res, zipInfo.entries, zipInfo.zipName);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Unable to create ZIP archive.' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const appRoot = process.env.MEDIAFORGE_APP_ROOT
      ? path.resolve(process.env.MEDIAFORGE_APP_ROOT)
      : process.cwd();
    const distDir = path.resolve(appRoot, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

if (!process.env.MEDIAFORGE_NO_AUTO_LISTEN) {
  const port = Number(process.env.PORT) || 3000;
  createAppServer()
    .then((app) => {
      const server = app.listen(port, '0.0.0.0', () => {
        console.log(`MediaForge running on http://localhost:${port}`);
      });

      if (process.env.MEDIAFORGE_DESKTOP !== '1') {
        let handlingSignal = false;
        const handleShutdownSignal = () => {
          if (handlingSignal) return;
          handlingSignal = true;
          void shutdownAllOperations({ permanent: true }).finally(() => {
            server.close(() => process.exit(0));
            setTimeout(() => process.exit(0), 1500).unref();
          });
        };
        process.on('SIGINT', handleShutdownSignal);
        process.on('SIGTERM', handleShutdownSignal);
      }
    })
    .catch((err) => {
      console.error('Failed to start MediaForge server:', err);
      process.exit(1);
    });
}
