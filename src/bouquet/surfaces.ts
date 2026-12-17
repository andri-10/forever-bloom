import { Color, MathUtils, Matrix4, Quaternion, Vector3, type Curve } from 'three';

/** Material families — the shader varies its shimmer slightly per kind. */
export const enum Kind {
  Petal = 0,
  Leaf = 1,
  Stem = 2,
  Wrap = 3,
  Ribbon = 4,
}

/**
 * A parametric surface the text is "written" on. `u` runs along a line of text,
 * `v` steps from one line to the next. Both are in [0, 1].
 */
export interface Surface {
  sample(u: number, v: number, out: Vector3): Vector3;
  color(u: number, v: number, out: Color): Color;
  kind: Kind;
  /** World height of one line of text. */
  textHeight: number;
  /** Line spacing multiplier (1 = lines touch). */
  lineGap?: number;
  /** Probability of keeping each placed phrase — < 1 makes airy, translucent surfaces. */
  density?: number;
  brightness?: number;
}

const tmp = new Vector3();

export interface PetalParams {
  length: number;
  width: number;
  /** Lean away from the flower axis at the base (radians). */
  tilt: number;
  /** Extra outward roll towards the tip (negative curls the tip inwards). */
  reflex: number;
  /** Lateral cupping curvature (1 / radius). */
  cup: number;
  /** Distance of the petal base from the flower axis. */
  baseRadius: number;
  baseHeight?: number;
  azimuth: number;
  /** Half-width profile along the petal, 0..1. */
  shape: (v: number) => number;
  ruffle?: number;
  ruffleFreq?: number;
  seed?: number;
  /** Petal colour from base (v=0) to edge (v=1); `edge` tints the rim (|u-0.5| → 0.5). */
  base: Color;
  tip: Color;
  edge?: Color;
}

/** A single curved petal (also used for leaves and sepals), placed in a flower's frame. */
export class PetalSurface implements Surface {
  kind: Kind;
  textHeight: number;
  lineGap?: number;
  density?: number;
  brightness?: number;
  private spine: Vector3[] = [];
  private normals: Vector3[] = [];
  private readonly steps = 40;

  constructor(
    private p: PetalParams,
    private frame: Matrix4,
    opts: { kind?: Kind; textHeight: number; lineGap?: number; density?: number; brightness?: number },
  ) {
    this.kind = opts.kind ?? Kind.Petal;
    this.textHeight = opts.textHeight;
    this.lineGap = opts.lineGap;
    this.density = opts.density;
    this.brightness = opts.brightness;
    // Integrate the centre line in the petal's YZ plane (Z points away from the axis).
    let y = p.baseHeight ?? 0;
    let z = p.baseRadius;
    const ds = p.length / this.steps;
    for (let i = 0; i <= this.steps; i++) {
      const v = i / this.steps;
      const th = p.tilt + p.reflex * v * v;
      this.spine.push(new Vector3(0, y, z));
      this.normals.push(new Vector3(0, -Math.sin(th), Math.cos(th)));
      y += Math.cos(th) * ds;
      z += Math.sin(th) * ds;
    }
  }

  sample(u: number, v: number, out: Vector3): Vector3 {
    const p = this.p;
    const f = v * this.steps;
    const i = Math.min(this.steps - 1, Math.floor(f));
    const t = f - i;
    out.lerpVectors(this.spine[i], this.spine[i + 1], t);
    tmp.lerpVectors(this.normals[i], this.normals[i + 1], t);
    const s = u * 2 - 1;
    const hw = (p.width / 2) * p.shape(v);
    const a = s * hw;
    let x = a;
    let d = 0;
    if (p.cup > 1e-3) {
      const ang = a * p.cup;
      x = Math.sin(ang) / p.cup;
      d = (1 - Math.cos(ang)) / p.cup;
    }
    if (p.ruffle) {
      d += p.ruffle * Math.sin(s * (p.ruffleFreq ?? 8) + (p.seed ?? 0)) * Math.pow(v, 1.6) * (0.4 + Math.abs(s));
    }
    out.x += x;
    out.addScaledVector(tmp, -d);
    // Rotate around the flower axis, then into the flower's world frame.
    const c = Math.cos(p.azimuth);
    const sn = Math.sin(p.azimuth);
    const ox = out.x;
    const oz = out.z;
    out.x = ox * c + oz * sn;
    out.z = -ox * sn + oz * c;
    return out.applyMatrix4(this.frame);
  }

  color(u: number, v: number, out: Color): Color {
    const p = this.p;
    out.copy(p.base).lerp(p.tip, MathUtils.smoothstep(v, 0.05, 0.95));
    if (p.edge) out.lerp(p.edge, Math.pow(Math.abs(u * 2 - 1), 3) * 0.6 + Math.pow(v, 6) * 0.35);
    return out;
  }
}

