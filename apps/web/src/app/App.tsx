import { Suspense, useCallback, useEffect, useState } from 'react';
import { Routes, useLocation } from 'react-router-dom';

import { canAccessPath, protectedPathPrefixes } from './navigationPolicy.js';
import { ProtectedRoute } from './ProtectedRoute.js';
import { RouteErrorBoundary } from './RouteErrorBoundary.js';
import { AdminRoutes } from './routes/AdminRoutes.js';
import { InstructorRoutes } from './routes/InstructorRoutes.js';
import { LearnerRoutes } from './routes/LearnerRoutes.js';
import { ManagerRoutes } from './routes/ManagerRoutes.js';
import { MentorRoutes } from './routes/MentorRoutes.js';
import { PublicRoutes } from './routes/PublicRoutes.js';
import { OfflineStrip, RouteLoading } from '../shared/shell/RouteStates.js'; import { OutboxBanner } from '../shared/offline/OutboxBanner.js';
import { UNDONE_EVENT } from '../shared/shell/undo.js';
import { UndoToast } from '../shared/shell/UndoToast.js';
import { ConfirmIdentityWindow } from '../shared/ConfirmIdentityWindow.js';
import { SessionProvider } from '../shared/session.js';
import { HelperLayer } from '../features/helper/HelperLayer.js';
import { PasswordExpiryNotice } from '../features/password-expiry/PasswordExpiryNotice.js';
import { ViewAsBanner } from '../features/view-as/ViewAsBanner.js';

export { getRootNavigationItems } from './navigationPolicy.js';

export function App() {
  const { pathname } = useLocation();
  const isAuthenticatedShell = protectedPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const canAccess = useCallback((user: Parameters<typeof canAccessPath>[1]) => canAccessPath(pathname, user), [pathname]);
  // After «Отменить» the open page is built anew, so that it shows what came back.
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    const reread = () => setRestored((count) => count + 1);
    window.addEventListener(UNDONE_EVENT, reread);
    return () => window.removeEventListener(UNDONE_EVENT, reread);
  }, []);

  return (
    <SessionProvider authenticated={isAuthenticatedShell}>
    <ViewAsBanner />
    {isAuthenticatedShell ? <PasswordExpiryNotice /> : null}
    {isAuthenticatedShell ? <HelperLayer /> : null}
    {isAuthenticatedShell ? <UndoToast /> : null}
    {isAuthenticatedShell ? <ConfirmIdentityWindow /> : null}
    {isAuthenticatedShell ? <><OfflineStrip /><OutboxBanner /></> : null}
    <ProtectedRoute protectedPathPrefixes={[...protectedPathPrefixes]} canAccess={canAccess}>
      <RouteErrorBoundary key={restored}>
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            {AdminRoutes()}
            {ManagerRoutes()}
            {InstructorRoutes()}
            {MentorRoutes()}
            {LearnerRoutes()}
            {PublicRoutes()}
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </ProtectedRoute>
    </SessionProvider>
  );
}
