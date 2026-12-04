// Draws simple studio "packshots" of supplement containers (tub, jar, pouch, bottle) as PNGs,
// with no dependencies: a tiny anti-aliased rasteriser plus a PNG encoder on node:zlib.
// Used only by the seed scripts, to give sample products real images.
import zlib from 'node:zlib';

// ---- Colour helpers ----

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const shade = (c, f) => (f >= 1 ? mix(c, [255, 255, 255], f - 1) : mix([0, 0, 0], c, f));

// ---- Shapes: each returns whether a point is inside, plus a bounding box ----

const roundRect = (x0, y0, x1, y1, r) => ({
  box: [x0, y0, x1, y1],
  hit: (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + r), x1 - r);
    const cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  },
});

const ellipse = (cx, cy, rx, ry) => ({
  box: [cx - rx, cy - ry, cx + rx, cy + ry],
  hit: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
});

// A pouch: wider at the bottom, with rounded corners.
const pouch = (cx, y0, y1, topHalf, bottomHalf, r) => ({
  box: [cx - bottomHalf, y0, cx + bottomHalf, y1],
  hit: (x, y) => {
    if (y < y0 || y > y1) return false;
    const t = (y - y0) / (y1 - y0);
    const half = topHalf + (bottomHalf - topHalf) * Math.sqrt(t);
    if (Math.abs(x - cx) > half) return false;
    // Round the bottom corners.
    if (y > y1 - r && Math.abs(x - cx) > half - r) {
      const ccx = cx + Math.sign(x - cx) * (half - r);
      return (x - ccx) ** 2 + (y - (y1 - r)) ** 2 <= r * r;
    }
    return true;
  },
});

// ---- Scene ----

/**
 * A layer paints `shape` with a colour that may vary across the shape (for cylinder shading).
 * `alpha` is the layer's opacity; `soft` layers (shadows) fade from the centre instead.
 */
const layer = (shape, color, { alpha = 1, shadeX } = {}) => ({ shape, color, alpha, shadeX });

// Cylinder lighting: a soft highlight left of centre, darker towards both edges.
const cylinder = (cx, half) => (x) => {
  const u = (x - cx) / half; // -1..1
  return 1 - 0.28 * u * u + 0.12 * Math.exp(-(((u + 0.38) / 0.18) ** 2));
};

const containerLayers = (kind, at, palette) => {
  const { cx, base, s } = at; // centre x, floor y, scale
  const P = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, hex(v)]));
  const L = [];
  // Floor shadow first.
  L.push({ softShadow: { cx, cy: base, rx: 260 * s, ry: 34 * s } });

  if (kind === 'tub' || kind === 'jar') {
    const w = (kind === 'tub' ? 230 : 180) * s;
    const h = (kind === 'tub' ? 520 : 360) * s;
    const lidH = (kind === 'tub' ? 96 : 84) * s;
    const top = base - h;
    const light = cylinder(cx, w);
    L.push(layer(roundRect(cx - w, top + lidH - 10 * s, cx + w, base, 26 * s), P.body, { shadeX: light }));
    L.push(layer(roundRect(cx - w - 8 * s, top, cx + w + 8 * s, top + lidH, 18 * s), P.lid, { shadeX: cylinder(cx, w + 8 * s) }));
    // Ridges on the lid.
    for (let i = 1; i < 4; i++) {
      const y = top + (lidH * i) / 4;
      L.push(layer(roundRect(cx - w - 8 * s, y - 1.5 * s, cx + w + 8 * s, y + 1.5 * s, 1), shade(P.lid, 0.75), { alpha: 0.6 }));
    }
    const lt = top + lidH + 0.12 * (h - lidH);
    const lb = base - 0.1 * (h - lidH);
    L.push(layer(roundRect(cx - w, lt, cx + w, lb, 0), P.label, { shadeX: light }));
    L.push(layer(roundRect(cx - w, lt + 0.62 * (lb - lt), cx + w, lt + 0.62 * (lb - lt) + 26 * s, 0), P.accent, { shadeX: light }));
    labelMarks(L, cx, lt, lb, w, s, P);
  } else if (kind === 'pouch') {
    const top = base - 560 * s;
    const body = pouch(cx, top, base, 200 * s, 250 * s, 30 * s);
    L.push(layer(body, P.body, { shadeX: cylinder(cx, 250 * s) }));
    // Zip seal near the top.
    L.push(layer(roundRect(cx - 198 * s, top + 40 * s, cx + 198 * s, top + 48 * s, 2), shade(P.body, 0.7), { alpha: 0.8 }));
    const lt = top + 150 * s;
    const lb = base - 90 * s;
    L.push(layer(roundRect(cx - 170 * s, lt, cx + 170 * s, lb, 14 * s), P.label));
    L.push(layer(roundRect(cx - 170 * s, lb - 70 * s, cx + 170 * s, lb - 46 * s, 0), P.accent));
    labelMarks(L, cx, lt, lb - 80 * s, 150 * s, s, P);
  } else {
    // bottle
    const w = 130 * s;
    const top = base - 470 * s;
    const light = cylinder(cx, w);
    L.push(layer(roundRect(cx - w, top + 90 * s, cx + w, base, 40 * s), P.body, { shadeX: light }));
    L.push(layer(roundRect(cx - 70 * s, top + 50 * s, cx + 70 * s, top + 110 * s, 10 * s), shade(P.body, 0.9), { shadeX: cylinder(cx, 70 * s) }));
    L.push(layer(roundRect(cx - 82 * s, top, cx + 82 * s, top + 66 * s, 10 * s), P.lid, { shadeX: cylinder(cx, 82 * s) }));
    const lt = top + 160 * s;
    const lb = base - 50 * s;
    L.push(layer(roundRect(cx - w, lt, cx + w, lb, 0), P.label, { shadeX: light }));
    L.push(layer(roundRect(cx - w, lb - 60 * s, cx + w, lb - 42 * s, 0), P.accent, { shadeX: light }));
    labelMarks(L, cx, lt, lb - 70 * s, w * 0.85, s, P);
  }
  return L;
};

