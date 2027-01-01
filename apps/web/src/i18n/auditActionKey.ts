/** Audit actions are text keys with dots replaced by underscores. */
export const auditActionKey = (action: string) => action.replace(/\./g, '_');
