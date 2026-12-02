import { describe, expect, it } from 'vitest';
import { mergeDraft } from './mergeDraft.js';
import type { EditorDocument } from './model.js';

const draft = (a: string, b: string): EditorDocument => ({ chapters: [{
  key: 'chapter', title: 'Chapter', hidden: false, blocks: [a, b].map((text, index) => ({
    key: String(index), type: 'paragraph', schemaVersion: 1, title: null, hidden: false, content: { runs: [{ text }] },
  })),
}] });

describe('longread collaboration', () => {
  it('keeps changes to different blocks', () => {
    expect(mergeDraft(draft('A', 'B'), draft('local', 'B'), draft('A', 'remote'))).toEqual(draft('local', 'remote'));
  });

  it('ignores the property order of content returned by the database', () => {
    const base = draft('A', 'B');
    const local = draft('Local', 'B');
    const remote = draft('A', 'Remote');
    base.chapters[0]!.blocks[0]!.content = { runs: [{ text: 'A', bold: true }] };
    remote.chapters[0]!.blocks[0]!.content = { runs: [{ bold: true, text: 'A' }] };
    expect(mergeDraft(base, local, remote)).toEqual(draft('Local', 'Remote'));
  });

  it('keeps the conflict for divergent changes to the same block', () => {
    expect(mergeDraft(draft('A', 'B'), draft('local', 'B'), draft('remote', 'B'))).toBeNull();
  });
});
