import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { getCurrentUser } from '../shared/api/auth.js';
import { BadgeSignIn } from '../features/badge/BadgeSignIn.js';
import { badgeTokenFrom } from '../features/badge/badgeToken.js';
import { startPageStyle, useStartPageBackground } from '../shared/startPages.js';
import { SkipLink } from '../shared/ui.js';

/** PR 506: `/badge`, the screen of a shared tablet or computer: scan the badge, type the PIN, do only what is assigned. */
export function BadgePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [initialToken] = useState(() => badgeTokenFrom(window.location.hash.replace(/^#/, '')));
  useEffect(() => {
    // PR 507: a signed-in person (not a kiosk session) who scans a badge opens the employee card instead of the PIN screen.
    if (!initialToken) return;
    let cancelled = false;
    getCurrentUser()
      .then((user) => {
        if (!cancelled && user && !user.kiosk) navigate(`/employee-card#${initialToken}`, { replace: true });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [initialToken, navigate]);
  const organization = new URLSearchParams(window.location.search).get('org') ?? '';
  const background = useStartPageBackground('badge', organization);
  return (
    <>
      <SkipLink label={t('a11y.skipToContent')} />
      <main className="login-page" id="main-content" style={startPageStyle(background.image, background.dim)} tabIndex={-1}>
        <section className="login-hero" aria-labelledby="badge-hero-title">
          <div className="login-hero__brand">LearnSpace</div>
          <div className="login-hero__content">
            <h1 id="badge-hero-title">{t('badge.scan.title')}</h1>
            <p>{t('login.heroText')}</p>
          </div>
          <div aria-hidden="true" />
        </section>
        <section className="login-side">
          <div className="login-card">
            <BadgeSignIn initialToken={initialToken} onSignedIn={() => navigate('/learn', { replace: true })} />
          </div>
        </section>
      </main>
    </>
  );
}
