import {
  AdditiveBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import type { TextInstances } from '../bouquet/layout';

export const textUniforms = {
  uTime: { value: 0 },
  uIntro: { value: 0 },
  uBeat: { value: 0 },
  uMotion: { value: 1 },
  uSelected: { value: -1 },
  uSelectT: { value: 0 },
  uGain: { value: 1 },
  uFocus: { value: new Vector3() },
};

const vertex = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec3 aRight;
  attribute vec3 aUp;
  attribute vec4 aUV;
  attribute vec3 aColor;
  attribute vec4 aMeta;
  attribute vec3 aStart;

  uniform float uTime;
  uniform float uIntro;
  uniform float uBeat;
  uniform float uMotion;
  uniform float uSelected;
  uniform float uSelectT;
  uniform vec3 uFocus;

  varying vec2 vLocal;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vIri;
  varying float vShine;

  float easeOut(float x) { return 1.0 - pow(1.0 - x, 3.0); }

  void main() {
    // Opening: each word swirls in from the dark and settles onto its petal.
    float p = clamp((uIntro - aMeta.y) / 0.38, 0.0, 1.0);
    float e = easeOut(p);
    float ang = (1.0 - e) * 2.6;
    float cs = cos(ang), sn = sin(ang);
    vec3 s = vec3(cs * aStart.x - sn * aStart.z, aStart.y, sn * aStart.x + cs * aStart.z);
    vec3 c = mix(s, aCenter, e);

    vec3 n = normalize(cross(aRight, aUp));
    c += n * (sin(uTime * 0.9 + aMeta.x) * 0.0022 * uMotion + uBeat * 0.0035);

    float sel = abs(float(gl_InstanceID) - uSelected) < 0.5 ? uSelectT : 0.0;
    float scale = mix(0.25, 1.0, e) * (1.0 + sel * 0.55);
    vec3 world = c + (aRight * position.x + aUp * position.y) * scale + n * 0.025 * sel;
    // A hair toward the camera so each word always sits on top of its own petal glass.
    world += normalize(cameraPosition - world) * 0.008;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);

    vec3 toCam = cameraPosition - c;
    float dCam = length(toCam);
    float facing = abs(dot(n, toCam / dCam));
    // Depth cue: words in front of the focus point shine, those behind recede.
    float dFocus = length(cameraPosition - uFocus);
    float depth = smoothstep(dFocus + 0.9, dFocus - 0.7, dCam);
    // Words seen edge-on only add noise — let them fade.
    float edge = smoothstep(0.04, 0.42, facing);

    vLocal = uv;
    vRect = aUV;
    vColor = aColor;
    vAlpha = e * aMeta.w * 0.72 * mix(0.22, 1.0, depth) * mix(0.3, 1.0, edge) * (1.0 + uBeat * 0.18) + sel * 0.8;
    vIri = dot(n, toCam / dCam) * 1.6 + c.y * 0.9 + uTime * 0.12 * uMotion + aMeta.x * 0.08;
    vShine = sel;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uTime;
  uniform float uGain;
  uniform float uMotion;

  varying vec2 vLocal;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vIri;
  varying float vShine;

  void main() {
    vec2 l = vLocal;
    if (!gl_FrontFacing) l.x = 1.0 - l.x; // readable from both sides
    vec2 uv = vec2(mix(vRect.x, vRect.z, l.x), mix(vRect.w, vRect.y, l.y));
    float a = texture2D(uAtlas, uv).r;
    if (a < 0.015) discard;

    // Thin-film iridescence + a faint drifting scanline, like light inside glass.
    vec3 iri = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + vIri));
    vec3 col = mix(vColor, vColor * (0.55 + 0.9 * iri), 0.24) + iri * 0.035;
    float scan = 0.92 + 0.08 * sin(gl_FragCoord.y * 0.9 - uTime * 2.4 * uMotion);
    col *= scan;
    col = mix(col, vec3(1.0, 0.86, 0.93), vShine * 0.55);

    gl_FragColor = vec4(col * uGain, a * clamp(vAlpha, 0.0, 1.6));
    #include <colorspace_fragment>
  }
`;

export function createTextMesh(data: TextInstances, atlas: Texture): Mesh {
  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  geo.setAttribute('aCenter', new InstancedBufferAttribute(data.center, 3));
  geo.setAttribute('aRight', new InstancedBufferAttribute(data.right, 3));
  geo.setAttribute('aUp', new InstancedBufferAttribute(data.up, 3));
  geo.setAttribute('aUV', new InstancedBufferAttribute(data.uv, 4));
  geo.setAttribute('aColor', new InstancedBufferAttribute(data.color, 3));
  geo.setAttribute('aMeta', new InstancedBufferAttribute(data.meta, 4));
  geo.setAttribute('aStart', new InstancedBufferAttribute(data.start, 3));
  geo.instanceCount = data.count;

  const mat = new ShaderMaterial({
    uniforms: { ...textUniforms, uAtlas: { value: atlas } },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
