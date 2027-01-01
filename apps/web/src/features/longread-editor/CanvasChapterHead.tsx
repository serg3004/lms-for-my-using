import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreMenu } from '../../shared/ui.js';
import { chapterHash } from '../longread-reader/model.js';
import { menuAction } from './editorButtons.js';
import type { EditorModel } from './useEditorModel.js';

type Feedback = { chapterKey: string; copied: boolean };

/** Copies the learner's address of the chapter and remembers whether it worked. */
function useChapterLink(m: EditorModel) {
  const [feedback, setFeedback] = useState<Feedback>();
  const { info, target, chapter } = m;
  const copy = async (anchor: string) => {
    const path = info ? `/learn/longreads/${encodeURIComponent(info.id)}` : `/learn/lessons/${encodeURIComponent(target)}`;
    const url = new URL(`${path}${chapterHash(anchor)}`, window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setFeedback({ chapterKey: chapter.key, copied: true });
    } catch {
      setFeedback({ chapterKey: chapter.key, copied: false });
    }
  };
  return { feedback: feedback?.chapterKey === chapter.key ? feedback : undefined, copy };
}

/** The number and name of the open chapter with what can be done to it. */
export function CanvasChapterHead({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const link = useChapterLink(m);
  const { chapter, chapters, chapterIndex, chapterLock, editor, presence } = m;
  const anchor = chapter.hidden ? undefined : editor.chapterAnchor(chapter.key);
  const holdChapter = () => presence.edit('chapter', editor.serverId(chapter.key));
  return <>
    <div className="lr-chapter-banner">
      <p className="lr-chapter-eyebrow">{t('longreadPanel.chapterOf', { number: chapterIndex + 1, total: chapters.length })}</p>
      <div className="lr-chapter-heading">
        <input id="lr-chapter-title" aria-label={t('longread.chapterTitle')} ref={input} value={chapter.title} maxLength={200}
          readOnly={!!chapterLock} onFocus={() => { if (!chapterLock) holdChapter(); }}
          aria-invalid={!chapter.title.trim()} onChange={(event) => { holdChapter(); m.updateChapter((item) => ({ ...item, title: event.target.value })); }} />
        {!chapterLock && <MoreMenu label={t('longread.chapterActions')}>
          {menuAction(t('longread.rename'), () => requestAnimationFrame(() => requestAnimationFrame(() => input.current?.focus())))}
          {menuAction(t('longread.up'), () => m.moveChapter(chapter.key, -1), chapterIndex === 0)}
          {menuAction(t('longread.down'), () => m.moveChapter(chapter.key, 1), chapterIndex === chapters.length - 1)}
          {menuAction(t(chapter.hidden ? 'longread.show' : 'longread.hide'), m.toggleChapterHidden)}
          {menuAction(t('longread.duplicate'), m.duplicateChapter, !m.canDuplicate)}
          {menuAction(t('longreadReader.copyChapterLink'), () => { if (anchor) void link.copy(anchor); }, !anchor)}
          {menuAction(t('longread.delete'), () => m.setRemove({ chapter: chapter.key }), chapters.length === 1)}
        </MoreMenu>}
      </div>
    </div>
    {link.feedback && <p role="status">{t(link.feedback.copied ? 'longreadReader.chapterLinkCopied' : 'longreadReader.chapterLinkError')}</p>}
  </>;
}
