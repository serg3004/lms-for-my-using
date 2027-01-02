// What scripts/admin-mockup-snapshots.mjs takes: the screens of the reference, its windows, and the sizes.

// id -> [title, group, stage 27 module, route of the current app or null]
export const VIEWS = {
  dashboard: ['Дашборд', 'Главное', 'дашборд', '/admin'],
  bi: ['Единый дашборд', 'Главное', 'дашборд', null],
  courses: ['Курсы', 'Обучение', 'курсы и папки', '/admin/courses'],
  tasks: ['Задание', 'Обучение', 'задания', null],
  materials: ['Материалы', 'Обучение', 'материалы', '/admin/materials'],
  lm: ['Учебные материалы', 'Обучение', 'материалы', '/admin/material-library'],
  certs: ['Сертификаты', 'Обучение', 'результаты', '/admin/results'],
  users: ['Пользователи', 'Люди', 'пользователи', '/admin/users'],
  ucard: ['Карточка сотрудника', 'Люди', 'пользователи', '/employee-card'],
  team: ['Моя команда', 'Люди', 'пользователи', '/manager'],
  assignments: ['Назначения', 'Люди', 'назначения', '/admin/assignments'],
  review: ['Проверка работ', 'Люди', 'назначения', '/learn/assessment-reviews'],
  results: ['Результаты', 'Люди', 'результаты', '/admin/results'],
  analytics: ['Аналитика', 'Аналитика', 'отчёты и анализ прогресса', '/admin/results/courses'],
  reports: ['Отчёты', 'Аналитика', 'отчёты и анализ прогресса', null],
  geomap: ['Карта проверок', 'Аналитика', 'отчёты и анализ прогресса', null],
  badge: ['Бейдж и QR', 'Рабочие места', 'настройки', '/badge'],
  wqr: ['QR рабочих мест', 'Рабочие места', 'настройки', null],
  notifc: ['Уведомления', 'Рабочие места', 'настройки', '/learn/notifications'],
  'st-longread': ['Лонгрид', 'Студия', 'студия', '/admin/longreads'],
  'st-checklist': ['Чек-лист', 'Студия', 'студия', '/admin/checklists'],
  'st-test': ['Тест', 'Студия', 'студия', '/admin/assessments'],
  live: ['Сессия проверки', 'Студия', 'студия', '/admin/checklists/sessions'],
  org: ['Организационная структура', 'Организация', 'пользователи', '/admin/departments'],
  pos: ['Должности', 'Организация', 'пользователи', '/admin/positions'],
  arules: ['Автоназначение', 'Организация', 'пользователи', '/admin/org-structure-tools'],
  ufl: ['Поля пользователя', 'Организация', 'пользователи', '/admin/user-fields'],
  uimp: ['Импорт пользователей', 'Организация', 'пользователи', '/admin/users/import'],
  roles: ['Роли', 'Доступ и безопасность', 'оболочка и роли', '/admin/roles'],
  perms: ['Роли и права', 'Доступ и безопасность', 'оболочка и роли', '/admin/custom-roles'],
  pwd: ['Политика паролей', 'Доступ и безопасность', 'журнал аудита и безопасность', null],
  sec: ['Безопасность', 'Доступ и безопасность', 'журнал аудита и безопасность', '/admin/security'],
  audit: ['Журнал аудита', 'Доступ и безопасность', 'журнал аудита и безопасность', '/admin/audit-log'],
  look: ['Оформление', 'Система', 'настройки', '/admin/appearance'],
  ai: ['AI-помощник', 'Система', 'настройки', '/admin/ai'],
  escal: ['Уведомления и эскалации', 'Система', 'настройки', null],
  profile: ['Профиль', 'Система', 'настройки', '/profile'],
  whatsnew: ['Что нового', 'Помощь', 'настройки', '/admin/whats-new'],
  spaces: ['Пространства', 'Аккаунт', 'оболочка и роли', null],
  portal: ['Мой портал', 'Портал пользователя', 'портал пользователя', '/learn'],
  ptcourses: ['Мои курсы', 'Портал пользователя', 'портал пользователя', '/learn/courses'],
  pttests: ['Мои тесты', 'Портал пользователя', 'портал пользователя', '/learn/assessments'],
  ptcerts: ['Сертификаты (портал)', 'Портал пользователя', 'портал пользователя', '/learn/certificates'],
  ptmats: ['Материалы (портал)', 'Портал пользователя', 'портал пользователя', '/learn/materials'],
  ptnotif: ['Уведомления (портал)', 'Портал пользователя', 'портал пользователя', '/learn/notifications'],
};
// Layout of the files: one folder per module, one folder per screen, one file per size and theme, and `parts/` with every block of the
// screen cut out separately (so that the screen can be rebuilt piece by piece).
const FOLDERS = { 'Главное': '01-glavnoe', 'Обучение': '02-obuchenie', 'Люди': '03-lyudi', 'Аналитика': '04-analitika', 'Рабочие места': '05-rabochie-mesta', 'Студия': '06-studiya', 'Организация': '07-organizaciya', 'Доступ и безопасность': '08-dostup', 'Система': '09-sistema', 'Помощь': '10-pomoshch', 'Аккаунт': '11-akkaunt', 'Портал пользователя': '12-portal' };
export const place = (id) => (id.startsWith('dlg-') ? `13-okna/${id}` : id.startsWith('studio-') ? `06-studiya/${id}` : `${FOLDERS[VIEWS[id][1]]}/${id}`);
export const PORTAL = new Set(['portal', 'ptcourses', 'pttests', 'ptcerts', 'ptmats', 'ptnotif']);
// dialogs that open from the demo data: key -> array of D that supplies {id} (or null)
export const DIALOGS = {
  report: null, course: null, task: null, csv: '!ACT.uexp()', import: null, user: null, assign: null, progress: 'assign', due: 'assign', cert: null,
  certview: 'certs', material: null, folder: null, dep: null, group: null, role: null, rptsv: null, ffolder: null, acct: null, lren: null,
  dbname: null, rsnew: null, rpname: null, rpcols: null, fxset: null, lmname: null, lmmem: 'lmp', lmadd: 'lmp', rvw: 'rq', pos: null,
  fld: null, tour: null, keys: null, askai: null, certv: 'certs', ptmv: 'mats', spnew: null, spedit: null, acl: null, cmts: null,
  prelock: "!(() => { D.courses[5].pre = ['c4']; openDlg('prelock', { id: D.courses[5].id }); })()", wedit: null, wscan: 'wp', wprint: null, arule: null, xfer: null, comp: null, geoset: null, esnew: null, chglog: '=({ o: D.courses[0].title })', svnew: "=({ ns: 'users' })",
  mmove: '=({ ids: [D.mats[0].id, D.mats[1].id] })', fparent: "=({ ns: 'courses', n: D.fold.courses[0] })", fmove: "=({ ns: 'courses', cur: '' })",
  cover: "=({ ns: 'courses', id: D.courses[5].id })", rbuild: '=({ rid: RS[0][0] })', rres: '!rrun(rdef(RS[0][0]))', rsname: '=({ cfg: rdef(RS[0][0]) })', lmitem: "=({ kind: 'link' })",
  confirm: '!ACT.cdel({ dataset: { id: D.courses[5].id } })',
};
export const SIZES = [[1366, 900], [1920, 1080], [390, 844]];
export const WIDTHS_MEASURE = [360, 768, 1366, 1536, 1920];
