// Curated 3D supports. Each armature is a handful of control points per
// gesture; grow3d smooths them into vines. Y-up, +Z to the viewer.
//
// createArmature(form, rand) -> {
//   form,
//   leaders: [{ id, controls, start, end, weight, grounded, bare }],
//   outwardDir(p)       unit vector into open air at p: where blossoms face,
//   supportDistance(p)  signed distance to the solid support (Infinity if none),
//   floorY, stemRadius, blossoms (how many the packer aims for),
//   trimSkirt (optional: blossoms near the floor may not tip up to fit),
//   branching (null: no side shoots), camera, guideGeometry,
//   and for forms built around a real object:
//   tiers      blossom sizes of its own,
//   base       name of the solid the vines root in, and extent, its bounds,
//   keepOut    { wood, bloom }: distance fields that must stay positive,
//   pockets    [{ p, r }] spots along the vines that no blossom may cover,
//   facing     where blossoms look, if not simply outward,
//   favor      (p, tier) -> how much a tier likes to sit at p }
import { TAU, clamp, lerp, smoothstep, normalize, sub, dot, madd, mulberry32 } from './math3d.js';
import { CRADLE, EYELET, KEEP_CLEAR, TAG, TUBE, boreRadius, caseDistance, caseOutward, corridorDistance, onCradle, tagDistance } from './airtag.js';

const { PI, sin, cos, abs, sign, pow, min, max, hypot } = Math;
const arc = (n, at, closed = true) => ({ closed, points: Array.from({ length: n }, (_, i) => at(i / (closed ? n : n - 1))) });

// Nearest point on a polyline, for forms whose "outside" is all around a rail.
function nearestOn(rail, p) {
  let best = rail[0], least = Infinity;
  for (let i = 0; i + 1 < rail.length; i++) {
    const a = rail[i], ab = sub(rail[i + 1], a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1)), q = madd(a, ab, t);
    const d = hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (d < least) { least = d; best = q; }
  }
  return best;
}

