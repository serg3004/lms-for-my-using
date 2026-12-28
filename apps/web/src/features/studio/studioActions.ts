import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { usePageActions, type PageAction } from '../../shared/shell/pageActions.js';

type Kind = { kind: string; href: string; run: string };

type Props = {
  kinds: Kind[];
  current: Kind;
  switchable: boolean;
  run?: { onOpen: () => void; disabled?: boolean; active?: boolean; onEdit?: () => void };
  results?: string;
  commands: PageAction[];
};

/** What «Search actions» offers in every studio editor: its own commands, the modes and the other libraries. */
export function useStudioActions({ kinds, current, switchable, run, results, commands }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const modes: PageAction[] = [];
  if (run && !run.disabled && !run.active) modes.push({ key: 'run', label: t(`studio.view.${current.run}`), run: run.onOpen });
  if (run?.active && run.onEdit) modes.push({ key: 'edit', label: t('studio.view.edit'), run: run.onEdit });
  if (results) modes.push({ key: 'results', label: t('studio.view.results'), run: () => navigate(results) });
  const libraries = switchable ? kinds.filter((item) => item.kind !== current.kind) : [];
  usePageActions([...commands, ...modes, ...libraries.map((item) => ({ key: item.kind, label: `${t('studio.open')}: ${t(`shell.entry.${item.kind}`)}`, run: () => navigate(item.href) }))]);
}
