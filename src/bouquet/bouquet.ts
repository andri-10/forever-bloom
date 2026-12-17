import { CatmullRomCurve3, Color, Vector3 } from 'three';
import { PALETTES, leaf, peony, rose, stemCurve, tulip, type FlowerPalette, type Rng } from './flowers';
import { RibbonSurface, TubeSurface, WrapSurface, flowerFrame, type Surface } from './surfaces';

type FlowerType = 'roseRed' | 'rosePink' | 'peony' | 'tulipWhite' | 'tulipPink';

/** Small deterministic PRNG so the bouquet is identical on every visit. */
export function mulberry32(seed: number): Rng {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TIE_Y = -0.42;
const DOME = new Vector3(0, 0.5, 0);
const DOME_R = 1.0;

/** Builds every text-bearing surface of the bouquet. */
export function buildBouquet(seed = 14022): Surface[] {
  const rng = mulberry32(seed);
  const out: Surface[] = [];
  const heads: { pos: Vector3; dir: Vector3; type: FlowerType }[] = [];

  const place = (alpha: number, beta: number, type: FlowerType, lift = 0) => {
    const dir = new Vector3(Math.sin(alpha) * Math.sin(beta), Math.cos(alpha), Math.sin(alpha) * Math.cos(beta));
    const isTulip = type.startsWith('tulip');
    const pos = DOME.clone().addScaledVector(dir, DOME_R + lift + (isTulip ? 0.14 : 0));
    const face = isTulip ? dir.clone().lerp(new Vector3(0, 1, 0), 0.35).normalize() : dir.clone();
    heads.push({ pos, dir: face, type });
  };

  place(0, 0, 'roseRed', 0.02);
  const ring1: FlowerType[] = ['peony', 'roseRed', 'rosePink', 'peony', 'roseRed'];
  ring1.forEach((t, i) => place(0.62, 0.3 + (i / ring1.length) * Math.PI * 2, t));
  const ring2: FlowerType[] = ['tulipWhite', 'rosePink', 'tulipPink', 'roseRed', 'tulipWhite', 'peony', 'tulipPink', 'rosePink'];
  ring2.forEach((t, i) => place(1.12 + (i % 2) * 0.06, (i / ring2.length) * Math.PI * 2, t, -0.02));

  for (const h of heads) {
    const scale = 1.28 + rng() * 0.18;
    const frame = flowerFrame(h.pos, h.dir, rng() * Math.PI * 2, scale);
    const pal: FlowerPalette = PALETTES[h.type];
    if (h.type === 'peony') peony(frame, pal, rng, out);
    else if (h.type === 'tulipWhite') tulip(frame, pal, rng, out, 0.62);
    else if (h.type === 'tulipPink') tulip(frame, pal, rng, out, 0.85);
    else rose(frame, pal, rng, out, h.type === 'rosePink' ? 0.85 : 1);

    // Stem: from the flower down through the tie, fanning slightly at the bottom.
    const off = new Vector3(rng() - 0.5, 0, rng() - 0.5).multiplyScalar(0.12);
    const curve = stemCurve([
      h.pos.clone().addScaledVector(h.dir, -0.01),
      h.pos.clone().addScaledVector(h.dir, -0.32),
      new Vector3(off.x * 1.4, 0.1, off.z * 1.4),
      new Vector3(off.x, TIE_Y, off.z),
      new Vector3(off.x * 2.6, -1.42 - rng() * 0.08, off.z * 2.6),
    ]);
    out.push(
      new TubeSurface(curve, (u) => 0.019 - 0.004 * u, new Color('#0a5c37'), new Color('#4ad992'), 0.021),
    );
  }

  // Leaves tucked between the blooms and the paper.
  for (let i = 0; i < 10; i++) {
    const beta = (i / 10) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.3;
    const dir = new Vector3(Math.sin(1.5) * Math.sin(beta), Math.cos(1.5) + 0.1, Math.sin(1.5) * Math.cos(beta));
    const base = DOME.clone().addScaledVector(dir, 0.6);
    leaf(base, dir.normalize(), 0.78 + rng() * 0.2, rng, out);
  }

  // Paper sleeve: champagne-gold outer layer and a blush tissue inside.
  out.push(
    new WrapSurface({
      bottom: TIE_Y - 0.02, top: 1.0, r0: 0.09, r1: 1.38, arcStart: 0.72, arcEnd: Math.PI * 2 - 0.72,
      pleats: 7, inset: 0, colorA: new Color('#f3d9a8'), colorB: new Color('#c99a5e'),
      textHeight: 0.032, density: 0.8, brightness: 0.75,
    }),
    new WrapSurface({
      bottom: TIE_Y + 0.02, top: 0.86, r0: 0.08, r1: 1.24, arcStart: 0.5, arcEnd: Math.PI * 2 - 0.5,
      pleats: 9, inset: 0.04, colorA: new Color('#ffb6cf'), colorB: new Color('#ff7fab'),
      textHeight: 0.028, density: 0.45, brightness: 0.6,
    }),
  );

  // Rose-gold ribbon: a band around the tie, two bow loops and two tails.
  const knot = new Vector3(0, TIE_Y, 0.1);
  const roseGoldA = new Color('#ff9fb8');
  const roseGoldB = new Color('#ffd7c4');
  const band = new CatmullRomCurve3(
    Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return new Vector3(Math.sin(a) * 0.1, TIE_Y, Math.cos(a) * 0.1);
    }),
    true,
  );
  out.push(new RibbonSurface(band, 0.075, (_, o) => o.set(0, 1, 0), roseGoldA, roseGoldB, 0.019));
  for (const s of [-1, 1]) {
    const loop = new CatmullRomCurve3(
      [
        knot.clone(),
        new Vector3(0.16 * s, TIE_Y + 0.13, 0.17),
        new Vector3(0.34 * s, TIE_Y + 0.02, 0.15),
        new Vector3(0.18 * s, TIE_Y - 0.09, 0.17),
      ],
      true,
      'centripetal',
    );
    out.push(new RibbonSurface(loop, 0.07, (_, o) => o.set(0, 0, 1), roseGoldA, roseGoldB, 0.019));
    const tail = new CatmullRomCurve3(
      [knot.clone(), new Vector3(0.08 * s, TIE_Y - 0.3, 0.16), new Vector3(0.17 * s, TIE_Y - 0.62, 0.12), new Vector3(0.2 * s, TIE_Y - 0.78, 0.15)],
      false,
      'centripetal',
    );
    out.push(new RibbonSurface(tail, 0.065, (_, o) => o.set(1, 0, 0), roseGoldA, roseGoldB, 0.019));
  }

  return out;
}

/** Bounds used to frame the camera. */
export const BOUQUET_BOUNDS = { minY: -1.5, maxY: 1.95, radius: 1.45, centerY: 0.2 };
