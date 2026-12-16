// Layered blossom packing, solved once for the whole growth cycle: every
// blossom reserves its mature place up front, so nothing pops or is evicted
// while a neighbour opens.
//
// Only a tight inner core (a thin disk about half as wide as the flower) is
// reserved. Outer petals are free to overlap and shingle, while the cores, and
// with them the dimpled centers, stay apart. The largest blossoms are dealt
// first; each smaller tier then goes wherever the blanket is still most open.
//
// A blossom { pos, forward, right, up, radius } is rooted at `pos`, the tip of
// its stalk inside the receptacle, and faces `forward`.
import { madd, dot, sub, dist, length, normalize } from './math3d.js';

// In units of the blossom's outer radius: the core disk (its height along
// `forward`, radius and half thickness) and the mature extents.
export const CORE = { at: 0.22, radius: 0.5, half: 0.1 };
export const EXTENTS = { back: -0.3, front: 0.78, side: 1.06 };
const CENTERS = 0.46;        // least center distance, as a share of both radii together

export const coreOf = (o, k = 1) => ({
  c: madd(o.pos, o.forward, CORE.at * o.radius), f: o.forward, r: CORE.radius * o.radius * k, h: CORE.half * o.radius * k,
});

// Half-width of a cylinder along the unit axis n.
const support = (c, n) => { const k = Math.abs(dot(c.f, n)); return c.h * k + c.r * Math.sqrt(Math.max(0, 1 - k * k)); };

// Cylinders are disjoint if any axis separates them. Testing only the natural
// candidates can call a near miss a hit, never the reverse.
export function coresIntersect(a, b) {
  const d = sub(b.c, a.c), l = length(d);
  if (l > Math.hypot(a.r, a.h) + Math.hypot(b.r, b.h)) return false;
  if (l < 1e-9) return true;
  const axes = [a.f, b.f, normalize(d)];
  for (const f of [a.f, b.f]) {
    const p = madd(d, f, -dot(d, f));
    if (length(p) > 1e-6) axes.push(normalize(p));
  }
  return !axes.some((n) => Math.abs(dot(d, n)) > support(a, n) + support(b, n));
}

// Lowest and highest coordinate of a mature blossom along axis k.
export function blossomSpan(o, k) {
  const n = o.forward[k], side = EXTENTS.side * Math.sqrt(Math.max(0, 1 - n * n)) * o.radius;
  // The back is the narrow receptacle; the petals start at the stalk tip.
  const ends = [0.05 * o.radius * n, EXTENTS.front * o.radius * n];
  const back = EXTENTS.back * o.radius * n, narrow = 0.3 * side;
  return [o.pos[k] + Math.min(ends[0] - side, ends[1] - side, back - narrow), o.pos[k] + Math.max(ends[0] + side, ends[1] + side, back + narrow)];
}

// Points enclosing a mature blossom whatever its cup and turn, as
// [forward, radial] stations of a body of revolution: the receptacle, the
// underside of the petals, their tips and the upper side.
const HULL = [[-0.2, 0], [-0.2, 0.3], [-0.02, 0.55], [0.1, 0.8], [0.15, 1.04], [0.45, 1.06], [0.76, 1.04], [0.5, 0.6]];
const SPOKES = Array.from({ length: 16 }, (_, i) => [Math.cos(Math.PI * i / 8), Math.sin(Math.PI * i / 8)]);

// Does the whole blossom stay where every distance field is at least `margin`?
export function staysClear(o, fields, margin = 0.02) {
  const { pos: p, forward: f, right: r, up: u, radius: R } = o;
  return HULL.every(([x, s]) => SPOKES.every(([c, n]) => {
    const q = [0, 1, 2].map((k) => p[k] + R * (f[k] * x + s * (r[k] * c + u[k] * n)));
    return fields.every((field) => field(q) >= margin);
  }));
}

