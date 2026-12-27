import { ArrowUpCircle, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILT_IN_PRESETS,
  cloneSettings,
  DEFAULT_SETTINGS,
  type DownloadJob,
  type DownloadSettings,
  type EngineStatus,
  type FetchedMediaItem,
  type NetworkSettings,
  type PresetIconId,
  type PresetProfile,
} from '../shared/types';
import { SquircleIcon } from './components/AppleControls';
import { AppleQueueView } from './components/AppleQueueView';
import { AppleSidebar, type AppleNavSection } from './components/AppleSidebar';
import { DownloadHomeView } from './components/DownloadHomeView';
import { FolderExplorerModal } from './components/FolderExplorerModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PresetsView } from './components/PresetsView';
import { QuitConfirmModal } from './components/QuitConfirmModal';
import { type MobileSettingsTab, SettingsView } from './components/SettingsView';
import {
  type ActiveOperationsSummary,
  ApiError,
  browseSaveFolder,
  cancelDownloadJob,
  checkMediaEngineUpdates,
  checkSpotdlEngineUpdates,
  clearFinishedDownloadJobs,
  enqueueDownloads,
  fetchActiveOperations,
  fetchConnectivityStatus,
  fetchEngineStatus,
  inspectMediaUrl,
  installMediaEngine,
  installSpotdlEngine,
  removeDownloadJob,
  retryDownloadJob,
  saveSpotifyCredentials,
  shutdownAllOperations,
  stopAllFetches,
  stopAllOperations,
  subscribeToJobUpdates,
  toggleSpotdlEngine,
  updateEnginePreferences,
  updateMediaEngine,
  updateSaveFolder,
  updateSpotdlEngine,
} from './lib/api';
import { isValidMediaLink, parseBatchLinks } from './lib/batchLinks';

const CUSTOM_PRESETS_KEY = 'mediaforge.customPresets.v1';
const BUILT_IN_OVERRIDES_KEY = 'mediaforge.builtInPresetOverrides.v1';
const HIDDEN_BUILT_IN_PRESETS_KEY = 'mediaforge.hiddenBuiltInPresets.v1';
const GLOBAL_NETWORK_KEY = 'mediaforge.globalNetwork.v1';
const ACTIVE_PRESET_KEY = 'mediaforge.activePresetId.v1';
const DRAFT_SETTINGS_KEY = 'mediaforge.draftSettings.v2';
const CUSTOM_MANUAL_SETTINGS_KEY = 'mediaforge.customManualSettings.v2';
const THEME_KEY = 'mediaforge.theme.v1';
const DISMISSED_UPDATE_KEY = 'mediaforge.dismissedYtdlpVersion.v1';
const DISMISSED_SPOTDL_UPDATE_KEY = 'mediaforge.dismissedSpotdlVersion.v1';
export const CUSTOM_PRESET_ID = 'custom';

const LEGACY_PRESET_ID_MAP: Record<string, string> = {
  'preset-best-mp4': 'preset-best-video',
  'preset-1080-subtitled': 'preset-space-saver',
  'preset-mp3-music': 'preset-best-audio',
  'preset-flac-archive': 'preset-compact-audio',
};

function resolvePresetId(rawId: string | null): string | null {
  if (!rawId) return null;
  return LEGACY_PRESET_ID_MAP[rawId] ?? rawId;
}

function mergeWithDefaultSettings(
  partial: Partial<DownloadSettings> | undefined,
): DownloadSettings {
  const base = cloneSettings(DEFAULT_SETTINGS);
  if (!partial) return base;
  return {
    ...base,
    ...partial,
    subtitles: { ...base.subtitles, ...(partial.subtitles ?? {}) },
    sponsorBlock: {
      mode: partial.sponsorBlock?.mode ?? base.sponsorBlock.mode,
      categories: Array.isArray(partial.sponsorBlock?.categories)
        ? partial.sponsorBlock.categories
        : base.sponsorBlock.categories,
    },
    trim: { ...base.trim, ...(partial.trim ?? {}) },
    playlist: { ...base.playlist, ...(partial.playlist ?? {}) },
    network: { ...base.network, ...(partial.network ?? {}) },
    spotdl: { ...(base.spotdl ?? { audioProvider: 'youtube-music', lyricsEnabled: false, lyricsProvider: 'genius' }), ...(partial.spotdl ?? {}) },
  };
}

function loadCustomPresets(): PresetProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      id: String(item.id ?? `custom-${Date.now()}`),
      name: String(item.name ?? 'Custom Preset'),
      description: String(item.description ?? ''),
      icon: (item.icon ?? 'clapperboard') as PresetIconId,
      iconColor: typeof item.iconColor === 'string' ? item.iconColor : undefined,
      isBuiltIn: false,
      settings: mergeWithDefaultSettings(item.settings),
    }));
  } catch {
    return [];
  }
}

type BuiltInPresetOverrideMap = Record<
  string,
  {
    name?: string;
    icon?: PresetIconId;
    iconColor?: string;
    settings?: Partial<DownloadSettings>;
  }
>;

function loadHiddenBuiltInIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_BUILT_IN_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function loadBuiltInPresets(): PresetProfile[] {
  const hiddenIds = loadHiddenBuiltInIds();
  const visibleFactory = BUILT_IN_PRESETS.filter(
    (preset) => !hiddenIds.includes(preset.id),
  );
  try {
    const raw = localStorage.getItem(BUILT_IN_OVERRIDES_KEY);
    const overrides = (raw ? JSON.parse(raw) : {}) as BuiltInPresetOverrideMap;
    return visibleFactory.map((preset) => {
      const patch = overrides?.[preset.id];
      if (!patch) {
        return { ...preset, settings: cloneSettings(preset.settings) };
      }
      return {
        ...preset,
        name: typeof patch.name === 'string' ? patch.name : preset.name,
        icon: (patch.icon ?? preset.icon) as PresetIconId,
        iconColor:
          typeof patch.iconColor === 'string' ? patch.iconColor : preset.iconColor,
        settings: patch.settings
          ? mergeWithDefaultSettings(patch.settings)
          : cloneSettings(preset.settings),
      };
    });
  } catch {
    return visibleFactory.map((preset) => ({
      ...preset,
      settings: cloneSettings(preset.settings),
    }));
  }
}

