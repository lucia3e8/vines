// Succulent organ sculpture. One matte colour means every detail is form: each
// generator returns CLOSED SOLIDS with real flesh on them (flat-to-cupped
// upper face, deep keeled belly, rounded rim, pointed apex) in organ-local
// space
//   +X = forward, +Y = right, +Z = up        (forward x right = up, as grow3d)
// and is deterministic in (organ, unfurl). Topology never depends on unfurl,
// so an unfolding organ only rewrites vertex positions.
import { BufferGeometry, BufferAttribute } from 'three';
import { TAU, clamp, lerp, smoothstep, mulberry32 } from '../sim/math3d.js';
import { MeshBuilder, Sheet, shell, spindle, fleshy } from './mesh.js';
import { ivyLattice, leafLattice } from './contours.js';

const { PI, sin, cos, abs, pow, exp, min, max, sqrt } = Math;
const S = new Sheet();
const _o = { x: 0, y: 0, z: 0, top: 0, bot: 0 };

// Shared unfolding law: conduplicate fold amount and overall size.
const foldOf = (unfurl) => pow(1 - smoothstep(0, 1, unfurl), 1.4);
const sizeOf = (unfurl, power = 0.62) => pow(clamp(unfurl, 1e-4, 1), power);
// Succulent belly across a blade: full over the midrib, rounding off fast
// toward the margin.
const belly = (t) => pow(max(0, 1 - t * t), 0.65);

