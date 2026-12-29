export type IconName =
  | 'flame'
  | 'cards'
  | 'lock'
  | 'check'
  | 'arrow-right'
  | 'arrow-left'
  | 'clock'
  | 'bolt'
  | 'refresh'
  | 'home'
  | 'close'
  | 'shield'
  | 'play'
  | 'spark'
  | 'layers'
  | 'info'
  | 'swords'
  | 'trophy'
  | 'target'
  | 'claw'
  | 'trash'
  | 'chevron-right';

const ICONS: Record<IconName, string> = {
  flame:
    '<path d="M12 3.2c1.3 3.2 5.2 5.2 5.2 10.1A5.2 5.2 0 0 1 12 18.5a5.2 5.2 0 0 1-5.2-5.2c0-2.1.8-3.6 1.9-5 .2 1.4.8 2.5 1.8 3.2-.4-3 .1-5.7 1.5-8.3Z"/><path d="M9.3 21c.8.8 1.7 1.2 2.7 1.2s1.9-.4 2.7-1.2"/>',
  cards:
    '<rect x="8" y="3.5" width="11.5" height="15.5" rx="2.4" transform="rotate(8 8 3.5)"/><rect x="4.5" y="6.2" width="11.5" height="15.3" rx="2.4" transform="rotate(-5 4.5 6.2)"/>',
  lock:
    '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.7a4 4 0 0 1 8 0v2.8"/><circle cx="12" cy="15.6" r="1.2" fill="currentColor" stroke="none"/>',
  check: '<path d="m4.8 12.6 4.6 4.6L19.3 6.9"/>',
  'arrow-right': '<path d="M4.5 12h14.2M13 6.2l5.8 5.8-5.8 5.8"/>',
  'arrow-left': '<path d="M19.5 12H5.3M11 6.2 5.2 12l5.8 5.8"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.4V12l3.2 2"/>',
  bolt: '<path d="M13.2 2.8 5.4 13.3h5.2l-1 7.9 8-10.8h-5.3l.9-7.6Z"/>',
  refresh:
    '<path d="M20 11.4a8 8 0 0 0-14.5-4.2L4 9.1"/><path d="M4 4.5v4.6h4.6"/><path d="M4 12.6a8 8 0 0 0 14.5 4.2L20 14.9"/><path d="M20 19.5v-4.6h-4.6"/>',
  home: '<path d="M3.8 11.3 12 4.2l8.2 7.1"/><path d="M5.8 9.8v9.5a1.2 1.2 0 0 0 1.2 1.2h10a1.2 1.2 0 0 0 1.2-1.2V9.8"/><path d="M9.6 20.5v-5.8h4.8v5.8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  shield:
    '<path d="M12 3 5 5.7v5.5c0 4.2 2.8 7.3 7 9.8 4.2-2.5 7-5.6 7-9.8V5.7L12 3Z"/><path d="m9 11.8 2.2 2.3 4-4.3"/>',
  play: '<path d="M8.5 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7Z" fill="currentColor" stroke="none"/>',
  spark: '<path d="M12 2.8c.7 5 2.7 7 7.7 7.7-5 .7-7 2.7-7.7 7.7-.7-5-2.7-7-7.7-7.7 5-.7 7-2.7 7.7-7.7Z"/><path d="M18.8 15.6c.3 2.1 1.1 2.9 3.2 3.2-2.1.3-2.9 1.1-3.2 3.2-.3-2.1-1.1-2.9-3.2-3.2 2.1-.3 2.9-1.1 3.2-3.2Z"/>',
  layers:
    '<path d="m12 3.5 8.8 4.7L12 12.9 3.2 8.2 12 3.5Z"/><path d="m3.4 12.2 8.6 4.6 8.6-4.6"/><path d="m3.4 16 8.6 4.6 8.6-4.6"/>',
  info: '<circle cx="12" cy="12" r="8.7"/><path d="M12 10.7v5.6"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/>',
  swords:
    '<path d="M4.2 4.2h4.2l9.2 9.2-2.4 2.4-9.2-9.2V4.2ZM14.8 14.8l4.4 4.4M17.6 17.6l2.2-2.2M6.5 17.5l4.3-4.3M4.2 19.8l2.3-2.3"/><path d="M19.8 4.2h-4.2l-9.2 9.2 2.4 2.4 9.2-9.2V4.2Z"/>',
  trophy:
    '<path d="M7 4.5h10v4.2a5 5 0 0 1-10 0V4.5Z"/><path d="M7 6.2H4.3v1.3A3.3 3.3 0 0 0 7 10.7M17 6.2h2.7v1.3a3.3 3.3 0 0 1-2.7 3.2"/><path d="M12 13.8v4.1M8.2 20.2h7.6M9.5 17.9h5"/>',
  target:
    '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4"/>',
  claw: '<path d="M5 4.5c1.3 4.8 4.8 8.3 9.6 9.6"/><path d="M10 3.2c1.5 4.7 5 8.2 9.7 9.7"/><path d="M15 2.8c1.4 3.8 4.2 6.6 8 8"/>',
  trash:
    '<path d="M4.5 7h15M9.2 7V4.6h5.6V7M6.7 7l.8 12.1a1.4 1.4 0 0 0 1.4 1.3h6.2a1.4 1.4 0 0 0 1.4-1.3L17.3 7M10 10.8v5.6M14 10.8v5.6"/>',
  'chevron-right': '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
};

export function icon(name: IconName, className = 'icon'): string {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}

let logoCounter = 0;

/** Original Kaiju Gauntlet mark: a monster eye inside a dark ward stone on ember gradient. */
export function logoMark(size = 40, className = ''): string {
  logoCounter += 1;
  const gradientId = `kg-logo-gradient-${logoCounter}`;
  return `<svg class="logo-mark ${className}" width="${size}" height="${size}" viewBox="0 0 48 48" role="img" aria-label="Kaiju Gauntlet logo">
    <defs>
      <linearGradient id="${gradientId}" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#FFC178"/>
        <stop offset="0.48" stop-color="#FF6B35"/>
        <stop offset="1" stop-color="#D92D3A"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#${gradientId})"/>
    <rect x="1.6" y="1.6" width="44.8" height="44.8" rx="13.4" fill="none" stroke="#FFE0BE" stroke-opacity=".42" stroke-width="1.2"/>
    <path d="M24 7.2 38 14.9v16.6L24 40.8 10 31.5V14.9L24 7.2Z" fill="#170B06"/>
    <path d="M12.2 25.2c6.5-7.4 17-7.6 23.6-.7-4.7.1-8.2 1.8-11 4.9-3.2-2.3-7.2-3.6-12.6-4.2Z" fill="#FFD6A3"/>
    <path d="M25.4 21.9c1.8 1.9 1.8 4.1 0 6.1" fill="none" stroke="#170B06" stroke-width="3" stroke-linecap="round"/>
    <path d="M33.2 31.7 36 34.5M14.8 31.7 12 34.5" stroke="#FFB56B" stroke-width="2" stroke-linecap="round" opacity=".85"/>
  </svg>`;
}
