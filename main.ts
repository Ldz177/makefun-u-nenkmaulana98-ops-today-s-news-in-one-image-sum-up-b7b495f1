// THE WORLD TODAY — one-page newspaper front page for Sunday 6 December 2026.
// Node 22 stdlib only (fs, zlib). No network, no fonts at runtime:
// glyphs are blitted from a pre-rendered atlas (atlas.bin.gz + atlas.json).
// Writes /output/entry.png (falls back to ./entry.png), 1024x1024, <= 1 MiB.
import * as fs from "node:fs";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------------------
// Content. Every story is dated 6 December 2026 and names its source.
// (Placeholder copy is replaced with verified news before delivery.)
// ---------------------------------------------------------------------------
type Story = {
  kicker: string;
  headline: string;
  standfirst: string;
  source: string;
  scene: SceneKind;
};

const LEAD: Story = {
  kicker: "TOP STORY",
  headline: "Fort Hood gunman executed by firing squad",
  standfirst:
    "Nidal Hasan, 56, was pronounced dead at 1:17 p.m. at Fort Hood, 17 years after killing 13 people — the first U.S. military firing-squad execution since World War II.",
  source: "Source: AP — 6 December 2026",
  scene: "court",
};

const STORIES: Story[] = [
  {
    kicker: "MIDEAST",
    headline: "Saudi defences down missile aimed at Riyadh",
    standfirst: "The coalition shot down a Houthi missile and drone.",
    source: "Reuters — 6 December 2026",
    scene: "city",
  },
  {
    kicker: "DEFENCE",
    headline: "F-16 down over Hormuz; pilot rescued",
    standfirst: "A drone boat picked up the pilot, in great shape.",
    source: "AP — 6 December 2026",
    scene: "sea",
  },
  {
    kicker: "ASIA",
    headline: "26 killed in China tunnel fire",
    standfirst: "A truck fire trapped vehicles in a Fujian tunnel.",
    source: "AFP — 6 December 2026",
    scene: "mountain",
  },
  {
    kicker: "PAKISTAN",
    headline: "Gunmen attack mine camp in Pakistan",
    standfirst: "Eight hostages died; 1,000 workers freed.",
    source: "AP — 6 December 2026",
    scene: "globe",
  },
  {
    kicker: "ECONOMY",
    headline: "Japan weighs $18.8bn aid for households",
    standfirst: "Tokyo weighs aid of up to 100,000 yen a year.",
    source: "Reuters — 6 December 2026",
    scene: "chart",
  },
  {
    kicker: "AUSTRALIA",
    headline: "PM: more could have been done before Bondi",
    standfirst: "PM admits more could have been done on anti-Semitism.",
    source: "AAP — 6 December 2026",
    scene: "parliament",
  },
];

type SceneKind =
  | "city"
  | "stadium"
  | "parliament"
  | "globe"
  | "chart"
  | "rocket"
  | "sea"
  | "court"
  | "mountain"
  | "summit";

// ---------------------------------------------------------------------------
// Canvas: RGB buffer + drawing primitives
// ---------------------------------------------------------------------------
const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

type RGB = [number, number, number];

// Clipping: every pixel write goes through px() / rect(), both honour this.
let clip = { x0: 0, y0: 0, x1: W, y1: H };
function setClip(x: number, y: number, w: number, h: number): void {
  clip = {
    x0: Math.max(0, Math.round(x)),
    y0: Math.max(0, Math.round(y)),
    x1: Math.min(W, Math.round(x + w)),
    y1: Math.min(H, Math.round(y + h)),
  };
}
function resetClip(): void {
  clip = { x0: 0, y0: 0, x1: W, y1: H };
}
const PAPER: RGB = [248, 244, 236];
const INK: RGB = [26, 26, 26];
const MUTED: RGB = [92, 88, 80];
const RED: RGB = [176, 42, 32];
const RULE: RGB = [60, 56, 50];
const CARD_BG: RGB = [255, 253, 248];

