// The one outline everything is built on: a five-petaled star blossom with
// plump, softly pointed petals and crisp V sinuses. Polar, unit tip radius.
import { TAU } from '../sim/math3d.js';

export const PETALS = 5;
export const SINUS = 0.57;                   // sinus radius / tip radius: with the rolled rim, petals are cut ~46% inward
const HALF = TAU / (2 * PETALS);             // half the angle of one petal

// One petal edge from tip to sinus as a cubic Bezier: full shoulders, a gently
// pointed apex, and a nearly radial run into the sinus.
const EDGE = [[1, 0], [0.91, 0.13], [0.71, 0.36], [SINUS * Math.cos(HALF), SINUS * Math.sin(HALF)]];
const edge = (t) => {
  const g = 1 - t, w = [g * g * g, 3 * g * g * t, 3 * g * t * t, t * t * t];
  return [0, 1].map((k) => EDGE.reduce((sum, p, i) => sum + p[k] * w[i], 0));
};

// Angles and radii of the outline, `n` steps per petal edge, petal 0 pointing
// along angle 0. Every apex and every sinus is a vertex.
export function blossomContour(n) {
  const side = Array.from({ length: n + 1 }, (_, i) => { const [x, y] = edge(i / n); return { a: Math.atan2(y, x), r: Math.hypot(x, y) }; });
  const out = [];
  for (let p = 0; p < PETALS; p++) {
    const mid = TAU * p / PETALS;
    for (let i = 0; i < n; i++) out.push({ theta: mid + side[i].a, r: side[i].r, petal: p, off: side[i].a / HALF });
    for (let i = n; i > 0; i--) out.push({ theta: mid + TAU / PETALS - side[i].a, r: side[i].r, petal: i === n ? p : (p + 1) % PETALS, off: i === n ? 1 : -side[i].a / HALF });
  }
  return out;
}

// Ring stations from the center (exclusive) to the margin: close together over
// the dimple, wider apart across the petals.
const STATIONS = {
  hero: [0.07, 0.13, 0.19, 0.26, 0.35, 0.48, 0.64, 0.8, 0.92, 1],
  mid: [0.07, 0.14, 0.21, 0.3, 0.44, 0.62, 0.82, 1],
  small: [0.08, 0.15, 0.23, 0.36, 0.58, 0.8, 1],
  baby: [0.09, 0.17, 0.27, 0.46, 0.74, 1],
};
const STEPS = { hero: 6, mid: 5, small: 4, baby: 3 };

// Fixed lattice of a size tier: the outline plus, for every ring, the share of
// the outline it follows (round at the dimple, star-shaped at the margin).
const cache = new Map();
export function blossomLattice(tier) {
  if (!cache.has(tier)) {
    const rim = blossomContour(STEPS[tier]), rho = STATIONS[tier];
    const ease = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
    cache.set(tier, {
      key: `blossom:${tier}`, rim, rho, K: rim.length, R: rho.length,
      cos: rim.map((v) => Math.cos(v.theta)), sin: rim.map((v) => Math.sin(v.theta)),
      star: rho.map((p) => ease((p - 0.15) / 0.5)),
      petal: rim.map((v) => Math.max(0, Math.cos(v.off * Math.PI / 2))),       // 1 on a midline, 0 at a sinus
      gap: rim.map((v) => Math.sin((1 - Math.abs(v.off)) * HALF)),             // distance to the sinus line / radius
    });
  }
  return cache.get(tier);
}

// The outline as an SVG path (for the specimen icon), apex up.
export function blossomPath(n = 8) {
  return blossomContour(n).map(({ theta, r }, i) => `${i ? 'L' : 'M'}${(r * Math.sin(theta)).toFixed(3)} ${(-r * Math.cos(theta)).toFixed(3)}`).join('') + 'Z';
}
