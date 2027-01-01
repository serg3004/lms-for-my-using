import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadDraft, LongreadInfo } from '../../shared/api/longreads.js';
import { useSession } from '../../shared/session.js';
import { useBlockComments } from '../longread-comments/useBlockComments.js';
import { useSaveBlock } from '../longread-saved/useSaveBlock.js';
import { themeProps } from '../longread-theme/model.js';
import { blockLabel } from './editorButtons.js';
import { useEditorActions } from './useEditorActions.js';
import { useEditorDialogs } from './useEditorDialogs.js';
import { useEditorGallery } from './useEditorGallery.js';
import { useEditorPublishing } from './useEditorPublishing.js';
import { useEditorSelection } from './useEditorSelection.js';
import { useLongreadEditor } from './useLongreadEditor.js';
import { useLongreadPresence } from './useLongreadPresence.js';
import { useUnsavedGuard } from './useUnsavedGuard.js';

export type EditorSource = { initial: LongreadDraft; title: string; target: string; info: LongreadInfo | null; base: string; back: string; reload: () => void };

/** Everything the parts of the editor work with. */
export function useEditorModel(source: EditorSource) {
  const { initial, target } = source;
  const { t } = useTranslation();
  /** PR 551: the places are changed here (use in a course, take out of one); the answer replaces them without reloading the editor and its unsaved text. */
  const [info, setInfo] = useState(source.info);
  const [questionBusy, setQuestionBusy] = useState(false);
  const editor = useLongreadEditor(initial, questionBusy, target);
  const presence = useLongreadPresence(initial.longreadId, editor.refresh);
  const { currentUser } = useSession(), isAdmin = currentUser?.roles.includes('admin') ?? false;
  const exchangeId = currentUser && currentUser.id === (info?.createdBy ?? initial.createdBy) ? initial.longreadId : null;
  const publishing = useEditorPublishing(target, editor.revision, setInfo);
  const selection = useEditorSelection(editor, presence);
  const dialogs = useEditorDialogs(Boolean(selection.wantedChapter));
  useUnsavedGuard(editor.dirty);
  const actions = useEditorActions({ editor, presence, selection, initialSettings: initial.settings });
  const gallery = useEditorGallery(selection, actions);
  const comments = useBlockComments(initial.longreadId), keeper = useSaveBlock(initial.longreadId);
  const settings = editor.document.settings ?? initial.settings;
  return {
    ...source, ...publishing, ...selection, ...dialogs, ...actions, ...gallery,
    info, setInfo, questionBusy, setQuestionBusy, editor, presence, isAdmin, exchangeId, comments, keeper, settings,
    /** Files, images and exercises hang on the longread itself (or on its lesson when it is opened through a course), so they work without a course. */
    lessonId: target,
    look: themeProps(settings.theme),
    saved: !editor.dirty && editor.status === 'saved',
    label: (block: Parameters<typeof blockLabel>[1]) => blockLabel(t, block),
  };
}

export type EditorModel = ReturnType<typeof useEditorModel>;