function fill(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    buf[i * 3] = c[0];
    buf[i * 3 + 1] = c[1];
    buf[i * 3 + 2] = c[2];
  }
}

function px(x: number, y: number, c: RGB): void {
  if (x < clip.x0 || y < clip.y0 || x >= clip.x1 || y >= clip.y1) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(clip.x0, Math.round(x));
  const y0 = Math.max(clip.y0, Math.round(y));
  const x1 = Math.min(clip.x1, Math.round(x + w));
  const y1 = Math.min(clip.y1, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
      i += 3;
    }
  }
}

function hline(x: number, y: number, w: number, c: RGB, th = 1): void {
  rect(x, y, w, th, c);
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) px(x, y, c);
    }
  }
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  circle(cx, cy, r, c);
}

// Filled polygon (scanline).
function poly(points: [number, number][], c: RGB): void {
  if (points.length < 3) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(H - 1, Math.floor(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k]));
      const x1 = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = x0; x <= x1; x++) px(x, y, c);
    }
  }
}

function line(x0: number, y0: number, x1: number, y1: number, c: RGB, th = 1): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + dx * t);
    const y = Math.round(y0 + dy * t);
    for (let a = 0; a < th; a++)
      for (let b = 0; b < th; b++) px(x + a, y + b, c);
  }
}

// ---------------------------------------------------------------------------
// Glyph atlas
// ---------------------------------------------------------------------------
type Glyph = { x: number; y: number; w: number; h: number; adv: number; ox: number; oy: number; asc: number };
type Atlas = {
  w: number;
  h: number;
  data: Buffer;
  glyphs: Record<string, Record<string, Record<string, Glyph>>>;
};

function loadAtlas(): Atlas {
  const dir = new URL(".", import.meta.url).pathname;
  const meta = JSON.parse(fs.readFileSync(dir + "atlas.json", "utf8"));
  const gz = fs.readFileSync(dir + "atlas.bin.gz");
  const data = zlib.gunzipSync(gz);
  if (data.length !== meta.w * meta.h) throw new Error("atlas size mismatch");
  return { w: meta.w, h: meta.h, data, glyphs: meta.glyphs };
}

const atlas = loadAtlas();

function glyphFor(font: string, size: number, ch: string): Glyph | null {
  const byFont = atlas.glyphs[font];
  if (!byFont) return null;
  const bySize = byFont[String(size)];
  if (!bySize) return null;
  return bySize[ch] ?? null;
}

function textWidth(text: string, font: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    const g = glyphFor(font, size, ch);
    if (g) w += g.adv;
  }
  return w;
}

function drawGlyph(ch: string, font: string, size: number, x: number, top: number, color: RGB): number {
  const g = glyphFor(font, size, ch);
  if (!g) return 0;
  if (g.w > 0 && g.h > 0) {
    for (let gy = 0; gy < g.h; gy++) {
      const sy = top + g.oy + gy;
      if (sy < 0 || sy >= H) continue;
      for (let gx = 0; gx < g.w; gx++) {
        const sx = Math.round(x) + g.ox + gx;
        if (sx < 0 || sx >= W) continue;
        const a = atlas.data[(g.y + gy) * atlas.w + (g.x + gx)] / 255;
        if (a <= 0) continue;
        const i = (sy * W + sx) * 3;
        buf[i] = Math.round(color[0] * a + buf[i] * (1 - a));
        buf[i + 1] = Math.round(color[1] * a + buf[i + 1] * (1 - a));
        buf[i + 2] = Math.round(color[2] * a + buf[i + 2] * (1 - a));
      }
    }
  }
  return g.adv;
}

function drawText(text: string, font: string, size: number, x: number, top: number, color: RGB): number {
  let cx = x;
  for (const ch of text) cx += drawGlyph(ch, font, size, cx, top, color);
  return cx - x;
}

function lineHeight(size: number): number {
  return Math.round(size * 1.22);
}

