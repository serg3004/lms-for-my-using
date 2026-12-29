// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import i18n from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../apiClient.js';
import { DEVICE_PHOTO } from './applyOps.js';
import { answerItem, attachPhoto, clearAnswer, finishCheck, flushOutbox, isNoNetwork, photoBlob, readInstance, readMyInstances, readSheetInstances, removePhoto, signCheck, skipItem } from './checklistOffline.js';
import { OutboxBanner } from './OutboxBanner.js';
import { ownOps, rejectedMessage, resetOutbox, setOutboxOwner } from './outbox.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({
  submit: vi.fn(), skip: vi.fn(), clear: vi.fn(), finish: vi.fn(), upload: vi.fn(), removePhoto: vi.fn(), instance: vi.fn(), mine: vi.fn(), sheet: vi.fn(), photo: vi.fn(), sign: vi.fn(),
}));
vi.mock('../api/checklists.js', () => ({
  submitChecklistItemResult: api.submit, skipChecklistItem: api.skip, clearChecklistItemAnswer: api.clear, finishChecklistInstance: api.finish,
  uploadChecklistItemPhoto: api.upload, removeChecklistItemPhoto: api.removePhoto, getChecklistInstance: api.instance,
  listMyChecklistInstances: api.mine, listInstancesForChecklist: api.sheet, getChecklistItemPhotoBlob: api.photo,
}));
vi.mock('../api/checklistSignature.js', () => ({ signChecklistInstance: api.sign }));

const items = [{ id: 'a' }, { id: 'n', answerKind: 'number', numberMin: 2, numberMax: 6 }];
const instance = () => ({ id: 'i', status: 'assigned', results: [], checklist: { items } });
const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
const result = (value: { results?: Array<{ itemId: string }> }, itemId: string) => value.results!.find((entry) => entry.itemId === itemId) as Record<string, unknown> | undefined;

beforeEach(async () => {
  await i18n.changeLanguage('ru');
  Object.values(api).forEach((mock) => mock.mockReset().mockResolvedValue(instance()));
  api.mine.mockResolvedValue([instance()]);
  api.sheet.mockResolvedValue([instance()]);
  localStorage.clear();
  resetOutbox();
  setOutboxOwner('me');
  online(true);
});
afterEach(() => { online(true); resetOutbox(); });

