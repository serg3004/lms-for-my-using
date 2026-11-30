import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EditorBlock } from '../longread-editor/model.js';
import { buildTemplate, TEMPLATE_IDS, type TemplateId } from './templates.js';

const MAX_BLOCKS = 1000;
/** PR 557: «Шаблоны блоков» — a ready set of blocks is added to the end of the chapter. */
export function TemplatePicker({ blockCount, onInsert }: { blockCount: number; onInsert: (blocks: EditorBlock[]) => void }) {
  const { t } = useTranslation(), id = useId();
  const [template, setTemplate] = useState<TemplateId>(TEMPLATE_IDS[0]);
  function insert() {
    const blocks = buildTemplate(template, {
      name: t(`longreadTheme.templates.names.${template}`), placeholder: t('longreadTheme.templates.placeholder'),
      item: (number) => t('longreadTheme.templates.item', { number }), itemTitle: (number) => t('longread.composite.newItem', { number }),
      visualText: (key, number) => t(`longreadVisual.new.${key}`, { number }),
    });
    onInsert(blocks);
  }
  const names = TEMPLATE_IDS.map((value) => [value, t(`longreadTheme.templates.names.${value}`)] as const);
  return <div className="admin-card lr-panel">
    <h2 style={{ fontSize: 16 }}>{t('longreadTheme.templates.title')}</h2>
    <p>{t('longreadTheme.templates.help')}</p>
    <label htmlFor={id}>{t('longreadTheme.templates.select')}</label>
    <select id={id} value={template} onChange={(event) => setTemplate(event.target.value as TemplateId)}>{names.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
    <button type="button" className="admin-btn admin-btn--secondary" disabled={blockCount + 5 > MAX_BLOCKS} onClick={insert}>{t('longreadTheme.templates.insert')}</button>
  </div>;
}
