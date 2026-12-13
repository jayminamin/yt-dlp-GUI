import { ArrowDownCircle, ListVideo, Settings } from 'lucide-react';
import type { AppleNavSection } from './AppleSidebar';

interface MobileBottomNavProps {
  activeSection: AppleNavSection;
  onSelectSection: (section: AppleNavSection) => void;
  activeJobCount: number;
}

export function MobileBottomNav({
  activeSection,
  onSelectSection,
  activeJobCount,
}: MobileBottomNavProps) {
  const isQueueActive = activeSection === 'queue';
  const isDownloadActive = activeSection === 'download';
  const isSettingsActive =
    activeSection === 'settings' || activeSection === 'presets';

  const circleActiveClass =
    '-mt-5 flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#007AFF] shadow-[0_4px_14px_rgba(0,0,0,0.12),0_0_0_4px_rgba(234,236,239,0.95)] transition-all duration-200 dark:border-white/[0.1] dark:bg-[#26262C] dark:text-[#409CFF] dark:shadow-[0_4px_16px_rgba(0,0,0,0.55),0_0_0_4px_rgba(18,18,20,0.96)]';

  const iconIdleClass =
    'flex h-6 w-6 items-center justify-center text-[#6E6E73] transition-colors duration-150 group-hover:text-[#1D1D1F] dark:text-[#98989D] dark:group-hover:text-[#F5F5F7]';

  const labelClass = (active: boolean) =>
    `text-[10.5px] leading-tight tracking-tight transition-colors duration-150 ${
      active
        ? 'font-semibold text-[#007AFF] dark:text-[#409CFF]'
        : 'font-medium text-[#6E6E73] group-hover:text-[#1D1D1F] dark:text-[#98989D] dark:group-hover:text-[#F5F5F7]'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[20px] border-t border-black/[0.08] bg-white/95 px-4 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-xl shadow-[0_-6px_24px_rgba(0,0,0,0.07)] md:hidden dark:border-white/[0.09] dark:bg-[#1B1B1F]/95 dark:shadow-[0_-8px_28px_rgba(0,0,0,0.5)]"
    >
      <div className="mx-auto grid max-w-sm grid-cols-3 items-end gap-2">
        {/* Queue */}
        <button
          type="button"
          aria-label="Queue"
          aria-current={isQueueActive ? 'page' : undefined}
          onClick={() => onSelectSection('queue')}
          className="group flex min-h-[46px] w-full flex-col items-center justify-end gap-1 rounded-xl pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
        >
          <span className={isQueueActive ? circleActiveClass : iconIdleClass}>
            <span className="relative inline-flex">
              <ListVideo
                className={isQueueActive ? 'h-[19px] w-[19px]' : 'h-[18px] w-[18px]'}
                strokeWidth={isQueueActive ? 2.2 : 1.85}
              />
              {activeJobCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-2 -top-1 inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#007AFF] px-1 text-[9px] font-bold leading-none text-white tabular-nums dark:bg-[#0A84FF]"
                >
                  {activeJobCount > 9 ? '9+' : activeJobCount}
                </span>
              )}
            </span>
          </span>
          <span className={labelClass(isQueueActive)}>Queue</span>
        </button>

        {/* Download (Center) */}
        <button
          type="button"
          aria-label="Download"
          aria-current={isDownloadActive ? 'page' : undefined}
          onClick={() => onSelectSection('download')}
          className="group flex min-h-[46px] w-full flex-col items-center justify-end gap-1 rounded-xl pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
        >
          <span className={isDownloadActive ? circleActiveClass : iconIdleClass}>
            <ArrowDownCircle
              className={isDownloadActive ? 'h-[19px] w-[19px]' : 'h-[18px] w-[18px]'}
              strokeWidth={isDownloadActive ? 2.2 : 1.85}
            />
          </span>
          <span className={labelClass(isDownloadActive)}>Download</span>
        </button>

        {/* Settings (includes Presets on small screens) */}
        <button
          type="button"
          aria-label="Settings"
          aria-current={isSettingsActive ? 'page' : undefined}
          onClick={() => onSelectSection('settings')}
          className="group flex min-h-[46px] w-full flex-col items-center justify-end gap-1 rounded-xl pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
        >
          <span className={isSettingsActive ? circleActiveClass : iconIdleClass}>
            <Settings
              className={isSettingsActive ? 'h-[19px] w-[19px]' : 'h-[18px] w-[18px]'}
              strokeWidth={isSettingsActive ? 2.2 : 1.85}
            />
          </span>
          <span className={labelClass(isSettingsActive)}>Settings</span>
        </button>
      </div>
    </nav>
  );
}
