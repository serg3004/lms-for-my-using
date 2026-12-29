import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import { SignatureBlock } from '../../shared/SignatureBlock.js';
import type { useLiveCheck } from './useLiveCheck.js';

/** The end of a check run now: the signature where the sheet asks for one, then «Finish». */
export function LiveCheckEnd({ run, signing, ready }: { run: ReturnType<typeof useLiveCheck>; signing: boolean; ready: boolean }) {
  const { t } = useTranslation();
  const instance = run.instance;
  const unsigned = signing && !instance?.signature;
  return <>
    {signing && instance && <SignatureBlock signature={instance.signature} signerName={instance.signerName} signedAt={instance.signedAt} disabled={run.busy} onSign={run.sign} />}
    <Button type="button" variant="primary" disabled={run.busy || !instance || !ready || unsigned} onClick={() => void run.finish()}>{t('liveCheck.finish')}</Button>
  </>;
}
