// Sculptural organ meshes. One matte colour means every detail is form:
// each generator returns a CLOSED SOLID (upper skin + lower skin stitched at a
// knife-edge margin, thick at the petiole and midrib) in organ-local space
//   +X = forward, +Y = right, +Z = up        (forward x right = up, as grow3d)
// and is deterministic in (organ, unfurl). Topology never depends on unfurl,
// so an unfolding organ only rewrites vertex positions.
import { BufferGeometry, BufferAttribute } from 'three';
import { TAU, clamp, lerp, smoothstep, mulberry32 } from '../sim/math3d.js';
import { MeshBuilder, Sheet, shell, spindle } from './mesh.js';
import { ivyLattice, leafLattice, spanProfile, cupRadius } from './contours.js';

const { PI, sin, cos, abs, pow, exp, min, max, sqrt } = Math;
const S = new Sheet();
const _o = { x: 0, y: 0, z: 0, top: 0, bot: 0 };

// Shared unfolding law: conduplicate fold amount and overall size.
const foldOf = (unfurl) => pow(1 - smoothstep(0, 1, unfurl), 1.4);
const sizeOf = (unfurl, power = 0.62) => pow(clamp(unfurl, 1e-4, 1), power);

// ---- Sheet helpers -------------------------------------------------------------
// (s, t) petal: s runs base -> tip, t ∈ [-1, 1] across. Either end may
// collapse to a single pole vertex. The whole perimeter is margin.
function petal(b, nu, nv, basePole, tipPole, fn, flip = false) {
  S.reset(false);
  const W = 2 * nv + 1;
  for (let i = 0; i <= nu; i++) {
    const s = i / nu;
    if ((i === 0 && basePole) || (i === nu && tipPole)) {
      fn(s, 0, _o);
      S.row(S.add(_o.x, _o.y, _o.z, 1, 0, 0), 1);
      continue;
    }
    const first = S.n;
    for (let j = -nv; j <= nv; j++) {
      fn(s, j / nv, _o);
      S.add(_o.x, _o.y, _o.z, j === -nv || j === nv || i === 0 || i === nu ? 1 : 0, _o.top, _o.bot);
    }
    S.row(first, W);
  }
  shell(b, S, flip);
}

// Solid-walled cup about +X: a pole, then rings out to a free rim. The outer
// and inner skins meet at the rim, so the wall has real thickness.
function cup(b, segs, rings, pole, wall, fn) {
  S.reset(true);
  S.row(S.add(pole[0], pole[1], pole[2], 0, wall, wall), 1);
  for (let i = 1; i <= rings; i++) {
    const first = S.n;
    for (let j = 0; j < segs; j++) {
      fn(i / rings, TAU * j / segs, _o);
      S.add(_o.x, _o.y, _o.z, i === rings ? 1 : 0, _o.top, _o.bot);
    }
    S.row(first, segs);
  }
  shell(b, S, false);
}

const tooth5 = (th) => 1 - abs(((th * 5 / TAU) % 1) - 0.5) * 2;      // crisp: 0 in the sinus, 1 at the tip
const lobe5 = (th) => pow(0.5 + 0.5 * cos(5 * th), 0.6);             // rounded scallop

// ---- Common ivy: five-lobed palmate leaf ---------------------------------------
// Radial lattice whose rays to the five lobe apexes are the primary veins:
// ridge underneath, channel on top, pillowed (bullate) lamina between veins,
// longitudinal arch, transverse V-cupping, conduplicate unfolding.
export function ivyLeaf(b, o, unfurl) {
  const lat = ivyLattice(), { K: rays, R, count, uv, rho, vein, dome, theta } = lat;
  const fold = foldOf(unfurl), k = o.length * sizeOf(unfurl);
  const aspect = (o.width / o.length) / 1.22, phase = (o.seed % 1000) * 0.00628;
  const phi = 1.22 * fold, cs = cos(phi), sn = sin(phi);
  S.reset(true);
  for (let i = 0; i < count; i++) {
    const X = uv[2 * i] / 1.04, v = uv[2 * i + 1], r = rho[i], side = Math.sign(v), a = abs(v) * aspect, vn = abs(v) / 0.61;
    let zl = 0.075 * pow(vn, 1.4) + 0.024 * dome[i] * sin(PI * r) - 0.011 * vein[i] * (1 - 0.5 * r);
    zl += 0.012 * (1 + fold) * r * r * sin(5 * theta[i] + phase) * smoothstep(0, 0.12, vn);
    const y = side * (a * cs - zl * sn);
    const z = a * sn + zl * cs + 0.10 * X - 0.16 * X * X - 0.25 * fold * X * abs(X);
    const thick = 0.007 + 0.012 * pow(1 - r, 1.5) + 0.02 * exp(-((r / 0.28) ** 2));
    const top = max(0.0015, thick / 2 - 0.35 * thick * vein[i]);
    const bot = thick / 2 + 0.017 * vein[i] * (1 - 0.6 * r);
    S.add((X + 0.18 * fold * a) * k, y * k, z * k, r >= 1 ? 1 : 0, top * k, bot * k);
  }
  S.row(0, 1);
  for (let m = 0; m < R; m++) S.row(1 + m * rays, rays);
  shell(b, S, true);
}

