import { describe, expect, it } from 'vitest';
import { beforeAfterContentSchema, countersContentSchema, galleryContentSchema, stepsImageContentSchema, canonicalHttpsUrl, dialogueContentSchema, imageMotionSchema, flashcardsContentSchema, imageTextContentSchema, linkPreviewContentSchema, markedImageContentSchema, timelineContentSchema } from './longread-visual.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('PR 556 visual longread blocks', () => {
  it('accepts a marked image and rejects out-of-range or duplicate markers', () => {
    const marker = { id: id(1), x: 10, y: 90, label: 'Pump', text: '', color: '#112233', icon: 'info' as const };
    expect(markedImageContentSchema.safeParse({ fileId: id(9), markers: [marker] }).success).toBe(true);
    expect(markedImageContentSchema.safeParse({ markers: [{ ...marker, x: 101 }] }).success).toBe(false);
    expect(markedImageContentSchema.safeParse({ markers: [marker, marker] }).success).toBe(false);
    expect(markedImageContentSchema.safeParse({ markers: [{ ...marker, color: 'red' }] }).success).toBe(false);
    expect(markedImageContentSchema.safeParse({ markers: Array.from({ length: 31 }, (_, n) => ({ ...marker, id: id(n + 1) })) }).success).toBe(false);
  });
  it('bounds text on image and rejects unknown keys', () => {
    expect(imageTextContentSchema.parse({}).shade).toBe(40);
    expect(imageTextContentSchema.safeParse({ shade: 90 }).success).toBe(false);
    expect(imageTextContentSchema.safeParse({ html: '<b>x</b>' }).success).toBe(false);
    expect(imageTextContentSchema.safeParse({ items: Array.from({ length: 11 }, () => 'x') }).success).toBe(false);
  });
  it('requires at least one unique timeline event and one card', () => {
    expect(timelineContentSchema.safeParse({ events: [] }).success).toBe(false);
    expect(timelineContentSchema.safeParse({ events: [{ id: id(1), label: '2024', title: 'Start' }] }).success).toBe(true);
    expect(timelineContentSchema.safeParse({ events: [{ id: id(1), label: 'a', title: 'b' }, { id: id(1), label: 'c', title: 'd' }] }).success).toBe(false);
    expect(flashcardsContentSchema.safeParse({ perRow: 6, cards: [{ id: id(1), front: 'a', back: 'b' }] }).success).toBe(false);
    expect(flashcardsContentSchema.safeParse({ cards: [{ id: id(1), front: 'a', back: 'b' }] }).success).toBe(true);
  });
  it('keeps only public HTTPS link previews', () => {
    expect(canonicalHttpsUrl('https://example.com/page#x')).toBe('https://example.com/page');
    for (const bad of ['http://example.com', 'https://user:pw@example.com', 'https://example.com:8443', 'https://localhost', 'https://10.0.0.1', 'https://[::1]/', 'javascript:alert(1)', 'https://intranet.internal']) expect(canonicalHttpsUrl(bad)).toBeNull();
    expect(linkPreviewContentSchema.safeParse({ url: 'http://example.com' }).success).toBe(false);
    expect(linkPreviewContentSchema.safeParse({ url: 'https://example.com', imageUrl: 'http://example.com/a.png' }).success).toBe(false);
  });
  it('checks that dialogue lines belong to a character of the dialogue', () => {
    const characters = [{ id: id(1), name: 'Anna', color: '#112233' }, { id: id(2), name: 'Ben', color: '#445566' }];
    expect(dialogueContentSchema.safeParse({ characters, lines: [{ id: id(3), characterId: id(1), text: 'Hi' }] }).success).toBe(true);
    expect(dialogueContentSchema.safeParse({ characters, lines: [{ id: id(3), characterId: id(7), text: 'Hi' }] }).success).toBe(false);
  });
});

