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
// petiole: visible stalk length / blade length; stalk: petiole radius / leader
// radius; node: internode range; bloom: share of nodes that flower; roll:
// phyllotactic advance around the stem per node (radians).
const SPECIES = {
  ivy: { radius: 0.082, leaf: [0.254, 0.36], ratio: [1.04, 1.2], petiole: [0.16, 0.42], stalk: 0.46, node: [0.12, 0.17], bloom: 0.66, roll: 2.6, wander: 0.01 },
  pea: { radius: 0.07, leaf: [0.15, 0.2], ratio: [0.66, 0.78], petiole: [0.04, 0.08], stalk: 0.5, node: [0.17, 0.25], bloom: 0.94, roll: 2.4, wander: 0.012 },
  bell: { radius: 0.076, leaf: [0.23, 0.32], ratio: [0.58, 0.7], petiole: [0.08, 0.16], stalk: 0.48, node: [0.165, 0.22], bloom: 0.94, roll: 2.4, wander: 0.012 },
};
const TAPER = 0.36;      // how much a woody shoot thins from base to tip (as in stems3d)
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
  let nodes = 0, blooms = rand();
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
    const stem = { id: stems.length, kind, radius, birth, finish, floorY: arm.floorY, ...extra, ...curve };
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
        [out, (0.25 + 0.55 * t) * (arm.branching.reach ?? 1)], [UP, lift * (1 - t) - droop * t * t]), f.T);
      q = settle(madd(q, d, len / n), parent.radius * 0.8);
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

  // Share of an organ's length its stalk is sunk into it, so the print has a
  // solid joint rather than two parts meeting at a point.
  const SOCKET = { leaf: 0.08, bud: 0.08, umbel: 0.1, flower: 0.03 };

  // Register an organ at a stalk tip; every bearer keeps the stalk alive.
  function organ(kind, pos, forward, upHint, len, width, birth, duration, anchor, bearers, extra = {}) {
    let id;
    do id = Math.floor(rand() * 2147483647); while (seeds.has(id));
    seeds.add(id);
    const f = normalize(forward, UP), up = perpendicular(f, upHint), right = cross(up, f);
    drafts.push({ seed: id, kind, species, joint: pos, socket: SOCKET[kind], forward: f, right, up, length: len, width, birth, finish: birth + duration, anchor, stem: bearers[0].id, ...extra });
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

  // Short sturdy axis of a ceramic scroll; the geometry layer winds it up.
  function tendril(p, dir, birth, extra = {}) {
    const pull = [between(-0.3, 0.3), between(0, 0.4), between(-0.3, 0.3)], size = between(0.9, 1.1) * arm.organScale;
    return addStem('tendril', bend(p, dir, 0.23 * size, pull, 8), between(0.023, 0.027), birth, birth + 0.1, {
      coil: { turns: between(1.8, 2.5), radius: 0.07 * size, hand: sign(), start: between(0.2, 0.3), wobble: rand() },
      ...extra,
    });
  }

  // ---- Species clusters ----------------------------------------------------
  // n: { id, stem, f, p, r, T, out, phi, size, birth, pos, order, flowers },
  // where r is the stem radius at the node: stalks start on the centerline,
  // so every stalk is r plus the short stub that shows.
  const stalkRadius = S.radius * S.stalk * arm.stemScale;
  function leaf(n, r, k = 1, rank = 0) {
    const a = between(0.95, 1.4), L = n.size * k;
    const d0 = normalize(weighted([r, Math.sin(a)], [n.T, Math.cos(a)]));
    const stalk = addStem('petiole', bend(n.p, d0, n.r + L * between(...S.petiole), weighted([UP, 0.25], [n.out, 0.2])),
      stalkRadius, n.birth, n.birth + 0.03, { bears: [], parent: n.stem.id });
    const tip = tipOf(stalk);
    organ('leaf', tip.p, weighted([tip.T, 0.8], [DOWN, between(0.3, 0.8)]), weighted([n.out, 1.2], [UP, 0.5], [r, 0.5]),
      L, L * between(...S.ratio), n.birth + 0.014, 0.15, n.p, [stalk], { node: n.id, rank });
  }

  // A fat bud on a stub of its own, tucked in beside the foliage.
  function budOn(n, r, len, ratio) {
    const stalk = addStem('pedicel', bend(n.p, normalize(weighted([r, 1], [n.T, 0.5], [n.out, 0.3])), n.r + len * between(0.1, 0.25), scale(n.out, 0.2), 4),
      stalkRadius * 0.9, n.birth + 0.02, n.birth + 0.05, { bears: [], parent: n.stem.id });
    const tip = tipOf(stalk);
    organ('bud', tip.p, weighted([tip.T, 1], [n.out, 0.3]), UP, len, len * ratio, n.birth + 0.05, 0.12, n.p, [stalk], { node: n.id });
  }

  function ivyCluster(n) {
    leaf(n, radial(n.f, n.phi, n.out));
    leaf(n, radial(n.f, n.phi + Math.PI, n.out, 0.5), 0.92, 1);
    const r = radial(n.f, n.phi + 2.2, n.out, 0.9);
    if (n.flowers) {
      const d = between(0.187, 0.247) * arm.organScale;
      const stalk = addStem('pedicel', bend(n.p, normalize(weighted([r, 0.9], [n.out, 0.5], [n.T, 0.2], [UP, 0.2])), n.r + d * between(0.15, 0.35), scale(UP, 0.2)),
        stalkRadius, n.birth + 0.02, n.birth + 0.06, { bears: [], parent: n.stem.id });
      const tip = tipOf(stalk);
      organ('umbel', tip.p, weighted([tip.T, 1], [n.out, 0.4]), UP, d, d, n.birth + 0.05, 0.2, n.p, [stalk], { node: n.id });
    } else if (rand() < 0.5) budOn(n, r, between(0.13, 0.17) * arm.organScale, 0.76);
  }

  function peaCluster(n) {
    const L = n.size, r = radial(n.f, n.phi, n.out), a = between(0.85, 1.3);
    const d0 = normalize(weighted([r, Math.sin(a)], [n.T, Math.cos(a)]));
    const hint = weighted([UP, 0.8], [n.out, 0.7]);
    // Stout rachis with two close pairs of jade leaflets, the basal pair larger.
    const rachis = addStem('rachis', bend(n.p, d0, n.r + L * between(1.0, 1.25), weighted([UP, between(0.05, 0.3)], [n.out, 0.15]), 8),
      stalkRadius, n.birth, n.birth + 0.043, { bears: [], parent: n.stem.id }, hint);
    const free = n.r / rachis.len;                                 // where the rachis leaves the stem
    for (const [pair, u] of [lerp(free, 1, 0.3), 0.93].entries()) {
      const g = sampleFrame(rachis, u), upR = perpendicular(g.T, hint), sideR = cross(upR, g.T);
      for (const s of [-1, 1]) {
        const spread = between(0.8, 1.15) - 0.25 * pair, when = n.birth + 0.031 * u;
        const dir = normalize(weighted([g.T, Math.cos(spread)], [sideR, s * Math.sin(spread)], [upR, 0.25]));
        const size = L * (1 - 0.14 * pair) * between(0.92, 1.05);
        const stalk = addStem('petiole', bend(g.p, dir, stalkRadius + size * between(...S.petiole), [0, 0, 0], 4),
          stalkRadius * 0.85, when, when + 0.026, { bears: [], parent: rachis.id });
        organ('leaf', tipOf(stalk).p, madd(dir, DOWN, 0.12), madd(upR, sideR, -0.2 * s),
          size, size * between(...S.ratio), when + 0.02, 0.15, n.p, [stalk, rachis], { leaflet: true, node: n.id, rank: pair });
      }
    }
    if (rand() < 0.4) {
      const tip = tipOf(rachis);
      tendril(tip.p, tip.T, n.birth + 0.03, { bears: rachis.bears, parent: rachis.id });
    }
    if (!n.flowers) return;
    // Short arching peduncle: 2-4 blossoms fanned shoulder to shoulder and 1-2
    // fat buds at the top, all facing the open air.
    const r2 = radial(n.f, n.phi + 2.4, n.out, 0.9), count = 2 + Math.floor(rand() * 2.6);
    const stalk = addStem('peduncle', bend(n.p, normalize(weighted([r2, 0.5], [n.out, 0.6], [n.T, 0.3], [UP, 0.35])), n.r + between(0.11, 0.18) * arm.organScale, weighted([UP, 0.3], [n.out, 0.2]), 10),
      stalkRadius, n.birth, n.birth + 0.05, { bears: [], parent: n.stem.id });
    const around = rand() * TAU, g0 = sampleFrame(stalk, 0.5), T = g0.T;
    const spoke = (phi) => weighted([g0.N, Math.cos(phi)], [g0.B, Math.sin(phi)]);
    const bears = (pedicel) => [pedicel, stalk];
    for (let k = 0; k < count; k++) {
      const u = lerp(1, 0.62, k / Math.max(1, count - 1)), d = spoke(around + TAU * k / count), g = sampleFrame(stalk, u);
      const size = between(0.25, 0.31) * arm.organScale * (1 - 0.05 * k), when = n.birth + 0.03 + 0.012 * k;
      const pedicel = addStem('pedicel', bend(g.p, normalize(weighted([d, 1], [T, 0.5])), stalkRadius + size * between(0.2, 0.32), scale(T, 0.4), 4),
        stalkRadius * 0.88, when, when + 0.03, { bears: [], parent: stalk.id });
      organ('flower', tipOf(pedicel).p, weighted([n.out, 0.9], [d, 0.65], [DOWN, 0.1]), UP, size, size * between(0.96, 1.08),
        when + between(0.03, 0.07), 0.2, n.p, bears(pedicel), { node: n.id, rank: k });
    }
    const buds = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < buds; k++) {
      const d = spoke(around + TAU * (k + 0.5) / count), size = between(0.13, 0.17) * arm.organScale, when = n.birth + 0.05;
      const pedicel = addStem('pedicel', bend(sampleFrame(stalk, 0.9).p, normalize(weighted([T, 1], [d, 0.8], [UP, 0.4])), stalkRadius + size * 0.35, scale(UP, 0.2), 4),
        stalkRadius * 0.82, when, when + 0.03, { bears: [], parent: stalk.id });
      organ('bud', tipOf(pedicel).p, tipOf(pedicel).T, UP, size, size * between(0.62, 0.7), n.birth + 0.1, 0.1, n.p, bears(pedicel), { node: n.id, rank: k });
    }
  }

  function bellCluster(n) {
    const r = radial(n.f, n.phi, n.out);
    leaf(n, r);
    if (rand() < 0.75) leaf(n, radial(n.f, n.phi + Math.PI, n.out, 0.3), 0.9, 1);
    if (!n.flowers || (arm.floorY !== null && n.p[1] - arm.floorY < 0.2)) return;
    // Short stout raceme bowing under 2-4 bells that fan out like a chandelier.
    const r2 = radial(n.f, n.phi + 2.4, n.out, 0.9), count = 2 + Math.floor(rand() * 2.6), around = rand() * TAU;
    const raceme = addStem('raceme', bend(n.p, normalize(weighted([r2, 0.5], [n.out, 0.8], [UP, 0.4])), n.r + between(0.1, 0.17) * arm.organScale, weighted([DOWN, 0.7], [n.out, 0.3]), 10),
      stalkRadius, n.birth, n.birth + 0.06, { bears: [], parent: n.stem.id });
    const side = normalize(cross(n.out, UP), [1, 0, 0]);
    const hang = (phi, lean) => normalize(weighted([DOWN, 1], [side, lean * Math.cos(phi)], [n.out, 0.2 + lean * 0.6 * Math.sin(phi)]));
    for (let k = 0; k < count; k++) {
      const u = lerp(1, 0.6, k / Math.max(1, count - 1)), dir = hang(around + TAU * k / count, 0.75);
      const size = between(0.25, 0.32) * arm.organScale * (1 - 0.05 * k), when = n.birth + 0.03 + 0.012 * k;
      const pedicel = addStem('pedicel', bend(sampleFrame(raceme, u).p, normalize(madd(dir, UP, 0.75)), stalkRadius + size * between(0.2, 0.34), scale(DOWN, 0.5), 5),
        stalkRadius * 0.9, when, when + 0.03, { bears: [], parent: raceme.id });
      organ('flower', tipOf(pedicel).p, dir, n.out, size, size * between(0.9, 1.02), when + 0.05, 0.22, n.p, [pedicel, raceme], { node: n.id, rank: k });
    }
    const buds = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < buds; k++) {
      const dir = hang(around + TAU * (k + 0.5) / count, 1.1), size = between(0.15, 0.2) * arm.organScale, when = n.birth + 0.045;
      const pedicel = addStem('pedicel', bend(sampleFrame(raceme, 0.75).p, normalize(madd(dir, n.out, 0.4)), stalkRadius + size * 0.35, scale(DOWN, 0.3), 4),
        stalkRadius * 0.85, when, when + 0.03, { bears: [], parent: raceme.id });
      organ('bud', tipOf(pedicel).p, tipOf(pedicel).T, n.out, size, size * between(0.7, 0.78), n.birth + 0.1, 0.12, n.p, [pedicel, raceme], { node: n.id, rank: k });
    }
  }
  // Blooms are dealt out evenly along the plant rather than by chance, so even
  // a small sprig gets its share.
  const flowering = () => { blooms += S.bloom; if (blooms < 1) return false; blooms -= 1; return true; };
  const cluster = { ivy: ivyCluster, pea: peaCluster, bell: bellCluster }[species];

  // ---- Dressing and branching ---------------------------------------------
  function dress(stem, order, { fullness = 1, spacing = 1, pendant = false } = {}) {
    const pitch = order === 0 ? 1 : 0.74;
    let index = 0, phi = rand() * TAU, node = between(0.44, 0.86) * S.node[0] * pitch * spacing;
        while (node < stem.len - 0.04) {
      const pos = node / stem.len, f = sampleFrame(stem, pos);
      const maturity = 0.9 + 0.16 * Math.sin(Math.PI * pos) - 0.14 * pos;
      const size = between(...S.leaf) * maturity * [1, 0.94, 0.86][order] * fullness * arm.organScale * (pendant ? 1.08 - 0.25 * pos : 1);
      phi += S.roll + between(-0.35, 0.35);
      cluster({
        id: nodes++, stem, f, p: f.p, r: stem.radius * (1 - TAPER * pos ** 1.3), T: f.T, out: arm.outwardDir(f.p), phi, size, pos, order,
        birth: lerp(stem.birth, stem.finish, pos), flowers: flowering(),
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
      const shoot = addStem('lateral', lateral(stem, frac, len, side, between(0.5, 0.9)), stem.radius * 0.72, birth, finish, { order: 1, parent: stem.id });
      dress(shoot, 1, { spacing: arm.branching.spacing ?? 1 });
      if (species === 'pea') {
        const tip = tipOf(shoot);
        tendril(tip.p, tip.T, finish - 0.025, { parent: shoot.id });
      }
      if (B.twigs && index % 3 === 1) {
        const r = between(0.37, 0.7), b = lerp(birth, finish, r) + 0.035;
        const twig = addStem('twig', lateral(shoot, r, len * between(0.36, 0.53), -side, 0.5), stem.radius * 0.62, b, b + 0.115, { order: 2, parent: shoot.id });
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
    const stem = addStem('leader', leaderPath(L.controls, radius * 0.8), radius, L.start, L.end + between(-0.05, 0.02), { order: 0, grounded: Boolean(L.grounded) });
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
    const lead = Math.min(0.07, dist(F.waypoints[0], f.p) * 0.55);
    const radius = S.radius * arm.stemScale * (F.pendant ? 0.66 : 0.8);
    const stem = addStem(F.pendant ? 'pendant' : 'canopy', leaderPath([f.p, madd(f.p, f.T, lead), ...F.waypoints], radius * 0.6),
      radius, birth, Math.max(F.end, birth + 0.1), { order: F.pendant ? 1 : 0, parent: parent.id });
    axes[F.id] = stem;
    dress(stem, F.pendant ? 1 : 0, F);
    if (F.pendant && species === 'ivy') {
      // Pendant tips end in a tiny leaf and a bud.
      const tip = tipOf(stem), out = arm.outwardDir(tip.p), n = { stem, p: tip.p, T: tip.T, out, id: nodes++, r: stem.radius * (1 - TAPER), size: 0.2, birth: stem.finish + 0.012 };
      const r = perpendicular(tip.T, out);
      leaf(n, r, 1);
      budOn(n, scale(r, -1), 0.15, 0.76);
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

  // Nothing may hang in mid-air at any stage: a stalk sprouts only once its
  // parent has grown past the joint, an organ only once its stalk is there.
  const byId = new Map(stems.map((s) => [s.id, s]));
  for (const s of living) {
    const parent = byId.get(s.parent);
    if (!parent) continue;
    let near = 0;
    for (let i = 1; i < parent.pts.length; i++) if (dist(parent.pts[i], s.pts[0]) < dist(parent.pts[near], s.pts[0])) near = i;
    const wait = lerp(parent.birth, parent.finish, parent.distances[near] / parent.len) - s.birth;
    if (wait > 0) { s.birth += wait; s.finish += wait; }
  }
  for (const o of placed) {
    const wait = byId.get(o.stem).finish - o.birth;
    if (wait > 0) { o.birth += wait; o.finish += wait; }
  }

  // Fit the whole timeline inside growth ∈ [0, 1].
  const last = Math.max(1, ...living.map((s) => s.finish), ...placed.map((o) => o.finish));
  const outStems = living.map((s) => ({ ...s, birth: s.birth / last, finish: s.finish / last }));
  const outOrgans = placed
    .map(({ anchor, rank, joint, socket, ...o }) => ({ ...o, birth: o.birth / last, finish: o.finish / last }))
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