// ---- Ribbed leaves: pea leaflet and cathedral bells leaf ------------------------
function ribbedLeaf(b, o, unfurl, c) {
  const lat = leafLattice(c.species, c.nv), { n, W, count, uv, tau, side, vein, margin } = lat;
  const fold = foldOf(unfurl), k = o.length * sizeOf(unfurl);
  const aspect = (o.width / o.length) / c.vSpan;
  const phi = lerp(c.openAngle, c.closedAngle, fold), cs = cos(phi), sn = sin(phi);
  S.reset(false);
  for (let i = 0; i < count; i++) {
    const X = uv[2 * i] / c.uMax, t = tau[i], sg = side[i], a = sg ? abs(uv[2 * i + 1]) * aspect : 0;
    const midrib = exp(-((t / 0.2) ** 2));
    const rib = t > 0 ? (vein[i] ? 1 : -0.7) * sin(PI * pow(t, 0.8)) : 0;
    const zl = -c.recurve * a * a - c.trough * midrib + (c.pleat + c.pleatFold * fold) * rib;
    const y = sg * (a * cs - zl * sn);
    const z = a * sn + zl * cs + c.arch[0] * X - c.arch[1] * X * X - c.droop * smoothstep(0.55, 1, X) ** 2 - 0.2 * fold * X * X;
    const thick = c.thick * (0.45 + 0.55 * (1 - t)) * (1 - 0.4 * clamp(X)) + 0.014 * exp(-((X / 0.18) ** 2));
    const top = thick / 2 * (1 - c.groove * midrib);
    const bot = thick / 2 + c.keel * midrib * (1 - 0.6 * clamp(X)) + c.veinRidge * vein[i] * (1 - t * t);
    S.add((X + 0.12 * fold * a) * k, y * k, z * k, margin[i], top * k, bot * k);
  }
  S.row(0, 1);
  for (let r = 0; r < n; r++) S.row(1 + r * W, W);
  S.row(count - 1, 1);
  shell(b, S, true);
}

// Smooth oval leaflet: crisp V-fold along the midrib, subtle pinnate ribs,
// opening from a clam-like conduplicate blade (~75° per side).
const PEA_LEAF = {
  species: 'pea', nv: 4, uMax: 1.07, vSpan: 1.02, openAngle: 0.3, closedAngle: 1.31,
  recurve: 0.25, trough: 0, pleat: 0.005, pleatFold: 0.006, arch: [0.10, 0.14], droop: 0,
  thick: 0.016, groove: 0.5, keel: 0.012, veinRidge: 0.004,
};
export const peaLeaflet = (b, o, unfurl) => ribbedLeaf(b, o, unfurl, PEA_LEAF);

// Serrated ovate-lanceolate leaf: deep midrib trough with an underside keel,
// herringbone feather veins, drooping tip, opening from a pleated spear.
const BELL_LEAF = {
  species: 'bell', nv: 5, uMax: 1.08, vSpan: 1.02, openAngle: 0.2, closedAngle: 1.4,
  recurve: 0.1, trough: 0.016, pleat: 0.008, pleatFold: 0.03, arch: [0.12, 0.2], droop: 0.035,
  thick: 0.016, groove: 0.6, keel: 0.02, veinRidge: 0.007,
};
export const bellLeaf = (b, o, unfurl) => ribbedLeaf(b, o, unfurl, BELL_LEAF);

