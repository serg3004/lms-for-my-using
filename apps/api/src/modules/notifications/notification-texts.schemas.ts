import { z } from 'zod';

import { TEXT_LANGS } from '../../common/custom-texts.js';

/** An empty field means «the standard wording». */
export const notificationTextSchema = z.object({
  key: z.string().min(1).max(100),
  lang: z.enum(TEXT_LANGS),
  title: z.string().trim().max(200),
  body: z.string().trim().max(4000),
}).strict();

export type NotificationTextInput = z.infer<typeof notificationTextSchema>;
