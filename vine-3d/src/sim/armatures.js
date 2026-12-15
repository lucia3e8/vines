// Curated 3D supports. Each armature is a handful of widely spaced control
// points per gesture; grow3d smooths them into stems. Y-up, +Z to the viewer.
//
// createArmature(form, rand) -> {
//   form,
//   leaders: [{ id, controls, start, end, weight }],
//   forks:   [{ id, parent, near, waypoints, end, pendant, fullness, spacing }],
//   outwardDir(p)       unit vector into open air / toward the light at p,
//   supportDistance(p)  signed distance to the solid support (Infinity if none),
//   floorY, organScale, stemScale, gap, branching, camera, guideGeometry }
import { TAU, clamp, lerp, smoothstep, normalize, mulberry32 } from './math3d.js';

const ring = (y, r, n = 48) => ({
  closed: true,
  points: Array.from({ length: n }, (_, i) => [r * Math.cos(TAU * i / n), y, r * Math.sin(TAU * i / n)]),
});

function column(rand) {
  const R = 0.58, H = 3.2, ride = R + 0.05;
  const between = (a, b) => lerp(a, b, rand());
  // Controls sit slightly outside the riding radius so the smoothed B-spline,
  // which cuts inside its control polygon, still clears the column.
  const helix = (phi0, turns, top, n) => {
    const p1 = rand() * TAU, p2 = rand() * TAU, cut = (2 + Math.cos(TAU * turns / n)) / 3;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, env = Math.sin(Math.PI * t);
      const phi = phi0 + TAU * turns * t + 0.2 * env * Math.sin(TAU * 1.3 * t + p1);
      const r = (ride + 0.03 * env * (1 + Math.sin(TAU * 2.1 * t + p2))) / cut;
      return [r * Math.cos(phi), top * t ** 0.94, r * Math.sin(phi)];
    });
  };
  const phi0 = Math.PI / 2 + between(0.5, 0.9), turns = between(1.6, 1.9);
  const a = helix(phi0, turns, 3.1, 22);
  const b = helix(phi0 + Math.PI, between(1.6, 1.9), between(3.0, 3.1), 22);
  const basalTop = 0.55 * H;
  const c = helix(phi0 + Math.PI / 2, turns * basalTop / 3.1 * between(0.95, 1.05), basalTop, 12);
  // A curtain leaves the leader near height y, arches out and hangs.
  const curtain = (id, parent, controls, y, end) => {
    const near = controls.reduce((best, p) => (Math.abs(p[1] - y) < Math.abs(best[1] - y) ? p : best));
    const o = normalize([near[0], 0, near[2]]), tg = [-o[2], 0, o[0]], k = between(0.85, 1.15);
    const way = (out, along, up) => [
      near[0] + k * (o[0] * out + tg[0] * along), near[1] + k * up, near[2] + k * (o[2] * out + tg[2] * along)];
    return {
      id, parent, near, end, pendant: true, fullness: 1.15, spacing: 0.75,
      waypoints: [way(0.2, 0.12, 0.16), way(0.4, 0.22, 0.1), way(0.52, 0.28, -0.2), way(0.56, 0.3, -0.62), way(0.52, 0.27, -1.05)],
    };
  };
  return {
    leaders: [
      { id: 'L0', controls: a, start: 0, end: 0.79, weight: 1 },
      { id: 'L1', controls: b, start: 0.055, end: 0.79, weight: 1 },
      { id: 'L2', controls: c, start: 0.09, end: 0.62, weight: 0.8 },
    ],
    forks: [
      curtain('F0', 'L0', a, between(2.2, 2.35), 0.9),
      curtain('F1', 'L1', b, between(2.45, 2.6), 0.95),
    ],
    outwardDir: (p) => {
      const h = Math.hypot(p[0], p[2]);
      return h < 1e-6 ? [0, 0, 1] : normalize([p[0] / h, 0.12, p[2] / h]);
    },
    supportDistance: (p) => Math.hypot(p[0], p[2]) - R,
    floorY: 0, organScale: 1, stemScale: 1, gap: 0.022,
    branching: { first: [0.25, 0.55], step: [0.75, 1.15], length: [0.45, 0.8], pace: 0.25, tail: 0.2, twigs: true },
    camera: { position: [2.7, 2.2, 5.7], target: [0, 1.55, 0], fov: 32 },
    guideGeometry: {
      kind: 'column', radius: R, height: H,
      curves: [
        ...[0, 0.8, 1.6, 2.4, 3.2].map((y) => ring(y, R)),
        ...Array.from({ length: 6 }, (_, i) => {
          const x = R * Math.cos(TAU * i / 6), z = R * Math.sin(TAU * i / 6);
          return { closed: false, points: [[x, 0, z], [x, H, z]] };
        }),
      ],
    },
  };
}