// ---- Sweet pea flower (papilionaceous) -----------------------------------------
// Faces +X; the banner rises toward +Z. Calyx cup, pleated banner that lifts
// and reflexes back, two cupped wings that spread, keel boat between them.
const BANNER_STEPS = 24;
const _bx = new Float64Array(BANNER_STEPS + 1), _bz = new Float64Array(BANNER_STEPS + 1), _bpsi = new Float64Array(BANNER_STEPS + 1);

export function peaFlower(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Wn = o.width / o.length, open = smoothstep(0.2, 1, unfurl);

  // Calyx: five-toothed cup.
  cup(b, 20, 5, [-0.06 * k, 0, 0], 0.004 * k, (s, th, out) => {
    const tooth = tooth5(th), ext = s > 0.6 ? (s - 0.6) / 0.4 : 0;
    const r = (0.045 + 0.045 * sin(PI / 2 * min(1, s * 1.25)) - 0.014 * ext * tooth) * k;
    out.x = (-0.06 + 0.2 * s + 0.1 * tooth * ext) * k; out.y = r * cos(th); out.z = r * sin(th);
    out.top = out.bot = 0.004 * k;
  });

  // Banner midline in the XZ plane: a short forward claw, then the blade
  // turning up by `alpha` and reflexing by `reflex` as the flower opens.
  const alpha = lerp(0.2, 1.75, open), reflex = lerp(-0.5, 0.55, open), length = 0.78;
  let x = 0.05, z = 0.035;
  for (let m = 0; m <= BANNER_STEPS; m++) {
    const s = m / BANNER_STEPS, psi = alpha * smoothstep(0.06, 0.5, s) + reflex * smoothstep(0.45, 1, s);
    _bx[m] = x; _bz[m] = z; _bpsi[m] = psi;
    x += cos(psi) * length / BANNER_STEPS; z += sin(psi) * length / BANNER_STEPS;
  }
  const gamma = lerp(1.25, -0.3, open);          // halves wrap down over the keel, later reflex back
  petal(b, 12, 8, false, false, (s, t, out) => {
    const a = abs(t), se = s * (1 - 0.10 * exp(-((t / 0.22) ** 2)) - 0.28 * a * a * a);   // notched, heart-shaped top
    const f = se * BANNER_STEPS, m = min(BANNER_STEPS - 1, Math.floor(f)), g = f - m;
    const cx = lerp(_bx[m], _bx[m + 1], g), cz = lerp(_bz[m], _bz[m + 1], g), psi = lerp(_bpsi[m], _bpsi[m + 1], g);
    const hw = 0.5 * Wn * (0.14 + 0.86 * smoothstep(0.04, 0.6, se)) * lerp(0.8, 1, open);
    const curl = gamma * a, flat = abs(gamma) < 1e-3;
    const y = Math.sign(t) * hw * (flat ? a : sin(curl) / gamma);
    const off = -hw * (flat ? 0 : (1 - cos(curl)) / gamma) + 0.02 * se * cos(3 * PI * t) * (0.35 + 0.65 * open);
    out.x = (cx - sin(psi) * off) * k; out.y = y * k; out.z = (cz + cos(psi) * off) * k;
    out.top = out.bot = (0.005 + 0.006 * (1 - s)) * k;
  });

  // Wings: cupped ovals flanking the keel.
  const spread = lerp(0.06, 0.4, open), cw = cos(spread), sw = sin(spread);
  for (const sg of [-1, 1]) {
    petal(b, 8, 4, true, true, (s, t, out) => {
      const a = 0.5 * s, h = 0.15 * pow(sin(PI * pow(s, 0.75)), 0.8) * lerp(0.75, 1, open);
      const bulge = 0.045 * (1 - t * t) * sin(PI * s);
      out.x = (0.1 + cw * a - sw * bulge) * k;
      out.y = sg * (0.028 + sw * a + cw * bulge) * k;
      out.z = (t * h + 0.06 * s + 0.04 * s * s * open) * k;
      out.top = out.bot = 0.0045 * k;
    }, sg > 0);
  }

  // Keel: boat-shaped hull, prow curving upward.
  petal(b, 8, 4, true, true, (s, t, out) => {
    const beam = 0.04 * pow(sin(PI * pow(s, 0.8)), 0.7), depth = 0.10 * pow(sin(PI * pow(s, 0.85)), 0.6);
    const angle = t * PI / 2 * 0.92;
    out.x = (0.1 + 0.5 * s) * k; out.y = beam * sin(angle) * k;
    out.z = (-0.045 - 0.03 * sin(PI * s) + 0.2 * pow(s, 2.5) - depth * cos(angle)) * k;
    out.top = out.bot = 0.005 * k;
  });
}