function saveBuiltInPresetOverrides(presets: PresetProfile[]) {
  try {
    const overrides: BuiltInPresetOverrideMap = {};
    for (const preset of presets) {
      const factory = BUILT_IN_PRESETS.find((b) => b.id === preset.id);
      if (!factory) continue;
      const changed =
        preset.name !== factory.name ||
        preset.icon !== factory.icon ||
        preset.iconColor !== factory.iconColor ||
        JSON.stringify(preset.settings) !== JSON.stringify(factory.settings);
      if (changed) {
        overrides[preset.id] = {
          name: preset.name,
          icon: preset.icon,
          iconColor: preset.iconColor,
          settings: preset.settings,
        };
      }
    }
    localStorage.setItem(BUILT_IN_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === null ? true : saved === 'dark';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
    void window.mediaforgeDesktop?.setTitleBarTheme?.(isDark);
  }, [isDark]);

  const [activeSection, setActiveSection] = useState<AppleNavSection>('download');
  const [presetsMenuOpen, setPresetsMenuOpen] = useState<boolean>(true);
  const [mobileSettingsTab, setMobileSettingsTab] =
    useState<MobileSettingsTab>('general');

  const [isSmallViewport, setIsSmallViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mqSmall = window.matchMedia('(max-width: 767px)');
    const sync = () => {
      setIsSmallViewport(mqSmall.matches);
      if (mqSmall.matches) {
        setActiveSection((prev) => {
          if (prev === 'presets') {
            setMobileSettingsTab('presets');
            return 'settings';
          }
          return prev;
        });
      }
    };
    sync();
    mqSmall.addEventListener('change', sync);
    return () => {
      mqSmall.removeEventListener('change', sync);
    };
  }, []);

  const [urlInput, setUrlInput] = useState('');
  const urlInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [builtInPresets, setBuiltInPresets] = useState<PresetProfile[]>(() =>
    loadBuiltInPresets(),
  );
  const [customPresets, setCustomPresets] = useState<PresetProfile[]>(() =>
    loadCustomPresets(),
  );
  const [activePresetId, setActivePresetId] = useState<string>(() => {
    try {
      const saved = resolvePresetId(localStorage.getItem(ACTIVE_PRESET_KEY));
      const initial = [...loadBuiltInPresets(), ...loadCustomPresets()];
      if (saved === CUSTOM_PRESET_ID) return CUSTOM_PRESET_ID;
      if (saved && initial.some((p) => p.id === saved)) return saved;
      return CUSTOM_PRESET_ID;
    } catch {
      return CUSTOM_PRESET_ID;
    }
  });
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [globalNetwork, setGlobalNetwork] = useState<NetworkSettings>(() => {
    try {
      const raw = localStorage.getItem(GLOBAL_NETWORK_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS.network, ...JSON.parse(raw) };
      }
    } catch {
      // Ignore storage error
    }
    return { ...DEFAULT_SETTINGS.network };
  });

  useEffect(() => {
    try {
      localStorage.setItem(GLOBAL_NETWORK_KEY, JSON.stringify(globalNetwork));
    } catch {
      // Ignore storage errors
    }
  }, [globalNetwork]);

  const allPresets = useMemo(
    () => [...builtInPresets, ...customPresets],
    [builtInPresets, customPresets],
  );

  const activePreset = useMemo<PresetProfile>(() => {
    const customFallback: PresetProfile = {
      id: CUSTOM_PRESET_ID,
      name: 'Live Configuration',
      description: 'Choose your own settings each time.',
      icon: 'clapperboard',
      isBuiltIn: true,
      settings: DEFAULT_SETTINGS,
    };
    if (activePresetId === CUSTOM_PRESET_ID) {
      return customFallback;
    }
    return (
      allPresets.find((p) => p.id === activePresetId) ??
      allPresets[0] ??
      customFallback
    );
  }, [allPresets, activePresetId]);

  const [draftSettings, setDraftSettings] = useState<DownloadSettings>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_SETTINGS_KEY);
      if (raw) return mergeWithDefaultSettings(JSON.parse(raw));
    } catch {
      // Fall back to active preset
    }
    const savedId = (() => {
      try {
        return resolvePresetId(localStorage.getItem(ACTIVE_PRESET_KEY));
      } catch {
        return null;
      }
    })();
    if (!savedId || savedId === CUSTOM_PRESET_ID) {
      try {
        const customRaw = localStorage.getItem(CUSTOM_MANUAL_SETTINGS_KEY);
        if (customRaw) return mergeWithDefaultSettings(JSON.parse(customRaw));
      } catch {
        // Ignore storage error
      }
      return cloneSettings(DEFAULT_SETTINGS);
    }
    const initialList = [...loadBuiltInPresets(), ...loadCustomPresets()];
    const found =
      initialList.find((p) => p.id === savedId) ?? initialList[0];
    return cloneSettings(found?.settings ?? DEFAULT_SETTINGS);
  });

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_PRESET_KEY, activePresetId);
    } catch {
      // Ignore storage errors
    }
  }, [activePresetId]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_SETTINGS_KEY, JSON.stringify(draftSettings));
      if (activePresetId === CUSTOM_PRESET_ID) {
        localStorage.setItem(
          CUSTOM_MANUAL_SETTINGS_KEY,
          JSON.stringify(draftSettings),
        );
      }
    } catch {
      // Ignore storage errors
    }
  }, [draftSettings, activePresetId]);

  const [fetchedItems, setFetchedItems] = useState<FetchedMediaItem[]>([]);
  const [selectedPlaylistEntries, setSelectedPlaylistEntries] = useState<
    Record<string, number[]>
  >({});
  const [inspecting, setInspecting] = useState(false);
  const [inspectProgress, setInspectProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [startingDownload, setStartingDownload] = useState(false);

  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [engineLoading, setEngineLoading] = useState(true);
  const [installingEngine, setInstallingEngine] = useState(false);
  const [spotdlBusy, setSpotdlBusy] = useState(false);
  const [spotdlUpdating, setSpotdlUpdating] = useState(false);
  const [spotdlCheckingUpdates, setSpotdlCheckingUpdates] = useState(false);
  const [updatingEngine, setUpdatingEngine] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISSED_UPDATE_KEY);
    } catch {
      return null;
    }
  });
  const [forcePromptVersion, setForcePromptVersion] = useState<string | null>(null);
  const [dismissedSpotdlUpdateVersion, setDismissedSpotdlUpdateVersion] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISSED_SPOTDL_UPDATE_KEY);
    } catch {
      return null;
    }
  });
  const [forceSpotdlPromptVersion, setForceSpotdlPromptVersion] = useState<string | null>(null);
  const prevEngineReadyRef = useRef<boolean | null>(null);

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [serverOnline, setServerOnline] = useState<boolean>(true);
  const [checkingConnectivity, setCheckingConnectivity] = useState(false);
  const prevOfflineRef = useRef<boolean | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'neutral' | 'error';
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'neutral' | 'error' = 'neutral') => {
      setToast({ message, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const hasCustomProxy = globalNetwork.proxyUrl.trim().length > 0;
  const isOffline = !browserOnline || (!hasCustomProxy && !serverOnline);

  const checkConnectivity = useCallback(
    async (force = false, notifyOnResult = false): Promise<boolean> => {
      const navOnline =
        typeof navigator === 'undefined' ? true : navigator.onLine;
      setBrowserOnline(navOnline);
      if (!navOnline) {
        setServerOnline(false);
        if (notifyOnResult) {
          showToast(
            'Still offline — please check your internet connection.',
            'error',
          );
        }
        return false;
      }

      setCheckingConnectivity(true);
      try {
        const status = await fetchConnectivityStatus(force);
        setServerOnline(status.online);
        if (notifyOnResult) {
          if (status.online) {
            showToast('Back online — ready to download.');
          } else {
            showToast(
              'Still offline — please check your internet connection.',
              'error',
            );
          }
        }
        return status.online;
      } catch {
        // Keep current browserOnline state if local backend check itself failed
        return navOnline;
      } finally {
        setCheckingConnectivity(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void checkConnectivity(true);

    const handleOnline = () => {
      setBrowserOnline(true);
      void checkConnectivity(true);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setServerOnline(false);
    };
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkConnectivity(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [checkConnectivity]);

  useEffect(() => {
    const intervalMs = isOffline ? 5000 : 15000;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkConnectivity(isOffline);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isOffline, checkConnectivity]);

  useEffect(() => {
    const prev = prevOfflineRef.current;
    prevOfflineRef.current = isOffline;
    if (prev === null) return;
    if (!prev && isOffline) {
      showToast(
        "You're offline. Reconnect to download media.",
        'error',
      );
    } else if (prev && !isOffline) {
      showToast('Back online — ready to download.');
    }
  }, [isOffline, showToast]);

  const isPresetModified = useMemo(
    () =>
      activePresetId !== CUSTOM_PRESET_ID &&
      JSON.stringify(draftSettings) !== JSON.stringify(activePreset.settings),
    [draftSettings, activePreset, activePresetId],
  );

  const editingPreset = useMemo(
    () => allPresets.find((p) => p.id === editingPresetId) ?? null,
    [allPresets, editingPresetId],
  );

  const isEditingBuiltInModified = useMemo(() => {
    if (!editingPreset || !editingPreset.isBuiltIn) return false;
    const factory = BUILT_IN_PRESETS.find((b) => b.id === editingPreset.id);
    if (!factory) return false;
    return (
      editingPreset.name !== factory.name ||
      editingPreset.icon !== factory.icon ||
      editingPreset.iconColor !== factory.iconColor ||
      JSON.stringify(editingPreset.settings) !== JSON.stringify(factory.settings)
    );
  }, [editingPreset]);

  const activeJobCount = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.status === 'queued' ||
          j.status === 'downloading' ||
          j.status === 'merging',
      ).length,
    [jobs],
  );

  useEffect(() => {
    let active = true;
    fetchEngineStatus()
      .then((status) => {
        if (!active) return;
        prevEngineReadyRef.current = status.ytdlpReady && status.ffmpegReady;
        setEngineStatus(status);
      })
      .catch(() => {
        // Ignore transient status fetch failure on mount
      })
      .finally(() => {
        if (active) setEngineLoading(false);
      });

    const unsubscribe = subscribeToJobUpdates((snapshot) => {
      if (active) setJobs(snapshot);
    });

    const periodicRefresh = setInterval(() => {
      fetchEngineStatus()
        .then((status) => {
          if (active) setEngineStatus(status);
        })
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 30 * 60 * 1000);

    return () => {
      active = false;
      clearInterval(periodicRefresh);
      unsubscribe();
    };
  }, []);

  // Poll engine status while background auto-install, update, or update check is running
  useEffect(() => {
    if (
      !engineStatus?.installing &&
      !engineStatus?.updating &&
      !engineStatus?.checkingUpdate &&
      !engineStatus?.spotdlInstalling &&
      !engineStatus?.spotdlUpdating &&
      !engineStatus?.spotdlCheckingUpdate
    ) {
      return;
    }

    let active = true;
    const poll = setInterval(() => {
      fetchEngineStatus()
        .then((status) => {
          if (!active) return;
          const wasReady = prevEngineReadyRef.current;
          const nowReady = status.ytdlpReady && status.ffmpegReady;
          prevEngineReadyRef.current = nowReady;
          setEngineStatus(status);
          if (wasReady === false && nowReady) {
            showToast('yt-dlp and FFmpeg installed and ready.');
          }
        })
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 1500);

    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [
    engineStatus?.installing,
    engineStatus?.updating,
    engineStatus?.checkingUpdate,
    engineStatus?.spotdlInstalling,
    engineStatus?.spotdlUpdating,
    engineStatus?.spotdlCheckingUpdate,
    showToast,
  ]);

  const handleInstallEngine = async () => {
    if (isOffline) {
      showToast(
        "You're offline. Reconnect to install yt-dlp.",
        'error',
      );
      return;
    }
    setInstallingEngine(true);
    try {
      const status = await installMediaEngine();
      prevEngineReadyRef.current = status.ytdlpReady && status.ffmpegReady;
      setEngineStatus(status);
      showToast(
        status.ytdlpReady && status.ffmpegReady
          ? 'yt-dlp and FFmpeg installed and ready.'
          : `yt-dlp ${status.ytdlpVersion ?? ''} installed and ready.`.trim(),
      );
    } catch (err) {
      void checkConnectivity(true);
      showToast(
        err instanceof Error ? err.message : 'Unable to install media engine.',
        'error',
      );
    } finally {
      setInstallingEngine(false);
    }
  };

  const handleUpdateEngine = async () => {
    if (isOffline) {
      showToast(
        "You're offline. Reconnect to update yt-dlp.",
        'error',
      );
      return;
    }
    setUpdatingEngine(true);
    try {
      const status = await updateMediaEngine();
      setEngineStatus(status);
      setForcePromptVersion(null);
      if (status.latestYtdlpVersion) {
        try {
          localStorage.removeItem(DISMISSED_UPDATE_KEY);
        } catch {
          // Ignore storage error
        }
        setDismissedUpdateVersion(null);
      }
      showToast(
        status.ytdlpVersion
          ? `yt-dlp updated to ${status.ytdlpVersion}.`
          : 'yt-dlp updated to the latest version.',
      );
    } catch (err) {
      void checkConnectivity(true);
      showToast(
        err instanceof Error ? err.message : 'Unable to update yt-dlp.',
        'error',
      );
    } finally {
      setUpdatingEngine(false);
    }
  };

  const handleCheckForUpdates = async () => {
    if (isOffline) {
      showToast(
        "You're offline. Reconnect to check for updates.",
        'error',
      );
      return;
    }
    setCheckingUpdates(true);
    try {
      const result = await checkMediaEngineUpdates();
      setEngineStatus(result);
      if (result.checkError) {
        void checkConnectivity(true);
        showToast(result.checkError, 'error');
      } else if (result.updateAvailable && result.latestYtdlpVersion) {
        setForcePromptVersion(result.latestYtdlpVersion);
        showToast(`yt-dlp ${result.latestYtdlpVersion} is available.`);
      } else {
        showToast(
          result.ytdlpVersion
            ? `yt-dlp is up to date (${result.ytdlpVersion}).`
            : 'yt-dlp is up to date.',
        );
      }
    } catch (err) {
      void checkConnectivity(true);
      showToast(
        err instanceof Error ? err.message : 'Could not check for yt-dlp updates.',
        'error',
      );
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleDismissUpdatePrompt = () => {
    const version = engineStatus?.latestYtdlpVersion;
    setForcePromptVersion(null);
    if (!version) return;
    setDismissedUpdateVersion(version);
    try {
      localStorage.setItem(DISMISSED_UPDATE_KEY, version);
    } catch {
      // Ignore storage error
    }
  };

  const handleToggleAutoCheckUpdates = async (enabled: boolean) => {
    try {
      const status = await updateEnginePreferences({ autoCheckUpdates: enabled });
      setEngineStatus(status);
      showToast(
        enabled
          ? 'Automatic engine update checks enabled.'
          : 'Automatic engine update checks paused.',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save update preference.',
        'error',
      );
    }
  };

  const handleChangeAutoRetryAttempts = async (count: number) => {
    try {
      const status = await updateEnginePreferences({ autoRetryAttempts: count });
      setEngineStatus(status);
      showToast(
        count === 0
          ? 'Auto-retry turned off.'
          : `Auto-retry set to ${count} ${count === 1 ? 'attempt' : 'attempts'}.`,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save retry setting.',
        'error',
      );
    }
  };

  const handleToggleSpotdl = async (enabled: boolean) => {
    setSpotdlBusy(true);
    try {
      const status = await toggleSpotdlEngine(enabled);
      setEngineStatus(status);
      if (enabled) {
        showToast(
          status.spotdlReady
            ? `spotDL enabled (${status.spotdlVersion ? `v${status.spotdlVersion}` : 'Ready'}).`
            : 'spotDL enabled — checking PATH or downloading in background...',
        );
      } else {
        showToast('Spotify downloads (spotDL) turned off.');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update spotDL setting.',
        'error',
      );
    } finally {
      setSpotdlBusy(false);
    }
  };

  const handleInstallSpotdl = async () => {
    setSpotdlBusy(true);
    try {
      const status = await installSpotdlEngine();
      setEngineStatus(status);
      showToast('spotDL is ready to download Spotify links.');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Unable to set up spotDL automatically.',
        'error',
      );
    } finally {
      setSpotdlBusy(false);
    }
  };

  const handleUpdateSpotdl = async () => {
    if (isOffline) {
      showToast("You're offline. Reconnect to update spotDL.", 'error');
      return;
    }
    setSpotdlUpdating(true);
    try {
      const status = await updateSpotdlEngine();
      setEngineStatus(status);
      setForceSpotdlPromptVersion(null);
      if (status.latestSpotdlVersion) {
        try {
          localStorage.removeItem(DISMISSED_SPOTDL_UPDATE_KEY);
        } catch {
          // Ignore storage error
        }
        setDismissedSpotdlUpdateVersion(null);
      }
      showToast(
        status.spotdlVersion
          ? `spotDL updated to v${status.spotdlVersion}.`
          : 'spotDL updated to the latest version.',
      );
    } catch (err) {
      void checkConnectivity(true);
      showToast(
        err instanceof Error ? err.message : 'Unable to update spotDL.',
        'error',
      );
    } finally {
      setSpotdlUpdating(false);
    }
  };

  const handleCheckSpotdlUpdates = async () => {
    if (isOffline) {
      showToast("You're offline. Reconnect to check for updates.", 'error');
      return;
    }
    setSpotdlCheckingUpdates(true);
    try {
      const result = await checkSpotdlEngineUpdates();
      setEngineStatus(result);
      if (result.checkError) {
        void checkConnectivity(true);
        showToast(result.checkError, 'error');
      } else if (result.spotdlUpdateAvailable && result.latestSpotdlVersion) {
        setForceSpotdlPromptVersion(result.latestSpotdlVersion);
        showToast(`spotDL v${result.latestSpotdlVersion} is available.`);
      } else {
        showToast(
          result.spotdlVersion
            ? `spotDL is up to date (v${result.spotdlVersion}).`
            : 'spotDL is up to date.',
        );
      }
    } catch (err) {
      void checkConnectivity(true);
      showToast(
        err instanceof Error ? err.message : 'Could not check for spotDL updates.',
        'error',
      );
    } finally {
      setSpotdlCheckingUpdates(false);
    }
  };

  const handleDismissSpotdlUpdatePrompt = () => {
    const version = engineStatus?.latestSpotdlVersion;
    setForceSpotdlPromptVersion(null);
    if (!version) return;
    setDismissedSpotdlUpdateVersion(version);
    try {
      localStorage.setItem(DISMISSED_SPOTDL_UPDATE_KEY, version);
    } catch {
      // Ignore storage error
    }
  };

  const handleSaveSpotifyCredentials = async (payload: {
    clientId?: string;
    clientSecret?: string;
    clear?: boolean;
  }) => {
    try {
      const status = await saveSpotifyCredentials(payload);
      setEngineStatus(status);
      showToast(
        payload.clear
          ? 'Spotify API credentials cleared.'
          : 'Spotify API credentials saved locally.',
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Unable to save Spotify API credentials.',
        'error',
      );
    }
  };

  const showUpdatePrompt = Boolean(
    engineStatus?.ytdlpReady &&
      engineStatus.updateAvailable &&
      engineStatus.latestYtdlpVersion &&
      ((engineStatus.autoCheckUpdates &&
        dismissedUpdateVersion !== engineStatus.latestYtdlpVersion) ||
        forcePromptVersion === engineStatus.latestYtdlpVersion),
  );

  const showSpotdlUpdatePrompt = Boolean(
    engineStatus?.spotdlEnabled &&
      engineStatus.spotdlReady &&
      engineStatus.spotdlUpdateAvailable &&
      engineStatus.latestSpotdlVersion &&
      ((engineStatus.autoCheckUpdates &&
        dismissedSpotdlUpdateVersion !== engineStatus.latestSpotdlVersion) ||
        forceSpotdlPromptVersion === engineStatus.latestSpotdlVersion),
  );

  const [folderExplorerTarget, setFolderExplorerTarget] = useState<
    'download' | 'preset' | null
  >(null);
  const [stoppingAll, setStoppingAll] = useState(false);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const inspectRunIdRef = useRef(0);

  const [quitModalState, setQuitModalState] = useState<{
    open: boolean;
    summary: ActiveOperationsSummary | null;
    isPreviewTest: boolean;
    stopping: boolean;
  }>({
    open: false,
    summary: null,
    isPreviewTest: false,
    stopping: false,
  });

  useEffect(() => {
    const bridge = window.mediaforgeDesktop;
    if (!bridge?.isDesktop || !bridge.onConfirmQuitRequest) return;
    return bridge.onConfirmQuitRequest((summary) => {
      setQuitModalState({
        open: true,
        summary,
        isPreviewTest: false,
        stopping: false,
      });
    });
  }, []);

  useEffect(() => {
    if (window.mediaforgeDesktop?.isDesktop) return;
    const hasActiveOps = activeJobCount > 0 || inspecting;
    if (!hasActiveOps) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeJobCount, inspecting]);

  const handleOpenPreviewQuitPrompt = useCallback(async () => {
    let summary: ActiveOperationsSummary;
    try {
      summary = await fetchActiveOperations();
    } catch {
      summary = {
        activeDownloads: jobs.filter(
          (j) => j.status === 'downloading' || j.status === 'merging',
        ).length,
        queuedDownloads: jobs.filter((j) => j.status === 'queued').length,
        activeFetches: inspecting ? 1 : 0,
        total: activeJobCount + (inspecting ? 1 : 0),
      };
    }
    setQuitModalState({
      open: true,
      summary,
      isPreviewTest: true,
      stopping: false,
    });
  }, [jobs, inspecting, activeJobCount]);

  const handleCancelQuitModal = useCallback(() => {
    const wasPreview = quitModalState.isPreviewTest;
    setQuitModalState((prev) => ({ ...prev, open: false, stopping: false }));
    if (!wasPreview) {
      void window.mediaforgeDesktop?.respondQuitConfirm?.(false);
    }
  }, [quitModalState.isPreviewTest]);

  const handleConfirmQuitModal = useCallback(async () => {
    const wasPreview = quitModalState.isPreviewTest;
    setQuitModalState((prev) => ({ ...prev, stopping: true }));
    if (!wasPreview && window.mediaforgeDesktop?.respondQuitConfirm) {
      await window.mediaforgeDesktop.respondQuitConfirm(true);
      return;
    }
    try {
      const result = await shutdownAllOperations(false);
      setQuitModalState({
        open: false,
        summary: null,
        isPreviewTest: false,
        stopping: false,
      });
      const totalStopped = result.stoppedDownloads + result.stoppedFetches;
      showToast(
        totalStopped > 0
          ? `Stopped ${result.stoppedDownloads} download${result.stoppedDownloads === 1 ? '' : 's'} and ${result.stoppedFetches} fetch${result.stoppedFetches === 1 ? '' : 'es'}.`
          : 'No active operations to stop — cleanup completed.',
      );
    } catch (err) {
      setQuitModalState((prev) => ({ ...prev, stopping: false }));
      showToast(
        err instanceof Error ? err.message : 'Unable to stop active operations.',
        'error',
      );
    }
  }, [quitModalState.isPreviewTest, showToast]);

  const handleCancelInspect = useCallback(async () => {
    inspectRunIdRef.current += 1;
    inspectAbortRef.current?.abort();
    inspectAbortRef.current = null;
    setInspecting(false);
    setInspectProgress(null);
    setInspectError(null);
    try {
      await stopAllFetches();
      showToast('Stopped link fetch.');
    } catch {
      showToast('Link fetch canceled.');
    }
  }, [showToast]);

  const handleForceStopAll = useCallback(async () => {
    if (stoppingAll) return;
    setStoppingAll(true);
    inspectRunIdRef.current += 1;
    inspectAbortRef.current?.abort();
    inspectAbortRef.current = null;
    setInspecting(false);
    setInspectProgress(null);
    try {
      const result = await stopAllOperations();
      const total = result.stoppedDownloads + result.stoppedFetches;
      showToast(
        total > 0
          ? `Force-stopped ${result.stoppedDownloads} download${result.stoppedDownloads === 1 ? '' : 's'} and ${result.stoppedFetches} fetch${result.stoppedFetches === 1 ? '' : 'es'}.`
          : 'No running operations found — all clear.',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to stop active operations.',
        'error',
      );
    } finally {
      setStoppingAll(false);
    }
  }, [stoppingAll, showToast]);

  const applyChosenFolder = async (
    folderPath: string,
    target: 'download' | 'preset',
  ): Promise<boolean> => {
    try {
      const persist = target === 'download';
      const res = await updateSaveFolder(folderPath, persist);
      const resolvedDir = res.activeDownloadDir;
      if (target === 'download') {
        setEngineStatus((prev) =>
          prev ? { ...prev, activeDownloadDir: resolvedDir } : prev,
        );
        setDraftSettings((prev) => ({ ...prev, saveDir: resolvedDir }));
      } else {
        handleUpdateSettingsOrEditingPreset((prev) => ({
          ...prev,
          saveDir: resolvedDir,
        }));
      }
      showToast('Save folder updated.');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update save folder.',
        'error',
      );
      return false;
    }
  };

  const handleChooseSaveFolder = async (target: 'download' | 'preset') => {
    if (window.mediaforgeDesktop?.selectFolder) {
      const selected = await window.mediaforgeDesktop.selectFolder();
      if (!selected) return;
      await applyChosenFolder(selected, target);
      return;
    }

    try {
      const res = await browseSaveFolder(target === 'download');
      if (res.supported) {
        if (res.canceled) return;
        if (res.activeDownloadDir) {
          if (target === 'download') {
            setEngineStatus((prev) =>
              prev ? { ...prev, activeDownloadDir: res.activeDownloadDir! } : prev,
            );
            setDraftSettings((prev) => ({
              ...prev,
              saveDir: res.activeDownloadDir!,
            }));
          } else {
            handleUpdateSettingsOrEditingPreset((prev) => ({
              ...prev,
              saveDir: res.activeDownloadDir!,
            }));
          }
          showToast('Save folder updated.');
        }
        return;
      }
      setFolderExplorerTarget(target);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to browse folders.',
        'error',
      );
      setFolderExplorerTarget(target);
    }
  };

  const handleApplyPreset = (preset: PresetProfile) => {
    setActivePresetId(preset.id);
    setDraftSettings(cloneSettings(preset.settings));
    showToast(`Preset loaded: ${preset.name}`);
  };

  const handleSelectPresetById = (presetId: string) => {
    if (presetId === CUSTOM_PRESET_ID) {
      setActivePresetId(CUSTOM_PRESET_ID);
      try {
        const raw = localStorage.getItem(CUSTOM_MANUAL_SETTINGS_KEY);
        if (raw) {
          setDraftSettings(mergeWithDefaultSettings(JSON.parse(raw)));
        }
      } catch {
        // Keep current draftSettings
      }
      showToast('Live Configuration selected.');
      return;
    }

    const found = allPresets.find((p) => p.id === presetId);
    if (found) {
      handleApplyPreset(found);
    }
  };

  const handleResetDraftToPreset = () => {
    if (activePresetId === CUSTOM_PRESET_ID) return;
    setDraftSettings(cloneSettings(activePreset.settings));
    showToast(`Reset to "${activePreset.name}"`);
  };

  const handleCreatePreset = () => {
    const existingNames = new Set(allPresets.map((p) => p.name.toLowerCase()));
    let candidateName = 'New Preset';
    let suffix = 2;
    while (existingNames.has(candidateName.toLowerCase())) {
      candidateName = `New Preset ${suffix}`;
      suffix += 1;
    }

    const palette = [
      '#007AFF',
      '#5856D6',
      '#9333EA',
      '#EC4899',
      '#10B981',
      '#F59E0B',
      '#0EA5E9',
    ];
    const iconColor = palette[customPresets.length % palette.length];

    const created: PresetProfile = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: candidateName,
      description: 'Custom download preset',
      icon: 'clapperboard',
      iconColor,
      isBuiltIn: false,
      settings: cloneSettings(DEFAULT_SETTINGS),
    };

    const next = [...customPresets, created];
    setCustomPresets(next);
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    setPresetsMenuOpen(true);
    openPresetsSection(created.id);
    showToast(`Created "${created.name}"`);
  };

  const handleDuplicatePreset = (presetId: string) => {
    const source = allPresets.find((p) => p.id === presetId);
    if (!source) return;

    const existingNames = new Set(allPresets.map((p) => p.name.toLowerCase()));
    let candidateName = `${source.name} Copy`;
    let suffix = 2;
    while (existingNames.has(candidateName.toLowerCase())) {
      candidateName = `${source.name} Copy ${suffix}`;
      suffix += 1;
    }

    const created: PresetProfile = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: candidateName,
      description: source.description,
      icon: source.icon,
      iconColor: source.iconColor,
      isBuiltIn: false,
      settings: cloneSettings(source.settings),
    };

    const next = [...customPresets, created];
    setCustomPresets(next);
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    setPresetsMenuOpen(true);
    setEditingPresetId(created.id);
    setActiveSection('presets');
    showToast(`Duplicated "${source.name}"`);
  };

  const handleDeletePreset = (presetId: string) => {
    const isBuiltIn = builtInPresets.some((p) => p.id === presetId);
    let nextBuiltIns = builtInPresets;
    let nextCustom = customPresets;

    if (isBuiltIn) {
      nextBuiltIns = builtInPresets.filter((p) => p.id !== presetId);
      setBuiltInPresets(nextBuiltIns);
      saveBuiltInPresetOverrides(nextBuiltIns);
      try {
        const hidden = new Set(loadHiddenBuiltInIds());
        hidden.add(presetId);
        localStorage.setItem(
          HIDDEN_BUILT_IN_PRESETS_KEY,
          JSON.stringify(Array.from(hidden)),
        );
      } catch {
        // Ignore storage errors
      }
    } else {
      nextCustom = customPresets.filter((p) => p.id !== presetId);
      setCustomPresets(nextCustom);
      try {
        localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(nextCustom));
      } catch {
        // Ignore storage errors
      }
    }

    const remaining = [...nextBuiltIns, ...nextCustom];
    if (editingPresetId === presetId) {
      setEditingPresetId(remaining[0]?.id ?? null);
    }
    if (activePresetId === presetId) {
      if (remaining[0]) {
        setActivePresetId(remaining[0].id);
        setDraftSettings(cloneSettings(remaining[0].settings));
      } else {
        setActivePresetId(CUSTOM_PRESET_ID);
      }
    }
    showToast('Preset deleted.');
  };

  const handleRestoreDefaultPreset = (presetId: string) => {
    const factory = BUILT_IN_PRESETS.find((b) => b.id === presetId);
    if (!factory) return;
    const restored: PresetProfile = {
      ...factory,
      settings: cloneSettings(factory.settings),
    };
    const nextBuiltIns = builtInPresets.map((p) =>
      p.id === presetId ? restored : p,
    );
    setBuiltInPresets(nextBuiltIns);
    saveBuiltInPresetOverrides(nextBuiltIns);
    if (activePresetId === presetId) {
      setDraftSettings(cloneSettings(restored.settings));
    }
    showToast(`Restored "${factory.name}" to defaults.`);
  };

  const handleUpdateSettingsOrEditingPreset = (
    updater: (prev: DownloadSettings) => DownloadSettings,
  ) => {
    if (editingPresetId) {
      let updatedSettings: DownloadSettings | null = null;
      const isBuiltIn = builtInPresets.some((p) => p.id === editingPresetId);
      if (isBuiltIn) {
        const nextBuiltIns = builtInPresets.map((p) => {
          if (p.id !== editingPresetId) return p;
          updatedSettings = updater(p.settings);
          return { ...p, settings: updatedSettings };
        });
        setBuiltInPresets(nextBuiltIns);
        saveBuiltInPresetOverrides(nextBuiltIns);
      } else {
        const nextPresets = customPresets.map((p) => {
          if (p.id !== editingPresetId) return p;
          updatedSettings = updater(p.settings);
          return { ...p, settings: updatedSettings };
        });
        setCustomPresets(nextPresets);
        localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(nextPresets));
      }

      if (updatedSettings && editingPresetId === activePresetId && !isPresetModified) {
        setDraftSettings(cloneSettings(updatedSettings));
      }
      return;
    }

    setDraftSettings(updater);
  };

  const handleUpdateEditingPresetMeta = (patch: {
    name?: string;
    icon?: PresetIconId;
    iconColor?: string;
  }) => {
    if (!editingPresetId) return;
    const isBuiltIn = builtInPresets.some((p) => p.id === editingPresetId);
    if (isBuiltIn) {
      const nextBuiltIns = builtInPresets.map((p) =>
        p.id === editingPresetId ? { ...p, ...patch } : p,
      );
      setBuiltInPresets(nextBuiltIns);
      saveBuiltInPresetOverrides(nextBuiltIns);
      return;
    }

    const nextPresets = customPresets.map((p) =>
      p.id === editingPresetId ? { ...p, ...patch } : p,
    );
    setCustomPresets(nextPresets);
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(nextPresets));
  };

  const openPresetsSection = (explicitPresetId?: string | null) => {
    if (explicitPresetId !== undefined) {
      setEditingPresetId(explicitPresetId);
    } else {
      setEditingPresetId(
        activePresetId !== CUSTOM_PRESET_ID ? activePresetId : null,
      );
    }
    if (isSmallViewport) {
      setMobileSettingsTab('presets');
      setActiveSection('settings');
    } else {
      setActiveSection('presets');
    }
  };

  const isPurePlaylistLink = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      const hasSingleVideo =
        parsed.searchParams.has('v') ||
        parsed.hostname.toLowerCase().includes('youtu.be');
      const pathLower = parsed.pathname.toLowerCase();
      const hasPlaylistPath =
        pathLower.includes('/playlist') ||
        pathLower.includes('/playlists/') ||
        pathLower.includes('/sets/') ||
        pathLower.includes('/album/');
      const hasListParam =
        parsed.searchParams.has('list') || parsed.searchParams.has('playlist');
      return hasPlaylistPath || (hasListParam && !hasSingleVideo);
    } catch {
      return false;
    }
  };

  const parsePlaylistRangeIndices = (
    rawItems: string,
    availableIndices: number[],
  ): number[] => {
    const allowed = new Set(availableIndices);
    const chosen = new Set<number>();
    const parts = rawItems
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const part of parts) {
      const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = Number.parseInt(rangeMatch[1], 10);
        const end = Number.parseInt(rangeMatch[2], 10);
        const low = Math.min(start, end);
        const high = Math.max(start, end);
        for (const idx of availableIndices) {
          if (idx >= low && idx <= high) chosen.add(idx);
        }
      } else if (/^\d+$/.test(part)) {
        const num = Number.parseInt(part, 10);
        if (allowed.has(num)) chosen.add(num);
      }
    }
    return availableIndices.filter((idx) => chosen.has(idx));
  };

  const formatPlaylistRangeIndices = (
    indices: number[],
    allIndices: number[],
  ): string => {
    const selectedSet = new Set(indices);
    const ordered = allIndices.filter((idx) => selectedSet.has(idx));
    if (ordered.length === 0) return '';

    const ranges: string[] = [];
    let start = ordered[0];
    let prev = ordered[0];

    for (let i = 1; i < ordered.length; i += 1) {
      const curr = ordered[i];
      if (curr === prev + 1) {
        prev = curr;
      } else {
        ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = curr;
        prev = curr;
      }
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    return ranges.join(',');
  };

  const buildInitialPlaylistSelection = (
    itemsList: FetchedMediaItem[],
    playlistPref: DownloadSettings['playlist'],
  ): {
    selection: Record<string, number[]>;
    nextMode: DownloadSettings['playlist']['mode'] | null;
  } => {
    const selection: Record<string, number[]> = {};
    let nextMode: DownloadSettings['playlist']['mode'] | null = null;

    for (const item of itemsList) {
      const entries = item.playlistEntries;
      if (!entries || entries.length === 0) continue;
      const allIndices = entries.map((e) => e.index);

      if (playlistPref.mode === 'all') {
        selection[item.sourceUrl] = allIndices;
      } else if (playlistPref.mode === 'range') {
        const parsed = parsePlaylistRangeIndices(playlistPref.items, allIndices);
        selection[item.sourceUrl] = parsed.length > 0 ? parsed : allIndices;
      } else if (isPurePlaylistLink(item.sourceUrl)) {
        selection[item.sourceUrl] = allIndices;
        if (itemsList.length === 1) {
          nextMode = 'all';
        }
      } else {
        const matched = entries.find((e) => e.id === item.id);
        selection[item.sourceUrl] = [matched ? matched.index : entries[0].index];
      }
    }

    return { selection, nextMode };
  };

  const handleTogglePlaylistEntry = (sourceUrl: string, entryIndex: number) => {
    const targetItem = fetchedItems.find((i) => i.sourceUrl === sourceUrl);
    const allIndices = targetItem?.playlistEntries?.map((e) => e.index) ?? [];
    const current = selectedPlaylistEntries[sourceUrl] ?? [];
    const exists = current.includes(entryIndex);
    const nextSet = new Set(current);
    if (exists) {
      nextSet.delete(entryIndex);
    } else {
      nextSet.add(entryIndex);
    }
    const nextOrdered = allIndices.filter((idx) => nextSet.has(idx));

    setSelectedPlaylistEntries((prev) => ({
      ...prev,
      [sourceUrl]: nextOrdered,
    }));

    if (fetchedItems.length === 1 || fetchedItems.filter((i) => (i.playlistEntries?.length ?? 0) > 0).length === 1) {
      setDraftSettings((prev) => {
        if (allIndices.length > 0 && nextOrdered.length === allIndices.length) {
          return { ...prev, playlist: { ...prev.playlist, mode: 'all', items: '' } };
        }
        return {
          ...prev,
          playlist: {
            ...prev.playlist,
            mode: 'range',
            items: formatPlaylistRangeIndices(nextOrdered, allIndices),
          },
        };
      });
    }
  };

  const handleSelectAllPlaylistEntries = (sourceUrl: string) => {
    const targetItem = fetchedItems.find((i) => i.sourceUrl === sourceUrl);
    const allIndices = targetItem?.playlistEntries?.map((e) => e.index) ?? [];
    setSelectedPlaylistEntries((prev) => ({
      ...prev,
      [sourceUrl]: allIndices,
    }));
    if (fetchedItems.length === 1 || fetchedItems.filter((i) => (i.playlistEntries?.length ?? 0) > 0).length === 1) {
      setDraftSettings((prev) => ({
        ...prev,
        playlist: { ...prev.playlist, mode: 'all', items: '' },
      }));
    }
  };

  const handleClearPlaylistEntries = (sourceUrl: string) => {
    setSelectedPlaylistEntries((prev) => ({
      ...prev,
      [sourceUrl]: [],
    }));
    if (fetchedItems.length === 1 || fetchedItems.filter((i) => (i.playlistEntries?.length ?? 0) > 0).length === 1) {
      setDraftSettings((prev) => ({
        ...prev,
        playlist: { ...prev.playlist, mode: 'range', items: '' },
      }));
    }
  };

  const handleUpdateDraftSettingsWithPlaylistSync = (
    updater: (prev: DownloadSettings) => DownloadSettings,
  ) => {
    setDraftSettings((prev) => {
      const next = updater(prev);
      const playlistChanged =
        next.playlist.mode !== prev.playlist.mode ||
        next.playlist.items !== prev.playlist.items;

      if (playlistChanged && fetchedItems.length > 0) {
        setSelectedPlaylistEntries((prevSel) => {
          const updatedSel = { ...prevSel };
          for (const item of fetchedItems) {
            const entries = item.playlistEntries;
            if (!entries || entries.length === 0) continue;
            const allIndices = entries.map((e) => e.index);

            if (next.playlist.mode === 'all') {
              updatedSel[item.sourceUrl] = allIndices;
            } else if (next.playlist.mode === 'single') {
              const matched = entries.find((e) => e.id === item.id);
              updatedSel[item.sourceUrl] = [matched ? matched.index : entries[0].index];
            } else if (next.playlist.mode === 'range') {
              updatedSel[item.sourceUrl] = parsePlaylistRangeIndices(
                next.playlist.items,
                allIndices,
              );
            }
          }
          return updatedSel;
        });
      }

      return next;
    });
  };

  const handleInspect = async () => {
    if (isOffline) {
      const nowOnline = await checkConnectivity(true);
      if (!nowOnline && !hasCustomProxy) {
        setInspectError(
          "You're offline. Reconnect to fetch links and download media.",
        );
        showToast(
          "You're offline. Reconnect to download media.",
          'error',
        );
        return;
      }
    }

    const parsed = parseBatchLinks(urlInput);
    const links =
      parsed.validLinks.length > 0
        ? parsed.validLinks.slice(0, 100)
        : (() => {
            const raw = urlInput.trim();
            if (!raw || /[\r\n\s]/.test(raw)) return [];
            return [isValidMediaLink(raw) ?? raw];
          })();

    if (links.length === 0) {
      showToast(
        urlInput.trim()
          ? 'Paste at least one valid http:// or https:// link.'
          : 'Paste a valid media link first.',
        'error',
      );
      return;
    }

    const runId = inspectRunIdRef.current + 1;
    inspectRunIdRef.current = runId;
    inspectAbortRef.current?.abort();
    const controller = new AbortController();
    inspectAbortRef.current = controller;

    setInspecting(true);
    setInspectError(null);
    setInspectProgress(links.length > 1 ? { done: 0, total: links.length } : null);

    if (links.length === 1) {
      const targetUrl = links[0];
      try {
        const data = await inspectMediaUrl(
          targetUrl,
          hasCustomProxy,
          controller.signal,
        );
        if (inspectRunIdRef.current !== runId) return;
        const list = [{ ...data, sourceUrl: targetUrl }];
        setFetchedItems(list);
        const init = buildInitialPlaylistSelection(list, draftSettings.playlist);
        setSelectedPlaylistEntries(init.selection);
        if (init.nextMode) {
          const modeToSet = init.nextMode;
          setDraftSettings((prev) => ({
            ...prev,
            playlist: { ...prev.playlist, mode: modeToSet, items: '' },
          }));
        }
      } catch (err) {
        if (
          inspectRunIdRef.current !== runId ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setFetchedItems([]);
        setSelectedPlaylistEntries({});
        if (err instanceof ApiError && err.code === 'OFFLINE') {
          setServerOnline(false);
        } else {
          void checkConnectivity(true);
        }
        setInspectError(
          err instanceof Error
            ? err.message
            : 'Could not read details from that link.',
        );
      } finally {
        if (inspectRunIdRef.current === runId) {
          inspectAbortRef.current = null;
          setInspecting(false);
          setInspectProgress(null);
        }
      }
      return;
    }

    const results: FetchedMediaItem[] = new Array(links.length);
    let cursor = 0;
    let doneCount = 0;
    const workerCount = Math.min(4, links.length);

    const runWorker = async () => {
      while (true) {
        if (inspectRunIdRef.current !== runId) break;
        const index = cursor;
        cursor += 1;
        if (index >= links.length) break;
        const link = links[index];
        try {
          const data = await inspectMediaUrl(
            link,
            hasCustomProxy,
            controller.signal,
          );
          if (inspectRunIdRef.current !== runId) break;
          results[index] = { ...data, sourceUrl: link };
        } catch (err) {
          if (
            inspectRunIdRef.current !== runId ||
            (err instanceof DOMException && err.name === 'AbortError')
          ) {
            break;
          }
          if (err instanceof ApiError && err.code === 'OFFLINE') {
            setServerOnline(false);
          }
          let host = 'Media Link';
          try {
            host = new URL(link).hostname.replace(/^www\./, '');
          } catch {
            // Ignore URL parse error
          }
          results[index] = {
            id: `fallback-${index}-${Date.now()}`,
            title: link,
            author: host,
            durationSeconds: null,
            thumbnail: null,
            webpageUrl: link,
            extractor: host,
            isPlaylist: false,
            playlistCount: null,
            chapters: [],
            subtitles: [],
            formats: [],
            sourceUrl: link,
            inspectFailed: true,
          };
        } finally {
          if (inspectRunIdRef.current === runId) {
            doneCount += 1;
            setInspectProgress({ done: doneCount, total: links.length });
          }
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      if (inspectRunIdRef.current !== runId) return;
      setFetchedItems(results);
      const init = buildInitialPlaylistSelection(results, draftSettings.playlist);
      setSelectedPlaylistEntries(init.selection);
    } finally {
      if (inspectRunIdRef.current === runId) {
        inspectAbortRef.current = null;
        setInspecting(false);
        setInspectProgress(null);
      }
    }
  };

  const handleRemoveFetchedItem = (sourceUrl: string) => {
    setFetchedItems((prev) => prev.filter((item) => item.sourceUrl !== sourceUrl));
    setSelectedPlaylistEntries((prev) => {
      const next = { ...prev };
      delete next[sourceUrl];
      return next;
    });
    const remaining = parseBatchLinks(urlInput).validLinks.filter(
      (link) => link !== sourceUrl,
    );
    setUrlInput(remaining.join('\n'));
  };

  const handleStartDownload = async () => {
    if (isOffline) {
      const nowOnline = await checkConnectivity(true);
      if (!nowOnline && !hasCustomProxy) {
        showToast(
          "You're offline. Reconnect to download media.",
          'error',
        );
        return;
      }
    }

    type EnqueueItem = {
      url: string;
      title?: string;
      author?: string;
      thumbnail?: string | null;
    };
    const expandedSingleItems: EnqueueItem[] = [];
    const playlistRangeJobs: Array<{
      item: EnqueueItem;
      rangeItems: string;
    }> = [];

    if (fetchedItems.length > 0) {
      for (const item of fetchedItems) {
        const entries = item.playlistEntries;
        if (entries && entries.length > 0) {
          const selectedSet = new Set(selectedPlaylistEntries[item.sourceUrl] ?? []);
          const chosenEntries = entries.filter((e) => selectedSet.has(e.index));
          if (chosenEntries.length === 0) {
            continue;
          }
          const orderedEntries = draftSettings.playlist.reverse
            ? [...chosenEntries].reverse()
            : chosenEntries;
          const allHaveDistinctUrls = orderedEntries.every(
            (e) => Boolean(e.webpageUrl) && e.webpageUrl !== item.sourceUrl,
          );

          if (allHaveDistinctUrls) {
            for (const entry of orderedEntries) {
              expandedSingleItems.push({
                url: entry.webpageUrl,
                title: entry.title,
                author: entry.author,
                thumbnail: entry.thumbnail,
              });
            }
          } else {
            playlistRangeJobs.push({
              item: {
                url: item.sourceUrl || item.webpageUrl,
                title: item.title,
                author: item.author,
                thumbnail: item.thumbnail,
              },
              rangeItems: formatPlaylistRangeIndices(
                chosenEntries.map((e) => e.index),
                entries.map((e) => e.index),
              ),
            });
          }
        } else {
          expandedSingleItems.push({
            url: item.sourceUrl || item.webpageUrl,
            title: item.title,
            author: item.author,
            thumbnail: item.thumbnail,
          });
        }
      }
    } else {
      const parsed = parseBatchLinks(urlInput);
      if (parsed.validLinks.length > 0) {
        for (const url of parsed.validLinks.slice(0, 100)) {
          expandedSingleItems.push({ url });
        }
      } else {
        const raw = urlInput.trim();
        if (raw && !/[\r\n\s]/.test(raw)) {
          expandedSingleItems.push({ url: isValidMediaLink(raw) ?? raw });
        }
      }
    }

    const totalQueued = expandedSingleItems.length + playlistRangeJobs.length;
    if (totalQueued === 0) {
      const hasAnyPlaylist = fetchedItems.some(
        (i) => (i.playlistEntries?.length ?? 0) > 0,
      );
      showToast(
        hasAnyPlaylist
          ? 'Select at least one video from the playlist first.'
          : urlInput.trim()
            ? 'Paste at least one valid http:// or https:// link.'
            : 'Paste a valid media link first.',
        'error',
      );
      return;
    }

    setStartingDownload(true);
    try {
      const baseSettings: DownloadSettings = {
        ...draftSettings,
        network: {
          ...draftSettings.network,
          rateLimit: globalNetwork.rateLimit,
          concurrentFragments: globalNetwork.concurrentFragments,
          cookiesBrowser: globalNetwork.cookiesBrowser,
          proxyUrl: globalNetwork.proxyUrl,
        },
      };

      if (expandedSingleItems.length > 0) {
        const hasExpandedFromPlaylist = fetchedItems.some(
          (i) => (i.playlistEntries?.length ?? 0) > 0,
        );
        const singleSettings: DownloadSettings = hasExpandedFromPlaylist
          ? {
              ...baseSettings,
              playlist: {
                ...baseSettings.playlist,
                mode: 'single',
                items: '',
              },
            }
          : baseSettings;
        await enqueueDownloads(expandedSingleItems, singleSettings);
      }

      for (const pJob of playlistRangeJobs) {
        await enqueueDownloads([pJob.item], {
          ...baseSettings,
          playlist: {
            ...baseSettings.playlist,
            mode: 'range',
            items: pJob.rangeItems,
          },
        });
      }

      setUrlInput('');
      setFetchedItems([]);
      setSelectedPlaylistEntries({});
      setInspectError(null);
      setActiveSection('queue');
      showToast(
        totalQueued === 1
          ? 'Download started.'
          : `Added ${totalQueued} downloads to Queue.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OFFLINE') {
        setServerOnline(false);
      } else {
        void checkConnectivity(true);
      }
      showToast(
        err instanceof Error ? err.message : 'Could not start download.',
        'error',
      );
    } finally {
      setStartingDownload(false);
    }
  };

  const isElectronDesktop = Boolean(window.mediaforgeDesktop?.isDesktop);

  return (
    <div className="flex min-h-screen flex-row bg-[#EAECEF] text-[#1D1D1F] dark:bg-[#121214] dark:text-[#F5F5F7]">
      {isElectronDesktop && (
        <div
          aria-hidden="true"
          className="desktop-drag-region fixed inset-x-0 top-0 z-20 h-8"
        />
      )}
      <AppleSidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'presets') {
            setPresetsMenuOpen(true);
            openPresetsSection();
          } else {
            setEditingPresetId(null);
            setActiveSection(sec);
          }
        }}
        presetsMenuOpen={presetsMenuOpen}
        onTogglePresetsMenu={() => {
          if (activeSection !== 'presets') {
            setPresetsMenuOpen(true);
            openPresetsSection();
          } else {
            setPresetsMenuOpen((prev) => !prev);
          }
        }}
        presets={allPresets}
        activePresetId={activePreset.id}
        editingPresetId={editingPresetId}
        onSelectPresetToEdit={(presetId) => {
          openPresetsSection(presetId);
        }}
        onCreatePreset={handleCreatePreset}
        onDuplicatePreset={handleDuplicatePreset}
        onDeletePreset={handleDeletePreset}
        activeJobCount={activeJobCount}
        engineStatus={engineStatus}
        installingEngine={installingEngine}
        updatingEngine={updatingEngine}
        onInstallEngine={() => void handleInstallEngine()}
        onUpdateEngine={() => void handleUpdateEngine()}
        spotdlUpdating={spotdlUpdating}
        onUpdateSpotdl={() => void handleUpdateSpotdl()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="relative mx-auto w-full max-w-[820px] flex-1 px-2.5 pt-2.5 pb-24 md:px-6 md:pt-11 md:pb-6">
          {/* Lightweight Non-Sticky Mobile Header */}
          <div className="mb-3 flex items-center justify-between px-0.5 md:hidden">
            <h1 className="font-display truncate text-base font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              {activeSection === 'download'
                ? 'Downloads'
                : activeSection === 'queue'
                  ? 'Queue'
                  : 'Settings'}
            </h1>
            <span className="shrink-0 text-[11px] font-medium text-[#8E8E93] dark:text-[#98989D]">
              yt-dlp GUI
            </span>
          </div>

          {isOffline && (
            <div
              role="alert"
              aria-label="No internet connection"
              className="mb-3.5 flex flex-col gap-2.5 rounded-xl border border-[#FF9500]/35 bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.05)] sm:mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:rounded-2xl sm:p-4 dark:border-[#FF9F0A]/35 dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]"
            >
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <SquircleIcon icon={WifiOff} color="#FF9500" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1D1D1F] sm:text-[13px] dark:text-[#F5F5F7]">
                    No Internet Connection
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                    You're offline. Reconnect to the internet to fetch links and download media.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end shrink-0">
                <button
                  type="button"
                  disabled={checkingConnectivity}
                  onClick={() => void checkConnectivity(true, true)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:opacity-60 sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap"
                >
                  {checkingConnectivity ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Check Again</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
          {showUpdatePrompt && engineStatus && (
            <div
              role="region"
              aria-label="yt-dlp update available"
              className="mb-3.5 flex flex-col gap-2.5 rounded-xl border border-[#007AFF]/25 bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.05)] sm:mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:rounded-2xl sm:p-4 dark:border-[#0A84FF]/35 dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]"
            >
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <SquircleIcon icon={ArrowUpCircle} color="#007AFF" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1D1D1F] sm:text-[13px] dark:text-[#F5F5F7]">
                    yt-dlp Update Available ({engineStatus.latestYtdlpVersion})
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                    A new version of yt-dlp was released (you have {engineStatus.ytdlpVersion}). Would you like to update now?
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={updatingEngine || engineStatus.updating}
                  onClick={handleDismissUpdatePrompt}
                  className="inline-flex h-7 items-center rounded-lg px-2.5 text-[11px] font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] disabled:opacity-50 sm:h-8 sm:px-3 sm:text-xs dark:text-[#98989D] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                >
                  Not Now
                </button>
                <button
                  type="button"
                  disabled={updatingEngine || engineStatus.updating}
                  onClick={() => void handleUpdateEngine()}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#0066D6] disabled:opacity-60 sm:h-8 sm:px-3.5 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap"
                >
                  {updatingEngine || engineStatus.updating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Update Now</span>
                  )}
                </button>
              </div>
            </div>
          )}
          {showSpotdlUpdatePrompt && engineStatus && (
            <div
              role="region"
              aria-label="spotDL update available"
              className="mb-3.5 flex flex-col gap-2.5 rounded-xl border border-[#1DB954]/30 bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.05)] sm:mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:rounded-2xl sm:p-4 dark:border-[#1DB954]/35 dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]"
            >
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <SquircleIcon icon={ArrowUpCircle} color="#1DB954" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1D1D1F] sm:text-[13px] dark:text-[#F5F5F7]">
                    spotDL Update Available (v{engineStatus.latestSpotdlVersion})
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                    A new version of spotDL was released (you have v{engineStatus.spotdlVersion}). Would you like to update now?
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={spotdlUpdating || engineStatus.spotdlUpdating}
                  onClick={handleDismissSpotdlUpdatePrompt}
                  className="inline-flex h-7 items-center rounded-lg px-2.5 text-[11px] font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] disabled:opacity-50 sm:h-8 sm:px-3 sm:text-xs dark:text-[#98989D] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                >
                  Not Now
                </button>
                <button
                  type="button"
                  disabled={spotdlUpdating || engineStatus.spotdlUpdating}
                  onClick={() => void handleUpdateSpotdl()}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#1DB954] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#189E47] disabled:opacity-60 sm:h-8 sm:px-3.5 sm:text-xs whitespace-nowrap"
                >
                  {spotdlUpdating || engineStatus.spotdlUpdating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Update Now</span>
                  )}
                </button>
              </div>
            </div>
          )}
          {activeSection === 'download' && (
            <DownloadHomeView
              urlInput={urlInput}
              onUrlInputChange={(val) => {
                setUrlInput(val);
                if (fetchedItems.length > 0) {
                  const parsed = parseBatchLinks(val);
                  const singleNormalized =
                    parsed.validLinks.length === 1
                      ? parsed.validLinks[0]
                      : isValidMediaLink(val.trim()) ?? val.trim();
                  const stillMatchesSingle =
                    fetchedItems.length === 1 &&
                    parsed.validLinks.length <= 1 &&
                    (fetchedItems[0]?.sourceUrl === singleNormalized ||
                      fetchedItems[0]?.webpageUrl === singleNormalized);
                  if (!stillMatchesSingle) {
                    setFetchedItems([]);
                  }
                }
                if (inspectError) setInspectError(null);
              }}
              urlInputRef={urlInputRef}
              presets={allPresets}
              activePreset={activePreset}
              isPresetModified={isPresetModified}
              draftSettings={draftSettings}
              onSelectPreset={handleSelectPresetById}
              onResetToPreset={handleResetDraftToPreset}
              onUpdateDraftSettings={handleUpdateDraftSettingsWithPlaylistSync}
              fetchedItems={fetchedItems}
              selectedPlaylistEntries={selectedPlaylistEntries}
              onTogglePlaylistEntry={handleTogglePlaylistEntry}
              onSelectAllPlaylistEntries={handleSelectAllPlaylistEntries}
              onClearPlaylistEntries={handleClearPlaylistEntries}
              onRemoveFetchedItem={handleRemoveFetchedItem}
              inspecting={inspecting}
              inspectProgress={inspectProgress}
              inspectError={inspectError}
              onInspect={() => void handleInspect()}
              onCancelInspect={() => void handleCancelInspect()}
              onStartDownload={() => void handleStartDownload()}
              startingDownload={startingDownload}
              engineStatus={engineStatus}
              installingEngine={installingEngine}
              onInstallEngine={() => void handleInstallEngine()}
              onPickSaveFolder={() => void handleChooseSaveFolder('download')}
              isOffline={isOffline}
            />
          )}

          {activeSection === 'presets' && (
            <PresetsView
              settings={editingPreset ? editingPreset.settings : draftSettings}
              onUpdateSettings={handleUpdateSettingsOrEditingPreset}
              activePresetId={activePreset.id}
              activePresetName={activePreset.name}
              isPresetModified={isPresetModified}
              presets={allPresets}
              editingPreset={editingPreset}
              editingPresetId={editingPresetId}
              isEditingBuiltInModified={isEditingBuiltInModified}
              sidebarCollapsed={isSmallViewport}
              onSelectPresetToEdit={(presetId) => openPresetsSection(presetId)}
              onCreatePreset={handleCreatePreset}
              onDuplicatePreset={handleDuplicatePreset}
              onResetCustomSettings={handleResetDraftToPreset}
              onRestoreDefaultPreset={handleRestoreDefaultPreset}
              onUpdateEditingPresetMeta={handleUpdateEditingPresetMeta}
              onDeleteEditingPreset={handleDeletePreset}
              defaultDownloadDir={
                engineStatus?.activeDownloadDir || engineStatus?.defaultDownloadDir
              }
              onPickSaveFolder={() => void handleChooseSaveFolder('preset')}
              spotdlEnabled={Boolean(engineStatus?.spotdlEnabled)}
            />
          )}

          {activeSection === 'queue' && (
            <AppleQueueView
              jobs={jobs}
              isOffline={isOffline}
              onCancelJob={(id) => void cancelDownloadJob(id)}
              onRetryJob={(id) => {
                if (isOffline) {
                  showToast(
                    "You're offline. Reconnect to retry downloads.",
                    'error',
                  );
                  return;
                }
                void retryDownloadJob(id);
              }}
              onRetryFailed={() => {
                if (isOffline) {
                  showToast(
                    "You're offline. Reconnect to retry downloads.",
                    'error',
                  );
                  return;
                }
                const failedIds = jobs
                  .filter((j) => j.status === 'failed' || j.status === 'canceled')
                  .map((j) => j.id);
                void Promise.all(failedIds.map((id) => retryDownloadJob(id)));
              }}
              onRemoveJob={(id) => void removeDownloadJob(id)}
              onClearFinished={() => void clearFinishedDownloadJobs()}
              onStopAll={() => void handleForceStopAll()}
              stoppingAll={stoppingAll}
              onGoToDownload={() => setActiveSection('download')}
            />
          )}

          {(activeSection === 'settings' ||
            (isSmallViewport && activeSection === 'presets')) && (
            <SettingsView
              networkSettings={globalNetwork}
              onUpdateNetworkSettings={setGlobalNetwork}
              engineStatus={engineStatus}
              engineLoading={engineLoading}
              installingEngine={installingEngine}
              updatingEngine={updatingEngine}
              checkingUpdates={checkingUpdates}
              onInstallEngine={() => void handleInstallEngine()}
              onUpdateEngine={() => void handleUpdateEngine()}
              onCheckForUpdates={() => void handleCheckForUpdates()}
              onToggleAutoCheckUpdates={(enabled) => void handleToggleAutoCheckUpdates(enabled)}
              onChangeAutoRetryAttempts={(count) => void handleChangeAutoRetryAttempts(count)}
              onToggleSpotdl={(enabled) => void handleToggleSpotdl(enabled)}
              onInstallSpotdl={() => void handleInstallSpotdl()}
              onUpdateSpotdl={() => void handleUpdateSpotdl()}
              onCheckSpotdlUpdates={() => void handleCheckSpotdlUpdates()}
              onSaveSpotifyCredentials={handleSaveSpotifyCredentials}
              spotdlBusy={spotdlBusy}
              spotdlUpdating={spotdlUpdating}
              spotdlCheckingUpdates={spotdlCheckingUpdates}
              isDark={isDark}
              onSelectTheme={setIsDark}
              onTestQuitPrompt={() => void handleOpenPreviewQuitPrompt()}
              onStopAllOperations={() => void handleForceStopAll()}
              stoppingAll={stoppingAll}
              isSmallViewport={isSmallViewport}
              mobileTab={
                activeSection === 'presets' ? 'presets' : mobileSettingsTab
              }
              onChangeMobileTab={(tab) => {
                setMobileSettingsTab(tab);
                setActiveSection('settings');
                if (tab === 'presets' && editingPresetId === null) {
                  setEditingPresetId(
                    activePresetId !== CUSTOM_PRESET_ID ? activePresetId : null,
                  );
                }
              }}
              presetsProps={{
                settings: editingPreset ? editingPreset.settings : draftSettings,
                onUpdateSettings: handleUpdateSettingsOrEditingPreset,
                activePresetId: activePreset.id,
                activePresetName: activePreset.name,
                isPresetModified,
                presets: allPresets,
                editingPreset,
                editingPresetId,
                isEditingBuiltInModified,
                onSelectPresetToEdit: (presetId) => openPresetsSection(presetId),
                onCreatePreset: handleCreatePreset,
                onDuplicatePreset: handleDuplicatePreset,
                onResetCustomSettings: handleResetDraftToPreset,
                onRestoreDefaultPreset: handleRestoreDefaultPreset,
                onUpdateEditingPresetMeta: handleUpdateEditingPresetMeta,
                onDeleteEditingPreset: handleDeletePreset,
                defaultDownloadDir:
                  engineStatus?.activeDownloadDir || engineStatus?.defaultDownloadDir,
                onPickSaveFolder: () => void handleChooseSaveFolder('preset'),
              }}
            />
          )}
        </main>
      </div>

      <MobileBottomNav
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'settings') {
            if (activeSection === 'settings' && mobileSettingsTab === 'presets') {
              setMobileSettingsTab('general');
            }
            setEditingPresetId(null);
            setActiveSection('settings');
          } else {
            setEditingPresetId(null);
            setActiveSection(sec);
          }
        }}
        activeJobCount={activeJobCount}
      />

      <FolderExplorerModal
        open={folderExplorerTarget !== null}
        initialDir={
          folderExplorerTarget === 'preset'
            ? (editingPreset
                ? editingPreset.settings.saveDir
                : draftSettings.saveDir) || engineStatus?.activeDownloadDir
            : draftSettings.saveDir || engineStatus?.activeDownloadDir
        }
        onClose={() => setFolderExplorerTarget(null)}
        onSelectFolder={(folderPath) =>
          applyChosenFolder(folderPath, folderExplorerTarget ?? 'download')
        }
      />

      <QuitConfirmModal
        open={quitModalState.open}
        summary={quitModalState.summary}
        isPreviewTest={quitModalState.isPreviewTest}
        stopping={quitModalState.stopping}
        onCancel={handleCancelQuitModal}
        onConfirm={() => void handleConfirmQuitModal()}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 left-3 right-3 z-50 rounded-xl border px-3.5 py-2 text-center text-xs font-medium shadow-lg backdrop-blur-md sm:left-auto sm:bottom-5 sm:right-5 sm:px-4 sm:py-2.5 sm:text-left ${
            toast.tone === 'error'
              ? 'border-rose-500/30 bg-rose-50 text-rose-700 dark:border-[#FF453A]/30 dark:bg-[#28191C] dark:text-[#FFD6D3]'
              : 'border-black/[0.09] bg-white/95 text-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#1F1F23]/95 dark:text-[#F5F5F7]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