function arch(rand) {
  const between = (a, b) => lerp(a, b, rand());
  const jitter = (p, k = 0.03) => [p[0] + between(-k, k), p[1] + between(0, k), p[2] + between(-k, k)];
  // Steep legs rising into a round vault; s runs from the left base to the right.
  const rib = (s, z = 0) => [-1.55 * Math.cos(Math.PI * s), 2.7 * Math.sin(Math.PI * s) ** 0.62, z];
  const climb = (s0, s1, n, amp) => {
    const phase = rand() * TAU;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return rib(lerp(s0, s1, t), amp * Math.sin(TAU * 1.4 * t + phase) * smoothstep(0, 0.18, t));
    });
  };
  const left = climb(0, 0.6, 11, 0.3), right = climb(1, 0.7, 9, -0.28);
  const runner = (pts) => [pts[0], ...pts.slice(1).map((p) => jitter(p))];
  const span = (z) => ({ closed: false, points: Array.from({ length: 41 }, (_, i) => rib(i / 40, z)) });
  return {
    leaders: [
      { id: 'L0', controls: left, start: 0, end: 0.79, weight: 1 },
      { id: 'L1', controls: runner([[-1.55, 0, 0], [-1.42, 0.08, 0.16], [-1.1, 0.1, 0.34], [-0.7, 0.09, 0.2], [-0.3, 0.11, 0.36], [0.08, 0.09, 0.22]]), start: 0.055, end: 0.7, weight: 0.85 },
      { id: 'L2', controls: right, start: 0.09, end: 0.79, weight: 1, spacing: 1.2 },
      { id: 'L3', controls: runner([[1.55, 0, 0], [1.4, 0.08, -0.14], [1.1, 0.1, -0.3], [0.75, 0.09, -0.12], [0.45, 0.1, -0.28]]), start: 0.135, end: 0.7, weight: 0.85 },
    ],
    // Sheltered canopy under the upper-left shoulder with two hanging curtains;
    // the right leader stops short, leaving a breathing gap at the upper right.
    forks: [
      { id: 'F0', parent: 'L0', near: rib(0.2), end: 0.82, pendant: false, fullness: 1.22, spacing: 0.72,
        waypoints: [[-1.02, 2.02, 0.22], [-0.78, 2.2, 0.34], [-0.5, 2.3, 0.26], [-0.2, 2.32, 0.36], [0.08, 2.26, 0.3]].map((p) => jitter(p)) },
      { id: 'F1', parent: 'F0', near: [-0.8, 2.2, 0.34], end: 0.91, pendant: true, fullness: 1.25, spacing: 0.62,
        waypoints: [[-0.72, 2.05, 0.42], [-0.68, 1.8, 0.45], [-0.7, 1.5, 0.4], [-0.66, 1.22, 0.44]].map((p) => jitter(p)) },
      { id: 'F2', parent: 'F0', near: [-0.25, 2.32, 0.34], end: 0.96, pendant: true, fullness: 1.08, spacing: 0.95,
        waypoints: [[-0.18, 2.15, 0.42], [-0.14, 1.9, 0.38], [-0.17, 1.62, 0.43], [-0.12, 1.42, 0.4]].map((p) => jitter(p)) },
    ],
    // Away from the vault's interior, skyward near the ground, biased to the viewer.
    outwardDir: (p) => {
      const rx = p[0], ry = p[1] - 1.2, h = Math.hypot(rx, ry) || 1, lift = smoothstep(0.5, 0, p[1]);
      return normalize([rx / h * (1 - lift), ry / h * (1 - lift) + lift, 0.25 + 0.6 * clamp(p[2] / 0.3, -1, 1)], [0, 1, 0]);
    },
    supportDistance: () => Infinity,
    floorY: 0, organScale: 1, stemScale: 1, gap: 0.022,
    // legs: the lower-mid stretch of the uprights, where laterals may sit closer.
    branching: { first: [0.2, 0.45], step: [0.5, 0.8], length: [0.4, 0.72], pace: 0.25, tail: 0.2, twigs: true, legs: { y: [0.3, 1.9], step: 0.62 } },
    camera: { position: [0.7, 1.75, 6.8], target: [0, 1.35, 0], fov: 32 },
    guideGeometry: {
      kind: 'arch', span: 3.1, height: 2.7, depth: 0.4,
      curves: [
        span(-0.2), span(0.2),
        ...Array.from({ length: 11 }, (_, i) => ({ closed: false, points: [rib(i / 10, -0.2), rib(i / 10, 0.2)] })),
      ],
    },
  };
}

function sprig(rand) {
  const between = (a, b) => lerp(a, b, rand());
  const controls = [[-0.6, -0.5, -0.2], [-0.4, -0.36, -0.06], [-0.2, -0.08, 0.1], [0.06, 0.04, 0.04], [0.26, 0.26, 0.1], [0.52, 0.46, 0.24]]
    .map((p, i) => (i === 0 ? p : [p[0] + between(-0.03, 0.03), p[1] + between(-0.03, 0.03), p[2] + between(-0.03, 0.03)]));
  const light = normalize([0.1, 0.75, 0.65]);
  const base = controls[0];
  return {
    leaders: [{ id: 'L0', controls, start: 0, end: 0.73, weight: 0.8 }],
    forks: [],
    outwardDir: () => light,
    supportDistance: () => Infinity,
    floorY: null, organScale: 1.15, stemScale: 0.8, gap: 0.016,
    branching: { first: [0.28, 0.38], step: [0.3, 0.38], length: [0.3, 0.42], pace: 0.4, tail: 0.14, twigs: false, max: 4 },
    camera: { position: [0.45, 0.3, 3.1], target: [0, 0, 0.05], fov: 30 },
    // A delicate specimen pin and ring at the cut end.
    guideGeometry: {
      kind: 'pin',
      curves: [
        { closed: true, points: ring(base[1], 0.06, 24).points.map((p) => [p[0] + base[0], p[1], p[2] + base[2]]) },
        { closed: false, points: [[base[0], base[1] - 0.16, base[2]], [base[0], base[1] + 0.02, base[2]]] },
      ],
    },
  };
}

const FORMS = { column, arch, sprig };
export const formNames = Object.keys(FORMS);

export function createArmature(form, rand = mulberry32(1)) {
  const build = FORMS[form];
  if (!build) throw new Error(`Unknown form "${form}" (expected ${formNames.join(', ')})`);
  return { form, ...build(rand) };
}
