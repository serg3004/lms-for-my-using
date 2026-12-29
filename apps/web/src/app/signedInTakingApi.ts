import {
  finishChecklistInstance,
  getChecklistVoiceNoteBlob,
  getChecklistVoiceSettings,
  listChecklistVoiceNotes,
  removeChecklistItemPhoto,
  removeChecklistVoiceNote,
  submitChecklistItemResult,
  uploadChecklistItemPhoto,
  uploadChecklistVoiceNote,
} from '../shared/api/checklists.js';
import { signChecklistInstance } from '../shared/api/checklistSignature.js';
import { recordSelfCheckPlace } from '../features/checklists-self/selfCheckPlace.js';
import type { ChecklistTakingApi } from './LearnerChecklistsPage.js';

/** The operations of the employee's own pass. The place of the check is recorded right before it is finished. */
export const signedInTakingApi: ChecklistTakingApi = {
  submit: (instanceId, itemId, input) => submitChecklistItemResult(instanceId, itemId, input),
  uploadPhoto: (instanceId, itemId, file) => uploadChecklistItemPhoto(instanceId, itemId, file),
  removePhoto: (instanceId, itemId) => removeChecklistItemPhoto(instanceId, itemId),
  sign: (instanceId, input) => signChecklistInstance(instanceId, input),
  finish: async (instanceId) => {
    await recordSelfCheckPlace(instanceId);
    return finishChecklistInstance(instanceId);
  },
  voice: {
    list: (instanceId) => listChecklistVoiceNotes(instanceId),
    upload: (instanceId, itemId, blob, durationMs, replaceId) => uploadChecklistVoiceNote(instanceId, itemId, blob, durationMs, replaceId),
    blob: (instanceId, noteId) => getChecklistVoiceNoteBlob(instanceId, noteId),
    remove: (instanceId, noteId) => removeChecklistVoiceNote(instanceId, noteId),
    settings: (instanceId) => getChecklistVoiceSettings(instanceId),
  },
};
