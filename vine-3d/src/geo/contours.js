// Exact Underleaf botanical outlines (ported verbatim from
// vine-studies/dist/organs.js) plus the parameterizations the 3D organ
// meshes are built on. Outline space: u runs forward from the petiole
// attachment (0, 0) to the tip (~1), v runs across the blade. Pure math.
import { TAU, clamp, lerp, smoothstep } from '../sim/math3d.js';

export const outlines = {
  ivy: [[0,0],[-.13,-.20],[-.15,-.36],[.01,-.34],[.12,-.29],[.08,-.43],[.29,-.58],[.37,-.61],[.35,-.43],[.37,-.28],[.44,-.225],[.60,-.254],[.80,-.148],[1.04,-.027],[.89,.089],[.72,.216],[.56,.255],[.43,.219],[.385,.275],[.375,.45],[.32,.57],[.24,.52],[.105,.38],[.126,.275],[-.025,.345],[-.137,.34],[-.087,.155]],
  pea: [[0,0],[.07,-.17],[.19,-.32],[.38,-.48],[.57,-.51],[.72,-.422],[.87,-.27],[.96,-.105],[1.07,-.034],[.975,.06],[.88,.23],[.72,.375],[.51,.46],[.32,.425],[.16,.28],[.05,.13]],
  bell: [[0,0],[-.12,-.22],[-.085,-.36],[.037,-.47],[.205,-.51],[.34,-.465],[.36,-.483],[.495,-.385],[.52,-.405],[.70,-.26],[.72,-.28],[.865,-.139],[1.08,-.004],[.89,.128],[.756,.249],[.716,.225],[.60,.362],[.55,.34],[.405,.441],[.362,.424],[.23,.502],[.081,.475],[-.035,.39],[-.084,.26],[-.055,.125]],
  banner: [[.16,.05],[.18,-.15],[.23,-.35],[.41,-.54],[.59,-.61],[.76,-.55],[.806,-.44],[.89,-.49],[.985,-.398],[1.014,-.265],[.961,-.087],[.845,.033],[.65,.134],[.45,.143],[.31,.158]],
  wing: [[.16,.057],[.36,-.086],[.53,-.225],[.69,-.228],[.841,-.132],[.905,-.016],[.837,.069],[.707,.104],[.627,.185],[.44,.281],[.29,.254]],
  keel: [[.17,.065],[.34,.129],[.485,.166],[.615,.099],[.755,.14],[.839,.247],[.78,.375],[.629,.433],[.488,.383],[.358,.266],[.235,.256]],
  cup: [[.015,-.05],[.09,-.139],[.30,-.187],[.49,-.25],[.63,-.33],[.76,-.485],[.87,-.56],[.846,-.39],[.966,-.32],[.925,-.16],[1.054,-.06],[1.016,.055],[.934,.177],[1.005,.348],[.912,.383],[.842,.315],[.819,.52],[.736,.44],[.593,.295],[.426,.196],[.209,.143],[.062,.09]],
  sepal: [[-.05,-.05],[.075,-.12],[.222,-.245],[.149,-.096],[.328,-.065],[.179,.016],[.298,.15],[.13,.103],[.147,.201],[.049,.123],[-.058,.055]],
  bud: [[-.07,0],[.09,-.138],[.245,-.256],[.507,-.302],[.734,-.226],[.87,-.125],[1,-.022],[.838,.143],[.636,.229],[.425,.243],[.201,.177],[.055,.073]],
};

// Underleaf's fluted cup radius law (flowerSurface): radius = .13 + .44 u².
export const cupRadius = (u) => 0.13 + 0.44 * u * u;

const cache = new Map();
const memo = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// ---- Generic polygon helpers ------------------------------------------------
export function outlineBounds(points) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of points) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  return { u0, u1, v0, v1 };
}

// Outermost crossings [lo, hi] of the line u = const with a closed polygon.
export function spanAt(points, u) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a[0] > u) === (b[0] > u)) continue;
    const v = a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  return lo <= hi ? [lo, hi] : null;
}

// Uniform Catmull-Rom point on a closed polygon; `param` counts vertices.
export function smoothPoint(points, param) {
  const n = points.length, i = Math.floor(param), t = param - i;
  const p = (k) => points[((i + k) % n + n) % n];
  const [a, b, c, d] = [p(-1), p(0), p(1), p(2)], t2 = t * t, t3 = t2 * t;
  const w = [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2];
  return [a[0] * w[0] + b[0] * w[1] + c[0] * w[2] + d[0] * w[3], a[1] * w[0] + b[1] * w[1] + c[1] * w[2] + d[1] * w[3]];
}

export function smoothOutline(points, subdivisions = 8) {
  const out = [];
  for (let i = 0; i < points.length * subdivisions; i++) out.push(smoothPoint(points, i / subdivisions));
  return out;
}

