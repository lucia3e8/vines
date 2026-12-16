#!/usr/bin/env node
// Headless checks for the blossom vines, their geometry and print scale:
//   node scripts/verify-geo.mjs [--seed N]
import { existsSync, readFileSync } from 'node:fs';
import { MeshStandardMaterial } from 'three';
import { grow3d, TIERS, TILT } from '../src/sim/grow3d.js';
import { createArmature, formNames } from '../src/sim/armatures.js';
import { mulberry32, dot, dist } from '../src/sim/math3d.js';
import { createVineRig, buildSupportLines, groupNames } from '../src/geo/buildVine.js';
import { buildOrgan } from '../src/geo/organs3d.js';
import { MeshBuilder, manifoldDefects, meshDiagnostics } from '../src/geo/mesh.js';
import { buildStem, shaftDiameter, stemRadius, FLUTE_DEPTH } from '../src/geo/stems3d.js';
import { EXTENTS, coreOf, coresIntersect } from '../src/sim/spacing3d.js';
import { tagDistance, boreRadius, caseDistance, EYELET, KEEP_CLEAR, UNIT_MM } from '../src/sim/airtag.js';
import { airtagCase } from '../src/geo/airtagCase.js';
import { scaledParts, flatParts, partsExtent, readGLB, toSTL, PRINT_HEIGHT_MM, TRUE_SCALE } from '../src/geo/serialize.js';
import { blossomContour, blossomLattice, PETALS } from '../src/geo/contours.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const seed = Number(arg('seed', 7)), STAGES = [0.25, 0.6, 1.0], SEEDS = [...new Set([seed, ...Array.from({ length: 20 }, (_, i) => i + 1)])];
const MIN_DIAMETER_MM = 1.2, MIN_SIZE_RATIO = 2.8, AIRTAG = { ratio: 2.6, blossoms: [38, 70] }, SHARE_SLACK = 0.08, STEM_KINDS = new Set(['leader', 'lateral', 'pedicel']);
let failures = 0, checks = 0;
const check = (ok, label) => { checks++; if (!ok) { failures++; console.log(`  FAIL ${label}`); } return ok; };

