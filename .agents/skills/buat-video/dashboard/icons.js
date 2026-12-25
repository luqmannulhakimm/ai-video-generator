const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  history: 'M3 11a9 9 0 1 1 2.3 7M3 4v7h6M12 7v5l3 2',
  characters:
    'M3 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M9.5 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M16 4a4 4 0 0 1 0 7M18 14q4 1 4 6',
  memory:
    'M9 3a3 3 0 0 0-3 3Q2 7 4 11q-3 4 1 6a3.5 3.5 0 0 0 7 0V6a3 3 0 0 0-3-3ZM15 3a3 3 0 0 1 3 3q4 1 2 5 3 4-1 6a3.5 3.5 0 0 1-7 0V6a3 3 0 0 1 3-3ZM4 11h3m10 0h3m-8 4 3-2M9 8l3 2',
  style: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  voice: 'M3 10v4m4-8v12m5-16v20m5-15v10m4-7v4',
  settings:
    'M10 2h4l.8 2.7 2.1 1.2 2.8-.5 2 3.5-1.8 2v2.2l1.8 2-2 3.5-2.8-.5-2.1 1.2L14 22h-4l-.8-2.7-2.1-1.2-2.8.5-2-3.5 1.8-2v-2.2l-1.8-2 2-3.5 2.8.5 2.1-1.2ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  help: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20m-3 8c0-5 7-4 6 0-.5 1.6-3 1.4-3 4m0 3h.01',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6',
  panel: 'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1ZM9 4v16',
  right: 'm9 6 6 6-6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  diagonal: 'M6 18 18 6M6 6h12v12',
  folder: 'M3 5h7l2 3h9v11H3z',
  close: 'M6 6l12 12M18 6 6 18',
  film: 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10',
  plus: 'M12 4v16M4 12h16',
  play: 'M7 4v16l13-8z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  check: 'm4 12 5 5L20 6',
  refresh: 'M21 10a9 9 0 0 0-16-4L3 9m0-6v6h6m-6 5a9 9 0 0 0 16 4l2-3m0 6v-6h-6',
  copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
  edit: 'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zm10-10 4 4',
  screen: 'M3 4h18v13H3zM12 17v3m-5 0h10',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 0q-8 10 0 20 8-10 0-20M2 12h20',
  workflow: 'M3 3h7v7H3zM14 14h7v7h-7zM6 10v5q0 3 3 3h5M14 6h5v5',
  spark: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  chat: 'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2zM8 9h8M8 13h5',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 5v5l3 2',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
};
export function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="' +
    (name === 'play' ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
export const mark =
  '<svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true"><path fill="#284de5" d="M3 7Q3 0 10 4L32 16Q36 18 32 21L10 33Q3 36 3 29L20 19Q22 18 20 17Z"/><path fill="#72aaff" d="M3 11 15 18 3 25Z"/></svg>';
