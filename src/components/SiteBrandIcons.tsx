import type { ReactNode } from 'react';

export interface FeaturedSiteItem {
  id: string;
  name: string;
  domain: string;
  category: string;
  renderIcon: () => ReactNode;
}

export const FEATURED_SITES: FeaturedSiteItem[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    domain: 'youtube.com',
    category: '4K, Playlists & Chapters',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="1.5" y="4.5" width="21" height="15" rx="4.2" fill="#FF0000" />
        <path d="M10 8.8L16 12L10 15.2V8.8Z" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: 'instagram',
    name: 'Instagram',
    domain: 'instagram.com',
    category: 'Reels & Video Posts',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="mf-ig-grad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="50%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#8134AF" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#mf-ig-grad)" />
        <rect x="5.5" y="5.5" width="13" height="13" rx="3.8" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="3.1" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="15.8" cy="8.2" r="1" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    domain: 'tiktok.com',
    category: 'Short Video & Audio',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#161618" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <path
          d="M14.2 6.2c.6 1.5 1.7 2.4 3.2 2.6v2.2c-1.2-.05-2.3-.44-3.2-1.1v4.7a4.3 4.3 0 1 1-4.3-4.3c.35 0 .68.04 1 .12v2.3a2.05 2.05 0 1 0 1.1 1.88V6.2h2.2Z"
          fill="#25F4EE"
          transform="translate(-0.45, -0.35)"
        />
        <path
          d="M14.2 6.2c.6 1.5 1.7 2.4 3.2 2.6v2.2c-1.2-.05-2.3-.44-3.2-1.1v4.7a4.3 4.3 0 1 1-4.3-4.3c.35 0 .68.04 1 .12v2.3a2.05 2.05 0 1 0 1.1 1.88V6.2h2.2Z"
          fill="#FE2C55"
          transform="translate(0.45, 0.35)"
        />
        <path
          d="M14.2 6.2c.6 1.5 1.7 2.4 3.2 2.6v2.2c-1.2-.05-2.3-.44-3.2-1.1v4.7a4.3 4.3 0 1 1-4.3-4.3c.35 0 .68.04 1 .12v2.3a2.05 2.05 0 1 0 1.1 1.88V6.2h2.2Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    domain: 'x.com',
    category: 'Videos & Spaces',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#161618" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <path
          d="M13.3 10.9 17.9 5.6h-1.1l-4 4.6-3.2-4.6H5.9l4.8 7-4.8 5.6H7l4.2-4.9 3.4 4.9h3.7l-5-7.3Zm-1.5 1.7-.5-.7L7.4 6.4h1.7l3.2 4.5.5.7 4.1 5.9h-1.7l-3.4-4.9Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: 'twitch',
    name: 'Twitch',
    domain: 'twitch.tv',
    category: 'VODs, Clips & Streams',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#9146FF" />
        <path
          d="M7.2 6.2 6 8.6v9.1h3.2v1.9l1.9-1.9h2.6l4.3-4.3V6.2H7.2Zm9.2 6.6-1.9 1.9h-3l-1.7 1.7v-1.7H7.7V7.7h8.7v5.1Z"
          fill="#FFFFFF"
        />
        <rect x="13.4" y="9.2" width="1.4" height="3.3" fill="#FFFFFF" />
        <rect x="10.4" y="9.2" width="1.4" height="3.3" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    domain: 'soundcloud.com',
    category: 'Audio & Playlists',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#FF5500" />
        <path
          d="M11.6 8.3c.35-.13.74-.2 1.15-.2 1.78 0 3.23 1.4 3.31 3.16a2.35 2.35 0 0 1 .44-.04c1.38 0 2.5 1.1 2.5 2.46s-1.12 2.47-2.5 2.47h-4.9V8.3Zm-1.4.8v7.05H9.1V9.1h1.1Zm-2.2 1.55v5.5H6.9v-5.5H8Zm-2.2 1.55v3.95H4.8V12.2h1Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: 'spotify',
    name: 'Spotify',
    domain: 'open.spotify.com',
    category: 'Tracks, Albums & Playlists',
    renderIcon: () => (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#1DB954" />
        <path
          d="M7.2 9.4c3.2-.9 6.8-.7 9.6.8M7.8 12.6c2.6-.7 5.5-.5 7.9.7M8.5 15.6c2-.5 4.2-.4 6.1.6"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];
