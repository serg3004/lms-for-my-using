import { useRef } from 'react';
import type { TFunction } from 'i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import type { LibraryFolder } from '../../shared/api/libraryFolders.js';
import { KIND_LOOK, formatSize, kindOf } from './materialKinds.js';

/** The drop zone and the list of the files that are picked (the title is asked only when there is one file). */
export function FilePicker({ files, onPick, onRemove, title, onTitle, t }: {
  files: File[];
  onPick: (list: FileList | File[]) => void;
  onRemove: (index: number) => void;
  title: string;
  onTitle: (next: string) => void;
  t: TFunction;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <label className="lr-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onPick(event.dataTransfer.files); }}>
        <input multiple onChange={(event) => { if (event.target.files) onPick(event.target.files); event.target.value = ''; }} ref={input} type="file" />
        <LineIcon name="upload" />
        <b>{t('learn.mat.dropTitle')}</b>
        <small>{t('learn.mat.dropHint')}</small>
      </label>
      {files.length > 0 ? (
        <div className="lr-hist" style={{ marginTop: 14 }}>
          {files.map((file, index) => {
            const type = kindOf(file.name);
            return (
              <div key={`${file.name}:${file.size}`}>
                <span aria-hidden="true" className="lr-tile" style={{ background: KIND_LOOK[type].color }}><LineIcon name={KIND_LOOK[type].icon} /></span>
                <div><b>{file.name}</b><small>{t(`learn.mat.type.${type}`)} · {formatSize(file.size, false, t)}</small></div>
                <button aria-label={t('learn.mat.removeFile')} className="lr-iconbtn" onClick={() => onRemove(index)} type="button"><LineIcon name="x" size={16} /></button>
              </div>
            );
          })}
        </div>
      ) : null}
      {files.length === 1 ? <div className="lr-field" style={{ marginTop: 14 }}><label htmlFor="add-title">{t('learn.mat.titleOptional')}</label><input className="lr-input" id="add-title" onChange={(event) => onTitle(event.target.value)} placeholder={t('learn.mat.titleOptionalPh')} value={title} /></div> : null}
    </>
  );
}

/** The fields of a link. */
export function LinkFields({ url, title, onUrl, onTitle, t }: { url: string; title: string; onUrl: (next: string) => void; onTitle: (next: string) => void; t: TFunction }) {
  return (
    <>
      <div className="lr-field"><label htmlFor="add-url">{t('learn.mat.linkUrl')}</label><input className="lr-input" id="add-url" onChange={(event) => onUrl(event.target.value)} placeholder="https://…" value={url} /></div>
      <div className="lr-field"><label htmlFor="add-link-title">{t('learn.mat.linkTitle')}</label><input className="lr-input" id="add-link-title" onChange={(event) => onTitle(event.target.value)} placeholder={t('learn.mat.linkTitlePh')} value={title} /></div>
    </>
  );
}

/** «Файл» or «Ссылка». */
export function ModeTabs({ mode, onMode, t }: { mode: 'file' | 'link'; onMode: (next: 'file' | 'link') => void; t: TFunction }) {
  return (
    <div className="lr-seg" role="tablist" style={{ marginBottom: 16 }}>
      <button aria-selected={mode === 'file'} onClick={() => onMode('file')} role="tab" type="button"><LineIcon name="upload" size={18} />{t('learn.mat.modeFile')}</button>
      <button aria-selected={mode === 'link'} onClick={() => onMode('link')} role="tab" type="button"><LineIcon name="link" size={18} />{t('learn.mat.modeLink')}</button>
    </div>
  );
}

/** The folder to put the material in and a short description. */
export function FolderAndNote({ folders, folder, onFolder, description, onDescription, t }: {
  folders: readonly LibraryFolder[]; folder: string; onFolder: (id: string) => void; description: string; onDescription: (next: string) => void; t: TFunction;
}) {
  return (
    <>
      <div className="lr-fgrid">
        <div className="lr-field"><label htmlFor="add-folder">{t('learn.mat.folder')}</label>
          <select className="lr-input" id="add-folder" onChange={(event) => onFolder(event.target.value)} value={folder}>
            <option value="">{t('learn.mat.noFolder')}</option>
            {folders.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
      </div>
      <div className="lr-field"><label htmlFor="add-desc">{t('learn.mat.description')}</label><textarea className="lr-input" id="add-desc" onChange={(event) => onDescription(event.target.value)} placeholder={t('learn.mat.descPh')} value={description} /></div>
    </>
  );
}