// Word-wrap into lines that fit maxWidth. Returns lines.
function wrap(text: string, font: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? cur + " " + word : word;
    if (textWidth(trial, font, size) <= maxWidth || cur === "") {
      // If a single word is too long, hard-break it.
      if (textWidth(trial, font, size) > maxWidth && word.length > 1) {
        let part = "";
        for (const ch of word) {
          if (textWidth(part + ch, font, size) > maxWidth && part) {
            lines.push(part);
            part = ch;
          } else part += ch;
        }
        cur = part;
      } else {
        cur = trial;
      }
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawWrapped(
  text: string,
  font: string,
  size: number,
  x: number,
  top: number,
  maxWidth: number,
  color: RGB,
  maxLines = 99,
): number {
  const all = wrap(text, font, size, maxWidth);
  if (all.length > maxLines) {
    console.warn(`TRUNCATED (${font} ${size}): "${text}" -> ${all.length} lines, kept ${maxLines}`);
  }
  const lines = all.slice(0, maxLines);
  let y = top;
  for (const ln of lines) {
    drawText(ln, font, size, x, y, color);
    y += lineHeight(size);
  }
  return y;
}

function drawCentered(text: string, font: string, size: number, cx: number, top: number, color: RGB): void {
  const w = textWidth(text, font, size);
  drawText(text, font, size, cx - w / 2, top, color);
}

// ---------------------------------------------------------------------------
// Flat vector scenes (one per story). Each paints inside (x, y, w, h).
// ---------------------------------------------------------------------------
function sky(x: number, y: number, w: number, h: number, top: RGB, bottom: RGB): void {
  const bands = 8;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    const c: RGB = [
      Math.round(top[0] + (bottom[0] - top[0]) * t),
      Math.round(top[1] + (bottom[1] - top[1]) * t),
      Math.round(top[2] + (bottom[2] - top[2]) * t),
    ];
    rect(x, y + (h * i) / bands, w, h / bands + 1, c);
  }
}

function sun(x: number, y: number, r: number, c: RGB): void {
  disc(x, y, r, c);
  disc(x, y, Math.round(r * 0.7), [255, 236, 170]);
}

function sceneCity(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [168, 205, 230], [226, 238, 244]);
  sun(x + w * 0.78, y + h * 0.26, Math.round(h * 0.16), [240, 180, 60]);
  const base = y + h;
  const heights = [0.62, 0.45, 0.78, 0.55, 0.7, 0.4, 0.66, 0.5];
  const cols: RGB[] = [
    [52, 68, 92], [70, 88, 112], [44, 58, 80], [84, 100, 122],
    [58, 74, 96], [92, 108, 128], [48, 62, 84], [76, 92, 114],
  ];
  const bw = w / heights.length;
  for (let i = 0; i < heights.length; i++) {
    const bh = h * heights[i];
    rect(x + i * bw + 1, base - bh, bw - 2, bh, cols[i % cols.length]);
    // windows
    const rows = Math.floor(bh / (h * 0.09));
    for (let r = 0; r < rows; r++) {
      for (let cc = 0; cc < 2; cc++) {
        if ((r * 2 + cc + i) % 3 === 0) {
          rect(
            x + i * bw + 4 + cc * (bw / 2.4),
            base - bh + 6 + r * h * 0.09,
            Math.max(2, bw * 0.16),
            Math.max(2, h * 0.045),
            [255, 214, 130],
          );
        }
      }
    }
  }
  rect(x, base - h * 0.06, w, h * 0.06, [38, 48, 60]);
}

