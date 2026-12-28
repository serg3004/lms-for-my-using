import { useMemo } from 'react';

import { qrSvg } from '../features/admin-checklists/publicQr.js';

const ORGANIZATION_KEY = /^[\p{L}\p{N}._-]{1,100}$/u;

/** The link of the organization QR: `/login?org=<id or short name>&method=number`. */
export function loginLinkFor(origin: string, organization: string) {
  return `${origin}/login?org=${encodeURIComponent(organization.trim())}&method=number`;
}

export function OrganizationQr({ organization, t }: { organization: string; t: (key: string) => string }) {
  const trimmed = organization.trim();
  // An organization id or short name is letters, digits, dots, dashes and underscores: anything else makes no link.
  const link = ORGANIZATION_KEY.test(trimmed) ? loginLinkFor(window.location.origin, trimmed) : '';
  const image = useMemo(() => (link ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(link))}` : null), [link]);
  return (
    <div className="login-qr">
      <p>{t('startPages.orgQr.hint')}</p>
      {image ? (
        <>
          <img alt={t('startPages.orgQr.imageLabel')} src={image} />
          <a className="login-form__forgot" href={link}>{t('startPages.orgQr.openLink')}</a>
          <p>{t('startPages.orgQr.note')}</p>
        </>
      ) : (
        <p role="status">{t('startPages.orgQr.needOrganization')}</p>
      )}
    </div>
  );
}