// Abstract "typography" on the label: a wordmark bar and a few text lines. No real text or logos.
const labelMarks = (L, cx, lt, lb, w, s, P) => {
  const ink = P.text;
  const h = lb - lt;
  L.push(layer(roundRect(cx - w * 0.62, lt + h * 0.14, cx + w * 0.62, lt + h * 0.14 + 34 * s, 4 * s), ink));
  L.push(layer(roundRect(cx - w * 0.45, lt + h * 0.14 + 50 * s, cx + w * 0.45, lt + h * 0.14 + 62 * s, 3 * s), ink, { alpha: 0.7 }));
  for (let i = 0; i < 2; i++) {
    const y = lt + h * 0.14 + 82 * s + i * 20 * s;
    L.push(layer(roundRect(cx - w * 0.3, y, cx + w * 0.3, y + 7 * s, 3 * s), ink, { alpha: 0.45 }));
  }
};

// ---- Rasteriser ----

const SUB = [0.17, 0.5, 0.83]; // 3x3 subsamples per pixel

const render = (size, background, layers) => {
  const px = new Float32Array(size * size * 3);
  const [top, bottom] = background.map(hex);
  for (let y = 0; y < size; y++) {
    const c = mix(top, bottom, y / size);
    for (let x = 0; x < size; x++) px.set(c, (y * size + x) * 3);
  }
  for (const L of layers) {
    if (L.softShadow) {
      const { cx, cy, rx, ry } = L.softShadow;
      for (let y = Math.max(0, Math.floor(cy - ry * 2)); y < Math.min(size, cy + ry * 2); y++) {
        for (let x = Math.max(0, Math.floor(cx - rx * 1.5)); x < Math.min(size, cx + rx * 1.5); x++) {
          const d = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
          const a = 0.32 * Math.max(0, 1 - d / 1.4) ** 2;
          const i = (y * size + x) * 3;
          for (let k = 0; k < 3; k++) px[i + k] *= 1 - a;
        }
      }
      continue;
    }
    const [x0, y0, x1, y1] = L.shape.box;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(size, Math.ceil(y1) + 1); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(size, Math.ceil(x1) + 1); x++) {
        let cover = 0;
        for (const sy of SUB) for (const sx of SUB) if (L.shape.hit(x + sx, y + sy)) cover++;
        if (!cover) continue;
        const a = (cover / 9) * L.alpha;
        const c = L.shadeX ? shade(L.color, L.shadeX(x + 0.5)) : L.color;
        const i = (y * size + x) * 3;
        for (let k = 0; k < 3; k++) px[i + k] += (c[k] - px[i + k]) * a;
      }
    }
  }
  return px;
};

// ---- PNG encoding ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

const encodePng = (px, size) => {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // no filter
    for (let i = 0; i < size * 3; i++) {
      raw[y * (size * 3 + 1) + 1 + i] = Math.max(0, Math.min(255, Math.round(px[y * size * 3 + i])));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// ---- Public API ----

const SIZE = 1000;

/**
 * Two square PNGs for a product: the container alone on a pale backdrop,
 * and a closer, cropped view on a slightly darker one.
 * kind: 'tub' | 'jar' | 'pouch' | 'bottle'
 * palette: { body, lid, label, accent, text } as #rrggbb
 */
export const packshots = (kind, palette) => {
  const front = render(SIZE, ['#f4f3f1', '#e6e4e0'], containerLayers(kind, { cx: 500, base: 820, s: 1 }, palette));
  // The closer view: the container scaled to ~82% of the frame height, centred.
  const height = { tub: 520, jar: 360, pouch: 560, bottle: 470 }[kind];
  const scale = Math.min(820 / height, kind === 'jar' ? 2.1 : 2);
  const detail = render(SIZE, ['#e3e1dd', '#d3d1cc'], containerLayers(kind, { cx: 500, base: 500 + (height * scale) / 2, s: scale }, palette));
  return [encodePng(front, SIZE), encodePng(detail, SIZE)];
};
