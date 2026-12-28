import { createContext } from 'react';

import type { BlockReactions } from '../../shared/api/longreadReactions.js';

export type Reactions = {
  offline: boolean;
  state: Record<string, BlockReactions>;
  react: ((blockId: string, emoji: string | null) => Promise<void>) | null;
};

export const ReactionsContext = createContext<Reactions>({ offline: false, state: {}, react: null });
