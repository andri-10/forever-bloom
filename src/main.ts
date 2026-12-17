import './style.css';
import {
  ACESFilmicToneMapping,
  Timer,
  Color,
  MathUtils,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BOUQUET_BOUNDS, buildBouquet, mulberry32 } from './bouquet/bouquet';
import { layoutText } from './bouquet/layout';
import { createAtmosphere } from './render/atmosphere';
import { createSurfaceMesh, glassUniform } from './render/surfaceMesh';
import { createTextMesh, textUniforms } from './render/textMesh';
import { createWhispers } from './render/whispers';
import { buildAtlas, loadFonts } from './text/atlas';
import { createRevealCard } from './ui/card';
import { detectQuality, prefersReducedMotion } from './quality';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const root = document.documentElement;

async function boot() {
  const quality = detectQuality();
  let reduced = prefersReducedMotion();

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(new Color('#07030d'));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  await loadFonts();

  // ——— The bouquet: surfaces → laid-out phrases → one instanced draw call ———
  const atlas = buildAtlas(renderer);
  const rng = mulberry32(2024);
  const surfaces = buildBouquet();
  const text = layoutText(surfaces, atlas.entries, rng, quality.textBudget);
  const bouquet = createTextMesh(text, atlas.texture);
  const glass = createSurfaceMesh(surfaces, quality.tier === 'low');
  glass.visible = false;
  const whispers = createWhispers(atlas.entries, atlas.texture, rng, quality.tier === 'low' ? 8 : 12);
  const atmosphere = createAtmosphere(rng, {
    stars: quality.stars,
    sparkles: quality.sparkles,
    petals: reduced ? 0 : quality.petals,
    pixelRatio,
  });

  const scene = new Scene();
  scene.add(atmosphere.group, glass, bouquet, whispers.mesh);

  // ——— Camera framing ———
  const camera = new PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 80);
  const home = { position: new Vector3(), target: new Vector3() };
  const frameHome = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const portrait = aspect < 1;
    const h = BOUQUET_BOUNDS.maxY - BOUQUET_BOUNDS.minY;
    const w = BOUQUET_BOUNDS.radius * 2;
    // Leave room for the heading above and the caption below.
    const vFrac = portrait ? 0.62 : window.innerHeight < 520 ? 0.66 : 0.7;
    const dist = Math.max(h / 2 / (tan * vFrac), w / 2 / (tan * aspect * 0.9));
    const visibleH = 2 * dist * tan;
    home.target.set(0, BOUQUET_BOUNDS.centerY + visibleH * (portrait ? 0.045 : 0.035), 0);
    home.position.set(0, home.target.y + dist * 0.2, dist * 0.98);
    return dist;
  };
  let homeDist = frameHome();
  camera.position.copy(home.position);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(home.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.9;
  controls.enablePan = false;
  controls.zoomToCursor = true;
  controls.minDistance = 0.4;
  controls.maxDistance = homeDist * 1.7;
  controls.minPolarAngle = 0.2;
  controls.maxPolarAngle = Math.PI - 0.35;
  controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE };
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0;
  controls.update();

  // ——— Post-processing (bloom) ———
  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  const setupComposer = () => {
    if (!quality.bloom) {
      composer?.dispose();
      composer = null;
      bloom = null;
      return;
    }
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.5, 0.4, 0.32);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  };
  setupComposer();
  textUniforms.uGain.value = quality.bloom ? 1 : 1.25;

  // ——— Interaction state ———
  let interacting = false;
  let lastInteraction = -10;
  let rotateSpeed = 0;
  let resetAnim: { from: Vector3; fromT: Vector3; t: number } | null = null;
  const clock = new Timer();
  clock.connect(document);

  controls.addEventListener('start', () => {
    interacting = true;
    resetAnim = null;
    root.classList.add('touched');
  });
  controls.addEventListener('end', () => {
    interacting = false;
    lastInteraction = clock.getElapsed();
  });

  const resetView = () => {
    resetAnim = { from: camera.position.clone(), fromT: controls.target.clone(), t: 0 };
  };
  document.querySelector('.reset')!.addEventListener('click', resetView);

  // ——— Tap a whisper to reveal its language ———
  const card = createRevealCard();
  const tmp = new Vector3();
  const tmpR = new Vector3();
  const tmpU = new Vector3();
  const ndc = (v: Vector3) => v.project(camera);
  const toPx = (v: Vector3) => new Vector2((v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight);
  let selectT = 0;
  let selectUntil = -1;

  type Hit = { kind: 'text' | 'whisper'; index: number; depth: number };
  const hitTest = (px: Vector2, center: Vector3, right: Vector3, up: Vector3): number => {
    // Returns camera depth if the tap falls inside the projected quad, else -1.
    tmp.copy(center);
    const depth = tmp.distanceTo(camera.position);
    const c = ndc(tmp);
    if (c.z > 1 || c.z < -1) return -1;
    const cp = toPx(c);
    const rp = toPx(ndc(tmpR.copy(center).addScaledVector(right, 0.5))).sub(cp);
    const upx = toPx(ndc(tmpU.copy(center).addScaledVector(up, 0.5))).sub(cp);
    const d = px.clone().sub(cp);
    const det = rp.x * upx.y - rp.y * upx.x;
    if (Math.abs(det) < 4) return -1; // too small / edge-on to tap reliably
    const a = (d.x * upx.y - d.y * upx.x) / det;
    const b = (rp.x * d.y - rp.y * d.x) / det;
    return Math.abs(a) <= 1.1 && Math.abs(b) <= 1.8 ? depth : -1;
  };

  const pick = (px: Vector2): Hit | null => {
    if (textUniforms.uIntro.value < 1) return null;
    let best: Hit | null = null;
    const camRight = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const camUp = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    for (let i = 0; i < whispers.entry.length; i++) {
      const { w, h } = whispers.size(i);
      const c = whispers.positionAt(i, textUniforms.uTime.value, new Vector3());
      const d = hitTest(px, c, camRight.clone().multiplyScalar(w), camUp.clone().multiplyScalar(h));
      if (d > 0 && (!best || d < best.depth)) best = { kind: 'whisper', index: i, depth: d };
    }
    if (best) return best;
    const C = new Vector3();
    const R = new Vector3();
    const U = new Vector3();
    const toCam = new Vector3();
    for (let i = 0; i < text.count; i++) {
      C.fromArray(text.center, i * 3);
      R.fromArray(text.right, i * 3);
      U.fromArray(text.up, i * 3);
      // Ignore words seen edge-on — they are faded out in the shader too.
      toCam.subVectors(camera.position, C).normalize();
      const facing = Math.abs(toCam.dot(tmp.crossVectors(R, U).normalize()));
      if (facing < 0.3) continue;
      const d = hitTest(px, C, R, U);
      if (d > 0 && (!best || d < best.depth)) best = { kind: 'text', index: i, depth: d };
    }
    return best;
  };

  const reveal = (hit: Hit) => {
    const entryIndex = hit.kind === 'text' ? text.entry[hit.index] : whispers.entry[hit.index];
    textUniforms.uSelected.value = hit.kind === 'text' ? hit.index : -1;
    whispers.uniforms.uSelected.value = hit.kind === 'whisper' ? hit.index : -1;
    selectT = 0;
    selectUntil = clock.getElapsed() + 5;
    card.show(atlas.entries[entryIndex].phrase);
  };

  let down: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 8 && performance.now() - down.t < 450) {
      const hit = pick(new Vector2(e.clientX, e.clientY));
      if (hit) reveal(hit);
      else selectUntil = Math.min(selectUntil, clock.getElapsed());
    }
    down = null;
  });

  // Keyboard: arrows turn, +/- zoom, Enter reveals a whisper near the centre, R resets.
  canvas.addEventListener('keydown', (e) => {
    const offset = camera.position.clone().sub(controls.target);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      offset.applyAxisAngle(new Vector3(0, 1, 0), (e.key === 'ArrowLeft' ? -1 : 1) * 0.2);
      camera.position.copy(controls.target).add(offset);
    } else if (e.key === '+' || e.key === '=' || e.key === '-') {
      offset.multiplyScalar(e.key === '-' ? 1.15 : 0.87);
      if (offset.length() > controls.minDistance && offset.length() < controls.maxDistance) camera.position.copy(controls.target).add(offset);
    } else if (e.key === 'Enter' || e.key === ' ') {
      for (let k = 0; k < 40; k++) {
        const p = new Vector2(window.innerWidth * (0.35 + Math.random() * 0.3), window.innerHeight * (0.3 + Math.random() * 0.4));
        const hit = pick(p);
        if (hit) {
          reveal(hit);
          break;
        }
      }
    } else if (e.key === 'r' || e.key === 'R') resetView();
    else return;
    e.preventDefault();
    lastInteraction = clock.getElapsed();
    root.classList.add('touched');
  });

  // Keep the page itself perfectly still on touch devices (no scroll, no pinch-zoom of the page).
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener('gesturestart', stop);
  document.addEventListener('dblclick', stop);
  document.addEventListener('touchmove', (e) => { if (e.target === canvas) e.preventDefault(); }, { passive: false });

  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
    reduced = e.matches;
  });

  // ——— Resize & orientation ———
  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    const prevHome = homeDist;
    homeDist = frameHome();
    controls.maxDistance = homeDist * 1.7;
    // If the viewer hasn't zoomed in, keep the bouquet perfectly framed.
    if (Math.abs(camera.position.distanceTo(controls.target) - prevHome) < 0.5) {
      const dir = camera.position.clone().sub(controls.target).normalize();
      controls.target.copy(home.target);
      camera.position.copy(home.target).addScaledVector(dir, homeDist);
    }
  };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);

  // ——— Adaptive performance ———
  let frames = 0;
  let frameTime = 0;
  let downgrades = 0;
  const adapt = (dt: number, t: number) => {
    if (t < 4 || downgrades >= 4) return;
    frames++;
    frameTime += dt;
    if (frames < 90) return;
    const fps = frames / frameTime;
    frames = 0;
    frameTime = 0;
    if (fps > 48) return;
    downgrades++;
    if (pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.35);
      renderer.setPixelRatio(pixelRatio);
      composer?.setPixelRatio(pixelRatio);
      atmosphere.setPixelRatio(pixelRatio);
      onResize();
    } else if (quality.bloom) {
      quality.bloom = false;
      setupComposer();
      textUniforms.uGain.value = 1.25;
    }
  };

  // ——— Render loop ———
  const BOUNDS_MIN = new Vector3(-1.3, BOUQUET_BOUNDS.minY, -1.3);
  const BOUNDS_MAX = new Vector3(1.3, BOUQUET_BOUNDS.maxY, 1.3);
  root.classList.add('ready');
  const introStart = 0.25;

  renderer.setAnimationLoop(() => {
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.getElapsed();
    textUniforms.uTime.value = t;
    textUniforms.uMotion.value = reduced ? 0 : 1;

    // Opening bloom: words gather from the dark into flowers.
    const k = reduced ? 1 : MathUtils.clamp((t - introStart) / 6.5, 0, 1);
    textUniforms.uIntro.value = (0.5 - 0.5 * Math.cos(Math.PI * k)) * 1.32;
    // Glass bodies appear once the words have (almost) landed, so nothing in flight is hidden.
    glassUniform.value = MathUtils.clamp((k - 0.82) / 0.18, 0, 1);
    glass.visible = glassUniform.value > 0;

    // A slow heartbeat: lub… dub.
    const ph = (t % 1.35) / 1.35;
    const beat = Math.exp(-(((ph - 0.04) * 16) ** 2)) + 0.6 * Math.exp(-(((ph - 0.24) * 16) ** 2));
    textUniforms.uBeat.value = reduced ? 0 : beat;

    // Auto-rotation pauses while touched and eases back in afterwards.
    const wantRotate = !reduced && !interacting && t - lastInteraction > 2.8;
    rotateSpeed = MathUtils.damp(rotateSpeed, wantRotate ? 0.9 : 0, 1.6, dt);
    controls.autoRotateSpeed = rotateSpeed;
    controls.autoRotate = rotateSpeed > 0.002;

    if (resetAnim) {
      resetAnim.t = Math.min(1, resetAnim.t + dt / 1.2);
      const e = 1 - Math.pow(1 - resetAnim.t, 3);
      camera.position.lerpVectors(resetAnim.from, home.position, e);
      controls.target.lerpVectors(resetAnim.fromT, home.target, e);
      if (resetAnim.t >= 1) {
        resetAnim = null;
        lastInteraction = t - 2;
      }
    }

    controls.update(dt);
    controls.target.clamp(BOUNDS_MIN, BOUNDS_MAX);
    textUniforms.uFocus.value.copy(controls.target);

    // Selection glow in and out.
    selectT = MathUtils.damp(selectT, t < selectUntil ? 1 : 0, 6, dt);
    textUniforms.uSelectT.value = selectT;
    whispers.uniforms.uSelectT.value = selectT;
    if (t >= selectUntil) card.hide();

    // Softer bloom up close so each phrase stays crisp and readable.
    if (bloom) {
      const d = camera.position.distanceTo(controls.target);
      bloom.strength = MathUtils.lerp(0.18, 0.55, MathUtils.smoothstep(d, 1.2, homeDist * 0.8));
    }

    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    adapt(dt, t);
  });

  // Expose a tiny debug handle for automated QA.
  (window as unknown as { __bloom: object }).__bloom = { instances: text.count, languages: atlas.entries.length, quality, camera, controls };
}

boot().catch((err) => {
  console.error(err);
  const loader = document.querySelector('.loader__text');
  if (loader) loader.textContent = 'Your browser could not open this bouquet — please try another browser.';
});
