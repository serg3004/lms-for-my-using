import { lazy } from 'react';
import { Route } from 'react-router-dom';

import { ForbiddenPage } from '../ForbiddenPage.js';
import { NotFoundPage } from '../NotFoundPage.js';

const EmployeeCardPage = lazy(() => import('../EmployeeCardPage.js').then((m) => ({ default: m.EmployeeCardPage })));
const BadgePage = lazy(() => import('../BadgePage.js').then((m) => ({ default: m.BadgePage })));
const QrConfirmPage = lazy(() => import('../QrConfirmPage.js').then((m) => ({ default: m.QrConfirmPage })));
const LoginPage = lazy(() => import('../LoginPage.js').then((m) => ({ default: m.LoginPage })));
const ActivatePage = lazy(() => import('../ActivatePage.js').then((m) => ({ default: m.ActivatePage })));
const InstallPage = lazy(() => import('../InstallPage.js').then((m) => ({ default: m.InstallPage })));
const PasswordResetPage = lazy(() => import('../PasswordResetPage.js').then((m) => ({ default: m.PasswordResetPage })));
const WorkplaceLandingPage = lazy(() => import('../WorkplaceLandingPage.js').then((m) => ({ default: m.WorkplaceLandingPage })));
const PublicChecklistPage = lazy(() => import('../PublicChecklistPage.js').then((m) => ({ default: m.PublicChecklistPage })));
const ProfilePage = lazy(() => import('../ProfilePage.js').then((m) => ({ default: m.ProfilePage })));
const VerifyCertificatePage = lazy(() => import('../VerifyCertificatePage.js').then((m) => ({ default: m.VerifyCertificatePage })));
const PublicHomePage = lazy(() => import('../PublicHomePage.js').then((m) => ({ default: m.PublicHomePage })));

export function PublicRoutes() {
  return <>
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/qr-login" element={<QrConfirmPage />} />
    <Route path="/badge" element={<BadgePage />} />
    <Route path="/employee-card" element={<EmployeeCardPage />} />
    <Route path="/activate" element={<ActivatePage />} />
    <Route path="/install" element={<InstallPage />} />
    <Route path="/verify" element={<VerifyCertificatePage />} />
    <Route path="/verify/:code" element={<VerifyCertificatePage />} />
    <Route path="/password-reset" element={<PasswordResetPage />} />
    <Route path="/invitation" element={<PasswordResetPage mode="invitation" />} />
    <Route path="/c/:token" element={<PublicChecklistPage />} />
    <Route path="/w/:token" element={<WorkplaceLandingPage />} />
    <Route path="/" element={<PublicHomePage />} />
    <Route path="/403" element={<ForbiddenPage />} />
    <Route path="*" element={<NotFoundPage />} />
  </>;
}
