// The printed base of the AirTag case: cradle and keychain eyelet as one closed
// 2-manifold. The distance field of sim/airtag.js is meshed with surface nets
// (one vertex per cell the surface crosses), then every vertex is pulled onto
// the exact surface, so clearances hold to a few microns. The shell is not
// mirrored front to back: the back lip is the wider, snap-in one.
import { caseDistance, gradient, CRADLE, EYELET, TUBE } from '../sim/airtag.js';

const CELL = 0.045;
let cached = null;

function surfaceNet(field, lo, hi, cell) {
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / cell)), [nx, ny, nz] = n;
  const sx = 1, sy = nx + 1, sz = sy * (ny + 1), step = [sx, sy, sz];
  const at = (i, j, k) => [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];
  const value = new Float64Array(sz * (nz + 1));
  for (let k = 0, o = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, o++) value[o] = field(at(i, j, k));

  const vertexOf = new Int32Array(value.length).fill(-1), points = [], indices = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = i + j * sy + k * sz, sum = [0, 0, 0];
    let hits = 0;
    for (let a = 0; a < 3; a++) for (let c = 0; c < 4; c++) {
      const b = (a + 1) % 3, d = (a + 2) % 3, corner = [0, 0, 0];
      corner[b] = c & 1; corner[d] = c >> 1;
      const p = o + corner[0] * sx + corner[1] * sy + corner[2] * sz, u = value[p], v = value[p + step[a]];
      if ((u < 0) === (v < 0)) continue;
      corner[a] = u / (u - v);
      for (let q = 0; q < 3; q++) sum[q] += corner[q];
      hits++;
    }
    if (!hits) continue;
    let p = at(i + sum[0] / hits, j + sum[1] / hits, k + sum[2] / hits);
    for (let pass = 0; pass < 4; pass++) { const d = field(p), g = gradient(field, p); p = p.map((v, q) => v - d * g[q]); }
    vertexOf[o] = points.push(p) - 1;
  }
  // One quad around every grid edge the surface crosses.
  const far = (a, b) => Math.hypot(...points[a].map((v, q) => v - points[b][q]));
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const o = i + j * sy + k * sz;
    for (let a = 0; a < 3; a++) {
      const inside = value[o] < 0;
      if (inside === (value[o + step[a]] < 0)) continue;
      const b = step[(a + 1) % 3], d = step[(a + 2) % 3];
      const q = [o - b - d, o - d, o, o - b].map((c) => vertexOf[c]);
      if (!inside) q.reverse();
      if (far(q[0], q[2]) <= far(q[1], q[3])) indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else indices.push(q[0], q[1], q[3], q[1], q[2], q[3]);
    }
  }
  return { points, indices };
}

// { positions, normals, indices } in studio units. Built once, then shared.
export function airtagCase() {
  if (cached) return cached;
  const out = TUBE.rim + TUBE.radius + 2.5 * CELL, z = TUBE.radius + CRADLE.wall / 2 + 2.5 * CELL;
  const { points, indices } = surfaceNet(caseDistance, [-out, -out, -z], [out, EYELET.y + EYELET.outer + 2.5 * CELL, z], CELL);
  cached = {
    positions: Float32Array.from(points.flat()),
    normals: Float32Array.from(points.flatMap((p) => gradient(caseDistance, p, 2e-3))),
    indices: Uint32Array.from(indices),
  };
  return cached;
}
