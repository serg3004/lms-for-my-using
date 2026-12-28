import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCertificateDesign, previewCertificateDesign, saveCertificateDesign, type CertificateDesign } from '../../shared/api/certificateForm.js';
import { saveFile } from '../../shared/saveFile.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { smallPicture } from './smallPicture.js';

const TEXT_FIELDS = [['title', 80], ['lead', 120], ['action', 120], ['signerName', 80], ['signerTitle', 80]] as const;
const DEFAULT_ACCENT = '#4f46e5';

type FieldsProps = { design: CertificateDesign; patch: (next: CertificateDesign) => void; choose: (field: 'logo' | 'signature', file: File | undefined) => Promise<void> };

function CertificateFields({ design, patch, choose }: FieldsProps) {
  const { t } = useTranslation();
  return (
    <div className="lr-fgrid">
      <p className="lr-field" style={{ gridColumn: '1 / -1' }}><small>{t('certForm.hint')}</small></p>
      {TEXT_FIELDS.map(([field, max]) => (
        <div className="lr-field" key={field}>
          <label htmlFor={`cert-${field}`}>{t(`certForm.${field}`)}</label>
          <input className="lr-input" id={`cert-${field}`} maxLength={max} onChange={(event) => patch({ [field]: event.target.value })} placeholder={t(`certForm.${field}Ph`)} value={design[field] ?? ''} />
        </div>
      ))}
      <div className="lr-field">
        <label htmlFor="cert-accent">{t('certForm.accent')}</label>
        <input className="lr-input" id="cert-accent" onChange={(event) => patch({ accent: event.target.value })} style={{ height: 42 }} type="color" value={design.accent || DEFAULT_ACCENT} />
      </div>
      {(['logo', 'signature'] as const).map((field) => (
        <div className="lr-field" key={field}>
          <label htmlFor={`cert-${field}`}>{t(`certForm.${field}`)}</label>
          <input accept="image/png,image/jpeg" className="lr-input" id={`cert-${field}`} onChange={(event) => { void choose(field, event.target.files?.[0]); event.target.value = ''; }} type="file" />
          {design[field] ? <>
            <img alt={t(`certForm.${field}`)} src={design[field]} style={{ maxHeight: 60, maxWidth: '100%', justifySelf: 'start' }} />
            <Button size="sm" type="button" variant="text" onClick={() => patch({ [field]: '' })}>{t('certForm.remove')}</Button>
          </> : null}
        </div>
      ))}
    </div>
  );
}

/** Stage 28.10: the organization's own certificate: its texts, colour, logo and signature, with a sample PDF before saving. */
export function CertificateFormWindow({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [design, setDesign] = useState<CertificateDesign | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getCertificateDesign().then((value) => { if (alive) setDesign(value ?? {}); }).catch(() => { if (alive) setError(t('certForm.loadError')); });
    return () => { alive = false; };
  }, [t]);
  const patch = (next: CertificateDesign) => setDesign((current) => ({ ...current, ...next }));

  async function choose(field: 'logo' | 'signature', file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      patch({ [field]: await smallPicture(file) });
    } catch {
      setError(t('certForm.pictureError'));
    }
  }

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(t(failure));
    } finally {
      setBusy(false);
    }
  }

  const preview = () => run(async () => {
    const file = await previewCertificateDesign(design ?? {});
    saveFile(file.blob, file.filename ?? 'certificate-sample.pdf');
  }, 'certForm.previewError');
  const save = () => run(async () => { await saveCertificateDesign(design ?? {}); onClose(); }, 'certForm.saveError');

  return (
    <WindowFrame
      onClose={onClose}
      open
      title={t('certForm.window')}
      wide
      footer={<>
        <Button type="button" variant="text" disabled={busy || !design} onClick={() => void preview()}>{t('certForm.preview')}</Button>
        <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="button" disabled={busy || !design} onClick={() => void save()}>{t('common.save')}</Button>
      </>}
    >
      {!design ? <p role="status">{error ?? t('learn.loading')}</p> : (
        <CertificateFields choose={choose} design={design} patch={patch} />
      )}
      {design && error ? <p className="admin-form__error" role="alert">{error}</p> : null}
    </WindowFrame>
  );
}