describe('checklists without a network (plan 28.11, 10)', () => {
  it('knows what «no network» looks like', () => {
    expect([new TypeError('Failed to fetch'), new ApiClientError('t', 408), new ApiClientError('u', 0), new ApiClientError('g', 503)].map(isNoNetwork)).toEqual([true, true, true, true]);
    expect(isNoNetwork(new ApiClientError('no', 403))).toBe(false);
  });

  it('with a network it is the plain call', async () => {
    await answerItem('i', 'a', { checked: true });
    expect(api.submit).toHaveBeenCalledWith('i', 'a', { checked: true });
    expect(ownOps()).toHaveLength(0);
  });

  it('keeps the answers, shows them at once and sends them in order later', async () => {
    await readInstance('i');
    online(false);
    let shown = await answerItem('i', 'a', { checked: true });
    expect(result(shown, 'a')).toMatchObject({ checked: true, answerState: 'answered' });
    expect(shown.status).toBe('in_progress');
    shown = await answerItem('i', 'a', { comment: 'мокро' });
    shown = await answerItem('i', 'n', { numberValue: 9 });
    expect(result(shown, 'n')).toMatchObject({ checked: false, numberValue: 9 });
    shown = await skipItem('i', 'n');
    expect(result(shown, 'n')).toMatchObject({ answerState: 'skipped' });
    shown = await clearAnswer('i', 'n');
    expect(result(shown, 'n')).toMatchObject({ answerState: 'unanswered' });
    shown = await signCheck('i', { signature: 'data:image/png;base64,x', signerName: 'Анна' });
    shown = await signCheck('i', { signature: 'data:image/png;base64,y', signerName: 'Анна' });
    expect(shown.signature).toBe('data:image/png;base64,y');
    // Two answers of one criterion became one; only the last signature stays.
    expect(ownOps().map((op) => op.kind)).toEqual(['answer', 'answer', 'skip', 'clear', 'sign']);
    expect(api.submit).not.toHaveBeenCalled();
    online(true);
    await flushOutbox();
    expect(api.submit.mock.calls).toEqual([['i', 'a', { checked: true, comment: 'мокро' }], ['i', 'n', { numberValue: 9 }]]);
    expect(api.sign).toHaveBeenCalledTimes(1);
    expect(ownOps()).toHaveLength(0);
  });

  it('a failed request with the network «on» is kept too, and finishing waits for the queue', async () => {
    await readInstance('i');
    api.submit.mockRejectedValue(new TypeError('Failed to fetch'));
    const shown = await answerItem('i', 'a', { checked: false });
    expect(result(shown, 'a')).toMatchObject({ answerState: 'answered' });
    await expect(finishCheck('i')).rejects.toThrow('Нет связи');
    expect(api.finish).not.toHaveBeenCalled();
    api.submit.mockResolvedValue(instance());
    await finishCheck('i');
    expect(api.finish).toHaveBeenCalledWith('i');
  });

  it('a refusal of the server is told and does not block the rest', async () => {
    await readInstance('i');
    online(false);
    await answerItem('i', 'a', { checked: true });
    await skipItem('i', 'n');
    api.submit.mockRejectedValue(new ApiClientError('This check is already finished', 409));
    online(true);
    await flushOutbox();
    expect(api.skip).toHaveBeenCalled();
    expect(rejectedMessage()).toBe('This check is already finished');
    expect(ownOps()).toHaveLength(0);
  });

  it('keeps a photo on the device, shows it and uploads it later', async () => {
    await readInstance('i');
    online(false);
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    const shown = await attachPhoto('i', 'a', file);
    expect(result(shown, 'a')).toMatchObject({ photoUrl: DEVICE_PHOTO });
    await expect(photoBlob('i', 'a')).resolves.toBe(file);
    await removePhoto('i', 'a');
    await attachPhoto('i', 'a', file);
    expect(ownOps().map((op) => op.kind)).toEqual(['photo']);
    online(true);
    await flushOutbox();
    expect(api.upload).toHaveBeenCalledWith('i', 'a', file);
    api.photo.mockResolvedValue(new Blob(['server']));
    await expect(photoBlob('i', 'a')).resolves.toBeInstanceOf(Blob);
  });

  it('reads the last seen checks without a network, and passes other errors on', async () => {
    await readMyInstances();
    await readSheetInstances('c');
    online(false);
    api.mine.mockRejectedValue(new TypeError('Failed to fetch'));
    api.sheet.mockRejectedValue(new TypeError('Failed to fetch'));
    api.instance.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(readMyInstances()).resolves.toHaveLength(1);
    await expect(readSheetInstances('c')).resolves.toHaveLength(1);
    await expect(readInstance('i')).resolves.toMatchObject({ id: 'i' });
    await expect(readInstance('other')).rejects.toThrow(TypeError);
    await expect(answerItem('other', 'a', { checked: true })).rejects.toThrow('Нет связи');
    api.mine.mockRejectedValue(new ApiClientError('no', 403));
    await expect(readMyInstances()).rejects.toThrow('no');
  });

  it('keeps the answers of one person away from another', async () => {
    await readInstance('i');
    online(false);
    await answerItem('i', 'a', { checked: true });
    setOutboxOwner('other');
    expect(ownOps()).toHaveLength(0);
    setOutboxOwner('me');
    expect(ownOps()).toHaveLength(1);
  });

  it('the strip says what waits, sends on request and shows a refusal', async () => {
    await readInstance('i');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<OutboxBanner />));
    expect(host.textContent).toBe('');
    online(false);
    await act(async () => { await answerItem('i', 'a', { checked: true }); });
    expect(host.textContent).toContain('ждут связи: 1');
    api.submit.mockRejectedValue(new ApiClientError('Отказано', 400));
    online(true);
    await act(async () => { host.querySelector('button')!.click(); });
    await act(async () => { await flushOutbox(); });
    expect(host.textContent).toContain('Отказано');
    await act(async () => { host.querySelector('button')!.click(); });
    expect(host.textContent).toBe('');
    act(() => root.unmount());
    host.remove();
  });
});
