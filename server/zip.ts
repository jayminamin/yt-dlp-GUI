import type { Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Update(crc: number, buf: Buffer): number {
  let c = crc >>> 0;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function sanitizeArchiveEntryName(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

export function sanitizeFolderSegment(raw: string, fallback = 'download'): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function sanitizeDownloadFilename(raw: string, fallback = 'download.zip'): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export interface ZipSourceEntry {
  absPath: string;
  entryName: string;
  sizeBytes: number;
  mtime: Date;
}

/**
 * Streams a valid PKZIP (STORE method 0, UTF-8 filenames, data descriptors)
 * straight to an Express HTTP response without creating temporary ZIP files.
 */
export async function streamZipToResponse(
  res: Response,
  entries: ZipSourceEntry[],
  downloadFileName: string,
): Promise<void> {
  const safeZipName = sanitizeDownloadFilename(
    downloadFileName.toLowerCase().endsWith('.zip')
      ? downloadFileName
      : `${downloadFileName}.zip`,
  );

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeZipName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(safeZipName)}`,
  );
  res.setHeader('Cache-Control', 'no-store');

  let offset = 0;
  const centralRecords: Buffer[] = [];
  let clientClosed = false;
  res.on('close', () => {
    clientClosed = true;
  });

  const writeChunk = (chunk: Buffer): Promise<void> =>
    new Promise((resolve, reject) => {
      if (clientClosed || res.destroyed) {
        resolve();
        return;
      }
      const ok = res.write(chunk);
      offset += chunk.length;
      if (ok) {
        resolve();
      } else {
        const onDrain = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          resolve();
        };
        const onError = (err: Error) => {
          cleanup();
          reject(err);
        };
        const cleanup = () => {
          res.off('drain', onDrain);
          res.off('close', onClose);
          res.off('error', onError);
        };
        res.once('drain', onDrain);
        res.once('close', onClose);
        res.once('error', onError);
      }
    });

  for (const entry of entries) {
    if (clientClosed || res.destroyed) break;
    if (!fs.existsSync(entry.absPath)) continue;

    const cleanName = sanitizeArchiveEntryName(entry.entryName || path.basename(entry.absPath));
    if (!cleanName) continue;

    const nameBuf = Buffer.from(cleanName, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime);
    const localHeaderOffset = offset;

    // Local file header with flag 0x0808 (bit 3 data descriptor + bit 11 UTF-8)
    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0808, 6); // general purpose bit flag
    localHeader.writeUInt16LE(0, 8); // compression method: STORE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(0, 14); // crc-32 (in descriptor)
    localHeader.writeUInt32LE(0, 18); // compressed size (in descriptor)
    localHeader.writeUInt32LE(0, 22); // uncompressed size (in descriptor)
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field len
    nameBuf.copy(localHeader, 30);

    await writeChunk(localHeader);

    let crc = 0xffffffff;
    let writtenBytes = 0;

    await new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(entry.absPath, { highWaterMark: 64 * 1024 });
      stream.on('data', (chunk: Buffer | string) => {
        if (clientClosed || res.destroyed) {
          stream.destroy();
          resolve();
          return;
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        crc = crc32Update(crc, buf);
        writtenBytes += buf.length;
        stream.pause();
        writeChunk(buf)
          .then(() => {
            if (!clientClosed && !res.destroyed) {
              stream.resume();
            } else {
              resolve();
            }
          })
          .catch((err) => {
            stream.destroy();
            reject(err);
          });
      });
      stream.on('end', () => resolve());
      stream.on('error', (err) => reject(err));
    });

    if (clientClosed || res.destroyed) break;

    const finalCrc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0); // optional data descriptor signature
    descriptor.writeUInt32LE(finalCrc, 4);
    descriptor.writeUInt32LE(writtenBytes >>> 0, 8);
    descriptor.writeUInt32LE(writtenBytes >>> 0, 12);
    await writeChunk(descriptor);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0808, 8); // flags
    centralHeader.writeUInt16LE(0, 10); // compression method: STORE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(finalCrc, 16);
    centralHeader.writeUInt32LE(writtenBytes >>> 0, 20);
    centralHeader.writeUInt32LE(writtenBytes >>> 0, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(localHeaderOffset >>> 0, 42);
    nameBuf.copy(centralHeader, 46);
    centralRecords.push(centralHeader);
  }

  if (clientClosed || res.destroyed) return;

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const rec of centralRecords) {
    centralDirSize += rec.length;
    await writeChunk(rec);
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(centralRecords.length, 8);
  eocd.writeUInt16LE(centralRecords.length, 10);
  eocd.writeUInt32LE(centralDirSize >>> 0, 12);
  eocd.writeUInt32LE(centralDirOffset >>> 0, 16);
  eocd.writeUInt16LE(0, 20);
  await writeChunk(eocd);

  res.end();
}
