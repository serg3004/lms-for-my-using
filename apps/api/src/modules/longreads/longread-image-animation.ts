type ReadRange = (start: number, end: number) => Promise<Buffer>;

export async function isAnimatedLongreadImage(mime: string | null, size: number, read: ReadRange): Promise<boolean> {
  if (mime === 'image/gif' || mime === 'image/apng') return true;
  if (mime !== 'image/webp' && mime !== 'image/png' || size < 21) return false;
  if (mime === 'image/webp') {
    const header = await read(12, 20);
    return header.toString('ascii', 0, 4) === 'VP8X' && Boolean((header[8] ?? 0) & 0x02);
  }

  // An APNG declares acTL before the first IDAT. Skip large ancillary chunks without downloading them.
  let start = 8;
  let reads = 0;
  let buffer: Buffer = Buffer.alloc(0);
  for (let offset = start; offset + 8 <= size;) {
    if (offset + 8 > start + buffer.length) {
      if (reads++ === 8) return true;
      start = offset;
      buffer = await read(start, Math.min(size - 1, start + 4095));
      if (buffer.length < 8) return false;
    }
    const cursor = offset - start;
    const chunk = buffer.toString('ascii', cursor + 4, cursor + 8);
    if (chunk === 'acTL') return true;
    if (chunk === 'IDAT' || chunk === 'IEND') return false;
    offset += buffer.readUInt32BE(cursor) + 12;
  }
  return false;
}
