import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Parse pixel dimensions from PNG, JPEG, or WebP buffers without external dependencies.
 * @param {Buffer} buf
 * @returns {{ width: number, height: number, format: 'png' | 'jpeg' | 'webp' }}
 */
export function readImageDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    throw new Error('Unsupported or truncated image buffer');
  }

  // PNG: 8-byte signature + IHDR width/height at offsets 16..24
  if (buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIG)) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
      format: 'png',
    };
  }

  // WebP: RIFF....WEBP followed by VP8 / VP8L / VP8X chunk
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height, format: 'webp' };
    }
    if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height, format: 'webp' };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { width, height, format: 'webp' };
    }
  }

  // JPEG: SOI (0xFF 0xD8) followed by SOF0..SOF15 markers
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= buf.length) {
      while (offset < buf.length && buf[offset] !== 0xff) offset++;
      while (offset < buf.length && buf[offset] === 0xff) offset++;
      if (offset >= buf.length) break;
      const marker = buf[offset++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buf.length) break;
      const len = buf.readUInt16BE(offset);
      if (len < 2 || offset + len > buf.length) break;
      const isSOF =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSOF && offset + 7 <= buf.length) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        return { width, height, format: 'jpeg' };
      }
      offset += len;
    }
  }

  throw new Error('Unrecognized raster image format (expected PNG, JPEG, or WebP)');
}

/**
 * Compute SHA-256 hex digest for a Buffer.
 * @param {Buffer} buf
 */
export function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Inspect a local raster screenshot file: returns pixel dimensions, format, byte size, and SHA-256.
 * @param {string | URL} filePath
 */
export async function inspectImage(filePath) {
  const buf = await readFile(filePath);
  const { width, height, format } = readImageDimensions(buf);
  return {
    width,
    height,
    format,
    bytes: buf.length,
    sha256: sha256Buffer(buf),
  };
}