// ---- Cathedral bells flower (fluted hanging bell) --------------------------------
// Axis +X (the plan aims it downward). Ruffled calyx collar, thick-walled
// campanulate cup with 5 pleats and 5 flared rim lobes that opens from a
// pinched 5-ribbed lantern bud, curved style and 5 stamens with anthers.
export function bellFlower(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Rn = 0.5 * o.width / o.length;
  const open = smoothstep(0.15, 1, unfurl), body = lerp(0.6, 0.9, open), emerge = smoothstep(0.35, 1, unfurl);

  // Calyx: five leafy lobes forming a ruffled saucer.
  const hug = lerp(0.62, 1, open);
  cup(b, 20, 4, [-0.012 * k, 0, 0], 0.005 * k, (s, th, out) => {
    const r = Rn * (0.2 + 0.62 * s) * hug * (1 - 0.32 * s * (1 - lobe5(th))) * k;
    out.x = (-0.012 + 0.15 * pow(s, 1.5) * (2 - hug) + 0.02 * s * cos(10 * th)) * k;
    out.y = r * cos(th); out.z = r * sin(th);
    out.top = out.bot = 0.005 * k;
  });

  // Corolla: 40 x 14 solid wall; Underleaf's radius law r = .13 + .44 u².
  cup(b, 40, 14, [0, 0, 0], 0.0075 * k, (s, th, out) => {
    const lam = lobe5(th), w = smoothstep(0.75, 1, s);
    const opened = Rn * 0.88 * cupRadius(s) / cupRadius(1);
    const closed = Rn * (0.1 + 0.48 * pow(sin(PI * s), 0.9)) * (1 - 0.75 * pow(s, 6));
    const pleat = lerp(0.2, 0.07, open) * cos(5 * th) * smoothstep(0, 0.2, s) * lerp(1, 1 - 0.6 * w, open);
    const r = (lerp(closed, opened, open) * (1 + pleat) + open * Rn * 0.14 * lam * w * w) * k;
    out.x = (body * (0.02 + 0.98 * pow(s, 0.9)) + 0.07 * lam * w * lerp(0.3, 1, open) - 0.035 * open * lam * smoothstep(0.92, 1, s)) * k;
    out.y = r * cos(th); out.z = r * sin(th);
    out.top = out.bot = (0.0035 + 0.004 * (1 - s)) * k;
  });

  // Style: slender, gently curved, with a swollen stigma.
  const styleTip = body * (0.3 + 0.82 * emerge);
  spindle(b, 6, 7,
    (q) => [(0.06 + (styleTip - 0.06) * q) * k, 0, 0.06 * emerge * q * q * k],
    (q) => (0.011 - 0.005 * q + 0.006 * exp(-(((q - 0.93) / 0.05) ** 2))) * k);

  // Stamens: curved filaments tipped with ellipsoidal anthers.
  for (let i = 0; i < 5; i++) {
    const th = (i + 0.5) * TAU / 5, cy = cos(th), cz = sin(th);
    const tip = body * (0.28 + (0.6 + 0.04 * ((i * 2) % 3)) * emerge);
    const at = (q) => {
      const rho = Rn * (0.08 + 0.2 * emerge * q * q);
      return [(0.06 + (tip - 0.06) * q) * k, cy * rho * k, (cz * rho + 0.05 * emerge * q * q) * k];
    };
    spindle(b, 6, 6, at, (q) => (0.008 - 0.003 * q) * k);
    const c = at(1), al = Math.hypot(0.25, 1), ax = 0.25 / al, ay = -cz / al, az = cy / al;
    const half = 0.028 * (0.5 + 0.5 * emerge) * k, fat = 0.013 * (0.5 + 0.5 * emerge) * k;
    spindle(b, 6, 3,
      (q) => [c[0] + ax * (2 * q - 1) * half, c[1] + ay * (2 * q - 1) * half, c[2] + az * (2 * q - 1) * half],
      (q) => fat * pow(sin(PI * q), 0.6), [1, 0, 0]);
  }
}