function sceneStadium(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [126, 180, 220], [200, 225, 240]);
  // stands
  rect(x, y + h * 0.3, w, h * 0.24, [150, 60, 60]);
  for (let i = 0; i < 24; i++) {
    rect(x + 6 + i * ((w - 12) / 24), y + h * 0.34, Math.max(2, w * 0.012), Math.max(2, h * 0.05), i % 2 ? [255, 240, 200] : [240, 200, 160]);
  }
  rect(x, y + h * 0.54, w, h * 0.05, [240, 240, 240]);
  // field
  rect(x, y + h * 0.59, w, h * 0.41, [46, 140, 70]);
  for (let i = 0; i < 6; i++) {
    rect(x + (i % 2 === 0 ? 0 : w / 2), y + h * 0.59, w / 2, h * 0.41, i % 2 === 0 ? [46, 140, 70] : [58, 156, 82]);
  }
  // pitch lines
  hline(x + w * 0.08, y + h * 0.68, w * 0.84, [255, 255, 255], 2);
  hline(x + w * 0.08, y + h * 0.9, w * 0.84, [255, 255, 255], 2);
  line(x + w * 0.5, y + h * 0.68, x + w * 0.5, y + h * 0.9, [255, 255, 255], 2);
  disc(x + w * 0.5, y + h * 0.79, Math.max(3, h * 0.05), [255, 255, 255]);
  // ball
  disc(x + w * 0.68, y + h * 0.82, Math.max(4, h * 0.07), [255, 255, 255]);
  disc(x + w * 0.68, y + h * 0.82, Math.max(2, h * 0.035), [30, 30, 30]);
  // floodlights
  line(x + w * 0.06, y + h * 0.3, x + w * 0.06, y + h * 0.08, [60, 60, 60], 2);
  rect(x + w * 0.02, y + h * 0.05, w * 0.08, h * 0.05, [60, 60, 60]);
  line(x + w * 0.94, y + h * 0.3, x + w * 0.94, y + h * 0.08, [60, 60, 60], 2);
  rect(x + w * 0.9, y + h * 0.05, w * 0.08, h * 0.05, [60, 60, 60]);
}

function sceneParliament(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [150, 190, 220], [220, 232, 240]);
  sun(x + w * 0.82, y + h * 0.2, Math.round(h * 0.12), [240, 180, 60]);
  const base = y + h * 0.92;
  const cx = x + w / 2;
  // main block
  rect(cx - w * 0.34, base - h * 0.42, w * 0.68, h * 0.42, [214, 200, 170]);
  // dome
  disc(cx, base - h * 0.42, Math.round(w * 0.13), [120, 90, 70]);
  rect(cx - w * 0.13, base - h * 0.42, w * 0.26, h * 0.06, [120, 90, 70]);
  line(cx, base - h * 0.42 - w * 0.13, cx, base - h * 0.42 - w * 0.22, [120, 90, 70], 2);
  // pediment
  poly(
    [
      [cx - w * 0.2, base - h * 0.42],
      [cx + w * 0.2, base - h * 0.42],
      [cx, base - h * 0.56],
    ],
    [190, 172, 138],
  );
  // columns
  for (let i = -2; i <= 2; i++) {
    rect(cx + i * w * 0.1 - w * 0.02, base - h * 0.38, w * 0.04, h * 0.38, [240, 230, 210]);
  }
  // steps + ground
  rect(x, base, w, h * 0.08, [90, 100, 90]);
  rect(cx - w * 0.4, base - h * 0.05, w * 0.8, h * 0.05, [180, 170, 150]);
  // flags
  line(x + w * 0.08, base - h * 0.5, x + w * 0.08, base, [70, 70, 70], 2);
  poly(
    [
      [x + w * 0.08, base - h * 0.5],
      [x + w * 0.17, base - h * 0.47],
      [x + w * 0.08, base - h * 0.44],
    ],
    [176, 42, 32],
  );
  line(x + w * 0.92, base - h * 0.5, x + w * 0.92, base, [70, 70, 70], 2);
  poly(
    [
      [x + w * 0.92, base - h * 0.5],
      [x + w * 0.83, base - h * 0.47],
      [x + w * 0.92, base - h * 0.44],
    ],
    [40, 80, 140],
  );
}

