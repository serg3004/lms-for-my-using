export const offlineButton = { minHeight: 44, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' } as const;
export const formatMiB = (bytes: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bytes > 0 ? Math.max(0.01, bytes / 1024 ** 2) : 0);
