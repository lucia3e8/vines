// 3D volumetric spacing solver. Solved once for the whole growth cycle: every
// organ reserves its mature oriented box up front, so nothing pops or is
// evicted while a neighbour unfolds. Organs stay rooted at their petiole tip.
//
// Close packing: only a compact inner core of each organ is reserved, so plump
// rims, petals and bellies kiss and buttress each other (which is what makes
// the bouquet printable) while the cores never sink into one another.
//
// Organ local frame: (forward, right, up) with forward x right = up.
import { sub, madd, dot, length, rotate, clamp } from './math3d.js';

// Placement order by [kind][rank]: every node's lead blooms, then its lead
// leaves and bud, and only then the supporting blooms and foliage.
const PRIORITY = { flower: [6, 6, 3, 3], umbel: [6], leaf: [5, 2], bud: [4, 1] };
const priority = (o) => PRIORITY[o.kind][o.rank ?? 0];
const SCALES = [1, 0.88, 0.77];
const LEAD_SCALES = [...SCALES, 0.68, 0.6];      // a node's lead bloom tries hardest to fit
export const CORE = { flower: 0.73, umbel: 0.78, bud: 0.74, leaf: 0.72 };
// [yaw, pitch, roll] in radians: about up, right and forward at the anchor.
const TURNS = [
  [0, 0, 0], [0.28, 0, 0], [-0.28, 0, 0], [0, 0.26, 0], [0, -0.26, 0],
  [0.5, 0.12, 0.2], [-0.5, 0.12, -0.2], [0, 0.5, 0], [0, 0, 0.45], [0, 0, -0.45],
  [0.8, 0, 0], [-0.8, 0, 0], [0.4, -0.4, 0], [-0.4, -0.4, 0],
  [0, -0.6, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], [1.1, 0, 0], [-1.1, 0, 0],
];
// Mature extents: forward [u0, u1] x length, half-width v x width, and normal
// [w0, w1] x length. Omitted w means radially symmetric about forward.
const EXTENTS = {
  'ivy:leaf': [-0.17, 1.04, 0.52, -0.16, 0.2],
  'pea:leaf': [-0.05, 1.05, 0.55, -0.18, 0.14],
  'bell:leaf': [-0.15, 1.03, 0.54, -0.2, 0.16],
  'pea:flower': [-0.13, 0.66, 0.52, -0.25, 0.76],
  'bell:flower': [-0.14, 1.02, 0.59],
  umbel: [-0.01, 0.97, 0.53],
  bud: [-0.06, 1, 0.54],
};

export function organExtents(o) {
  const [u0, u1, v, w0, w1] = EXTENTS[`${o.species}:${o.kind}`] ?? EXTENTS[o.kind] ?? EXTENTS.bud;
  const half = v * o.width;
  return w0 === undefined
    ? { u0: u0 * o.length, u1: u1 * o.length, v: half, w0: -half, w1: half }
    : { u0: u0 * o.length, u1: u1 * o.length, v: half, w0: w0 * o.length, w1: w1 * o.length };
}

// The organ's mature box: full extents by default, or its inner `core`.
export function organOBB(o, gap = 0, core = 1) {
  const { u0, u1, v, w0, w1 } = organExtents(o), g = gap / 2;
  const e = [(u1 - u0) / 2 * core + g, v * core + g, (w1 - w0) / 2 * core + g];
  return {
    c: madd(madd(o.pos, o.forward, (u0 + u1) / 2), o.up, (w0 + w1) / 2),
    axes: [o.forward, o.right, o.up], e, radius: length(e),
  };
}

export function obbCorners(box) {
  const out = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    out.push(madd(madd(madd(box.c, box.axes[0], i * box.e[0]), box.axes[1], j * box.e[1]), box.axes[2], k * box.e[2]));
  }
  return out;
}