function sceneGlobe(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [24, 42, 74], [52, 84, 130]);
  // stars
  const stars: [number, number][] = [
    [0.12, 0.18], [0.22, 0.08], [0.85, 0.12], [0.9, 0.3], [0.08, 0.55], [0.94, 0.6], [0.3, 0.06], [0.68, 0.08],
  ];
  for (const [sx, sy] of stars) disc(x + w * sx, y + h * sy, 2, [255, 255, 255]);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.38;
  disc(cx, cy, r, [70, 140, 190]);
  // continents (flat blobs)
  disc(cx - r * 0.35, cy - r * 0.3, r * 0.28, [90, 170, 100]);
  disc(cx + r * 0.3, cy + r * 0.15, r * 0.3, [90, 170, 100]);
  disc(cx + r * 0.05, cy - r * 0.55, r * 0.18, [120, 185, 110]);
  disc(cx - r * 0.55, cy + r * 0.4, r * 0.16, [120, 185, 110]);
  // meridians
  for (let i = -2; i <= 2; i++) {
    for (let yy = -r; yy <= r; yy += 2) {
      const xx = Math.sqrt(Math.max(0, r * r - yy * yy)) * (i * 0.42);
      px(Math.round(cx + xx), Math.round(cy + yy), [255, 255, 255]);
      px(Math.round(cx - xx), Math.round(cy + yy), [255, 255, 255]);
    }
  }
  hline(cx - r, cy, r * 2, [255, 255, 255], 1);
}

function sceneChart(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [238, 240, 235], [250, 248, 240]);
  const gx = x + w * 0.1;
  const gy = y + h * 0.12;
  const gw = w * 0.8;
  const gh = h * 0.72;
  // gridlines
  for (let i = 0; i <= 4; i++) {
    hline(gx, gy + (gh * i) / 4, gw, [200, 200, 195], 1);
  }
  // bars
  const vals = [0.35, 0.55, 0.45, 0.7, 0.62, 0.9];
  const cols: RGB[] = [
    [70, 120, 180], [70, 120, 180], [70, 120, 180], [70, 120, 180], [70, 120, 180], [176, 42, 32],
  ];
  const bw = gw / vals.length;
  for (let i = 0; i < vals.length; i++) {
    const bh = gh * vals[i];
    rect(gx + i * bw + bw * 0.18, gy + gh - bh, bw * 0.64, bh, cols[i]);
  }
  // trend arrow
  line(gx, gy + gh * 0.75, gx + gw * 0.5, gy + gh * 0.4, [30, 30, 30], 2);
  line(gx + gw * 0.5, gy + gh * 0.4, gx + gw, gy + gh * 0.08, [30, 30, 30], 2);
  poly(
    [
      [gx + gw, gy + gh * 0.08],
      [gx + gw - w * 0.05, gy + gh * 0.08],
      [gx + gw, gy + gh * 0.08 + h * 0.09],
    ],
    [30, 30, 30],
  );
  // axes
  line(gx, gy, gx, gy + gh, [60, 60, 60], 2);
  hline(gx, gy + gh, gw, [60, 60, 60], 2);
}

