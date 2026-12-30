import { createContext, useContext } from 'react';

import type { OrgIndex } from './model.js';

/** What every part of the screen «Организационная структура» gets: the data, the chosen department and the ways to act. */
export type OrgScreen = {
  index: OrgIndex;
  organizationId: string;
  selectedId: string | null;
  select: (id: string) => void;
  /** Runs a change, shows its message or error and reads the data again; false when it failed. */
  act: (change: () => Promise<unknown>, done?: string) => Promise<boolean>;
  openNewDepartment: (parentId: string | null) => void;
  openTransfer: (userIds?: string[], into?: string) => void;
};

export const OrgContext = createContext<OrgScreen | null>(null);

export function useOrg(): OrgScreen {
  const screen = useContext(OrgContext);
  if (!screen) throw new Error('OrgContext is missing');
  return screen;
}
