import {
  getChecklistVoiceNoteBlob,
  getChecklistVoiceSettings,
  listChecklistVoiceNotes,
  removeChecklistVoiceNote,
  uploadChecklistVoiceNote,
} from '../shared/api/checklists.js';
import { answerItem, attachPhoto, finishCheck, removePhoto, requireSynced, signCheck } from '../shared/offline/checklistOffline.js';
import { recordSelfCheckPlace } from '../features/checklists-self/selfCheckPlace.js';
import type { ChecklistTakingApi } from './LearnerChecklistsPage.js';

/** The operations of the employee's own pass. The place of the check is recorded right before it is finished. */
export const signedInTakingApi: ChecklistTakingApi = {
  submit: (instanceId, itemId, input) => answerItem(instanceId, itemId, input),
  uploadPhoto: (instanceId, itemId, file) => attachPhoto(instanceId, itemId, file),
  removePhoto: (instanceId, itemId) => removePhoto(instanceId, itemId),
  sign: (instanceId, input) => signCheck(instanceId, input),
  finish: async (instanceId) => {
    // Everything answered without a network goes first: the place and the result are counted by the server.
    await requireSynced(instanceId);
    await recordSelfCheckPlace(instanceId);
    return finishCheck(instanceId);
  },
  voice: {
    list: (instanceId) => listChecklistVoiceNotes(instanceId),
    upload: (instanceId, itemId, blob, durationMs, replaceId) => uploadChecklistVoiceNote(instanceId, itemId, blob, durationMs, replaceId),
    blob: (instanceId, noteId) => getChecklistVoiceNoteBlob(instanceId, noteId),
    remove: (instanceId, noteId) => removeChecklistVoiceNote(instanceId, noteId),
    settings: (instanceId) => getChecklistVoiceSettings(instanceId),
  },
};
