import type { TFunction } from 'i18next';
import type { EditorBlock } from '../longread-editor/model.js';
import { buildTemplate, type TemplateId } from './templates.js';

/** PR 557 / 638: the blocks of a ready template, with the texts of the current language. */
export function templateBlocks(template: TemplateId, t: TFunction): EditorBlock[] {
  return buildTemplate(template, {
    name: t(`longreadTheme.templates.names.${template}`), placeholder: t('longreadTheme.templates.placeholder'),
    item: (number) => t('longreadTheme.templates.item', { number }), itemTitle: (number) => t('longread.composite.newItem', { number }),
    visualText: (key, number) => t(`longreadVisual.new.${key}`, { number }),
  });
}
