import { useState } from 'react';
import type { LongreadInfo } from '../../shared/api/longreads.js';

/** Which of the editor's windows is open. */
export function useEditorDialogs(startPreview: boolean) {
  const [collaborating, setCollaborating] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [detaching, setDetaching] = useState<LongreadInfo['placements'][number] | null>(null);
  const [placeError, setPlaceError] = useState(false);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  const [usedOpen, setUsedOpen] = useState(false), [resetOpen, setResetOpen] = useState(false);
  const [remove, setRemove] = useState<{ chapter: string; block?: string } | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState(startPreview);
  return {
    collaborating, setCollaborating, attaching, setAttaching, assigning, setAssigning, sharing, setSharing,
    savingTemplate, setSavingTemplate, detaching, setDetaching, placeError, setPlaceError, translationsOpen, setTranslationsOpen,
    usedOpen, setUsedOpen, resetOpen, setResetOpen, remove, setRemove, recovery, setRecovery, copied, setCopied, preview, setPreview,
  };
}
