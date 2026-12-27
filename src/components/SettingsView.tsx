import type {
  DownloadSettings,
  EngineStatus,
  NetworkSettings,
  PresetIconId,
  PresetProfile,
} from '../../shared/types';
import { GlobalSettingsView } from './CustomizationViews';
import { PresetsView } from './PresetsView';
import { SupportedSitesFooter } from './SupportedSitesView';

export type MobileSettingsTab = 'general' | 'presets';

interface SettingsPresetsPanelProps {
  settings: DownloadSettings;
  onUpdateSettings: (updater: (prev: DownloadSettings) => DownloadSettings) => void;
  activePresetId: string;
  activePresetName: string;
  isPresetModified: boolean;
  presets: PresetProfile[];
  editingPreset: PresetProfile | null;
  editingPresetId: string | null;
  isEditingBuiltInModified: boolean;
  onSelectPresetToEdit: (presetId: string | null) => void;
  onCreatePreset?: () => void;
  onDuplicatePreset: (presetId: string) => void;
  onResetCustomSettings: () => void;
  onRestoreDefaultPreset: (presetId: string) => void;
  onUpdateEditingPresetMeta: (patch: {
    name?: string;
    icon?: PresetIconId;
    iconColor?: string;
  }) => void;
  onDeleteEditingPreset: (presetId: string) => void;
  defaultDownloadDir?: string;
  onPickSaveFolder: () => void;
}

interface SettingsViewProps {
  networkSettings: NetworkSettings;
  onUpdateNetworkSettings: (
    updater: (prev: NetworkSettings) => NetworkSettings,
  ) => void;
  engineStatus: EngineStatus | null;
  engineLoading: boolean;
  installingEngine: boolean;
  updatingEngine: boolean;
  checkingUpdates: boolean;
  onInstallEngine: () => void;
  onUpdateEngine: () => void;
  onCheckForUpdates: () => void;
  onToggleAutoCheckUpdates: (enabled: boolean) => void;
  onChangeAutoRetryAttempts?: (count: number) => void;
  onToggleSpotdl?: (enabled: boolean) => void;
  onInstallSpotdl?: () => void;
  onUpdateSpotdl?: () => void;
  onCheckSpotdlUpdates?: () => void;
  onSaveSpotifyCredentials?: (payload: {
    clientId?: string;
    clientSecret?: string;
    clear?: boolean;
  }) => Promise<void> | void;
  spotdlBusy?: boolean;
  spotdlUpdating?: boolean;
  spotdlCheckingUpdates?: boolean;
  isDark: boolean;
  onSelectTheme: (dark: boolean) => void;
  onTestQuitPrompt?: () => void;
  onStopAllOperations?: () => void;
  stoppingAll?: boolean;
  isSmallViewport?: boolean;
  mobileTab?: MobileSettingsTab;
  onChangeMobileTab?: (tab: MobileSettingsTab) => void;
  presetsProps?: SettingsPresetsPanelProps;
}