// ---- Outline --------------------------------------------------------------------
{
  const C = blossomContour(6);
  check(C.every((v, i) => !i || v.theta > C[i - 1].theta) && C.at(-1).theta < C[0].theta + 2 * Math.PI, 'contour is star-shaped');
  const peaks = C.filter((v, i) => v.r > C.at(i - 1).r && v.r > C[(i + 1) % C.length].r), dips = C.filter((v, i) => v.r < C.at(i - 1).r && v.r < C[(i + 1) % C.length].r);
  check(peaks.length === PETALS && dips.length === PETALS, `five apexes and five sinuses (${peaks.length}, ${dips.length})`);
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


// Do all vines form one piece? Side shoots and stalks hang on their parent;
// leaders must touch, with real overlap, somewhere along their length.
function pieces(plan) {
  const root = new Map(plan.stems.map((s) => [s.id, s.id]));
  const find = (a) => { while (root.get(a) !== a) a = root.get(a); return a; };
  const join = (a, b) => root.set(find(a), find(b));
  for (const s of plan.stems) if (s.parent !== undefined) join(s.id, s.parent);
  const leaders = plan.stems.filter((s) => s.kind === 'leader');
  if (plan.support.base) {
    root.set('base', 'base');
    for (const s of leaders) if (anchoredLength(s) > 0.3) join(s.id, 'base');
  }
  for (const [i, a] of leaders.entries()) for (const b of leaders.slice(i + 1)) {
    if (find(a.id) !== find(b.id) && fusedLength(a, b) > 0.02) join(a.id, b.id);
  }
  return new Set([...root.keys()].map(find)).size;
}

// ---- Imported AirTag and the case base -------------------------------------------
const TAG_FILE = new URL('../public/models/apple-airtag.glb', import.meta.url);
if (check(existsSync(TAG_FILE), 'public/models/apple-airtag.glb exists (run scripts/make-airtag-glb.mjs)')) {
  const { meshes, min, max, size } = readGLB(readFileSync(TAG_FILE));
  check([31.9, 31.9, 8].every((v, k) => Math.abs(size[k] - v) <= 0.05), `AirTag measures 31.90 x 31.90 x 8.00 mm (${size.map((v) => v.toFixed(2)).join(' x ')})`);
  check(min.every((v, k) => Math.abs(v + max[k]) < 0.01), 'AirTag is centered on the origin');
  check(meshes.map((m) => m.name).join() === 'AirTag_Body,AirTag_MetalCap' && new Set(meshes.map((m) => m.material)).size === 2, 'AirTag has a body and a metal cap with their own materials');
  for (const m of meshes) {
    const info = inspect([m]);
    check(info.nan === 0 && info.badNormals === 0 && info.badIndex === 0 && manifoldDefects(m.indices) === 0 && volume(m.positions, m.indices, m.indices.length) > 0, `${m.name} is a clean closed solid`);
  }
  const [body, cap] = meshes.map((m) => partsExtent([m]));
  check(Math.abs(body.max[2] - 4) < 0.01 && Math.abs(cap.min[2] + 4) < 0.01 && Math.abs(cap.size[0] - 25.8) < 0.05, 'white dome peaks at +4 mm, 25.8 mm steel cap at -4 mm');
  console.log(`apple-airtag.glb: ${size.map((v) => v.toFixed(2)).join(' x ')} mm`);
}
{
  const base = airtagCase(), info = inspect([base]);
  check(info.nan === 0 && info.badNormals === 0 && info.badIndex === 0 && manifoldDefects(base.indices) === 0, 'cradle and eyelet are one closed 2-manifold');
  check(volume(base.positions, base.indices, base.indices.length) > 0, 'cradle faces outward');
  // One piece: every vertex is reachable from the first.
  const root = Int32Array.from({ length: info.vertices }, (_, i) => i), find = (a) => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; };
  for (let i = 0; i < base.indices.length; i++) root[find(base.indices[i])] = find(base.indices[i - i % 3]);
  check(new Set(root.map(find)).size === 1, 'cradle and eyelet are a single shell');
}

// Least distance to the AirTag and to the bore axis over vertices and facet centers.
function clearance({ positions: P, indices: I }) {
  let tag = Infinity, bore = Infinity;
  const at = (p) => { tag = Math.min(tag, tagDistance(p)); bore = Math.min(bore, boreRadius(p)); };
  for (let i = 0; i < P.length; i += 3) at([P[i], P[i + 1], P[i + 2]]);
  for (let t = 0; t < I.length; t += 3) at([0, 1, 2].map((k) => (P[3 * I[t] + k] + P[3 * I[t + 1] + k] + P[3 * I[t + 2] + k]) / 3));
  return { tag, bore };
}

// Length over which a mature vine is really sunk into the case base.
function anchoredLength(s) {
  const solid = Math.cos(Math.PI / 12) * (1 - FLUTE_DEPTH);
  let sunk = 0;
  for (let i = 1; i < s.pts.length; i++) if (caseDistance(s.pts[i]) < 0.8 * solid * stemRadius(s, s.distances[i], 1)) sunk += s.distances[i] - s.distances[i - 1];
  return sunk;
}

