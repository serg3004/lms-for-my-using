import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { getLoginErrorMessage } from '../../shared/apiErrorFeedback.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { googleLogin } from '../../shared/api/googleLogin.js';
import { isTwoFactorChallenge, type TwoFactorChallenge } from '../../shared/api/security.js';
import { takeGoogleReturn } from './googleRedirect.js';

type Signed = Exclude<Awaited<ReturnType<typeof googleLogin>>, TwoFactorChallenge>;
type Page = {
  onStart: (organizationId: string) => void;
  onChallenge: (challenge: TwoFactorChallenge) => void;
  onSignedIn: (user: Signed['user']) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};

/** Stage 28.10: the way back from Google to the sign-in page. The token is taken from the address once, so a second run finds nothing. */
export function useGoogleReturn(page: Page) {
  const { t } = useTranslation();
  useEffect(() => {
    const back = takeGoogleReturn();
    if (!back) return;
    page.onStart(back.organizationId);
    googleLogin(back)
      .then((result) => { if (isTwoFactorChallenge(result)) page.onChallenge(result); else page.onSignedIn(result.user); })
      .catch((error: unknown) => page.onError(error instanceof ApiClientError && error.details[0]?.code === 'AUTH_PASSWORD_FIRST' ? t('googleLogin.passwordFirst')
        : error instanceof ApiClientError && error.status === 401 ? t('googleLogin.noAccount') : getLoginErrorMessage(error, t)))
      .finally(page.onEnd);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page is opened from Google
  }, []);
}
