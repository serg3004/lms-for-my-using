import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { importStructureLines, type StructureLines } from '../../shared/api/organizationWorkspace.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useOrg } from './orgContext.js';

/** Departments typed as a list, one in a line, levels divided by « / ». */
export function LinesImportCard({ onImported, bare = false }: { onImported: () => void; /** Inside a window that has its own heading. */ bare?: boolean }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const [text, setText] = useState('');
  const [result, setResult] = useState<StructureLines | null>(null);

  const run = (apply: boolean) => {
    let answer: StructureLines | null = null;
    void act(async () => { answer = await importStructureLines(text, apply); }, apply ? t('org.sync.created') : undefined).then((done) => {
      if (!done || !answer) return;
      setResult(apply ? null : answer);
      if (apply) { setText(''); onImported(); }
    });
  };

  return (
    <section className={bare ? undefined : 'hd-card'}>
      {bare ? null : <header className="og-head"><div><h2>{t('org.sync.linesTitle')}</h2></div></header>}
      <div className="og-body" style={bare ? { padding: 0 } : undefined}>
        <p className="og-muted">{t('org.sync.linesHint')}</p>
        <textarea aria-label={t('org.sync.linesLabel')} className="og-in" maxLength={20000} onChange={(event) => { setText(event.target.value); setResult(null); }} placeholder={t('org.sync.linesPlaceholder')} rows={7} value={text} />
        <div className="og-actions">
          <Button disabled={!text.trim()} onClick={() => run(false)} type="button" variant="secondary"><LineIcon name="check" size={16} />{t('org.sync.check')}</Button>
          {result?.lines.some((line) => !line.exists) ? <Button onClick={() => run(true)} type="button">{t('org.sync.create')}</Button> : null}
        </div>
        {result ? (
          <ul className="og-people">
            {result.lines.map((line) => (
              <li key={line.path.join('/')}>
                <span aria-hidden="true" className="og-mark"><LineIcon name={line.exists ? 'check' : 'plus'} size={15} /></span>
                <div><b>{line.path.join(' / ')}</b><small>{line.exists ? t('org.sync.exists') : t('org.sync.willCreate')}</small></div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
