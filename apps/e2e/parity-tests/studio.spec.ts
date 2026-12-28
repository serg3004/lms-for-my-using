import { createHash } from 'node:crypto';
import { test } from './lib/signed-in.js';
import { settle } from './lib/baseline.js';
import { lookAtAllModes } from './lib/look.js';
import { openApp, viewportOf } from './lib/page.js';
import { catalog, sizes } from './lib/reference.js';

/** The same identifier the demo seed gives a record (`apps/api/prisma/mockup-demo-seed.mjs`). */
const demoId = (kind: string, key: string) => {
  const h = createHash('sha256').update(`mockup-demo:${kind}:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// The editor of a longread, a checklist and a test of the demo organization (stage 28.11), and the reading mode behind the run tab of each head.
const editors: Record<string, { route: string; run: string }> = {
  longread: { route: `/admin/longreads/${demoId('longread', 'welcome')}`, run: 'Чтение' },
  checklist: { route: `/admin/checklists?checklistId=${demoId('checklist', '0')}`, run: 'Выполнение' },
  test: { route: `/admin/assessments/${demoId('assessment', 't2')}/edit?tab=questions`, run: 'Прохождение' },
};

for (const screen of catalog.screens.filter((item) => item.kind === 'studio')) {
  const [, kind, mode] = screen.id.split('-') as [string, string, string];
  for (const size of sizes) {
    test.describe(`студия: ${screen.id} ${size}`, () => {
      test.use({ viewport: viewportOf(size) });

      test('четыре режима темы', async ({ page, context }) => {
        const editor = editors[kind]!;
        await openApp(page, editor.route);
        const run = page.getByRole('button', { name: editor.run, exact: true });
        await run.waitFor();
        if (mode === 'run') await run.click();
        // The pages of a longread arrive after the reading mode opens.
        await page.getByText('Загрузка главы').waitFor({ state: 'hidden' });
        await page.waitForLoadState('networkidle');
        await lookAtAllModes(page, context, screen, size, `studio-look/${screen.id}`);
        settle(`studio/${screen.id}`, { gaps: [] });
      });
    });
  }
}
