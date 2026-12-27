import { z } from 'zod';

/** The body of «start this check-list»: the token of the workplace code a person came by, when there is one. */
export const startChecklistSchema = z.object({ workplaceToken: z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/).optional() });
