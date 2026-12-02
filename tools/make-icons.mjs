// NOVARA 3D — app icons (PWA / home screen), drawn procedurally: no image tools needed.
// node tools/make-icons.mjs  →  icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png (180)
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** scale: content size relative to the canvas (maskable icons keep the art inside the 80 % safe zone) */
function draw(S, scale) {
  const px = Buffer.alloc(S * S * 4);
  const SS = 3; // supersampling
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let R = 0, G = 0, B = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const u = ((x + (sx + 0.5) / SS) / S - 0.5) * 2 / scale, v = ((y + (sy + 0.5) / SS) / S - 0.5) * 2 / scale;
      // background: deep space with a faint teal glow
      const bg = Math.hypot(u * 0.8, v * 0.8 + 0.1);
      let r = mix(0.06, 0.012, sstep(0, 1.4, bg)), g = mix(0.13, 0.02, sstep(0, 1.4, bg)), b = mix(0.2, 0.05, sstep(0, 1.4, bg));
      // stars
      const hsh = Math.abs(Math.sin(Math.floor(u * 40) * 12.9898 + Math.floor(v * 40) * 78.233) * 43758.5453) % 1;
      if (hsh > 0.985) { const k = 0.5 * (hsh - 0.985) / 0.015; r += k; g += k; b += k; }
      // orbit ring (behind the planet: back half)
      const ex = u / 0.86, ey = (v - 0.02) / 0.26;
      const ring = Math.abs(Math.hypot(ex, ey) - 1);
      const ringA = (1 - sstep(0.0, 0.05, ring)) * 0.95;
      const planetD = Math.hypot(u, v + 0.02) / 0.5;
      if (v < 0.02 && ringA > 0) { r = mix(r, 0.37, ringA); g = mix(g, 0.95, ringA); b = mix(b, 0.91, ringA); }
      // planet: lit from the top-left, terminator, cyan rim
      if (planetD < 1) {
        const nz = Math.sqrt(1 - planetD * planetD), nx = u / 0.5, ny = (v + 0.02) / 0.5;
        const lit = Math.max(0, -0.55 * nx - 0.6 * ny + 0.58 * nz);
        const band = 0.5 + 0.5 * Math.sin((ny * 5.2 + Math.sin(nx * 3.1) * 0.6) * 2.2);
        let pr = mix(0.05, 0.14, band), pg = mix(0.22, 0.48, band), pb = mix(0.42, 0.75, band);
        const l = 0.12 + 1.05 * lit;
        pr *= l; pg *= l; pb *= l;
        const rim = Math.pow(1 - nz, 3) * 0.9;
        pr += rim * 0.37; pg += rim * 0.95; pb += rim * 0.91;
        const aa = 1 - sstep(0.97, 1.0, planetD);
        r = mix(r, pr, aa); g = mix(g, pg, aa); b = mix(b, pb, aa);
      }
      // orbit ring (front half) + a small ship glint on it
      if (v >= 0.02 && ringA > 0) { r = mix(r, 0.37, ringA); g = mix(g, 0.95, ringA); b = mix(b, 0.91, ringA); }
      const sd = Math.hypot(u - 0.6, v - 0.2);
      const glow = Math.exp(-sd * sd * 900) * 1.4 + Math.exp(-sd * sd * 60) * 0.25;
      r += glow * 0.8; g += glow; b += glow;
      R += r; G += g; B += b;
    }
    const n = SS * SS, o = (y * S + x) * 4;
    px[o] = Math.min(255, (R / n) * 255); px[o + 1] = Math.min(255, (G / n) * 255); px[o + 2] = Math.min(255, (B / n) * 255); px[o + 3] = 255;
  }
  return png(S, S, px);
}

mkdirSync('icons', { recursive: true });
writeFileSync('icons/icon-192.png', draw(192, 0.92));
writeFileSync('icons/icon-512.png', draw(512, 0.92));
writeFileSync('icons/icon-maskable-512.png', draw(512, 0.72));
writeFileSync('icons/apple-touch-icon.png', draw(180, 0.86));
console.log('icons written');
