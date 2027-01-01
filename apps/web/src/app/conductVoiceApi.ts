import {
  getChecklistVoiceNoteBlob,
  getChecklistVoiceSettings,
  listChecklistVoiceNotes,
  removeChecklistVoiceNote,
  uploadChecklistVoiceNote,
} from '../shared/api/checklists.js';
import type { ChecklistVoiceApi } from '../features/checklist-conduct/checklistVoice.js';

/** PR 510: the observer records for the session's own check, the same way as the executor of a self-filled one. */
export const conductVoiceApi: ChecklistVoiceApi = {
  list: (instanceId) => listChecklistVoiceNotes(instanceId),
  upload: (instanceId, itemId, blob, durationMs, replaceId) => uploadChecklistVoiceNote(instanceId, itemId, blob, durationMs, replaceId),
  blob: (instanceId, noteId) => getChecklistVoiceNoteBlob(instanceId, noteId),
  remove: (instanceId, noteId) => removeChecklistVoiceNote(instanceId, noteId),
  settings: (instanceId) => getChecklistVoiceSettings(instanceId),
};