// Floral cushion: four vines wind around a rounded horizontal pillow, two of
// each hand. Strands of opposite hand share one surface, so they graft wherever
// they cross and the whole cuff is a single lattice. The underside lies flat.
function wrap(rand) {
  const a = 0.76, b = 0.54, c = 0.26, yc = 0.545, P = 3.2, Q = 2.5, stem = 0.05;
  const between = (u, v) => lerp(u, v, rand());
  const spow = (v, e) => sign(v) * pow(abs(v), e);
  // Meridian from the middle to the end cap, resampled by arc length, so the
  // winding stays even where the pillow rounds over: m -> [x, section scale].
  const N = 160, table = [[0, 0, 1]];
  for (let i = 1; i <= N; i++) {
    const t = PI / 2 * i / N, x = a * pow(sin(t), 2 / P), s = pow(max(0, cos(t)), 2 / P), q = table[i - 1];
    table.push([q[0] + hypot(x - q[1], 0.45 * (s - q[2])), x, s]);
  }
  const meridian = (m) => {
    const d = abs(m);
    let i = 1;
    while (i < N && table[i][0] < d) i++;
    const [m0, x0, s0] = table[i - 1], [m1, x1, s1] = table[i], f = clamp((d - m0) / (m1 - m0 || 1));
    return [sign(m) * lerp(x0, x1, f), lerp(s0, s1, f)];
  };
  const at = (m, psi, off = 0) => {
    const [x, s] = meridian(m), k = 1 + off / 0.45;
    return [x * k, max(0.55 * stem, yc + b * s * k * spow(sin(psi), 2 / Q)), c * s * k * spow(cos(psi), 2 / Q)];
  };
  // A strand starts on a flat foot at a lower corner, climbs, and winds to the
  // far cap. K is tuned so the two strands of one hand interleave evenly.
  const m0 = -0.52, psi0 = -0.5, K = (4 * PI + 2 * abs(psi0)) / (2 * abs(m0)), far = table.find((q) => q[2] < 0.34)[0];
  const strand = (mx, mz, over) => {
    const n = 74, p1 = rand() * TAU, p2 = rand() * TAU, path = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n, env = sin(PI * t), m = lerp(m0, far, t);
      path.push(at(m + 0.022 * env * sin(TAU * 1.7 * t + p1), psi0 + K * (m - m0) + 0.09 * env * sin(TAU * 2.3 * t + p2), over * 0.012 * sin(K * (m - m0) * 2)));
    }
    const foot = at(m0, psi0);
    return [[foot[0], 0, foot[2]], [foot[0], 0.08, foot[2]], [foot[0], 0.16, foot[2]], ...path].map(([x, y, z]) => [mx * x, y, mz * z]);
  };
  // Degree-one implicit of the pillow: 1 on its surface.
  const gauge = (p) => {
    const section = pow(pow(abs(p[1] - yc) / b, Q) + pow(abs(p[2]) / c, Q), 1 / Q);
    return pow(pow(abs(p[0]) / a, P) + pow(section, P), 1 / P);
  };
  const gradient = (p) => [0, 1, 2].map((k) => {
    const u = [...p], v = [...p];
    u[k] += 1e-4; v[k] -= 1e-4;
    return (gauge(u) - gauge(v)) / 2e-4;
  });
  const start = () => between(0, 0.04);
  return {
    leaders: [
      { id: 'L0', controls: strand(1, 1, 1), start: 0, end: 0.74, weight: 1, grounded: true },
      { id: 'L1', controls: strand(-1, -1, 1), start: start(), end: 0.75, weight: 1, grounded: true },
      { id: 'L2', controls: strand(-1, 1, -1), start: start(), end: 0.76, weight: 0.94, grounded: true },
      { id: 'L3', controls: strand(1, -1, -1), start: start(), end: 0.77, weight: 0.94, grounded: true },
    ],
    // Never face the plate: low blossoms lift toward the light instead.
    outwardDir: (p) => {
      const g = normalize(gradient(p), [0, 1, 0]), low = smoothstep(0.42, 0.04, p[1]);
      return normalize([g[0], max(g[1], -0.25 * (1 - low)) + 0.3 * low, g[2]], [0, 1, 0]);
    },
    supportDistance: (p) => (gauge(p) - 0.8) / max(1e-6, hypot(...gradient(p))),
    floorY: 0, stemRadius: stem, blossoms: 190,
    branching: { first: [0.5, 0.9], step: [0.9, 1.3], length: [0.14, 0.22], reach: 0.35, tail: 0.3 },
    camera: { position: [0.55, 1.95, 4.4], target: [0, 0.66, 0], fov: 30 },
    guideGeometry: {
      kind: 'wrap', width: 2 * a, height: 2 * b, depth: 2 * c,
      curves: [
        ...[-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].map((k) => arc(48, (t) => at(k * table[N][0] * 0.94, TAU * t))),
        ...Array.from({ length: 8 }, (_, i) => arc(41, (t) => at((2 * t - 1) * table[N][0] * 0.97, TAU * (i + 0.5) / 8), false)),
      ],
    },
  };
}

