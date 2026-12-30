import type { Page } from '@playwright/test';

// The studio lists open as cards for a person. The tests of what is done in them (rows, row actions, the builders) drive the table,
// which a person chooses with the «Таблица» switch; the cards are covered by the visual tests, the parity check and the web unit tests.
const studioViews = ['lms.view.checklists', 'lms.view.assessments', 'lms.view.longreads'];

export const studioListsAsTables = {
  cookies: [],
  origins: [{ origin: 'http://127.0.0.1:5173', localStorage: studioViews.map((name) => ({ name, value: 'table' })) }],
};

/** Only the checklists, for a test of a visual run, whose other lists stay as a person sees them first. */
export const showChecklistsAsTable = (page: Page) => page.addInitScript(() => localStorage.setItem('lms.view.checklists', 'table'));
