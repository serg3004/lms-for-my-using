import type { TFunction } from 'i18next';

/** Stage 27.18: the sending of a check is refused until the place or the photo that the organization asks for exists. */
export function completeBlockMessage(message: string, t: TFunction): string | null {
  if (message.startsWith('The place of the check is required')) return t('checklistSessions.conduct.geoRequiredBlock', 'The check cannot be sent without the place. Allow the location in the browser and press Complete again, or ask an administrator to record the place.');
  if (message.startsWith('A photo made on the spot is required')) return t('checklistSessions.conduct.photoRequiredBlock', 'The check cannot be sent without a photo made on the spot. Attach a photo to any criterion and press Complete again.');
  if (message.startsWith('The sheet has to be signed')) return t('checklists.sign.needed');
  return null;
}
