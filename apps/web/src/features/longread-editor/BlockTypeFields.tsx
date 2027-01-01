import { useTranslation } from 'react-i18next';
import { RichTextField } from '../../shared/RichTextField.js';
import type { EditorBlock } from './model.js';
import type { EditorModel } from './useEditorModel.js';
import { VariantFields } from './VariantFields.js';

type Props = { m: EditorModel; block: EditorBlock };

const setField = ({ m, block }: Props, field: string, value: unknown) => m.updateBlock(block.key, (item) => ({ ...item, content: { ...item.content, [field]: value } }));

function HeadingFields(props: Props) {
  const { t } = useTranslation();
  const { content } = props.block;
  return <>
    <label style={{ display: 'block', marginBlock: 12 }}><input type="checkbox" style={{ width: 'auto' }} checked={Boolean(content.excludeFromToc)} onChange={(event) => setField(props, 'excludeFromToc', event.target.checked)} /> {t('longreadReader.excludeFromToc')}</label>
    <label htmlFor="lr-level">{t('longread.headingLevel')}</label>
    <select id="lr-level" value={Number(content.level)} onChange={(event) => setField(props, 'level', Number(event.target.value))}>{[1, 2, 3].map((n) => <option key={n} value={n}>H{n}</option>)}</select>
  </>;
}

function NoteFields(props: Props) {
  const { t } = useTranslation();
  return <><label htmlFor="lr-tone">{t('longread.noteTone')}</label><select id="lr-tone" value={String(props.block.content.tone)} onChange={(event) => setField(props, 'tone', event.target.value)}>{['info', 'success', 'warning', 'danger'].map((tone) => <option key={tone} value={tone}>{t(`longread.tones.${tone}`)}</option>)}</select></>;
}

function CodeFields(props: Props) {
  const { t } = useTranslation();
  return <><label htmlFor="lr-language">{t('longread.language')}</label><input id="lr-language" maxLength={40} value={String(props.block.content.language ?? '')} onChange={(event) => setField(props, 'language', event.target.value)} /></>;
}

/** The settings that only one kind of block has. */
export function BlockTypeFields({ m, block }: Props) {
  const { t } = useTranslation();
  return <>
    {block.type === 'heading' && <HeadingFields m={m} block={block} />}
    {['list', 'divider', 'quote'].includes(block.type) && <VariantFields lessonId={m.lessonId} type={block.type} content={block.content} onChange={(content) => m.updateBlock(block.key, (item) => ({ ...item, content }))} />}
    {block.type === 'note' && <NoteFields m={m} block={block} />}
    {block.type === 'quote' && <RichTextField id="lr-caption" label={t('longread.caption')} singleLine value={String(block.content.caption ?? '')} maxLength={500} onChange={(next) => setField({ m, block }, 'caption', next)} />}
    {block.type === 'code' && <CodeFields m={m} block={block} />}
  </>;
}
