import { BadRequestException } from '@nestjs/common';
import { validateBufferedLongreadFile, validateLongreadFileMetadata, validateLongreadObject } from './longread-files.validation.js';

const read = (bytes: Buffer) => async (start: number, end: number) => bytes.subarray(start, end + 1);
const svg = (inner: string, attributes = '') => Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"${attributes}>${inner}</svg>`);
const check = (bytes: Buffer) => validateLongreadObject({ fileName: 'scheme.svg', mimeType: 'image/svg+xml', sizeBytes: bytes.length }, read(bytes));
const lottie = (patch: Record<string, unknown> = {}) => Buffer.from(JSON.stringify({ v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 200, layers: [{ ty: 4, ks: { p: { a: 1, k: [{ t: 0, s: [0, 0], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }, { t: 30, s: [100, 100] }] } } }], ...patch }));
const checkLottie = (bytes: Buffer) => validateLongreadObject({ fileName: 'icon.json', mimeType: 'application/json', sizeBytes: bytes.length }, read(bytes));

describe('PR 590 animated SVG and Lottie files', () => {
  it('accepts a plain animated SVG with internal references and rejects anything that could run code or load an outside file', async () => {
    const good = svg('<defs><linearGradient id="g"><stop offset="0" stop-color="#2563eb"/></linearGradient></defs><style>.a{animation:spin 2s linear infinite;fill:url(#g)}@keyframes spin{to{opacity:.5}}</style><rect class="a" width="5" height="5"><animate attributeName="x" from="0" to="5" dur="2s" repeatCount="indefinite"/></rect><use href="#x"/>');
    await expect(check(good)).resolves.toBeUndefined();
    await expect(check(svg('<image href="data:image/png;base64,iVBORw0KGgo="/>'))).resolves.toBeUndefined();
    for (const bad of [
      svg('<script>alert(1)</script>'), svg('<rect width="1" height="1" onclick="alert(1)"/>'), svg('', ' onload="alert(1)"'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/onload=alert(1)>'),
      svg('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'),
      svg('<image href="https://example.invalid/a.png"/>'), svg('<image xlink:href="//example.invalid/a.png"/>'), svg('<use href="https://example.invalid/a.svg#x"/>'),
      svg('<a href="javascript:alert(1)"><rect/></a>'), svg('<a href="&#x6A;avascript:alert(1)"><rect/></a>'),
      svg('<style>@import url(https://example.invalid/a.css);</style>'), svg('<rect style="fill:url(https://example.invalid/a.png)"/>'),
      svg('<animate attributeName="href" to="https://example.invalid"/>'), svg('<iframe src="https://example.invalid"/>'), svg('<link rel="stylesheet" href="a.css"/>'),
      Buffer.from('<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>'), Buffer.from('<?xml-stylesheet href="a.css"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('<html><body>not a picture</body></html>'), Buffer.from([0xff, 0xfe, 0x00]),
    ]) await expect(check(bad)).rejects.toThrow(BadRequestException);
  });
  it('limits an SVG to 1 MiB and checks the buffered upload path with the same rules', async () => {
    expect(() => validateLongreadFileMetadata('scheme.svg', 'image/svg+xml', 1024 * 1024)).not.toThrow();
    expect(() => validateLongreadFileMetadata('scheme.svg', 'image/svg+xml', 1024 * 1024 + 1)).toThrow(BadRequestException);
    expect(() => validateLongreadFileMetadata('scheme.png', 'image/svg+xml', 100)).toThrow(BadRequestException);
    const file = (bytes: Buffer) => ({ originalname: 'scheme.svg', mimetype: 'image/svg+xml', size: bytes.length, buffer: bytes }) as Express.Multer.File;
    expect(() => validateBufferedLongreadFile(file(svg('<rect width="1" height="1"/>')))).not.toThrow();
    expect(() => validateBufferedLongreadFile(file(svg('<script/>')))).toThrow(BadRequestException);
  });
  it('accepts a Lottie animation and rejects expressions, outside files, fonts and oversized structures', async () => {
    await expect(checkLottie(lottie())).resolves.toBeUndefined();
    await expect(checkLottie(lottie({ assets: [{ id: 'i', w: 4, h: 4, u: '', p: 'data:image/png;base64,iVBORw0KGgo=', e: 1 }, { id: 'c', layers: [{ ty: 4 }] }] }))).resolves.toBeUndefined();
    const expression = { ty: 4, ks: { p: { a: 0, k: [1, 2], x: 'var $bm_rt = time * 10;' } } };
    for (const bad of [
      lottie({ layers: [expression] }), lottie({ layers: [{ ty: 4, ks: { o: { a: 0, k: 1, x: '$bm_rt = 1' } } }] }),
      lottie({ assets: [{ id: 'i', w: 4, h: 4, u: 'https://example.invalid/', p: 'a.png', e: 0 }] }), lottie({ assets: [{ id: 'i', w: 4, h: 4, u: '', p: 'images/a.png', e: 0 }] }),
      lottie({ fonts: { list: [{ fName: 'A', fFamily: 'A', fStyle: 'x', fPath: 'https://example.invalid/a.woff' }] } }),
      lottie({ layers: Array.from({ length: 301 }, () => ({ ty: 4 })) }), lottie({ assets: [{ id: 'c', layers: Array.from({ length: 300 }, () => ({ ty: 4 })) }] }),
      lottie({ w: 5000 }), lottie({ fr: 500 }), lottie({ op: 0 }), lottie({ layers: 'x' }), Buffer.from('{ not json'), Buffer.from('[]'),
    ]) await expect(checkLottie(bad)).rejects.toThrow(BadRequestException);
    let nested: unknown = { k: 1 };
    for (let i = 0; i < 80; i++) nested = { k: nested };
    await expect(checkLottie(lottie({ layers: [{ ty: 4, ks: nested }] }))).rejects.toThrow(BadRequestException);
  });
});