function sceneRocket(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [18, 30, 64], [60, 90, 150]);
  const stars: [number, number][] = [
    [0.1, 0.12], [0.2, 0.3], [0.85, 0.1], [0.92, 0.35], [0.08, 0.6], [0.9, 0.65], [0.3, 0.08], [0.7, 0.2],
  ];
  for (const [sx, sy] of stars) disc(x + w * sx, y + h * sy, 2, [255, 255, 255]);
  // moon
  disc(x + w * 0.8, y + h * 0.2, Math.round(h * 0.11), [230, 230, 220]);
  disc(x + w * 0.78, y + h * 0.18, Math.round(h * 0.03), [200, 200, 190]);
  disc(x + w * 0.83, y + h * 0.23, Math.round(h * 0.02), [200, 200, 190]);
  // ground (low hill, keeps the night sky dominant)
  disc(x + w * 0.5, y + h * 2.3, Math.round(w * 0.42), [90, 120, 90]);
  // rocket
  const cx = x + w * 0.42;
  const cy = y + h * 0.42;
  const rw = w * 0.11;
  const rh = h * 0.42;
  poly(
    [
      [cx - rw / 2, cy - rh * 0.1],
      [cx + rw / 2, cy - rh * 0.1],
      [cx, cy - rh * 0.62],
    ],
    [176, 42, 32],
  );
  rect(cx - rw / 2, cy - rh * 0.1, rw, rh * 0.6, [240, 240, 235]);
  rect(cx - rw / 2, cy + rh * 0.28, rw, rh * 0.22, [176, 42, 32]);
  poly(
    [
      [cx - rw / 2, cy + rh * 0.2],
      [cx - rw * 1.1, cy + rh * 0.55],
      [cx - rw / 2, cy + rh * 0.5],
    ],
    [176, 42, 32],
  );
  poly(
    [
      [cx + rw / 2, cy + rh * 0.2],
      [cx + rw * 1.1, cy + rh * 0.55],
      [cx + rw / 2, cy + rh * 0.5],
    ],
    [176, 42, 32],
  );
  disc(cx, cy - rh * 0.02, Math.max(3, rw * 0.22), [70, 120, 180]);
  // flame
  poly(
    [
      [cx - rw * 0.32, cy + rh * 0.5],
      [cx + rw * 0.32, cy + rh * 0.5],
      [cx, cy + rh * 0.95],
    ],
    [240, 160, 40],
  );
  poly(
    [
      [cx - rw * 0.18, cy + rh * 0.5],
      [cx + rw * 0.18, cy + rh * 0.5],
      [cx, cy + rh * 0.78],
    ],
    [255, 220, 90],
  );
  // smoke
  disc(cx - rw * 0.9, cy + rh * 0.85, Math.max(4, h * 0.05), [220, 220, 215]);
  disc(cx + rw * 0.9, cy + rh * 0.85, Math.max(4, h * 0.05), [220, 220, 215]);
}

function sceneSea(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [170, 205, 230], [230, 240, 245]);
  sun(x + w * 0.2, y + h * 0.24, Math.round(h * 0.14), [240, 180, 60]);
  // sea
  rect(x, y + h * 0.55, w, h * 0.45, [40, 110, 160]);
  // waves
  for (let i = 0; i < 4; i++) {
    const wy = y + h * (0.62 + i * 0.09);
    for (let wx = x; wx < x + w; wx += 14) {
      const off = Math.sin((wx / w) * Math.PI * 4 + i) * 3;
      rect(wx, wy + off, 8, 2, [180, 215, 240]);
    }
  }
  // ship
  const sx = x + w * 0.55;
  const sy = y + h * 0.55;
  poly(
    [
      [sx - w * 0.14, sy],
      [sx + w * 0.14, sy],
      [sx + w * 0.09, sy + h * 0.14],
      [sx - w * 0.09, sy + h * 0.14],
    ],
    [120, 50, 40],
  );
  line(sx, sy - h * 0.3, sx, sy, [60, 60, 60], 2);
  poly(
    [
      [sx, sy - h * 0.3],
      [sx + w * 0.12, sy - h * 0.18],
      [sx, sy - h * 0.18],
    ],
    [240, 240, 235],
  );
  // gulls
  line(x + w * 0.75, y + h * 0.18, x + w * 0.79, y + h * 0.15, [60, 60, 60], 2);
  line(x + w * 0.79, y + h * 0.15, x + w * 0.83, y + h * 0.18, [60, 60, 60], 2);
}

function sceneCourt(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [225, 222, 210], [245, 242, 232]);
  const cx = x + w / 2;
  // plinth
  rect(cx - w * 0.32, y + h * 0.86, w * 0.64, h * 0.03, [90, 78, 58]);
  // column
  rect(cx - w * 0.018, y + h * 0.1, w * 0.036, h * 0.76, [120, 105, 80]);
  rect(cx - w * 0.08, y + h * 0.06, w * 0.16, h * 0.045, [90, 78, 58]);
  rect(cx - w * 0.06, y + h * 0.8, w * 0.12, h * 0.045, [90, 78, 58]);
  circle(cx, y + h * 0.05, Math.max(2, w * 0.008), [90, 78, 58]);
  // beam
  rect(cx - w * 0.28, y + h * 0.14, w * 0.56, h * 0.028, [90, 78, 58]);
  // pans
  for (const s of [-1, 1]) {
    const px2 = cx + s * w * 0.24;
    line(px2, y + h * 0.168, px2 - w * 0.055, y + h * 0.45, [90, 78, 58], 2);
    line(px2, y + h * 0.168, px2 + w * 0.055, y + h * 0.45, [90, 78, 58], 2);
    line(px2, y + h * 0.168, px2, y + h * 0.45, [90, 78, 58], 1);
    poly(
      [
        [px2 - w * 0.075, y + h * 0.45],
        [px2 + w * 0.075, y + h * 0.45],
        [px2, y + h * 0.58],
      ],
      [176, 150, 90],
    );
  }
}

