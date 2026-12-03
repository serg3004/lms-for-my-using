import { fullNameMatches } from './employee-identity.js';

const card = { lastName: 'Иванов', firstName: 'Иван', middleName: 'Иванович' };

describe('fullNameMatches (PR 617)', () => {
  it('accepts the full name, the last and first name, and the last name alone', () => {
    expect(fullNameMatches(card, 'Иванов Иван Иванович')).toBe(true);
    expect(fullNameMatches(card, '  иванов   ИВАН  иванович ')).toBe(true);
    expect(fullNameMatches(card, 'Иванов Иван')).toBe(true);
    expect(fullNameMatches(card, 'Иванов')).toBe(true);
  });

  it('rejects another name, another order and an empty text', () => {
    expect(fullNameMatches(card, 'Иван Иванов')).toBe(false);
    expect(fullNameMatches(card, 'Иванов Пётр')).toBe(false);
    expect(fullNameMatches(card, 'Иванов Иван Петрович')).toBe(false);
    expect(fullNameMatches(card, 'Иванов Иван Иванович Старший')).toBe(false);
    expect(fullNameMatches(card, '   ')).toBe(false);
  });

  it('a card without a middle name has a two-word full form', () => {
    expect(fullNameMatches({ lastName: 'Смит', firstName: 'Джон', middleName: null }, 'Смит Джон')).toBe(true);
    expect(fullNameMatches({ lastName: 'Смит', firstName: 'Джон', middleName: null }, 'Смит Джон Ли')).toBe(false);
  });
});
