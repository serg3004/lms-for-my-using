import { useTranslation } from 'react-i18next';
import type { LongreadImage } from '../../shared/api/longreads.js';
import { ContinueEditor } from '../longread-progress/ContinueEditor.js';
import { ExerciseEditor } from '../longread-exercises/ExerciseEditor.js';
import { AttachmentEditor, ImageFields } from '../longread-files/FileEditors.js';
import { AudioEditor, VideoEditor, EmbedEditor } from '../longread-media/MediaEditors.js';
import { VisualEditor } from '../longread-visual/VisualEditors.js';
import { isVisualType } from '../longread-visual/model.js';
import type { EditorBlock } from './model.js';

/** PR 639: blocks whose editor is a form (tasks, media, lists of items); the page shows what the reader will see. */
export const hasForm = (type: string) => ['continue', 'exercise', 'audio', 'video', 'embed', 'attachments'].includes(type) || isVisualType(type);

type ExerciseState = Pick<Parameters<typeof ExerciseEditor>[0], 'ready' | 'revision' | 'adoptRevision' | 'onBusy'>;

/** The fields of the chosen block, right in its card: a picture, or the form of a block that has one. */
export function BlockFields({ block, lessonId, exercise, update }: {
  block: EditorBlock; lessonId: string; exercise: ExerciseState; update: (change: (item: EditorBlock) => EditorBlock) => void;
}) {
  const { t } = useTranslation();
  return <section className="lr-block-fields" aria-label={t(`longread.types.${block.type}`)}>{fields()}</section>;

  function fields() {
    const change = (content: Record<string, unknown>) => update((item) => ({ ...item, content }));
    if (block.type === 'image') return <ImageFields key={block.key} lessonId={lessonId} image={block.content as unknown as LongreadImage} inBlockSettings
      onReplace={(type, content) => update((item) => item.type === 'image' && item.content.fileId === block.content.fileId ? { ...item, type, content } : item)}
      onChange={(patch) => update((item) => ({ ...item, content: { ...item.content, ...patch } }))} />;
    if (block.type === 'continue') return <ContinueEditor content={block.content} onChange={change} />;
    if (block.type === 'exercise') return <ExerciseEditor key={block.key} lessonId={lessonId} content={block.content} onChange={change} {...exercise} />;
    if (block.type === 'audio') return <AudioEditor lessonId={lessonId} content={block.content} onChange={change} />;
    if (block.type === 'video') return <VideoEditor lessonId={lessonId} content={block.content} onChange={change} />;
    if (block.type === 'embed') return <EmbedEditor lessonId={lessonId} content={block.content} onChange={change} />;
    if (block.type === 'attachments') return <AttachmentEditor lessonId={lessonId} files={block.content.files as { fileId: string; label?: string }[]} onChange={(next) => update((item) => ({ ...item, content: { files: next(item.content.files as { fileId: string; label?: string }[]) } }))} />;
    if (isVisualType(block.type)) return <VisualEditor lessonId={lessonId} target={lessonId} type={block.type} content={block.content} onChange={change} />;
    return null;
  }
}
