/** Line icons (24 x 24), in the style of the Generic CMS editor. */
const PATHS: Readonly<Record<string, string>> = {
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M18 5h-8M14 19H6M14 5l-4 14',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  strike:
    'M4 12h16M16 7.5C15.5 6 14 5 12 5c-2.5 0-4 1.3-4 3 0 1.2.7 2 2 2.6M8 16c.4 1.8 2 3 4.2 3 2.5 0 4.3-1.3 4.3-3.2 0-.7-.2-1.3-.6-1.8',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v4M4 14.5c0-2 3-2 3-.3 0 1.3-3 2.3-3 3.8h3',
  quote: 'M5 6v12M9 8h11M9 12h11M9 16h7',
  code: 'M4 5h16v14H4zM10 9.5L7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  divider: 'M4 12h16M8 7h8M8 17h8',
  clear: 'M6 5h12M12 5l-2.5 9M4 20L20 4M8 19h5',
  undo: 'M9 7L4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2',
  redo: 'M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2',
  up: 'M12 19V6M6.5 11L12 5.5l5.5 5.5',
  down: 'M12 5v13M6.5 13l5.5 5.5 5.5-5.5',
  left: 'M19 12H6M11 6.5L5.5 12l5.5 5.5',
  right: 'M5 12h13M13 6.5l5.5 5.5-5.5 5.5',
  remove: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  add: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
};

export function icon(name: string): string {
  if (name === 'h2' || name === 'h3') {
    return `<span class="qe-icon qe-icon--text" aria-hidden="true">${name.toUpperCase()}</span>`;
  }
  return `<svg class="qe-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${PATHS[name] ?? ''}"/></svg>`;
}
