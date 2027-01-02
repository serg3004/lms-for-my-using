import { HIGHLIGHT_COLOR_PATTERN } from '../../shared/ColorField.js';
import type { ChecklistScaleLevelSummary } from '../../shared/api/types.js';

// ---- PR 293/296: reusable evaluation scale library (scale-manager builder UI) ----

export const SCALE_MIN_LEVELS = 2;
export const SCALE_MAX_LEVELS = 20;
const SCALE_MAX_SCORE = 1000;

/** One editable row of the scale editor. `score` stays a string so a half-typed number is not lost. */
export type ScaleLevelDraft = { key: string; label: string; score: string; color: string };

/** PR 369б defaults, the same rule the server applies: best level green, zero red, between orange. */
export const SCALE_LEVEL_COLORS = { full: '#2E7D32', partial: '#E65100', zero: '#C62828' } as const;

let scaleLevelKeySeed = 0;
function nextScaleLevelKey() {
  scaleLevelKeySeed += 1;
  return `scale-level-${scaleLevelKeySeed}`;
}

export function createScaleLevelDraft(label = '', score = '', color: string = SCALE_LEVEL_COLORS.partial): ScaleLevelDraft {
  return { key: nextScaleLevelKey(), label, score, color };
}

/** A new scale starts with two empty levels worth 0 and 100 points. */
export function newScaleLevelDrafts(): ScaleLevelDraft[] {
  return [createScaleLevelDraft('', '0', SCALE_LEVEL_COLORS.zero), createScaleLevelDraft('', '100', SCALE_LEVEL_COLORS.full)];
}

export function scaleLevelDraftsFromLevels(levels: ChecklistScaleLevelSummary[]): ScaleLevelDraft[] {
  return [...levels]
    .sort((a, b) => a.value - b.value)
    .map((level) => createScaleLevelDraft(level.label, String(level.score), level.color ?? SCALE_LEVEL_COLORS.partial));
}

export type ScaleDraftError = 'name' | 'tooFewLevels' | 'tooManyLevels' | 'label' | 'score' | 'color' | 'noteAnswers';

/** PR 457: the scale's default explanation rule while editing; answers are held by level key, so moving or removing levels keeps them straight. */
export type ScaleNoteDraft = { noteOn: boolean; noteKeys: string[]; noteRequired: boolean };
export const NO_SCALE_NOTE: ScaleNoteDraft = { noteOn: false, noteKeys: [], noteRequired: false };

/** The draft of a stored scale rule: the answers (level values) become the keys of the drafts in the same order. */
export function scaleNoteDraftFrom(scale: { levels: ChecklistScaleLevelSummary[]; noteRule?: string; noteAnswers?: string[] | null; noteRequired?: boolean }, drafts: ScaleLevelDraft[]): ScaleNoteDraft {
  if (scale.noteRule !== 'on_answers') return NO_SCALE_NOTE;
  const sorted = [...scale.levels].sort((a, b) => a.value - b.value);
  const keys = sorted.flatMap((level, index) => (scale.noteAnswers ?? []).includes(String(level.value)) && drafts[index] ? [drafts[index]!.key] : []);
  return { noteOn: true, noteKeys: keys, noteRequired: scale.noteRequired === true };
}

export function validateScaleDraft(name: string, levels: ScaleLevelDraft[], note: ScaleNoteDraft = NO_SCALE_NOTE): ScaleDraftError | null {
  if (!name.trim()) return 'name';
  if (levels.length < SCALE_MIN_LEVELS) return 'tooFewLevels';
  if (levels.length > SCALE_MAX_LEVELS) return 'tooManyLevels';
  if (levels.some((level) => !level.label.trim())) return 'label';
  const validScore = (value: string) => /^\d+$/.test(value.trim()) && Number(value) <= SCALE_MAX_SCORE;
  if (levels.some((level) => !validScore(level.score))) return 'score';
  if (levels.some((level) => !HIGHLIGHT_COLOR_PATTERN.test(level.color))) return 'color';
  if (note.noteOn && !levels.some((level) => note.noteKeys.includes(level.key))) return 'noteAnswers';
  return null;
}

/** Level numbers are always 1..n in row order, so they stay unique whatever the user adds, removes or moves. */
export function scaleDraftToInput(name: string, levels: ScaleLevelDraft[], note: ScaleNoteDraft = NO_SCALE_NOTE) {
  const noteAnswers = levels.flatMap((level, index) => (note.noteKeys.includes(level.key) ? [String(index + 1)] : []));
  return {
    name: name.trim(),
    levels: levels.map((level, index) => ({ value: index + 1, label: level.label.trim(), score: Number(level.score), color: level.color })),
    // PR 457: sent every time, so switching the rule off clears it on the server.
    ...(note.noteOn && noteAnswers.length > 0 ? { noteRule: 'on_answers' as const, noteAnswers, noteRequired: note.noteRequired } : { noteRule: 'off' as const }),
  };
}

export function moveScaleLevelDraft(levels: ScaleLevelDraft[], index: number, direction: 'up' | 'down') {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= levels.length) return levels;
  const next = [...levels];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved!);
  return next;
}

/** Plain-text summary of a scale's levels for a tooltip, e.g. "Yes (100), No (0)". */
export function describeScaleLevels(levels: ChecklistScaleLevelSummary[]) {
  return [...levels]
    .sort((a, b) => a.value - b.value)
    .map((level) => `${level.label} (${level.score})`)
    .join(', ');
}
