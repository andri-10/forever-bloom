import { Color, Vector3 } from 'three';
import type { AtlasEntry } from '../text/atlas';
import type { Rng } from './flowers';
import type { Surface } from './surfaces';

/** Flat, GPU-ready description of every glowing phrase. */
export interface TextInstances {
  count: number;
  center: Float32Array; // xyz
  right: Float32Array; // xyz, scaled to the quad's width
  up: Float32Array; // xyz, scaled to the quad's height
  uv: Float32Array; // u0 v0 u1 v1
  color: Float32Array; // rgb
  meta: Float32Array; // phase, intro delay, kind, brightness
  start: Float32Array; // xyz — where the word drifts in from during the opening
  entry: Uint16Array; // atlas entry index, for the tap-to-reveal card
}

/** Cycles through a shuffled deck so every language appears evenly. */
class Deck {
  private order: number[];
  private i = 0;
  constructor(private entries: AtlasEntry[], private rng: Rng) {
    this.order = entries.map((_, k) => k);
    this.shuffle();
  }
  private shuffle() {
    for (let k = this.order.length - 1; k > 0; k--) {
      const j = Math.floor(this.rng() * (k + 1));
      [this.order[k], this.order[j]] = [this.order[j], this.order[k]];
    }
  }
  /** Next phrase no wider than `maxAspect` (searching ahead a little), or -1. */
  next(maxAspect: number): number {
    const n = this.order.length;
    for (let look = 0; look < 40; look++) {
      const idx = (this.i + look) % n;
      const e = this.order[idx];
      if (this.entries[e].aspect <= maxAspect) {
        // Swap it to the front so the deck order stays fair.
        const cur = this.i % n;
        [this.order[cur], this.order[idx]] = [this.order[idx], this.order[cur]];
        this.i++;
        if (this.i % n === 0) this.shuffle();
        return e;
      }
    }
    return -1;
  }
}

const SAMPLES = 40;

export function layoutText(surfaces: Surface[], entries: AtlasEntry[], rng: Rng, budget = 1): TextInstances {
  const deck = new Deck(entries, rng);
  const center: number[] = [];
  const right: number[] = [];
  const up: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const meta: number[] = [];
  const start: number[] = [];
  const entry: number[] = [];

  const p = new Vector3();
  const q = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const du = new Vector3();
  const dv = new Vector3();
  const n = new Vector3();
  const r = new Vector3();
  const col = new Color();
  const cumV = new Float32Array(SAMPLES + 1);
  const cumU = new Float32Array(SAMPLES + 1);

  const invert = (cum: Float32Array, s: number) => {
    // Arc length → parameter, by linear search in the cumulative table.
    let k = 1;
    while (k < SAMPLES && cum[k] < s) k++;
    const t = (s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
    return (k - 1 + Math.min(1, Math.max(0, t))) / SAMPLES;
  };

  for (const s of surfaces) {
    const h = s.textHeight;
    const lineH = h * (s.lineGap ?? 1.08);
    const keep = (s.density ?? 1) * budget;
    const bright = s.brightness ?? 1;

    // Arc length along v (through the middle of the surface).
    cumV[0] = 0;
    s.sample(0.5, 0, q);
    for (let k = 1; k <= SAMPLES; k++) {
      s.sample(0.5, k / SAMPLES, p);
      cumV[k] = cumV[k - 1] + p.distanceTo(q);
      q.copy(p);
    }
    const lenV = cumV[SAMPLES];

    for (let sv = lineH * 0.5; sv < lenV - lineH * 0.3; sv += lineH) {
      const v = invert(cumV, sv);
      cumU[0] = 0;
      s.sample(0, v, q);
      for (let k = 1; k <= SAMPLES; k++) {
        s.sample(k / SAMPLES, v, p);
        cumU[k] = cumU[k - 1] + p.distanceTo(q);
        q.copy(p);
      }
      const lenU = cumU[SAMPLES];
      const gap = h * 0.32;
      let cursor = gap * 0.5 + rng() * h * 0.6;

      while (cursor < lenU) {
        const e = deck.next((lenU - cursor - gap * 0.3) / h);
        if (e < 0) break;
        const w = entries[e].aspect * h;
        const s0 = cursor;
        cursor += w + gap;
        if (rng() > keep) continue;

        const u0 = invert(cumU, s0);
        const u1 = invert(cumU, s0 + w);
        const um = invert(cumU, s0 + w / 2);
        s.sample(u0, v, a);
        s.sample(u1, v, b);
        s.sample(um, v, p);
        // Surface tangents at the phrase centre.
        const eps = 0.004;
        s.sample(Math.min(1, um + eps), v, du);
        s.sample(Math.max(0, um - eps), v, q);
        du.sub(q);
        s.sample(um, Math.min(1, v + eps), dv);
        s.sample(um, Math.max(0, v - eps), q);
        dv.sub(q);
        n.crossVectors(du, dv);
        if (n.lengthSq() < 1e-14) continue;
        n.normalize();
        r.subVectors(b, a);
        if (r.lengthSq() < 1e-10) continue;
        r.normalize();
        q.crossVectors(n, r).normalize(); // "up" within the surface
        if (q.dot(dv) < 0) q.negate();
        r.multiplyScalar(w);
        q.multiplyScalar(h);

        center.push(p.x, p.y, p.z);
        right.push(r.x, r.y, r.z);
        up.push(q.x, q.y, q.z);
        const [x0, y0, x1, y1] = entries[e].rect;
        uv.push(x0, y0, x1, y1);
        s.color(um, v, col);
        const jitter = 0.88 + rng() * 0.24;
        color.push(col.r * jitter, col.g * jitter, col.b * jitter);
        // Intro: stems first, blossoms last, with a little randomness.
        const delay = Math.min(1, Math.max(0, (p.y + 1.6) / 3.5)) * 0.62 + rng() * 0.28;
        meta.push(rng() * Math.PI * 2, delay, s.kind, bright * (0.85 + rng() * 0.3));
        // Start scattered on a loose shell around the bouquet.
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(rng() * 2 - 1);
        const rad = 2.2 + rng() * 2.2;
        start.push(Math.sin(ph) * Math.cos(th) * rad, Math.cos(ph) * rad * 0.8 + 0.2, Math.sin(ph) * Math.sin(th) * rad);
        entry.push(e);
      }
    }
  }

  return {
    count: entry.length,
    center: new Float32Array(center),
    right: new Float32Array(right),
    up: new Float32Array(up),
    uv: new Float32Array(uv),
    color: new Float32Array(color),
    meta: new Float32Array(meta),
    start: new Float32Array(start),
    entry: new Uint16Array(entry),
  };
}
