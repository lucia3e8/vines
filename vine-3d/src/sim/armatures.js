// Curated 3D supports. Each armature is a handful of widely spaced control
// points per gesture; grow3d smooths them into stems. Y-up, +Z to the viewer.
//
// createArmature(form, rand) -> {
//   form,
//   leaders: [{ id, controls, start, end, weight, grounded }],
//   forks:   [{ id, parent, near, waypoints, end, pendant, fullness, spacing }],
//   outwardDir(p)       unit vector into open air / toward the light at p,
//   supportDistance(p)  signed distance to the solid support (Infinity if none),
//   floorY, organScale, stemScale, gap, branching, camera, guideGeometry }
import { TAU, clamp, lerp, smoothstep, normalize, mulberry32 } from './math3d.js';

const ring = (y, r, n = 48) => ({
  closed: true,
  points: Array.from({ length: n }, (_, i) => [r * Math.cos(TAU * i / n), y, r * Math.sin(TAU * i / n)]),
});

// Compact pillar: three stout leaders braided around an open core.
function column(rand) {
  const R = 0.4, H = 2.1, ride = R + 0.05;
  const between = (a, b) => lerp(a, b, rand());
  // Controls sit slightly outside the riding radius so the smoothed B-spline,
  // which cuts inside its control polygon, still clears the column.
  // The braid draws in to a rounded crown over its top quarter.
  const waist = (y) => 1 - 0.5 * smoothstep(0.74 * H, 1.02 * H, y);
  const helix = (phi0, turns, top, n) => {
    const p1 = rand() * TAU, p2 = rand() * TAU, cut = (2 + Math.cos(TAU * turns / n)) / 3;
    const path = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, env = Math.sin(Math.PI * t);
      const phi = phi0 + TAU * turns * t + 0.1 * env * Math.sin(TAU * 1.3 * t + p1);
      const r = (ride + 0.015 * env * (1 + Math.sin(TAU * 2.1 * t + p2))) / cut;
      const y = lerp(0.26, top, t), q = r * waist(y);
      return [q * Math.cos(phi), y, q * Math.sin(phi)];
    });
    // Rise straight off the build plate before starting to wind.
    const x = path[0][0] * cut * 0.98, z = path[0][2] * cut * 0.98;
    return [[x, 0, z], [x, 0.09, z], [x, 0.17, z], ...path.slice(1)];
  };
  const phi0 = Math.PI / 2 + between(0.5, 0.9), turns = between(2.0, 2.3);
  const [a, b, c] = [0, 1, 2].map((i) => helix(phi0 + TAU * i / 3, turns + between(-0.04, 0.04), between(1.9, 2.0), 24));
  // A shoulder cluster leaves its leader near height y and arches over, short
  // and sturdy, close to the pillar.
  const shoulder = (id, parent, controls, y, end) => {
    const near = controls.reduce((best, p) => (Math.abs(p[1] - y) < Math.abs(best[1] - y) ? p : best));
    const o = normalize([near[0], 0, near[2]]), tg = [-o[2], 0, o[0]], k = between(0.9, 1.1);
    const way = (out, along, up) => [
      near[0] + k * (o[0] * out + tg[0] * along), near[1] + k * up, near[2] + k * (o[2] * out + tg[2] * along)];
    return {
      id, parent, near, end, pendant: true, fullness: 1, spacing: 0.9,
      waypoints: [way(0.08, 0.1, 0.08), way(0.17, 0.18, 0.07), way(0.21, 0.23, -0.07), way(0.2, 0.25, -0.26)],
    };
  };
  return {
    leaders: [
      { id: 'L0', controls: a, start: 0, end: 0.79, weight: 1, grounded: true },
      { id: 'L1', controls: b, start: 0.04, end: 0.79, weight: 1, grounded: true },
      { id: 'L2', controls: c, start: 0.08, end: 0.79, weight: 0.92, grounded: true },
    ],
    forks: [
      shoulder('F0', 'L0', a, between(1.4, 1.5), 0.88),
      shoulder('F1', 'L1', b, between(1.6, 1.7), 0.92),
    ],
    outwardDir: (p) => {
      const h = Math.hypot(p[0], p[2]);
      return h < 1e-6 ? [0, 0, 1] : normalize([p[0] / h, 0.12 + 1.1 * smoothstep(0.8 * H, H, p[1]), p[2] / h]);
    },
    supportDistance: (p) => Math.hypot(p[0], p[2]) - 0.85 * R * waist(p[1]),
    floorY: 0, organScale: 1.12, stemScale: 1, gap: -0.018,
    branching: { first: [0.4, 0.7], step: [0.75, 1.1], length: [0.22, 0.32], pace: 0.3, tail: 0.25, twigs: false, reach: 0.3 },
    camera: { position: [1.8, 1.75, 4.2], target: [0, 1.05, 0], fov: 32 },
    guideGeometry: {
      kind: 'column', radius: R, height: H,
      curves: [
        ...[0, 1, 2, 3, 4].map((i) => ring(H * i / 4, R)),
        ...Array.from({ length: 6 }, (_, i) => {
          const x = R * Math.cos(TAU * i / 6), z = R * Math.sin(TAU * i / 6);
          return { closed: false, points: [[x, 0, z], [x, H, z]] };
        }),
      ],
    },
  };
}

