/** «11 дней назад», «вчера», «2 часа назад» in the language of the interface; a date in the future reads «через …». */
export function formatAgo(value: string | number | Date, language: string, now: number = Date.now()): string {
  const diffSeconds = Math.round((new Date(value).getTime() - now) / 1000);
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const abs = Math.abs(diffSeconds);
  if (abs < 60) return formatter.format(0, 'second');
  if (abs < 3600) return formatter.format(Math.trunc(diffSeconds / 60), 'minute');
  if (abs < 86_400) return formatter.format(Math.trunc(diffSeconds / 3600), 'hour');
  return formatter.format(Math.trunc(diffSeconds / 86_400), 'day');
}