function sceneMountain(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [150, 190, 225], [225, 235, 242]);
  sun(x + w * 0.78, y + h * 0.22, Math.round(h * 0.13), [240, 180, 60]);
  const base = y + h;
  poly(
    [
      [x, base],
      [x + w * 0.3, y + h * 0.18],
      [x + w * 0.55, base],
    ],
    [70, 90, 120],
  );
  poly(
    [
      [x + w * 0.3, y + h * 0.18],
      [x + w * 0.22, y + h * 0.34],
      [x + w * 0.38, y + h * 0.34],
    ],
    [255, 255, 255],
  );
  poly(
    [
      [x + w * 0.4, base],
      [x + w * 0.68, y + h * 0.08],
      [x + w, base],
    ],
    [52, 72, 100],
  );
  poly(
    [
      [x + w * 0.68, y + h * 0.08],
      [x + w * 0.6, y + h * 0.26],
      [x + w * 0.76, y + h * 0.26],
    ],
    [255, 255, 255],
  );
  rect(x, base - h * 0.08, w, h * 0.08, [70, 110, 70]);
  // trees
  for (let i = 0; i < 5; i++) {
    const tx = x + w * (0.08 + i * 0.05);
    poly(
      [
        [tx, base - h * 0.2],
        [tx - w * 0.02, base - h * 0.08],
        [tx + w * 0.02, base - h * 0.08],
      ],
      [40, 90, 50],
    );
  }
}

function sceneSummit(x: number, y: number, w: number, h: number): void {
  sky(x, y, w, h, [200, 215, 230], [240, 240, 235]);
  // flags row
  const flagCols: RGB[] = [
    [176, 42, 32], [40, 80, 140], [40, 120, 70], [220, 170, 40], [120, 60, 140], [200, 90, 40],
  ];
  for (let i = 0; i < 6; i++) {
    const fx = x + w * (0.08 + i * 0.15);
    line(fx, y + h * 0.15, fx, y + h * 0.62, [70, 70, 70], 2);
    rect(fx, y + h * 0.15, w * 0.1, h * 0.16, flagCols[i]);
  }
  // table
  rect(x + w * 0.1, y + h * 0.62, w * 0.8, h * 0.1, [120, 90, 70]);
  rect(x + w * 0.14, y + h * 0.72, w * 0.03, h * 0.2, [90, 70, 55]);
  rect(x + w * 0.83, y + h * 0.72, w * 0.03, h * 0.2, [90, 70, 55]);
  // people (simple figures)
  for (let i = 0; i < 4; i++) {
    const px2 = x + w * (0.22 + i * 0.18);
    disc(px2, y + h * 0.48, Math.max(4, h * 0.06), [240, 210, 180]);
    rect(px2 - w * 0.035, y + h * 0.55, w * 0.07, h * 0.08, flagCols[i]);
  }
}

const SCENES: Record<SceneKind, (x: number, y: number, w: number, h: number) => void> = {
  city: sceneCity,
  stadium: sceneStadium,
  parliament: sceneParliament,
  globe: sceneGlobe,
  chart: sceneChart,
  rocket: sceneRocket,
  sea: sceneSea,
  court: sceneCourt,
  mountain: sceneMountain,
  summit: sceneSummit,
};

