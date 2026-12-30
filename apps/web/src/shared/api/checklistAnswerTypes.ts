/** Plan 28.11 (9): a number answer with its limits, and a follow-up question that names the explanation field. */
export type ChecklistAnswerFields = {
  answerKind?: 'mark' | 'number';
  numberMin?: number | null;
  numberMax?: number | null;
  unit?: string | null;
  noteQuestion?: string | null;
  /** Plan 28.11 (1): the lesson of this criterion; without it the lesson of the sheet is given. */
  remedialLongreadId?: string | null;
};

/** The signature of the checked person on a sheet (a small PNG data URL). */
export type ChecklistSignatureFields = {
  signature?: string | null;
  signerName?: string | null;
  signedAt?: string | null;
};

export type ChecklistReportSignature = {
  signature?: { image: string; signerName: string; signedAt: string | null } | null;
};