// Compact pillar: two pairs of counter-wound vines graft at every crossing and
// draw together into a rounded crown.
function column(rand) {
  const R = 0.3, H = 1.82, between = (a, b) => lerp(a, b, rand());
  const dome = 0.42;                                           // height over which the crown rounds in
  const waist = (y) => { const t = clamp((y - (H - dome)) / dome); return pow(max(0, 1 - t ** 2.4), 1 / 2.4); };
  const turns = between(2.05, 2.25), spin = rand() * TAU;
  // The feet stand tucked in under the lowest blossoms; the vines ease out above.
  const FOOT = 0.62, tuck = (y) => lerp(FOOT, 1, smoothstep(0.08, 0.42, y));
  const strand = (i, hand) => {
    const n = 40, phi0 = spin + TAU * i / 4, p1 = rand() * TAU, top = H - between(0.02, 0.05), path = [];
    for (let k = 3; k <= n; k++) {
      const t = k / n, y = lerp(0, top, t), env = sin(PI * t);
      const phi = phi0 + hand * (TAU * turns * smoothstep(0, 0.12, t) * t + 0.08 * env * sin(TAU * 1.6 * t + p1));
      const r = (R + hand * 0.01 * sin(2 * TAU * turns * t)) * max(0.2, waist(y)) * 1.015 * tuck(y);
      path.push([r * cos(phi), y, r * sin(phi)]);
    }
    const x = FOOT * R * cos(phi0), z = FOOT * R * sin(phi0);
    return [[x, 0, z], [x, 0.06, z], [x, 0.11, z], ...path];
  };
  return {
    leaders: [0, 1, 2, 3].map((i) => ({
      id: `L${i}`, controls: strand(i, i % 2 ? -1 : 1), start: 0.025 * i, end: 0.74 + 0.01 * i, weight: i % 2 ? 0.94 : 1, grounded: true,
    })),
    outwardDir: (p) => {
      const h = hypot(p[0], p[2]), up = smoothstep(H - dome, H + 0.1, p[1]);
      return h < 1e-6 ? [0, 1, 0] : normalize([p[0] / h * (1 - 0.75 * up), 0.1 + 1.3 * up + 0.25 * smoothstep(0.35, 0.05, p[1]), p[2] / h * (1 - 0.75 * up)]);
    },
    supportDistance: (p) => hypot(p[0], p[2]) - 0.7 * R * waist(p[1]),
    floorY: 0, stemRadius: 0.052, blossoms: 172,
    trimSkirt: true,                                           // low blossoms never tip up: edge-on they jut out like fins
    branching: { first: [0.4, 0.7], step: [0.7, 1.1], length: [0.14, 0.22], reach: 0.35, tail: 0.3 },
    camera: { position: [1.5, 1.7, 4.3], target: [0, 1.0, 0], fov: 32 },
    guideGeometry: {
      kind: 'column', radius: R, height: H,
      curves: [
        ...[0, 0.25, 0.5, 0.75, 0.92].map((k) => arc(48, (t) => [R * waist(H * k) * cos(TAU * t), H * k, R * waist(H * k) * sin(TAU * t)])),
        ...Array.from({ length: 6 }, (_, i) => arc(33, (t) => [R * waist(H * t) * cos(TAU * i / 6), H * t, R * waist(H * t) * sin(TAU * i / 6)], false)),
      ],
    },
  };
}