function drawScene(kind: SceneKind, x: number, y: number, w: number, h: number): void {
  setClip(x, y, w, h);
  rect(x, y, w, h, [230, 230, 225]);
  SCENES[kind](x, y, w, h);
  resetClip();
  // thin frame
  rect(x, y, w, 2, RULE);
  rect(x, y + h - 2, w, 2, RULE);
  rect(x, y, 2, h, RULE);
  rect(x + w - 2, y, 2, h, RULE);
}

// ---------------------------------------------------------------------------
// PNG encoder (filter 0, zlib level 9)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
const M = 28; // margin
const CW = W - 2 * M; // 968 content width

function build(): void {
  fill(PAPER);

  // ---- Masthead ----
  hline(M, 14, CW, RULE, 2);
  drawText("SUNDAY 6 DECEMBER 2026", "sans-bold", 20, M, 24, INK);
  const vol = "Vol. I — No. 1";
  drawText(vol, "sans", 20, W - M - textWidth(vol, "sans", 20), 24, MUTED);
  drawCentered("THE WORLD TODAY", "serif-bold", 72, W / 2, 52, INK);
  hline(M, 118, CW, RULE, 3);
  hline(M, 122, CW, RULE, 1);
  drawCentered("THE DAY'S WORLD NEWS ON ONE PAGE  •  SUNDAY 6 DECEMBER 2026", "sans", 17, W / 2, 128, MUTED);

  // ---- Lead story ----
  const leadY = 152;
  drawScene(LEAD.scene, M, leadY, CW, 160);
  // kicker tag over the illustration
  const tag = "  " + LEAD.kicker + "  ";
  const tagW = textWidth(tag, "sans-bold", 20);
  rect(M, leadY, tagW, 30, RED);
  drawText(tag, "sans-bold", 20, M, leadY + 4, [255, 255, 255]);

  let y = leadY + 160 + 12;
  y = drawWrapped(LEAD.headline, "sans-bold", 40, M, y, CW, INK, 2);
  y += 2;
  y = drawWrapped(LEAD.standfirst, "sans", 22, M, y, CW, [52, 50, 46], 2);
  y += 4;
  drawText(LEAD.source, "sans", 17, M, y, MUTED);

  // ---- Divider ----
  const divY = 508;
  hline(M, divY, CW, RULE, 2);

  // ---- Secondary grid: 2 rows x 3 cols ----
  const gridY = 520;
  const gapX = 20;
  const gapY = 10;
  const cardW = Math.floor((CW - 2 * gapX) / 3);
  const cardH = 216;
  const imgH = 78;
  STORIES.forEach((s, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = M + col * (cardW + gapX);
    const cy = gridY + row * (cardH + gapY);
    rect(cx, cy, cardW, cardH, CARD_BG);
    drawScene(s.scene, cx, cy, cardW, imgH);
    let ty = cy + imgH + 8;
    ty = drawWrapped(s.headline, "sans-bold", 24, cx + 8, ty, cardW - 16, INK, 2);
    ty = drawWrapped(s.standfirst, "sans", 20, cx + 8, ty + 2, cardW - 16, [52, 50, 46], 2);
    // source line: red section tag + muted source and date
    const sy = cy + cardH - 22;
    const kw = drawText(s.kicker + "  ", "sans-bold", 15, cx + 8, sy, RED);
    drawText("•  " + s.source, "sans", 15, cx + 8 + kw, sy, MUTED);
  });

  // ---- Footer ----
  const footY = gridY + 2 * cardH + gapY + 8;
  hline(M, footY, CW, RULE, 1);
  drawCentered(
    "All stories reported on Sunday 6 December 2026 (UTC)  •  Sources named on each story  •  THE WORLD TODAY",
    "sans",
    15,
    W / 2,
    footY + 8,
    MUTED,
  );
}

function main(): void {
  build();
  const png = encodePNG();
  let out = "/output/entry.png";
  try {
    fs.mkdirSync("/output", { recursive: true });
    fs.writeFileSync(out, png);
  } catch {
    out = "./entry.png";
    fs.writeFileSync(out, png);
  }
  console.log(`wrote ${out} ${png.length} bytes (${W}x${H})`);
}

main();
