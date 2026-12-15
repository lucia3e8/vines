// Tapered Bishop-frame swept tubes for every stem of a VinePlan, grown to the
// current `growth`: wood hardens (thickens) behind the advancing tip, the
// apex ends in a pointed living shoot bud, bases are capped, primary leaders
// are subtly fluted, and sweet pea tendrils coil into 3D corkscrews.
import { BufferGeometry, BufferAttribute } from 'three';
import { TAU, clamp, smoothstep, bishopFrames, sampleFrame } from '../sim/math3d.js';
import { MeshBuilder, ring, bridge, capStart, capEnd } from './mesh.js';

const WOODY = new Set(['leader', 'canopy', 'pendant', 'lateral', 'twig']);
const FLUTED = new Set(['leader', 'canopy']);
const SEGMENTS = { leader: 9, canopy: 9, pendant: 8, lateral: 8, twig: 6, tendril: 5 };
export const FLUTE_DEPTH = 0.045;

export const isTendril = (stem) => stem.kind === 'tendril';
export function stemProgress(stem, growth) {
  return clamp((growth - stem.birth) / Math.max(1e-6, stem.finish - stem.birth));
}

// Secondary thickening: 0 at the moment the tip passes, 1 once the wood at
// arc distance d has fully hardened.
function hardening(stem, d, growth, woody) {
  const age = growth - (stem.birth + (stem.finish - stem.birth) * d / stem.len);
  return woody ? smoothstep(0, 0.3, age) : smoothstep(0, 0.06, age);
}

// Radius of the stem at arc distance d (ignoring the tip cap) at `growth`.
export function stemRadius(stem, d, growth) {
  const woody = WOODY.has(stem.kind), s = d / stem.len, h = hardening(stem, d, growth, woody);
  const taper = woody ? 1 - 0.5 * Math.pow(s, 1.3) : 1 - 0.3 * s;
  const flare = stem.kind === 'leader' ? 1 + 0.3 * Math.exp(-d / 0.1) : 1;
  return stem.radius * taper * flare * (woody ? 0.42 + 0.58 * h : 0.55 + 0.45 * h);
}

const _p = [0, 0, 0], _n = [0, 0, 0], _b = [0, 0, 0];
function frameAt(stem, d) {
  const D = stem.distances;
  let lo = 0, hi = D.length - 1;
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (D[m] <= d) lo = m; else hi = m; }
  const f = clamp((d - D[lo]) / (D[hi] - D[lo] || 1)), g = 1 - f;
  const P0 = stem.pts[lo], P1 = stem.pts[hi], N0 = stem.normals[lo], N1 = stem.normals[hi], B0 = stem.binormals[lo], B1 = stem.binormals[hi];
  for (let k = 0; k < 3; k++) { _p[k] = P0[k] * g + P1[k] * f; _n[k] = N0[k] * g + N1[k] * f; _b[k] = B0[k] * g + B1[k] * f; }
  const ln = Math.hypot(_n[0], _n[1], _n[2]) || 1, lb = Math.hypot(_b[0], _b[1], _b[2]) || 1;
  for (let k = 0; k < 3; k++) { _n[k] /= ln; _b[k] /= lb; }
}