// ---- Every form over many seeds (plan level) --------------------------------------
const keyMaterial = new MeshStandardMaterial();
for (const form of formNames) {
  const cased = form === 'airtag', room = { tag: Infinity, bore: Infinity, open: Infinity };
  let crown = Infinity, ratio = Infinity, fewest = Infinity, most = 0;
  for (const s of SEEDS) {
    const tag = `${form} seed ${s}`, plan = grow3d(form, s), O = plan.organs, byId = new Map(plan.stems.map((q) => [q.id, q]));
    fewest = Math.min(fewest, O.length); most = Math.max(most, O.length);
    check(O.length > 0 && O.every((o) => o.kind === 'flower'), `${tag}: every organ is the one blossom`);
    check(plan.stems.every((q) => STEM_KINDS.has(q.kind)), `${tag}: no tendrils or leaf stalks`);
    const radii = O.map((o) => o.radius), r = Math.max(...radii) / Math.min(...radii);
    ratio = Math.min(ratio, r);
    check(r >= (cased ? AIRTAG.ratio : MIN_SIZE_RATIO), `${tag}: size ratio ${r.toFixed(2)}`);
    const arm = createArmature(form, mulberry32(s));
    for (const t of arm.tiers ?? TIERS) {
      const own = O.filter((o) => o.tier === t.name), share = own.length / O.length;
      check(own.every((o) => o.radius >= t.radius[0] - 1e-9 && o.radius <= t.radius[1] + 1e-9), `${tag}: ${t.name} radii in range`);
      check(Math.abs(share - t.share) <= SHARE_SLACK, `${tag}: ${t.name} share ${(100 * share).toFixed(0)}% (aim ${100 * t.share}%)`);
    }
    // Cores keep apart (shrunk by a hair for rounding); petals may shingle.
    const cores = O.map((o) => coreOf(o, 0.999));
    let collided = 0, shingled = 0;
    for (let i = 0; i < O.length; i++) {
      let over = false;
      for (let j = 0; j < O.length; j++) {
        if (j === i) continue;
        if (dist(O[i].pos, O[j].pos) < 0.9 * (O[i].radius + O[j].radius)) over = true;
        if (j > i && coresIntersect(cores[i], cores[j])) collided++;
      }
      if (over) shingled++;
    }
    check(collided === 0, `${tag}: blossom cores never collide (${collided})`);
    check(shingled / O.length > (cased ? 0.7 : 0.9), `${tag}: blossoms overlap their neighbours (${(100 * shingled / O.length).toFixed(0)}%)`);
    const facing = O.filter((o) => dot(o.forward, (arm.facing ?? arm.outwardDir)(o.pos)) > Math.cos(2 * TILT)).length / O.length;
    check(facing > 0.8, `${tag}: blossoms face outward (${(100 * facing).toFixed(0)}%)`);
    // Nothing is born before what carries it, and stalks start on their vine.
    let early = 0, adrift = 0;
    for (const o of O) {
      const stalk = byId.get(o.stem);
      if (!stalk || o.birth < stalk.finish - 1e-9) early++;
      if (!stalk || dist(stalk.pts.at(-1), o.pos) > 1e-6) adrift++;
    }
    for (const q of plan.stems) {
      const p = byId.get(q.parent);
      if (!p) { if (q.parent !== undefined) adrift++; continue; }
      let near = 0;
      for (let i = 1; i < p.pts.length; i++) if (dist(p.pts[i], q.pts[0]) < dist(p.pts[near], q.pts[0])) near = i;
      if (dist(p.pts[near], q.pts[0]) > 0.5 * p.radius) adrift++;
      if (q.birth < p.birth + (p.finish - p.birth) * p.distances[near] / p.len - 1e-9) early++;
    }
    check(early === 0, `${tag}: nothing grows before what carries it (${early} early)`);
    check(adrift === 0, `${tag}: no floating stalks or blossoms (${adrift})`);
    check(pieces(plan) === 1, `${tag}: one connected piece (${pieces(plan)})`);
    if (plan.support.floorY !== null) check(plan.bounds.min[1] >= -1e-9, `${tag}: nothing reaches below the plate`);
    if (cased) {
      check(O.length >= AIRTAG.blossoms[0] && O.length <= AIRTAG.blossoms[1], `${tag}: ${O.length} blossoms`);
      const rig = createVineRig(plan, keyMaterial);
      for (const g of STAGES) {
        rig.update(g);
        for (const part of rig.snapshot()) {
          const c = clearance(part), grown = part.name !== 'Cradle';
          check(c.tag >= 0, `${tag} @${g}: ${part.name} stay out of the AirTag (${(c.tag * UNIT_MM).toFixed(3)} mm)`);
          check(c.bore >= (grown ? KEEP_CLEAR : EYELET.bore) - 1e-4, `${tag} @${g}: ${part.name} leave the keychain bore free (${(c.bore * UNIT_MM).toFixed(3)} mm from its axis)`);
          room.tag = Math.min(room.tag, c.tag);
          if (!grown) continue;
          room.bore = Math.min(room.bore, c.bore);
          for (let i = 0; i < part.positions.length; i += 3) room.open = Math.min(room.open, Math.hypot(part.positions[i], part.positions[i + 1]));
        }
      }
      rig.dispose();
      check(room.open >= 1.05, `${tag}: the round windows stay clear (${room.open.toFixed(3)})`);
    }
    if (form === 'arch') {
      const leg = (id) => plan.stems.find((q) => q.axis === id), fused = fusedLength(leg('L0'), leg('L2'));
      crown = Math.min(crown, fused);
      check(fused > 0.15, `${tag}: the legs fuse across the crown (${fused.toFixed(3)} units)`);
    }
  }
  console.log(`${form}: ${SEEDS.length} seeds, ${fewest}-${most} blossoms, size ratio >= ${ratio.toFixed(2)}${form === 'arch' ? `, crown fused over >= ${crown.toFixed(2)} units` : ''}${cased ? `; nearest to AirTag ${(room.tag * UNIT_MM).toFixed(2)} mm, to bore axis ${(room.bore * UNIT_MM).toFixed(2)} mm, clear window ${(2 * room.open * UNIT_MM).toFixed(1)} mm across` : ''}`);
}

