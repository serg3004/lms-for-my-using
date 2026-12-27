import { SetMetadata } from '@nestjs/common';

import type { UndoRuleName } from './undo-rules.js';

export const UNDOABLE_KEY = 'undoable';

/** The route deletes something and the person can take it back: the answer carries `x-undo-id` for `POST /undo/:id`. */
export const Undoable = (rule: UndoRuleName) => SetMetadata(UNDOABLE_KEY, rule);

/** Set on the request when the deleted thing's files must stay until the deletion can no longer be taken back. */
export type KeepsFiles = { undoKeepsFiles?: boolean };