describe('PR 591 picture movement', () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const base = { mode: 'preset' as const };
  it('accepts a preset and fills the defaults', () => {
    const parsed = imageMotionSchema.parse({ ...base, preset: 'kenBurns' });
    expect(parsed).toMatchObject({ speed: 'normal', repeat: 'loop', printFrame: 'start', parts: [], steps: [], callouts: [] });
  });
  it('rejects unknown presets, extra fields and any markup', () => {
    expect(imageMotionSchema.safeParse({ ...base, preset: 'explode' }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ ...base, css: 'x' }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ ...base, callouts: [{ id: id(1), kind: 'label', x: 1, y: 1, text: '<b>x</b>'.repeat(30) }] }).success).toBe(false);
  });
  it('checks shapes of areas', () => {
    const rect = { id: id(1), shape: 'rect', points: [{ x: 10, y: 10 }, { x: 50, y: 60 }] };
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [rect] }).success).toBe(true);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [{ ...rect, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] }] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [{ ...rect, shape: 'free' }] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [{ ...rect, points: [{ x: 101, y: 1 }, { x: 2, y: 2 }] }] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: Array.from({ length: 9 }, (_, i) => ({ ...rect, id: id(i + 1) })) }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'parts', parts: [rect, rect] }).success).toBe(false);
  });
  it('limits steps and keeps callouts on existing steps', () => {
    const step = { scale: 150, x: 5, y: -5, rotate: 3, opacity: 80 };
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [step] }).success).toBe(true);
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: Array.from({ length: 6 }, () => step) }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [{ ...step, scale: 400 }] }).success).toBe(false);
    const callout = { id: id(1), kind: 'arrow', x: 10, y: 10, step: 1 };
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [step], callouts: [callout] }).success).toBe(true);
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [step], callouts: [{ ...callout, step: 2 }] }).success).toBe(false);
    expect(imageMotionSchema.safeParse({ mode: 'steps', steps: [step], callouts: Array.from({ length: 11 }, (_, i) => ({ ...callout, id: id(i + 1) })) }).success).toBe(false);
  });
});

describe('PR 594 showing blocks', () => {
  it('bounds a gallery: at least one picture, unique ids, at most 24, no unknown keys', () => {
    const item = { id: id(1), fileId: id(9), alt: 'Pump', caption: 'Pump room' };
    expect(galleryContentSchema.parse({ items: [item] })).toMatchObject({ layout: 'grid', perRow: 3 });
    expect(galleryContentSchema.safeParse({ items: [] }).success).toBe(false);
    expect(galleryContentSchema.safeParse({ items: [item, item] }).success).toBe(false);
    expect(galleryContentSchema.safeParse({ items: Array.from({ length: 25 }, (_, n) => ({ ...item, id: id(n + 1) })) }).success).toBe(false);
    expect(galleryContentSchema.safeParse({ layout: 'masonry', items: [item] }).success).toBe(false);
    expect(galleryContentSchema.safeParse({ items: [{ ...item, html: '<b>x</b>' }] }).success).toBe(false);
  });
  it('keeps the before and after divider inside the picture', () => {
    expect(beforeAfterContentSchema.parse({}).start).toBe(50);
    expect(beforeAfterContentSchema.safeParse({ start: 101 }).success).toBe(false);
    expect(beforeAfterContentSchema.safeParse({ before: { fileId: id(1), alt: 'a', label: 'x'.repeat(41) } }).success).toBe(false);
  });
  it('checks counters: a ring value lies within its whole, numbers are finite', () => {
    const base = { id: id(1), label: 'Quality' };
    expect(countersContentSchema.safeParse({ items: [{ ...base, value: 1200 }] }).success).toBe(true);
    expect(countersContentSchema.safeParse({ items: [{ ...base, kind: 'ring', value: 75, max: 100 }] }).success).toBe(true);
    expect(countersContentSchema.safeParse({ items: [{ ...base, kind: 'ring', value: 150, max: 100 }] }).success).toBe(false);
    expect(countersContentSchema.safeParse({ items: [{ ...base, value: Number.POSITIVE_INFINITY }] }).success).toBe(false);
    expect(countersContentSchema.safeParse({ items: [{ ...base, value: 1, decimals: 3 }] }).success).toBe(false);
    expect(countersContentSchema.safeParse({ items: [] }).success).toBe(false);
  });
  it('requires titled steps with unique ids', () => {
    const step = { id: id(1), title: 'Open the valve' };
    expect(stepsImageContentSchema.parse({ steps: [step] }).side).toBe('end');
    expect(stepsImageContentSchema.safeParse({ steps: [step, step] }).success).toBe(false);
    expect(stepsImageContentSchema.safeParse({ steps: [{ ...step, title: '' }] }).success).toBe(false);
    expect(stepsImageContentSchema.safeParse({ steps: Array.from({ length: 13 }, (_, n) => ({ ...step, id: id(n + 1) })) }).success).toBe(false);
  });
});
