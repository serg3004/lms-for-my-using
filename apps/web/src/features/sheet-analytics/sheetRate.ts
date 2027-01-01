/** Green from 80 %, amber from 60 %, red below; grey without a result. For bars and dots. */
export function rateColor(value: number | null): string {
  if (value === null) return 'var(--color-text-subtle)';
  return value >= 80 ? 'var(--color-success)' : value >= 60 ? 'var(--color-warning)' : 'var(--color-danger)';
}

/** The same colours for words: the amber of bars and dots is too pale to be read as text. */
export const rateText = (value: number | null) => (value !== null && value >= 60 && value < 80 ? 'var(--color-warning-text)' : rateColor(value));
