import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getObjectAccess, listAccessCandidates, setObjectAccess, type AccessCandidate, type AccessMember, type ObjectType } from '../api/objectAccess.js';

/** Who may open one object: read on opening, people searched as the name is typed, saved on «Готово». */
export function useObjectAccess(type: ObjectType, id: string, onClose: () => void) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'all' | 'selected'>('all');
  const [members, setMembers] = useState<AccessMember[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<AccessCandidate[]>([]);
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    let live = true;
    getObjectAccess(type, id)
      .then((access) => { if (!live) return; setMode(access.mode); setMembers(access.members); setReadOnly(access.level !== 'edit'); setState('ready'); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [type, id]);

  useEffect(() => {
    if (mode !== 'selected' || search.trim().length < 1) { setFound([]); return; }
    let live = true;
    const timer = window.setTimeout(() => {
      listAccessCandidates(search.trim()).then((rows) => { if (live) setFound(rows.filter((row) => !members.some((member) => member.userId === row.id))); }).catch(() => { if (live) setFound([]); });
    }, 200);
    return () => { live = false; window.clearTimeout(timer); };
  }, [search, mode, members]);

  async function save() {
    setSaving(true);
    setProblem(null);
    try {
      await setObjectAccess(type, id, { mode, members: members.map((member) => ({ userId: member.userId, level: member.level })) });
      onClose();
    } catch {
      setProblem(t('objectDialogs.saveError', 'Unable to save. Try again later.'));
    } finally {
      setSaving(false);
    }
  }

  return { mode, setMode, members, setMembers, state, saving, problem, search, setSearch, found, readOnly, save };
}
