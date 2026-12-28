import { templateContentSchema, type TemplateContent, type TemplateLanguage } from './longread-template-content.js';
import { caseStudy } from './templates/case.js';
import type { BuiltInTemplate } from './templates/define.js';
import { fire } from './templates/fire.js';
import { instruction } from './templates/instruction.js';
import { templateKit } from './templates/kit.js';
import { onboarding } from './templates/onboarding.js';
import { product } from './templates/product.js';
import { regulation } from './templates/regulation.js';
import { security } from './templates/security.js';
import { service } from './templates/service.js';

export type { BuiltInTemplate };

/**
 * PR 598, rebuilt in stage 28.11: the ready-made longread templates of the platform. They are data in the code (no table, no files):
 * the same on every installation, shown in the language of the author's screen, and every text is a sample the author replaces.
 */
export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [instruction, regulation, onboarding, caseStudy, fire, service, product, security];

export function builtInContent(template: BuiltInTemplate, language: TemplateLanguage): TemplateContent {
  const font = (preset: BuiltInTemplate['bodyFont']) => ({ kind: 'preset' as const, preset });
  return templateContentSchema.parse({
    settings: {
      readingOrder: 'free', requiredChapters: 0, tableOfContents: 'expanded', direction: 'ltr', allowCopy: true, allowPrint: false,
      theme: { accent: template.accent, headingFont: font(template.headingFont), bodyFont: font(template.bodyFont), layout: template.layout },
    },
    chapters: template.chapters(language, templateKit()),
  });
}

export const builtInId = (template: BuiltInTemplate) => `builtin:${template.id}`;
export const findBuiltIn = (id: string) => BUILT_IN_TEMPLATES.find((template) => builtInId(template) === id);
