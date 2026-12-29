import { useTranslation } from 'react-i18next';
import { PrintMediaPlaceholder, useLongreadImageUrl } from '../longread-files/Media.js';

/** A picture of a longread without its own caption; shows a status line while the file is checked or when it is unavailable. */
export function Picture({ fileId, alt, className }: { fileId: string | null; alt: string; className?: string }) {
  const { t } = useTranslation(); const { url, animated, error, failed, retry } = useLongreadImageUrl(fileId);
  if (!fileId) return <p className="lv-status lr-empty">{t('longreadFiles.noImage')}</p>;
  if (!url) return <p className="lv-status" role="status">{t(error ? 'longreadFiles.unavailable' : 'longreadFiles.checking')}{error && <button type="button" className="admin-btn admin-btn--secondary" onClick={retry}>{t('longread.retry')}</button>}</p>;
  return <><img className={animated ? `${className ?? ''} lr-no-print` : className} src={url} alt={alt} loading="lazy" onError={failed} />{animated && <PrintMediaPlaceholder kind="animation" />}</>;
}
