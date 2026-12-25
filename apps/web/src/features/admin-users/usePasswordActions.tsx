import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { resetUserTwoFactor } from '../../shared/api/security.js';
import { ConfirmDialog } from '../../shared/adminPage.js';
import { ResetPasswordDialogs, TemporaryPasswordDialogs, type PasswordResetResult, type TemporaryPasswordResult } from './ResetPasswordDialogs.js';
import { userName, type AdminUserSummary } from './model.js';
import type { useAdminUserMutations } from './useAdminUserMutations.js';

/** The row actions that end in a password or a second factor: reset the password, issue a temporary one, reset the second factor. */
export function usePasswordActions(mutations: ReturnType<typeof useAdminUserMutations>, say: (message: string) => void) {
  const { t } = useTranslation();
  const [reset, setReset] = useState<AdminUserSummary | null>(null);
  const [resetResult, setResetResult] = useState<PasswordResetResult | null>(null);
  const [twoFactor, setTwoFactor] = useState<AdminUserSummary | null>(null);
  const [temporary, setTemporary] = useState<AdminUserSummary | null>(null);
  const [temporaryResult, setTemporaryResult] = useState<TemporaryPasswordResult | null>(null);

  async function confirmReset() {
    const user = reset;
    setReset(null);
    if (!user) return;
    try { setResetResult({ user, ...(await mutations.resetPassword(user)) }); }
    catch (error) { setResetResult({ user, error: error instanceof ApiClientError ? error.message : t('admin.users.resetPasswordFailed', 'Could not reset the password. Try again.') }); }
  }
  async function confirmTwoFactor() {
    const user = twoFactor;
    setTwoFactor(null);
    if (!user) return;
    try { await resetUserTwoFactor(user.id); say(t('securityPage.resetTwoFactorDone')); } catch { say(t('securityPage.resetTwoFactorError')); }
  }
  async function confirmTemporary() {
    const user = temporary;
    setTemporary(null);
    if (!user) return;
    try { setTemporaryResult({ user, ...(await mutations.issueTemporaryPassword(user)) }); } catch { setTemporaryResult({ user, error: t('security.tempError') }); }
  }

  const dialogs: ReactNode = <>
    <ResetPasswordDialogs pending={reset} result={resetResult} onConfirm={() => void confirmReset()} onCancel={() => setReset(null)} onClose={() => setResetResult(null)} />
    <TemporaryPasswordDialogs pending={temporary} result={temporaryResult} onConfirm={() => void confirmTemporary()} onCancel={() => setTemporary(null)} onClose={() => setTemporaryResult(null)} />
    <ConfirmDialog open={twoFactor !== null} title={t('securityPage.resetTwoFactor')} message={twoFactor ? t('securityPage.resetTwoFactorMessage', { name: userName(twoFactor) }) : ''} confirmLabel={t('securityPage.resetTwoFactor')} cancelLabel={t('admin.users.cancel', 'Cancel')} onCancel={() => setTwoFactor(null)} onConfirm={() => void confirmTwoFactor()} />
  </>;
  return { dialogs, setReset, setTemporary, setTwoFactor, showTemporary: setTemporaryResult };
}
