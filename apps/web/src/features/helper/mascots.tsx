import { createElement, type ReactNode } from 'react';
import type { HelperPrefs } from '@lms/shared/helper';

type MascotId = HelperPrefs['mascot'];
export type Mood = 'happy' | 'wow' | 'sad';

/** Stage 27.20: body of every helper (colours of the gradient, then the drawing). The face is shared; `url(#G)` is the gradient of the helper. */
const BODY: Record<MascotId, [string, string, string]> = {
  lumo: ['#818cf8', '#7c3aed', '<path d="M50 18c24 0 38 16 38 38 0 22-14 40-38 40S12 78 12 56c0-22 14-38 38-38z" fill="url(#G)"/><ellipse cx="34" cy="38" rx="12" ry="6" fill="#fff" opacity=".25" transform="rotate(-25 34 38)"/><path d="M20 26L50 11l30 15-30 15z" fill="#1e1b4b"/><path d="M33 33v10c0 5 34 5 34 0V33" fill="#312e81"/><path d="M80 26v15" stroke="#fbbf24" stroke-width="2.5"/><circle cx="80" cy="43" r="3.5" fill="#fbbf24"/>'],
  cat: ['#fdba74', '#ea580c', '<path d="M14 40L22 8l24 17zM86 40L78 8 54 25z" fill="#ea580c"/><path d="M21 31l3-13 11 8zM79 31l-3-13-11 8z" fill="#f9a8d4"/><ellipse cx="50" cy="62" rx="39" ry="35" fill="url(#G)"/><path d="M50 66l-4.5 4.5h9z" fill="#f472b6"/><path d="M12 66l15 3M12 74l15-1M88 66l-15 3M88 74l-15-1" stroke="#7c2d12" stroke-width="1.6" stroke-linecap="round" opacity=".6"/><path d="M50 28v9M41 30l2 8M59 30l-2 8" stroke="#c2410c" stroke-width="3" stroke-linecap="round"/>'],
  robot: ['#e2e8f0', '#64748b', '<path d="M50 20V9" stroke="#64748b" stroke-width="3"/><circle cx="50" cy="8" r="5" fill="#ef4444"/><rect x="12" y="20" width="76" height="76" rx="22" fill="url(#G)"/><rect x="20" y="40" width="60" height="42" rx="14" fill="#0f172a"/><circle cx="11" cy="58" r="5" fill="#475569"/><circle cx="89" cy="58" r="5" fill="#475569"/><path d="M22 28h14" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/>'],
  owl: ['#b45309', '#78350f', '<path d="M16 40L10 10l28 15zM84 40L90 10 62 25z" fill="#78350f"/><ellipse cx="50" cy="62" rx="39" ry="36" fill="url(#G)"/><ellipse cx="50" cy="80" rx="22" ry="15" fill="#fde68a" opacity=".5"/><circle cx="38" cy="60" r="15" fill="#fde68a"/><circle cx="62" cy="60" r="15" fill="#fde68a"/><path d="M50 67l-5 6 5 5 5-5z" fill="#f59e0b"/>'],
  dragon: ['#6ee7b7', '#059669', '<path d="M20 40l-7-22 19 11zM80 40l7-22-19 11z" fill="#fbbf24"/><path d="M30 24l6-11 6 11zM44 19l6-13 6 13zM58 24l6-11 6 11z" fill="#047857"/><path d="M10 66q-9-15 3-28 7 15 3 31zM90 66q9-15-3-28-7 15-3 31z" fill="#10b981"/><ellipse cx="50" cy="62" rx="39" ry="34" fill="url(#G)"/><ellipse cx="50" cy="82" rx="22" ry="13" fill="#bbf7d0" opacity=".6"/><circle cx="45" cy="70" r="1.7" fill="#064e3b"/><circle cx="55" cy="70" r="1.7" fill="#064e3b"/>'],
  alien: ['#d9f99d', '#22c55e', '<path d="M50 24V9" stroke="#16a34a" stroke-width="3"/><circle cx="50" cy="8" r="5" fill="#f472b6"/><path d="M50 22c28 0 42 20 39 43-3 22-19 31-39 31S14 87 11 65C8 42 22 22 50 22z" fill="url(#G)"/><ellipse cx="32" cy="38" rx="10" ry="5" fill="#fff" opacity=".35" transform="rotate(-30 32 38)"/>'],
};

