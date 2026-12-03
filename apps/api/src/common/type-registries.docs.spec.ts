// PR 607: a new block, question, session-event or notification type must be named in the glossary and in the document that owns its format.
import { readdirSync, readFileSync } from 'node:fs';

import { AssessmentQuestionType, ChecklistContextFieldType, ChecklistSessionEventType } from '@prisma/client';

import { KNOWN_BLOCK_TYPES } from '../modules/longreads/longread-blocks.js';

const repo = (path: string) => new URL(`../../../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(repo(path), 'utf8');
const glossary = read('docs/contracts/GLOSSARY.md');
const registrySection = glossary.slice(glossary.indexOf('## Реестры типов'));

const notificationTypes = (): string[] => {
  const types = (JSON.parse(read('apps/web/src/i18n/locales/ru/common.json')) as { notifications: { types: Record<string, unknown> } }).notifications.types;
  return Object.keys(types);
};

const quoted = (code: string) => `\`${code}\``;

describe('type registries are documented', () => {
  const registries: { name: string; codes: string[]; doc: string }[] = [
    { name: 'longread block types', codes: [...KNOWN_BLOCK_TYPES], doc: 'docs/contracts/LONGREAD_ARTICLE_FORMAT.md' },
    { name: 'assessment question types', codes: Object.values(AssessmentQuestionType), doc: 'docs/contracts/areas/assessments.md' },
    { name: 'checklist session events', codes: Object.values(ChecklistSessionEventType), doc: 'docs/contracts/CHECKLIST_SESSION_WORKFLOW.md' },
    { name: 'checklist context field types', codes: Object.values(ChecklistContextFieldType), doc: 'docs/contracts/CHECKLIST_SESSION_WORKFLOW.md' },
    { name: 'notification types', codes: notificationTypes(), doc: 'docs/contracts/areas/notifications-delivery.md' },
  ];

  it('reads the registries it checks', () => {
    for (const registry of registries) expect({ name: registry.name, count: registry.codes.length > 0 }).toEqual({ name: registry.name, count: true });
  });

  for (const registry of registries) {
    it(`names every ${registry.name} code in the glossary and in its format document`, () => {
      const document = read(registry.doc);
      const missingInGlossary = registry.codes.filter((code) => !registrySection.includes(quoted(code)));
      const missingInDocument = registry.codes.filter((code) => !document.includes(quoted(code)));
      expect({ missingInGlossary, missingInDocument }).toEqual({ missingInGlossary: [], missingInDocument: [] });
    });
  }

  it('lists no block type that the code does not know', () => {
    const table = read('docs/contracts/LONGREAD_ARTICLE_FORMAT.md');
    const section = table.slice(table.indexOf('## Реестр типов блоков'), table.indexOf('## 3.'));
    const listed = [...section.matchAll(/^\| `([a-z]+)` \|/gmu)].map((match) => match[1]);
    expect(listed.sort()).toEqual([...KNOWN_BLOCK_TYPES].sort());
  });

  it('lists no notification type that the translations do not have', () => {
    const doc = read('docs/contracts/areas/notifications-delivery.md');
    const section = doc.slice(doc.indexOf('## Типы уведомлений'), doc.indexOf('## Ошибки'));
    const listed = [...section.matchAll(/^\| `([a-z_]+)` \|/gmu)].map((match) => match[1]);
    expect(listed.sort()).toEqual(notificationTypes().sort());
  });

  it('has a translation for every notification type the API creates', () => {
    const known = new Set(notificationTypes());
    const prefixes = /^(longread|assessment|checklist_session|checklist_instance|badge|manager)_[a-z_]+$/u;
    const files: string[] = [];
    const walk = (dir: URL): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir);
        if (entry.isDirectory()) walk(child);
        else if (entry.name.endsWith('.ts') && !entry.name.includes('.spec.') && readFileSync(child, 'utf8').includes('otification')) files.push(child.pathname);
      }
    };
    walk(new URL('../', import.meta.url));
    const unknown: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      if (!/notification\.create|notification\.createMany|NotificationType|type: '/u.test(text)) continue;
      for (const match of text.matchAll(/'([a-z]+(?:_[a-z]+)+)'/gu)) {
        const literal = match[1]!;
        if (prefixes.test(literal) && !known.has(literal) && /notification/iu.test(text)) unknown.push(`${file.split('/src/')[1]}: ${literal}`);
      }
    }
    expect(unknown).toEqual([]);
  });
});
