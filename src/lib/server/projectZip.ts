import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.next',
  'out',
  'dist',
  'build',
  '.git',
  'data',
  'coverage',
  '.aistudio',
]);

const EXCLUDED_FILES = new Set([
  '.DS_Store',
  'bun.lock',
  'bun.lockb',
  'next-env.d.ts',
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 35 * 1024 * 1024;

// Precompute CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function shouldSkipFile(fileName: string): boolean {
  if (EXCLUDED_FILES.has(fileName)) return true;
  if (fileName.endsWith('.log')) return true;
  if (fileName.startsWith('.env') && fileName !== '.env.example') return true;
  return false;
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const rawSize = entry.data.length;
    const checksum = crc32(entry.data);
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0x5421, 12); // Mod date (2022-01-01)
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localChunks.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12); // Mod time
    centralHeader.writeUInt16LE(0x5421, 14); // Mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Local header offset

    centralChunks.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0); // EOCD signature
  endRecord.writeUInt16LE(0, 4); // Disk number
  endRecord.writeUInt16LE(0, 6); // CD start disk
  endRecord.writeUInt16LE(entries.length, 8); // Entries on disk
  endRecord.writeUInt16LE(entries.length, 10); // Total entries
  endRecord.writeUInt32LE(centralDirSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localChunks, ...centralChunks, endRecord]);
}

export async function createProjectZipBuffer(rootFolderName = 'masirsaz-nextjs'): Promise<Buffer> {
  const rootDir = process.cwd();
  const entries: ZipEntry[] = [];
  let totalBytes = 0;

  async function walk(currentDir: string, relDir: string) {
    const dirItems = await fs.readdir(/*turbopackIgnore: true*/ currentDir, {
      withFileTypes: true,
    });
    dirItems.sort((a, b) => a.name.localeCompare(b.name));

    for (const item of dirItems) {
      if (item.isSymbolicLink()) continue;

      const fullPath = path.join(/*turbopackIgnore: true*/ currentDir, item.name);
      const relPath = relDir ? `${relDir}/${item.name}` : item.name;

      if (item.isDirectory()) {
        if (EXCLUDED_DIRS.has(item.name)) continue;
        await walk(fullPath, relPath);
      } else if (item.isFile()) {
        if (shouldSkipFile(item.name)) continue;
        const st = await fs.stat(/*turbopackIgnore: true*/ fullPath);
        if (st.size > MAX_FILE_BYTES) continue;
        if (totalBytes + st.size > MAX_TOTAL_BYTES) continue;
        const data = await fs.readFile(/*turbopackIgnore: true*/ fullPath);
        totalBytes += data.length;
        entries.push({
          name: `${rootFolderName}/${relPath}`,
          data,
        });
      }
    }
  }

  await walk(rootDir, '');
  return buildZipBuffer(entries);
}
