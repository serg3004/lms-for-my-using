import { useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { previewChecklistSessionImport, type SessionImportPreview } from '../../../shared/api/checklistSessions.js';
import { sessionImportError } from '../SessionEmployeeImport.js';
import type { useLearnerPicker } from './useLearnerPicker.js';

type Parts = { importMode: boolean; observerId: string | undefined; setSelected: ReturnType<typeof useLearnerPicker>['setSelected']; t: TFunction };

/** The file with employees: choosing it, previewing it and taking the ready rows as the chosen employees. */
export function useSessionImport({ importMode, observerId, setSelected, t }: Parts) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SessionImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<{ settings: string; file: File; operationId: string } | null>(null);
  useEffect(() => {
    if (importMode && preview) setSelected(new Map(preview.rows.filter((row) => row.status === 'ready' && row.employee?.id !== observerId).map((row) => [row.employee!.id, { ...row.employee!, position: null }])));
  }, [importMode, preview, observerId, setSelected]);
  async function previewFile() {
    if (!file) return;
    setBusy(true); setError(null);
    try { setPreview(await previewChecklistSessionImport(file)); }
    catch (cause) { setPreview(null); setSelected(new Map()); setError(sessionImportError(cause, t)); }
    finally { setBusy(false); }
  }
  return {
    file, busy, error, previewFile,
    rows: preview?.rows.map((row) => row.employee?.id === observerId && row.status === 'ready' ? { ...row, status: 'skipped' as const, reason: 'self_observer' as const } : row) ?? null,
    choose(next: File | null) {
      const tooLarge = !!next && next.size > 1024 * 1024;
      setFile(tooLarge ? null : next); setPreview(null); setSelected(new Map()); setError(tooLarge ? t('sessionImport.errors.file_limit') : null); request.current = null;
    },
    /** The same file with the same settings keeps one operation id, so a repeated send creates nothing twice. */
    operationId(settings: object, sent: File) {
      const key = JSON.stringify(settings);
      if (request.current?.settings !== key || request.current.file !== sent) request.current = { settings: key, file: sent, operationId: crypto.randomUUID() };
      return request.current.operationId;
    },
    reset() { setFile(null); setPreview(null); setError(null); setBusy(false); request.current = null; },
  };
}
