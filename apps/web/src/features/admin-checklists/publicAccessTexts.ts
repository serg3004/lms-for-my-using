import type { TFunction } from 'i18next';

import type { ChecklistPublicAccessMode } from '../../shared/api/types.js';

/** What waits for the person's confirmation. */
export type PendingPublicAccess = { kind: 'access'; access: ChecklistPublicAccessMode } | { kind: 'reissue' } | null;

export const publicAccessModeLabel = (t: TFunction, mode: ChecklistPublicAccessMode) => ({
  off: t('admin.checklists.publicAccess.mode.off', 'Off'),
  registered: t('admin.checklists.publicAccess.mode.registered', 'Only registered users'),
  everyone: t('admin.checklists.publicAccess.mode.everyone', 'Everyone, even unregistered'),
})[mode];

export const publicAccessModeHint = (t: TFunction, mode: ChecklistPublicAccessMode) => ({
  off: t('admin.checklists.publicAccess.modeHint.off', 'The link and every printed QR code stop working.'),
  registered: t('admin.checklists.publicAccess.modeHint.registered', 'The link opens for signed-in employees of your organization; others are asked to sign in.'),
  everyone: t('admin.checklists.publicAccess.modeHint.everyone', 'Anyone who has the link can take the checklist without an account; they leave a name and a code from a picture.'),
})[mode];

function pendingMessage(t: TFunction, pending: PendingPublicAccess) {
  if (!pending) return null;
  if (pending.kind === 'reissue') {
    return t('admin.checklists.publicAccess.confirm.reissue', 'A new link will be created. The old link and every QR code already printed or shared stop working at once, and passes that guests have started with the old link will no longer be accepted. This cannot be undone.');
  }
  if (pending.access === 'off') {
    return t('admin.checklists.publicAccess.confirm.off', 'The link and every printed QR code stop working at once, and passes that guests have started will no longer be accepted. You can switch it on again later; the same link will work again.');
  }
  if (pending.access === 'everyone') {
    return t('admin.checklists.publicAccess.confirm.everyone', 'The checklist will be open to anyone on the internet who has the link. Answers are accepted without an account, only a name and a code from a picture are asked. Share the link only where that is acceptable, and check the results regularly.');
  }
  return t('admin.checklists.publicAccess.confirm.registered', 'Employees who open the link or scan the QR code and are signed in can take the checklist. Everyone else is asked to sign in first.');
}

function pendingTitle(t: TFunction, pending: PendingPublicAccess) {
  if (pending?.kind === 'reissue') return t('admin.checklists.publicAccess.confirmTitle.reissue', 'Reissue the link?');
  return pending?.access === 'off'
    ? t('admin.checklists.publicAccess.confirmTitle.off', 'Switch off access by link?')
    : t('admin.checklists.publicAccess.confirmTitle.on', 'Switch on access by link?');
}

function pendingLabel(t: TFunction, pending: PendingPublicAccess) {
  if (pending?.kind === 'reissue') return t('admin.checklists.publicAccess.reissue', 'Reissue the link');
  return pending?.access === 'off'
    ? t('admin.checklists.publicAccess.switchOff', 'Switch off')
    : t('admin.checklists.publicAccess.switchOn', 'Switch on');
}

/** Everything the confirmation window says about the waiting change. */
export function publicAccessConfirmProps(t: TFunction, pending: PendingPublicAccess) {
  return {
    confirmLabel: pendingLabel(t, pending),
    danger: pending?.kind === 'reissue' || (pending?.kind === 'access' && pending.access !== 'registered'),
    message: pendingMessage(t, pending),
    open: pending !== null,
    title: pendingTitle(t, pending),
  };
}
