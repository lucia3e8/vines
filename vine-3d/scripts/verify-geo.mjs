#!/usr/bin/env node
// Headless sanity checks for the 3D geometry engine:
//   node scripts/verify-geo.mjs [--seed N]
import { MeshStandardMaterial } from 'three';
import { grow3d, speciesNames } from '../src/sim/grow3d.js';
import { formNames } from '../src/sim/armatures.js';
import { createVineRig, buildSupportLines, GROUP_NAMES } from '../src/geo/buildVine.js';
import { buildOrgan } from '../src/geo/organs3d.js';
import { MeshBuilder, Sheet, sheetTriangles, manifoldDefects, meshDiagnostics } from '../src/geo/mesh.js';
import { buildStem, shaftDiameter, stemRadius, FLUTE_DEPTH } from '../src/geo/stems3d.js';
import { organExtents, organOBB, obbIntersect, CORE } from '../src/sim/spacing3d.js';
import { scaledParts, partsExtent, PRINT_HEIGHT_MM } from '../src/geo/serialize.js';
import { outlines, IVY, ivyKnots, ivyRadius, ivyRim, ivyLattice, leafLattice, latticeFlips, halfWidth } from '../src/geo/contours.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const seed = Number(arg('seed', 7)), STAGES = [0.25, 0.6, 1.0], MIN_DIAMETER_MM = 1.2;
const BLOOM = { ivy: 0.35, pea: 0.5, bell: 0.4 };   // least share of living nodes that flower once crowding is settled
let failures = 0, checks = 0;
const check = (ok, label) => { checks++; if (!ok) { failures++; console.log(`  FAIL ${label}`); } return ok; };

// ---- Contours -----------------------------------------------------------------
{
  const knots = ivyKnots(), rim = ivyRim();
  check(knots.every((k, i) => !i || k.theta > knots[i - 1].theta), 'ivy knot angles strictly increasing (star-shaped)');
  check(IVY.apexes.every((i) => rim.some((r) => r.knot === i && r.kind === 'apex')), 'ivy rim hits all 5 lobe apexes');
  check(IVY.sinuses.every((i) => rim.some((r) => r.knot === i && r.kind === 'sinus')), 'ivy rim hits all 4 sinuses');
  check(knots.every((k) => Math.abs(ivyRadius(k.theta, true) - k.r) < 1e-9 && Math.abs(ivyRadius(k.theta, false) - k.r) < 1e-6), 'ivy R(θ) interpolates every knot');
  const lat = ivyLattice(), S = new Sheet().reset(true);
  for (let i = 0; i < lat.count; i++) S.add(0, 0, 0, lat.rho[i] >= 1 ? 1 : 0);
  S.row(0, 1); for (let m = 0; m < lat.R; m++) S.row(1 + m * lat.K, lat.K);
  check(latticeFlips(lat.uv, sheetTriangles(S)) === 0, 'ivy lattice has no flipped cells');
  for (const [species, nv] of [['pea', 3], ['bell', 4]]) {
    const L = leafLattice(species, nv), T = new Sheet().reset(false);
    for (let i = 0; i < L.count; i++) T.add(0, 0, 0, L.margin[i]);
    T.row(0, 1); for (let r = 0; r < L.n; r++) T.row(1 + r * L.W, L.W); T.row(L.count - 1, 1);
    check(latticeFlips(L.uv, sheetTriangles(T)) === 0, `${species} lattice has no flipped cells`);
  }
  // Bell teeth: tooth tips are wider than the notch just behind them.
  check(halfWidth('bell', 0.36, -1) > halfWidth('bell', 0.34, -1) && halfWidth('bell', 0.52, -1) > halfWidth('bell', 0.495, -1), 'bell w(u) keeps serrated teeth');
  check(outlines.bell.slice(1, 12).every(([u, v]) => Math.abs(halfWidth('bell', u + 1e-6, -1, true) - Math.abs(v)) < 0.02 || u < 0), 'bell w(u) passes through margin vertices');
  check(Math.abs(halfWidth('pea', 0.57, -1) - 0.51) < 0.01, 'pea w(u) passes through its widest vertex');
  console.log(`contours: ivy ${rim.length} rays x ${lat.R} rings, checks so far ${checks - failures}/${checks}`);
}

