import { useEffect, useState } from 'react';
import { createChecklistOrgTemplate } from '../../../shared/api/checklists.js';
import { getChecklistInputPolicy, type ChecklistInputPolicy } from '../../../shared/api/voicePolicy.js';
import type { ChecklistPhotoSummary, ChecklistSummary } from '../../../shared/api/types.js';

/** PR 511: what the organization allows; until it is known a mode is not forbidden here (the server decides). */
function useInputPolicy() {
  const [policy, setPolicy] = useState<ChecklistInputPolicy | null>(null);
  useEffect(() => { getChecklistInputPolicy().then(setPolicy).catch(() => setPolicy(null)); }, []);
  return policy;
}

function useTemplateSave(checklistId: string) {
  const [templateState, setTemplateState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  async function saveAsTemplate() {
    setTemplateState('saving');
    try {
      await createChecklistOrgTemplate(checklistId);
      setTemplateState('saved');
    } catch {
      setTemplateState('error');
    }
  }
  return { templateState, saveAsTemplate };
}

/** The windows and small states around the sheet. */
export function useBuilderExtras(checklist: ChecklistSummary) {
  const inputPolicy = useInputPolicy();
  const template = useTemplateSave(checklist.id);
  // PR 421: the extra pictures (the field owns the saving; the preview shows the same list).
  const [sheetPhotos, setSheetPhotos] = useState<ChecklistPhotoSummary[]>(checklist.photos ?? []);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [scaleManagerOpen, setScaleManagerOpen] = useState(false);
  return { inputPolicy, ...template, sheetPhotos, setSheetPhotos, previewOpen, setPreviewOpen, scaleManagerOpen, setScaleManagerOpen };
}