// The pea leaflet is a soft oval (smoothed through every outline vertex);
// every other contour keeps its exact polygon, so bell teeth stay crisp.
export function contour(name) {
  return name === 'pea' ? memo('contour:pea', () => smoothOutline(outlines.pea, 8)) : outlines[name];
}

// Half-width profile w(u) of a leaf on one side of the midrib (side = -1 | +1).
// `exact` always evaluates the raw Underleaf polygon.
export function halfWidth(species, u, side = 1, exact = false) {
  const span = spanAt(exact ? outlines[species] : contour(species), u);
  if (!span) return 0;
  return side < 0 ? Math.max(0, -span[0]) : Math.max(0, span[1]);
}

// Span of any outline at normalized position t ∈ [0, 1] along its length.
export function spanProfile(name, t) {
  const points = outlines[name], box = memo(`bounds:${name}`, () => outlineBounds(points));
  const span = spanAt(points, lerp(box.u0, box.u1, clamp(t, 1e-4, 1 - 1e-4))) ?? [0, 0];
  return { lo: span[0], hi: span[1], half: (span[1] - span[0]) / 2, mid: (span[0] + span[1]) / 2, length: box.u1 - box.u0 };
}

// ---- Ivy: polar radius R(θ) about an interior point -------------------------
// The five-lobed outline is star-shaped about `center` (every vertex angle is
// strictly increasing), so R(θ) is single valued. `hub` is where the palmate
// veins converge, just inside the petiole sinus.
export const IVY = {
  center: [0.24, 0],
  hub: [0.035, 0],
  apexes: [2, 7, 13, 20, 25],   // basal, lateral, central, lateral, basal lobe tips
  sinuses: [4, 10, 17, 23],
  base: 0,
  eased: { 5: [4, 0.2], 22: [23, -0.2] },   // knot: [neighbouring sinus, signed gap in radians]
};

export function ivyKnots() {
  return memo('ivy:knots', () => {
    const [cx, cy] = IVY.center, pts = outlines.ivy, knots = [];
    let prev = -Infinity;
    pts.forEach(([u0, v0], index) => {
      let u = u0, v = v0, theta = Math.atan2(v - cy, u - cx);
      // The two lobe shoulders that overhang a sinus are almost radial from
      // the center; open them to a minimum angular gap (a shift under 0.08) so
      // the lattice cells beside the sinus are not degenerate slivers.
      if (index in IVY.eased) {
        const [sinus, gap] = IVY.eased[index], r = Math.hypot(u - cx, v - cy);
        theta = Math.atan2(pts[sinus][1] - cy, pts[sinus][0] - cx) + gap;
        u = cx + r * Math.cos(theta); v = cy + r * Math.sin(theta);
      }
      if (index === 0) theta = Math.PI;
      while (theta <= prev) theta += TAU;
      prev = theta;
      const kind = IVY.apexes.includes(index) ? 'apex' : IVY.sinuses.includes(index) ? 'sinus' : index === IVY.base ? 'base' : '';
      knots.push({ index, theta, r: Math.hypot(u - cx, v - cy), u, v, kind });
    });
    // One-sided slopes at lobe tips and sinuses keep them crisp; elsewhere a
    // monotone (harmonic) slope rounds the margin without overshoot.
    const n = knots.length, secant = (k) => {
      const a = knots[k], b = knots[(k + 1) % n];
      return ((k + 1 === n ? b.r : b.r) - a.r) / ((k + 1 === n ? b.theta + TAU : b.theta) - a.theta);
    };
    knots.forEach((knot, k) => {
      const before = secant((k + n - 1) % n), after = secant(k);
      if (knot.kind) { knot.slopeIn = before; knot.slopeOut = after; } else {
        knot.slopeIn = knot.slopeOut = before * after <= 0 ? 0 : 2 * before * after / (before + after);
      }
    });
    return knots;
  });
}

// R(θ): distance from IVY.center to the margin. smooth = false intersects the
// exact Underleaf polygon; smooth = true is a Hermite blend through the same
// vertices (all five apexes and four sinuses are interpolated exactly).
export function ivyRadius(theta, smooth = true) {
  const knots = ivyKnots(), n = knots.length, start = knots[0].theta;
  let t = theta;
  while (t < start) t += TAU;
  while (t >= start + TAU) t -= TAU;
  let k = n - 1;
  for (let i = 0; i + 1 < n; i++) if (t < knots[i + 1].theta) { k = i; break; }
  const a = knots[k], b = knots[(k + 1) % n], thetaB = k + 1 === n ? b.theta + TAU : b.theta;
  if (!smooth) {
    const [cx, cy] = IVY.center, ax = a.u - cx, ay = a.v - cy, ex = b.u - a.u, ey = b.v - a.v;
    return (ax * ey - ay * ex) / (Math.cos(t) * ey - Math.sin(t) * ex);
  }
  const h = thetaB - a.theta, x = (t - a.theta) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * a.r + (x3 - 2 * x2 + x) * h * a.slopeOut + (-2 * x3 + 3 * x2) * b.r + (x3 - x2) * h * b.slopeIn;
}

