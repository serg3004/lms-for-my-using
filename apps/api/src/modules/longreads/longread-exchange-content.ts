import { remapLongreadTranslations } from '@lms/shared/longread-translations';
import { randomUUID } from 'node:crypto';
import { exerciseContentSchema } from '@lms/shared/longread-exercises';
import { assessmentMaterialSchema, readAssessmentMaterial } from '@lms/shared/longread-media';
import type { QuestionDefinition } from '@lms/shared/assessment-question-types';

import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';
import { collectFileIds, normalizeFileId } from '../upload/public.js';
import { collectContentIds, COMPOSITE_BLOCK_TYPES, validateBlockContent } from './longread-blocks.js';
import { exchangeError, type ExchangeContent, type ExchangeManifest } from './longread-exchange-format.js';
import { MAX_BLOCKS_PER_DOCUMENT } from './longreads.schemas.js';

type ExchangeQuestion = ExchangeContent['tests'][number]['questions'][number];

/** Assessment materials are stored as serialized JSON, separately from the document's file references. */
export function mapQuestionImages(question: ExchangeQuestion, map: (id: string) => string): ExchangeQuestion {
  function material(value: string | null | undefined) {
    const parsed = readAssessmentMaterial(value);
    if (value && (!parsed || !assessmentMaterialSchema.safeParse(value).success)) throw exchangeError('invalidContent');
    if (parsed?.kind !== 'file') return value;
    const { originalId, ...image } = parsed;
    return JSON.stringify({ ...image, fileId: map(image.fileId), ...(originalId ? { originalId: map(originalId) } : {}) });
  }
  function definition(value: QuestionDefinition | null): QuestionDefinition | null {
    if (value?.type === 'image_drop') return { ...value, background: material(value.background)!, objects: value.objects.map((item) => ({ ...item, image: material(item.image) ?? undefined })) };
    if (value?.type === 'hotspot') return { ...value, background: material(value.background)! };
    if (value?.type === 'card_sort') return { ...value, cards: value.cards.map((item) => ({ ...item, image: material(item.image) ?? undefined })) };
    return value;
  }
  return {
    ...question,
    material: material(question.material),
    definition: definition(question.definition),
    options: question.options.map((option) => ({ ...option, material: material(option.material) })),
  };
}

export function exchangeFileIds(content: ExchangeContent) {
  const materials = collectFileIds({ settings: content.settings, chapters: content.chapters });
  const questionImages = new Set<string>();
  for (const test of content.tests) {
    for (const question of test.questions) {
      mapQuestionImages(question, (id) => { questionImages.add(id); return id; });
    }
  }
  return { materials, questionImages };
}

function validateDocument(content: ExchangeContent, questions: Map<string, string>) {
  const versions = [content, ...Object.values(content.settings.languageVersions ?? {})];
  for (const { chapters } of versions) {
    let count = 0;
    const anchors = new Set<string>();
    const ids = new Set<string>();
    const claim = (id: string) => {
      if (ids.has(id)) throw exchangeError('invalidContent');
      ids.add(id);
    };
    for (const chapter of chapters) {
      if (anchors.has(chapter.anchor)) throw exchangeError('invalidContent');
      anchors.add(chapter.anchor);
      if (chapter.id) claim(chapter.id);
      for (const block of chapter.blocks) {
        // Unknown block payloads can originate in another version. Bound their nesting before any recursive walk.
        const pending = [{ value: block.content, depth: 0 }];
        while (pending.length) {
          const { value, depth } = pending.pop()!;
          if (!value || typeof value !== 'object') continue;
          if (depth >= 40) throw exchangeError('invalidContent');
          for (const child of Object.values(value)) pending.push({ value: child, depth: depth + 1 });
        }
        const result = validateBlockContent(block.type, block.content, block.id);
        if (!result.ok || ++count > MAX_BLOCKS_PER_DOCUMENT) throw exchangeError('invalidContent');
        block.content = result.content;
        if (block.id) claim(block.id);
        if ((COMPOSITE_BLOCK_TYPES as readonly string[]).includes(block.type)) collectContentIds(block.content).forEach(claim);
        if (block.type === 'exercise') {
          const { questionId } = exerciseContentSchema.parse(block.content);
          if (questionId && !questions.has(questionId)) throw exchangeError('invalidContent');
        }
      }
    }
  }
}

export function validateExchangeContent(manifest: ExchangeManifest) {
  const { content, files } = manifest;
  const tests = new Set<string>();
  const questions = new Map<string, string>();
  for (const test of content.tests) {
    if (tests.has(test.id)) throw exchangeError('invalidContent');
    tests.add(test.id);
    for (const question of test.questions) {
      if (questions.has(question.id)) throw exchangeError('invalidContent');
      questions.set(question.id, test.id);
      const correct = question.options.filter((option) => option.isCorrect).length;
      try {
        const definition = validateQuestionDefinition(question.type, question.definition);
        if (definition ? question.options.length !== 0 : question.options.length < 2 || correct === 0 ||
          (question.type !== 'multiple_choice' && correct !== 1)) throw exchangeError('invalidContent');
      } catch {
        throw exchangeError('invalidContent');
      }
    }
  }
  const grading = content.settings.grading;
  if (grading?.assessmentId && !tests.has(grading.assessmentId)) throw exchangeError('invalidContent');
  validateDocument(content, questions);
  const { materials, questionImages } = exchangeFileIds(content);
  for (const file of files) {
    if (!(file.kind === 'material' ? materials : questionImages).delete(file.id)) throw exchangeError('invalidFile');
  }
  if (materials.size || questionImages.size) throw exchangeError('invalidFile');
}

export function copyDocumentContent(content: ExchangeContent, files: ReadonlyMap<string, string>, ids: Map<string, string>): ExchangeContent {
  const keys = new Set(['id', 'blockId', 'chapterId', 'questionId', 'assessmentId']);
  function copy(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(copy);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if (key === 'fileId' && normalizeFileId(item)) return [key, files.get(normalizeFileId(item)!)];
      if (typeof item === 'string' && keys.has(key) && normalizeFileId(item)) {
        if (!ids.has(item)) ids.set(item, randomUUID());
        return [key, ids.get(item)];
      }
      return [key, copy(item)];
    }));
  }
  const chapters = copy(content.chapters) as ExchangeContent['chapters'];
  const { translations, ...otherSettings } = content.settings;
  const settings = copy(otherSettings) as ExchangeContent['settings'];
  if (translations) settings.translations = remapLongreadTranslations(translations, new Map([...files, ...ids]));
  return { ...content, settings, chapters };
}
