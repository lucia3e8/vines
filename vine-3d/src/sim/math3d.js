// Pure math for the 3D vine simulation: seeded PRNG, Vec3 helpers (plain
// [x, y, z] arrays), clamped cubic B-splines, arc-length sampling and
// twist-free parallel-transport (Bishop) frames. No DOM, no three.js.

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Vec3 -----------------------------------------------------------------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

export function normalize(a, fallback = [1, 0, 0]) {
  const l = length(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
}

// Sum of [vector, weight] pairs.
export function weighted(...pairs) {
  const out = [0, 0, 0];
  for (const [v, k] of pairs) { out[0] += v[0] * k; out[1] += v[1] * k; out[2] += v[2] * k; }
  return out;
}

// Rodrigues rotation of v around a unit axis.
export function rotate(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), k = dot(axis, v) * (1 - c);
  const x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
}

// Unit vector perpendicular to unit `t`, as close to `hint` as possible.
export function perpendicular(t, hint = [0, 1, 0]) {
  for (const h of [hint, [0, 1, 0], [1, 0, 0], [0, 0, 1]]) {
    const n = madd(h, t, -dot(h, t));
    if (length(n) > 1e-4) return normalize(n);
  }
  return [1, 0, 0];
}

// ---- Curves ---------------------------------------------------------------
// Clamped uniform cubic B-spline through widely spaced controls: continuous
// tangent and curvature, interpolating the first and last control.
export function bspline(controls, step = 0.03) {
  const first = controls[0], last = controls.at(-1);
  const knots = [first, first, ...controls, last, last], points = [];
  for (let i = 0; i < knots.length - 3; i++) {
    const [a, b, c, d] = [knots[i], knots[i + 1], knots[i + 2], knots[i + 3]];
    const steps = Math.max(4, Math.ceil(dist(b, c) / step));
    for (let j = 0; j < steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      const w = [(1 - t) ** 3 / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
      points.push(weighted([a, w[0]], [b, w[1]], [c, w[2]], [d, w[3]]));
    }
  }
  points.push([...last]);
  return points;
}

export function arcLength(pts) {
  const distances = [0];
  for (let i = 1; i < pts.length; i++) distances.push(distances[i - 1] + dist(pts[i], pts[i - 1]));
  return { pts, distances, len: distances.at(-1) };
}

// Locate arc fraction t on a polyline: segment index and local fraction.
function locate(line, t) {
  const d = clamp(t) * line.len;
  let lo = 0, hi = line.distances.length - 1;
  while (lo + 1 < hi) {
    const m = (lo + hi) >> 1;
    if (line.distances[m] <= d) lo = m; else hi = m;
  }
  return [lo, hi, (d - line.distances[lo]) / (line.distances[hi] - line.distances[lo] || 1)];
}

export function sampleLine(line, t) {
  const [lo, hi, f] = locate(line, t);
  return mix(line.pts[lo], line.pts[hi], f);
}

// n + 1 points at uniform arc length.
export function resample(pts, n) {
  const line = arcLength(pts), out = [];
  for (let i = 0; i <= n; i++) out.push(sampleLine(line, i / n));
  return out;
}

// Parallel-transport frames along uniformly sampled points. N[0] follows
// `hint`; each later normal is the previous one under the minimal rotation
// taking T[i-1] to T[i], so the frame never twists around the curve.
export function bishopFrames(pts, hint = [0, 1, 0]) {
  const n = pts.length - 1, { distances, len } = arcLength(pts);
  const tangents = pts.map((_, i) => normalize(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]), [0, 1, 0]));
  const normals = [perpendicular(tangents[0], hint)];
  for (let i = 1; i <= n; i++) {
    const axis = cross(tangents[i - 1], tangents[i]), s = length(axis);
    let N = normals[i - 1];
    if (s > 1e-9) N = rotate(N, scale(axis, 1 / s), Math.atan2(s, dot(tangents[i - 1], tangents[i])));
    normals.push(perpendicular(tangents[i], N));
  }
  const binormals = tangents.map((t, i) => cross(t, normals[i]));
  return { pts, distances, tangents, normals, binormals, len };
}

// Resample any polyline by arc length (about `spacing` apart) and frame it.
export function makeCurve(pts, hint, spacing = 0.03, minSegments = 4) {
  const n = Math.max(minSegments, Math.ceil(arcLength(pts).len / spacing));
  return bishopFrames(resample(pts, n), hint);
}

// Interpolated position and orthonormal frame at arc fraction t.
export function sampleFrame(curve, t) {
  const [lo, hi, f] = locate(curve, t);
  const T = normalize(mix(curve.tangents[lo], curve.tangents[hi], f), curve.tangents[lo]);
  const N = perpendicular(T, mix(curve.normals[lo], curve.normals[hi], f));
  return { p: mix(curve.pts[lo], curve.pts[hi], f), T, N, B: cross(T, N) };
}
