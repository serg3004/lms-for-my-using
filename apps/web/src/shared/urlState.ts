import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import type { DataTableSort } from './ui.js';

/**
 * A list keeps its page, sort and filters in the address, so that «Back», a reload and a copied link return to the same list.
 * Only values that name no person go here (a status, a page, a sort, a course title): a typed name of a person stays on the page.
 * An empty value is not written, so the address of an untouched list stays clean.
 */
export function useUrlParams(): [URLSearchParams, (patch: Record<string, string | null>) => void, () => URLSearchParams] {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  // The router writes the address a moment later, so fields and lists show the change from here at once.
  const [shown, setShown] = useReducer((_: Written | null, next: Written) => next, null);
  const patch = useCallback((changes: Record<string, string | null>) => {
    // Changes made before the address is written add up instead of replacing each other.
    const current = written(location) ?? new URLSearchParams(location.search);
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key); else next.set(key, value);
    }
    if (next.toString() === current.toString()) return;
    pending = { from: location, params: next };
    setShown(pending);
    navigate({ pathname: location.pathname, search: next.toString(), hash: location.hash }, { replace: true, state: location.state });
  }, [location, navigate]);
  const seen = shown?.from === location ? shown.params : params;
  const latest = useCallback(() => written(location) ?? seen, [location, seen]);
  return [seen, patch, latest];
}

/** Changes written over the address `from`; they stop counting once the address has moved on. */
type Written = { from: object; params: URLSearchParams };

let pending: Written | null = null;

const written = (from: object): URLSearchParams | null => (pending?.from === from ? pending.params : null);

type Next<T> = T | ((current: T) => T);

/** Like `useState`, kept in the address under `key`. The default is not written. */
export function useUrlState<T extends string = string>(key: string, fallback: NoInfer<T>, allowed?: readonly T[]): [T, (next: Next<T>) => void] {
  const [params, patch, latest] = useUrlParams();
  const value = urlValue<T>(params, key, fallback, allowed);
  const set = useCallback((next: Next<T>) => {
    const resolved = typeof next === 'function' ? next(urlValue<T>(latest(), key, fallback, allowed)) : next;
    patch({ [key]: resolved === fallback ? null : resolved });
  }, [allowed, fallback, key, latest, patch]);
  return [value, set];
}

/** A yes or no of a list (the archive is shown), kept in the address as `key=1`. */
export function useUrlFlag(key: string): [boolean, (next: boolean) => void] {
  const [value, set] = useUrlState(key, '');
  return [value === '1', (next) => set(next ? '1' : '')];
}

/** The typed search once the person stops typing. `onSettled` runs when it has changed, not when the list is only reopened. */
export function useSettledSearch(search: string, onSettled?: () => void): string {
  const [term, setTerm] = useState(() => search.trim());
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    if (search.trim() === term) return undefined;
    // An emptied box (a «reset» button) is applied at once.
    const timer = window.setTimeout(() => { setTerm(search.trim()); settled.current?.(); }, search.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [search, term]);
  return term;
}

/** Another choice of filters starts from the first page; coming back to the same choice keeps the page. */
export function useFirstPageOnChange(chosen: string, setPage: (page: number) => void): void {
  const last = useRef(chosen);
  useEffect(() => {
    if (last.current === chosen) return;
    last.current = chosen;
    setPage(1);
  }, [chosen, setPage]);
}

/** The page number of a list, kept in the address. */
export function useUrlPage(key = 'page'): [number, (next: Next<number>) => void] {
  const [params, patch, latest] = useUrlParams();
  const read = (from: URLSearchParams) => {
    const parsed = Number(from.get(key));
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  };
  const value = read(params);
  const set = (next: Next<number>) => patch({ [key]: pageValue(typeof next === 'function' ? next(read(latest())) : next) });
  return [value, set];
}

/**
 * A set of text filters kept in the address, one key per filter. `prefix` separates two sets of one page. `typed` names
 * the filter that is typed text and may name a person: it is remembered without going into the address.
 */
export function useUrlFilters<T extends Record<string, string>>(defaults: T, prefix = '', typed?: keyof T & string): [T, (next: Next<T>) => void] {
  const [params, patch, latest] = useUrlParams();
  const [kept, setKept] = useKeptText(prefix + (typed ?? ''));
  const read = (from: URLSearchParams) => Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, key === typed ? kept || fallback : from.get(prefix + key) ?? fallback])) as T;
  const value = read(params);
  const set = (next: Next<T>) => {
    const resolved = typeof next === 'function' ? next(read(latest())) : next;
    if (typed) setKept(resolved[typed] ?? '');
    patch(Object.fromEntries(Object.keys(defaults).filter((key) => key !== typed).map((key) => [prefix + key, resolved[key] === defaults[key] ? null : resolved[key]!])));
  };
  return [value, set];
}

/** The chosen column of a table and its direction, as `sort=title:ascending`; nothing chosen is not written. */
export function useUrlSort(key = 'sort'): [DataTableSort | undefined, (next: DataTableSort | undefined) => void] {
  const [params, patch] = useUrlParams();
  const [column, direction] = (params.get(key) ?? '').split(':');
  const sort: DataTableSort | undefined = column && (direction === 'ascending' || direction === 'descending') ? { key: column, direction } : undefined;
  return [sort, (next) => patch({ [key]: next ? `${next.key}:${next.direction}` : null })];
}

/**
 * A choice too large or too private for the address (a typed name of a person, a whole report setting): remembered for
 * this tab under the page's path.
 */
export function useKept<T>(key: string, fallback: T): [T, (next: Next<T>) => void] {
  const { pathname } = useLocation();
  const slot = `lms:kept:${pathname}:${key}`;
  const [value, setValue] = useState<T>(() => readKept(slot, fallback));
  const set = useCallback((next: Next<T>) => {
    setValue((current) => {
      const resolved = typeof next === 'function' ? (next as (current: T) => T)(current) : next;
      try {
        if (resolved === '') window.sessionStorage.removeItem(slot); else window.sessionStorage.setItem(slot, JSON.stringify(resolved));
      } catch { /* storage may be closed: the choice then lives only on the page */ }
      return resolved;
    });
  }, [slot]);
  return [value, set];
}

/** Typed text that may name a person: remembered, never written into the address. */
export function useKeptText(key: string): [string, (next: Next<string>) => void] {
  return useKept<string>(key, '');
}

function readKept<T>(slot: string, fallback: T): T {
  try {
    const stored = window.sessionStorage.getItem(slot);
    return stored === null ? fallback : (JSON.parse(stored) as T);
  } catch {
    return fallback;
  }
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
