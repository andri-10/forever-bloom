import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
} from 'three';
import type { Rng } from '../bouquet/flowers';
import { textUniforms } from './textMesh';

export interface AtmosphereOptions {
  stars: number;
  sparkles: number;
  petals: number;
  pixelRatio: number;
}

/** Stars, rising sparkles, drifting holographic petals and the heartbeat halo. */
export function createAtmosphere(rng: Rng, o: AtmosphereOptions) {
  const group = new Group();
  const pr = { value: o.pixelRatio };
  const shared = { uTime: textUniforms.uTime, uIntro: textUniforms.uIntro, uBeat: textUniforms.uBeat, uMotion: textUniforms.uMotion, uPR: pr };

  // ——— Distant stars ———
  {
    const pos = new Float32Array(o.stars * 3);
    const seed = new Float32Array(o.stars * 2);
    for (let i = 0; i < o.stars; i++) {
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(rng() * 2 - 1);
      const r = 9 + rng() * 14;
      pos.set([Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r], i * 3);
      seed.set([rng() * 6.28, 0.4 + rng() * 1.6], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 2));
    const m = new ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        attribute vec2 aSeed;
        uniform float uTime; uniform float uPR; uniform float uMotion;
        varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vTw = 0.45 + 0.55 * sin(uTime * aSeed.y * uMotion + aSeed.x);
          gl_PointSize = (1.2 + aSeed.y * 1.1) * uPR;
        }`,
      fragmentShader: /* glsl */ `
        varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.95) * a * vTw * 0.8, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    group.add(new Points(g, m));
  }

  // ——— Sparkles drifting up through the bouquet ———
  {
    const pos = new Float32Array(o.sparkles * 3);
    const seed = new Float32Array(o.sparkles * 3);
    for (let i = 0; i < o.sparkles; i++) {
      const th = rng() * Math.PI * 2;
      const r = 0.3 + Math.sqrt(rng()) * 1.9;
      pos.set([Math.cos(th) * r, -1.8 + rng() * 4.2, Math.sin(th) * r], i * 3);
      seed.set([rng() * 6.28, 0.04 + rng() * 0.08, rng()], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 3));
    const m = new ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime; uniform float uPR; uniform float uIntro; uniform float uMotion;
        varying float vA; varying float vHue;
        void main() {
          vec3 p = position;
          p.y = -1.8 + mod(p.y + 1.8 + uTime * aSeed.y * uMotion, 4.2);
          p.x += sin(uTime * 0.3 + aSeed.x) * 0.08;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float edge = smoothstep(-1.8, -1.2, p.y) * smoothstep(2.4, 1.6, p.y);
          vA = edge * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 1.7 + aSeed.x * 3.0), 3.0)) * smoothstep(0.2, 0.9, uIntro);
          vHue = aSeed.z;
          gl_PointSize = (10.0 + aSeed.z * 10.0) * uPR * (3.2 / -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vHue;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float core = smoothstep(0.22, 0.0, length(c));
          float cross = max(smoothstep(0.035, 0.0, abs(c.x)) * smoothstep(0.5, 0.0, abs(c.y)),
                            smoothstep(0.035, 0.0, abs(c.y)) * smoothstep(0.5, 0.0, abs(c.x)));
          vec3 col = mix(vec3(1.0, 0.62, 0.8), vec3(1.0, 0.88, 0.66), vHue);
          gl_FragColor = vec4(col * (core + cross * 0.7) * vA, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    group.add(new Points(g, m));
  }

  // ——— Holographic petals falling slowly ———
  if (o.petals > 0) {
    const pos = new Float32Array(o.petals * 3);
    const seed = new Float32Array(o.petals * 4);
    for (let i = 0; i < o.petals; i++) {
      const th = rng() * Math.PI * 2;
      const r = 0.6 + rng() * 2.0;
      pos.set([Math.cos(th) * r, rng() * 5, Math.sin(th) * r], i * 3);
      seed.set([rng() * 6.28, 0.08 + rng() * 0.1, rng(), 0.5 + rng()], i * 4);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 4));
    const m = new ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uPR; uniform float uIntro;
        varying float vA; varying float vRot; varying float vHue;
        void main() {
          vec3 p = position;
          float fall = mod(p.y + uTime * aSeed.y, 5.0);
          p.y = 2.6 - fall;
          p.x += sin(uTime * 0.6 + aSeed.x) * 0.25;
          p.z += cos(uTime * 0.45 + aSeed.x * 1.3) * 0.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = smoothstep(0.0, 0.6, fall) * smoothstep(5.0, 4.2, fall) * smoothstep(1.0, 1.3, uIntro);
          vRot = uTime * aSeed.w + aSeed.x;
          vHue = aSeed.z;
          gl_PointSize = (26.0 + aSeed.z * 18.0) * uPR * (3.2 / -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vRot; varying float vHue;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float cs = cos(vRot), sn = sin(vRot);
          c = vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y);
          // A rose petal: a soft teardrop with a little notch.
          c.y += 0.08;
          float w = 0.2 * (1.0 - smoothstep(-0.3, 0.42, c.y) * 0.55);
          float d = length(vec2(c.x / max(w, 0.01) * 0.2, c.y)) ;
          float shape = smoothstep(0.34, 0.24, d) * (1.0 - smoothstep(0.02, 0.0, abs(c.x)) * step(0.22, c.y) * 0.8);
          float rim = smoothstep(0.24, 0.33, d) * shape;
          vec3 col = mix(vec3(1.0, 0.36, 0.6), vec3(1.0, 0.75, 0.86), vHue);
          gl_FragColor = vec4(col * (shape * 0.35 + rim * 0.9) * vA, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    group.add(new Points(g, m));
  }

  // ——— Heartbeat halo behind the blooms ———
  {
    const m = new ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 world = vec3(0.0, 0.85, 0.0) + (camRight * position.x + camUp * position.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uBeat; uniform float uIntro;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float fade = 1.0 - smoothstep(0.55, 1.0, d);
          float purple = exp(-d * d * 4.0) * 0.07 * fade;
          float rose = exp(-d * d * 14.0) * (0.035 + uBeat * 0.05) * fade;
          vec3 col = vec3(0.36, 0.12, 0.55) * purple + vec3(1.0, 0.25, 0.5) * rose;
          gl_FragColor = vec4(col * smoothstep(0.0, 0.8, uIntro), 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const halo = new Mesh(new PlaneGeometry(7, 7), m);
    halo.renderOrder = -1;
    halo.frustumCulled = false;
    group.add(halo);
  }

  return { group, setPixelRatio: (v: number) => (pr.value = v) };
}
