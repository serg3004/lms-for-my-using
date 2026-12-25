import i18next from 'i18next';

export type DateFormatOptions = Intl.DateTimeFormatOptions;

/** Format system dates with the active i18n locale. Authored date-like text is intentionally untouched. */
export function formatDate(
  value: string | Date,
  locale: string | undefined = i18next.resolvedLanguage ?? i18next.language ?? 'ru',
  options: DateFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat(locale, options).format(typeof value === 'string' ? new Date(value) : value);
}

export function formatNullableDate(
  value: string | null,
  fallback: string,
  locale = i18next.resolvedLanguage ?? i18next.language ?? 'ru',
  options: DateFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): string {
  if (!value) {
    return fallback;
  }

  return formatDate(value, locale, options);
}

/** «04.11.2026»: the short numeric date of the lists (the order of day, month and year follows the language). */
export function formatShortDate(value: string | Date, locale: string | undefined = i18next.resolvedLanguage ?? i18next.language ?? 'ru'): string {
  return formatDate(value, locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}
