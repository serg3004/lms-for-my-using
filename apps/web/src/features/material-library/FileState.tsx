import { useTranslation } from 'react-i18next';

import type { FileCheck } from '../../shared/api/materialLibrary.js';
import { rejectionProblem } from '../longread-files/problem.js';

/**
 * Stage 28.20: whether the file of a material may already be opened. In a list (`short`) only a file that may not is
 * marked; in the card every checked file says its state, and a rejected one says why.
 */
export function FileState({ material, short = false }: { material: FileCheck; short?: boolean }) {
  const { t } = useTranslation();
  const { scanStatus, scanReason } = material;
  if (!scanStatus || (short && scanStatus === 'available')) return null;
  const key = scanStatus === 'rejected' && !short ? `problem.${rejectionProblem(scanReason)}`
    : scanStatus === 'pending' && scanReason === 'scanner_retry' ? 'scan.waiting' : `scan.${scanStatus}`;
  return <span className={`lr-badge${scanStatus === 'available' ? ' lr-badge--ok' : ''}`}>{t(`longreadFiles.${key}`)}</span>;
}
