import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * A list keeps its page, sort and filters in the address, so that «Back», a reload and a copied link return to the same list.
 * Only values that name no person go here (a status, a page, a sort, a course title): a typed name of a person stays on the page.
 * An empty value is not written, so the address of an untouched list stays clean.
 */
export function useUrlParams(): [URLSearchParams, (patch: Record<string, string | null>) => void] {
  const [params, setParams] = useSearchParams();
  const patch = useCallback((changes: Record<string, string | null>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key); else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return [params, patch];
}

/** A value of the address that must be one of `allowed`; anything else counts as the default. */
export function urlValue<T extends string>(params: URLSearchParams, key: string, fallback: T, allowed?: readonly T[]): T {
  const raw = params.get(key);
  return raw !== null && (!allowed || allowed.includes(raw as T)) ? (raw as T) : fallback;
}

/** The page number of a list: 1 when absent or wrong. */
export function urlPage(params: URLSearchParams): number {
  const parsed = Number(params.get('page'));
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

/** `page=1` is the default and is not written. */
export function pageValue(page: number): string | null {
  return page > 1 ? String(Math.trunc(page)) : null;
}
