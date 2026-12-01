import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isLongreadImage, isLongreadAudio, isLongreadVideo, isLongreadFont, isLongreadAttachment, isLongreadAnimation, isLongreadLottie, normalizeFileId } from '../upload/public.js';

export async function checkLongreadFiles(db: Pick<Prisma.TransactionClient, 'courseMaterial'>, documentId: string, value: unknown, publishing = false) {
  const images = new Set<string>(), attachments = new Set<string>(), audio = new Set<string>(), video = new Set<string>(), fonts = new Set<string>(), animations = new Set<string>(), lotties = new Set<string>(); let missing = false;
  function reference(raw: unknown, target: Set<string>) {
    const id = normalizeFileId(raw); if (id) target.add(id); else missing = true;
  }
  function walk(raw: unknown) {
    if (Array.isArray(raw)) { raw.forEach(walk); return; }
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Record<string, unknown>;
    const content = item.content as Record<string, unknown> | undefined;
    if (item.kind === 'custom' && item.rightsConfirmed === true && typeof item.name === 'string') reference(item.fileId, fonts);
    if (item.type === 'lottie' && content?.fileId) reference(content.fileId, animations);
    // PR 590: the animation block keeps its file in the group of its kind (picture, Lottie data or looping video).
    if (item.type === 'animation') reference(content?.fileId, content?.kind === 'lottie' ? lotties : content?.kind === 'video' ? video : images);
    if (item.type === 'audio') reference(content?.fileId, audio);
    if (item.type === 'video') {
      if (content?.source === 'file') reference(content.fileId, video);
      if (content?.poster) reference((content.poster as { fileId?: unknown }).fileId, images);
    }
    if (item.type === 'embed' && !content?.source) missing = true;
    if (item.type === 'image') { const content = item.content as { fileId?: string | null }; const id = normalizeFileId(content?.fileId); if (id) images.add(id); else missing = true; }
    if (item.type === 'markedimage' || item.type === 'imagetext') { const id = normalizeFileId((content as { fileId?: string | null } | undefined)?.fileId); if (id) images.add(id); else missing = true; }
    // PR 594: every picture of a gallery, both sides of «before and after» and each step that has its own picture is a file of this longread.
    if (item.type === 'gallery') { const items = content?.items; if (Array.isArray(items)) items.forEach((entry) => { const id = normalizeFileId((entry as { fileId?: string | null })?.fileId); if (id) images.add(id); else missing = true; }); }
    if (item.type === 'beforeafter') for (const side of ['before', 'after'] as const) { const id = normalizeFileId((content?.[side] as { fileId?: string | null } | undefined)?.fileId); if (id) images.add(id); else missing = true; }
    if (item.type === 'stepsimage') { const steps = content?.steps; if (Array.isArray(steps)) steps.forEach((entry) => { const raw = (entry as { fileId?: string | null })?.fileId; if (raw) { const id = normalizeFileId(raw); if (id) images.add(id); else missing = true; } }); }
    if (item.type === 'linkpreview' && !(content as { url?: unknown } | undefined)?.url) missing = true;
    if (item.type === 'attachments') { const files = (item.content as { files?: { fileId: string }[] })?.files; if (!Array.isArray(files) || !files.length) missing = true; if (Array.isArray(files)) files.forEach((file) => { const id = normalizeFileId(file?.fileId); if (id) attachments.add(id); else missing = true; }); }
    if (item.type === 'section') {
      const background = content?.background as { kind?: string; fileId?: unknown; poster?: { fileId?: unknown } } | undefined;
      if (background?.kind === 'image') reference(background.fileId, images);
      if (background?.kind === 'video') {
        reference(background.fileId, video);
        reference(background.poster?.fileId, images);
      }
    }
    if (typeof item.type === 'string' && !['columns', 'tabs', 'accordion', 'table', 'section'].includes(item.type)) return;
    if (item.cover && typeof item.cover === 'object') { const id = normalizeFileId((item.cover as { fileId?: string }).fileId); if (id) images.add(id); else missing = true; }
    Object.values(item).forEach(walk);
  }
  walk(value);
  const ids = [...new Set([...images, ...attachments, ...audio, ...video, ...fonts, ...animations, ...lotties])];
  const files = ids.length ? await db.courseMaterial.findMany({ where: { id: { in: ids }, longreadDocumentId: documentId, deletedAt: null }, select: { id: true, mimeType: true, scanStatus: true, objectKey: true, status: true } }) : [];
  const invalid = files.length !== ids.length || files.some((file) => images.has(file.id) && !isLongreadImage(file.mimeType ?? '') || attachments.has(file.id) && !isLongreadAttachment(file.mimeType ?? '') || audio.has(file.id) && !isLongreadAudio(file.mimeType ?? '') || video.has(file.id) && !isLongreadVideo(file.mimeType ?? '') || fonts.has(file.id) && !isLongreadFont(file.mimeType ?? '') || animations.has(file.id) && !isLongreadAnimation(file.mimeType ?? '') || lotties.has(file.id) && !isLongreadLottie(file.mimeType ?? ''));
  if (!publishing) {
    if (invalid) throw new BadRequestException('File does not belong to this longread or has the wrong type');
    if (ids.length) await db.courseMaterial.updateMany({ where: { id: { in: ids }, longreadDocumentId: documentId }, data: { updatedAt: new Date() } });
    return [];
  }
  return missing || invalid || files.some((file) => file.scanStatus !== 'available' || !file.objectKey || file.status !== 'active')
    ? [{ code: 'file_unavailable' as const, message: 'Every referenced file must be uploaded, valid and scanned, and every embed must have an approved source before publishing' }] : [];
}
