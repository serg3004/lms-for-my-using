import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { clearOfflineReading, offlineOwner, ownerUser } from './offline/readingStore.js';
import { syncOfflineProgress } from './offline/readingSync.js';
import { ApiClientError } from './apiClient.js';
import { getCurrentUser } from './api/auth.js';
import { followSignIn } from './deviceData.js';
import type { CurrentUser } from './api/types.js';
import i18next from 'i18next';
import { DEFAULT_LOCALE, supportedLocales } from '../i18n/index.js'; import { flushOutbox } from './offline/checklistOffline.js'; import { dropOutboxCopies, setOutboxOwner } from './offline/outbox.js';
import { SIGNED_OUT_EVENT } from './signedOut.js';

type SessionStatus = 'idle' | 'loading' | 'authenticated' | 'error';

type SessionContextValue = {
  currentUser: CurrentUser | null;
  error: unknown;
  status: SessionStatus;
  refreshUser: () => Promise<CurrentUser | null>;
  clearSession: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

type Sinks = { user: (user: CurrentUser | null) => void; error: (cause: unknown) => void; status: (status: SessionStatus) => void };

/** Asks who is signed in; an answer that arrives after a sign-out is dropped. */
function loadUser(stale: () => boolean, set: Sinks) {
  return getCurrentUser()
    .then(async (user) => {
      if (stale()) return null;
      const savedOwner = ownerUser(offlineOwner());
      if (savedOwner && savedOwner !== user.id) await clearOfflineReading().catch(() => undefined);
      const locale = supportedLocales.includes(user.locale as (typeof supportedLocales)[number]) ? user.locale : DEFAULT_LOCALE;
      void i18next.changeLanguage(locale);
      set.user(user);
      set.status('authenticated');
      return user;
    })
    .catch((cause: unknown) => {
      if (stale()) return null;
      if (cause instanceof ApiClientError && cause.status === 401) { dropOutboxCopies(); void clearOfflineReading().catch(() => undefined); }
      set.user(null);
      set.error(cause);
      set.status('error');
      return null;
    });
}

/** Follows the sign-in of the other tabs and sends what was saved offline. */
function useSignedInTab(authenticated: boolean, currentUser: CurrentUser | null) {
  useEffect(() => {
    if (!currentUser) return;
    return followSignIn(currentUser.id, Boolean(currentUser.viewAs), () => getCurrentUser().then((user) => user.id));
  }, [currentUser]);

  useEffect(() => {
    if (!authenticated || !currentUser || currentUser.viewAs) return;
    const sync = () => {
      if (document.visibilityState === 'visible') { void syncOfflineProgress(currentUser.id); void flushOutbox(); }
    };
    setOutboxOwner(currentUser.id); window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [authenticated, currentUser]);
}

export function SessionProvider({ authenticated, children }: { authenticated: boolean; children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState<SessionStatus>('idle');
  const requestRef = useRef<Promise<CurrentUser | null> | null>(null);
  // A sign-out makes every answer still on its way belong to the past.
  const era = useRef(0);

  const refreshUser = useCallback(() => {
    if (requestRef.current) return requestRef.current;

    setStatus('loading');
    setError(null);
    const asked = era.current;
    const request = loadUser(() => asked !== era.current, { user: setCurrentUser, error: setError, status: setStatus })
      .finally(() => {
        if (asked === era.current) requestRef.current = null;
      });
    requestRef.current = request;
    return request;
  }, []);

  const clearSession = useCallback(() => {
    era.current += 1;
    requestRef.current = null;
    setCurrentUser(null);
    setError(null);
    setStatus('idle');
    window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  }, []);

  useEffect(() => {
    if (authenticated && status === 'idle') void refreshUser();
  }, [authenticated, refreshUser, status]);

  useSignedInTab(authenticated, currentUser);

  const value = useMemo(
    () => ({ currentUser, error, status, refreshUser, clearSession }),
    [clearSession, currentUser, error, refreshUser, status],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used within SessionProvider');
  return session;
}

export function useOptionalSession() {
  return useContext(SessionContext);
}
