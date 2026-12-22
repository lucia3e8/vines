// Deterministic 3D growth: grow3d(form, seed) -> VinePlan. Vines climb an
// armature and are encrusted with one kind of five-petaled blossom in four
// sizes. Every stem and blossom carries a birth/finish time on the
// growth ∈ [0, 1] timeline; the packer reserves mature places up front.
import {
  TAU, lerp, mulberry32, add, sub, scale, madd, dot, cross, dist, normalize, weighted, rotate,
  perpendicular, bspline, resample, arcLength, makeCurve,
} from './math3d.js';
import { createArmature } from './armatures.js';
import { gradient } from './airtag.js';
import { packBlossoms, blossomSpan } from './spacing3d.js';

const UP = [0, 1, 0];
const WOODY = new Set(['leader', 'lateral']);

// share: of all blossoms; radius: mature outer radius; lift: how far the stalk
// tip stands off the vine's surface (big blossoms ride prouder); stalk: its
// radius; tilt: share of TILT it may lean; delay / open: when it sprouts after the vine passes, and how long it
// takes to unfold. Armatures may bring tiers of their own; heft thickens petals,
// minThick is a printable floor under them and taper thins the stalk (0: not at all).
export const TIERS = [
  { name: 'hero', share: 0.18, radius: [0.21, 0.28], lift: [0.09, 0.14], stalk: 0.031, tilt: 0.65, delay: 0.01, open: 0.2 },
  { name: 'mid', share: 0.34, radius: [0.13, 0.19], lift: [0.065, 0.125], stalk: 0.026, tilt: 0.85, delay: 0.02, open: 0.16 },
  { name: 'small', share: 0.3, radius: [0.085, 0.125], lift: [0.045, 0.11], stalk: 0.022, tilt: 1, delay: 0.035, open: 0.13 },
  { name: 'baby', share: 0.18, radius: [0.058, 0.082], lift: [0.035, 0.1], stalk: 0.0185, tilt: 1, delay: 0.05, open: 0.1 },
];
export const TILT = 25 * Math.PI / 180;      // organic tilt off the outward direction
export const TAPER = 0.36;                   // how much a vine thins from base to tip
const SITES = 14;                            // candidate sites per blossom dealt

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export function grow3d(form = 'airtag', seed = 1) {
  const rand = mulberry32(seed), between = (a, b) => lerp(a, b, rand());
  const arm = createArmature(form, rand);
  const solid = Number.isFinite(arm.supportDistance([0, 1, 0]));
  const stems = [];

  // ---- Vines ---------------------------------------------------------------
  const settle = (p, clear) => {
    const d = arm.supportDistance(p);
    let q = d < clear ? madd(p, arm.outwardDir(p), clear - d) : p;
    if (arm.floorY !== null && q[1] < arm.floorY + clear) q = [q[0], arm.floorY + clear, q[2]];
    return q;
  };
  function addStem(kind, pts, radius, birth, finish, extra = {}) {
    const curve = makeCurve(pts, arm.outwardDir(pts[0]), WOODY.has(kind) ? 0.03 : 0.025);
    const stem = { id: stems.length, kind, radius, birth, finish, floorY: arm.floorY, ...extra, ...curve };
    stems.push(stem);
    return stem;
  }
  const arrival = (stem, i) => lerp(stem.birth, stem.finish, stem.distances[i] / stem.len);
  const girth = (stem, i) => stem.radius * (1 - (stem.taper ?? TAPER) * (stem.distances[i] / stem.len) ** 1.3);

  // A stubby side shoot borrows its parent's direction, then fans to one side
  // and out into open air.
  function lateral(parent, i, len, side) {
    const p = parent.pts[i], T = parent.tangents[i], out = arm.outwardDir(p);
    const across = scale(normalize(cross(T, out), parent.binormals[i]), side), spread = between(0.6, 1), n = Math.ceil(len / 0.03), pts = [p];
    let q = p;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const d = normalize(weighted([T, 1 - 0.5 * t], [across, spread * (0.4 + 0.9 * t)], [out, (0.25 + 0.5 * t) * arm.branching.reach], [UP, 0.1]), T);
      q = settle(madd(q, d, len / n), parent.radius * 0.8);
      pts.push(q);
    }
    return pts;
  }

  // Hard limit: wood of radius r is pushed out of every keep-out zone.
  const evict = (path, r) => path.map((p) => {
    for (let pass = 0; pass < 6; pass++) for (const field of arm.keepOut.wood) {
      const d = field(p) - 1.06 * r;
      if (d < 0) p = madd(p, gradient(field, p), 0.002 - d);
    }
    return p;
  });

  for (const L of arm.leaders) {
    const rail = bspline(L.controls);
    let path = resample(rail, Math.max(8, Math.ceil(arcLength(rail).len / 0.03)));
    if (arm.keepOut) path = evict(path, arm.stemRadius * L.weight);
    const extra = L.rooted ? { taper: L.taper, rooted: L.rooted } : {};
    const stem = addStem('leader', path, arm.stemRadius * L.weight, L.start, L.end, { order: 0, axis: L.id, grounded: Boolean(L.grounded), bare: L.bare ?? 0, ...extra });
    const B = arm.branching;
    if (!B) continue;
    let side = rand() < 0.5 ? -1 : 1;
    for (let at = between(...B.first); at < stem.len - B.tail; at += between(...B.step)) {
      const i = stem.distances.findIndex((d) => d >= at), len = between(...B.length) * (1.1 - 0.25 * at / stem.len);
      const birth = arrival(stem, i) + between(0.01, 0.03);
      addStem('lateral', lateral(stem, i, len, side), stem.radius * 0.72, birth, birth + 0.05 + 0.2 * len, { order: 1, parent: stem.id, bare: 0 });
      side *= -1;
    }
  }

  // ---- Where blossoms could sit ----------------------------------------------
  const vines = stems.slice(), reach = vines.map((s) => s.len * (1 - s.bare)), total = reach.reduce((a, b) => a + b, 0);
  // A random point on the vines and a direction around it, into open air.
  function site(tier) {
    let at = rand() * total, v = 0;
    while (v + 1 < vines.length && at > reach[v]) at -= reach[v++];
    const stem = vines[v], d = stem.len * stem.bare + at;
    let i = stem.distances.findIndex((x) => x >= d);
    i = Math.max(1, i < 0 ? stem.pts.length - 1 : i);
    const p = stem.pts[i], T = stem.tangents[i], out = arm.outwardDir(p), phi = rand() * TAU;
    const tip = i > stem.pts.length - 4;
    let dir = weighted([stem.normals[i], Math.cos(phi)], [stem.binormals[i], Math.sin(phi)], [T, tip ? between(0, 1.4) : between(-0.35, 0.35)]);
    if (solid) dir = madd(dir, out, 0.45 + Math.max(0, -dot(dir, out)));
    dir = normalize(dir, out);
    const joint = madd(p, dir, girth(stem, i) + between(...tier.lift));
    return { stem, i, dir, joint, whim: between(0, 0.05) + (arm.favor?.(joint, tier.name) ?? 0) };
  }

  // Candidate poses at a site: facing outward with a small organic tilt, and,
  // if that is blocked, tilted otherwise or lifted off the plate.
  function poses({ stem, i, dir, joint }, radius, tier) {
    const out = normalize(weighted([(arm.facing ?? arm.outwardDir)(joint), 0.75], [dir, 0.35]), dir), root = stem.pts[i];
    const side = perpendicular(out), roll = rand() * TAU, tries = [];
    for (let k = 0; k < 5; k++) tries.push(rotate(out, rotate(side, out, rand() * TAU), TILT * tier.tilt * Math.sqrt(rand())));
    if (arm.floorY !== null && !arm.trimSkirt && joint[1] < arm.floorY + 0.4) for (const k of [0.45, 0.9]) tries.push(normalize(madd(out, UP, k), UP));
    return tries.map((forward) => {
      const u0 = perpendicular(forward, UP), up = rotate(u0, forward, roll), span = dist(root, joint);
      // The stalk leaves along `dir` and bows into the receptacle from behind.
      const c1 = madd(root, dir, 0.4 * span), c2 = madd(joint, forward, -0.4 * span), stalk = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, g = 1 - t;
        stalk.push(weighted([root, g * g * g], [c1, 3 * g * g * t], [c2, 3 * g * t * t], [joint, t * t * t]));
      }
      return { pos: joint, forward, up, right: cross(up, forward), radius, tier, stem, i, stalk: stalk.slice(3), full: stalk, stalkRadius: tier.stalk };
    });
  }

  // ---- Pack the blanket: largest first, gaps filled by ever smaller blooms ----
  const tiers = (arm.tiers ?? TIERS).map((tier) => {
    const n = Math.round(arm.blossoms * tier.share);
    // Evenly spread radii, so every plant carries its tier's whole range.
    const radii = Array.from({ length: n }, (_, k) => lerp(tier.radius[1], tier.radius[0], (k + (k && k < n - 1 ? between(-0.4, 0.4) : 0)) / Math.max(1, n - 1)));
    return { ...tier, radii, sites: Array.from({ length: n * SITES + 200 }, () => site(tier)) };
  });
  const wood = vines.flatMap((s) => s.pts.flatMap((p, i) => (i % 2 ? [] : [{ p, r: girth(s, i) }])));
  const placed = packBlossoms(tiers, poses, { wood, floorY: arm.floorY, supportDistance: solid ? arm.supportDistance : null, keepOut: arm.keepOut, pockets: arm.pockets });

  // Nothing hangs in mid-air at any stage: a stalk sprouts only once its vine
  // has passed the joint, a blossom only once its stalk is there.
  const seeds = new Set(), organs = [];
  for (const { tier, stem, i, full, stalk, stalkRadius, ...o } of placed) {
    let id;
    do id = Math.floor(rand() * 2147483647); while (seeds.has(id));
    seeds.add(id);
    const birth = arrival(stem, i) + tier.delay + between(0, 0.025);
    const pedicel = addStem('pedicel', full, stalkRadius, birth, birth + 0.025, { parent: stem.id, bears: id, ...(tier.taper !== undefined ? { taper: tier.taper } : {}) });
    const bloom = pedicel.finish + between(0, 0.015);
    organs.push({ seed: id, kind: 'flower', tier: tier.name, ...(tier.heft ? { heft: tier.heft } : {}), ...(tier.minThick ? { minThick: tier.minThick } : {}), ...o, stem: pedicel.id, birth: bloom, finish: bloom + tier.open * between(0.9, 1.1) });
  }
  // A side shoot that ended up carrying nothing is never grown.
  const carrying = new Set(stems.filter((s) => s.kind === 'pedicel').map((s) => s.parent));
  const living = stems.filter((s) => s.kind !== 'lateral' || carrying.has(s.id));

  // Fit the whole timeline inside growth ∈ [0, 1].
  const last = Math.max(1, ...living.map((s) => s.finish), ...organs.map((o) => o.finish));
  const outStems = living.map(({ bare, ...s }) => ({ ...s, birth: s.birth / last, finish: s.finish / last }));
  const outOrgans = organs.map((o) => ({ ...o, birth: o.birth / last, finish: o.finish / last }))
    .sort((a, b) => a.birth - b.birth || a.seed - b.seed);

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const s of outStems) for (const p of s.pts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  for (const o of outOrgans) for (let k = 0; k < 3; k++) { const [a, b] = blossomSpan(o, k); min[k] = Math.min(min[k], a); max[k] = Math.max(max[k], b); }

  if (arm.extent) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], arm.extent.min[k]); max[k] = Math.max(max[k], arm.extent.max[k]); }

  return deepFreeze({
    form, seed,
    bounds: { min, max, center: scale(add(min, max), 0.5), size: sub(max, min), radius: dist(max, min) / 2 },
    stems: outStems,
    organs: outOrgans,
    support: { form, base: arm.base ?? null, floorY: arm.floorY, camera: arm.camera, guideGeometry: arm.guideGeometry },
  });
}
