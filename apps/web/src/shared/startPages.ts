import { useEffect, useState } from 'react';

import { apiRequest } from './apiClient.js';

/** Start pages that can carry a background picture; `all` is the picture for every page without its own. */
export const START_PAGES = ['login', 'activate', 'badge'] as const;
export type StartPage = (typeof START_PAGES)[number];
export type StartBackgroundTarget = StartPage | 'all';

/** Addresses of the pictures and the darkening laid over them (0 to 80 percent). */
export type StartBackgrounds = Record<StartBackgroundTarget, string | null> & { dim: number };

export const emptyStartBackgrounds: StartBackgrounds = { all: null, login: null, activate: null, badge: null, dim: 45 };

export function parseStartBackgrounds(value: unknown): StartBackgrounds {
  if (!value || typeof value !== 'object') return emptyStartBackgrounds;
  const candidate = value as Record<string, unknown>;
  const address = (key: string) => (typeof candidate[key] === 'string' && candidate[key] ? (candidate[key] as string) : null);
  const dim = typeof candidate['dim'] === 'number' ? Math.min(80, Math.max(0, Math.round(candidate['dim']))) : emptyStartBackgrounds.dim;
  return { all: address('all'), login: address('login'), activate: address('activate'), badge: address('badge'), dim };
}

type ThemeResponse = { themeSettings: { startBackgrounds?: unknown } | null };
const fromTheme = (response: ThemeResponse) => parseStartBackgrounds(response.themeSettings?.startBackgrounds);

export async function fetchAdminStartBackgrounds(organizationId: string): Promise<StartBackgrounds> {
  return fromTheme(await apiRequest<ThemeResponse>(`/organizations/${organizationId}/theme`));
}

export async function uploadStartBackground(organizationId: string, target: StartBackgroundTarget, file: File): Promise<StartBackgrounds> {
  const formData = new FormData();
  formData.append('file', file);
  return fromTheme(await apiRequest<ThemeResponse>(`/organizations/${organizationId}/start-backgrounds/${target}`, { method: 'POST', body: formData }));
}

export async function removeStartBackground(organizationId: string, target: StartBackgroundTarget): Promise<StartBackgrounds> {
  return fromTheme(await apiRequest<ThemeResponse>(`/organizations/${organizationId}/start-backgrounds/${target}`, { method: 'DELETE' }));
}

export async function saveStartBackgroundDim(organizationId: string, dim: number): Promise<StartBackgrounds> {
  return fromTheme(await apiRequest<ThemeResponse>(`/organizations/${organizationId}/start-backgrounds`, { method: 'PATCH', body: JSON.stringify({ dim }) }));
}

/** No sign-in: the sign-in page asks for the pictures of the organization named in the field (id or short name). */
export async function fetchPublicStartPages(organization: string, signal?: AbortSignal): Promise<StartBackgrounds> {
  const query = `?organization=${encodeURIComponent(organization.trim())}`;
  return parseStartBackgrounds(await apiRequest<unknown>(`/organizations/start-pages${query}`, signal ? { signal } : undefined));
}

/**
 * The picture of a start page for the organization typed (or taken from the link). A picture that cannot be loaded is simply not shown:
 * the page keeps its plain look, so a slow or failed request never blocks signing in.
 */
export function useStartPageBackground(page: StartPage, organization: string): { image: string | null; dim: number } {
  const [state, setState] = useState<{ image: string | null; dim: number }>({ image: null, dim: emptyStartBackgrounds.dim });
  const key = organization.trim();

  useEffect(() => {
    if (key.length < 2) {
      setState({ image: null, dim: emptyStartBackgrounds.dim });
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchPublicStartPages(key, controller.signal)
        .then((pages) => setState({ image: pages[page], dim: pages.dim }))
        .catch(() => undefined);
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, page]);

  return state;
}

/** Inline style of a start page with a picture: the picture under a dark layer, so text stays readable on any image. */
export function startPageStyle(image: string | null, dim: number): { backgroundImage: string; backgroundSize: string; backgroundPosition: string } | undefined {
  if (!image) return undefined;
  const layer = `linear-gradient(rgba(15, 18, 40, ${dim / 100}), rgba(15, 18, 40, ${dim / 100}))`;
  return { backgroundImage: `${layer}, url("${image.replaceAll('"', '%22')}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
}
