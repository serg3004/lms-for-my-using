import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FileStatus, UploadPicker } from '../longread-files/FileEditors.js';
import { ImageThumb, UploadedPicker } from '../longread-files/ImagePick.js';
import { LongreadMediaContext } from '../longread-files/Media.js';
import type { VisualBlockType } from './model.js';

export type Content = Record<string, unknown>;
export type Props = { lessonId: string; target: string; type: VisualBlockType; content: Content; onChange: (content: Content) => void };
export const btn = 'admin-btn admin-btn--secondary';

export function Row({ index, total, onMove, onRemove, removeDisabled, children }: { index: number; total: number; onMove: (delta: number) => void; onRemove: () => void; removeDisabled?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return <fieldset className="admin-card" style={{ minWidth: 0, marginBlock: 12, padding: 12 }}>
    <legend>{index + 1}</legend>
    {children}
    <div className="admin-table-actions" role="group">
      <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(-1)}>{t('longread.up')}</button>
      <button type="button" className={btn} disabled={index === total - 1} onClick={() => onMove(1)}>{t('longread.down')}</button>
      <button type="button" className={btn} disabled={removeDisabled} onClick={onRemove}>{t('longread.delete')}</button>
    </div>
  </fieldset>;
}
export const text = (label: string, id: string, value: string, max: number, onChange: (value: string) => void) => <><label htmlFor={id}>{label}</label><input id={id} value={value} maxLength={max} style={{ width: '100%' }} onChange={(event) => onChange(event.target.value)} /></>;

/** The picture of a block (PR 635): seen at once, replaced by choosing or dropping a file, chosen from the uploaded ones, removed. */
export function Image({ lessonId, fileId, onPick, onRemove, onPage = false }: { lessonId: string; fileId: string | null; onPick: (fileId: string) => void; onRemove: () => void; /** The page already shows this picture, so the settings do not show it a second time. */ onPage?: boolean }) {
  const { t } = useTranslation();
  return <LongreadMediaContext.Provider value={{ lessonId, version: null }}>
    {fileId && !onPage && <ImageThumb fileId={fileId} />}
    <UploadPicker lessonId={lessonId} image onCreated={(files) => onPick(files[0]!.id)} />
    <UploadedPicker lessonId={lessonId} current={fileId} onPick={onPick} />
    {fileId && <><FileStatus lessonId={lessonId} fileId={fileId} onDelete={onRemove} /><button type="button" className={btn} style={{ minHeight: 44 }} onClick={onRemove}>{t('longreadFiles.removeImage')}</button></>}
  </LongreadMediaContext.Provider>;
}
