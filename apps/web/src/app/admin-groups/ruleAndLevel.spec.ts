import { describe, expect, it } from 'vitest';

import { EMPTY_RULE_FORM, ruleFormFromGroup, ruleFromForm } from './GroupRuleFields.js';
import { nextCompetencyLevel } from '../../features/organization/competencyLevel.js';

describe('competency matrix cell', () => {
  it('cycles the required level 0 -> 1 -> 2 -> 3 -> 0', () => {
    expect([0, 1, 2, 3].map(nextCompetencyLevel)).toEqual([1, 2, 3, 0]);
  });
});

describe('group rule form', () => {
  it('sends only the fields that were chosen', () => {
    expect(ruleFromForm(EMPTY_RULE_FORM)).toEqual({});
    expect(ruleFromForm({ dynamic: true, departmentId: 'd1', positionId: '', role: 'learner', hiredWithinDays: '30' })).toEqual({
      departmentId: 'd1',
      role: 'learner',
      hiredWithinDays: 30,
    });
  });

  it('reads a saved group back into the form', () => {
    expect(ruleFormFromGroup({ isDynamic: true, rule: { positionId: 'p1', hiredWithinDays: 7 } })).toEqual({
      dynamic: true,
      departmentId: '',
      positionId: 'p1',
      role: '',
      hiredWithinDays: '7',
    });
    expect(ruleFormFromGroup({ isDynamic: false, rule: null })).toEqual(EMPTY_RULE_FORM);
  });
});
