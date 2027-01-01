import { useEffect, useState } from 'react';
import type { LongreadPublishWarning } from '@lms/shared/longread-theme';
import { listLongreadVersions, publishLongread, type LongreadInfo } from '../../shared/api/longreads.js';
import { exerciseError } from '../longread-exercises/ExerciseRuntime.js';
import { useTranslation } from 'react-i18next';

type Incomplete = NonNullable<Awaited<ReturnType<typeof publishLongread>>['incompleteLanguages']>;

/** Publishing the draft: the question before it, what came back, and the number of the newest version. */
export function useEditorPublishing(target: string, revision: () => number, setInfo: (update: (current: LongreadInfo | null) => LongreadInfo | null) => void) {
  const { t } = useTranslation();
  const [publishing, setPublishing] = useState(false), [publishMessage, setPublishMessage] = useState('');
  const [publishOpen, setPublishOpen] = useState(false), [versionNumber, setVersionNumber] = useState<number | null>(null);
  const [publishWarnings, setPublishWarnings] = useState<LongreadPublishWarning[]>([]);
  const [incompleteLanguages, setIncompleteLanguages] = useState<Incomplete>([]);
  const loadVersion = () => { void listLongreadVersions(target).then((result) => setVersionNumber(result.versions[0]?.number ?? 0)).catch(() => undefined); };
  useEffect(loadVersion, [target]);
  function publishNow() {
    if (publishing) return;
    setPublishing(true); setPublishMessage(''); setPublishWarnings([]); setIncompleteLanguages([]);
    void publishLongread(target, revision()).then((result) => {
      setPublishMessage(t('longreadExercises.published', { version: result.version }));
      setVersionNumber(result.version);
      setInfo((current) => current && { ...current, published: true });
      setPublishWarnings(result.warnings ?? []);
      setIncompleteLanguages(result.incompleteLanguages ?? []);
    }).catch((cause) => setPublishMessage(t(exerciseError(cause)))).finally(() => { setPublishing(false); setPublishOpen(false); });
  }
  return { publishing, publishMessage, publishOpen, setPublishOpen, versionNumber, publishWarnings, incompleteLanguages, publishNow };
}
