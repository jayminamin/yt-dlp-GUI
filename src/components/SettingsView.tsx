import type { EngineStatus, NetworkSettings } from '../../shared/types';
import { GlobalSettingsView } from './CustomizationViews';
import { SupportedSitesFooter } from './SupportedSitesView';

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
  isDark: boolean;
  onSelectTheme: (dark: boolean) => void;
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
  isDark,
  onSelectTheme,
}: SettingsViewProps) {
  return (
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
        isDark={isDark}
        onSelectTheme={onSelectTheme}
      />
      <SupportedSitesFooter />
    </div>
  );
}
