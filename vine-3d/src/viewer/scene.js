// Monochrome sculpture studio: one frosted material, a raking key light with a
// shadow frustum fitted to the vine, a soft hemisphere fill, a grazing rim
// light and a faint softbox environment.
//
//   const studio = createStudio(container);
//   studio.setVine(grow3d('wrap', 7), 1);
import {
  ACESFilmicToneMapping, NeutralToneMapping, BufferGeometry, CircleGeometry, Color, DirectionalLight, Float32BufferAttribute,
  HemisphereLight, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshPhysicalMaterial, PCFSoftShadowMap,
  PMREMGenerator, PerspectiveCamera, Scene, ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createVineRig, buildSupportLines } from '../geo/buildVine.js';
import { createReference, RING_TOP } from './reference.js';

// Strictly one vine colour per mood; everything else is light and backdrop.
export const MOODS = {
  blush: {
    // Frosted sakura resin: bright and soft, with a powdery sheen. The bounce
    // is rose, so the crevices between petals fall to pink rather than gray.
    vine: '#f3bdcc', roughness: 0.7, sheen: [0.45, 0.72, '#fff2f6'], backdrop: '#fbfaf9', env: 0.3, exposure: 1.06, tone: NeutralToneMapping,
    key: ['#fffaf6', 1.7], sky: '#fff6f8', bounce: '#f5b3c6', fill: 1.5, rim: ['#fff0f4', 0.5],
    floor: 0.1, shade: '#7a3a4e', guide: ['#a8657a', 0.34],
  },
  alabaster: {
    // Crisp ivory on quiet limestone: a low fill lets the raking key and the
    // rear rim carve every petal and dimple out of the paler backdrop.
    vine: '#f2eee6', roughness: 0.85, backdrop: '#e5e0d4', env: 0.13, exposure: 1.08,
    key: ['#fff3e2', 3.1], sky: '#f1ede4', bounce: '#8d8474', fill: 0.2, rim: ['#f4f6ff', 1.2],
    floor: 0.24, guide: ['#6a7163', 0.34],
  },
  chiaroscuro: {
    // Key held ~13% under clipping so white petals keep their tonal steps.
    vine: '#efede7', roughness: 0.82, backdrop: '#141817', env: 0.16, exposure: 1,
    key: ['#fff6ea', 2.2], sky: '#4c5a56', bounce: '#0d1110', fill: 0.3, rim: ['#dbe8e4', 1.3],
    floor: 0.3, guide: ['#c6d5b1', 0.26],
  },
  charcoal: {
    vine: '#353937', roughness: 0.87, backdrop: '#f6f5ef', env: 0.36, exposure: 1,
    key: ['#ffffff', 4.4], sky: '#f6f5ef', bounce: '#a9aaa2', fill: 0.95, rim: ['#ffffff', 2.6],
    floor: 0.16, guide: ['#3c423f', 0.3],
  },
};
export const moodNames = Object.keys(MOODS);