// ---- Shared mesh checks -------------------------------------------------------
function inspect(parts) {
  const out = { nan: 0, badNormals: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], triangles: 0, vertices: 0, badIndex: 0 };
  for (const { positions: P, normals: N, indices: I } of parts) {
    out.vertices += P.length / 3; out.triangles += I.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      if (!Number.isFinite(P[i]) || !Number.isFinite(P[i + 1]) || !Number.isFinite(P[i + 2]) || !Number.isFinite(N[i]) || !Number.isFinite(N[i + 1]) || !Number.isFinite(N[i + 2])) { out.nan++; continue; }
      if (Math.abs(Math.hypot(N[i], N[i + 1], N[i + 2]) - 1) > 1e-3) out.badNormals++;
      for (let k = 0; k < 3; k++) { out.min[k] = Math.min(out.min[k], P[i + k]); out.max[k] = Math.max(out.max[k], P[i + k]); }
    }
    const nv = P.length / 3;
    for (let i = 0; i < I.length; i++) if (I[i] >= nv) out.badIndex++;
  }
  return out;
}

// Signed volume of a closed mesh: positive when normals face outward.
function volume(pos, idx, count) {
  let v = 0;
  for (let t = 0; t < count; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return v / 6;
}

// Winding number of a closed mesh around a point (>= 1 inside).
function winding(pos, idx, count, p) {
  let sum = 0;
  const v = (i) => [pos[3 * i] - p[0], pos[3 * i + 1] - p[1], pos[3 * i + 2] - p[2]];
  for (let t = 0; t < count; t += 3) {
    const a = v(idx[t]), b = v(idx[t + 1]), c = v(idx[t + 2]), la = Math.hypot(...a), lb = Math.hypot(...b), lc = Math.hypot(...c);
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    const d = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    sum += 2 * Math.atan2(det, la * lb * lc + d(a, b) * lc + d(b, c) * la + d(c, a) * lb);
  }
  return sum / (4 * Math.PI);
}

// Flesh thickness: from each face, straight inward to the first exit face.
// Returns the 10th percentile (tips and rims) and the median (the body).
function flesh(pos, idx, count) {
  const faces = [];
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = idx[t + k] * 3; return [pos[i], pos[i + 1], pos[i + 2]]; });
    const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n);
    if (l > 1e-12) faces.push({ a, e, f, n: n.map((v) => v / l), c: a.map((v, k) => (v + b[k] + c[k]) / 3) });
  }
  const out = [];
  for (let s = 0; s < faces.length; s += 3) {
    const { c, n } = faces[s], D = n.map((v) => -v);
    let hit = Infinity;
    for (let q = 0; q < faces.length; q++) {
      if (q === s) continue;
      const { a, e, f, n: m } = faces[q];
      if (D[0] * m[0] + D[1] * m[1] + D[2] * m[2] <= 0) continue;
      const h = [D[1] * f[2] - D[2] * f[1], D[2] * f[0] - D[0] * f[2], D[0] * f[1] - D[1] * f[0]], det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
      const o = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], u = (o[0] * h[0] + o[1] * h[1] + o[2] * h[2]) / det;
      if (!(u >= 0 && u <= 1)) continue;
      const w = [o[1] * e[2] - o[2] * e[1], o[2] * e[0] - o[0] * e[2], o[0] * e[1] - o[1] * e[0]], v = (D[0] * w[0] + D[1] * w[1] + D[2] * w[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const d = (f[0] * w[0] + f[1] * w[1] + f[2] * w[2]) / det;
      if (d > 1e-9 && d < hit) hit = d;
    }
    if (hit < Infinity) out.push(hit);
  }
  out.sort((x, y) => x - y);
  return [0.1, 0.5].map((q) => out[Math.floor(out.length * q)]);
}

// Arc length over which two mature leaders are sunk into each other, measured
// across the flats and flute valleys so the overlap is real in the mesh.
function fusedLength(a, b) {
  const solid = Math.cos(Math.PI / 12) * (1 - FLUTE_DEPTH);
  const tip = (s) => s.len - 3.4 * stemRadius(s, s.len, 1);    // leave out the pointed apex
  let fused = 0;
  for (let i = 1; i < a.pts.length && a.distances[i] < tip(a); i++) {
    const ra = stemRadius(a, a.distances[i], 1);
    if (b.pts.some((p, j) => b.distances[j] < tip(b) && Math.hypot(...p.map((v, k) => v - a.pts[i][k])) < solid * (ra + stemRadius(b, b.distances[j], 1)))) fused += a.distances[i] - a.distances[i - 1];
  }
  return fused;
}