// Crowned arch: each leg is a pair of twined vines on spreading feet, and the
// two legs run past each other across the crown, so they fuse into one loop.
function arch(rand) {
  const half = 0.9, rise = 1.58;
  const rib = (s, z = 0) => [-half * cos(PI * s), rise * max(0, sin(PI * s)) ** 0.62, z];
  const p1 = rand() * TAU, sway = (s) => 0.07 * sin(TAU * 1.2 * s + p1) * smoothstep(0.05, 0.3, s) * smoothstep(0.95, 0.7, s);
  // Past the crown, right of center, the strands wind a little closer than
  // their combined radii.
  const join = { s: 0.6, half: 0.1 }, twist = (rand() < 0.5 ? -1 : 1) * 4.2;
  const strand = (from, to, phase) => {
    const n = Math.ceil(26 * abs(to - from)), path = [];
    const base = rib(from), foot = [base[0], 0, 0.1 * cos(phase)];
    for (let i = 1; i <= n; i++) {
      const s = lerp(from, to, i / n), end = min(s, 1 - s);
      const p = rib(s, sway(s)), a = phase + TAU * twist * (s - from) * smoothstep(0, 0.14, end);
      const off = lerp(0.1, lerp(0.05, 0.03, smoothstep(join.half + 0.12, join.half, abs(s - join.s))), smoothstep(0.01, 0.13, end));
      const q = rib(clamp(s + 0.01)), o = rib(clamp(s - 0.01)), n2 = normalize([o[1] - q[1], q[0] - o[0], 0]);
      path.push([p[0] + off * sin(a) * n2[0], p[1] + off * sin(a) * n2[1], p[2] + off * cos(a)]);
    }
    return [foot, [foot[0], 0.07, foot[2]], [foot[0], 0.14, foot[2]], ...path.filter((p) => p[1] > 0.2)];
  };
  const rail = Array.from({ length: 61 }, (_, i) => rib(i / 60, sway(i / 60)));
  const span = (z) => arc(41, (t) => rib(t, z), false);
  return {
    leaders: [
      { id: 'L0', controls: strand(0, join.s + join.half, 0), start: 0, end: 0.74, weight: 1, grounded: true },
      { id: 'L1', controls: strand(0, join.s - 0.4 * join.half, PI), start: 0.04, end: 0.74, weight: 0.9, grounded: true },
      { id: 'L2', controls: strand(1, join.s - join.half, PI), start: 0.08, end: 0.75, weight: 1, grounded: true },
      { id: 'L3', controls: strand(1, join.s + 0.4 * join.half, 0), start: 0.1, end: 0.75, weight: 0.9, grounded: true },
    ],
    outwardDir: (p) => {
      const q = nearestOn(rail, p), r = normalize(sub(p, q), [0, 0, 1]), low = smoothstep(0.3, 0.04, p[1]);
      return normalize([r[0], r[1] + 0.4 * low, r[2]], [0, 1, 0]);
    },
    supportDistance: () => Infinity,
    floorY: 0, stemRadius: 0.07, blossoms: 168,
    branching: { first: [0.4, 0.6], step: [0.55, 0.85], length: [0.13, 0.22], reach: 0.8, tail: 0.2 },
    camera: { position: [0.6, 1.35, 4.8], target: [0, 0.9, 0], fov: 32 },
    guideGeometry: {
      kind: 'arch', span: 2 * half, height: rise, depth: 0.3,
      curves: [span(-0.15), span(0.15), ...Array.from({ length: 11 }, (_, i) => ({ closed: false, points: [rib(i / 10, -0.15), rib(i / 10, 0.15)] }))],
    },
  };
}

// Hand-sized cutting: one arching shoot with a few stubby side branches.
function sprig(rand) {
  const between = (a, b) => lerp(a, b, rand());
  const controls = [[-0.72, -0.62, -0.1], [-0.54, -0.42, -0.05], [-0.3, -0.16, 0.04], [0.0, 0.05, 0.04], [0.28, 0.2, 0.06], [0.52, 0.34, 0.1]]
    .map((p, i) => (i === 0 ? p : [p[0] + between(-0.03, 0.03), p[1] + between(-0.03, 0.03), p[2] + between(-0.03, 0.03)]));
  const base = controls[0];
  return {
    leaders: [{ id: 'L0', controls, start: 0, end: 0.66, weight: 1, bare: 0.24 }],
    outwardDir: (p) => {
      const r = normalize(sub(p, nearestOn(controls, p)), [0, 0, 1]);
      return normalize([r[0] + 0.05, r[1] + 0.15, r[2] + 0.2], [0, 0, 1]);
    },
    supportDistance: () => Infinity,
    floorY: null, stemRadius: 0.055, blossoms: 54,
    branching: { first: [0.5, 0.58], step: [0.2, 0.27], length: [0.26, 0.38], reach: 0.8, tail: 0.14 },
    camera: { position: [0.35, 0.5, 3.4], target: [0, 0, 0.05], fov: 30 },
    // A delicate specimen pin and ring at the cut end.
    guideGeometry: {
      kind: 'pin',
      curves: [
        arc(24, (t) => [base[0] + 0.09 * cos(TAU * t), base[1], base[2] + 0.09 * sin(TAU * t)]),
        { closed: false, points: [[base[0], base[1] - 0.18, base[2]], [base[0], base[1] + 0.02, base[2]]] },
      ],
    },
  };
}

