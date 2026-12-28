import { ApiClientError } from './apiClient.js';

type Translate = (key: string, fallback: string) => string;

const tooManyRequestsCode = 'TOO_MANY_REQUESTS';
const genericLoginErrorKey = 'login.errors.generic';
const invalidCredentialsLoginErrorKey = 'login.errors.invalidCredentials';
const tooManyRequestsLoginErrorKey = 'login.errors.tooManyRequests';

/** The organization lets people in only from listed addresses, and this one is not listed. */
export function isAddressRefused(error: unknown) {
  return error instanceof ApiClientError && error.details[0]?.code === 'AUTH_IP_NOT_ALLOWED';
}

export function getLoginErrorMessage(error: unknown, t: Translate) {
  if (!(error instanceof ApiClientError)) {
    return t(genericLoginErrorKey, 'Login failed');
  }

  if (error.status === 429 || error.code === tooManyRequestsCode) {
    return t(tooManyRequestsLoginErrorKey, 'Too many attempts. Please wait and try again.');
  }

  if (isAddressRefused(error)) {
    return t('securityPage.ipNotAllowed', 'Sign-in from this address is not allowed by your organization.');
  }

  if (error.code === 'AUTH_INVALID_CREDENTIALS') {
    return t(invalidCredentialsLoginErrorKey, 'Invalid organization, email, or password.');
  }

  return t(genericLoginErrorKey, 'Login failed');
}