const UP = new Vector3(0, 1, 0);
const KEY_DIR = new Vector3(-0.56, 0.76, 0.6).normalize();     // upper front-left, raking
const RIM_DIR = new Vector3(0.72, 0.34, -0.74).normalize();    // low rear-right, grazing
const SHADOW_MAP = 2048;
const FIT = 1.06;                                              // margin on the fitted bounds box (1 = corners just inside the plate)
const LIFT = 0.018;                                            // share of the plate height the vine rides above centre, airing the bottom edge
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createStudio(container) {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;                       // refreshed only when the vine changes
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none';
  canvas.setAttribute('role', 'img');
  container.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.05, 80);
  camera.position.set(0.7, 1.75, 6.8);

  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const softbox = pmrem.fromScene(room, 0.04);
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();

  // The one and only vine material.
  const material = new MeshPhysicalMaterial({ metalness: 0, clearcoat: 0, envMap: softbox.texture });

  // The AirTag and key ring shown inside the case, never part of an export.
  const reference = createReference(softbox.texture, () => invalidate(true));
  reference.group.visible = false;
  scene.add(reference.group);
  reference.loadStock().catch((error) => console.error('AirTag reference:', error));

  const key = new DirectionalLight('#ffffff', 3);
  key.castShadow = true;
  key.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  const fill = new HemisphereLight('#ffffff', '#b3ab9b', 0.55);
  const rim = new DirectionalLight('#ffffff', 1);
  scene.add(key, key.target, fill, rim, rim.target);

  const floor = new Mesh(new CircleGeometry(14, 48), new ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(floor);

  const guide = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }));
  guide.name = 'Support';
  guide.visible = false;
  scene.add(guide);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.8;
  controls.autoRotateSpeed = 1.1;                              // one calm turn in about a minute
  controls.addEventListener('start', () => { tween = null; });

  let rig = null, plan = null, mood = 'blush', supportVisible = false, referenceVisible = true, framedReference = false, lightYaw = 0;
  let dirty = true, tween = null, raf = 0, last = performance.now(), disposed = false;
  const invalidate = (shadows = false) => { dirty = true; if (shadows) renderer.shadowMap.needsUpdate = true; };

  // A case hangs in the air and is turned in the hand: its lights follow the
  // viewer around, so the steel back is lit exactly like the white front.
  const handheld = () => Boolean(plan?.support.base);
  const extent = () => {
    const { min, max } = plan.bounds;
    return reference.group.visible ? { min, max: [max[0], Math.max(max[1], RING_TOP), max[2]] } : { min, max };
  };

  function corners(pad = 0) {
    const { min, max } = extent(), out = [];
    for (let i = 0; i < 8; i++) {
      out.push(new Vector3(
        i & 1 ? max[0] + pad : min[0] - pad, i & 2 ? max[1] + pad : min[1] - pad, i & 4 ? max[2] + pad : min[2] - pad));
    }
    return out;
  }

  // Fit the key light's orthographic shadow camera around the vine (and the
  // patch of floor its shadow lands on) so every texel is spent on relief.
  function fitLights() {
    const { min, max } = extent(), lo3 = new Vector3(...min), hi3 = new Vector3(...max);
    const radius = lo3.distanceTo(hi3) / 2, c = lo3.add(hi3).multiplyScalar(0.5), floorY = plan.support.floorY;
    const keyDir = KEY_DIR.clone().applyAxisAngle(UP, lightYaw), rimDir = RIM_DIR.clone().applyAxisAngle(UP, lightYaw);
    key.position.copy(c).addScaledVector(keyDir, radius * 2.4 + 1);
    key.target.position.copy(c);
    rim.position.copy(c).addScaledVector(rimDir, radius * 2.4 + 1);
    rim.target.position.copy(c);
    const points = corners(0.06);
    if (floorY != null) {
      for (const p of points.slice()) {
        points.push(p.clone().addScaledVector(keyDir, -(Math.max(p.y, floorY) - floorY) / keyDir.y));
      }
    }
    const toLight = new Matrix4().lookAt(key.position, c, UP).invert();
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const p of points) { p.sub(key.position).applyMatrix4(toLight); lo.min(p); hi.max(p); }
    const cam = key.shadow.camera;
    cam.left = lo.x; cam.right = hi.x; cam.bottom = lo.y; cam.top = hi.y;
    cam.near = Math.max(0.05, -hi.z - 0.1); cam.far = -lo.z + 0.1;
    cam.updateProjectionMatrix();
    // Bias in texels: enough to clear acne on shallow relief, small enough
    // that the two faces of a thin petal never leak light between them.
    const texel = Math.max(hi.x - lo.x, hi.y - lo.y) / SHADOW_MAP;
    key.shadow.bias = -0.12 * texel;
    key.shadow.normalBias = 1.6 * texel;
  }

  // Keep the handheld light rig on the viewer's side.
  function followLight() {
    const yaw = handheld() ? Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) : 0;
    const turn = Math.atan2(Math.sin(yaw - lightYaw), Math.cos(yaw - lightYaw));
    if (Math.abs(turn) < 0.004) return;
    lightYaw = yaw;
    fitLights();
    invalidate(true);
  }

  function buildGuide() {
    const positions = [];
    for (const line of buildSupportLines(plan)) {
      for (let i = 0; i + 1 < line.length; i++) positions.push(...line[i], ...line[i + 1]);
    }
    guide.geometry.dispose();
    guide.geometry = new BufferGeometry();
    guide.geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    guide.visible = supportVisible && positions.length > 0;
  }

  // The armature's curated view, pulled back just enough that the whole
  // mature vine fits the current aspect ratio.
  function framing() {
    const view = plan.support.camera, target = new Vector3(...view.target);
    const dir = new Vector3(...view.position).sub(target), curated = dir.length();
    dir.normalize();
    const right = new Vector3().crossVectors(UP, dir).normalize(), up = new Vector3().crossVectors(dir, right);
    const tanV = Math.tan(view.fov * Math.PI / 360), tanH = tanV * camera.aspect;
    // Two passes: centre the box on screen at the working distance, then fit.
    let distance = curated;
    for (let pass = 0; pass < 2; pass++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const points = corners().map((p) => p.sub(target));
      for (const p of points) {
        const k = distance / Math.max(0.1, distance - p.dot(dir)), x = p.dot(right) * k, y = p.dot(up) * k;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      target.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
      distance = 0;
      for (const p of corners()) {
        p.sub(target);
        const forward = p.dot(dir);
        distance = Math.max(distance, Math.abs(p.dot(right)) / tanH + forward, Math.abs(p.dot(up)) / tanV + forward);
      }
      distance *= FIT;
    }
    // Leave a little more room below than above.
    target.addScaledVector(up, -LIFT * 2 * tanV * distance);
    return { position: target.clone().addScaledVector(dir, distance), target, fov: view.fov };
  }

  function moveCamera(position, target, duration = 0) {
    if (duration <= 0) {
      tween = null;
      camera.position.copy(position);
      controls.target.copy(target);
      controls.update();
    } else {
      tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: position.clone(), t1: target.clone(), start: performance.now(), duration };
    }
    invalidate();
  }

  function resetCamera(duration = 650) {
    if (!plan) return;
    const view = framing();
    framedReference = reference.group.visible;
    if (camera.fov !== view.fov) { camera.fov = view.fov; camera.updateProjectionMatrix(); }
    moveCamera(view.position, view.target, duration);
  }

  // Half a turn around the piece, to look at its other face.
  function flip(duration = 900) {
    if (!plan) return;
    const from = tween ? { position: tween.p1, target: tween.t1 } : { position: camera.position.clone(), target: controls.target.clone() };
    const offset = from.position.clone().sub(from.target).applyAxisAngle(UP, Math.PI), end = from.target.clone().add(offset);
    moveCamera(end, from.target, duration);
    if (tween) { tween.orbit = true; tween.p0 = from.position; tween.t0 = from.target; }
  }

  function setCamera(position, target) {
    const p = new Vector3(...position), t = target ? new Vector3(...target) : controls.target.clone();
    moveCamera(p, t, 0);
    render();
  }

  function setVine(next, growth = 1) {
    const reframe = !plan || plan.form !== next.form, first = !plan;
    if (reframe) lightYaw = 0;
    if (rig) { scene.remove(rig.group); rig.dispose(); }
    plan = next;
    rig = createVineRig(plan, material);
    scene.add(rig.group);
    rig.update(growth);
    reference.group.visible = referenceVisible && handheld();
    fitLights();
    buildGuide();
    const floorY = plan.support.floorY, radius = plan.bounds.radius;
    floor.visible = floorY != null;
    if (floor.visible) floor.position.y = floorY - 0.002;
    controls.minDistance = radius * 0.22;
    controls.maxDistance = radius * 5;
    controls.maxPolarAngle = floor.visible ? Math.PI * 0.535 : Math.PI;   // never look up through the floor
    camera.near = Math.max(0.02, radius * 0.01);
    camera.far = radius * 14 + 20;
    camera.updateProjectionMatrix();
    if (reframe) resetCamera(first ? 0 : 700);
    invalidate(true);
  }

  function setGrowth(growth) {
    if (!rig) return;
    rig.update(growth);
    invalidate(true);
  }

  function setMood(name) {
    const m = MOODS[name] ?? MOODS.blush;
    mood = MOODS[name] ? name : 'blush';
    material.color.set(m.vine);
    material.roughness = m.roughness;
    const [sheen, sheenRoughness, sheenColor] = m.sheen ?? [0, 1, '#000000'];
    material.sheen = sheen; material.sheenRoughness = sheenRoughness; material.sheenColor.set(sheenColor);
    material.envMapIntensity = m.env;
    renderer.toneMapping = m.tone ?? ACESFilmicToneMapping;             // neutral keeps the pink true
    renderer.toneMappingExposure = m.exposure;
    scene.background = new Color(m.backdrop);
    key.color.set(m.key[0]); key.intensity = m.key[1];
    fill.color.set(m.sky); fill.groundColor.set(m.bounce); fill.intensity = m.fill;
    rim.color.set(m.rim[0]); rim.intensity = m.rim[1];
    floor.material.opacity = m.floor; floor.material.color.set(m.shade ?? '#000000');
    guide.material.color.set(m.guide[0]); guide.material.opacity = m.guide[1];
    invalidate();
  }

  function setSupportVisible(visible) {
    supportVisible = Boolean(visible);
    guide.visible = supportVisible && (guide.geometry.attributes.position?.count ?? 0) > 0;
    invalidate();
  }

  function setReferenceVisible(visible) {
    referenceVisible = Boolean(visible);
    const shown = referenceVisible && handheld();
    if (shown === reference.group.visible) return;
    reference.group.visible = shown;
    if (plan) fitLights();
    if (shown && !framedReference) resetCamera();                  // the key ring would stick out of this view
    invalidate(true);
  }

  function setTurntable(on) {
    controls.autoRotate = Boolean(on);
    invalidate();
  }

  function resize() {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  }

  function render() {
    if (plan) followLight();
    renderer.render(scene, camera);
    dirty = false;
  }

  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.duration), e = ease(k);
      controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.orbit) camera.position.copy(tween.p0).sub(tween.t0).applyAxisAngle(UP, Math.PI * e).add(tween.t0);
      else camera.position.lerpVectors(tween.p0, tween.p1, e);
      if (k >= 1) tween = null;
      dirty = true;
    }
    const moved = controls.update(dt);
    followLight();
    if (moved || dirty) render();
  }

  function getStats() {
    const base = rig ? rig.getStats() : { growth: 0, stems: 0, blossoms: 0, triangles: 0, vertices: 0 };
    return {
      ...base, mood, form: plan?.form ?? null, seed: plan?.seed ?? null,
      drawCalls: renderer.info.render.calls,
      camera: { position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov },
    };
  }

  // The visible growth stage as world-space mesh parts for the exporters.
  const snapshot = () => (rig ? rig.snapshot() : []);
  const getSize = () => (rig ? rig.getSize() : null);
  // Linear base colour + roughness of the single material (glTF convention).
  const getMaterial = () => ({ color: [material.color.r, material.color.g, material.color.b, 1], roughness: material.roughness });
  // A PNG data URL of the plate exactly as lit.
  const capture = () => { render(); return canvas.toDataURL('image/png'); };

  const observer = new ResizeObserver(resize);
  observer.observe(container);

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    controls.dispose();
    if (rig) { scene.remove(rig.group); rig.dispose(); rig = null; }
    reference.dispose();
    floor.geometry.dispose(); floor.material.dispose();
    guide.geometry.dispose(); guide.material.dispose();
    material.dispose();
    softbox.dispose();
    renderer.dispose();
    canvas.remove();
  }

  setMood(mood);
  resize();
  raf = requestAnimationFrame(frame);

  return {
    canvas, setVine, setGrowth, setMood, setSupportVisible, setReferenceVisible, importReference: reference.importFile, setTurntable, resetCamera, flip, setCamera,
    getStats, getSize, getMaterial, snapshot, capture, resize, dispose,
  };
}
