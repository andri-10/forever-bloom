import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, type WebGLRenderer } from 'three';
import { FONT_FAMILIES, PHRASES, type Phrase } from './phrases';

export interface AtlasEntry {
  phrase: Phrase;
  /** u0, v0, u1, v1 in texture space (v measured from the top). */
  rect: [number, number, number, number];
  /** width / height of the cell — quads use this so text keeps its proportions. */
  aspect: number;
}

export interface PhraseAtlas {
  texture: CanvasTexture;
  entries: AtlasEntry[];
}

const FONT_PX = 46;
const CELL_H = 80; // generous: Devanagari, Thai and Myanmar stack marks above and below
const PAD_X = 14;

/** Waits for every script font, so the canvas never rasterises a fallback glyph. */
export async function loadFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const jobs: Promise<unknown>[] = [];
  for (const fam of FONT_FAMILIES) {
    const sample = PHRASES.filter((p) => p.font === fam)
      .map((p) => p.text)
      .join('');
    jobs.push(document.fonts.load(`500 ${FONT_PX}px "${fam}"`, sample));
  }
  jobs.push(document.fonts.load(`italic 600 40px "FB Display"`, 'I will always love you'));
  jobs.push(document.fonts.load(`italic 500 20px "FB Display"`, 'A thousand words'));
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]);
}

/**
 * Renders each phrase once, fully shaped by the browser's text engine (Arabic joining,
 * Indic conjuncts, Khmer subscripts…), into a single mip-mapped texture. Thousands of
 * instanced quads then sample it — one draw call for the whole bouquet.
 */
export function buildAtlas(renderer: WebGLRenderer): PhraseAtlas {
  const maxTex = renderer.capabilities.maxTextureSize;
  const width = Math.min(2048, maxTex);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const fontFor = (p: Phrase) => `500 ${FONT_PX}px "${p.font}", "FB Sans", sans-serif`;

  // Measure and shelf-pack.
  const cells: { p: Phrase; w: number; x: number; y: number; scale: number }[] = [];
  let x = 0;
  let y = 0;
  for (const p of PHRASES) {
    ctx.font = fontFor(p);
    ctx.direction = p.rtl ? 'rtl' : 'ltr';
    const m = ctx.measureText(p.text);
    const ink = (m.actualBoundingBoxAscent || FONT_PX * 0.8) + (m.actualBoundingBoxDescent || FONT_PX * 0.25);
    const scale = Math.min(1, (CELL_H - 8) / ink); // shrink unusually tall stacks to fit
    const textW = Math.max(m.width, (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0));
    const w = Math.ceil(textW * scale + PAD_X * 2);
    if (x + w > width) {
      x = 0;
      y += CELL_H;
    }
    cells.push({ p, w, x, y, scale });
    x += w;
  }
  const height = 1 << Math.ceil(Math.log2(y + CELL_H)); // power of two for clean mipmaps
  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const entries: AtlasEntry[] = [];
  for (const c of cells) {
    ctx.save();
    ctx.font = fontFor(c.p);
    ctx.direction = c.p.rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    const m = ctx.measureText(c.p.text);
    const asc = m.actualBoundingBoxAscent || FONT_PX * 0.75;
    const desc = m.actualBoundingBoxDescent || FONT_PX * 0.2;
    // Centre the ink box vertically inside the cell.
    const cx = c.x + c.w / 2;
    const cy = c.y + CELL_H / 2;
    ctx.translate(cx, cy);
    ctx.scale(c.scale, c.scale);
    ctx.fillText(c.p.text, 0, (asc - desc) / 2);
    ctx.restore();
    entries.push({
      phrase: c.p,
      rect: [c.x / width, c.y / height, (c.x + c.w) / width, (c.y + CELL_H) / height],
      aspect: c.w / CELL_H,
    });
  }

  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return { texture, entries };
}