// Exact OBB overlap by the separating axis theorem: 3 + 3 face normals and
// the 9 edge cross products.
export function obbIntersect(a, b) {
  const R = [[], [], []], A = [[], [], []];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    R[i][j] = dot(a.axes[i], b.axes[j]);
    A[i][j] = Math.abs(R[i][j]) + 1e-9;
  }
  const d = sub(b.c, a.c), t = [dot(d, a.axes[0]), dot(d, a.axes[1]), dot(d, a.axes[2])];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(t[i]) > a.e[i] + b.e[0] * A[i][0] + b.e[1] * A[i][1] + b.e[2] * A[i][2]) return false;
  }
  for (let j = 0; j < 3; j++) {
    if (Math.abs(t[0] * R[0][j] + t[1] * R[1][j] + t[2] * R[2][j]) > a.e[0] * A[0][j] + a.e[1] * A[1][j] + a.e[2] * A[2][j] + b.e[j]) return false;
  }
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const j1 = (j + 1) % 3, j2 = (j + 2) % 3;
      const ra = a.e[i1] * A[i2][j] + a.e[i2] * A[i1][j];
      const rb = b.e[j1] * A[i][j2] + b.e[j2] * A[i][j1];
      if (Math.abs(t[i2] * R[i1][j] - t[i1] * R[i2][j]) > ra + rb) return false;
    }
  }
  return true;
}

export function segmentDistance(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 > 0 ? clamp(dot(sub(p, a), ab) / l2) : 0;
  return length(sub(p, madd(a, ab, t)));
}

// Turned and scaled about the stalk tip (`joint`), which stays sunk into the
// organ by `socket` of its length whatever the pose.
function posed(o, fraction, [yaw, pitch, roll]) {
  let { forward, right, up } = o;
  if (yaw) { forward = rotate(forward, up, yaw); right = rotate(right, up, yaw); }
  if (pitch) { forward = rotate(forward, right, pitch); up = rotate(up, right, pitch); }
  if (roll) { right = rotate(right, forward, roll); up = rotate(up, forward, roll); }
  const size = o.length * fraction;
  return { ...o, pos: madd(o.joint, forward, -o.socket * size), forward, right, up, length: size, width: o.width * fraction, scale: fraction };
}

// drafts: [{ seed, kind, species, joint, socket, forward, right, up, length, width, anchor?, rank? }]
// (rank 0 leads its cluster, higher ranks fill in).
// capsules: primary stem segments [{ a, b, r }]. Returns the accepted organs
// (possibly reduced or slightly re-aimed); crowded nodes stay dormant.
export function spaceOrgans3d(drafts, { gap = -0.018, capsules = [], floorY = null, supportDistance = null } = {}) {
  const ordered = [...drafts].sort((a, b) =>
    priority(b) - priority(a) || (a.rank ?? 0) - (b.rank ?? 0) || b.length - a.length || a.seed - b.seed);
  const accepted = [], reserved = [];
  for (const node of ordered) {
    const reach = 1.6 * Math.max(node.length, node.width), core = CORE[node.kind];
    const anchor = node.anchor ?? node.joint;
    // Stem segments near the organ, minus the stretch it is attached to.
    const stems = capsules.filter((c) =>
      segmentDistance(node.joint, c.a, c.b) < reach + c.r &&
      segmentDistance(anchor, c.a, c.b) > Math.max(0.07, 2.5 * c.r));
    const neighbours = reserved.filter((box) => length(sub(box.c, node.joint)) < reach + box.radius);
    search: for (const fraction of priority(node) === 6 && !node.rank ? LEAD_SCALES : SCALES) {
      for (const turn of TURNS) {
        const candidate = posed(node, fraction, turn), box = organOBB(candidate, gap * fraction, core);
        // A blade may lie right against a stem; rounder organs keep off it.
        const clear = node.kind === 'leaf' ? box.e[2] : 0.3 * Math.min(box.e[0], box.e[1]);
        if (supportDistance && supportDistance(box.c) < clear) continue;
        if (floorY !== null && obbCorners(organOBB(candidate)).some((p) => p[1] < floorY)) continue;
        if (stems.some((c) => segmentDistance(box.c, c.a, c.b) < c.r + clear)) continue;
        if (neighbours.some((other) =>
          length(sub(other.c, box.c)) < other.radius + box.radius && obbIntersect(box, other))) continue;
        accepted.push(candidate);
        reserved.push(box);
        break search;
      }
    }
  }
  return accepted;
}

// A stalk that `bears` organs survives only while at least one of them does,
// so a dormant node never leaves an empty petiole behind.
export function pruneOrphans(stems, organs) {
  const living = new Set(organs.map((o) => o.seed));
  return stems.filter((s) => !s.bears || s.bears.some((seed) => living.has(seed)));
}
