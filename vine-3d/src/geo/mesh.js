// Shared mesh plumbing for the geometry engine: a growable welded triangle
// buffer, plump closed-shell construction from a mid-surface sheet (with a
// rounded, never knife-edged rim), and swept solids. Everything here is
// index-welded (no seams, no UVs), so the resulting solids are watertight
// manifolds with smooth outward normals.
import { TAU, normalize, cross, perpendicular, sub } from '../sim/math3d.js';

export const meshDiagnostics = { degenerateNormals: 0 };

export class MeshBuilder {
  constructor(vertices = 2048, indices = 8192) {
    this.pos = new Float32Array(vertices * 3);
    this.nrm = new Float32Array(vertices * 3);
    this.idx = new Uint32Array(indices);
    this.nv = 0;
    this.ni = 0;
  }
  reset() { this.nv = 0; this.ni = 0; return this; }
  get triangles() { return this.ni / 3; }
  vertex(x, y, z) {
    if ((this.nv + 1) * 3 > this.pos.length) {
      const next = new Float32Array(this.pos.length * 2);
      next.set(this.pos);
      this.pos = next;
    }
    const o = this.nv * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const next = new Uint32Array(this.idx.length * 2);
      next.set(this.idx);
      this.idx = next;
    }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  // Area-weighted smooth vertex normals over the welded mesh.
  computeNormals() {
    if (this.nrm.length < this.pos.length) this.nrm = new Float32Array(this.pos.length);
    const P = this.pos, N = this.nrm, I = this.idx, n = this.nv * 3;
    N.fill(0, 0, n);
    for (let t = 0; t < this.ni; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      // Scaled up so tiny young organs do not underflow single precision.
      const x = (uy * vz - uz * vy) * 1e6, y = (uz * vx - ux * vz) * 1e6, z = (ux * vy - uy * vx) * 1e6;
      N[a] += x; N[a + 1] += y; N[a + 2] += z;
      N[b] += x; N[b + 1] += y; N[b + 2] += z;
      N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    for (let o = 0; o < n; o += 3) {
      const l = Math.hypot(N[o], N[o + 1], N[o + 2]);
      if (l > 1e-20) { N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; } else {
        N[o] = 0; N[o + 1] = 1; N[o + 2] = 0;
        meshDiagnostics.degenerateNormals++;
      }
    }
    return this;
  }
}

// ---- Swept rings ------------------------------------------------------------
// Ring of `segs` vertices around c in the plane (N, B), where N x B is the
// sweep direction. Radius r is modulated by 1 + amp * cos(lobes * θ + phase).
export function ring(b, c, N, B, segs, r, amp = 0, phase = 0, lobes = 3) {
  const start = b.nv;
  for (let j = 0; j < segs; j++) {
    const th = TAU * j / segs, k = amp ? r * (1 + amp * Math.cos(lobes * th + phase)) : r;
    const x = Math.cos(th) * k, y = Math.sin(th) * k;
    b.vertex(c[0] + N[0] * x + B[0] * y, c[1] + N[1] * x + B[1] * y, c[2] + N[2] * x + B[2] * y);
  }
  return start;
}
export function bridge(b, a, c, segs) {
  for (let j = 0; j < segs; j++) {
    const k = (j + 1) % segs;
    b.tri(a + j, a + k, c + j);
    b.tri(a + k, c + k, c + j);
  }
}
export function capStart(b, pole, a, segs) {
  for (let j = 0; j < segs; j++) b.tri(pole, a + (j + 1) % segs, a + j);
}
export function capEnd(b, a, pole, segs) {
  for (let j = 0; j < segs; j++) b.tri(a + j, a + (j + 1) % segs, pole);
}

// Closed solid of revolution about a (possibly curved) axis at(s), s ∈ [0, 1],
// with poles at both ends. radius(s, θ) must stay positive on the open interval.
const _ringN = [0, 0, 0], _ringB = [0, 0, 0];
export function spindle(b, segs, rings, at, radius, hint = [0, 0, 1]) {
  const first = at(0), last = at(1), start = b.vertex(first[0], first[1], first[2]);
  let previous = -1;
  for (let i = 1; i <= rings; i++) {
    const s = i / (rings + 1), c = at(s), T = normalize(sub(at(Math.min(1, s + 0.02)), at(Math.max(0, s - 0.02))), [1, 0, 0]);
    const N = perpendicular(T, hint), B = cross(T, N);
    _ringN[0] = N[0]; _ringN[1] = N[1]; _ringN[2] = N[2];
    _ringB[0] = B[0]; _ringB[1] = B[1]; _ringB[2] = B[2];
    const current = b.nv;
    for (let j = 0; j < segs; j++) {
      const th = TAU * j / segs, r = radius(s, th), x = Math.cos(th) * r, y = Math.sin(th) * r;
      b.vertex(c[0] + N[0] * x + B[0] * y, c[1] + N[1] * x + B[1] * y, c[2] + N[2] * x + B[2] * y);
    }
    if (previous < 0) capStart(b, start, current, segs); else bridge(b, previous, current, segs);
    previous = current;
  }
  const end = b.vertex(last[0], last[1], last[2]);
  capEnd(b, previous, end, segs);
}

// Solid succulent petal swept along at(s): flat-to-cupped upper face, rounded
// shoulders and a deep underside drawn down to a keel. `up` hints the upper
// side; half / top / bot give the half-width and the two depths along s.
export function fleshy(b, segs, rings, at, up, half, top, bot) {
  const first = at(0), start = b.vertex(first[0], first[1], first[2]);
  let previous = -1;
  for (let i = 1; i <= rings; i++) {
    const s = i / (rings + 1), c = at(s), T = normalize(sub(at(Math.min(1, s + 0.03)), at(Math.max(0, s - 0.03))), [1, 0, 0]);
    const U = perpendicular(T, up), R = cross(U, T), w = half(s), t = top(s), d = bot(s), current = b.nv;
    for (let j = 0; j < segs; j++) {
      const th = TAU * j / segs, cs = Math.cos(th), sn = Math.sin(th);
      const y = Math.sign(cs) * Math.pow(Math.abs(cs), 0.8) * w;
      const z = sn >= 0 ? t * Math.pow(sn, 0.6) : -d * Math.pow(-sn, 1.2);
      b.vertex(c[0] + R[0] * y + U[0] * z, c[1] + R[1] * y + U[1] * z, c[2] + R[2] * y + U[2] * z);
    }
    if (previous < 0) capStart(b, start, current, segs); else bridge(b, previous, current, segs);
    previous = current;
  }
  const last = at(1);
  capEnd(b, previous, b.vertex(last[0], last[1], last[2]), segs);
}

// ---- Plump solid shells -------------------------------------------------------
// A sheet is a mid-surface: vertices arranged in rows (a row is either a
// single pole vertex or a full row; rows of a closed sheet wrap around).
// Margin vertices are flagged `boundary`; `top` / `bot` are the offsets of the
// upper and lower skins along the sheet normal, at the margin as well. `key`
// names a fixed topology so its triangulation is worked out only once.
export class Sheet {
  constructor() { this.P = []; this.boundary = []; this.top = []; this.bot = []; this.rows = []; this.n = 0; this.closed = false; this.key = null; }
  reset(closed = false, key = null) {
    this.P.length = this.boundary.length = this.top.length = this.bot.length = this.rows.length = 0;
    this.n = 0; this.closed = closed; this.key = key;
    return this;
  }
  add(x, y, z, boundary = 0, top = 0, bot = 0) {
    this.P.push(x, y, z); this.boundary.push(boundary); this.top.push(top); this.bot.push(bot);
    return this.n++;
  }
  // Append a row of `width` vertices that were just added consecutively.
  row(first, width = 1) {
    const r = new Array(width);
    for (let j = 0; j < width; j++) r[j] = first + j;
    this.rows.push(r);
  }
}

// Purely combinatorial triangulation (so topology never depends on the pose).
// Diagonals mirror about the row middle and are flipped where a triangle
// would otherwise have three margin vertices, so no cell lies flat in the rim.
export function sheetTriangles(sheet, flip = false) {
  const out = [], bd = sheet.boundary, rows = sheet.rows, closed = sheet.closed;
  const push = flip ? (a, b, c) => out.push(a, c, b) : (a, b, c) => out.push(a, b, c);
  const all = (a, b, c) => bd[a] && bd[b] && bd[c];
  for (let r = 0; r + 1 < rows.length; r++) {
    const A = rows[r], B = rows[r + 1];
    if (A.length === 1 && B.length === 1) continue;
    const W = Math.max(A.length, B.length), n = closed ? W : W - 1;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % W;
      if (A.length === 1) push(A[0], B[k], B[j]);
      else if (B.length === 1) push(A[j], A[k], B[0]);
      else {
        const a0 = A[j], a1 = A[k], b0 = B[j], b1 = B[k];
        let diagonal = closed || j < n / 2 ? 0 : 1;
        if (diagonal === 0 && (all(a0, a1, b1) || all(a0, b1, b0))) diagonal = 1;
        else if (diagonal === 1 && (all(a0, a1, b0) || all(a1, b1, b0))) diagonal = 0;
        if (diagonal === 0) { push(a0, a1, b1); push(a0, b1, b0); } else { push(a0, a1, b0); push(a1, b1, b0); }
      }
    }
  }
  return out;
}