// Uniform hash grid of wood samples { p, r }.
class Grid {
  constructor(cell = 0.3) { this.cell = cell; this.map = new Map(); }
  key(i, j, k) { return (i + 512) * 1048576 + (j + 512) * 1024 + k + 512; }
  add(p, r) {
    const [i, j, k] = p.map((v) => Math.floor(v / this.cell)), key = this.key(i, j, k);
    if (!this.map.has(key)) this.map.set(key, []);
    this.map.get(key).push({ p, r });
  }
  some(p, reach, test) {
    const lo = p.map((v) => Math.floor((v - reach) / this.cell)), hi = p.map((v) => Math.floor((v + reach) / this.cell));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const bucket = this.map.get(this.key(i, j, k));
      if (bucket && bucket.some(test)) return true;
    }
    return false;
  }
}

// Would wood at p stand in front of, or pierce, the face of blossom o?
function piercesFace(o, p, r, within) {
  const d = sub(p, o.pos), x = dot(d, o.forward), away = Math.sqrt(Math.max(0, dot(d, d) - x * x));
  return away < within * o.radius + r && x + r > (0.14 + 0.26 * away / o.radius) * o.radius && x - r < 1.4 * o.radius;
}

// tiers:   [{ name, radii: descending, sites: [{ joint, ... }] }], largest tier first
// poses:   (site, radius, tier) -> candidate blossoms, the preferred pose first;
//          each has a `stalk` polyline and `stalkRadius`
// wood:    [{ p, r }] samples of the vines
// keepOut: { wood, bloom } distance fields (blossoms obey both, stalks `wood`)
// pockets: [{ p, r }] bare spots no blossom may cover
// Returns the accepted candidates. Sites are tried most open first.
export function packBlossoms(tiers, poses, { wood = [], floorY = null, supportDistance = null, keepOut = null, pockets = [] } = {}) {
  const accepted = [], cores = [], grid = new Grid();
  const zones = keepOut && [...keepOut.wood, ...keepOut.bloom];
  for (const { p, r } of wood) grid.add(p, r);

  const fits = (o) => {
    if (floorY !== null && blossomSpan(o, 1)[0] < floorY + 0.004) return false;
    const core = coreOf(o);
    if (supportDistance && supportDistance(core.c) < 0) return false;
    for (let i = 0; i < accepted.length; i++) {
      const other = accepted[i], d = dist(other.pos, o.pos), sum = other.radius + o.radius;
      if (d < CENTERS * sum) return false;
      if (d > 1.2 * sum) continue;
      if (coresIntersect(core, cores[i])) return false;
      if (o.stalk.some((p) => piercesFace(other, p, o.stalkRadius, 0.62))) return false;
    }
    if (pockets.some(({ p, r }) => dist(p, o.pos) < 0.92 * o.radius + r)) return false;
    if (zones && !(staysClear(o, zones) && o.full.every((p) => keepOut.wood.every((field) => field(p) > 1.05 * o.stalkRadius)))) return false;
    return !grid.some(o.pos, 1.3 * o.radius, ({ p, r }) => piercesFace(o, p, r, 0.86));
  };
  const openness = (site, o) => dist(site.joint, o.pos) - 0.75 * o.radius;

  for (const tier of tiers) {
    const pool = tier.sites.map((site) => ({ site, open: Infinity, failed: Infinity }));
    for (const entry of pool) for (const o of accepted) entry.open = Math.min(entry.open, openness(entry.site, o));
    for (const radius of tier.radii) {
      let placed = null;
      const tried = new Set();
      while (!placed) {
        let best = null, score = -Infinity;
        for (const entry of pool) {
          // A site too cramped for one size is worth another look only once
          // the blossoms have become clearly smaller.
          if (tried.has(entry) || radius > 0.9 * entry.failed) continue;
          const s = Math.min(entry.open, 1) + entry.site.whim;
          if (s > score) { score = s; best = entry; }
        }
        if (!best) break;
        tried.add(best);
        placed = poses(best.site, radius, tier).find(fits) ?? null;
        if (!placed) best.failed = radius; else pool.splice(pool.indexOf(best), 1);
      }
      if (!placed) continue;
      accepted.push(placed);
      cores.push(coreOf(placed));
      for (const p of placed.stalk) grid.add(p, placed.stalkRadius);
      for (const entry of pool) entry.open = Math.min(entry.open, openness(entry.site, placed));
    }
  }
  return accepted;
}