// Blossoms for a 31.9 mm AirTag, in units of 10 mm, sized for powder-bed 88A
// TPU. `heft` thickens the small ones a little; `minThick` is the printable
// floor under every petal tip, whatever the size; `taper: 0` keeps a stalk at
// its full width right into the receptacle.
const PRINTABLE = { minThick: 0.095, taper: 0 };
const AIRTAG_TIERS = [
  { name: 'hero', share: 0.14, radius: [0.55, 0.68], lift: [0.08, 0.15], stalk: 0.11, tilt: 0.55, delay: 0.01, open: 0.2, heft: 1 },
  { name: 'mid', share: 0.3, radius: [0.4, 0.51], lift: [0.06, 0.14], stalk: 0.102, tilt: 0.8, delay: 0.02, open: 0.16, heft: 1.1 },
  { name: 'small', share: 0.34, radius: [0.31, 0.38], lift: [0.05, 0.12], stalk: 0.1, tilt: 1, delay: 0.035, open: 0.13, heft: 1.25 },
  { name: 'baby', share: 0.22, radius: [0.25, 0.3], lift: [0.04, 0.1], stalk: 0.1, tilt: 1, delay: 0.05, open: 0.1, heft: 1.45 },
].map((tier) => ({ ...tier, ...PRINTABLE }));
// Behind the case the vines keep to the outer flank of the bezel, off the lip
// that has to stretch: their weave over the rim levels off at this angle.
const REAR_FLANK = 44;
const flank = (psi) => (psi < 0 ? -REAR_FLANK * Math.tanh(-psi / REAR_FLANK) : psi);

