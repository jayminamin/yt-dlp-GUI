import { ArrowUpCircle, Loader2, Menu } from 'lucide-react';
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
import { HoverHelpText, SquircleIcon } from './components/AppleControls';
import { AppleQueueView } from './components/AppleQueueView';
import { AppleSidebar, type AppleNavSection } from './components/AppleSidebar';
import { DownloadHomeView } from './components/DownloadHomeView';
import { FolderExplorerModal } from './components/FolderExplorerModal';
import { PresetsView } from './components/PresetsView';
import { SettingsView } from './components/SettingsView';
import {
  browseSaveFolder,
  cancelDownloadJob,
  checkMediaEngineUpdates,
  clearFinishedDownloadJobs,
  enqueueDownloads,
  fetchEngineStatus,
  inspectMediaUrl,
  installMediaEngine,
  removeDownloadJob,
  retryDownloadJob,
  subscribeToJobUpdates,
  updateEnginePreferences,
  updateMediaEngine,
  updateSaveFolder,
} from './lib/api';
import { isValidMediaLink, parseBatchLinks } from './lib/batchLinks';

const CUSTOM_PRESETS_KEY = 'mediaforge.customPresets.v1';
const BUILT_IN_OVERRIDES_KEY = 'mediaforge.builtInPresetOverrides.v1';
const HIDDEN_BUILT_IN_PRESETS_KEY = 'mediaforge.hiddenBuiltInPresets.v1';
const GLOBAL_NETWORK_KEY = 'mediaforge.globalNetwork.v1';
const ACTIVE_PRESET_KEY = 'mediaforge.activePresetId.v1';
const DRAFT_SETTINGS_KEY = 'mediaforge.draftSettings.v1';
const CUSTOM_MANUAL_SETTINGS_KEY = 'mediaforge.customManualSettings.v1';
const THEME_KEY = 'mediaforge.theme.v1';
const SIDEBAR_COLLAPSED_KEY = 'mediaforge.sidebarCollapsed.v1';
const DISMISSED_UPDATE_KEY = 'mediaforge.dismissedYtdlpVersion.v1';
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
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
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
  }, [isDark]);

  const [activeSection, setActiveSection] = useState<AppleNavSection>('download');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [presetsMenuOpen, setPresetsMenuOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 1023px)').matches;
  });
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mqCompact = window.matchMedia('(max-width: 1023px)');
    const mqMobile = window.matchMedia('(max-width: 639px)');
    const sync = () => {
      setIsCompactViewport(mqCompact.matches);
      setIsMobileViewport(mqMobile.matches);
      if (!mqMobile.matches) {
        setMobileMenuOpen(false);
      }
    };
    sync();
    mqCompact.addEventListener('change', sync);
    mqMobile.addEventListener('change', sync);
    return () => {
      mqCompact.removeEventListener('change', sync);
      mqMobile.removeEventListener('change', sync);
    };
  }, []);

  const effectiveCollapsed = isCompactViewport || sidebarCollapsed;
  const isMenuExtended = (isMobileViewport && mobileMenuOpen) || !effectiveCollapsed;

  useEffect(() => {
    setPresetsMenuOpen(isMenuExtended);
  }, [isMenuExtended]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  const [urlInput, setUrlInput] = useState('');
  const [batchInput, setBatchInput] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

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
      return initial[0]?.id ?? CUSTOM_PRESET_ID;
    } catch {
      return BUILT_IN_PRESETS[0].id;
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
    if (savedId === CUSTOM_PRESET_ID) {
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
  const prevEngineReadyRef = useRef<boolean | null>(null);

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
      !engineStatus?.checkingUpdate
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
    showToast,
  ]);

  const handleInstallEngine = async () => {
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
      showToast(
        err instanceof Error ? err.message : 'Unable to install media engine.',
        'error',
      );
    } finally {
      setInstallingEngine(false);
    }
  };

  const handleUpdateEngine = async () => {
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
      showToast(
        err instanceof Error ? err.message : 'Unable to update yt-dlp.',
        'error',
      );
    } finally {
      setUpdatingEngine(false);
    }
  };

  const handleCheckForUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const result = await checkMediaEngineUpdates();
      setEngineStatus(result);
      if (result.checkError) {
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
          ? 'Automatic yt-dlp update checks enabled.'
          : 'Automatic yt-dlp update checks paused.',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save update preference.',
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

  const [folderExplorerTarget, setFolderExplorerTarget] = useState<
    'download' | 'preset' | null
  >(null);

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
    setActiveSection('presets');
  };

  const handleInspect = async () => {
    const links = batchMode
      ? parseBatchLinks(batchInput).validLinks.slice(0, 100)
      : (() => {
          const raw = urlInput.trim();
          const targetUrl = isValidMediaLink(raw) ?? raw;
          return targetUrl ? [targetUrl] : [];
        })();

    if (links.length === 0) {
      showToast(
        batchMode
          ? 'Paste at least one valid http:// or https:// link.'
          : 'Paste a valid media link first.',
        'error',
      );
      return;
    }

    setInspecting(true);
    setInspectError(null);
    setInspectProgress(links.length > 1 ? { done: 0, total: links.length } : null);

    if (links.length === 1) {
      const targetUrl = links[0];
      try {
        const data = await inspectMediaUrl(targetUrl);
        setFetchedItems([{ ...data, sourceUrl: targetUrl }]);
      } catch (err) {
        setFetchedItems([]);
        setInspectError(
          err instanceof Error
            ? err.message
            : 'Could not read details from that link.',
        );
      } finally {
        setInspecting(false);
        setInspectProgress(null);
      }
      return;
    }

    const results: FetchedMediaItem[] = new Array(links.length);
    let cursor = 0;
    let doneCount = 0;
    const workerCount = Math.min(4, links.length);

    const runWorker = async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= links.length) break;
        const link = links[index];
        try {
          const data = await inspectMediaUrl(link);
          results[index] = { ...data, sourceUrl: link };
        } catch {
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
          doneCount += 1;
          setInspectProgress({ done: doneCount, total: links.length });
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      setFetchedItems(results);
    } finally {
      setInspecting(false);
      setInspectProgress(null);
    }
  };

  const handleRemoveFetchedItem = (sourceUrl: string) => {
    setFetchedItems((prev) => prev.filter((item) => item.sourceUrl !== sourceUrl));
    if (batchMode) {
      const remaining = parseBatchLinks(batchInput).validLinks.filter(
        (link) => link !== sourceUrl,
      );
      setBatchInput(remaining.join('\n'));
    } else {
      setUrlInput('');
    }
  };

  const handleStartDownload = async () => {
    let items: Array<{
      url: string;
      title?: string;
      author?: string;
      thumbnail?: string | null;
    }> = [];

    if (fetchedItems.length > 0) {
      items = fetchedItems.map((item) => ({
        url: item.sourceUrl || item.webpageUrl,
        title: item.title,
        author: item.author,
        thumbnail: item.thumbnail,
      }));
    } else if (batchMode) {
      const links = parseBatchLinks(batchInput).validLinks.slice(0, 100);
      items = links.map((url) => ({ url }));
    } else {
      const single = isValidMediaLink(urlInput) ?? urlInput.trim();
      if (single) items = [{ url: single }];
    }

    if (items.length === 0) {
      showToast(
        batchMode
          ? 'Paste at least one valid http:// or https:// link.'
          : 'Paste a valid media link first.',
        'error',
      );
      return;
    }

    setStartingDownload(true);
    try {
      const effectiveSettings: DownloadSettings = {
        ...draftSettings,
        network: {
          ...draftSettings.network,
          rateLimit: globalNetwork.rateLimit,
          concurrentFragments: globalNetwork.concurrentFragments,
          cookiesBrowser: globalNetwork.cookiesBrowser,
          proxyUrl: globalNetwork.proxyUrl,
        },
      };
      await enqueueDownloads(items, effectiveSettings);
      if (batchMode) {
        setBatchInput('');
      } else {
        setUrlInput('');
      }
      setFetchedItems([]);
      setInspectError(null);
      setActiveSection('queue');
      showToast(
        items.length === 1
          ? 'Download started.'
          : `Added ${items.length} downloads to Queue.`,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not start download.',
        'error',
      );
    } finally {
      setStartingDownload(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-row bg-[#F5F5F7] text-[#1D1D1F] dark:bg-[#141416] dark:text-[#F5F5F7]">
      <AppleSidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'presets') {
            setPresetsMenuOpen(!effectiveCollapsed || mobileMenuOpen);
            openPresetsSection();
          } else {
            setEditingPresetId(null);
            setActiveSection(sec);
          }
          if (isMobileViewport) {
            setMobileMenuOpen(false);
          }
        }}
        collapsed={effectiveCollapsed}
        canExpand={!isCompactViewport}
        mobileDrawerOpen={isMobileViewport && mobileMenuOpen}
        onCloseMobileDrawer={() => setMobileMenuOpen(false)}
        onToggleCollapsed={() => {
          if (isCompactViewport) return;
          setSidebarCollapsed((prev) => !prev);
        }}
        presetsMenuOpen={presetsMenuOpen}
        onTogglePresetsMenu={() => {
          if (effectiveCollapsed && !mobileMenuOpen) {
            openPresetsSection();
            return;
          }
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
          if (isMobileViewport) {
            setMobileMenuOpen(false);
          }
        }}
        onDuplicatePreset={handleDuplicatePreset}
        onDeletePreset={handleDeletePreset}
        activeJobCount={activeJobCount}
        engineStatus={engineStatus}
        installingEngine={installingEngine}
        updatingEngine={updatingEngine}
        onInstallEngine={() => void handleInstallEngine()}
        onUpdateEngine={() => void handleUpdateEngine()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Floating Glass Top Bar (small screens only; no brand/logo, centered page title) */}
        <header className="sticky top-2.5 z-30 mx-3 mt-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-black/[0.07] bg-white/90 px-2.5 py-2 shadow-[0_4px_18px_rgba(0,0,0,0.05)] backdrop-blur-xl sm:hidden dark:border-white/[0.08] dark:bg-[#1C1C20]/92 dark:shadow-[0_6px_24px_rgba(0,0,0,0.45)]">
          <div className="justify-self-start">
            <HoverHelpText side="bottom" description="Open navigation menu">
              <button
                type="button"
                aria-label="Open menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5F5F7] text-[#1D1D1F] transition-colors hover:bg-[#ECECF0] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E]"
              >
                <Menu className="h-4 w-4 shrink-0" />
                {activeJobCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#007AFF] dark:bg-[#0A84FF]"
                  />
                )}
              </button>
            </HoverHelpText>
          </div>

          <h1 className="font-display truncate text-[15px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            {activeSection === 'download'
              ? 'Downloads'
              : activeSection === 'queue'
                ? 'Queue'
                : activeSection === 'presets'
                  ? 'Presets'
                  : 'Settings'}
          </h1>

          <div className="justify-self-end">
            {activeJobCount > 0 && activeSection !== 'queue' && (
              <button
                type="button"
                onClick={() => {
                  setEditingPresetId(null);
                  setActiveSection('queue');
                }}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-[#007AFF]/12 px-2.5 text-[11px] font-semibold tabular-nums text-[#007AFF] transition-colors hover:bg-[#007AFF]/20 dark:bg-[#0A84FF]/20 dark:text-[#66B2FF]"
              >
                <span>{activeJobCount} active</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[820px] flex-1 px-3 py-4 sm:px-6 sm:py-6">
          {showUpdatePrompt && engineStatus && (
            <div
              role="region"
              aria-label="yt-dlp update available"
              className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#007AFF]/25 bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:flex-row sm:items-center sm:justify-between dark:border-[#0A84FF]/30 dark:bg-[#1E1E22]"
            >
              <div className="flex items-start gap-3 min-w-0">
                <SquircleIcon icon={ArrowUpCircle} color="#007AFF" />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    yt-dlp Update Available ({engineStatus.latestYtdlpVersion})
                  </p>
                  <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                    A new version of yt-dlp was released (you have {engineStatus.ytdlpVersion}). Would you like to update now?
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={updatingEngine || engineStatus.updating}
                  onClick={handleDismissUpdatePrompt}
                  className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] disabled:opacity-50 dark:text-[#98989D] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                >
                  Not Now
                </button>
                <button
                  type="button"
                  disabled={updatingEngine || engineStatus.updating}
                  onClick={() => void handleUpdateEngine()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0066D6] disabled:opacity-60 dark:bg-[#0A84FF] whitespace-nowrap"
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
          {activeSection === 'download' && (
            <DownloadHomeView
              urlInput={urlInput}
              onUrlInputChange={(val) => {
                setUrlInput(val);
                const trimmed = val.trim();
                const normalized = isValidMediaLink(trimmed) ?? trimmed;
                if (
                  fetchedItems.length > 0 &&
                  fetchedItems[0]?.sourceUrl !== normalized &&
                  fetchedItems[0]?.webpageUrl !== normalized
                ) {
                  setFetchedItems([]);
                }
                if (inspectError) setInspectError(null);
              }}
              batchInput={batchInput}
              onBatchInputChange={(val) => {
                setBatchInput(val);
                if (fetchedItems.length > 0) {
                  setFetchedItems([]);
                }
                if (inspectError) setInspectError(null);
              }}
              batchMode={batchMode}
              onToggleBatchMode={(nextBatch) => {
                if (nextBatch && !batchInput.trim() && urlInput.trim()) {
                  setBatchInput(urlInput.trim());
                } else if (!nextBatch && !urlInput.trim() && batchInput.trim()) {
                  const firstValid = parseBatchLinks(batchInput).validLinks[0];
                  if (firstValid) setUrlInput(firstValid);
                }
                setFetchedItems([]);
                setInspectError(null);
                setBatchMode(nextBatch);
              }}
              urlInputRef={urlInputRef}
              presets={allPresets}
              activePreset={activePreset}
              isPresetModified={isPresetModified}
              draftSettings={draftSettings}
              onSelectPreset={handleSelectPresetById}
              onResetToPreset={handleResetDraftToPreset}
              onUpdateDraftSettings={setDraftSettings}
              fetchedItems={fetchedItems}
              onRemoveFetchedItem={handleRemoveFetchedItem}
              inspecting={inspecting}
              inspectProgress={inspectProgress}
              inspectError={inspectError}
              onInspect={() => void handleInspect()}
              onStartDownload={() => void handleStartDownload()}
              startingDownload={startingDownload}
              engineStatus={engineStatus}
              installingEngine={installingEngine}
              onInstallEngine={() => void handleInstallEngine()}
              onPickSaveFolder={() => void handleChooseSaveFolder('download')}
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
              sidebarCollapsed={effectiveCollapsed}
              onSelectPresetToEdit={(presetId) => openPresetsSection(presetId)}
              onDuplicatePreset={handleDuplicatePreset}
              onResetCustomSettings={handleResetDraftToPreset}
              onRestoreDefaultPreset={handleRestoreDefaultPreset}
              onUpdateEditingPresetMeta={handleUpdateEditingPresetMeta}
              onDeleteEditingPreset={handleDeletePreset}
              defaultDownloadDir={
                engineStatus?.activeDownloadDir || engineStatus?.defaultDownloadDir
              }
              onPickSaveFolder={() => void handleChooseSaveFolder('preset')}
            />
          )}

          {activeSection === 'queue' && (
            <AppleQueueView
              jobs={jobs}
              onCancelJob={(id) => void cancelDownloadJob(id)}
              onRetryJob={(id) => void retryDownloadJob(id)}
              onRetryFailed={() => {
                const failedIds = jobs
                  .filter((j) => j.status === 'failed' || j.status === 'canceled')
                  .map((j) => j.id);
                void Promise.all(failedIds.map((id) => retryDownloadJob(id)));
              }}
              onRemoveJob={(id) => void removeDownloadJob(id)}
              onClearFinished={() => void clearFinishedDownloadJobs()}
              onGoToDownload={() => setActiveSection('download')}
            />
          )}

          {activeSection === 'settings' && (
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
              isDark={isDark}
              onSelectTheme={setIsDark}
            />
          )}
        </main>
      </div>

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

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md ${
            toast.tone === 'error'
              ? 'border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-[#2A181D] dark:text-rose-200'
              : 'border-black/[0.08] bg-white/95 text-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#1E1E22]/95 dark:text-[#F5F5F7]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
