// Deterministic 3D botanical growth: grow3d(species, form, seed) -> VinePlan.
// Every stem and organ carries a birth/finish time on the growth ∈ [0, 1]
// timeline; the spacing solver reserves mature volume before anything grows.
import {
  TAU, lerp, smoothstep, mulberry32, add, sub, scale, madd, dot, cross, dist, normalize, weighted,
  perpendicular, bspline, resample, arcLength, makeCurve, sampleFrame,
} from './math3d.js';
import { createArmature } from './armatures.js';
import { spaceOrgans3d, pruneOrphans, organOBB, obbCorners } from './spacing3d.js';

const UP = [0, 1, 0], DOWN = [0, -1, 0];
const PRIMARY = new Set(['leader', 'canopy', 'pendant', 'lateral']);
const WOODY = new Set([...PRIMARY, 'twig']);

// radius: leader base radius; leaf: blade length range; ratio: width / length;
// petiole: stalk length / blade length; node: internode range; roll:
// phyllotactic advance around the stem per node (radians).
const SPECIES = {
  ivy: { radius: 0.042, leaf: [0.22, 0.38], ratio: [0.85, 1.05], petiole: [0.35, 0.6], node: [0.2, 0.3], roll: 2.6, wander: 0.014 },
  pea: { radius: 0.030, leaf: [0.15, 0.22], ratio: [0.5, 0.64], petiole: [0.12, 0.16], node: [0.27, 0.4], roll: 2.4, wander: 0.02 },
  bell: { radius: 0.034, leaf: [0.24, 0.36], ratio: [0.42, 0.54], petiole: [0.16, 0.3], node: [0.22, 0.32], roll: 2.4, wander: 0.02 },
};
export const speciesNames = Object.keys(SPECIES);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export function grow3d(species = 'ivy', form = 'column', seed = 1) {
  const S = SPECIES[species];
  if (!S) throw new Error(`Unknown species "${species}" (expected ${speciesNames.join(', ')})`);
  const rand = mulberry32(seed), between = (a, b) => lerp(a, b, rand()), sign = () => (rand() < 0.5 ? -1 : 1);
  const arm = createArmature(form, rand);
  const solid = Number.isFinite(arm.supportDistance([0, 1, 0]));
  const stems = [], drafts = [], seeds = new Set();
  const rhythm = rand() * TAU;

  // ---- Primitives ----------------------------------------------------------
  // Keep a point clear of the solid support and (optionally) the floor.
  const settle = (p, clear, floor = true) => {
    const d = arm.supportDistance(p);
    let q = d < clear ? madd(p, arm.outwardDir(p), clear - d) : p;
    if (floor && arm.floorY !== null && q[1] < arm.floorY + clear) q = [q[0], arm.floorY + clear, q[2]];
    return q;
  };

  function addStem(kind, pts, radius, birth, finish, extra = {}, hint) {
    const curve = makeCurve(pts, hint ?? arm.outwardDir(pts[0]), WOODY.has(kind) ? 0.03 : 0.02);
    const stem = { id: stems.length, kind, radius, birth, finish, ...extra, ...curve };
    stems.push(stem);
    return stem;
  }
  const tipOf = (stem) => ({ p: stem.pts.at(-1), T: stem.tangents.at(-1) });

  // Smooth a control polygon, then let the shoot wander sideways and breathe
  // away from the support; both offsets vanish at the ends.
  function leaderPath(controls, clear) {
    const rail = arcLength(bspline(controls));
    const n = Math.max(8, Math.ceil(rail.len / 0.03)), pts = resample(rail.pts, n);
    const p1 = rand() * TAU, p2 = rand() * TAU, wave = between(0.75, 1.05);
    const amp = S.wander * Math.min(1, rail.len / 0.9);
    return pts.map((p, i) => {
      const t = i / n, env = Math.sin(Math.PI * t) ** 2;
      const T = normalize(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]), UP);
      const out = arm.outwardDir(p), side = normalize(cross(T, out), perpendicular(T));
      const q = weighted([p, 1],
        [side, amp * env * Math.sin(TAU * t * rail.len / wave + p1)],
        [out, 0.5 * amp * env * (1 + Math.sin(TAU * t * rail.len / (wave * 0.63) + p2))]);
      return settle(q, clear, false);
    });
  }

  // A lateral borrows its parent's forward trajectory, then fans to one side
  // and out into open air, lifting first and drooping toward its tip.
  function lateral(parent, u, len, side, spread) {
    const f = sampleFrame(parent, u), out = arm.outwardDir(f.p);
    const sideways = scale(normalize(cross(f.T, out), f.B), side);
    const n = Math.ceil(len / 0.03), lift = between(0.1, 0.35), droop = between(0.25, 0.6), pts = [f.p];
    let q = f.p;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const d = normalize(weighted([f.T, 1 - 0.55 * t], [sideways, spread * (0.35 + 0.9 * t)],
        [out, 0.25 + 0.55 * t], [UP, lift * (1 - t) - droop * t * t]), f.T);
      q = settle(madd(q, d, len / n), 0.03);
      pts.push(q);
    }
    return pts;
  }

  // Petioles and flower stalks each describe a single sustained bend; `nod`
  // eases in over the last stretch so the tip bows under what it carries.
  function bend(p, dir, len, pull = [0, 0, 0], n = 6, nod = null) {
    const pts = [p];
    let q = p;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      let d = madd(dir, pull, t * (2 - t));
      if (nod) d = madd(normalize(d, dir), nod, smoothstep(0.5, 1, t));
      q = madd(q, normalize(d, dir), len / n);
      pts.push(q);
    }
    return pts;
  }

  // Register an organ at a stalk tip; every bearer keeps the stalk alive.
  function organ(kind, pos, forward, upHint, len, width, birth, duration, anchor, bearers, extra = {}) {
    let id;
    do id = Math.floor(rand() * 2147483647); while (seeds.has(id));
    seeds.add(id);
    const f = normalize(forward, UP), up = perpendicular(f, upHint), right = cross(up, f);
    drafts.push({ seed: id, kind, species, pos, forward: f, right, up, length: len, width, birth, finish: birth + duration, anchor, stem: bearers[0].id, ...extra });
    for (const stem of bearers) stem.bears.push(id);
    return id;
  }

  // Direction around the stem at phyllotactic angle phi, biased outward and
  // skyward so foliage fills open air instead of facing the support.
  function radial(f, phi, out, bias = 0.45) {
    let r = perpendicular(f.T, weighted([f.N, Math.cos(phi)], [f.B, Math.sin(phi)], [out, bias], [UP, 0.2]));
    const d = dot(r, out);
    if (solid && d < 0.1) r = perpendicular(f.T, madd(r, out, 0.4 - d));
    return r;
  }

  // Slender filament axis; the geometry layer coils it progressively.
  function tendril(p, dir, reach, birth, extra = {}) {
    const pull = [between(-0.4, 0.4), between(-0.1, 0.5), between(-0.4, 0.4)];
    return addStem('tendril', bend(p, dir, reach, pull, 8), S.radius * 0.2, birth, birth + 0.1, {
      coil: { turns: between(2.5, 4.5), radius: reach * between(0.07, 0.11), hand: sign(), start: between(0.3, 0.45), wobble: rand() },
      ...extra,
    });
  }

  // ---- Species clusters ----------------------------------------------------
  // n: { stem, f, p, T, out, phi, size, birth, pos, order, flowers }
  function leaf(n, r, k = 1) {
    const a = between(0.75, 1.35), L = n.size * k;
    const d0 = normalize(weighted([r, Math.sin(a)], [n.T, Math.cos(a)]));
    const stalk = addStem('petiole', bend(n.p, d0, L * between(...S.petiole), weighted([UP, 0.4], [n.out, 0.25])),
      S.radius * 0.3, n.birth, n.birth + 0.03, { bears: [], parent: n.stem.id });
    const tip = tipOf(stalk);
    organ('leaf', tip.p, weighted([tip.T, 1], [DOWN, between(0.2, 0.5)], [r, 0.2]), weighted([UP, 1], [n.out, 0.5], [r, 0.3]),
      L, L * between(...S.ratio), n.birth + 0.014, 0.15, n.p, [stalk]);
  }

  function ivyCluster(n) {
    leaf(n, radial(n.f, n.phi, n.out));
    if (n.order < 2 && n.pos > 0.3 && rand() < 0.1) {
      const r = radial(n.f, n.phi + 2.2, n.out, 0.9);
      const stalk = addStem('pedicel', bend(n.p, normalize(weighted([r, 0.8], [n.T, 0.4], [UP, 0.4])), n.size * between(0.3, 0.45), scale(UP, 0.3)),
        S.radius * 0.3, n.birth + 0.02, n.birth + 0.06, { bears: [], parent: n.stem.id });
      const tip = tipOf(stalk), d = between(0.15, 0.2) * arm.organScale;
      organ('umbel', tip.p, tip.T, UP, d, d, n.birth + 0.05, 0.2, n.p, [stalk]);
    }
  }

  function peaCluster(n) {
    const L = n.size, r = radial(n.f, n.phi, n.out), a = between(0.75, 1.3);
    const d0 = normalize(weighted([r, Math.sin(a)], [n.T, Math.cos(a)]));
    const hint = weighted([UP, 1], [n.out, 0.4]);
    // Arching rachis with two pairs of leaflets, the basal pair larger.
    const rachis = addStem('rachis', bend(n.p, d0, L * between(1.5, 1.9), weighted([UP, between(0.1, 0.45)], [n.out, 0.15]), 10),
      S.radius * 0.3, n.birth, n.birth + 0.043, { bears: [], parent: n.stem.id }, hint);
    for (const u of [0.27, 0.76]) {
      const g = sampleFrame(rachis, u), upR = perpendicular(g.T, hint), sideR = cross(upR, g.T);
      for (const s of [-1, 1]) {
        const spread = between(0.61, 1.2), when = n.birth + 0.031 * u;
        const dir = normalize(weighted([g.T, Math.cos(spread)], [sideR, s * Math.sin(spread)], [upR, 0.25]));
        const stalk = addStem('petiole', bend(g.p, dir, L * between(...S.petiole), [0, 0, 0], 4),
          S.radius * 0.22, when, when + 0.026, { bears: [], parent: rachis.id });
        const size = L * (1.05 - 0.5 * u) * between(0.85, 1.05);
        organ('leaf', tipOf(stalk).p, madd(dir, DOWN, 0.12), madd(upR, sideR, -0.2 * s),
          size, size * between(...S.ratio), when + 0.02, 0.15, n.p, [stalk, rachis], { leaflet: true });
      }
    }
    if (rand() < 0.65) {
      const tip = tipOf(rachis);
      tendril(tip.p, tip.T, L * between(1.3, 2), n.birth + 0.03, { bears: rachis.bears, parent: rachis.id });
    }
    if (!n.flowers) return;
    // Peduncle lifting 1-2 flowers (and often a bud) clear of the foliage.
    // The stalk nods near its top, so the blossoms float instead of standing on a pin.
    const r2 = radial(n.f, n.phi + 2.4, n.out, 0.9);
    const nod = scale(normalize(weighted([n.out, 1], [r2, 0.35], [DOWN, between(0.3, 0.6)])), between(0.5, 0.85));
    const stalk = addStem('peduncle', bend(n.p, normalize(weighted([r2, 0.6], [n.T, 0.4], [UP, 0.6])), L * between(1.9, 2.8), weighted([UP, 0.5], [n.out, 0.4]), 14, nod),
      S.radius * 0.36, n.birth, n.birth + 0.05, { bears: [], parent: n.stem.id });
    const tip = tipOf(stalk), bloom = () => between(0.22, 0.3) * arm.organScale;
    const face = (dir) => weighted([n.out, 1], [dir, 0.4], [DOWN, 0.15]);
    let size = bloom();
    organ('flower', tip.p, face(tip.T), UP, size, size * between(0.8, 1), n.birth + between(0.07, 0.16), 0.2, n.p, [stalk]);
    const side = sign(), g = sampleFrame(stalk, 0.6);
    if (rand() < 0.45) {
      const pedicel = addStem('pedicel', bend(g.p, normalize(weighted([g.T, 0.5], [g.B, side])), L * between(1.2, 1.6), scale(UP, 0.3)),
        S.radius * 0.26, n.birth + 0.04, n.birth + 0.07, { bears: [], parent: stalk.id });
      const end = tipOf(pedicel);
      size = bloom() * 0.9;
      organ('flower', end.p, face(end.T), UP, size, size * between(0.8, 1), n.birth + between(0.1, 0.18), 0.2, n.p, [pedicel, stalk]);
    }
    if (rand() < 0.55) {
      const pedicel = addStem('pedicel', bend(sampleFrame(stalk, 0.84).p, normalize(weighted([g.B, -side], [n.out, -0.35], [UP, 0.2])), L * between(0.7, 1), scale(UP, 0.2), 4),
        S.radius * 0.24, n.birth + 0.06, n.birth + 0.09, { bears: [], parent: stalk.id });
      const end = tipOf(pedicel);
      organ('bud', end.p, end.T, UP, L * 0.55, L * 0.3, n.birth + 0.12, 0.1, n.p, [pedicel, stalk]);
    }
  }

  function bellCluster(n) {
    const r = radial(n.f, n.phi, n.out);
    leaf(n, r);
    if (rand() < 0.3) leaf(n, radial(n.f, n.phi + Math.PI, n.out, 0.3), 0.85);
    if (!n.flowers || (arm.floorY !== null && n.p[1] - arm.floorY < 0.6)) return;
    // Racemes curve under the increasing weight of the hanging bells.
    const r2 = radial(n.f, n.phi + 2.4, n.out, 0.9);
    const raceme = addStem('raceme', bend(n.p, normalize(weighted([r2, 0.7], [n.out, 0.5], [UP, 0.5], [n.T, 0.3])), n.size * between(1.8, 2.6), weighted([DOWN, 1.3], [n.out, 0.4]), 12),
      S.radius * 0.38, n.birth, n.birth + 0.075, { bears: [], parent: n.stem.id });
    const count = rand() < 0.25 ? 1 : rand() < 0.55 ? 3 : 2;
    let side = sign();
    for (let k = 0; k < count; k++) {
      const u = count === 1 ? 1 : lerp(0.42, 1, k / (count - 1)), g = sampleFrame(raceme, u);
      const sway = normalize(cross(g.T, UP), n.out);
      const dir = normalize(weighted([g.T, 0.4], [sway, side], [DOWN, 0.2]));
      const when = n.birth + 0.045 * u;
      const pedicel = addStem('pedicel', bend(g.p, dir, n.size * between(0.45, 0.75), scale(DOWN, 0.9)),
        S.radius * 0.26, when, when + 0.03, { bears: [], parent: raceme.id });
      const hang = [between(-0.22, 0.22), -1, between(-0.22, 0.22)];
      const size = between(0.3, 0.42) * arm.organScale * (1.09 - 0.23 * u);
      const closed = count > 1 && k === count - 1 && rand() < 0.45;
      if (closed) organ('bud', tipOf(pedicel).p, hang, n.out, size * 0.62, size * 0.3, n.birth + 0.1 + 0.05 * u, 0.12, n.p, [pedicel, raceme]);
      else organ('flower', tipOf(pedicel).p, hang, n.out, size, size * between(0.7, 0.9), n.birth + 0.08 + 0.05 * u, 0.22, n.p, [pedicel, raceme]);
      side *= -1;
    }
  }
  const cluster = { ivy: ivyCluster, pea: peaCluster, bell: bellCluster }[species];

  // ---- Dressing and branching ---------------------------------------------
  function dress(stem, order, { fullness = 1, spacing = 1, pendant = false } = {}) {
    const pitch = order === 0 ? 1 : 0.74;
    let index = 0, phi = rand() * TAU, node = between(0.44, 0.86) * S.node[0] * pitch * spacing;
    const flowerChance = form === 'sprig' ? 0.5 : order === 0 ? 0.15 : 0.25;
    while (node < stem.len - 0.04) {
      const pos = node / stem.len, f = sampleFrame(stem, pos);
      const maturity = 0.86 + 0.24 * Math.sin(Math.PI * pos) - 0.2 * pos;
      const size = between(...S.leaf) * maturity * [1, 0.9, 0.74][order] * fullness * arm.organScale * (pendant ? 1.2 - 0.6 * pos : 1);
      phi += S.roll + between(-0.35, 0.35);
      cluster({
        stem, f, p: f.p, T: f.T, out: arm.outwardDir(f.p), phi, size, pos, order,
        birth: lerp(stem.birth, stem.finish, pos), flowers: rand() < flowerChance,
      });
      index++;
      node += between(...S.node) * pitch * spacing * (0.93 + 0.15 * Math.sin(index * 0.75 + rhythm));
    }
  }

  function branch(stem) {
    const B = arm.branching;
    let at = between(...B.first), side = sign(), index = 0;
    while (at < stem.len - B.tail && index < (B.max ?? Infinity)) {
      const frac = at / stem.len, birth = lerp(stem.birth, stem.finish, frac) + between(0.015, 0.08);
      const len = between(...B.length) * (1.09 - 0.22 * frac);
      const finish = Math.min(0.94, birth + len * B.pace + 0.035);
      const shoot = addStem('lateral', lateral(stem, frac, len, side, between(0.5, 0.9)), stem.radius * 0.58, birth, finish, { order: 1, parent: stem.id });
      dress(shoot, 1);
      if (species === 'pea') {
        const tip = tipOf(shoot);
        tendril(tip.p, tip.T, between(0.18, 0.3) * arm.organScale, finish - 0.025, { parent: shoot.id });
      }
      if (B.twigs && index % 3 === 1) {
        const r = between(0.37, 0.7), b = lerp(birth, finish, r) + 0.035;
        const twig = addStem('twig', lateral(shoot, r, len * between(0.36, 0.53), -side, 0.5), stem.radius * 0.38, b, b + 0.115, { order: 2, parent: shoot.id });
        dress(twig, 2);
      }
      index++;
      side *= -1;
      // Ivy furnishes the upright legs of a support with closer-set laterals.
      const y = sampleFrame(stem, Math.min(1, at / stem.len)).p[1];
      at += between(...B.step) * (species === 'ivy' && B.legs && y > B.legs.y[0] && y < B.legs.y[1] ? B.legs.step : 1);
    }
  }

  // ---- Assemble ------------------------------------------------------------
  const axes = {};
  for (const L of arm.leaders) {
    const radius = S.radius * L.weight * arm.stemScale;
    const stem = addStem('leader', leaderPath(L.controls, radius * 0.6), radius, L.start, L.end + between(-0.05, 0.02), { order: 0 });
    axes[L.id] = stem;
    dress(stem, 0, { spacing: L.spacing });
    branch(stem);
  }
  // Axillary canopy shoots and pendant curtains originate on the solved parent.
  for (const F of arm.forks) {
    const parent = axes[F.parent];
    let nearest = 0;
    for (let i = 1; i < parent.pts.length; i++) if (dist(parent.pts[i], F.near) < dist(parent.pts[nearest], F.near)) nearest = i;
    const u = parent.distances[nearest] / parent.len, f = sampleFrame(parent, u);
    const birth = lerp(parent.birth, parent.finish, u) + 0.018;
    const lead = Math.min(0.12, dist(F.waypoints[0], f.p) * 0.55);
    const radius = S.radius * arm.stemScale * (F.pendant ? 0.5 : 0.8);
    const stem = addStem(F.pendant ? 'pendant' : 'canopy', leaderPath([f.p, madd(f.p, f.T, lead), ...F.waypoints], radius * 0.6),
      radius, birth, Math.max(F.end, birth + 0.1), { order: F.pendant ? 1 : 0, parent: parent.id });
    axes[F.id] = stem;
    dress(stem, F.pendant ? 1 : 0, F);
    if (F.pendant && species === 'ivy') {
      // Pendant tips end in a tiny leaf and a bud.
      const tip = tipOf(stem), out = arm.outwardDir(tip.p), n = { stem, p: tip.p, T: tip.T, out, size: 0.13, birth: stem.finish + 0.012 };
      const r = perpendicular(tip.T, out);
      leaf(n, r, 1);
      const stalk = addStem('pedicel', bend(tip.p, normalize(madd(tip.T, r, -0.7)), 0.06, scale(r, -0.3), 4), S.radius * 0.24, stem.finish, stem.finish + 0.03, { bears: [], parent: stem.id });
      organ('bud', tipOf(stalk).p, tipOf(stalk).T, out, 0.075, 0.04, stem.finish + 0.034, 0.1, tip.p, [stalk]);
    }
  }

  // ---- Reserve mature volume, prune orphans --------------------------------
  const capsules = [];
  for (const stem of stems) {
    if (!PRIMARY.has(stem.kind)) continue;
    for (let i = 0; i + 2 < stem.pts.length; i += 2) capsules.push({ a: stem.pts[i], b: stem.pts[i + 2], r: stem.radius });
  }
  const placed = spaceOrgans3d(drafts, { gap: arm.gap, capsules, floorY: arm.floorY, supportDistance: solid ? arm.supportDistance : null });
  const living = pruneOrphans(stems, placed);

  // Fit the whole timeline inside growth ∈ [0, 1].
  const last = Math.max(1, ...living.map((s) => s.finish), ...placed.map((o) => o.finish));
  const outStems = living.map((s) => ({ ...s, birth: s.birth / last, finish: s.finish / last }));
  const outOrgans = placed
    .map(({ anchor, ...o }) => ({ ...o, birth: o.birth / last, finish: o.finish / last }))
    .sort((a, b) => a.birth - b.birth || a.seed - b.seed);

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const include = (p) => { for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); } };
  for (const s of outStems) s.pts.forEach(include);
  for (const o of outOrgans) obbCorners(organOBB(o)).forEach(include);
  const center = scale(add(min, max), 0.5);

  return deepFreeze({
    species, form, seed,
    bounds: { min, max, center, size: sub(max, min), radius: dist(max, min) / 2 },
    stems: outStems,
    organs: outOrgans,
    support: { form, floorY: arm.floorY, camera: arm.camera, guideGeometry: arm.guideGeometry },
  });
}
