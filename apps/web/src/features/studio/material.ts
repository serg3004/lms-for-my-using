import { questionDefinitionSchema, questionTypeSchema, scoringModeSchema } from '@lms/shared/assessment-question-types';

import type { EditorQuestion } from '../../app/assessment-builder/editorModel.js';

/** What a checklist or a test is made of, as one JSON text: for ready templates and for moving between materials. */
export type ChecklistMaterial = { format: 'lms-checklist'; sections: Array<{ title: string; items: ChecklistMaterialItem[] }> };
type ChecklistMaterialItem = { text: string; points: number; isRequired: boolean; photoRequired: boolean; noteRequired: boolean };
export type TestMaterial = { format: 'lms-test'; questions: MaterialQuestion[] };
type MaterialQuestion = Omit<EditorQuestion, 'id' | 'bankEntryId' | 'options'> & { options: Array<{ text: string | null; imageUrl: string | null; material?: string | null; isCorrect: boolean }> };

const materialLimits = { sections: 50, items: 500, questions: 200, options: 50 };

type Json = Record<string, unknown>;
const object = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 4000) => (typeof value === 'string' && value.length <= max ? value : null);
const whole = (value: unknown, fallback: number) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 1000 ? value as number : fallback);

function parse(source: string, format: string): Json | null {
  try {
    const value: unknown = JSON.parse(source);
    return object(value) && value.format === format ? value : null;
  } catch { return null; }
}

type SheetItem = { text: string; points?: number; isRequired: boolean; photoRequired?: boolean; noteRequired?: boolean; groupId?: string | null };

export function exportChecklist(groups: ReadonlyArray<{ id: string; title: string }>, items: readonly SheetItem[]): ChecklistMaterial {
  const pick = (item: SheetItem): ChecklistMaterialItem => ({ text: item.text, points: item.points ?? 10, isRequired: item.isRequired, photoRequired: !!item.photoRequired, noteRequired: !!item.noteRequired });
  const loose = items.filter((item) => !groups.some((group) => group.id === item.groupId));
  return {
    format: 'lms-checklist',
    sections: [...(loose.length ? [{ title: '', items: loose.map(pick) }] : []), ...groups.map((group) => ({ title: group.title, items: items.filter((item) => item.groupId === group.id).map(pick) }))],
  };
}

/** Null for anything that is not a checklist of this application or is larger than a sheet may be. */
export function readChecklist(source: string): ChecklistMaterial | null {
  const value = parse(source, 'lms-checklist');
  if (!value || !Array.isArray(value.sections) || value.sections.length > materialLimits.sections) return null;
  const sections: ChecklistMaterial['sections'] = [];
  for (const section of value.sections) {
    if (!object(section) || !Array.isArray(section.items)) return null;
    const title = text(section.title, 200);
    const items: ChecklistMaterialItem[] = [];
    for (const item of section.items) {
      const itemText = object(item) ? text(item.text) : null;
      if (!object(item) || !itemText?.trim()) return null;
      items.push({ text: itemText, points: whole(item.points, 10), isRequired: item.isRequired !== false, photoRequired: item.photoRequired === true, noteRequired: item.noteRequired === true });
    }
    if (title === null) return null;
    sections.push({ title, items });
  }
  const total = sections.reduce((sum, section) => sum + section.items.length, 0);
  return total > 0 && total <= materialLimits.items ? { format: 'lms-checklist', sections } : null;
}

function without<T extends object, K extends keyof T>(source: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
}

export function exportTest(questions: readonly EditorQuestion[]): TestMaterial {
  return {
    format: 'lms-test',
    questions: questions.map((question) => ({
      ...without(question, 'id', 'bankEntryId'), options: question.options.map((option) => without(option, 'id')),
    })),
  };
}

function readQuestion(value: unknown): MaterialQuestion | null {
  if (!object(value) || !Array.isArray(value.options) || value.options.length > materialLimits.options) return null;
  const type = questionTypeSchema.safeParse(value.type);
  const scoring = scoringModeSchema.safeParse(value.scoringMode ?? 'all_or_nothing');
  const definition = value.definition === null || value.definition === undefined ? null : questionDefinitionSchema.safeParse(value.definition);
  if (!type.success || !scoring.success || (definition && (!definition.success || definition.data.type !== type.data))) return null;
  if (!value.options.every(object)) return null;
  return {
    type: type.data,
    scoringMode: scoring.data,
    definition: definition?.data ?? null,
    title: text(value.title, 200) ?? '',
    text: text(value.text, 20000),
    imageUrl: text(value.imageUrl),
    material: text(value.material, 20000),
    points: Math.min(100, Math.max(1, whole(value.points, 1))),
    correctFeedback: text(value.correctFeedback),
    incorrectFeedback: text(value.incorrectFeedback),
    topic: text(value.topic, 80),
    options: (value.options as Json[]).map((option) => ({ text: text(option.text), imageUrl: text(option.imageUrl), material: text(option.material, 20000), isCorrect: option.isCorrect === true })),
  };
}

export function readTest(source: string): TestMaterial | null {
  const value = parse(source, 'lms-test');
  if (!value || !Array.isArray(value.questions) || !value.questions.length || value.questions.length > materialLimits.questions) return null;
  const questions = value.questions.map(readQuestion);
  return questions.every((question) => question !== null) ? { format: 'lms-test', questions: questions as MaterialQuestion[] } : null;
}

/** The questions of a template or a pasted file as new questions of this test. */
export const toEditorQuestions = (material: TestMaterial): EditorQuestion[] => material.questions.map((question) => ({
  ...question, id: crypto.randomUUID(), options: question.options.map((option) => ({ ...option, id: crypto.randomUUID() })),
}));

type SheetWriter = {
  group: (checklistId: string, input: { title: string }) => Promise<{ id: string }>;
  item: (checklistId: string, input: ChecklistMaterialItem & { scaleId: null; groupId?: string }) => Promise<unknown>;
};

/** Creates the sections and items of the material one by one, so that they keep their order. */
export async function appendChecklist(checklistId: string, material: ChecklistMaterial, write: SheetWriter) {
  for (const section of material.sections) {
    const group = section.title.trim() ? await write.group(checklistId, { title: section.title }) : null;
    for (const item of section.items) await write.item(checklistId, { ...item, scaleId: null, ...(group ? { groupId: group.id } : {}) });
  }
}
