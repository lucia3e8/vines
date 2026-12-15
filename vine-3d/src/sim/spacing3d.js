// 3D volumetric spacing solver. Solved once for the whole growth cycle: every
// organ reserves its mature oriented box up front, so nothing pops or is
// evicted while a neighbour unfolds. Organs stay rooted at their petiole tip.
//
// Organ local frame: (forward, right, up) with forward x right = up.
import { sub, madd, dot, length, rotate, clamp } from './math3d.js';

const PRIORITY = { flower: 2, umbel: 2, leaf: 1, bud: 0 };
const SCALES = [1, 0.86, 0.72];
// [yaw, pitch, roll] in radians: about up, right and forward at the anchor.
const TURNS = [
  [0, 0, 0], [0.28, 0, 0], [-0.28, 0, 0], [0, 0.26, 0], [0, -0.26, 0],
  [0.5, 0.12, 0.2], [-0.5, 0.12, -0.2], [0, 0.5, 0], [0, 0, 0.45], [0, 0, -0.45],
  [0.8, 0, 0], [-0.8, 0, 0], [0.4, -0.4, 0], [-0.4, -0.4, 0],
];
// Mature extents: forward [u0, u1] x length, half-width v x width, and normal
// [w0, w1] x length. Omitted w means radially symmetric about forward.
const EXTENTS = {
  'ivy:leaf': [-0.15, 1, 0.5, -0.07, 0.1],
  'pea:leaf': [0.1, 1, 0.44, -0.05, 0.12],
  'bell:leaf': [0.08, 1, 0.46, -0.1, 0.1],
  'pea:flower': [-0.08, 0.95, 0.5, -0.2, 0.7],
  'bell:flower': [0, 1, 0.5],
  umbel: [0, 1, 0.5],
  bud: [0, 1, 0.5],
};

// Share of the solver gap an organ asks for. The ivy blade is a shallow
// V-cupped shell, so its box already carries air above the midrib.
const GAP_SHARE = { 'ivy:leaf': 0.45 };

export function organExtents(o) {
  const [u0, u1, v, w0, w1] = EXTENTS[`${o.species}:${o.kind}`] ?? EXTENTS[o.kind] ?? EXTENTS.bud;
  const half = v * o.width;
  return w0 === undefined
    ? { u0: u0 * o.length, u1: u1 * o.length, v: half, w0: -half, w1: half }
    : { u0: u0 * o.length, u1: u1 * o.length, v: half, w0: w0 * o.length, w1: w1 * o.length };
}

export function organOBB(o, gap = 0) {
  const { u0, u1, v, w0, w1 } = organExtents(o), g = gap / 2;
  const e = [(u1 - u0) / 2 + g, v + g, (w1 - w0) / 2 + g];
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

function posed(o, fraction, [yaw, pitch, roll]) {
  let { forward, right, up } = o;
  if (yaw) { forward = rotate(forward, up, yaw); right = rotate(right, up, yaw); }
  if (pitch) { forward = rotate(forward, right, pitch); up = rotate(up, right, pitch); }
  if (roll) { right = rotate(right, forward, roll); up = rotate(up, forward, roll); }
  return { ...o, forward, right, up, length: o.length * fraction, width: o.width * fraction, scale: fraction };
}

// drafts: [{ seed, kind, species, pos, forward, right, up, length, width, anchor? }]
// capsules: primary stem segments [{ a, b, r }]. Returns the accepted organs
// (possibly reduced or slightly re-aimed); crowded nodes stay dormant.
export function spaceOrgans3d(drafts, { gap = 0.02, capsules = [], floorY = null, supportDistance = null } = {}) {
  const ordered = [...drafts].sort((a, b) =>
    PRIORITY[b.kind] - PRIORITY[a.kind] || b.length - a.length || a.seed - b.seed);
  const accepted = [], reserved = [];
  for (const node of ordered) {
    const reach = 1.6 * Math.max(node.length, node.width) + gap;
    const anchor = node.anchor ?? node.pos, share = GAP_SHARE[`${node.species}:${node.kind}`] ?? 1;
    // Stem segments near the organ, minus the stretch it is attached to.
    const stems = capsules.filter((c) =>
      segmentDistance(node.pos, c.a, c.b) < reach + c.r &&
      segmentDistance(anchor, c.a, c.b) > Math.max(0.07, 2.5 * c.r));
    const neighbours = reserved.filter((box) => length(sub(box.c, node.pos)) < reach + box.radius);
    search: for (const fraction of SCALES) {
      for (const turn of TURNS) {
        const candidate = posed(node, fraction, turn), box = organOBB(candidate, gap * share);
        const clear = 0.6 * Math.min(box.e[0], box.e[1]);
        if (supportDistance && supportDistance(box.c) < clear) continue;
        if (floorY !== null && obbCorners(box).some((p) => p[1] < floorY)) continue;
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
