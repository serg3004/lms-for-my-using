import type { EditorChapter, EditorDocument } from './model.js';

function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => equal(value, right[index]));
  }
  const rightFields = right as Record<string, unknown>;
  const entries = Object.entries(left).filter(([, value]) => value !== undefined);
  return entries.length === Object.values(rightFields).filter((value) => value !== undefined).length
    && entries.every(([key, value]) => Object.hasOwn(rightFields, key) && equal(value, rightFields[key]));
}
const sameKeys = (left: { key: string }[], right: { key: string }[]) =>
  left.length === right.length && left.every(({ key }, index) => key === right[index]?.key);

class Overlap extends Error {}

function choose<T>(base: T, local: T, remote: T): T {
  if (equal(base, local)) return remote;
  if (equal(base, remote) || equal(local, remote)) return local;
  throw new Overlap();
}

function mergeChapter(base: EditorChapter, local: EditorChapter, remote: EditorChapter): EditorChapter {
  if (equal(base, local)) return remote;
  if (equal(base, remote)) return local;
  const { blocks: baseBlocks, ...baseFields } = base;
  const { blocks: localBlocks, ...localFields } = local;
  const { blocks: remoteBlocks, ...remoteFields } = remote;
  const fields = choose(baseFields, localFields, remoteFields);
  const blocks = sameKeys(baseBlocks, localBlocks) && sameKeys(baseBlocks, remoteBlocks)
    ? baseBlocks.map((block, index) => choose(block, localBlocks[index]!, remoteBlocks[index]!))
    : choose(baseBlocks, localBlocks, remoteBlocks);
  return { ...fields, blocks };
}

/** Rebase changes to distinct blocks. Conflicting edits and concurrent structural edits require review. */
export function mergeDraft(base: EditorDocument, local: EditorDocument, remote: EditorDocument): EditorDocument | null {
  try {
    return {
      settings: choose(base.settings, local.settings, remote.settings),
      chapters: sameKeys(base.chapters, local.chapters) && sameKeys(base.chapters, remote.chapters)
        ? base.chapters.map((chapter, index) => mergeChapter(chapter, local.chapters[index]!, remote.chapters[index]!))
        : choose(base.chapters, local.chapters, remote.chapters),
    };
  } catch (error) {
    if (error instanceof Overlap) return null;
    throw error;
  }
}
