import { useMemo } from 'react';

import { qrSvg } from '../admin-checklists/publicQr.js';
import { workplaceLink, type Workplace } from '../../shared/api/workplaces.js';

/** The QR code of a workplace as an image: drawn in the browser, nothing about the code leaves the page. */
export function WorkplaceQr({ workplace, label, size }: { workplace: Pick<Workplace, 'token' | 'name'>; label: string; size: number }) {
  const src = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(workplaceLink(workplace.token), { margin: 1 }))}`, [workplace.token]);
  return <img alt={label} className="wp-qr" height={size} src={src} width={size} />;
}
