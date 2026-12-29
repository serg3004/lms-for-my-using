import type { LibraryIcon } from '@lms/shared/longread-visual';

/** The built-in icons: our own simple line drawings on a 24×24 field, coloured by the text around them. */
const ICON_PATHS: Record<LibraryIcon, string> = {
  check: 'M4 12.5l5 5L20 6.5', warning: 'M12 3l10 17H2zM12 10v4.5M12 17.5v.1', info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5v.1',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', heart: 'M12 20C6 16 3 12.500 3 9a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3.500-3 7-9 11z',
  phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A15 15 0 014 5a1 1 0 011-1z', chat: 'M4 5h16v11H10l-5 4v-4H4z',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7', clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.500 2', calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4.500 3.500-7 8-7s8 2.500 8 7', users: 'M9 5a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM2 20c0-4 3-6 7-6s7 2 7 6M16 5.500a3.500 3.500 0 010 6.500M18 14c2.500.8 4 2.700 4 6',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z', lock: 'M6 11h12v10H6zM8.500 11V7.500a3.500 3.500 0 017 0V11', key: 'M8 11a4.500 4.500 0 100 9 4.500 4.500 0 000-9zM11 12.500L20 4M17 7l3 3M14.500 9.500l2 2',
  fire: 'M12 3c1 4 6 5.500 6 11a6 6 0 01-12 0c0-2.500 1-4 2-5 0 2 1 3 2 3 0-3 1-6 2-9z', exit: 'M10 4H4v16h6M9 12h11M16 8l4 4-4 4',
  firstaid: 'M4 8h16v12H4zM9 8V5h6v3M12 11v6M9 14h6', helmet: 'M4 16a8 8 0 0116 0M2 16h20v3H2zM10 8.500V5h4v3.500',
  mask: 'M5 9c4-2 10-2 14 0v4c0 3-3.500 5-7 5s-7-2-7-5zM5 10H2v2l3 2M19 10h3v2l-3 2M8 12h8M9 15h6', temperature: 'M10 14V5a2 2 0 014 0v9a4 4 0 11-4 0zM12 9v8',
  drop: 'M12 3c3.500 4.500 6 7.500 6 11a6 6 0 01-12 0c0-3.500 2.500-6.500 6-11z', broom: 'M15 3l-4 8M7 11h9l2 10H5zM9.500 15v6M13.500 15v6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', box: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9',
  truck: 'M2 6h12v10H2zM14 10h4l4 3v3h-8M6 16a2 2 0 100 4 2 2 0 000-4zM17 16a2 2 0 100 4 2 2 0 000-4z', cart: 'M3 4h3l2.500 11h9L20 7H7M9 18.500v.1M17 18.500v.1',
  cash: 'M2 7h20v10H2zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM5.500 12h.1M18.500 12h.1', card: 'M3 6h18v12H3zM3 10h18M6 15h4',
  tag: 'M3 11V4h7l11 11-7 7zM7.500 8.500v.1', percent: 'M6 18L18 6M7.500 5a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM16.500 14a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C9 7 7 6 7 4.500S10 3 12 7c2-4 5-4 5-2.500S15 7 12 7z', cup: 'M5 8h12v6a6 6 0 01-12 0zM17 9h2a2.500 2.500 0 010 5h-2M8 2v3M12 2v3',
  food: 'M6 3v7a2 2 0 002 2v9M10 3v7a2 2 0 01-2 2M8 3v6M17 3c-2 1-3 4-3 7 0 2 1 3 3 3v8', fridge: 'M6 3h12v18H6zM6 10h12M9 6v2M9 13v3',
  knife: 'M3 21l8-8M11 13c5-3 8-6 10-10 1 6-1 11-7 13z', tools: 'M14 4a5 5 0 00-5 6.500L3 17l4 4 6.500-6a5 5 0 006.500-5l-3.500 2-3-1-1-3 3.500-2z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', bulb: 'M12 3a6 6 0 00-3.500 11c1 .8 1.500 1.600 1.500 3h4c0-1.400.5-2.200 1.500-3A6 6 0 0012 3zM10 20h4',
  book: 'M4 5c3-1.500 6-1 8 1 2-2 5-2.500 8-1v14c-3-1.500-6-1-8 1-2-2-5-2.500-8-1zM12 6v14', pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  search: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L21 21', pin: 'M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11zM12 7.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5', target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.500a4.500 4.500 0 100 9 4.500 4.500 0 000-9zM12 12v.1',
  trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 21h8M9 18h6', rocket: 'M12 3c4 2 6 6 5 12H7c-1-6 1-10 5-12zM12 8v3M7 12l-3 4 3 1M17 12l3 4-3 1M10 18l2 4 2-4',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z', mic: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18z', home: 'M3 11l9-8 9 8M5 9.500V21h14V9.500M10 21v-6h4v6',
  store: 'M4 10v11h16V10M2.500 8L5 3h14l2.500 5a3 3 0 01-5 2 3.500 3.500 0 01-4.500 0 3.500 3.500 0 01-4.500 0 3 3 0 01-5-2zM9 21v-6h6v6',
  leaf: 'M20 4C10 4 4 9 4 15c0 3 2 5 5 5 8 0 11-7 11-16zM4 21c3-6 7-9 11-11', chart: 'M4 20h16M7 20v-7M12 20V6M17 20v-10',
};

export function LibraryIconSvg({ name, size = 24 }: { name: LibraryIcon; size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[name]} /></svg>;
}
