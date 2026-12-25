import { createItemSchema } from './material-projects.schemas.js';

const id = '11111111-1111-1111-1111-111111111111';

describe('createItemSchema (stage 28.3)', () => {
  it('keeps the colour of a folder', () => {
    expect(createItemSchema.parse({ kind: 'folder', title: 'Касса', color: 'indigo' }).color).toBe('indigo');
  });

  it('refuses a colour outside the palette and a colour on anything but a folder', () => {
    expect(() => createItemSchema.parse({ kind: 'folder', title: 'Касса', color: 'magenta' })).toThrow();
    expect(() => createItemSchema.parse({ kind: 'link', title: 'Сайт', url: 'https://x.kz', color: 'red' })).toThrow();
  });

  it('links a material of the library', () => {
    expect(createItemSchema.parse({ kind: 'material', title: 'Положение', refType: 'material', refId: id })).toMatchObject({ kind: 'material', refType: 'material', refId: id });
  });

  it('wants the object and its type together', () => {
    expect(() => createItemSchema.parse({ kind: 'material', title: 'Положение', refType: 'material' })).toThrow();
  });
});
