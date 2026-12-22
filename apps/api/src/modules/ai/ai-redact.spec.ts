import { redactPersonalData } from './ai-redact.js';

describe('redactPersonalData (stage 27.20)', () => {
  it('replaces mail addresses, phone numbers and the given names, and keeps the rest', () => {
    expect(redactPersonalData('Пишите anna.ivanova+test@mail.example.com или звоните +7 (701) 123-45-67.', [])).toBe('Пишите [email] или звоните [phone].');
    expect(redactPersonalData('Анна Иванова просит. АННА тоже.', ['Анна', 'Иванова', 'Анна Иванова'])).toBe('[name] просит. [name] тоже.');
  });

  it('leaves short numbers, years and one-letter names alone', () => {
    expect(redactPersonalData('В 2026 году курс на 45 минут', ['А'])).toBe('В 2026 году курс на 45 минут');
  });

  it('is safe with names that look like patterns', () => {
    expect(redactPersonalData('a.b (c) d', ['a.b (c)'])).toBe('[name] d');
  });
});
