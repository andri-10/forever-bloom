import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import type { Rng } from '../bouquet/flowers';
import type { AtlasEntry } from '../text/atlas';
import { textUniforms } from './textMesh';

/** A handful of larger love messages drifting slowly around the bouquet. */
export interface Whispers {
  mesh: Mesh;
  entry: number[];
  /** Mirrors the vertex shader so taps can find a whisper on screen. */
  positionAt(i: number, time: number, out: Vector3): Vector3;
  size(i: number): { w: number; h: number };
  uniforms: { uSelected: { value: number }; uSelectT: { value: number } };
}

export function createWhispers(entries: AtlasEntry[], texture: Texture, rng: Rng, count: number): Whispers {
  const picks: number[] = [];
  // Favour a spread of scripts for the floating messages.
  const preferred = ['English', 'French', 'Japanese', 'Arabic', 'Korean', 'Hindi', 'Italian', 'Greek', 'Russian', 'Spanish', 'Chinese (Simplified)', 'Swahili', 'Portuguese', 'Hebrew'];
  for (const name of preferred) {
    const k = entries.findIndex((e) => e.phrase.lang === name);
    if (k >= 0 && picks.length < count) picks.push(k);
  }
  const orbit = new Float32Array(picks.length * 4); // radius, height, speed, phase
  const uv = new Float32Array(picks.length * 4);
  const dims = new Float32Array(picks.length * 2);
  picks.forEach((e, i) => {
    orbit.set([1.6 + rng() * 0.6, -0.45 + (i / picks.length) * 2.3 + rng() * 0.2, (0.05 + rng() * 0.05) * (i % 2 ? 1 : -1), (i / picks.length) * Math.PI * 2 * 2.618], i * 4);
    uv.set(entries[e].rect, i * 4);
    const h = 0.085;
    dims.set([entries[e].aspect * h, h], i * 2);
  });

  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  geo.setAttribute('aOrbit', new InstancedBufferAttribute(orbit, 4));
  geo.setAttribute('aUV', new InstancedBufferAttribute(uv, 4));
  geo.setAttribute('aDims', new InstancedBufferAttribute(dims, 2));
  geo.instanceCount = picks.length;

  const uniforms = { uSelected: { value: -1 }, uSelectT: { value: 0 } };
  const mat = new ShaderMaterial({
    uniforms: {
      uTime: textUniforms.uTime,
      uIntro: textUniforms.uIntro,
      uBeat: textUniforms.uBeat,
      uAtlas: { value: texture },
      ...uniforms,
    },
    vertexShader: /* glsl */ `
      attribute vec4 aOrbit;
      attribute vec4 aUV;
      attribute vec2 aDims;
      uniform float uTime;
      uniform float uIntro;
      uniform float uSelected;
      uniform float uSelectT;
      varying vec2 vLocal;
      varying vec4 vRect;
      varying float vAlpha;
      varying float vSel;
      void main() {
        float a = aOrbit.w + uTime * aOrbit.z;
        vec3 c = vec3(sin(a) * aOrbit.x, aOrbit.y + sin(uTime * 0.35 + aOrbit.w) * 0.12, cos(a) * aOrbit.x);
        float sel = abs(float(gl_InstanceID) - uSelected) < 0.5 ? uSelectT : 0.0;
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float s = 1.0 + sel * 0.35;
        vec3 world = c + (camRight * position.x * aDims.x + camUp * position.y * aDims.y) * s;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        vLocal = uv;
        vRect = aUV;
        float appear = smoothstep(1.0, 1.3, uIntro);
        float breathe = 0.55 + 0.45 * sin(uTime * 0.5 + aOrbit.w * 3.0);
        vAlpha = appear * (0.22 + 0.32 * breathe) + sel * 0.7;
        vSel = sel;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      varying vec2 vLocal;
      varying vec4 vRect;
      varying float vAlpha;
      varying float vSel;
      void main() {
        vec2 uv = vec2(mix(vRect.x, vRect.z, vLocal.x), mix(vRect.w, vRect.y, vLocal.y));
        float a = texture2D(uAtlas, uv).r;
        if (a < 0.015) discard;
        vec3 col = mix(vec3(1.0, 0.72, 0.84), vec3(1.0, 0.9, 0.78), vLocal.x);
        col = mix(col, vec3(1.0), vSel * 0.4);
        gl_FragColor = vec4(col, a * vAlpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  return {
    mesh,
    entry: picks,
    uniforms,
    positionAt(i, time, out) {
      const a = orbit[i * 4 + 3] + time * orbit[i * 4 + 2];
      return out.set(Math.sin(a) * orbit[i * 4], orbit[i * 4 + 1] + Math.sin(time * 0.35 + orbit[i * 4 + 3]) * 0.12, Math.cos(a) * orbit[i * 4]);
    },
    size(i) {
      return { w: dims[i * 2], h: dims[i * 2 + 1] };
    },
  };
}
