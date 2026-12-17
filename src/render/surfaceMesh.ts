import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Kind, type Surface } from '../bouquet/surfaces';
import { textUniforms } from './textMesh';

/**
 * The bouquet's "glass" bodies: every petal, leaf, stem and fold of paper as a real mesh.
 * It writes depth, so words on far petals are hidden behind near ones (the flowers read as
 * solid sculptures), and adds a faint holographic fill and rim light between the words.
 */
/** 0 → 1 as the glass fades in once the words have settled. */
export const glassUniform = { value: 0 };

export function createSurfaceMesh(surfaces: Surface[], lowDetail: boolean): Mesh {
  const res = (k: Kind): [number, number] => {
    const f = lowDetail ? 0.7 : 1;
    switch (k) {
      case Kind.Petal: return [Math.round(9 * f), Math.round(12 * f)];
      case Kind.Leaf: return [Math.round(7 * f), Math.round(14 * f)];
      case Kind.Stem: return [Math.round(24 * f), 6];
      case Kind.Wrap: return [Math.round(40 * f), Math.round(14 * f)];
      default: return [Math.round(20 * f), 3];
    }
  };

  let vCount = 0;
  let iCount = 0;
  for (const s of surfaces) {
    const [nu, nv] = res(s.kind);
    vCount += (nu + 1) * (nv + 1);
    iCount += nu * nv * 6;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 4); // rgb + fill strength
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);

  const p = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const du = new Vector3();
  const dv = new Vector3();
  const c = new Color();
  let vo = 0;
  let io = 0;
  for (const s of surfaces) {
    const [nu, nv] = res(s.kind);
    const fill = (s.kind === Kind.Wrap ? 0.5 : s.kind === Kind.Ribbon ? 0.9 : 1) * (s.brightness ?? 1);
    const base = vo;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        s.sample(u, v, p);
        const e = 0.01;
        s.sample(Math.min(1, u + e), v, a);
        s.sample(Math.max(0, u - e), v, b);
        du.subVectors(a, b);
        s.sample(u, Math.min(1, v + e), a);
        s.sample(u, Math.max(0, v - e), b);
        dv.subVectors(a, b);
        du.cross(dv);
        if (du.lengthSq() < 1e-12) du.set(0, 1, 0);
        du.normalize();
        s.color(u, v, c);
        pos.set([p.x, p.y, p.z], vo * 3);
        nor.set([du.x, du.y, du.z], vo * 3);
        col.set([c.r, c.g, c.b, fill], vo * 4);
        vo++;
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i;
        idx.set([k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1], io);
        io += 6;
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('normal', new BufferAttribute(nor, 3));
  geo.setAttribute('aColor', new BufferAttribute(col, 4));
  geo.setIndex(new BufferAttribute(idx, 1));

  const mat = new ShaderMaterial({
    uniforms: { uGlass: glassUniform, uBeat: textUniforms.uBeat },
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      varying vec3 vColor;
      varying float vFill;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vView = cameraPosition - world.xyz;
        vColor = aColor.rgb;
        vFill = aColor.a;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlass;
      uniform float uBeat;
      varying vec3 vColor;
      varying float vFill;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vView)));
        float rim = pow(1.0 - ndv, 2.5);
        vec3 col = vColor * (0.032 + 0.02 * uBeat) + vColor * rim * 0.17 + vec3(1.0, 0.8, 0.9) * rim * 0.02;
        gl_FragColor = vec4(col * vFill * uGlass, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: true,
    transparent: false,
    // Sit just behind coincident words so they always win the depth test.
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 4,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
