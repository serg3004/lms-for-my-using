import type { ArtworkId } from '@lms/shared/longread-visual';
import type { LongreadTheme } from '@lms/shared/longread-theme';
import type { TemplateChapter, TemplateLanguage } from '../longread-template-content.js';
import type { TemplateKit } from './kit.js';

type Font = Extract<LongreadTheme['bodyFont'], { kind: 'preset' }>['preset'];
export type BuiltInTemplate = {
  id: string; accent: string; icon: string; art: ArtworkId;
  layout: NonNullable<LongreadTheme['layout']>; headingFont: Font; bodyFont: Font;
  words: Record<TemplateLanguage, { name: string; description: string }>;
  chapters: (language: TemplateLanguage, kit: TemplateKit) => TemplateChapter[];
};

/** A template from its look, the texts in four languages (Russian sets the shape) and the way the chapters are laid out. */
export function defineTemplate<W extends { name: string; description: string }>(look: Omit<BuiltInTemplate, 'words' | 'chapters'>, words: Record<TemplateLanguage, W>, layout: (w: W, kit: TemplateKit) => TemplateChapter[]): BuiltInTemplate {
  return { ...look, words, chapters: (language, kit) => layout(words[language], kit) };
}
