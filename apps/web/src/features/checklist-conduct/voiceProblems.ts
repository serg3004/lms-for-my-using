import type { TFunction } from 'i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { VoiceRecordingError } from './checklistVoice.js';

/** No answer from the server at all: a failed fetch is a plain TypeError, a timeout is 408, an upload that broke off is status 0. */
const isOffline = (error: unknown) => !(error instanceof ApiClientError) || error.status === 0 || error.status === 408;

/** What went wrong with the server call, in words the person can act on. */
export function uploadProblem(error: unknown, t: TFunction, max: number): string {
  if (isOffline(error)) return t('voiceNote.errorOffline', 'No connection. Your recording is kept: check the internet and press "Send" again.');
  if (error instanceof ApiClientError) {
    if (error.status === 409) return t('voiceNote.errorLimit', 'There are already {{max}} recordings here. Delete one to add another.', { max });
    if (error.status === 400 || error.status === 403) return t('voiceNote.errorClosed', 'The recording was not saved: the check can no longer be changed, or recording sound was turned off.');
  }
  return t('voiceNote.errorUpload', 'The recording was not sent. It is kept: press "Send" to try again.');
}

/** Why the recording did not start or broke off. */
export function recordingProblem(error: unknown, t: TFunction) {
  const code = error instanceof VoiceRecordingError ? error.problem : 'failed';
  if (code === 'denied') return t('voiceNote.errorDenied', 'No access to the microphone. Allow it in the site settings of your browser (the lock icon next to the address) and press "Try again".');
  return code === 'no-microphone'
    ? t('voiceNote.errorNoMicrophone', 'No microphone was found. Connect one and press "Try again".')
    : t('voiceNote.errorFailed', 'The recording stopped because of an error. Press "Try again".');
}

export function deleteProblem(error: unknown, t: TFunction) {
  return error instanceof ApiClientError && error.status === 403
    ? t('voiceNote.errorNotAuthor', 'Only the author can delete a recording.')
    : t('voiceNote.errorDelete', 'The recording could not be deleted. Check the connection and try again.');
}
