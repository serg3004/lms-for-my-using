import { useTranslation } from 'react-i18next';
import { ShareLongreadDialog } from '../longread-library/LongreadExchangeDialogs.js';
import { SaveTemplateDialog } from '../longread-library/SaveTemplateDialog.js';
import { PublishDialog } from './PublishDialog.js';
import { PublishWarnings } from './PublishWarnings.js';
import { TranslationsDialog } from './TranslationsDialog.js';
import type { EditorModel } from './useEditorModel.js';

/** The chapters as translations see them: only the shown and already saved ones, with the ids of the server. */
const translatable = (m: EditorModel) => m.chapters.filter((item) => !item.hidden).flatMap((item) => {
  const anchor = m.editor.chapterAnchor(item.key);
  return anchor ? [{ ...item, anchor, blocks: item.blocks.map((block) => ({ ...block, id: m.editor.serverId(block.key) })) }] : [];
});

/** What came of publishing: the message, unfinished translations and accessibility warnings. */
function PublishResult({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  return <div role="status">
    {m.publishMessage && <p>{m.publishMessage}</p>}
    {m.incompleteLanguages.length > 0 && <ul>{m.incompleteLanguages.map(({ language, missing }) => <li key={language}>
      {t('longreadTranslations.incomplete', { language: t(`longreadTranslations.languages.${language}`), count: missing })}
    </li>)}</ul>}
    {m.publishWarnings.length > 0 && <h2>{t('longreadAccessibility.publicationWarnings')}</h2>}
    <PublishWarnings warnings={m.publishWarnings} />
  </div>;
}

export function EditorToolDialogs({ m }: { m: EditorModel }) {
  const { initial, exchangeId, title } = m;
  return <>
    {m.translationsOpen && <TranslationsDialog chapters={translatable(m)} cover={m.settings.cover} value={m.settings.translations}
      onChange={(translations) => m.patchSettings({ translations })} onClose={() => m.setTranslationsOpen(false)} />}
    <PublishDialog open={m.publishOpen} target={m.target} longreadId={initial.longreadId} busy={m.publishing} onCancel={() => m.setPublishOpen(false)} onConfirm={m.publishNow} />
    {m.savingTemplate && initial.longreadId && <SaveTemplateDialog longreadId={initial.longreadId} defaultName={title} onClose={() => m.setSavingTemplate(false)} />}
    {m.sharing && exchangeId && <ShareLongreadDialog longreadId={exchangeId} onClose={() => m.setSharing(false)} />}
    <PublishResult m={m} />
  </>;
}