// Triangles of the sheet plus its perimeter: directed margin edges (as used by
// the upper skin) and each margin vertex's neighbours along them.
const topologies = new Map();
function topology(sheet, flip) {
  const key = sheet.key && `${sheet.key}|${flip ? 1 : 0}`;
  const known = key && topologies.get(key);
  if (known) return known;
  const tris = sheetTriangles(sheet, flip), n = sheet.n, used = new Set(), edges = [];
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) used.add(tris[t + e] * n + tris[t + (e + 1) % 3]);
  const slot = new Int32Array(n).fill(-1), next = new Int32Array(n), prev = new Int32Array(n), rim = [];
  for (const code of used) {
    const a = Math.floor(code / n), c = code % n;
    if (used.has(c * n + a)) continue;
    edges.push(a, c);
    next[a] = c; prev[c] = a;
    slot[a] = rim.length;
    rim.push(a);
  }
  const made = { tris, edges, slot, next, prev, rim };
  if (key) topologies.set(key, made);
  return made;
}

// Inflate a sheet into a closed solid: an upper skin (+normal * top), a lower
// skin (-normal * bot) and, along the margin, `rings` strips of vertices
// rolled around a half-ellipse from one skin to the other. The rim keeps the
// full margin thickness and bulges outward in the surface by `bevel` times
// half that thickness (1 = semicircular). Vertices: upper, lower, rim.
let _normals = new Float64Array(3 * 1024);
export function shell(b, sheet, flip = false, { rings = 2, bevel = 1 } = {}) {
  const { tris, edges, slot, next, prev, rim } = topology(sheet, flip), P = sheet.P, n = sheet.n;
  if (_normals.length < n * 3) _normals = new Float64Array(n * 3 * 2);
  const N = _normals;
  N.fill(0, 0, n * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, c = tris[t + 1] * 3, d = tris[t + 2] * 3;
    const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2];
    const vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    N[a] += x; N[a + 1] += y; N[a + 2] += z;
    N[c] += x; N[c + 1] += y; N[c + 2] += z;
    N[d] += x; N[d + 1] += y; N[d + 2] += z;
  }
  const upper = b.nv, lower = upper + n, around = lower + n, R = rim.length;
  for (let i = 0; i < n; i++) {
    const o = i * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1, k = sheet.top[i];
    N[o] /= l; N[o + 1] /= l; N[o + 2] /= l;
    b.vertex(P[o] + N[o] * k, P[o + 1] + N[o + 1] * k, P[o + 2] + N[o + 2] * k);
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3, k = sheet.bot[i];
    b.vertex(P[o] - N[o] * k, P[o + 1] - N[o + 1] * k, P[o + 2] - N[o + 2] * k);
  }
  for (let m = 1; m <= rings; m++) {
    const turn = Math.PI * (0.5 - m / (rings + 1)), cs = Math.cos(turn), sn = Math.sin(turn);
    for (const i of rim) {
      const o = i * 3, p = prev[i] * 3, q = next[i] * 3;
      // Outward in the surface: (direction of travel) x (normal).
      const tx = P[q] - P[p], ty = P[q + 1] - P[p + 1], tz = P[q + 2] - P[p + 2];
      let x = ty * N[o + 2] - tz * N[o + 1], y = tz * N[o] - tx * N[o + 2], z = tx * N[o + 1] - ty * N[o];
      const l = Math.hypot(x, y, z) || 1, half = (sheet.top[i] + sheet.bot[i]) / 2;
      const out = bevel * half * cs / l, h = (sheet.top[i] - sheet.bot[i]) / 2 + half * sn;
      b.vertex(P[o] + x * out + N[o] * h, P[o + 1] + y * out + N[o + 1] * h, P[o + 2] + z * out + N[o + 2] * h);
    }
  }
  for (let t = 0; t < tris.length; t += 3) {
    b.tri(upper + tris[t], upper + tris[t + 1], upper + tris[t + 2]);
    b.tri(lower + tris[t + 2], lower + tris[t + 1], lower + tris[t]);
  }
  for (let e = 0; e < edges.length; e += 2) {
    const i = edges[e], j = edges[e + 1], si = slot[i], sj = slot[j];
    let a = upper + i, c = upper + j;
    for (let m = 0; m <= rings; m++) {
      const a1 = m < rings ? around + m * R + si : lower + i, c1 = m < rings ? around + m * R + sj : lower + j;
      b.tri(c, a, a1); b.tri(c, a1, c1);
      a = a1; c = c1;
    }
  }
}

// ---- Verification helper ------------------------------------------------------
// Every edge of a closed oriented 2-manifold is used exactly twice, once in
// each direction. Returns the number of edges violating that.
export function manifoldDefects(idx, count = idx.length) {
  const edges = new Map();
  for (let t = 0; t < count; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + (e + 1) % 3], key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      const rec = edges.get(key) ?? [0, 0];
      rec[a < b ? 0 : 1]++;
      edges.set(key, rec);
    }
  }
  let bad = 0;
  for (const [f, r] of edges.values()) if (f !== 1 || r !== 1) bad++;
  return bad;
}