// ---- Sheet helpers -------------------------------------------------------------
// (s, t) petal: s runs base -> tip, t in [-1, 1] across. Either end may
// collapse to a single pole vertex. The whole perimeter is a rounded rim.
function petal(b, nu, nv, basePole, tipPole, fn, flip = false) {
  S.reset(false, `petal:${nu}:${nv}:${+basePole}${+tipPole}`);
  const W = 2 * nv + 1;
  for (let i = 0; i <= nu; i++) {
    const s = i / nu;
    if ((i === 0 && basePole) || (i === nu && tipPole)) {
      fn(s, 0, _o);
      S.row(S.add(_o.x, _o.y, _o.z, 1, _o.top, _o.bot), 1);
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

// Thick-walled cup about +X: a pole, then rings out to a free rolled lip.
// `top` thickens the wall outward, `bot` inward.
function cup(b, segs, rings, fn) {
  S.reset(true, `cup:${segs}:${rings}`);
  fn(0, 0, _o);
  S.row(S.add(_o.x, 0, 0, 0, _o.top, _o.bot), 1);
  for (let i = 1; i <= rings; i++) {
    const first = S.n;
    for (let j = 0; j < segs; j++) {
      fn(i / rings, TAU * j / segs, _o);
      S.add(_o.x, _o.y, _o.z, i === rings ? 1 : 0, _o.top, _o.bot);
    }
    S.row(first, segs);
  }
  shell(b, S, false, { rings: 3 });
}

// Echeveria-like star of five keeled sepals about +X. path(q) -> [x, r] is the
// course of each sepal's midline in the half-plane through the axis.
function star(b, phase, path, half, thick) {
  for (let i = 0; i < 5; i++) {
    const th = phase + TAU * i / 5, cy = cos(th), cz = sin(th);
    fleshy(b, 8, 6, (q) => { const [x, r] = path(q); return [x, cy * r, cz * r]; },
      [0.6, -cy, -cz], (q) => half * pow(sin(PI * pow(0.06 + 0.94 * q, 0.72)), 0.75),
      (q) => thick * 0.4 * pow(sin(PI * (0.08 + 0.92 * q)), 0.5), (q) => thick * pow(sin(PI * pow(0.06 + 0.94 * q, 0.7)), 0.6));
  }
}

const lobe5 = (th) => pow(0.5 + 0.5 * cos(5 * th), 0.6);             // rounded scallop
const flute5 = (th) => pow(abs(cos(2.5 * th)), 0.8);                 // plump ribs, crisp valleys
// Radius of a regular pentagon of unit circumradius, softened toward a circle.
const penta = (th, k) => {
  const a = ((th * 5 / TAU) % 1 + 1) % 1 * TAU / 5 - PI / 5;
  return lerp(1, cos(PI / 5) / cos(a), k);
};

// ---- Common ivy: five-lobed palmate leaf ---------------------------------------
// Radial lattice whose rays to the five lobe apexes are the primary veins:
// bold ridge underneath, sunken channel on top, pillowed lobes between veins
// and a fleshy belly rolling over into a rounded rim.
export function ivyLeaf(b, o, unfurl) {
  const lat = ivyLattice(), { K: rays, R, count, uv, rho, vein, dome, theta } = lat;
  const fold = foldOf(unfurl), k = o.length * sizeOf(unfurl);
  const aspect = (o.width / o.length) / 1.22, phase = (o.seed % 1000) * 0.00628;
  const phi = 0.95 * fold, cs = cos(phi), sn = sin(phi);
  S.reset(true, 'ivy');
  for (let i = 0; i < count; i++) {
    const X = uv[2 * i] / 1.04, v = uv[2 * i + 1], r = rho[i], side = Math.sign(v), a = abs(v) * aspect, vn = abs(v) / 0.61;
    let zl = 0.11 * pow(vn, 1.5);
    zl += 0.014 * (1 + fold) * r * r * sin(5 * theta[i] + phase) * smoothstep(0, 0.12, vn);
    const y = side * (a * cs - zl * sn);
    const z = a * sn + zl * cs + 0.12 * X - 0.22 * X * X - 0.2 * fold * X * abs(X);
    const pillow = dome[i] * sin(PI * min(1, 0.12 + 0.88 * r));
    const top = 0.038 + 0.042 * pillow - 0.03 * vein[i] * smoothstep(1, 0.8, r);
    const bot = 0.038 + 0.046 * belly(r) + 0.012 * pillow + 0.028 * vein[i] * (1 - 0.6 * r);
    S.add((X + 0.15 * fold * a) * k, y * k, z * k, r >= 1 ? 1 : 0, top * k, bot * k);
  }
  S.row(0, 1);
  for (let m = 0; m < R; m++) S.row(1 + m * rays, rays);
  shell(b, S, true);
}

// ---- Ribbed leaves: pea leaflet and cathedral bells leaf ------------------------
function ribbedLeaf(b, o, unfurl, c) {
  const lat = leafLattice(c.species, c.nv), { n, W, count, uv, tau, side, vein, margin, row } = lat;
  const fold = foldOf(unfurl), k = o.length * sizeOf(unfurl);
  const aspect = (o.width / o.length) / c.vSpan;
  const phi = lerp(c.openAngle, c.closedAngle, fold), cs = cos(phi), sn = sin(phi);
  S.reset(false, c.species);
  for (let i = 0; i < count; i++) {
    const X = uv[2 * i] / c.uMax, t = tau[i], sg = side[i], a = sg ? abs(uv[2 * i + 1]) * aspect : 0;
    const midrib = exp(-((t / 0.22) ** 2)), along = pow(sin(PI * clamp(0.1 + 0.85 * row[i])), 0.6);
    const rib = t > 0 ? (vein[i] ? 1 : -0.7) * sin(PI * pow(t, 0.8)) : 0;
    const zl = -c.recurve * a * a + c.pleat * rib * 0.5;
    const y = sg * (a * cs - zl * sn);
    const z = a * sn + zl * cs + c.arch[0] * X - c.arch[1] * X * X - c.droop * smoothstep(0.55, 1, X) ** 2 - 0.2 * fold * X * X;
    const tip = i === 0 || i === count - 1 ? 0.75 : 1;
    const top = tip * (c.rim + c.pillow * along * sin(PI * t) ** 0.8 + c.pleat * rib - c.groove * midrib * along);
    const bot = tip * c.rim + along * (c.belly * belly(t) + c.keel * midrib) + c.veinRidge * vein[i] * (1 - t * t);
    S.add((X + 0.12 * fold * a) * k, y * k, z * k, margin[i], max(0.012, top) * k, bot * k);
  }
  S.row(0, 1);
  for (let r = 0; r < n; r++) S.row(1 + r * W, W);
  S.row(count - 1, 1);
  shell(b, S, true);
}

// Jade-plant leaflet: a fat smooth oval, gently V-cupped above with a soft
// midrib crease, deeply convex and keeled below.
const PEA_LEAF = {
  species: 'pea', nv: 3, uMax: 1.07, vSpan: 1.02, openAngle: 0.2, closedAngle: 0.95,
  recurve: 0.12, pleat: 0, arch: [0.12, 0.2], droop: 0,
  rim: 0.05, pillow: 0.03, groove: 0.034, belly: 0.085, keel: 0.02, veinRidge: 0,
};
export const peaLeaflet = (b, o, unfurl) => ribbedLeaf(b, o, unfurl, PEA_LEAF);

// Serrated ovate leaf: rounded fleshy teeth, deep midrib groove, pillowed
// herringbone panels and a thick keeled underside.
const BELL_LEAF = {
  species: 'bell', nv: 4, uMax: 1.08, vSpan: 1.02, openAngle: 0.26, closedAngle: 1.0,
  recurve: 0.15, pleat: 0.02, arch: [0.16, 0.28], droop: 0.03,
  rim: 0.04, pillow: 0.034, groove: 0.04, belly: 0.06, keel: 0.03, veinRidge: 0.016,
};
export const bellLeaf = (b, o, unfurl) => ribbedLeaf(b, o, unfurl, BELL_LEAF);

// ---- Sweet pea flower (papilionaceous) -----------------------------------------
// Faces +X; the banner rises toward +Z. Five-toothed calyx star, thick pillowed
// heart-shaped banner that lifts and reflexes, two plump cupped wings, and a
// solid keel prow nestled between them.
const BANNER_STEPS = 24;
const _bx = new Float64Array(BANNER_STEPS + 1), _bz = new Float64Array(BANNER_STEPS + 1), _bpsi = new Float64Array(BANNER_STEPS + 1);

export function peaFlower(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Wn = o.width / o.length, open = smoothstep(0.2, 1, unfurl);

  // Calyx: swollen receptacle and a star cup of five fleshy teeth.
  spindle(b, 10, 4, (q) => [(-0.12 + 0.3 * q) * k, 0, 0], (q) => 0.105 * pow(sin(PI * q), 0.55) * k);
  star(b, PI / 2, (q) => [(-0.09 + 0.34 * q) * k, (0.05 + 0.13 * pow(sin(PI / 2 * q), 0.8) + 0.05 * open * q * q * q) * k], 0.1 * k, 0.07 * k);

  // Banner midline in the XZ plane: a short forward claw, then the blade
  // turning up by `alpha` and reflexing by `reflex` as the flower opens.
  const alpha = lerp(0.25, 1.62, open), reflex = lerp(-0.5, 0.5, open), length = 0.8;
  let x = 0.06, z = 0.05;
  for (let m = 0; m <= BANNER_STEPS; m++) {
    const s = m / BANNER_STEPS, psi = alpha * smoothstep(0.02, 0.42, s) + reflex * smoothstep(0.5, 1, s);
    _bx[m] = x; _bz[m] = z; _bpsi[m] = psi;
    x += cos(psi) * length / BANNER_STEPS; z += sin(psi) * length / BANNER_STEPS;
  }
  // Halves wrap down over the keel in bud; open, the face cups forward in the
  // middle and its outer margins roll back.
  const gamma = lerp(1.2, 0.35, open);
  petal(b, 11, 6, false, false, (s, t, out) => {
    const a = abs(t), se = s * (1 - 0.13 * exp(-((t / 0.2) ** 2)) - 0.3 * a * a * a);   // notched, heart-shaped top
    const f = se * BANNER_STEPS, m = min(BANNER_STEPS - 1, Math.floor(f)), g = f - m;
    const cx = lerp(_bx[m], _bx[m + 1], g), cz = lerp(_bz[m], _bz[m + 1], g), psi = lerp(_bpsi[m], _bpsi[m + 1], g);
    const hw = 0.5 * (Wn - 0.07) * (0.2 + 0.8 * smoothstep(0.02, 0.55, se)) * lerp(0.78, 1, open);
    const curl = gamma * a, y = Math.sign(t) * hw * sin(curl) / gamma;
    const roll = open * 0.13 * hw * pow(a, 4);
    const off = -hw * (1 - cos(curl)) / gamma + roll + 0.03 * exp(-((t / 0.16) ** 2)) * smoothstep(0.05, 0.4, se);
    out.x = (cx - sin(psi) * off) * k; out.y = y * k; out.z = (cz + cos(psi) * off) * k;
    const env = sin(PI * clamp(0.15 + 0.7 * s));
    out.top = (0.046 + env * (0.04 * sin(PI * a) - 0.026 * exp(-((t / 0.14) ** 2)))) * k;
    out.bot = (0.046 + env * (0.05 * belly(t) + 0.022 * exp(-((t / 0.2) ** 2)))) * k;
  });

  // Wings: plump ovals cupping the keel, fattest on their outer cheeks.
  const spread = lerp(0.05, 0.42, open), cw = cos(spread), sw = sin(spread);
  for (const sg of [-1, 1]) {
    petal(b, 7, 3, true, true, (s, t, out) => {
      const a = 0.5 * s, h = 0.155 * pow(sin(PI * pow(0.04 + 0.94 * s, 0.85)), 0.7) * lerp(0.75, 1, open);
      const bulge = 0.075 * (1 - t * t) * sin(PI * s);
      out.x = (0.1 + cw * a - sw * bulge) * k;
      out.y = sg * (0.075 + sw * a + cw * bulge) * k;
      out.z = (t * h + 0.015 + 0.07 * s + 0.05 * s * s * open) * k;
      const env = sin(PI * clamp(0.1 + 0.8 * s));
      out.top = (0.036 + 0.012 * env) * k; out.bot = (0.04 + 0.055 * env * belly(t)) * k;
    }, sg > 0);
  }

  // Keel: a solid prow, deeper than wide, ridged below and curving upward.
  spindle(b, 10, 7,
    (q) => [(0.06 + 0.52 * q) * k, 0, (-0.06 - 0.05 * sin(PI * q) + 0.2 * pow(q, 2.6)) * k],
    (q, th) => {
      const c = cos(th), body = pow(sin(PI * pow(0.03 + 0.95 * q, 0.85)), 0.62);
      return (0.078 + 0.045 * c * c + (c < 0 ? 0.02 * c ** 4 : 0)) * body * k;
    });
}

// ---- Cathedral bells flower (fluted lantern bell) --------------------------------
// Axis +X (the plan aims it downward). Echeveria-star calyx, thick-walled
// corolla with five deep flutes and a rolled scalloped lip that opens from a
// pinched lantern, and a stout five-lobed pistil and stamen crown.
export function bellFlower(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Rn = 0.5 * o.width / o.length;
  const open = smoothstep(0.15, 1, unfurl), body = lerp(0.7, 0.9, open), emerge = smoothstep(0.35, 1, unfurl);

  // Mid-wall profile: round juicy shoulders, a slight waist, a flaring mouth.
  const radius = (s) => {
    const shoulder = 1 - pow(1 - s, 3.4);
    const opened = Rn * (0.7 * shoulder + 0.14 * s ** 4), closed = Rn * 0.72 * shoulder * (1 - 0.72 * s ** 3.5);
    return lerp(closed, opened, open);
  };
  const axial = (s) => body * (0.03 + 0.97 * pow(s, 1.1));

  cup(b, 40, 11, (s, th, out) => {
    const lam = lobe5(th), w = smoothstep(0.68, 1, s), lip = smoothstep(0.84, 1, s);
    const carve = lerp(0.34, 0.3, open) * (1 - flute5(th)) * smoothstep(0, 0.25, s) * (1 - 0.35 * lip * open);
    const r = radius(s) * (1 - carve) + open * Rn * (0.1 * w * w + 0.12 * lam * w * w);
    out.x = (axial(s) + 0.06 * lam * w * lerp(0.4, 1, open) - 0.075 * open * lip * lip * (0.4 + 0.6 * lam)) * k;
    out.y = r * cos(th) * k; out.z = r * sin(th) * k;
    out.top = (0.042 + 0.02 * lip) * k;
    out.bot = min(0.048 + 0.012 * (1 - s), s ? 0.6 * r : 1) * k;
  });

  // Calyx: five fat sepals hugging the shoulders, tips lifting clear.
  spindle(b, 10, 4, (q) => [(-0.13 + 0.2 * q) * k, 0, 0], (q) => 0.12 * pow(sin(PI * q), 0.55) * k);
  star(b, PI / 5, (q) => {
    const s = 0.4 * q;
    return [(axial(s) - 0.075 + 0.03 * q - 0.03 * open * q ** 3) * k, (radius(s) * 0.93 + 0.035 + 0.035 * q + 0.07 * open * q ** 3) * k];
  }, 0.16 * k, 0.095 * k);

  // Pistil and stamen crown: one turned solid. A stout column swells into five
  // fused anther lobes, then a rounded stigma.
  const reach = body * lerp(0.66, 1.1, emerge);
  const bump = (q, c, w) => exp(-(((q - c) / w) ** 2));
  spindle(b, 20, 11, (q) => [(0.02 + (reach - 0.02) * q) * k, 0, 0], (q, th) => {
    const lobes = bump(q, 0.74, 0.12), stigma = bump(q, 0.95, 0.07);
    const r = 0.05 + 0.1 * lobes * lerp(0.6, 1, emerge) * (0.42 + 0.58 * flute5(th)) + 0.03 * stigma;
    return r * pow(min(1, (1 - q) / 0.1), 0.5) * k;
  });
}

// ---- Common ivy umbel ------------------------------------------------------------
// Hemispherical rosette: 9-13 fat five-faceted berries, shoulder to shoulder on
// short stalks fused into one stout receptacle.
export function ivyUmbel(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), open = smoothstep(0, 1, unfurl);
  const rand = mulberry32(o.seed), count = 9 + (o.seed % 5), hub = 0.44;
  const cap = 1.9, share = Math.acos(1 - (1 - cos(cap)) / count);     // half-angle each berry may claim
  const reach = lerp(0.2, 0.31, open), fat = lerp(0.62, 1, open) * 0.345 * 1.12 * sin(share);
  spindle(b, 10, 5, (q) => [(hub + 0.1) * q * k, 0, 0], (q) => (0.085 + 0.06 * q) * pow(sin(PI * (0.1 + 0.9 * q)), 0.5) * k);
  for (let i = 0; i < count; i++) {
    const polar = Math.acos(1 - (i + 0.5) / count * (1 - cos(cap))) * lerp(0.7, 1, open), az = i * 2.39996 + rand() * 0.25;
    const d = [cos(polar), sin(polar) * cos(az), sin(polar) * sin(az)], hint = abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const along = (a) => [(hub + d[0] * a) * k, d[1] * a * k, d[2] * a * k], size = fat * (0.95 + 0.1 * rand());
    spindle(b, 6, 2, (q) => along(0.02 + reach * q), () => 0.05 * k, hint);
    // Berry: pentagonal belly, flattened shoulder, raised five-sided crown.
    spindle(b, 10, 7, (q) => along(reach - 0.9 * size + 2.05 * size * q), (q, th) => {
      const belly5 = pow(sin(PI * pow(min(1, q / 0.93), 0.92)), 0.62), crown = 0.36 * exp(-(((q - 0.9) / 0.07) ** 2));
      return size * max(q < 0.95 ? belly5 : 0, crown) * penta(th, 0.85) * k;
    }, hint);
  }
}

// ---- Buds --------------------------------------------------------------------------
// Fat pointed buds with twisted or ribbed petal seams in a five-sepal cup.
const BUD_STYLE = {
  ivy: { peak: 0.62, twist: 0, depth: 0, facet: true, sepal: 0.26, bend: 0, fat: 1.04 },
  pea: { peak: 0.95, twist: 1.5, depth: 0.2, sepal: 0.42, bend: 0.16, fat: 0.95 },
  bell: { peak: 1.2, twist: 0, depth: 0.36, sepal: 0.36, bend: 0, fat: 1.06 },
};
export function bud(b, o, unfurl) {
  const k = o.length * sizeOf(unfurl, 0.6), Rn = 0.5 * o.width / o.length;
  const c = BUD_STYLE[o.species] ?? BUD_STYLE.pea, slim = lerp(0.75, 1, smoothstep(0, 1, unfurl));
  // Full body rounding over, then drawn out into a short chiseled point.
  const body = (q) => Rn * slim * c.fat * (0.9 * pow(sin(PI * pow(min(1, q / 0.94), c.peak)), 0.7) + 0.16 * (1 - q) * smoothstep(0.6, 0.9, q));
  spindle(b, 20, 10, (q) => [q * k, 0, c.bend * q * q * k], (q, th) => {
    const a = th - c.twist * q;
    return body(q) * (c.facet ? penta(a, 0.95) : 1 - c.depth * (1 - flute5(a))) * k;
  });
  star(b, PI / 5, (q) => {
    const s = 0.02 + c.sepal * q;
    return [(s - 0.07 * (1 - q)) * k, (body(s) * 0.9 + 0.03 + 0.05 * q ** 3) * k];
  }, 0.3 * Rn * k * 1.25, 0.085 * k);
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
