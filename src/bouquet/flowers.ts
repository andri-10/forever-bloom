import { CatmullRomCurve3, Color, MathUtils, Vector3, type Matrix4 } from 'three';
import { Kind, PetalSurface, flowerFrame, type Surface } from './surfaces';

export type Rng = () => number;

const c = (hex: string) => new Color(hex);
const lerp = MathUtils.lerp;
const GOLDEN = 2.399963;

export interface FlowerPalette {
  base: Color;
  tip: Color;
  edge: Color;
}

export const PALETTES = {
  roseRed: { base: c('#4a0212'), tip: c('#ff1f4b'), edge: c('#ff7a96') },
  rosePink: { base: c('#7a1446'), tip: c('#ff7fb0'), edge: c('#ffd3e3') },
  peony: { base: c('#d63a76'), tip: c('#ff9fc2'), edge: c('#ffd6e6') },
  tulipWhite: { base: c('#ff7aa6'), tip: c('#f7e6e0'), edge: c('#fff4f0') },
  tulipPink: { base: c('#c42a6c'), tip: c('#ff98c2'), edge: c('#ffe0ec') },
  leaf: { base: c('#06472c'), tip: c('#2fd18a'), edge: c('#a6ffd0') },
  sepal: { base: c('#0a5a36'), tip: c('#38c983'), edge: c('#8ff2bf') },
} satisfies Record<string, FlowerPalette>;

// Petal outlines: half-width as a function of distance from the base.
const roseShape = (v: number) => Math.sqrt(Math.max(0, 1 - ((v - 0.6) / 0.62) ** 2));
const tulipShape = (v: number) => Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * v)), 0.7) * (1 - 0.45 * v ** 6);
const peonyShape = (v: number) => Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * Math.pow(v, 0.8))), 0.55);
const leafShape = (v: number) => Math.pow(Math.sin(Math.PI * v), 0.85) * (1 - 0.2 * v);
const sepalShape = (v: number) => Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * v)), 1.2);

function calyx(frame: Matrix4, rng: Rng, out: Surface[], size = 1) {
  for (let k = 0; k < 5; k++) {
    out.push(
      new PetalSurface(
        {
          length: 0.17 * size, width: 0.075 * size, tilt: 2.05 + rng() * 0.25, reflex: 0.5, cup: 3,
          baseRadius: 0.02, baseHeight: 0.015, azimuth: (k / 5) * Math.PI * 2 + rng() * 0.3, shape: sepalShape,
          ...PALETTES.sepal,
        },
        frame,
        { kind: Kind.Leaf, textHeight: 0.016, lineGap: 1.1, brightness: 0.85 },
      ),
    );
  }
}

export function rose(frame: Matrix4, pal: FlowerPalette, rng: Rng, out: Surface[], brightness = 1) {
  const N = 22;
  const start = rng() * Math.PI * 2;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    out.push(
      new PetalSurface(
        {
          length: lerp(0.16, 0.34, Math.pow(t, 0.6)),
          width: lerp(0.15, 0.4, Math.pow(t, 0.8)),
          tilt: lerp(0.03, 1.0, Math.pow(t, 1.4)) + (rng() - 0.5) * 0.06,
          reflex: lerp(-0.12, 0.9, Math.pow(t, 2.2)),
          cup: lerp(11, 2.6, Math.pow(t, 0.7)),
          baseRadius: lerp(0.005, 0.035, t),
          baseHeight: lerp(0.045, 0, t),
          azimuth: start + k * GOLDEN + (rng() - 0.5) * 0.2,
          shape: roseShape,
          ...pal,
        },
        frame,
        { textHeight: 0.024, lineGap: 1.06, brightness },
      ),
    );
  }
  calyx(frame, rng, out);
}

export function tulip(frame: Matrix4, pal: FlowerPalette, rng: Rng, out: Surface[], brightness = 1) {
  const start = rng() * Math.PI * 2;
  for (let k = 0; k < 6; k++) {
    const outer = k < 3;
    out.push(
      new PetalSurface(
        {
          length: outer ? 0.45 : 0.42,
          width: outer ? 0.31 : 0.28,
          tilt: (outer ? 0.2 : 0.1) + rng() * 0.05,
          reflex: outer ? -0.3 : -0.24,
          cup: outer ? 5.2 : 6,
          baseRadius: outer ? 0.03 : 0.012,
          azimuth: start + (k % 3) * ((Math.PI * 2) / 3) + (outer ? 0 : Math.PI / 3),
          shape: tulipShape,
          ...pal,
        },
        frame,
        { textHeight: 0.026, lineGap: 1.05, brightness },
      ),
    );
  }
}

export function peony(frame: Matrix4, pal: FlowerPalette, rng: Rng, out: Surface[], brightness = 0.7) {
  const N = 36;
  const start = rng() * Math.PI * 2;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    out.push(
      new PetalSurface(
        {
          length: lerp(0.12, 0.27, Math.pow(t, 0.7)),
          width: lerp(0.2, 0.42, t),
          tilt: lerp(0.15, 1.3, Math.pow(t, 1.1)) + (rng() - 0.5) * 0.1,
          reflex: lerp(-0.1, 0.3, t),
          cup: lerp(7, 3, t),
          baseRadius: lerp(0.01, 0.05, t),
          baseHeight: lerp(0.03, 0, t),
          azimuth: start + k * GOLDEN + (rng() - 0.5) * 0.3,
          shape: peonyShape,
          ruffle: lerp(0.01, 0.022, t),
          ruffleFreq: 7 + rng() * 5,
          seed: rng() * 10,
          ...pal,
        },
        frame,
        { textHeight: 0.022, lineGap: 1.06, brightness },
      ),
    );
  }
  calyx(frame, rng, out, 1.1);
}

export function leaf(base: Vector3, dir: Vector3, length: number, rng: Rng, out: Surface[]) {
  const frame = flowerFrame(base, dir, rng() * Math.PI * 2, 1);
  out.push(
    new PetalSurface(
      {
        length, width: length * 0.3, tilt: 0, reflex: 0.9 + rng() * 0.4, cup: 5,
        baseRadius: 0, azimuth: 0, shape: leafShape, ...PALETTES.leaf,
      },
      frame,
      { kind: Kind.Leaf, textHeight: 0.024, lineGap: 1.08, brightness: 0.9 },
    ),
  );
}

export function stemCurve(points: Vector3[]) {
  return new CatmullRomCurve3(points, false, 'centripetal');
}