// AirTag case: four vines root in the cradle at 6-7 o'clock. Two weave up the
// left flank, crossing between the front and back shoulders; one lighter vine
// snakes up the right with a short companion behind it. They end in an embrace
// of the keychain eyelet, always clear of its bore.
function airtag(rand) {
  const between = (a, b) => lerp(a, b, rand()), RAD = PI / 180, stem = 0.155;
  // from / to: clock travel in degrees (90 = 12 o'clock, 270 = 6 o'clock);
  // lean + swing * sin: the weave over the rim; hug: directions around the
  // eyelet along which the tip comes to rest.
  const strand = ({ from, to, lean, swing, waves, phase, hug = [], depth = 0 }) => {
    const n = 30, path = [], wobble = rand() * TAU;
    for (let i = 0; i <= n; i++) {
      const t = i / n, calm = smoothstep(0, 0.12, t) * (hug.length ? smoothstep(1, 0.86, t) : 1);
      const psi = lean + (swing * sin(TAU * waves * t + phase) + 4 * sin(TAU * 2.6 * t + wobble)) * calm;
      // Vines ride in the cradle's skin and lift a little where they cross.
      const h = lerp(-0.07, 0.055 + 0.03 * cos(TAU * waves * t * 2 + phase), smoothstep(0, 0.1, t));
      path.push(onCradle(lerp(from, to, t) * RAD, flank(psi) * RAD, h));
    }
    const rho = EYELET.outer + 0.055;
    for (const a of hug) path.push([rho * cos(a * RAD), EYELET.y + rho * sin(a * RAD), depth]);
    return path;
  };
  const p = between(-0.25, 0.25), q = between(-0.3, 0.3);
  const leaders = [
    { id: 'L0', controls: strand({ from: 258, to: 121, lean: 14, swing: 52, waves: 1.5, phase: p, hug: [206, 188, 168, 150], depth: 0.12 }), start: 0, end: 0.72, weight: 1 },
    { id: 'L1', controls: strand({ from: 247, to: 119, lean: -4, swing: 56, waves: 1.5, phase: PI + p, hug: [204, 190], depth: -0.16 }), start: 0.02, end: 0.7, weight: 0.98 },
    { id: 'L2', controls: strand({ from: 268, to: 418, lean: 10, swing: 58, waves: 1.45, phase: 0.4 + q, hug: [-25, -8, 10], depth: 0.1 }), start: 0.05, end: 0.74, weight: 0.95 },
    { id: 'L3', controls: strand({ from: 262, to: 372, lean: -24, swing: 40, waves: 1.05, phase: PI + q }), start: 0.08, end: 0.62, weight: 0.94 },
  ].map((L) => ({ ...L, taper: 0.03, rooted: 0.3 }));
  // Breathing pockets: a few spots on every vine stay bare.
  const pockets = leaders.flatMap(({ controls }, v) => {
    const at = v < 2 ? [0.3 + 0.3 * v, 0.62 + 0.2 * v] : v === 2 ? [0.18, 0.42, 0.66] : [0.4, 0.8];
    return at.map((t) => ({ p: controls[Math.round(clamp(t + between(-0.04, 0.04)) * 30)], r: v < 2 ? 0.1 : 0.14 }));
  });
  const ringOf = (psi) => arc(64, (t) => onCradle(TAU * t, psi));
  return {
    leaders, pockets,
    outwardDir: caseOutward, supportDistance: caseDistance,
    // Off the very edge, blooms open toward the nearer face of the case.
    facing: (p) => { const d = caseOutward(p); return normalize([d[0], d[1], d[2] + 1.1 * Math.tanh(p[2] / 0.16)]); },
    floorY: null, stemRadius: stem, blossoms: 50, tiers: AIRTAG_TIERS, branching: null,
    base: 'cradle',
    extent: { min: [-(TUBE.rim + TUBE.radius), -(TUBE.rim + TUBE.radius), -TUBE.radius], max: [TUBE.rim + TUBE.radius, EYELET.y + EYELET.outer, TUBE.radius] },
    keepOut: {
      // Wood stays off the AirTag, the bore and the way in at the back.
      wood: [(p) => tagDistance(p) - 0.4 * CRADLE.gap, (p) => boreRadius(p) - KEEP_CLEAR, corridorDistance],
      // Blossoms also leave the round windows open and stay within a pocketable depth
      // and a pocketable width: pushed off the back, they would otherwise sprawl.
      bloom: [(p) => hypot(p[0], p[1]) - 1.05, (p) => 0.92 - abs(p[2]), (p) => EYELET.y + EYELET.outer - 0.04 - p[1], (p) => 2.52 - abs(p[0])],
    },
    // The left crescent carries the statement blooms, the right flank dainty ones;
    // the shoulders are preferred to the edge, where a bloom is seen side-on.
    favor: (p, tier) => {
      const left = smoothstep(0.5, -0.9, p[0] - 0.25 * p[1]), face = smoothstep(0.05, 0.45, abs(p[2]));
      return 0.45 * face - (tier === 'hero' ? 0.8 * smoothstep(1.5, 1, boreRadius(p)) : 0) + { hero: 0.9, mid: 0.35, small: -0.15, baby: -0.35 }[tier] * left;
    },
    camera: { position: [0.95, 1.15, 9.5], target: [0, 0.3, 0], fov: 30 },
    guideGeometry: { kind: 'airtag', radius: TAG.radius, depth: 2 * TAG.half, curves: [-75, -40, 0, 40, 75].map((a) => ringOf(a * RAD)) },
  };
}

const FORMS = { airtag, wrap, column, arch, sprig };
export const formNames = Object.keys(FORMS);

export function createArmature(form, rand = mulberry32(1)) {
  const build = FORMS[form];
  if (!build) throw new Error(`Unknown form "${form}" (expected ${formNames.join(', ')})`);
  return { form, ...build(rand) };
}
