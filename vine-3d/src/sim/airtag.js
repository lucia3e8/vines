// The Apple AirTag and the case around it as exact distance fields: the single
// source of truth for the reference model, the cradle mesh, the keep-out zones
// of the packer and the headless checks. Studio units: 1 unit = 10 mm. The disc
// lies in the XY plane, white face toward +Z, keychain eyelet at 12 o'clock (+Y).
import { clamp, lerp, smoothstep } from './math3d.js';

const { hypot, abs, max, min, atan2, acos, cos, sin } = Math;
export const UNIT_MM = 10;

// Pebble profile: a round waist of radius `waist` and, tangent to it, two very
// shallow spherical domes that peak at +-half.
export const TAG = { radius: 1.595, half: 0.4, waist: 0.31 };
const RIM = TAG.radius - TAG.waist;                                // radius of the circle the waist is rolled around
export const DOME = (RIM * RIM + TAG.half ** 2 - TAG.waist ** 2) / (2 * (TAG.half - TAG.waist));
export const SEAM = atan2(RIM, DOME - TAG.half);                   // polar angle where the dome meets the waist

// Signed distance to the AirTag (negative inside).
export function tagDistance(p) {
  const r = hypot(p[0], p[1]), z = abs(p[2]), drop = DOME - TAG.half;
  return atan2(r, z + drop) < SEAM ? hypot(r, z + drop) - DOME : hypot(r - RIM, z) - TAG.waist;
}

// Cradle: a shell of constant thickness, `gap` clear of the AirTag, whose round
// lips reach in over both shoulders to `lip`.
export const CRADLE = { gap: 0.025, wall: 0.15, lip: 1.24 };
export const TUBE = { rim: RIM, radius: TAG.waist + CRADLE.gap + CRADLE.wall };    // the cradle's outer surface is this tube
const MID = TAG.waist + CRADLE.gap + CRADLE.wall / 2;
const LIP_ANGLE = acos((CRADLE.lip + CRADLE.wall / 2 - RIM) / MID);

// Eyelet: a thick ring around the keychain bore, every edge rounded.
export const EYELET = { y: 2.24, bore: 0.34, outer: 0.62, half: 0.32, round: 0.1 };
const HOLE = EYELET.bore + 0.0015;                                // so the flat facets, too, stay outside the clear bore
export const KEEP_CLEAR = 0.5;                                     // nothing grows within this radius of the bore axis, at any depth
export const boreRadius = (p) => hypot(p[0], p[1] - EYELET.y);

function shellDistance(p) {
  const u = hypot(p[0], p[1]) - RIM, z = abs(p[2]), a = atan2(z, u);
  const d = a <= LIP_ANGLE ? abs(hypot(u, z) - MID) : hypot(u - MID * cos(LIP_ANGLE), z - MID * sin(LIP_ANGLE));
  return d - CRADLE.wall / 2;
}
function eyeletDistance(p) {
  const { outer, half, round } = EYELET;
  const x = abs(boreRadius(p) - (HOLE + outer) / 2) - (outer - HOLE) / 2 + round, z = abs(p[2]) - half + round;
  return hypot(max(x, 0), max(z, 0)) + min(max(x, z), 0) - round;
}

// Signed distance to the printed case base: cradle and eyelet joined by a
// fillet that is generous on the flanks but leaves the bore and the pocket true.
export function caseDistance(p) {
  const a = shellDistance(p), b = eyeletDistance(p), rho = boreRadius(p), k = lerp(0.1, 0.34, smoothstep(0.42, 0.75, rho));
  const h = max(0, k - abs(a - b)) / k;
  return max(min(a, b) - h * h * k / 4, CRADLE.gap - 0.0005 - tagDistance(p), HOLE - rho);
}

// Unit gradient of a distance field.
export function gradient(field, p, e = 1e-4) {
  const g = [0, 1, 2].map((k) => {
    const u = [...p], v = [...p];
    u[k] += e; v[k] -= e;
    return field(u) - field(v);
  });
  const l = hypot(...g) || 1;
  return g.map((v) => v / l);
}

// Point on the cradle: `phi` around the case (counterclockwise from +X, seen
// from the front), `psi` over its rim (0 = outermost, +90 degrees = front) and
// `h` above the outer surface.
export function onCradle(phi, psi, h = 0) {
  const r = RIM + (TUBE.radius + h) * cos(psi);
  return [r * cos(phi), r * sin(phi), (TUBE.radius + h) * sin(psi)];
}

// Way out into open air: off the rim, and off the eyelet near the top.
export function caseOutward(p) {
  const r = hypot(p[0], p[1]) || 1e-9, off = r - RIM, l = hypot(off, p[2]) || 1e-9, rho = boreRadius(p) || 1e-9;
  const a = [p[0] / r * off / l, p[1] / r * off / l, p[2] / l], s = hypot(1, 1.6 * p[2]), b = [p[0] / rho / s, (p[1] - EYELET.y) / rho / s, 1.6 * p[2] / s];
  const w = 0.8 * clamp((1.05 - rho) / 0.4), d = a.map((v, k) => lerp(v, b[k], w)), n = hypot(...d);
  return n > 1e-6 ? d.map((v) => v / n) : a;
}
