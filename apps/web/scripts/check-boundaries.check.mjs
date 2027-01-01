import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import { cycles, references, wrongDirection } from './check-boundaries.mjs';

const root = '/site';
const graphOf = (files) => references(root, new Map(Object.entries(files).map(([name, text]) => [join(root, name), text])));

test('shared and features may not reach upwards, not even for a type or lazily', () => {
  const graph = graphOf({
    'shared/a.ts': "import type { B } from '../features/x/b.js';\n",
    'features/x/b.ts': "export const load = () => import('../../app/c.js');\n",
    'app/c.tsx': "import { a } from '../shared/a.js';\n",
  });
  assert.deepEqual(wrongDirection(root, graph), ['shared/a.ts → features/x/b.ts', 'features/x/b.ts → app/c.tsx']);
});

test('a cycle is reported; a type or a lazy reference does not make one', () => {
  const graph = graphOf({
    'shared/a.ts': "import { b } from './b.js';\n",
    'shared/b.ts': "export * from './a.js';\n",
    'shared/c.ts': "import type { D } from './d.js';\n",
    'shared/d.ts': "import {\n  c,\n} from './c.js';\nexport const later = () => import('./c.js');\n",
  });
  assert.deepEqual(cycles(root, graph), ['shared/a.ts → shared/b.ts → shared/a.ts']);
});