// ---- Every form in depth (mesh level) ----------------------------------------------
const material = new MeshStandardMaterial();
const rows = [], printRows = [];
for (const form of formNames) {
  const tag = form, plan = grow3d(form, seed), scratch = new MeshBuilder();
  const t0 = performance.now(), rig = createVineRig(plan, material), buildMs = performance.now() - t0;
  check(rig.group.children.length === groupNames(plan).length && groupNames(plan).every((n, i) => rig.group.children[i].name === n) && rig.group.children.every((m) => m.material === material), `${tag}: named groups share the one material`);

  // Every blossom, through its unfolding.
  const stemById = new Map(plan.stems.map((s) => [s.id, s]));
  const bad = { open: 0, inverted: 0, shrinking: 0, outside: 0, loose: 0, backward: 0, shallow: 0, span: 0 };
  for (const o of plan.organs) {
    let last = 0;
    for (const u of [0.004, 0.1, 0.25, 0.5, 0.75, 1]) {
      const m = buildOrgan(o, u, scratch), v = volume(m.pos, m.idx, m.ni);
      if (manifoldDefects(m.idx, m.ni)) bad.open++;
      if (!(v > 0)) bad.inverted++;
      if (v <= last) bad.shrinking++;
      last = v;
      // The stalk tip sits inside the flesh at every stage.
      if (winding(m.pos, m.idx, m.ni, [0, 0, 0]) < 0.5) bad.loose++;
    }
    const m = scratch, R = o.radius, sheet = (m.nv - 2 * blossomLattice(o.tier).K) / 2;
    let up = 0, side = 0, out = false;
    for (let i = 0; i < m.nv; i++) {
      const x = m.pos[3 * i], r = Math.hypot(m.pos[3 * i + 1], m.pos[3 * i + 2]);
      side = Math.max(side, r);
      if (x < EXTENTS.back * R || x > EXTENTS.front * R || r > EXTENTS.side * R) out = true;
      if (i < sheet) up += m.nrm[3 * i];
    }
    if (out) bad.outside++;
    if (up / sheet < 0.5) bad.backward++;
    if (side < 0.92 * R || side > 1.06 * R) bad.span++;
    // Dimple: the center of the face lies well below the shoulder around it.
    let shoulder = -Infinity;
    for (let i = 1; i < sheet; i++) if (Math.hypot(m.pos[3 * i + 1], m.pos[3 * i + 2]) < 0.3 * R) shoulder = Math.max(shoulder, m.pos[3 * i]);
    if (shoulder - m.pos[0] < 0.1 * R) bad.shallow++;
  }
  const none = (key, label) => check(bad[key] === 0, `${tag}: ${label} (${bad[key]} off)`);
  none('open', 'every blossom is a closed 2-manifold'); none('inverted', 'every blossom faces outward');
  none('shrinking', 'blossom volume grows monotonically'); none('loose', 'every stalk is sunk into its blossom');
  none('outside', 'blossoms stay inside their extents'); none('backward', 'upper skin faces forward');
  none('span', 'face spans the nominal radius'); none('shallow', 'every blossom has a sunken dimple');

  let stemsBad = 0;
  for (const s of plan.stems) for (const g of [s.birth + 0.3 * (s.finish - s.birth), 1]) {
    scratch.reset(); buildStem(scratch, s, g);
    if (manifoldDefects(scratch.idx, scratch.ni) || !(volume(scratch.pos, scratch.idx, scratch.ni) > 0)) stemsBad++;
  }
  check(stemsBad === 0, `${tag}: every stem is closed and outward (${stemsBad} off)`);

  // Growth stages.
  const stats = [];
  for (const g of STAGES) {
    rig.update(g);
    const info = inspect(rig.snapshot()), s = rig.getStats();
    stats.push({ ...s, info });
    check(info.nan === 0 && info.badNormals === 0 && info.badIndex === 0, `${tag} @${g}: finite, unit normals, valid indices`);
    check(info.triangles === s.triangles && info.vertices === s.vertices, `${tag} @${g}: stats match the mesh`);
    check(info.min.every((v, k) => v >= plan.bounds.min[k] - 0.1) && info.max.every((v, k) => v <= plan.bounds.max[k] + 0.1), `${tag} @${g}: inside plan bounds`);
  }
  for (const key of ['stems', 'blossoms', 'triangles']) {
    check(stats[0][key] > 0 && stats[0][key] < stats[1][key] && stats[1][key] < stats[2][key], `${tag}: ${key} strictly increase (${stats.map((s) => s[key]).join(' < ')})`);
  }
  check(stats[2].blossoms === plan.organs.length && stats[2].stems === plan.stems.length, `${tag}: everything is grown at 1.0`);

  // Print scale: the mature model at 120 mm, flush on the plate.
  const mature = rig.snapshot(), real = TRUE_SCALE[form], mm = real ?? PRINT_HEIGHT_MM / partsExtent(mature).size[1], print = partsExtent(scaledParts(mature, PRINT_HEIGHT_MM)), bed = partsExtent(scaledParts(mature, PRINT_HEIGHT_MM, 'z'));
  check(Math.abs(print.min[1]) < 1e-3 && Math.abs(print.size[1] - PRINT_HEIGHT_MM) < 1e-2, `${tag}: prints ${PRINT_HEIGHT_MM} mm tall from 0`);
  check(Math.abs(bed.min[2]) < 1e-3 && Math.abs(bed.size[2] - PRINT_HEIGHT_MM) < 1e-2 && Math.abs(bed.size[1] - print.size[2]) < 1e-2, `${tag}: Z-up STL stands on z = 0`);
  if (real) {
    const flat = flatParts(mature, real), { min, size } = partsExtent(flat), stl = toSTL(flat);
    check(Math.abs(min[2]) < 1e-4 && size[2] < size[0] && size[2] < size[1], `${tag}: lies flat and face up on z = 0`);
    check(size[0] > 40 && size[0] < 50 && size[1] > 48 && size[1] < 58 && size[2] > 10 && size[2] < 20, `${tag}: real AirTag case size (${size.map((v) => v.toFixed(1)).join(' x ')} mm)`);
    check(new DataView(stl.buffer).getUint32(80, true) === stats[2].triangles && stl.length === 84 + 50 * stats[2].triangles, `${tag}: 1:1 STL is complete`);
    rig.update(0);
    check(rig.snapshot().map((p) => p.name).join() === 'Cradle', `${tag}: the bare cradle stands from growth 0`);
    rig.update(1);
  }
  if (plan.support.floorY !== null) {
    for (let i = 1; i <= 20; i++) {
      rig.update(i / 20);
      const low = partsExtent(rig.snapshot()).min[1];
      check(Math.abs(low) <= 1e-4, `${tag} @${i / 20}: grounded flush at y = 0 (${low})`);
    }
  }
  const thin = {};
  for (const s of plan.stems) thin[s.kind] = Math.min(thin[s.kind] ?? Infinity, shaftDiameter(s) * mm);
  for (const [kind, d] of Object.entries(thin)) check(d >= MIN_DIAMETER_MM, `${tag}: ${kind} at least ${MIN_DIAMETER_MM} mm thick (${d.toFixed(2)} mm)`);
  const diameters = plan.organs.map((o) => 2 * o.radius * mm), least = Math.min(...diameters), greatest = Math.max(...diameters);
  const [lo, hi] = rig.getStats().blossomSpan;
  check(Math.abs(lo * mm - least) < 0.05 && Math.abs(hi * mm - greatest) < 0.05, `${tag}: size range readout matches`);
  const wall = (o) => { const m = buildOrgan(o, 1, scratch); return flesh(m.pos, m.idx, m.ni).map((v) => (v * mm).toFixed(1)).join(' / '); };
  const bySize = [...plan.organs].sort((a, b) => a.radius - b.radius), count = (t) => plan.organs.filter((o) => o.tier === t).length;
  printRows.push({
    form, 'size mm': (real ? partsExtent(flatParts(mature, real)) : print).size.map((v) => v.toFixed(0)).join(' x '), 'vines mm': Math.min(thin.leader, thin.lateral ?? Infinity).toFixed(2), 'stalks mm': thin.pedicel.toFixed(2),
    'blossom diameters mm': `${least.toFixed(1)} - ${greatest.toFixed(1)}`, ratio: (greatest / least).toFixed(2),
    'hero/mid/small/baby': TIERS.map((t) => count(t.name)).join('/'), 'smallest wall': wall(bySize[0]), 'largest wall': wall(bySize.at(-1)),
  });

  // Scrubbing: a 0 -> 1 sweep, then back; revisiting a stage reproduces it exactly.
  const frames = 60;
  let worst = 0, sum = 0;
  for (let i = 0; i <= frames; i++) { const t = performance.now(); rig.update(i / frames); const d = performance.now() - t; sum += d; worst = Math.max(worst, d); }
  const scrubMs = sum / (frames + 1);
  rig.update(0.6);
  const again = rig.snapshot(), fresh = createVineRig(plan, material);
  fresh.update(0.6);
  const ref = fresh.snapshot();
  check(again.length === ref.length && again.every((p, i) => p.positions.length === ref[i].positions.length && p.positions.every((v, k) => v === ref[i].positions[k])), `${tag}: scrubbing is deterministic`);
  check(scrubMs < 40, `${tag}: fast scrub update (${scrubMs.toFixed(1)} ms/frame)`);
  check(buildSupportLines(plan).every((line) => line.length >= 2 && line.every((p) => p.every(Number.isFinite))), `${tag}: support lines are clean`);
  rows.push({ form, stems: stats.map((s) => s.stems).join('/'), blossoms: stats.map((s) => s.blossoms).join('/'), triangles: stats.map((s) => s.triangles).join('/'), 'build ms': buildMs.toFixed(0), 'scrub ms': scrubMs.toFixed(1), 'worst ms': worst.toFixed(1) });
  fresh.dispose(); rig.dispose();
}
check(meshDiagnostics.degenerateNormals === 0, `no degenerate (zero-length) normals (${meshDiagnostics.degenerateNormals})`);
console.table(rows);
console.log(`At ${PRINT_HEIGHT_MM} mm tall, airtag at 1:1 (seed ${seed}): least shaft diameters; wall = 10th-percentile / median flesh thickness`);
console.table(printRows);
console.log(failures ? `\n${failures} of ${checks} checks FAILED` : `\nAll ${checks} checks passed (seed ${seed}).`);
process.exit(failures ? 1 : 0);
