import type { exportLocale } from './checklist-report-csv.js';

// The words of the session summary export.

export type SummaryLabels = {
  title: string; sheet: string; actual: string; planned: string; employee: string; observer: string;
  overall: string; observation: string; information: string; department: string; observerDepartment: string;
  evaluated: string; composition: string; general: string; results: string; feedback: string;
  strengths: string; development: string; comment: string; skipped: string; unanswered: string;
  notScored: string; of: string;
};
export const SUMMARY_LABELS: Record<ReturnType<typeof exportLocale>, SummaryLabels> = {
  ru: { title: 'Отчёт Сводка по сессии', sheet: 'Лист наблюдения', actual: 'Фактический период', planned: 'Запланированный период', employee: 'Сотрудник', observer: 'Наблюдатель', overall: 'Общий балл', observation: 'Наблюдение', information: 'Информация по наблюдению', department: 'Подразделение сотрудника', observerDepartment: 'Подразделение наблюдателя', evaluated: 'Дата оценки', composition: 'Состав группы', general: 'Общая информация', results: 'Результаты сессии', feedback: 'Обратная связь', strengths: 'Сильные стороны', development: 'Зоны развития', comment: 'Комментарий', skipped: 'Пропущено', unanswered: 'Нет ответа', notScored: 'Без оценки', of: 'из' },
  en: { title: 'Session summary report', sheet: 'Observation sheet', actual: 'Actual period', planned: 'Scheduled period', employee: 'Employee', observer: 'Observer', overall: 'Overall score', observation: 'Observation', information: 'Observation information', department: 'Employee department', observerDepartment: 'Observer department', evaluated: 'Assessment date', composition: 'Group members', general: 'General information', results: 'Session results', feedback: 'Feedback', strengths: 'Strengths', development: 'Development areas', comment: 'Comment', skipped: 'Skipped', unanswered: 'Unanswered', notScored: 'Not scored', of: 'of' },
  kk: { title: 'Сессияның жиынтық есебі', sheet: 'Бақылау парағы', actual: 'Нақты кезең', planned: 'Жоспарланған кезең', employee: 'Қызметкер', observer: 'Бақылаушы', overall: 'Жалпы ұпай', observation: 'Бақылау', information: 'Бақылау туралы ақпарат', department: 'Қызметкердің бөлімшесі', observerDepartment: 'Бақылаушының бөлімшесі', evaluated: 'Бағалау күні', composition: 'Топ құрамы', general: 'Жалпы ақпарат', results: 'Сессия нәтижелері', feedback: 'Кері байланыс', strengths: 'Күшті жақтар', development: 'Даму аймақтары', comment: 'Түсініктеме', skipped: 'Өткізілді', unanswered: 'Жауап жоқ', notScored: 'Бағаланбаған', of: '/' },
  zh: { title: '会话汇总报告', sheet: '观察表', actual: '实际期间', planned: '计划期间', employee: '员工', observer: '观察员', overall: '总分', observation: '观察', information: '观察信息', department: '员工部门', observerDepartment: '观察员部门', evaluated: '评估日期', composition: '小组成员', general: '基本信息', results: '会话结果', feedback: '反馈', strengths: '优势', development: '改进领域', comment: '备注', skipped: '已跳过', unanswered: '未回答', notScored: '未评分', of: '/' },
};