// Append one stem, grown to `growth`, as a watertight tube. Returns false if
// the stem is not born yet.
export function buildStem(b, stem, growth) {
  if (isTendril(stem)) return buildTendril(b, stem, growth);
  const u = stemProgress(stem, growth);
  if (u <= 0) return false;
  const woody = WOODY.has(stem.kind), fluted = FLUTED.has(stem.kind), segs = SEGMENTS[stem.kind] ?? 6;
  const grown = u * stem.len, tipRadius = stemRadius(stem, grown, growth);
  // Woody shoots end in a pointed apical bud (longer while still extending);
  // stalks that carry an organ end in a short rounded cap inside its base.
  const tipLength = Math.min(0.7 * grown, tipRadius * (woody ? (u < 1 ? 6.5 : 4.5) : 1.6));
  const bodyEnd = grown - tipLength, tipRings = woody ? 4 : 2;
  const addRing = (c, N, B, d, k) => {
    const r = stemRadius(stem, d, growth) * k;
    return fluted
      ? ring(b, c, N, B, segs, r, FLUTE_DEPTH * hardening(stem, d, growth, true), 1.7 * d)
      : ring(b, c, N, B, segs, r);
  };
  const pole = b.vertex(stem.pts[0][0], stem.pts[0][1], stem.pts[0][2]);
  let previous = addRing(stem.pts[0], stem.normals[0], stem.binormals[0], 0, 1);
  capStart(b, pole, previous, segs);
  const D = stem.distances, slack = 0.25 * (D[1] - D[0]);
  for (let i = 1; i < D.length && D[i] < bodyEnd - slack; i++) {
    const current = addRing(stem.pts[i], stem.normals[i], stem.binormals[i], D[i], 1);
    bridge(b, previous, current, segs);
    previous = current;
  }
  for (let k = 0; k < tipRings; k++) {
    const tau = 1 - k / tipRings, d = grown - tipLength * tau;
    // tau = 1 where the cap meets the shaft, 0 at the apex.
    const profile = woody
      ? Math.pow(Math.sin(tau * Math.PI / 2), 0.85) * (1 + 0.3 * Math.sin(Math.PI * tau) ** 2)
      : Math.sqrt(1 - (1 - tau) * (1 - tau));
    frameAt(stem, d);
    const current = addRing(_p, _n, _b, d, profile);
    bridge(b, previous, current, segs);
    previous = current;
  }
  frameAt(stem, grown);
  capEnd(b, previous, b.vertex(_p[0], _p[1], _p[2]), segs);
  return true;
}

// Centerline of a tendril at progress u: it reaches out nearly straight along
// its axis curve, then winds into a helix whose coil count and radius follow
// coilFactor = smoothstep(0.22, 1, u). Coiling also draws the tip back in,
// as a real tendril shortens while it winds. Coils tighten toward the tip.
export function tendrilCenterline(stem, u) {
  const c = stem.coil, coil = smoothstep(0.22, 1.0, u);
  const n = 14 + Math.ceil(c.turns * coil * 14), pts = [];
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * u, q = clamp((a - c.start) / (1 - c.start));
    const f = sampleFrame(stem, a < c.start ? a : c.start + (a - c.start) * (1 - 0.4 * coil));
    const radius = c.radius * coil * smoothstep(0, 0.18, q) * (1 - 0.45 * q) * (1 + 0.18 * Math.sin(TAU * (1.3 * q + c.wobble)));
    const angle = c.hand * TAU * c.turns * coil * q + TAU * c.wobble;
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
    pts.push([f.p[0] + f.N[0] * x + f.B[0] * y, f.p[1] + f.N[1] * x + f.B[1] * y, f.p[2] + f.N[2] * x + f.B[2] * y]);
  }
  return pts;
}

export function buildTendril(b, stem, growth) {
  const u = stemProgress(stem, growth);
  if (u <= 0) return false;
  const pts = tendrilCenterline(stem, u), n = pts.length - 1, segs = SEGMENTS.tendril;
  const frames = bishopFrames(pts, stem.normals[0]);
  const thick = stem.radius * (0.6 + 0.4 * smoothstep(0, 0.5, u));
  const pole = b.vertex(pts[0][0], pts[0][1], pts[0][2]);
  let previous = -1;
  for (let k = 0; k < n; k++) {
    const s = k / n, r = thick * (1 - 0.72 * s) * (k === n - 1 ? 0.6 : 1);
    const current = ring(b, pts[k], frames.normals[k], frames.binormals[k], segs, r);
    if (previous < 0) capStart(b, pole, current, segs); else bridge(b, previous, current, segs);
    previous = current;
  }
  capEnd(b, previous, b.vertex(pts[n][0], pts[n][1], pts[n][2]), segs);
  return true;
}

// Merge every born stem accepted by `pick` into one welded buffer (positions,
// smooth normals, indices) — cheap enough to redo on every scrub frame.
export function mergeStems(stems, growth, builder = new MeshBuilder(), pick = null) {
  builder.reset();
  let visible = 0;
  for (const stem of stems) if ((!pick || pick(stem)) && buildStem(builder, stem, growth)) visible++;
  builder.computeNormals();
  builder.visible = visible;
  return builder;
}

export function builderGeometry(builder) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(builder.pos.slice(0, builder.nv * 3), 3));
  geometry.setAttribute('normal', new BufferAttribute(builder.nrm.slice(0, builder.nv * 3), 3));
  geometry.setIndex(new BufferAttribute(builder.idx.slice(0, builder.ni), 1));
  return geometry;
}

export function stemsGeometry(stems, growth, pick = null) {
  return builderGeometry(mergeStems(stems, growth, new MeshBuilder(), pick));
}
