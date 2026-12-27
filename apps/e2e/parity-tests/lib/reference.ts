import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// What the parity check reads about the reference (artifact «Управление обучением», apps/e2e/mockup-reference/admin-app/).
const referenceDir = fileURLToPath(new URL('../../mockup-reference/admin-app/', import.meta.url));
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
const readJson = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

type Composition = { title?: string; headings?: string[]; buttons?: string[]; tabs?: string[]; fields?: string[]; columns?: string[] };
export type RefScreen = {
  id: string;
  kind: 'view' | 'dialog' | 'studio';
  title: string;
  composition: Composition;
  snapshots: string[];
  roles?: Record<string, string[]>;
};
export type OpenerStep = string | { key: string };
/** `mock` answers one request of the page with fixed data, for a window that needs a state the demo data does not have. */
export type Opener = { view: string; steps: OpenerStep[] | null; note?: string; mock?: { url: string; body: unknown } };

export const catalog = readJson<{ fixedTime: string; screens: RefScreen[] }>(`${referenceDir}screens.json`);
export const layout = readJson<Record<string, Record<string, { overflowX: boolean; minFont: number; lowContrast: number }>>>(`${referenceDir}layout.json`);
export const measureSource = readFileSync(`${referenceDir}measure.js`, 'utf8');
/** Reference screen id -> route of the app (plan 28, section 2). */
export const appRoutes = readJson<Record<string, string>>(`${dataDir}app-routes.json`);
/** Window id (without `dlg-`) -> the actions that open it in the reference and must open it in the app. */
export const openers = readJson<Record<string, Opener>>(`${dataDir}dialog-openers.json`);

export const views = catalog.screens.filter((screen) => screen.kind === 'view');
export const dialogs = catalog.screens.filter((screen) => screen.kind === 'dialog');

export const sizes = [1366, 1920, 390] as const;
export const modes = ['light', 'dark', 'contrast', 'auto'] as const;
export type Mode = (typeof modes)[number];
export const languages = ['ru', 'en', 'kk', 'zh'] as const;
export const roles = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;
export type Role = (typeof roles)[number];

/** Reference picture of a screen for a size and a theme (the reference has no picture for «Как на компьютере»). */
export function snapshotOf(screen: RefScreen, size: number, mode: Mode): string | null {
  if (mode === 'auto') return null;
  const file = screen.snapshots.find((name) => new RegExp(`/${size}${mode === 'light' ? '' : `-${mode}`}\\.png$`).test(name));

  return file ? referenceDir + file : null;
}

/** The reference measures 360, 768, 1366, 1536 and 1920: the phone size 390 is compared with 360. */
export const layoutSize = (size: number) => (size === 390 ? '360' : String(size));

/**
 * Does the role have the screen in the reference? `roles` of a screen lists the roles that have a picture of it. A screen with no list belongs to the
 * owner of the account (the administrator), a portal screen (only the learner has a picture) is open to everyone because everyone can switch to the portal.
 */
export function sees(screen: RefScreen, role: Role): boolean {
  const listed = Object.keys(screen.roles ?? {});
  if (listed.length === 0) return role === 'admin';
  if (listed.length === 1 && listed[0] === 'learner') return true;

  return listed.includes(role);
}
