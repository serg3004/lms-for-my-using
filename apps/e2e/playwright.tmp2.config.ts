import base from './playwright.accessibility.config.js';
export default { ...base, projects: [{ name: 'chromium', use: { ...(base.projects?.[0]?.use ?? {}), video: 'off', launchOptions: { executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] } } }] };