// Angular samples around the margin: every outline vertex is a knot (so all
// 5 lobe apexes and all 4 sinus valleys are hit exactly), long edges are
// subdivided on the smooth R(θ).
export function ivyRim(step = 0.1) {
  return memo(`ivy:rim:${step}`, () => {
    const knots = ivyKnots(), n = knots.length, [cx, cy] = IVY.center, rim = [];
    knots.forEach((a, k) => {
      const b = knots[(k + 1) % n], thetaB = k + 1 === n ? b.theta + TAU : b.theta;
      rim.push({ theta: a.theta, r: a.r, u: a.u, v: a.v, knot: a.index, kind: a.kind });
      const pieces = Math.max(1, Math.ceil(Math.hypot(b.u - a.u, b.v - a.v) / step));
      for (let j = 1; j < pieces; j++) {
        const theta = lerp(a.theta, thetaB, j / pieces), r = ivyRadius(theta, true);
        rim.push({ theta, r, u: cx + r * Math.cos(theta), v: cy + r * Math.sin(theta), knot: -1, kind: '' });
      }
    });
    return rim;
  });
}

// Flat radial lattice for the ivy blade. Every margin sample is joined to the
// vein hub by a gently curved ray (straight out of the hub, arriving along
// the polar direction from IVY.center), so the rays to the five lobe apexes
// ARE the primary palmate veins and the relief stays crisp at low density.
// Vertex 0 is the hub; vertex 1 + m * K + k is ring m, ray k.
const IVY_RINGS = [0.17, 0.35, 0.53, 0.7, 0.86, 1];
const IVY_VEIN_RANK = { 13: 1, 7: 0.86, 20: 0.86, 2: 0.7, 25: 0.7, 0: 0.9 };

export function ivyLattice() {
  return memo('ivy:lattice', () => {
    const rim = ivyRim(), K = rim.length, R = IVY_RINGS.length, count = 1 + K * R;
    const [cx, cy] = IVY.center, [hx, hy] = IVY.hub;
    const uv = new Float64Array(count * 2), rho = new Float64Array(count), vein = new Float64Array(count);
    const dome = new Float64Array(count), theta = new Float64Array(count);
    uv[0] = hx; uv[1] = hy; vein[0] = 1;
    rim.forEach((s, k) => {
      let turn = Math.abs(s.theta - TAU * Math.round(s.theta / TAU));   // 0 at the tip, π at the base
      const g = smoothstep(Math.PI, Math.PI * 0.78, turn);
      // Control point on a circle about the center that encloses the hub, so
      // rays leave the hub in the same angular order they reach the margin.
      const q = Math.min(0.27, 0.85 * s.r), ax = cx + q * Math.cos(s.theta), ay = cy + q * Math.sin(s.theta);
      const qx = lerp((hx + s.u) / 2, ax, g), qy = lerp((hy + s.v) / 2, ay, g);
      IVY_RINGS.forEach((p, m) => {
        const i = 1 + m * K + k, a = (1 - p) * (1 - p), b = 2 * p * (1 - p), c = p * p;
        uv[2 * i] = a * hx + b * qx + c * s.u;
        uv[2 * i + 1] = a * hy + b * qy + c * s.v;
        rho[i] = p; theta[i] = s.theta;
      });
    });
    const veinRays = [];
    rim.forEach((s, k) => { if (s.knot in IVY_VEIN_RANK) veinRays.push({ ray: k, knot: s.knot, rank: IVY_VEIN_RANK[s.knot] }); });
    for (let m = 0; m < R; m++) {
      const p = IVY_RINGS[m], width = 0.016 + 0.022 * (1 - p);
      for (let k = 0; k < K; k++) {
        const i = 1 + m * K + k;
        for (const vr of veinRays) {
          const j = 1 + m * K + vr.ray, d = Math.hypot(uv[2 * i] - uv[2 * j], uv[2 * i + 1] - uv[2 * j + 1]);
          vein[i] = Math.max(vein[i], vr.rank * Math.exp(-((d / width) ** 2)));
        }
        // Position between the neighbouring veins: 0 on a vein, 1 midway.
        let before = veinRays.at(-1), after = veinRays[0];
        for (let q = 0; q < veinRays.length; q++) if (veinRays[q].ray <= k) { before = veinRays[q]; after = veinRays[(q + 1) % veinRays.length]; }
        const span = ((after.ray - before.ray) % K + K) % K || K, at = ((k - before.ray) % K + K) % K;
        const basal = before.knot === 0 || after.knot === 0 ? 0.4 : 1;
        dome[i] = basal * Math.sin(Math.PI * at / span) ** 1.2;
      }
    }
    return { K, R, count, uv, rho, vein, dome, theta, rim, veinRays, rings: IVY_RINGS };
  });
}

