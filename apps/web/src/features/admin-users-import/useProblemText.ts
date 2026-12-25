import { useTranslation } from 'react-i18next';

import type { UserFieldView } from '../../shared/api/userFields.js';
import { fieldLabel, languageOf } from '../user-fields/model.js';
import type { ImportProblem } from './importFile.js';

/** The words of one import problem in the interface language (custom field problems name the field by its title). */
export function useProblemText(fields: UserFieldView[]) {
  const { t, i18n } = useTranslation();
  const title = (key: unknown) => { const field = fields.find((item) => item.key === key); return field ? fieldLabel(field, languageOf(i18n.language)) : String(key); };
  return (problem: ImportProblem) => problem.key === 'raw' ? String(problem.params?.['message'] ?? '')
    : problem.key === 'field' ? t(`userFields.importProblem.${String(problem.params?.['kind'])}`, { field: title(problem.params?.['field']) })
    : t(`usersImport.problem.${problem.key}`, problem.params);
}
