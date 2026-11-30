import { describe, expect, it } from 'vitest';

import { longreadPackageModelSchema, longreadPackageSettingsSchema, PACKAGE_BLOCK_MODES, PACKAGE_BLOCK_SUPPORT, PACKAGE_PLACEHOLDER_REASONS, packageResourceSchema } from './longread-package.js';

const model = {
  modelVersion: 1, profile: 'scorm2004', identifier: 'longread-1', title: 'Допуск к станку', language: 'ru', settings: { viewDays: 30, blockPrint: true },
  pages: [{ id: 'p1', title: 'Глава 1', anchor: 'a1', blocks: [{ type: 'paragraph', mode: 'page' }, { type: 'flashcards', mode: 'script' }], resourceIds: ['r1'] }],
  resources: [{ id: 'r1', kind: 'animation', fileName: 'loop.webp', mimeType: 'image/webp', sizeBytes: 2048, path: 'assets/loop.webp' }],
};

describe('longread package model (PR 561)', () => {
  it('accepts a model of one version for every profile, animations and video loops as local files', () => {
    for (const profile of ['scorm12', 'scorm2004', 'xapi']) expect(longreadPackageModelSchema.safeParse({ ...model, profile }).success).toBe(true);
    const loop = { id: 'r2', kind: 'video', fileName: 'loop.mp4', mimeType: 'video/mp4', sizeBytes: 9, path: 'assets/loop.mp4' };
    expect(longreadPackageModelSchema.safeParse({ ...model, resources: [...model.resources, loop], pages: [{ ...model.pages[0], resourceIds: ['r1', 'r2'] }] }).success).toBe(true);
  });

  it('refuses an unknown profile, a page that uses a missing resource and a repeated resource id', () => {
    expect(longreadPackageModelSchema.safeParse({ ...model, profile: 'cmi5' }).success).toBe(false);
    expect(longreadPackageModelSchema.safeParse({ ...model, pages: [{ ...model.pages[0], resourceIds: ['nope'] }] }).success).toBe(false);
    expect(longreadPackageModelSchema.safeParse({ ...model, resources: [model.resources[0], model.resources[0]] }).success).toBe(false);
    expect(longreadPackageModelSchema.safeParse({ ...model, pages: [] }).success).toBe(false);
  });

  it('never points to an outside address: only relative paths inside the package', () => {
    for (const path of ['https://cdn.example.com/a.png', 'http://x/a.png', '//cdn.example.com/a.png', '/etc/passwd', '../a.png', 'assets/../../a.png', 'C:\\a.png', 'javascript:alert(1)', 'data:image/png;base64,AA==']) {
      expect({ path, ok: packageResourceSchema.safeParse({ ...model.resources[0], path }).success }).toEqual({ path, ok: false });
    }
    expect(packageResourceSchema.safeParse({ ...model.resources[0], path: 'assets/img/a.png' }).success).toBe(true);
  });

  it('stores the settings with safe defaults: no term, printing not blocked, nothing else', () => {
    expect(longreadPackageSettingsSchema.parse({})).toEqual({ viewDays: null, blockPrint: false });
    for (const bad of [{ viewDays: 0 }, { viewDays: 3651 }, { viewDays: 1.5 }, { blockPrint: 'yes' }, { extra: 1 }]) expect(longreadPackageSettingsSchema.safeParse(bad).success).toBe(false);
  });

  it('gives every block that is left out a reason, and uses only known modes', () => {
    for (const [type, mode] of Object.entries(PACKAGE_BLOCK_SUPPORT)) {
      expect(PACKAGE_BLOCK_MODES).toContain(mode);
      expect({ type, hasReason: Boolean(PACKAGE_PLACEHOLDER_REASONS[type]) }).toEqual({ type, hasReason: mode === 'placeholder' });
    }
  });
});
