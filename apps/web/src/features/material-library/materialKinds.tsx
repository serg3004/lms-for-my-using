import type { TFunction } from 'i18next';

import type { LibraryMaterial, MaterialType } from '../../shared/api/materialLibrary.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';

/** Stage 28.3: the look of each kind of material, as in the reference (an icon on a colour). */
export const KIND_LOOK: Record<MaterialType, { icon: LineIconName; color: string }> = {
  pdf: { icon: 'file', color: '#b91c1c' },
  doc: { icon: 'file', color: '#0369a1' },
  xls: { icon: 'sheet', color: '#067647' },
  ppt: { icon: 'slides', color: '#d97706' },
  img: { icon: 'image', color: '#be185d' },
  video: { icon: 'video', color: '#6d28d9' },
  zip: { icon: 'zip', color: '#667085' },
  link: { icon: 'link', color: '#4f46e5' },
};

export function kindOf(name: string): MaterialType {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  const table: Record<string, MaterialType> = {
    pdf: 'pdf', doc: 'doc', docx: 'doc', txt: 'doc', rtf: 'doc', odt: 'doc', xls: 'xls', xlsx: 'xls', csv: 'xls', ppt: 'ppt', pptx: 'ppt',
    png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img', svg: 'img', mp4: 'video', mov: 'video', webm: 'video', avi: 'video', mp3: 'video',
    zip: 'zip', rar: 'zip', '7z': 'zip',
  };
  return table[extension] ?? 'doc';
}

/** «410 КБ», «2.4 МБ», «Ссылка». */
export function formatSize(sizeBytes: number | null, link: boolean, t: TFunction): string {
  if (link) return t('learn.mat.linkWord');
  const megabytes = (sizeBytes ?? 0) / 1_048_576;
  if (megabytes < 1) return `${Math.max(1, Math.round(megabytes * 1024))} ${t('learn.mat.kb')}`;
  return `${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} ${t('learn.mat.mb')}`;
}

export function KindCover({ type, className }: { type: MaterialType; className: string }) {
  const look = KIND_LOOK[type];
  return <span aria-hidden="true" className={className} style={{ background: `linear-gradient(135deg, ${look.color}, ${look.color}bb)` }}><LineIcon name={look.icon} /></span>;
}

export function materialSubtitle(material: LibraryMaterial, t: TFunction): string {
  return `${t(`learn.mat.type.${material.type}`)} · ${formatSize(material.sizeBytes, material.kind === 'link', t)}`;
}
