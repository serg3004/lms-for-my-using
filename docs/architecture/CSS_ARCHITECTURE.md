# CSS architecture

The shared styles of the web application are listed in one place:
`apps/web/src/styles/index.css`. Components and route modules do not import these
files; the build decides what each screen loads.

## What a screen loads

`apps/web/build/split-styles.ts` (a Vite plugin) splits the shared files by block,
the class name before `__` or `--` (`.an-tile__value` belongs to `an-tile`):

- a block that a module of the first screen mentions stays in `index.css`, as do
  `tokens.css`, `global.css` and rules without a class;
- every other block is taken out of `index.css` and imported by every module that
  mentions it, so it arrives with the screens that use it;
- blocks mentioned by exactly the same modules travel together, and a block that no
  module mentions stays in `index.css`, so no rule is lost.

Consequences for new code:

- write the class name in a string of the module that renders it (a whole name or a
  prefix ending in `-`, such as `an-tone-${tone}`);
- a rule must not rely on file order to beat a rule of **another** block, because
  the two files can arrive in either order: make the selector more specific
  instead (`.admin-dialog.admin-user-dialog`).

## Cascade layers

The entry point establishes this order before loading any rules:

1. `tokens` — application-wide design decisions from `tokens.css`;
2. `base` — document defaults and element normalization from `global.css`;
3. `layout` — shared structural primitives (reserved for extraction as needed);
4. `components` — reusable UI and design-system classes from `ui.css`;
5. `features` — route/workspace styles (`admin.css`, public home, and login);
6. `utilities` — narrowly scoped helpers (reserved for extraction as needed);
7. `overrides` — documented compatibility fixes only.

Layer priority is determined by that declaration, not by the order in which a
route module is evaluated. New stylesheets must be imported into a named layer
from `index.css`.

## Tokens

All custom properties are defined once in `tokens.css`. Feature styles should
consume these variables instead of creating aliases or duplicating definitions.
Theme settings may still update the token values on the root element at runtime.

## Automated checks

`pnpm --filter @lms/web lint:css` runs Stylelint and the architecture guard. The
Stylelint configuration rejects invalid declarations, duplicate selectors, IDs
beyond the root-level allowance, and selectors above the agreed specificity
ceiling. The guard verifies named-layer imports and unique token ownership.

`pnpm --filter @lms/web build` also enforces two emitted-CSS budgets
(`apps/web/scripts/check-css-bundle.mjs`, which holds the numbers and their
history): one for all stylesheets together and a much lower one for the
stylesheets of the first opening. Change a budget only with an explanation of the
measured impact in the pull request.
Responsive Playwright tests remain the visual-regression gate.
