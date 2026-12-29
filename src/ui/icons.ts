export type IconName =
  | 'cards'
  | 'lock'
  | 'check'
  | 'refresh'
  | 'home'
  | 'close'
  | 'play'
  | 'swords'
  | 'trophy'
  | 'claw'
  | 'trash'
  | 'info'
  | 'plus'
  | 'arrowLeft';

const ICONS: Record<IconName, string> = {
  cards:
    '<rect x="8" y="3.5" width="11.5" height="15.5" rx="2.4" transform="rotate(8 8 3.5)"/><rect x="4.5" y="6.2" width="11.5" height="15.3" rx="2.4" transform="rotate(-5 4.5 6.2)"/>',
  lock:
    '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.7a4 4 0 0 1 8 0v2.8"/><circle cx="12" cy="15.6" r="1.2" fill="currentColor" stroke="none"/>',
  check: '<path d="m4.8 12.6 4.6 4.6L19.3 6.9"/>',
  refresh:
    '<path d="M20 11.4a8 8 0 0 0-14.5-4.2L4 9.1"/><path d="M4 4.5v4.6h4.6"/><path d="M4 12.6a8 8 0 0 0 14.5 4.2L20 14.9"/><path d="M20 19.5v-4.6h-4.6"/>',
  home: '<path d="M3.8 11.3 12 4.2l8.2 7.1"/><path d="M5.8 9.8v9.5a1.2 1.2 0 0 0 1.2 1.2h10a1.2 1.2 0 0 0 1.2-1.2V9.8"/><path d="M9.6 20.5v-5.8h4.8v5.8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M8.5 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7Z" fill="currentColor" stroke="none"/>',
  swords:
    '<path d="M4.2 4.2h4.2l9.2 9.2-2.4 2.4-9.2-9.2V4.2ZM14.8 14.8l4.4 4.4M17.6 17.6l2.2-2.2M6.5 17.5l4.3-4.3M4.2 19.8l2.3-2.3"/><path d="M19.8 4.2h-4.2l-9.2 9.2 2.4 2.4 9.2-9.2V4.2Z"/>',
  trophy:
    '<path d="M7 4.5h10v4.2a5 5 0 0 1-10 0V4.5Z"/><path d="M7 6.2H4.3v1.3A3.3 3.3 0 0 0 7 10.7M17 6.2h2.7v1.3a3.3 3.3 0 0 1-2.7 3.2"/><path d="M12 13.8v4.1M8.2 20.2h7.6M9.5 17.9h5"/>',
  claw: '<path d="M5 4.5c1.3 4.8 4.8 8.3 9.6 9.6"/><path d="M10 3.2c1.5 4.7 5 8.2 9.7 9.7"/><path d="M15 2.8c1.4 3.8 4.2 6.6 8 8"/>',
  trash:
    '<path d="M4.5 7h15M9.2 7V4.6h5.6V7M6.7 7l.8 12.1a1.4 1.4 0 0 0 1.4 1.3h6.2a1.4 1.4 0 0 0 1.4-1.3L17.3 7M10 10.8v5.6M14 10.8v5.6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};

export function icon(name: IconName, className = 'icon'): string {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}
