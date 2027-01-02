import { apiRequest } from '../../shared/apiClient.js';
import { newEditorQuestion, type EditorQuestion } from './editorModel.js';

type Content = Omit<EditorQuestion, 'id' | 'options' | 'bankEntryId'> & {
  options: Omit<EditorQuestion['options'][number], 'id'>[];
};
export type Entry = { id: string; title: string; content: Content };
export type Bank = { folders: { id: string; name: string }[]; entries: Entry[]; total?: number; page?: number; pageSize?: number };
export type Usage = {
  confirmation: string;
  assessments: { title: string }[];
  courses: { title: string }[];
  longreads: { title: string }[];
};

export function writeBank<T>(path: string, body: unknown, method = 'POST') {
  return apiRequest<T>(path, { method, body: JSON.stringify(body) });
}

export function questionContent(question: EditorQuestion): Content {
  const { title, type, text, imageUrl, material, points, definition, scoringMode, options, correctFeedback, incorrectFeedback, topic } = question;
  return {
    title, type, text, imageUrl, material, points, definition, scoringMode, correctFeedback, incorrectFeedback, topic,
    options: options.map(({ text, imageUrl, material, isCorrect }) => ({ text, imageUrl, material, isCorrect })),
  };
}

/** An example workbook: the columns the import reads. */
export async function downloadBankTemplate(label: (key: string) => string) {
  const { Workbook } = await import('exceljs');
  const book = new Workbook();
  book.addWorksheet('Questions').addRows([
    ['title', 'correct_answer', 'incorrect_answer'],
    [label('exampleQuestion'), label('exampleCorrect'), label('exampleIncorrect')],
  ]);
  const blob = new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'question-bank.xlsx';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Reads a workbook of questions into a folder; answers with the numbers of the rows that were refused. */
export async function importBankFile(file: File, folderId: string) {
  if (file.size > 1024 * 1024) throw new Error('File too large');
  const { Workbook } = await import('exceljs');
  const book = new Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount > 101) throw new Error('Invalid row count');
  const rows: { row: number; content: Content }[] = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    rows.push({ row: number, content: {
      ...questionContent(newEditorQuestion()), title: row.getCell(1).text,
      options: [2, 3].map((column) => ({ text: row.getCell(column).text, imageUrl: null, isCorrect: column === 2 })),
    } });
  });
  return writeBank<{ errors: number[] }>('/question-bank/import', { folderId, rows });
}
