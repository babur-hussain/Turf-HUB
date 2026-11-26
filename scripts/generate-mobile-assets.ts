import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

/**
 * Generates a valid uncompressed/deflated raw RGBA PNG buffer.
 */
function createPng(width: number, height: number, r: number, g: number, b: number, a: number = 255): Buffer {
  const bytesPerPixel = 4;
  const scanlineLength = width * bytesPerPixel + 1; // +1 for filter byte (0)
  const rawData = Buffer.alloc(scanlineLength * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * scanlineLength;
    rawData[rowOffset] = 0; // Filter: None
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * bytesPerPixel;
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const deflated = zlib.deflateSync(rawData);

  // PNG Header
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR Chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const ihdrChunk = createChunk('IHDR', ihdr);
  const idatChunk = createChunk('IDAT', deflated);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuffer, data]);

  const crc = crc32(body);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc, 0);

  return Buffer.concat([length, body, crcBuffer]);
}

// Standard IEEE 802.3 CRC32
function crc32(buf: Buffer): number {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    let byte = buf[i];
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c >>> 0;
}

function generateAssetsForApp(targetDir: string, primaryColor: [number, number, number]) {
  fs.mkdirSync(targetDir, { recursive: true });

  const [pr, pg, pb] = primaryColor;

  // 1. App Icon (128x128)
  fs.writeFileSync(path.join(targetDir, 'icon.png'), createPng(128, 128, pr, pg, pb));

  // 2. Adaptive Icon (128x128)
  fs.writeFileSync(path.join(targetDir, 'adaptive-icon.png'), createPng(128, 128, pr, pg, pb));

  // 3. Splash Screen (200x400)
  fs.writeFileSync(path.join(targetDir, 'splash.png'), createPng(200, 400, pr, pg, pb));

  // 4. Monochrome Notification Icon (Android white on transparent)
  fs.writeFileSync(path.join(targetDir, 'notification-icon.png'), createPng(48, 48, 255, 255, 255, 255));

  // 5. Favicon
  fs.writeFileSync(path.join(targetDir, 'favicon.png'), createPng(32, 32, pr, pg, pb));

  console.log(`Generated placeholder mobile assets in ${targetDir}`);
}

const playerAssetsDir = path.resolve(__dirname, '../apps/player-app/assets');
const ownerAssetsDir = path.resolve(__dirname, '../apps/owner-app/assets');

// Turf Forest Green [21, 128, 61]
generateAssetsForApp(playerAssetsDir, [21, 128, 61]);
// Warm Amber / Stadium Gold [217, 119, 6]
generateAssetsForApp(ownerAssetsDir, [217, 119, 6]);