/** A tube (stem) around a curve; text runs along the stem's length. */
export class TubeSurface implements Surface {
  kind = Kind.Stem;
  textHeight: number;
  lineGap = 1.15;
  brightness = 0.85;
  private n = new Vector3();
  private b = new Vector3();
  private t = new Vector3();

  constructor(
    private curve: Curve<Vector3>,
    private radius: (u: number) => number,
    private dark: Color,
    private light: Color,
    textHeight: number,
  ) {
    this.textHeight = textHeight;
  }

  sample(u: number, v: number, out: Vector3): Vector3 {
    this.curve.getPointAt(u, out);
    this.curve.getTangentAt(u, this.t);
    // A stable frame for a mostly vertical tube.
    this.n.set(0, 0, 1).cross(this.t);
    if (this.n.lengthSq() < 1e-4) this.n.set(1, 0, 0);
    this.n.normalize();
    this.b.crossVectors(this.t, this.n).normalize();
    const a = v * Math.PI * 2;
    const r = this.radius(u);
    return out.addScaledVector(this.n, Math.cos(a) * r).addScaledVector(this.b, Math.sin(a) * r);
  }

  color(u: number, v: number, out: Color): Color {
    return out.copy(this.dark).lerp(this.light, 0.5 + 0.5 * Math.sin(v * Math.PI * 2 + u * 3));
  }
}

/** The translucent paper sleeve: a pleated, flaring cone open at the front. */
export class WrapSurface implements Surface {
  kind = Kind.Wrap;
  textHeight: number;
  lineGap = 1.5;
  density: number;
  brightness: number;

  constructor(
    private o: {
      bottom: number;
      top: number;
      r0: number;
      r1: number;
      arcStart: number;
      arcEnd: number;
      pleats: number;
      inset: number;
      colorA: Color;
      colorB: Color;
      textHeight: number;
      density: number;
      brightness: number;
    },
  ) {
    this.textHeight = o.textHeight;
    this.density = o.density;
    this.brightness = o.brightness;
  }

  sample(u: number, v: number, out: Vector3): Vector3 {
    const o = this.o;
    const ang = MathUtils.lerp(o.arcStart, o.arcEnd, u);
    const flare = Math.pow(v, 0.85);
    // The top edge dips towards the open front, like folded paper.
    const front = Math.cos(ang); // +1 at the front (+Z)
    const height = MathUtils.lerp(o.bottom, o.top - 0.35 * Math.max(0, front), v);
    let r = MathUtils.lerp(o.r0, o.r1, flare) - o.inset;
    r *= 1 + 0.055 * Math.sin(ang * o.pleats) * v;
    // Edges roll outward slightly at the opening.
    const edgeRoll = Math.pow(Math.abs(u * 2 - 1), 8) * 0.12 * v;
    return out.set(Math.sin(ang) * (r + edgeRoll), height, Math.cos(ang) * (r + edgeRoll));
  }

  color(u: number, v: number, out: Color): Color {
    return out.copy(this.o.colorA).lerp(this.o.colorB, 0.5 + 0.5 * Math.sin(u * 9 + v * 4));
  }
}

/** A flat ribbon strip that follows a curve; text runs along it. */
export class RibbonSurface implements Surface {
  kind = Kind.Ribbon;
  textHeight: number;
  lineGap = 1.1;
  brightness = 1.1;
  private t = new Vector3();
  private side = new Vector3();

  constructor(
    private curve: Curve<Vector3>,
    private width: number,
    private up: (u: number, out: Vector3) => Vector3,
    private colorA: Color,
    private colorB: Color,
    textHeight: number,
  ) {
    this.textHeight = textHeight;
  }

  sample(u: number, v: number, out: Vector3): Vector3 {
    this.curve.getPointAt(u, out);
    this.curve.getTangentAt(u, this.t);
    this.up(u, this.side);
    // Keep the width direction perpendicular to the strip's tangent.
    this.side.addScaledVector(this.t, -this.side.dot(this.t)).normalize();
    return out.addScaledVector(this.side, (v - 0.5) * this.width);
  }

  color(u: number, v: number, out: Color): Color {
    return out.copy(this.colorA).lerp(this.colorB, 0.5 + 0.5 * Math.sin(u * 12 + v * 2));
  }
}

/** World frame for a flower head: origin at the receptacle, +Y along `dir`, spun by `twist`. */
export function flowerFrame(position: Vector3, dir: Vector3, twist: number, scale: number): Matrix4 {
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize());
  q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), twist));
  return new Matrix4().compose(position, q, new Vector3(scale, scale, scale));
}