// Compact vaulted bower on twin uprights with spreading feet.
function arch(rand) {
  const between = (a, b) => lerp(a, b, rand());
  const jitter = (p, k = 0.03) => [p[0] + between(-k, k), p[1] + between(0, k), p[2] + between(-k, k)];
  // Steep legs rising into a round vault; s runs from the left base to the right.
  const half = 0.92, rise = 1.62;                              // the foliage fills this out by a hand's breadth all round
  const rib = (s, z = 0) => [-half * Math.cos(Math.PI * s), rise * Math.sin(Math.PI * s) ** 0.62, z];
  // Past the crown, right of center, the two leaders wind around one another a
  // little closer than their combined radii, so they fuse into a single arch.
  const join = { s: 0.64, half: 0.08, offset: 0.034, turns: 0.8 };
  const climb = (s0, s1, n, amp, hand) => {
    const phase = rand() * TAU, outer = join.s - hand * (join.half + 0.1), inner = join.s - hand * 0.6 * join.half;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, s = lerp(s0, s1, t), twine = smoothstep(outer, inner, s);
      const p = rib(s, amp * Math.sin(TAU * 1.4 * t + phase) * smoothstep(0.04, 0.3, t) * (1 - twine));
      const a = TAU * join.turns * (s - join.s) / (2 * join.half), off = hand * join.offset * twine;
      const out = normalize([p[0], p[1] - 0.75, 0]);
      return [p[0] + off * Math.sin(a) * out[0], p[1] + off * Math.sin(a) * out[1], p[2] + off * Math.cos(a)];
    });
  };
  const left = climb(0, join.s + join.half, 18, 0.14, 1), right = climb(1, join.s - join.half, 14, -0.13, -1);
  const runner = (pts) => [pts[0], ...pts.slice(1).map((p) => jitter(p))];
  const span = (z) => ({ closed: false, points: Array.from({ length: 41 }, (_, i) => rib(i / 40, z)) });
  return {
    leaders: [
      { id: 'L0', controls: left, start: 0, end: 0.79, weight: 1, grounded: true, spacing: 0.85 },
      { id: 'L1', controls: runner([[-half, 0.05, 0], [-0.85, 0.05, 0.09], [-0.73, 0.05, 0.18], [-0.58, 0.05, 0.15], [-0.4, 0.06, 0.21]]), start: 0.055, end: 0.6, weight: 0.85 },
      { id: 'L2', controls: right, start: 0.09, end: 0.79, weight: 1, grounded: true, spacing: 0.85 },
      { id: 'L3', controls: runner([[half, 0.05, 0], [0.85, 0.05, 0.08], [0.75, 0.05, 0.17], [0.64, 0.05, 0.15], [0.5, 0.06, 0.2]]), start: 0.135, end: 0.6, weight: 0.85 },
    ],
    // Sheltered canopy under the upper-left shoulder with two short clusters,
    // so the left stays the fuller side of the closed arch.
    forks: [
      { id: 'F0', parent: 'L0', near: rib(0.2), end: 0.82, pendant: false, fullness: 1.05, spacing: 0.9,
        waypoints: [[-0.64, 1.25, 0.17], [-0.5, 1.32, 0.25], [-0.34, 1.36, 0.22], [-0.14, 1.35, 0.25]].map((p) => jitter(p)) },
      { id: 'F1', parent: 'F0', near: [-0.52, 1.32, 0.25], end: 0.9, pendant: true, fullness: 1.05, spacing: 0.85,
        waypoints: [[-0.48, 1.21, 0.31], [-0.46, 1.06, 0.33], [-0.46, 0.92, 0.31]].map((p) => jitter(p)) },
      { id: 'F2', parent: 'F0', near: [-0.2, 1.35, 0.25], end: 0.94, pendant: true, fullness: 1, spacing: 0.9,
        waypoints: [[-0.15, 1.24, 0.31], [-0.13, 1.12, 0.32], [-0.13, 1.0, 0.3]].map((p) => jitter(p)) },
    ],
    // Away from the vault's interior, skyward near the ground, biased to the viewer.
    outwardDir: (p) => {
      const rx = p[0], ry = p[1] - 0.75, h = Math.hypot(rx, ry) || 1, lift = smoothstep(0.34, 0, p[1]);
      return normalize([rx / h * (1 - lift), ry / h * (1 - lift) + lift, 0.4 + 0.75 * clamp(p[2] / 0.16, -1, 1)], [0, 1, 0]);
    },
    supportDistance: () => Infinity,
    floorY: 0, organScale: 1, stemScale: 1, gap: -0.018,
    // legs: the lower-mid stretch of the uprights, where laterals may sit closer.
    branching: { first: [0.3, 0.42], step: [0.28, 0.4], length: [0.22, 0.36], pace: 0.3, tail: 0.15, twigs: true, legs: { y: [0.2, 1.2], step: 0.8 } },
    camera: { position: [0.6, 1.25, 4.5], target: [0, 0.88, 0], fov: 32 },
    guideGeometry: {
      kind: 'arch', span: 2 * half, height: rise, depth: 0.36,
      curves: [
        span(-0.18), span(0.18),
        ...Array.from({ length: 11 }, (_, i) => ({ closed: false, points: [rib(i / 10, -0.18), rib(i / 10, 0.18)] })),
      ],
    },
  };
}

