// Fuzzy "is this reference word on the app page" check. The reference list also holds noise (type names of fields, numbers), which is ignored.
const noise = new Set(['checkbox', 'select-one', 'select-multiple', 'number', 'text', 'textarea', 'password', 'email', 'search', 'date', 'radio', 'file', 'tel', 'url', 'time', 'button']);
const stem = (word: string) => word.slice(0, 5);

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word.length > 2 && !/^\d+$/.test(word));
}

export type Haystack = { joined: string; stems: Set<string> };

export function haystack(text: string): Haystack {
  const stems = words(text).map(stem);

  return { joined: ` ${stems.join(' ')} `, stems: new Set(stems) };
}

/** The item counts as found when its words stand together on the page, or (three words and more) three quarters of them are there. */
function isPresent(item: string, page: Haystack): boolean {
  if (noise.has(item.trim().toLowerCase())) return true;
  const own = words(item);
  if (own.length === 0) return true;
  const stems = own.map(stem);
  if (page.joined.includes(` ${stems.join(' ')} `)) return true;
  const hits = stems.filter((word) => page.stems.has(word)).length;

  return stems.length >= 3 ? hits / stems.length >= 0.75 : hits === stems.length;
}

export function missingItems(items: string[], page: Haystack): string[] {
  return [...new Set(items)].filter((item) => !isPresent(item, page));
}
