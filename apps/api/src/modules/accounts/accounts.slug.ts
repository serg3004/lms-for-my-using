import { randomBytes } from 'node:crypto';

const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ә: 'a', ғ: 'g', қ: 'k', ң: 'n', ө: 'o', ұ: 'u', ү: 'u', һ: 'h', і: 'i',
};

/** An address-safe name for a new space: letters and digits, Cyrillic turned into Latin, and a short random tail so two spaces never clash. */
export function spaceSlug(name: string): string {
  const base = [...name.toLowerCase()].map((char) => LATIN[char] ?? char).join('')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 50)
    .replace(/-+$/u, '');
  return `${base || 'space'}-${randomBytes(3).toString('hex')}`;
}

/** The colour a space shows when nobody chose one: stable for the same id. */
export function defaultSpaceColor(id: string, palette: readonly string[]): string {
  let sum = 0;
  for (const char of id) sum = (sum + char.charCodeAt(0)) % 9973;
  return palette[sum % palette.length]!;
}