const MOUTH: Record<Mood, string> = {
  happy: '<path d="M42 76q8 8 16 0" stroke="#1e1b4b" stroke-width="3" fill="none" stroke-linecap="round"/>',
  wow: '<path d="M43 75q7 15 14 0z" fill="#1e1b4b"/>',
  sad: '<path d="M42 83q8-9 16 0" stroke="#1e1b4b" stroke-width="3" fill="none" stroke-linecap="round"/>',
};
/** The pupils follow the pointer through the two CSS variables the helper layer sets. */
const PUPIL = 'style="transform:translate(var(--ex,0px),var(--ey,0px));transition:transform .08s"';
const eyes = `<g class="hp-eyes"><ellipse cx="38" cy="60" rx="9" ry="10" fill="#fff"/><ellipse cx="62" cy="60" rx="9" ry="10" fill="#fff"/><circle ${PUPIL} cx="38" cy="61" r="4.6" fill="#1e1b4b"/><circle ${PUPIL} cx="62" cy="61" r="4.6" fill="#1e1b4b"/></g><ellipse cx="27" cy="74" rx="5" ry="3" fill="#f9a8d4" opacity=".75"/><ellipse cx="73" cy="74" rx="5" ry="3" fill="#f9a8d4" opacity=".75"/>`;

function drawing(id: MascotId, mood: Mood): string {
  const [from, to, shapes] = BODY[id];
  const gradient = `hp-g-${id}`;
  return `<defs><linearGradient id="${gradient}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><ellipse cx="50" cy="104" rx="26" ry="4.5" fill="rgb(0 0 0 / 20%)"/>${shapes.replace(/url\(#G\)/g, `url(#${gradient})`)}${eyes}${MOUTH[mood]}`;
}

const cache = new Map<string, ReactNode>();
const camel = (name: string) => name.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());

type Node = { tag: string; attrs: Array<[string, string]>; children: Node[] };

/** The drawings are fixed strings of this file (tags, attributes, no text): a tiny reader turns them into a tree of React elements, so nothing is injected as HTML. */
function read(source: string): Node[] {
  const root: Node = { tag: '', attrs: [], children: [] };
  const stack: Node[] = [root];
  for (const match of source.matchAll(/<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [, closing, tag = '', rest = '', selfClosing] = match;
    if (closing) { stack.pop(); continue; }
    const node: Node = { tag, attrs: Array.from(rest.matchAll(/([\w:-]+)="([^"]*)"/g), (attr): [string, string] => [attr[1] ?? '', attr[2] ?? '']), children: [] };
    stack[stack.length - 1]?.children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root.children;
}

function toReact(node: Node, key: string): ReactNode {
  const props: Record<string, unknown> = { key };
  for (const [name, value] of node.attrs) {
    if (name === 'class') props['className'] = value;
    else if (name === 'style') {
      props['style'] = Object.fromEntries(value.split(';').filter(Boolean).map((rule) => { const [property = '', ...rest] = rule.split(':'); return [camel(property.trim()), rest.join(':').trim()]; }));
    } else props[camel(name)] = value;
  }
  return createElement(node.tag, props, ...node.children.map((child, index) => toReact(child, `${key}.${index}`)));
}

function parsed(id: MascotId, mood: Mood): ReactNode {
  const cacheKey = `${id}:${mood}`;
  let result = cache.get(cacheKey);
  if (!result) {
    result = read(drawing(id, mood)).map((child, index) => toReact(child, String(index)));
    cache.set(cacheKey, result);
  }
  return result;
}

/** One of the six helpers. Decorative: the buttons around it carry the name. */
export function Mascot({ id, mood = 'happy' }: { id: MascotId; mood?: Mood }) {
  return <svg aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible', width: '100%' }} viewBox="0 0 100 110">{parsed(id, mood)}</svg>;
}
