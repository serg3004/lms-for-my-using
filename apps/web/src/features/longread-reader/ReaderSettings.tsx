import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLongreadQuestionBank, type LongreadDraft } from '../../shared/api/longreads.js';
import { GlossaryEditor } from './GlossaryEditor.js';
type Settings = LongreadDraft['settings'];
/** PR 555: `target` is the longread (or lesson) id used to list the tests the longread may be graded by. */
export function ReaderSettings({ settings, onChange, target, inline = false }: { settings: Settings; onChange: (patch: Partial<Settings>) => void; target?: string; inline?: boolean }) {
  const { t } = useTranslation();
  const grading = settings.grading ?? { mode: 'none' as const, assessmentId: null };
  const [tests, setTests] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    if (grading.mode !== 'test' || !target) return;
    let current = true;
    void getLongreadQuestionBank(target).then((bank) => { if (current) setTests(bank.map(({ id, title }) => ({ id, title }))); }).catch(() => undefined);
    return () => { current = false; };
  }, [grading.mode, target]);
  const fields = <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 16, marginTop: 12 }}>
      <div><label htmlFor="lr-reading-order">{t('longreadReader.order')}</label><select id="lr-reading-order" value={settings.readingOrder} onChange={(event) => onChange({ readingOrder: event.target.value as Settings['readingOrder'] })}>
        <option value="free">{t('longreadReader.free')}</option><option value="sequential">{t('longreadReader.sequential')}</option>
      </select></div>
      <div><label htmlFor="lr-required-chapters">{t('longreadReader.requiredSetting')}</label><input id="lr-required-chapters" type="number" min={0} max={200} aria-describedby="lr-required-help" value={settings.requiredChapters} onChange={(event) => onChange({ requiredChapters: Number(event.target.value) })} /><p id="lr-required-help">{t('longreadProgress.requiredHelp')}</p></div>
      <div><label htmlFor="lr-toc">{t('longreadReader.contents')}</label><select id="lr-toc" value={settings.tableOfContents} onChange={(event) => onChange({ tableOfContents: event.target.value as Settings['tableOfContents'] })}>
        <option value="expanded">{t('longreadReader.expanded')}</option><option value="collapsed">{t('longreadReader.collapsed')}</option><option value="off">{t('longreadReader.off')}</option>
      </select></div>
      <div><label htmlFor="lr-direction">{t('longreadReader.direction')}</label><select id="lr-direction" value={settings.direction} onChange={(event) => onChange({ direction: event.target.value as Settings['direction'] })}>
        <option value="ltr">{t('longreadReader.ltr')}</option><option value="rtl">{t('longreadReader.rtl')}</option>
      </select></div>
      <div><label htmlFor="lr-grading">{t('longreadReader.grading')}</label><select id="lr-grading" aria-describedby="lr-grading-help" value={grading.mode} onChange={(event) => onChange({ grading: { mode: event.target.value as 'none' | 'test', assessmentId: event.target.value === 'test' ? grading.assessmentId : null } })}>
        <option value="none">{t('longreadReader.gradingNone')}</option><option value="test">{t('longreadReader.gradingTest')}</option>
      </select><p id="lr-grading-help">{t('longreadReader.gradingHelp')}</p></div>
      {grading.mode === 'test' && <div><label htmlFor="lr-grading-test">{t('longreadReader.gradingTestPick')}</label><select id="lr-grading-test" value={grading.assessmentId ?? ''} onChange={(event) => onChange({ grading: { mode: 'test', assessmentId: event.target.value || null } })}>
        <option value="">{t('longreadReader.gradingTestNone')}</option>
        {tests.map((test) => <option key={test.id} value={test.id}>{test.title}</option>)}
      </select></div>}
      <label><input style={{ width: 'auto' }} type="checkbox" checked={settings.slides === true} onChange={(event) => onChange({ slides: event.target.checked })} /> {t('longreadPresentation.slides')}</label>
      <div><label htmlFor="lr-transition">{t('longreadPresentation.transition')}</label>
        <select id="lr-transition" value={settings.chapterTransition ?? ''} onChange={(event) => {
          const value = event.target.value;
          onChange({ chapterTransition: value === 'fade' || value === 'none' ? value : undefined });
        }}>
          <option value="">{t('longreadPresentation.transitionAuto')}</option>
          <option value="fade">{t('longreadPresentation.transitionFade')}</option>
          <option value="none">{t('longreadPresentation.transitionNone')}</option>
        </select>
      </div>
      <label><input style={{ width: 'auto' }} type="checkbox" checked={settings.chapterReward === true} onChange={(event) => onChange({ chapterReward: event.target.checked })} /> {t('longreadPresentation.reward')}</label>
      <label><input style={{ width: 'auto' }} type="checkbox" checked={settings.allowCopy} onChange={(event) => onChange({ allowCopy: event.target.checked })} /> {t('longreadReader.allowCopy')}</label>
      <label><input style={{ width: 'auto' }} type="checkbox" checked={settings.allowPrint === true} onChange={(event) => onChange({ allowPrint: event.target.checked })} /> {t('longreadReader.allowPrint')}</label>
      <div><label htmlFor="lr-certificate">{t('longreadCertificate.label')}</label><select id="lr-certificate" aria-describedby="lr-certificate-help" value={settings.certificate?.months ?? ''} onChange={(event) => onChange({ certificate: event.target.value === '' ? undefined : { months: Number(event.target.value) } })}>
        <option value="">{t('longreadCertificate.none')}</option><option value={0}>{t('longreadCertificate.unlimited')}</option>
        {[6, 12, 24, 36].map((months) => <option key={months} value={months}>{t('longreadCertificate.months', { count: months })}</option>)}
      </select><p id="lr-certificate-help">{t('longreadCertificate.help')}</p></div>
      <GlossaryEditor value={settings.glossary ?? []} onChange={(glossary) => onChange({ glossary })} />
    </div>;
  if (inline) return fields;
  return <details className="admin-card" style={{ marginBlock: 16 }}>
    <summary style={{ minHeight: 44, cursor: 'pointer' }}>{t('longreadReader.settings')}</summary>
    {fields}
  </details>;
}
