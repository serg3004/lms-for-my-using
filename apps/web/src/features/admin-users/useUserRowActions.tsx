import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../shared/adminPage.js';
import { AccessTermDialog } from './AccessTermDialog.js';
import { ArchiveUserDialog, type PendingArchive } from './ArchiveUserDialog.js';
import { DeactivateUserDialog, type PendingDeactivation } from './DeactivateUserDialog.js';
import { LinkSendDialog } from './LinkSendDialog.js';
import { PersonDataDialog } from './PersonDataDialog.js';
import { TelegramSendDialog } from './TelegramSendDialog.js';
import { UserRightsDialog } from './UserRightsDialog.js';
import { userName, type AdminUserSummary } from './model.js';
import type { useAdminUserMutations } from './useAdminUserMutations.js';
import { usePasswordActions } from './usePasswordActions.js';

/**
 * The actions of one row of the people list and the windows they open: switch access, archive and restore, reset the password, the temporary
 * password, the second factor, the install link, Telegram, rights. The page keeps only the list; this keeps the questions and answers.
 */
export function useUserRowActions({ mutations, organizationId, canArchive, canRestore, canEnableTelegram, canPersonData, say }: {
  mutations: ReturnType<typeof useAdminUserMutations>;
  organizationId: string | null;
  canArchive: boolean;
  canRestore: boolean;
  canEnableTelegram: boolean;
  canPersonData: boolean;
  say: (message: string) => void;
}) {
  const { t } = useTranslation();
  const [deactivation, setDeactivation] = useState<PendingDeactivation | null>(null);
  const [archive, setArchive] = useState<PendingArchive | null>(null);
  const [restore, setRestore] = useState<AdminUserSummary | null>(null);
  const [archiveFailed, setArchiveFailed] = useState(false);
  const [telegram, setTelegram] = useState<AdminUserSummary | null>(null);
  const [link, setLink] = useState<AdminUserSummary | null>(null);
  const [rights, setRights] = useState<AdminUserSummary | null>(null);
  const [personData, setPersonData] = useState<AdminUserSummary | null>(null);
  const [accessTerm, setAccessTerm] = useState<AdminUserSummary | null>(null);
  const passwords = usePasswordActions(mutations, say);

  async function toggleStatus(user: AdminUserSummary) {
    if (user.status !== 'active') return mutations.toggleStatus(user);
    setDeactivation({ user, observerSessions: await mutations.loadObserverSessions(user) });
  }
  async function startArchive(user: AdminUserSummary) {
    setArchiveFailed(false);
    setArchive({ user, impact: await mutations.loadImpact(user) });
  }
  async function confirmArchive() {
    if (archive && await mutations.setStatus(archive.user, 'archived')) setArchive(null); else setArchiveFailed(true);
  }
  async function confirmRestore() {
    const user = restore;
    setRestore(null);
    if (user && !(await mutations.setStatus(user, 'active'))) say(t('security.restoreError'));
  }

  const dialogs: ReactNode = <>
    {personData ? <PersonDataDialog user={personData} onClose={() => setPersonData(null)} onForgotten={(message) => { setPersonData(null); say(message); void mutations.reload(); }} /> : null}
    {accessTerm ? <AccessTermDialog user={accessTerm} onClose={() => setAccessTerm(null)} onSaved={(message) => { setAccessTerm(null); say(message); }} /> : null}
    <LinkSendDialog user={link} onClose={() => setLink(null)} />
    <TelegramSendDialog user={telegram} organizationId={organizationId} canEnable={canEnableTelegram} onClose={() => setTelegram(null)} />
    {rights ? <UserRightsDialog user={rights} onClose={() => setRights(null)} /> : null}
    {passwords.dialogs}
    <DeactivateUserDialog pending={deactivation} onCancel={() => setDeactivation(null)} onConfirm={() => { const pending = deactivation; setDeactivation(null); if (pending) void mutations.toggleStatus(pending.user); }} />
    <ArchiveUserDialog pending={archive} error={archiveFailed} onCancel={() => setArchive(null)} onConfirm={() => void confirmArchive()} />
    <ConfirmDialog open={restore !== null} title={t('security.restoreTitle')} message={restore ? t('security.restoreIntro', { name: userName(restore) }) : ''} confirmLabel={t('security.restoreAction')} cancelLabel={t('admin.users.cancel', 'Cancel')} onCancel={() => setRestore(null)} onConfirm={() => void confirmRestore()} />
  </>;

  const rowProps = {
    onToggleStatus: (user: AdminUserSummary) => void toggleStatus(user), onResetPassword: passwords.setReset, onTemporaryPassword: passwords.setTemporary, onResetTwoFactor: passwords.setTwoFactor,
    onTelegram: setTelegram, onLink: setLink, onRights: setRights,
    onArchive: canArchive ? (user: AdminUserSummary) => void startArchive(user) : undefined,
    onRestore: canRestore ? setRestore : undefined,
    onPersonData: canPersonData ? setPersonData : undefined,
    onAccessTerm: canPersonData ? setAccessTerm : undefined,
  };
  return { dialogs, rowProps, showTemporary: passwords.showTemporary };
}
