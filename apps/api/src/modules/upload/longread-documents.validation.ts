import { refuseFile, type RangeReader } from './longread-file-refusal.js';
import { MAX_ZIP_COMPRESSION_RATIO, MAX_ZIP_ENTRY_COUNT, MAX_ZIP_UNCOMPRESSED_BYTES } from './upload.validation.js';

/** The position of the end-of-central-directory record in the last bytes of the archive, or -1. */
function findDirectoryEnd(tail: Buffer) {
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) return i;
  return -1;
}

async function readCentralDirectory(size: number, range: RangeReader) {
  const start = Math.max(0, size - 65557), tail = await range(start, size - 1);
  const eocd = findDirectoryEnd(tail);
  if (eocd < 0) refuseFile();
  const count = tail.readUInt16LE(eocd + 10), length = tail.readUInt32LE(eocd + 12), offset = tail.readUInt32LE(eocd + 16);
  if (!count || count > MAX_ZIP_ENTRY_COUNT || !length || length > 1024 * 1024 || offset + length > start + eocd || tail.readUInt32LE(eocd + 4) !== 0) refuseFile();
  return { count, central: await range(offset, offset + length - 1) };
}

/** An encrypted, oversized (zip64) or suspiciously well packed entry is refused. */
function isUnsafeEntry(flags: number, compressed: number, expanded: number) {
  if (flags & 1 || expanded === 0xffffffff || compressed === 0xffffffff) return true;
  return Boolean(expanded) && (!compressed || expanded / compressed > MAX_ZIP_COMPRESSION_RATIO);
}

function readEntry(central: Buffer, position: number) {
  if (position + 46 > central.length || central.readUInt32LE(position) !== 0x02014b50) refuseFile();
  const flags = central.readUInt16LE(position + 8), compressed = central.readUInt32LE(position + 20), expanded = central.readUInt32LE(position + 24);
  const n = central.readUInt16LE(position + 28), extra = central.readUInt16LE(position + 30), comment = central.readUInt16LE(position + 32);
  const next = position + 46 + n + extra + comment;
  if (next > central.length || isUnsafeEntry(flags, compressed, expanded)) refuseFile();
  return { expanded, next, name: central.subarray(position + 46, position + 46 + n).toString('utf8') };
}

const isUnsafeName = (name: string) => name.startsWith('/') || name.includes('\\') || name.split('/').includes('..');

export async function inspectZip(extension: string, size: number, range: RangeReader) {
  const { count, central } = await readCentralDirectory(size, range);
  const names = new Set<string>();
  let position = 0, total = 0;
  for (let i = 0; i < count; i++) {
    const entry = readEntry(central, position);
    total += entry.expanded;
    if (total > MAX_ZIP_UNCOMPRESSED_BYTES || isUnsafeName(entry.name) || names.has(entry.name)) refuseFile();
    names.add(entry.name); position = entry.next;
  }
  const required = { docx: 'word/document.xml', pptx: 'ppt/presentation.xml', xlsx: 'xl/workbook.xml' }[extension];
  if (position !== central.length || !names.has('[Content_Types].xml') || !required || !names.has(required)) refuseFile();
}

type SectorReader = (id: number) => Promise<Buffer>;

const usedSectors = (bytes: Buffer, from: number, count: number) =>
  Array.from({ length: count }, (_, i) => bytes.readUInt32LE(from + i * 4)).filter((id) => id < 0xfffffffa);

/** The sectors of the allocation table: 109 listed in the header, the rest in a chain of DIFAT sectors. */
async function readFatSectors(head: Buffer, sector: SectorReader, sectorSize: number) {
  const fat = usedSectors(head, 76, 109);
  let difat = head.readUInt32LE(68); const visitedDifat = new Set<number>();
  while (difat < 0xfffffffa) {
    if (visitedDifat.has(difat) || visitedDifat.size >= 32) refuseFile(); visitedDifat.add(difat);
    const bytes = await sector(difat);
    fat.push(...usedSectors(bytes, 0, sectorSize / 4 - 1));
    difat = bytes.readUInt32LE(sectorSize - 4);
  }
  return fat;
}

/** Whether a directory sector names one of the streams the declared type must have. */
function hasStream(bytes: Buffer, sectorSize: number, expected: string[]) {
  for (let i = 0; i < sectorSize; i += 128) {
    const nameLength = bytes.readUInt16LE(i + 64);
    if (bytes[i + 66] === 2 && nameLength >= 2 && nameLength <= 64 && nameLength % 2 === 0 && expected.includes(bytes.subarray(i, i + nameLength - 2).toString('utf16le'))) return true;
  }
  return false;
}

export async function inspectCompound(extension: string, head: Buffer, size: number, range: RangeReader) {
  if (head.length < 512 || head.readUInt16LE(28) !== 0xfffe || ![9, 12].includes(head.readUInt16LE(30))) refuseFile();
  const sectorSize = 2 ** head.readUInt16LE(30), entries = sectorSize / 4;
  const sector = async (id: number) => {
    const offset = (id + 1) * sectorSize;
    if (id >= 0xfffffffa || offset + sectorSize > size) refuseFile();
    return range(offset, offset + sectorSize - 1);
  };
  const fat = await readFatSectors(head, sector, sectorSize);
  const expected = { doc: ['WordDocument'], ppt: ['PowerPoint Document'], xls: ['Workbook', 'Book'] }[extension]!;
  let directory = head.readUInt32LE(48); const seen = new Set<number>();
  while (directory < 0xfffffffa) {
    if (seen.has(directory) || seen.size >= 128) refuseFile(); seen.add(directory);
    const bytes = await sector(directory);
    if (hasStream(bytes, sectorSize, expected)) return;
    const tableId = fat[Math.floor(directory / entries)]; if (tableId === undefined) refuseFile();
    const table = await sector(tableId!); directory = table.readUInt32LE((directory % entries) * 4);
  }
  refuseFile();
}