// ---- Common ivy umbel ------------------------------------------------------------
// Swollen receptacle, 9–11 tapered pedicels fanning out, 5-faceted domed florets.
export function ivyUmbel(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), open = smoothstep(0, 1, unfurl);
  const rand = mulberry32(o.seed), count = 9 + (o.seed % 3), hub = 0.13;
  spindle(b, 8, 4, (q) => [0.2 * q * k, 0, 0], (q) => 0.075 * k * pow(sin(PI * q), 0.6));
  const reach = lerp(0.3, 1, open), floret = lerp(0.55, 1, open);
  for (let i = 0; i < count; i++) {
    const polar = Math.acos(1 - (i + 0.5) / count * (1 - cos(1.95))) * reach, az = i * 2.39996 + rand() * 0.4;
    const d = [cos(polar), sin(polar) * cos(az), sin(polar) * sin(az)];
    const len = 0.34 * reach * (0.88 + 0.24 * rand()), hint = abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const along = (a) => [(hub + d[0] * a) * k, d[1] * a * k, d[2] * a * k];
    spindle(b, 5, 3, (q) => along(len * q), (q) => (0.016 - 0.007 * q) * k, hint);
    spindle(b, 5, 4, (q) => along(len - 0.012 + 0.09 * floret * q),
      (q) => 0.05 * floret * k * pow(sin(PI * pow(q, 0.55)), 0.7), hint);
  }
}

// ---- Buds --------------------------------------------------------------------------
// Pointed teardrop (Underleaf's bud silhouette revolved) with 3–5 twisted
// petal seams and a hugging five-sepal cup.
let budPeak = 0;
function budProfile(q) {
  if (!budPeak) for (let i = 1; i < 40; i++) budPeak = max(budPeak, spanProfile('bud', i / 40).half);
  return max(0.02, spanProfile('bud', q).half / budPeak);
}
const BUD_STYLE = {
  ivy: { seams: 4, segs: 24, twist: 1.2, depth: 0.06 },
  pea: { seams: 3, segs: 24, twist: 1.9, depth: 0.08 },
  bell: { seams: 5, segs: 20, twist: 0.5, depth: 0.14 },
};
export function bud(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Rn = 0.5 * o.width / o.length;
  const c = BUD_STYLE[o.species] ?? BUD_STYLE.pea, slim = lerp(0.7, 1, smoothstep(0, 1, unfurl));
  spindle(b, c.segs, 11, (q) => [q * k, 0, 0],
    (q, th) => 0.9 * Rn * slim * budProfile(q) * (1 + c.depth * cos(c.seams * (th - c.twist * q))) * k);
  cup(b, 20, 4, [-0.015 * k, 0, 0], 0.004 * k, (s, th, out) => {
    const q = 0.3 * s + 0.14 * tooth5(th) * s * s;
    const r = (0.9 * Rn * slim * budProfile(max(q, 0.03)) * 1.12 * sqrt(s) + 0.012 * s) * k;
    out.x = (q - 0.012 * (1 - s)) * k; out.y = r * cos(th); out.z = r * sin(th);
    out.top = out.bot = 0.004 * k;
  });
}

// ---- Dispatch ------------------------------------------------------------------------
const GENERATORS = {
  'ivy:leaf': ivyLeaf, 'pea:leaf': peaLeaflet, 'bell:leaf': bellLeaf,
  'pea:flower': peaFlower, 'bell:flower': bellFlower, 'ivy:umbel': ivyUmbel,
};
export function organGenerator(organ) {
  if (organ.kind === 'bud') return bud;
  const g = GENERATORS[`${organ.species}:${organ.kind}`];
  if (!g) throw new Error(`No 3D generator for ${organ.species}:${organ.kind}`);
  return g;
}
export const organGroup = (organ) => (organ.kind === 'leaf' ? 'Leaves' : organ.kind === 'bud' ? 'Buds' : 'Flowers');

// Build one organ into `builder` (reset first) in local space, with normals.
export function buildOrgan(organ, unfurl, builder = new MeshBuilder()) {
  builder.reset();
  organGenerator(organ)(builder, organ, clamp(unfurl, 1e-3, 1));
  return builder.computeNormals();
}

// Organ + unfurl -> standalone BufferGeometry in organ-local space.
export function organGeometry(organ, unfurl) {
  const m = buildOrgan(organ, unfurl), geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(m.pos.slice(0, m.nv * 3), 3));
  geometry.setAttribute('normal', new BufferAttribute(m.nrm.slice(0, m.nv * 3), 3));
  geometry.setIndex(new BufferAttribute(m.idx.slice(0, m.ni), 1));
  return geometry;
}