export function SettingsView({
  networkSettings,
  onUpdateNetworkSettings,
  engineStatus,
  engineLoading,
  installingEngine,
  updatingEngine,
  checkingUpdates,
  onInstallEngine,
  onUpdateEngine,
  onCheckForUpdates,
  onToggleAutoCheckUpdates,
  onChangeAutoRetryAttempts,
  onToggleSpotdl,
  onInstallSpotdl,
  onUpdateSpotdl,
  onCheckSpotdlUpdates,
  onSaveSpotifyCredentials,
  spotdlBusy = false,
  spotdlUpdating = false,
  spotdlCheckingUpdates = false,
  isDark,
  onSelectTheme,
  onTestQuitPrompt,
  onStopAllOperations,
  stoppingAll = false,
  isSmallViewport = false,
  mobileTab = 'general',
  onChangeMobileTab,
  presetsProps,
}: SettingsViewProps) {
  const showingMobilePresets =
    isSmallViewport && mobileTab === 'presets' && Boolean(presetsProps);

  return (
    <div className="space-y-3.5 sm:space-y-0">
      {isSmallViewport && presetsProps && onChangeMobileTab && (
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-2 gap-1 rounded-xl border border-black/[0.08] bg-black/[0.05] p-1 md:hidden dark:border-white/[0.08] dark:bg-[#18181B]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'general'}
            onClick={() => onChangeMobileTab('general')}
            className={`h-8 rounded-lg text-xs font-semibold transition-all ${
              mobileTab === 'general'
                ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#2A2A2F] dark:text-[#F5F5F7]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]'
            }`}
          >
            General
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'presets'}
            onClick={() => onChangeMobileTab('presets')}
            className={`h-8 rounded-lg text-xs font-semibold transition-all ${
              mobileTab === 'presets'
                ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#2A2A2F] dark:text-[#F5F5F7]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]'
            }`}
          >
            Presets
          </button>
        </div>
      )}

      {showingMobilePresets && presetsProps ? (
        <PresetsView
          settings={presetsProps.settings}
          onUpdateSettings={presetsProps.onUpdateSettings}
          activePresetId={presetsProps.activePresetId}
          activePresetName={presetsProps.activePresetName}
          isPresetModified={presetsProps.isPresetModified}
          presets={presetsProps.presets}
          editingPreset={presetsProps.editingPreset}
          editingPresetId={presetsProps.editingPresetId}
          isEditingBuiltInModified={presetsProps.isEditingBuiltInModified}
          sidebarCollapsed
          onSelectPresetToEdit={presetsProps.onSelectPresetToEdit}
          onCreatePreset={presetsProps.onCreatePreset}
          onDuplicatePreset={presetsProps.onDuplicatePreset}
          onResetCustomSettings={presetsProps.onResetCustomSettings}
          onRestoreDefaultPreset={presetsProps.onRestoreDefaultPreset}
          onUpdateEditingPresetMeta={presetsProps.onUpdateEditingPresetMeta}
          onDeleteEditingPreset={presetsProps.onDeleteEditingPreset}
          defaultDownloadDir={presetsProps.defaultDownloadDir}
          onPickSaveFolder={presetsProps.onPickSaveFolder}
          spotdlEnabled={Boolean(engineStatus?.spotdlEnabled)}
        />
      ) : (
        <div>
          <GlobalSettingsView
            networkSettings={networkSettings}
            onUpdateNetworkSettings={onUpdateNetworkSettings}
            engineStatus={engineStatus}
            engineLoading={engineLoading}
            installingEngine={installingEngine}
            updatingEngine={updatingEngine}
            checkingUpdates={checkingUpdates}
            onInstallEngine={onInstallEngine}
            onUpdateEngine={onUpdateEngine}
            onCheckForUpdates={onCheckForUpdates}
            onToggleAutoCheckUpdates={onToggleAutoCheckUpdates}
            onChangeAutoRetryAttempts={onChangeAutoRetryAttempts}
            onToggleSpotdl={onToggleSpotdl}
            onInstallSpotdl={onInstallSpotdl}
            onUpdateSpotdl={onUpdateSpotdl}
            onCheckSpotdlUpdates={onCheckSpotdlUpdates}
            onSaveSpotifyCredentials={onSaveSpotifyCredentials}
            spotdlBusy={spotdlBusy}
            spotdlUpdating={spotdlUpdating}
            spotdlCheckingUpdates={spotdlCheckingUpdates}
            isDark={isDark}
            onSelectTheme={onSelectTheme}
            onTestQuitPrompt={onTestQuitPrompt}
            onStopAllOperations={onStopAllOperations}
            stoppingAll={stoppingAll}
          />
          <SupportedSitesFooter spotdlEnabled={Boolean(engineStatus?.spotdlEnabled)} />
        </div>
      )}
    </div>
  );
}
