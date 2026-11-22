/**
 * scripts/generate-icons.js
 *
 * Generates PrivacyShield extension icons at 16×16, 48×48, and 128×128 px.
 * Writes them to extension/icons/icon-{size}.png.
 *
 * Design: dark-blue (#1d4ed8) filled circle, white shield shape drawn with
 * filled pixels. No external dependencies — uses only Node built-ins to
 * write a valid PNG binary (IHDR + IDAT + IEND chunks, zlib DEFLATE via
 * node:zlib).
 *
 * Run: node scripts/generate-icons.js
 */

import { createWriteStream, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// ── CRC32 (required for PNG chunks) ────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ── PNG builder ─────────────────────────────────────────────────────────────

function uint32BE(n) {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32BE(n, 0);
  return b;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const crcInput  = Buffer.concat([typeBytes, data]);
  return Buffer.concat([uint32BE(data.length), typeBytes, data, uint32BE(crc32(crcInput))]);
}

/** Build a minimal PNG from an RGBA pixel array (width × height × 4 bytes). */
function buildPNG(width, height, rgba) {
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width,  0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8]  = 8;  // bit depth
  ihdr[9]  = 2;  // color type: RGB  (we'll use 6 = RGBA)
  ihdr[9]  = 6;  // RGBA
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter
  ihdr[12] = 0;  // interlace

  // Raw image data: one filter byte (0) per scanline, then RGBA bytes
  const raw = Buffer.allocUnsafe(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter type: None
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = y * (1 + width * 4) + 1 + x * 4;
      raw[dst]     = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
      raw[dst + 3] = rgba[src + 3];
    }
  }

  const idat = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Icon renderer ───────────────────────────────────────────────────────────

/**
 * Draw the PrivacyShield icon into an RGBA buffer.
 *
 * Design:
 *  - Transparent background
 *  - Filled dark-blue (#1d4ed8) circle
 *  - White shield outline drawn as filled polygons scaled to the icon size
 */
function renderIcon(size) {
  const rgba = new Uint8Array(size * size * 4); // all transparent

  const cx = size / 2;
  const cy = size / 2;
  const r  = size / 2 - 0.5; // circle radius (slight inset so edges are clean)

  // Accent blue: #1d4ed8
  const [BR, BG, BB] = [0x1d, 0x4e, 0xd8];

  function setPixel(x, y, pr, pg, pb, pa) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i]     = pr;
    rgba[i + 1] = pg;
    rgba[i + 2] = pb;
    rgba[i + 3] = pa;
  }

  // ── 1. Filled anti-aliased circle background ─────────────────────────────
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Simple anti-alias: blend on the outer edge
      const alpha = Math.max(0, Math.min(1, r - dist + 0.5));
      setPixel(x, y, BR, BG, BB, Math.round(alpha * 255));
    }
  }

  // ── 2. White shield shape ────────────────────────────────────────────────
  // Shield defined as fractions of the icon size, centered.
  // The shield is a classic heraldic rounded-bottom shape.
  // We draw it as a filled polygon using scanline fill.

  const s = size;
  // Shield control points (normalized 0–1, then scaled)
  // Top-left → top-right → bottom-right curve → bottom point → bottom-left curve → top-left
  const shieldPts = [
    [0.22, 0.14],  // top-left
    [0.78, 0.14],  // top-right
    [0.78, 0.55],  // right shoulder
    [0.50, 0.86],  // bottom point
    [0.22, 0.55],  // left shoulder
  ].map(([nx, ny]) => [nx * s, ny * s]);

  // Scanline fill for the polygon
  for (let y = 0; y < s; y++) {
    const intersections = [];
    const n = shieldPts.length;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = shieldPts[i];
      const [x2, y2] = shieldPts[(i + 1) % n];
      if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
        const t = (y - y1) / (y2 - y1);
        intersections.push(x1 + t * (x2 - x1));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let k = 0; k < intersections.length - 1; k += 2) {
      const xStart = Math.round(intersections[k]);
      const xEnd   = Math.round(intersections[k + 1]);
      for (let x = xStart; x <= xEnd; x++) {
        // Only paint inside the circle (check existing alpha)
        const idx = (y * s + x) * 4;
        if (rgba[idx + 3] > 60) { // only paint inside the circle
          rgba[idx]     = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
          rgba[idx + 3] = 255;
        }
      }
    }
  }

  // ── 3. Draw a small "P" (PrivacyShield) initial in blue inside the shield ─
  // For the smallest icon (16px) we skip the letter; ≥48px we draw it.
  if (size >= 48) {
    const lx = Math.round(s * 0.37);  // left edge of letter
    const ty = Math.round(s * 0.30);  // top of letter
    const lw = Math.round(s * 0.26);  // letter width
    const lh = Math.round(s * 0.42);  // letter height
    const sw = Math.max(2, Math.round(s * 0.07)); // stroke width

    // Vertical bar of P
    for (let y = ty; y < ty + lh; y++) {
      for (let x = lx; x < lx + sw; x++) {
        setPixel(x, y, BR, BG, BB, 255);
      }
    }
    // Top horizontal
    for (let x = lx; x < lx + lw; x++) {
      for (let dy = 0; dy < sw; dy++) {
        setPixel(x, ty + dy, BR, BG, BB, 255);
      }
    }
    // Middle horizontal
    const midY = ty + Math.round(lh * 0.46);
    for (let x = lx; x < lx + lw; x++) {
      for (let dy = 0; dy < sw; dy++) {
        setPixel(x, midY + dy, BR, BG, BB, 255);
      }
    }
    // Right side of bowl (top to mid)
    for (let y = ty; y < midY + sw; y++) {
      for (let dx = 0; dx < sw; dx++) {
        setPixel(lx + lw - sw + dx, y, BR, BG, BB, 255);
      }
    }
  }

  return rgba;
}

// ── Main ─────────────────────────────────────────────────────────────────────

const ICONS_DIR = new URL('../extension/icons', import.meta.url).pathname;
mkdirSync(ICONS_DIR, { recursive: true });

for (const size of [16, 48, 128]) {
  const rgba = renderIcon(size);
  const png  = buildPNG(size, size, rgba);
  const dest = `${ICONS_DIR}/icon-${size}.png`;
  const ws   = createWriteStream(dest);
  ws.write(png);
  ws.end();
  console.log(`✓ ${dest}  (${png.length} bytes)`);
}

console.log('\nIcons written to extension/icons/. Update manifest.json to reference them.');
