import { useEffect, useState } from 'react';

import { buildReport, createBuilderReport, deleteBuilderReport, listBuilderReports, type BuilderConfig, type BuilderResult, type SavedBuilderReport } from '../../shared/api/analytics.js';
import { DEFAULT_BUILDER, normalize } from './builderModel.js';

/** A custom period is sent only with both days, the start not after the end. */
const ready = (config: BuilderConfig) => config.period !== 'custom' || Boolean(config.from && config.to && config.from <= config.to);

/** The choices of the builder, the counted result of them (the previous one stays while the next is counted) and the saved ones. */
export function useBuilder(language: string, onError: () => void) {
  const [config, setConfig] = useState<BuilderConfig>(DEFAULT_BUILDER);
  const [title, setTitle] = useState('');
  const [result, setResult] = useState<BuilderResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<SavedBuilderReport[]>([]);
  // The picture, the order and the number shown do not change what the server counts.
  const counted = JSON.stringify([config.ds, config.measure, config.dim, config.dim2, config.period, config.from, config.to, config.filterDim, config.filterValue, language]);

  useEffect(() => {
    if (!ready(config)) return undefined;
    const controller = new AbortController();
    buildReport(config, language, controller.signal)
      .then((value) => { setResult(value); setFailed(false); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counted]);

  useEffect(() => {
    listBuilderReports().then(setSaved).catch(() => undefined);
  }, []);

  return {
    config, title, result, failed, saved,
    change: (patch: Partial<BuilderConfig>) => { setTitle(''); setConfig((current) => normalize({ ...current, ...patch })); },
    open: (next: BuilderConfig, name: string) => { setTitle(name); setConfig(normalize(next)); },
    save: (name: string) => createBuilderReport(name, config).then((item) => { setSaved((items) => [item, ...items]); setTitle(name); return true; }).catch(() => { onError(); return false; }),
    remove: (item: SavedBuilderReport) => deleteBuilderReport(item.id).then(() => setSaved((items) => items.filter((other) => other.id !== item.id))).catch(onError),
  };
}
