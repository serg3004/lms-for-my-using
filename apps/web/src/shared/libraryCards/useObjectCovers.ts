import { COURSE_COLORS } from '@lms/shared/constants/course-cover';
import { useCallback, useEffect, useState } from 'react';

import { listObjectCovers, setObjectCover, type ObjectCoverType } from '../api/objectCovers.js';

export type CoverLook = { color: string; icon: string };
const defaultIcon: Record<ObjectCoverType, string> = { longread: 'book', assessment: 'star', checklist: 'shield' };

/** An item without a chosen cover gets a steady colour from its id, so the cards of a library are not all alike. */
export function defaultCover(type: ObjectCoverType, id: string): CoverLook {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return { color: COURSE_COLORS[hash % COURSE_COLORS.length]!, icon: defaultIcon[type] };
}

/** The covers chosen in this organization for one kind of item; `look` falls back to the default one. */
export function useObjectCovers(type: ObjectCoverType, enabled = true) {
  const [covers, setCovers] = useState<Record<string, { color: string | null; icon: string | null }>>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    listObjectCovers(type).then((rows) => { if (live) setCovers(Object.fromEntries(rows.map((row) => [row.id, { color: row.color, icon: row.icon }]))); }).catch(() => { /* the default covers stay */ });
    return () => { live = false; };
  }, [type, enabled]);
  const look = useCallback((id: string): CoverLook => {
    const base = defaultCover(type, id);
    const chosen = covers[id];
    return { color: chosen?.color ?? base.color, icon: chosen?.icon ?? base.icon };
  }, [covers, type]);
  const save = useCallback(async (id: string, cover: { color: string | null; icon: string | null }) => {
    await setObjectCover(type, id, cover);
    setCovers((current) => ({ ...current, [id]: cover }));
  }, [type]);
  return { look, save };
}
