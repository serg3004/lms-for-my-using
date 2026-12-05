import { describe, expect, it } from 'vitest';

import enCommon from './locales/en/common.json';
import kkCommon from './locales/kk/common.json';
import ruCommon from './locales/ru/common.json';
import zhCommon from './locales/zh/common.json';

// PR 632: the texts of the tests module must be translated: a Russian, Kazakh or Chinese string equal to the English one is a forgotten translation
// (the learner list once showed "Assessments" under a Russian interface). Font names and units are the same in every language.
type Tree = Record<string, unknown>;
const namespaces = ['assessments', 'assessmentReview', 'surveyReport', 'assessmentAnalytics', 'assessmentFeedback', 'questionBank'];
const same = new Set(['assessments.presentation.arial', 'assessments.presentation.georgia', 'assessments.presentation.verdana', 'assessments.policy.effective']);

function leaves(tree: Tree, prefix: string): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) => typeof value === 'string' ? [[`${prefix}.${key}`, value] as [string, string]]
    : value && typeof value === 'object' ? leaves(value as Tree, `${prefix}.${key}`) : []);
}

describe('the texts of the tests module are translated', () => {
  const english = new Map(namespaces.flatMap((name) => leaves((enCommon as Tree)[name] as Tree, name)));
  for (const [language, tree] of [['ru', ruCommon], ['kk', kkCommon], ['zh', zhCommon]] as const) {
    it(`${language} has no string left in English`, () => {
      const own = new Map(namespaces.flatMap((name) => leaves((tree as Tree)[name] as Tree, name)));
      const forgotten = [...english].filter(([key, value]) => own.get(key) === value && /[A-Za-z]{4,}/.test(value) && !same.has(key)
        && !/^[\w\s{}.,/%·:-]*\b(XLSX|PDF|QR|CSV)\b[\w\s{}.,/%·:-]*$/.test(value)).map(([key]) => key);
      expect(forgotten).toEqual([]);
    });
  }
});
