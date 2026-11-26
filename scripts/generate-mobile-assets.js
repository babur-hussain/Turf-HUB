const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function createPng(width, height, r, g, b, a = 255) {
  const bytesPerPixel = 4;
  const scanlineLength = width * bytesPerPixel + 1;
  const rawData = Buffer.alloc(scanlineLength * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * scanlineLength;
    rawData[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * bytesPerPixel;
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const deflated = zlib.deflateSync(rawData);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ihdrChunk = createChunk('IHDR', ihdr);
  const idatChunk = createChunk('IDAT', deflated);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuffer, data]);

  const crc = crc32(body);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc, 0);

  return Buffer.concat([length, body, crcBuffer]);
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

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    let byte = buf[i];
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

function generateAssetsForApp(targetDir, primaryColor) {
  fs.mkdirSync(targetDir, { recursive: true });
  const [pr, pg, pb] = primaryColor;

  fs.writeFileSync(path.join(targetDir, 'icon.png'), createPng(128, 128, pr, pg, pb));
  fs.writeFileSync(path.join(targetDir, 'adaptive-icon.png'), createPng(128, 128, pr, pg, pb));
  fs.writeFileSync(path.join(targetDir, 'splash.png'), createPng(200, 400, pr, pg, pb));
  fs.writeFileSync(path.join(targetDir, 'notification-icon.png'), createPng(48, 48, 255, 255, 255, 255));
  fs.writeFileSync(path.join(targetDir, 'favicon.png'), createPng(32, 32, pr, pg, pb));

  console.log(`Generated placeholder mobile assets in ${targetDir}`);
}

const playerAssetsDir = path.resolve(__dirname, '../apps/player-app/assets');
const ownerAssetsDir = path.resolve(__dirname, '../apps/owner-app/assets');

generateAssetsForApp(playerAssetsDir, [21, 128, 61]);
generateAssetsForApp(ownerAssetsDir, [217, 119, 6]);
