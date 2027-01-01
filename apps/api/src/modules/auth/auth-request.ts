import type { AuthHeaders } from './auth.cookies.js';

export type AuthRequest = {
  headers: AuthHeaders & { 'user-agent'?: string | string[] | undefined };
  method?: string;
  ip?: string | undefined;
};
