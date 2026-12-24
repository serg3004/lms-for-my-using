import { test } from './lib/signed-in.js';
import { settle } from './lib/baseline.js';
import { allModesMissing } from './lib/look.js';
import { catalog, sizes } from './lib/reference.js';

// Six studio screens of the reference (editor and reading mode of a longread, a checklist and a test) need a document that the demo organization
// `learnspace-demo` does not have yet (longreads are off there and the library is empty): they are listed with that reason until step 28.11 adds the samples.
for (const screen of catalog.screens.filter((item) => item.kind === 'studio')) {
  test(`студия: ${screen.id}`, () => {
    const reason = 'нет входа: в демо-организации нет документа студии для этого экрана';
    settle(`studio/${screen.id}`, { gaps: [reason] });
    for (const size of sizes) allModesMissing(`studio-look/${screen.id}`, size, reason);
  });
}