// Palm-sized cutting: one arching shoot bursting with short laterals.
function sprig(rand) {
  const between = (a, b) => lerp(a, b, rand());
  const controls = [[-0.44, -0.4, -0.1], [-0.31, -0.3, -0.04], [-0.16, -0.1, 0.04], [0.02, 0.02, 0.03], [0.17, 0.14, 0.06], [0.33, 0.26, 0.12]]
    .map((p, i) => (i === 0 ? p : [p[0] + between(-0.02, 0.02), p[1] + between(-0.02, 0.02), p[2] + between(-0.02, 0.02)]));
  const light = normalize([0.1, 0.75, 0.65]);
  // Lit from the upper front, but foliage turns out all around the cutting.
  const axis = normalize([0.77, 0.66, 0.22]);
  const base = controls[0];
  return {
    leaders: [{ id: 'L0', controls, start: 0, end: 0.73, weight: 1, spacing: 0.72 }],
    forks: [],
    outwardDir: (p) => {
      const k = p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
      return normalize(light.map((v, i) => v + 4 * (p[i] - k * axis[i])));
    },
    supportDistance: () => Infinity,
    floorY: null, organScale: 0.78, stemScale: 0.62, gap: -0.016,
    branching: { first: [0.17, 0.22], step: [0.16, 0.21], length: [0.26, 0.36], pace: 0.5, tail: 0.1, twigs: false, max: 4, spacing: 0.8 },
    camera: { position: [0.4, 0.35, 2.4], target: [0, 0, 0.05], fov: 30 },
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
