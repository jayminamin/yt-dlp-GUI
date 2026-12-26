import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { fetchSupportedExtractors } from '../lib/api';
import { HoverHelpText } from './AppleControls';
import { FEATURED_SITES } from './SiteBrandIcons';

let cachedExtractorsState: {
  extractors: string[];
  fromEngine: boolean;
} | null = null;

export function SupportedSitesFooter({
  spotdlEnabled = false,
}: {
  spotdlEnabled?: boolean;
}) {
  const [rawExtractors, setRawExtractors] = useState<string[]>(
    () => cachedExtractorsState?.extractors ?? [],
  );
  const [fromEngine, setFromEngine] = useState(
    () => cachedExtractorsState?.fromEngine ?? false,
  );
  const [loading, setLoading] = useState(() => cachedExtractorsState === null);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    fetchSupportedExtractors()
      .then((res) => {
        if (active) {
          cachedExtractorsState = {
            extractors: res.extractors,
            fromEngine: res.fromEngine,
          };
          setRawExtractors(res.extractors);
          setFromEngine(res.fromEngine);
        }
      })
      .catch(() => {
        // Fallback to featured platforms only
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleFeaturedSites = useMemo(
    () =>
      spotdlEnabled
        ? FEATURED_SITES
        : FEATURED_SITES.filter((site) => site.id !== 'spotify'),
    [spotdlEnabled],
  );

  const extractors = useMemo(() => {
    if (spotdlEnabled) {
      return Array.from(new Set([...rawExtractors, 'Spotify']));
    }
    return rawExtractors.filter((name) => name.toLowerCase() !== 'spotify');
  }, [rawExtractors, spotdlEnabled]);

  const filteredExtractors = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return extractors;
    return extractors.filter((name) => name.toLowerCase().includes(q));
  }, [extractors, query]);

  return (
    <footer className="mt-5 border-t border-black/[0.07] pt-4 sm:mt-8 sm:pt-5 dark:border-white/[0.08]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] sm:gap-2 sm:text-xs dark:text-[#98989D]">
          <span className="font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            Supported Sites
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {fromEngine
              ? `${extractors.length.toLocaleString()} platforms`
              : '1,000+ platforms'}
          </span>
        </div>

        <HoverHelpText
          align="right"
          description="Show or hide the full searchable list of supported websites"
        >
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F] sm:text-xs dark:text-[#98989D] dark:hover:text-[#F5F5F7] whitespace-nowrap shrink-0"
          >
            <span>{expanded ? 'Hide full list' : 'View all'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </HoverHelpText>
      </div>

      {/* Quiet Informational Site List (1 full row on wide screens, 2 full rows of 3 on narrow screens) */}
      <div className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-2 sm:mt-3 sm:gap-x-3 sm:gap-y-2.5 md:flex md:flex-wrap md:items-center md:justify-between md:gap-x-4">
        {visibleFeaturedSites.map((site) => (
          <div
            key={site.id}
            className="inline-flex min-w-0 items-center gap-1 text-[11px] text-[#6E6E73] sm:gap-1.5 sm:text-xs dark:text-[#98989D]"
          >
            <span className="inline-flex shrink-0 scale-[0.75] opacity-85 sm:scale-[0.82]">
              {site.renderIcon()}
            </span>
            <span className="truncate">{site.name}</span>
          </div>
        ))}
      </div>

      {expanded && (
        <div className="mt-3 rounded-xl border border-black/[0.09] bg-white p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:mt-4 sm:p-3.5 dark:border-white/[0.09] dark:bg-[#1F1F23]">
          <HoverHelpText
            description="Search supported sites by platform or domain name"
            className="w-full"
          >
            <div className="flex w-full items-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 focus-within:border-[#007AFF] focus-within:bg-white dark:border-white/[0.1] dark:bg-[#141417] dark:focus-within:border-[#0A84FF] dark:focus-within:bg-[#18181C]">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${extractors.length > 0 ? extractors.length.toLocaleString() : '1,000+'} supported sites...`}
                aria-label="Search supported sites"
                className="h-7 min-w-0 flex-1 bg-transparent px-2 text-[11px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:outline-none sm:h-8 sm:text-xs dark:text-[#F5F5F7]"
              />
              {query && (
                <HoverHelpText align="right" description="Clear site search">
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear supported sites search"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#8E8E93] hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </HoverHelpText>
              )}
            </div>
          </HoverHelpText>

          {loading ? (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-6 animate-pulse rounded-md bg-black/[0.05] dark:bg-white/[0.05]"
                />
              ))}
            </div>
          ) : !fromEngine ? (
            <p className="mt-3 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
              Install the Video Engine in Settings to browse the full live list of supported sites.
            </p>
          ) : filteredExtractors.length === 0 ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
              <span>No sites matched &ldquo;{query}&rdquo;.</span>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="font-medium text-[#007AFF] hover:underline dark:text-[#409CFF]"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="mt-3">
              <div className="max-h-52 overflow-y-auto pr-1 sm:max-h-60">
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] sm:grid-cols-3 sm:text-xs md:grid-cols-4">
                  {filteredExtractors.map((name, idx) => (
                    <div
                      key={`${name}-${idx}`}
                      className="truncate py-0.5 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]"
                    >
                      {name}
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-2.5 border-t border-black/[0.06] pt-2 text-[10.5px] text-[#8E8E93] tabular-nums sm:text-[11px] dark:border-white/[0.07]">
                {query.trim()
                  ? `${filteredExtractors.length.toLocaleString()} of ${extractors.length.toLocaleString()} sites matching "${query.trim()}"`
                  : `${extractors.length.toLocaleString()} supported sites`}
              </p>
            </div>
          )}
        </div>
      )}
    </footer>
  );
}
