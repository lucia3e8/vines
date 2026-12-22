// The one organ: a chunky five-petaled star blossom, a single CLOSED SOLID in
// organ-local space
//   +X = forward (the way the face looks), +Y = right, +Z = up
// with the stalk tip at the origin, inside the receptacle. Deterministic in
// (organ, unfurl). Topology never depends on unfurl, so an opening blossom
// only rewrites vertex positions.
import { BufferGeometry, BufferAttribute } from 'three';
import { TAU, clamp, lerp, smoothstep, mulberry32 } from '../sim/math3d.js';
import { MeshBuilder, Sheet, shell } from './mesh.js';
import { PETALS, blossomLattice } from './contours.js';

const { PI, sin, cos, pow, max, min } = Math;
const RAD = PI / 180;
const S = new Sheet();

// All in units of the outer radius.
const MARGIN = 0.94;                  // petal tip of the mid-surface; the rolled rim adds the rest
const SOCKET = 0.17;                  // stalk tip below the mid-surface at the center
const PIT = { floor: -0.05, inner: 0.06, outer: 0.17 };   // the sunken dimple
const CONE = { depth: 0.2, inner: 0.08, outer: 0.31 };    // the fused receptacle behind it
// Rim half-thickness; small blossoms are relatively plumper so they still print.
const RIM = { hero: 0.055, mid: 0.06, small: 0.066, baby: 0.072 };
// Printable floor (organ.minThick, in absolute units): a petal tip is never
// thinner than minThick and the body of a petal, at BODY.at of its length, never
// thinner than BODY.ratio times that. Blossoms already above the floor are untouched.
const BODY = { at: 0.8, ratio: 1.37 }, BULGE = 0.06;              // BULGE: what the rolled rim adds to the span
const PILLOW = { top: 0.08, bot: 0.05 };
const domeAt = (rho) => pow(max(0, 1 - rho * rho), 0.7);

// What makes each blossom its own: cup angle, plumpness, petal lengths and tilts.
function character(seed) {
  const rand = mulberry32(seed), between = (a, b) => lerp(a, b, rand());
  return {
    cup: between(14, 28) * RAD, curl: between(-9, 5) * RAD, plump: between(0.88, 1.14),
    wave: between(0.015, 0.045), phase: rand() * TAU,
    reach: Array.from({ length: PETALS }, () => between(0.94, 1)),
    tilt: Array.from({ length: PETALS }, () => between(-0.05, 0.05)),
  };
}

// Meridian of the cup: distance s along a petal -> [x, radial]. The angle eases
// from the flat base to the petals' own lean; the last stretch curls.
const STEPS = 32, SMAX = 1;
const _x = new Float64Array(STEPS + 1), _r = new Float64Array(STEPS + 1);
function bendMeridian(lean, curl) {
  const ds = SMAX / STEPS;
  for (let i = 1; i <= STEPS; i++) {
    const s = (i - 0.5) * ds, a = lean * smoothstep(0.1, 0.46, s) + curl * smoothstep(0.35, 1, s);
    _x[i] = _x[i - 1] + sin(a) * ds; _r[i] = _r[i - 1] + cos(a) * ds;
  }
}
const along = (table, s) => { const q = min(s / SMAX, 1) * STEPS, i = min(STEPS - 1, Math.floor(q)); return lerp(table[i], table[i + 1], q - i); };

export function blossom(b, o, unfurl) {
  const L = blossomLattice(o.tier), C = character(o.seed), heft = o.heft ?? 1;
  const open = smoothstep(0.12, 1, unfurl);
  // Mature face spans exactly the blossom's radius, whatever its cup.
  bendMeridian(C.cup, C.curl);
  const reach = along(_r, MARGIN), lean = cos(C.cup);
  let rim = RIM[o.tier] * heft, mature = o.radius / (reach + BULGE * lean), plump = C.plump * heft, cone = CONE.depth;
  if (o.minThick && 2 * rim * mature < o.minThick) {
    // A thicker rim also bulges further, so the face is drawn in to keep its
    // span, and the receptacle is that much shallower to keep its depth.
    const slim = rim;
    mature = (o.radius - 0.5 * o.minThick * lean) / (reach + (BULGE - rim) * lean);
    rim = 0.5 * o.minThick / mature;
    cone = max(0.3 * CONE.depth, CONE.depth - (rim - slim));
  }
  if (o.minThick) plump = max(plump, (BODY.ratio * o.minThick / mature - 2 * rim) / ((PILLOW.top + PILLOW.bot) * domeAt(BODY.at)));
  const k = mature * pow(clamp(unfurl, 1e-4, 1), 0.6);
  // Bud: petals stand folded ~70 degrees and close over the center.
  bendMeridian(lerp(70 * RAD, C.cup, open), lerp(26 * RAD, C.curl, open));
  // A closed bud is thickened a little, like an unopened succulent star.
  const flesh = plump * lerp(1.12, 1, open);

  S.reset(true, L.key);
  S.add(SOCKET * k, 0, 0, 0, PIT.floor * k, (rim + 0.05 + cone) * k);
  S.row(0, 1);
  for (let m = 0; m < L.R; m++) {
    const rho = L.rho[m], first = S.n, margin = m === L.R - 1;
    for (let j = 0; j < L.K; j++) {
      const v = L.rim[j], mid = L.petal[j];
      const reach = MARGIN * v.r * lerp(1, C.reach[v.petal], mid);
      const s = rho * lerp(0.66, reach, L.star[m]);
      const x = along(_x, s), r = along(_r, s);
      const wavy = s * s * (C.wave * sin(2 * v.theta + C.phase) + C.tilt[v.petal] * mid) * open;
      // Pillowed petals, highest along their midlines, falling away to the
      // rim, to the creases between petals, and into the central dimple.
      const dome = domeAt(rho);
      const crease = 0.36 * (1 - mid) * smoothstep(0.2, 0.5, s);
      const pillow = rim + flesh * PILLOW.top * dome * (1 - crease);
      const top = lerp(PIT.floor, pillow, smoothstep(PIT.inner, PIT.outer, s));
      const bot = rim + flesh * PILLOW.bot * dome + cone * (1 - smoothstep(CONE.inner, CONE.outer, s));
      // The rolled rim must not bulge across the narrow end of a sinus.
      const bevel = margin ? min(1, 0.8 * r * L.gap[j] / rim) : 1;
      S.add((SOCKET + x + wavy) * k, L.cos[j] * r * k, L.sin[j] * r * k, margin ? 1 : 0, top * k, bot * k, bevel);
    }
    S.row(first, L.K);
  }
  shell(b, S, true);
}

// Build one blossom into `builder` (reset first) in local space, with normals.
export function buildOrgan(organ, unfurl, builder = new MeshBuilder()) {
  builder.reset();
  blossom(builder, organ, clamp(unfurl, 1e-3, 1));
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
