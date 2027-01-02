import type { Prisma } from '@prisma/client';

import { normalizeText, optionKeyFromTitle, FIELD_LANGUAGES, WORK_SCHEDULE_KEY, type FieldLabels, type FieldOption, type FieldType } from './user-field-values.js';

const TEMPLATE: Array<{ key: string; labels: FieldLabels; type: FieldType; unique?: boolean; searchable?: boolean; visibleTo: string[]; editableBy: string[] }> = [
  { key: 'employee_number', labels: { ru: 'Табельный номер', en: 'Employee number', kk: 'Табель нөмірі', zh: '工号' }, type: 'text', unique: true, searchable: true, visibleTo: ['manager'], editableBy: [] },
  { key: 'whatsapp', labels: { ru: 'WhatsApp', en: 'WhatsApp', kk: 'WhatsApp', zh: 'WhatsApp' }, type: 'phone', visibleTo: ['manager', 'self'], editableBy: ['self'] },
  { key: 'telegram', labels: { ru: 'Telegram', en: 'Telegram', kk: 'Telegram', zh: 'Telegram' }, type: 'phone', visibleTo: ['manager', 'self'], editableBy: ['self'] },
  { key: 'hire_date', labels: { ru: 'Дата приёма', en: 'Hire date', kk: 'Қабылдау күні', zh: '入职日期' }, type: 'date', visibleTo: ['manager', 'self'], editableBy: [] },
  { key: WORK_SCHEDULE_KEY, labels: { ru: 'График работы', en: 'Work schedule', kk: 'Жұмыс кестесі', zh: '工作时间表' }, type: 'list', visibleTo: ['manager', 'self'], editableBy: ['manager'] },
];

const DEFAULT_SCHEDULE_OPTIONS: FieldOption[] = [
  { key: '2-2', labels: { ru: '2/2', en: '2/2', kk: '2/2', zh: '2/2' } },
  { key: '5-2', labels: { ru: '5/2', en: '5/2', kk: '5/2', zh: '5/2' } },
  { key: 'shift', labels: { ru: 'Сменный', en: 'Shift work', kk: 'Ауысымды', zh: '轮班' } },
];

export function optionMatches(option: FieldOption, text: string): boolean {
  const wanted = normalizeText(text);
  return option.key === wanted || FIELD_LANGUAGES.some((language) => normalizeText(option.labels[language]) === wanted);
}

type Tx = Prisma.TransactionClient;
type Shift = { id: string; shift: string };

/** The options of a new work schedule: the ready-made ones and one per other `shift` text the users already have. */
async function scheduleOptions(tx: Tx, organizationId: string) {
  const shifts: Shift[] = (await tx.user.findMany({ where: { organizationId, deletedAt: null, shift: { not: null } }, select: { id: true, shift: true } }))
    .flatMap((user) => (user.shift && user.shift.trim() ? [{ id: user.id, shift: user.shift.trim() }] : []));
  const options = [...DEFAULT_SCHEDULE_OPTIONS];
  const taken = new Set(options.map((option) => option.key));
  for (const { shift } of shifts) {
    if (options.some((option) => optionMatches(option, shift))) continue;
    const key = optionKeyFromTitle(shift, taken);
    taken.add(key);
    options.push({ key, labels: { ru: shift, en: shift, kk: shift, zh: shift } });
  }
  return { options, shifts };
}

/** Every user keeps the shift they had, now as the value of the field; returns how many were carried over. */
async function migrateShifts(tx: Tx, organizationId: string, fieldId: string, { options, shifts }: { options: FieldOption[]; shifts: Shift[] }) {
  const data = shifts.flatMap(({ id, shift }) => {
    const option = options.find((candidate) => optionMatches(candidate, shift));
    return option ? [{ organizationId, userId: id, fieldId, value: option.key, normalizedValue: option.key }] : [];
  });
  if (data.length > 0) await tx.userFieldValue.createMany({ data, skipDuplicates: true });
  return data.length;
}

/** Creates the fields of the set that the organization does not have yet and marks the organization as seeded. */
export async function applyFieldTemplate(tx: Tx, organizationId: string) {
  const existing = new Set((await tx.userFieldDefinition.findMany({ where: { organizationId }, select: { key: true } })).map((row) => row.key));
  const last = await tx.userFieldDefinition.aggregate({ where: { organizationId }, _max: { sortOrder: true } });
  let order = last._max.sortOrder ?? 0;
  const created: string[] = [];
  let migratedShifts = 0;
  for (const item of TEMPLATE) {
    if (existing.has(item.key)) continue;
    order += 10;
    const schedule = item.key === WORK_SCHEDULE_KEY ? await scheduleOptions(tx, organizationId) : undefined;
    const definition = await tx.userFieldDefinition.create({
      data: { organizationId, key: item.key, labels: item.labels, type: item.type, isUnique: item.unique ?? false, searchable: item.searchable ?? false, ...(schedule ? { options: schedule.options } : {}), visibleTo: item.visibleTo, editableBy: item.editableBy, sortOrder: order },
    });
    created.push(item.key);
    if (schedule) migratedShifts = await migrateShifts(tx, organizationId, definition.id, schedule);
  }
  await tx.organization.updateMany({ where: { id: organizationId, userFieldsSeededAt: null }, data: { userFieldsSeededAt: new Date() } });
  return { created, skipped: TEMPLATE.map((item) => item.key).filter((key) => existing.has(key)), migratedShifts };
}
