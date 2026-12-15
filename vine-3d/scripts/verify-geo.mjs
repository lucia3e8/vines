#!/usr/bin/env node
// Headless sanity checks for the 3D geometry engine:
//   node scripts/verify-geo.mjs [--seed N]
import { MeshStandardMaterial } from 'three';
import { grow3d, speciesNames } from '../src/sim/grow3d.js';
import { formNames } from '../src/sim/armatures.js';
import { createVineRig, buildSupportLines, GROUP_NAMES } from '../src/geo/buildVine.js';
import { buildOrgan } from '../src/geo/organs3d.js';
import { MeshBuilder, Sheet, sheetTriangles, manifoldDefects, meshDiagnostics } from '../src/geo/mesh.js';
import { buildStem } from '../src/geo/stems3d.js';
import { outlines, IVY, ivyKnots, ivyRadius, ivyRim, ivyLattice, leafLattice, latticeFlips, halfWidth } from '../src/geo/contours.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const seed = Number(arg('seed', 7)), STAGES = [0.25, 0.6, 1.0];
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
  for (const [species, nv] of [['pea', 4], ['bell', 5]]) {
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

// ---- Species x forms ----------------------------------------------------------
const material = new MeshStandardMaterial({ color: 0xe8e3d8, roughness: 0.84, metalness: 0 });
const rows = [];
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
      let up = 0, n = Math.floor(m.nv / 2);
      for (let i = 0; i < n; i++) up += m.nrm[3 * i + 2];
      check(up / n > 0.5, `${tag}: leaf upper surface faces +up`);
    }
  }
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
console.log(failures ? `\n${failures} of ${checks} checks FAILED` : `\nAll ${checks} checks passed (seed ${seed}).`);
process.exit(failures ? 1 : 0);
