import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

// Pure-Node PNG generator producing a crisp 256x256 rounded gradient icon with Σ glyph
const size = 256;
const raw = Buffer.alloc((size * 4 + 1) * size);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function insideRoundedRect(x, y, s, r) {
  const cx = clamp(x, r, s - 1 - r);
  const cy = clamp(y, r, s - 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

// Simple crisp geometric Sigma polygon strokes (scaled 0..256)
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const segs = [
  [78, 66, 178, 66],
  [178, 66, 178, 90],
  [78, 66, 136, 128],
  [136, 128, 78, 190],
  [78, 190, 178, 190],
  [178, 190, 178, 166],
];

for (let y = 0; y < size; y++) {
  const rowStart = y * (size * 4 + 1);
  raw[rowStart] = 0; // filter none
  for (let x = 0; x < size; x++) {
    const idx = rowStart + 1 + x * 4;
    if (!insideRoundedRect(x, y, size, 54)) {
      raw[idx] = 0;
      raw[idx + 1] = 0;
      raw[idx + 2] = 0;
      raw[idx + 3] = 0;
      continue;
    }

    const t = (x + y) / (size * 2);
    let r = Math.round(14 + (29 - 14) * t);
    let g = Math.round(135 + (78 - 135) * t);
    let b = Math.round(233 + (216 - 233) * t);

    // Subtle top sheen
    if (y < 90) {
      const sheen = (1 - y / 90) * 0.14;
      r = Math.round(r + (255 - r) * sheen);
      g = Math.round(g + (255 - g) * sheen);
      b = Math.round(b + (255 - b) * sheen);
    }

    // Crisp Sigma mark
    let minD = 999;
    for (const [x1, y1, x2, y2] of segs) {
      minD = Math.min(minD, distToSeg(x, y, x1, y1, x2, y2));
    }

    if (minD < 13.5) {
      const aa = clamp((13.5 - minD) / 2.2, 0, 1);
      r = Math.round(r + (255 - r) * aa);
      g = Math.round(g + (255 - g) * aa);
      b = Math.round(b + (255 - b) * aa);
    }

    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = 255;
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

fs.mkdirSync(path.resolve(process.cwd(), 'build'), { recursive: true });
fs.writeFileSync(path.resolve(process.cwd(), 'build', 'icon.png'), png);
console.log(`[generate-icon] Wrote build/icon.png (${png.length} bytes)`);