// ---- Pea leaflet and bell leaf: ribbed (u, v) lattice -----------------------
// Each side's margin is walked from the base to the tip through every outline
// vertex (so w(u) keeps the pea's soft oval and every bell tooth tip and
// notch). `vein` marks ribs that carry a lateral vein on that side.
const BELL_VEINS = { lower: [2, 4, 6, 8, 10], upper: [22, 20, 18, 16, 14] };

export function leafMargins(species) {
  return memo(`margins:${species}`, () => {
    const pts = outlines[species];
    if (species === 'pea') {
      const lower = [], upper = [];
      for (let k = 1; k <= 15; k++) {
        const vein = k % 2 === 0 && k >= 4 && k <= 12;
        const a = smoothPoint(pts, k / 2), b = smoothPoint(pts, 16 - k / 2);
        lower.push({ u: a[0], v: a[1], vein }); upper.push({ u: b[0], v: b[1], vein });
      }
      return { base: pts[0], tip: pts[8], lower, upper };
    }
    if (species === 'bell') {
      const lower = [], upper = [];
      for (let k = 1; k <= 11; k++) lower.push({ u: pts[k][0], v: pts[k][1], vein: BELL_VEINS.lower.includes(k) });
      lower.push({ u: (pts[11][0] + pts[12][0]) / 2, v: (pts[11][1] + pts[12][1]) / 2, vein: false });
      for (let k = 24; k >= 13; k--) upper.push({ u: pts[k][0], v: pts[k][1], vein: BELL_VEINS.upper.includes(k) });
      return { base: pts[0], tip: pts[12], lower, upper };
    }
    throw new Error(`No ribbed margin for "${species}"`);
  });
}

// Vertex 0 is the base, the last vertex the tip; rib i (1..n) holds 2nv + 1
// vertices from the lower margin (j = -nv) across the midrib (j = 0) to the
// upper margin (j = +nv). Ribs sweep forward from the midrib like the veins.
export function leafLattice(species, nv = 4) {
  return memo(`lattice:${species}:${nv}`, () => {
    const { base, tip, lower, upper } = leafMargins(species), n = lower.length, W = 2 * nv + 1;
    const count = 2 + n * W, uv = new Float64Array(count * 2), tau = new Float64Array(count);
    const side = new Int8Array(count), vein = new Float64Array(count), margin = new Uint8Array(count), row = new Float64Array(count);
    const mid = [];
    for (let i = 0; i < n; i++) {
      const mean = (lower[i].u + upper[i].u) / 2, half = (Math.abs(lower[i].v) + Math.abs(upper[i].v)) / 2;
      mid.push(Math.max(mean - 0.35 * half, base[0] + 0.03 + 0.012 * i, i ? mid[i - 1] + 0.012 : -Infinity));
    }
    for (let i = n - 1, cap = tip[0] - 0.03; i >= 0; i--, cap -= 0.012) { mid[i] = Math.min(mid[i], cap); cap = mid[i]; }
    uv[0] = base[0]; uv[1] = base[1]; margin[0] = 1;
    uv[2 * (count - 1)] = tip[0]; uv[2 * (count - 1) + 1] = tip[1]; margin[count - 1] = 1; row[count - 1] = 1;
    for (let i = 0; i < n; i++) for (let j = -nv; j <= nv; j++) {
      const index = 1 + i * W + j + nv, edge = j < 0 ? lower[i] : upper[i], t = Math.abs(j) / nv, k = Math.pow(t, 0.9);
      uv[2 * index] = lerp(mid[i], edge.u, k);
      uv[2 * index + 1] = lerp(0, edge.v, k);
      tau[index] = t; side[index] = Math.sign(j); margin[index] = Math.abs(j) === nv ? 1 : 0;
      vein[index] = j !== 0 && edge.vein ? 1 : 0;
      row[index] = (i + 1) / (n + 1);
    }
    return { n, nv, W, count, uv, tau, side, vein, margin, row, mid };
  });
}

// Signed doubled area of every lattice cell triangle should share one sign;
// returns the number of flipped or collapsed triangles (0 for a valid sheet).
export function latticeFlips(uv, triangles) {
  let positive = 0, negative = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 2, b = triangles[t + 1] * 2, c = triangles[t + 2] * 2;
    const area = (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a]);
    if (area > 1e-9) positive++; else if (area < -1e-9) negative++; else { positive++; negative++; }
  }
  return Math.min(positive, negative);
}