// ---- Arch crown: both legs meet in one printable loop, whatever the seed ------
for (const species of speciesNames) {
  let least = Infinity;
  for (const s of new Set([seed, ...Array.from({ length: 20 }, (_, i) => i + 1)])) {
    const legs = grow3d(species, 'arch', s).stems.filter((q) => q.kind === 'leader' && q.grounded);
    check(legs.length === 2, `${species}/arch seed ${s}: two grounded leaders`);
    const fused = fusedLength(...legs);
    least = Math.min(least, fused);
    check(fused > 0.15, `${species}/arch seed ${s}: L0 and L2 fuse across the crown (${fused.toFixed(3)} units)`);
  }
  console.log(`${species}/arch: leaders fused over at least ${least.toFixed(2)} units of the crown (seeds 1-20 and ${seed})`);
}

// ---- Species x forms ----------------------------------------------------------
const material = new MeshStandardMaterial({ color: 0xe8e3d8, roughness: 0.84, metalness: 0 });
const rows = [], printRows = [];
for (const species of speciesNames) for (const form of formNames) {
  const tag = `${species}/${form}`;
  const plan = grow3d(species, form, seed);
  const t0 = performance.now();
  const rig = createVineRig(plan, material);
  const buildMs = performance.now() - t0;
  check(GROUP_NAMES.every((n, i) => rig.group.children[i]?.name === n) && rig.group.children.every((m) => m.material === material), `${tag}: named groups share the one material`);

  // Closed-manifold organs (one of each kind) at three unfurl stages, and stems.
  const seen = new Set(), scratch = new MeshBuilder();
  for (const o of plan.organs) {
    if (seen.has(o.kind)) continue;
    seen.add(o.kind);
    for (const u of [0.04, 0.5, 1]) {
      const m = buildOrgan(o, u, scratch);
      check(manifoldDefects(m.idx, m.ni) === 0, `${tag}: ${o.kind} is a closed 2-manifold at unfurl ${u}`);
      check(volume(m.pos, m.idx, m.ni) > 0, `${tag}: ${o.kind} has outward orientation at unfurl ${u}`);
    }
    if (o.kind === 'leaf') {
      // The upper skin is emitted first: its normals must face +Z (up).
      const m = buildOrgan(o, 1, scratch);
      let up = 0, n = Math.floor(m.nv / 3);
      for (let i = 0; i < n; i++) up += m.nrm[3 * i + 2];
      check(up / n > 0.5, `${tag}: leaf upper surface faces +up`);
    }
  }
  // Organs swell steadily, stay inside the box the solver reasons about, and
  // are truly joined to their stalks.
  for (const kind of seen) {
    const o = plan.organs.find((q) => q.kind === kind);
    let last = 0, steady = true;
    for (let i = 1; i <= 24; i++) { const m = buildOrgan(o, i / 24, scratch), v = volume(m.pos, m.idx, m.ni); steady &&= v > last; last = v; }
    check(steady, `${tag}: ${kind} volume grows monotonically`);
  }
  const stemById = new Map(plan.stems.map((s) => [s.id, s]));
  let loose = 0, outside = 0, collided = 0;
  for (const o of plan.organs) {
    const m = buildOrgan(o, 1, scratch), e = organExtents(o), slack = 0.03 * o.length;
    for (let i = 0; i < m.nv * 3; i += 3) {
      if (m.pos[i] < e.u0 - slack || m.pos[i] > e.u1 + slack || Math.abs(m.pos[i + 1]) > e.v + slack || m.pos[i + 2] < e.w0 - slack || m.pos[i + 2] > e.w1 + slack) { outside++; break; }
    }
    const d = stemById.get(o.stem).pts.at(-1).map((v, k) => v - o.pos[k]), dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    if (winding(m.pos, m.idx, m.ni, [dot(o.forward), dot(o.right), dot(o.up)]) < 0.5) loose++;
  }
  let early = 0;
  for (const o of plan.organs) if (o.birth < stemById.get(o.stem).finish - 1e-9) early++;
  for (const s of plan.stems) {
    const p = stemById.get(s.parent);
    if (!p) continue;
    let near = 0;
    const gap = (i) => Math.hypot(...p.pts[i].map((v, k) => v - s.pts[0][k]));
    for (let i = 1; i < p.pts.length; i++) if (gap(i) < gap(near)) near = i;
    if (s.birth < p.birth + (p.finish - p.birth) * p.distances[near] / p.len - 1e-9) early++;
  }
  check(early === 0, `${tag}: nothing grows before what carries it (${early} early)`);
  // Cores shrunk by a hair: rims may kiss, cores may not collide.
  const cores = plan.organs.map((o) => organOBB(o, -0.032, CORE[o.kind]));
  for (let i = 0; i < cores.length; i++) for (let j = i + 1; j < cores.length; j++) if (obbIntersect(cores[i], cores[j])) collided++;
  check(outside === 0, `${tag}: organs stay inside their extents (${outside} outside)`);
  check(loose === 0, `${tag}: every stalk is sunk into its organ (${loose} loose)`);
  check(collided === 0, `${tag}: organ cores never collide (${collided})`);
  const nodes = new Set(plan.organs.map((o) => o.node)), blooming = new Set(plan.organs.filter((o) => o.kind === 'flower' || o.kind === 'umbel').map((o) => o.node));
  const bloom = blooming.size / nodes.size;
  check(bloom >= BLOOM[species], `${tag}: abundant bloom (${(100 * bloom).toFixed(0)}% of nodes)`);

  const kinds = new Set();
  for (const s of plan.stems) {
    if (kinds.has(s.kind)) continue;
    kinds.add(s.kind);
    for (const g of [s.birth + 0.3 * (s.finish - s.birth), 1]) {
      scratch.reset(); buildStem(scratch, s, g);
      check(manifoldDefects(scratch.idx, scratch.ni) === 0 && volume(scratch.pos, scratch.idx, scratch.ni) > 0, `${tag}: ${s.kind} stem is watertight at growth ${g.toFixed(2)}`);
    }
  }

  const stats = [], pad = 0.3;
  let worstMs = 0;
  for (const g of STAGES) {
    const t = performance.now();
    rig.update(g);
    worstMs = Math.max(worstMs, performance.now() - t);
    const st = rig.getStats(), info = inspect(rig.snapshot());
    stats.push({ ...st, info });
    check(info.nan === 0, `${tag} @${g}: no NaN/Infinity (${info.nan})`);
    check(info.badNormals === 0, `${tag} @${g}: unit normals (${info.badNormals} bad)`);
    check(info.badIndex === 0, `${tag} @${g}: indices in range`);
    check(info.triangles === st.triangles && info.vertices === st.vertices, `${tag} @${g}: stats match snapshot`);
    const size = info.max.map((v, k) => v - info.min[k]);
    check(size.every((v) => v > 0.02 && v < 8), `${tag} @${g}: sensible bounding box ${size.map((v) => v.toFixed(2))}`);
    check(info.min.every((v, k) => v >= plan.bounds.min[k] - pad) && info.max.every((v, k) => v <= plan.bounds.max[k] + pad), `${tag} @${g}: inside plan bounds`);
  }
  // Print scale: the mature model at 120 mm, flush on the plate.
  const mature = rig.snapshot(), mm = PRINT_HEIGHT_MM / partsExtent(mature).size[1], print = partsExtent(scaledParts(mature, PRINT_HEIGHT_MM)), bed = partsExtent(scaledParts(mature, PRINT_HEIGHT_MM, 'z'));
  check(Math.abs(print.min[1]) < 1e-3 && Math.abs(print.size[1] - PRINT_HEIGHT_MM) < 1e-2, `${tag}: prints ${PRINT_HEIGHT_MM} mm tall from 0`);
  check(Math.abs(bed.min[2]) < 1e-3 && Math.abs(bed.size[2] - PRINT_HEIGHT_MM) < 1e-2 && Math.abs(bed.size[1] - print.size[2]) < 1e-2, `${tag}: Z-up STL stands on z = 0`);
  if (form !== 'sprig') {
    for (let i = 0; i <= 20; i++) {
      rig.update(i / 20);
      const parts = rig.snapshot(), low = parts.length ? partsExtent(parts).min[1] : 0;
      check(Math.abs(low) <= 1e-4, `${tag} @${i / 20}: grounded flush at y = 0 (${low})`);
    }
  }
  const thin = {};
  for (const s of plan.stems) thin[s.kind] = Math.min(thin[s.kind] ?? Infinity, shaftDiameter(s) * mm);
  for (const [kind, d] of Object.entries(thin)) check(d >= MIN_DIAMETER_MM, `${tag}: ${kind} at least ${MIN_DIAMETER_MM} mm thick (${d.toFixed(2)} mm)`);
  const wall = {};
  for (const kind of seen) {
    const o = plan.organs.filter((q) => q.kind === kind).reduce((a, q) => (q.length < a.length ? q : a)), m = buildOrgan(o, 1, scratch);
    wall[kind] = flesh(m.pos, m.idx, m.ni).map((v) => (v * mm).toFixed(1)).join(' / ');
  }
  const least = (kinds) => { const v = kinds.filter((k) => k in thin).map((k) => thin[k]); return v.length ? Math.min(...v).toFixed(2) : '-'; };
  printRows.push({
    tag, 'size mm': print.size.map((v) => v.toFixed(0)).join(' x '), 'shoots': least(['leader', 'canopy', 'pendant', 'lateral', 'twig']),
    'stalks': least(['petiole', 'rachis', 'pedicel', 'peduncle', 'raceme']), tendrils: least(['tendril']),
    ...Object.fromEntries(['leaf', 'flower', 'umbel', 'bud'].map((k) => [`${k} wall`, wall[k] ?? '-'])), 'bloom %': (100 * bloom).toFixed(0),
  });
  for (const key of ['stems', 'organs', 'triangles']) {
    check(stats[0][key] > 0 && stats[0][key] < stats[1][key] && stats[1][key] < stats[2][key], `${tag}: ${key} strictly increase (${stats.map((s) => s[key]).join(' < ')})`);
  }
  check(stats[2].organs === plan.organs.length && stats[2].stems === plan.stems.length, `${tag}: everything is grown at 1.0`);
  const diag = (s) => Math.hypot(...s.info.max.map((v, k) => v - s.info.min[k]));
  check(diag(stats[0]) <= diag(stats[2]) + 1e-6, `${tag}: bounding volume grows`);

  // Scrubbing: a 0 -> 1 sweep, then back; revisiting a stage reproduces it exactly.
  const frames = 60, t1 = performance.now();
  for (let i = 0; i <= frames; i++) rig.update(i / frames);
  const scrubMs = (performance.now() - t1) / (frames + 1);
  rig.update(0.6);
  const again = rig.snapshot(), fresh = createVineRig(plan, material);
  fresh.update(0.6);
  const ref = fresh.snapshot();
  check(again.length === ref.length && again.every((p, i) => p.positions.length === ref[i].positions.length && p.positions.every((v, k) => v === ref[i].positions[k])), `${tag}: scrubbing is deterministic`);
  check(scrubMs < 40, `${tag}: fast scrub update (${scrubMs.toFixed(1)} ms/frame)`);
  check(buildSupportLines(plan).every((line) => line.length >= 2 && line.every((p) => p.every(Number.isFinite))), `${tag}: support lines are clean`);
  rows.push({ tag, stems: stats.map((s) => s.stems).join('/'), organs: stats.map((s) => s.organs).join('/'), triangles: stats.map((s) => s.triangles).join('/'), 'build ms': buildMs.toFixed(0), 'scrub ms': scrubMs.toFixed(1), 'worst ms': worstMs.toFixed(1) });
  fresh.dispose(); rig.dispose();
}
check(meshDiagnostics.degenerateNormals === 0, `no degenerate (zero-length) normals (${meshDiagnostics.degenerateNormals})`);
console.table(rows);
console.log(`At ${PRINT_HEIGHT_MM} mm tall: least shaft diameters, and 10th-percentile / median flesh thickness of each kind's smallest organ (mm)`);
console.table(printRows);
console.log(failures ? `\n${failures} of ${checks} checks FAILED` : `\nAll ${checks} checks passed (seed ${seed}).`);
process.exit(failures ? 1 : 0);
