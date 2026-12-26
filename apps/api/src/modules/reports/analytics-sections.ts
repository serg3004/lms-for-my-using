/** Stage 28.6: pure counts of three cards of the analytics dashboard. */

/** «Распределение баллов»: the share of each band among the rows that have a test score, in whole percent. */
export function scoreBands(scores: Array<number | null>): number[] {
  const bands = [0, 0, 0, 0];
  let total = 0;
  for (const score of scores) {
    if (score === null) continue;
    const band = score >= 85 ? 3 : score >= 70 ? 2 : score >= 50 ? 1 : 0;
    bands[band] = (bands[band] ?? 0) + 1;
    total += 1;
  }
  return bands.map((count) => (total === 0 ? 0 : Math.round((count / total) * 100)));
}

const HEAT_DAYS = 6;
const HEAT_HOURS = [8, 10, 12, 14, 16, 18] as const;

/** «Когда учатся»: Monday to Saturday by two hours from 8:00 to 20:00, in the viewer's own time. */
export function activityHeatmap(events: Date[], tzOffsetMinutes: number): number[][] {
  const grid = Array.from({ length: HEAT_DAYS }, () => HEAT_HOURS.map(() => 0));
  for (const event of events) {
    const local = new Date(event.getTime() - tzOffsetMinutes * 60_000);
    const day = (local.getUTCDay() + 6) % 7;
    const column = Math.floor((local.getUTCHours() - HEAT_HOURS[0]) / 2);
    const row = grid[day];
    if (row && column >= 0 && column < HEAT_HOURS.length) row[column] = (row[column] ?? 0) + 1;
  }
  return grid;
}

const MATERIAL_TYPES = ['pdf', 'doc', 'xls', 'ppt', 'img', 'video', 'zip', 'link', 'other'] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number];

const BY_MIME: Array<[RegExp, MaterialType]> = [
  [/pdf/, 'pdf'], [/spreadsheet|excel|csv/, 'xls'], [/presentation|powerpoint/, 'ppt'], [/word|document|text\/plain/, 'doc'],
  [/^image\//, 'img'], [/^video\//, 'video'], [/zip|compressed|archive/, 'zip'],
];

export function materialType(material: { kind: string; mimeType: string | null }): MaterialType {
  if (material.kind === 'link') return 'link';
  const mime = material.mimeType ?? '';
  return BY_MIME.find(([pattern]) => pattern.test(mime))?.[1] ?? 'other';
}

/** «Материалы по типам»: only the types the library holds, in the order above. */
export function materialTypes(materials: Array<{ kind: string; mimeType: string | null }>): Array<{ type: MaterialType; count: number }> {
  const counts = new Map<MaterialType, number>();
  for (const material of materials) counts.set(materialType(material), (counts.get(materialType(material)) ?? 0) + 1);
  return MATERIAL_TYPES.flatMap((type) => (counts.has(type) ? [{ type, count: counts.get(type)! }] : []));
}
