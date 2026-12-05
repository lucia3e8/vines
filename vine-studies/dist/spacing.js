// Each footprint is the intersection of eight strips around the silhouette.
// A separating strip guarantees a gap, including while the leaf unfolds.
import { organEnvelope } from './organs.js';

const axes = Array.from({length:8}, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
const turns = [0, .24, -.24, .49, -.49, .74, -.74];

function footprint(node, envelope, gap) {
  const angle = Math.round(node.angle * 30) / 30;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const limits = new Float64Array(axes.length * 2);
  for (const [i, [nx, ny]] of axes.entries()) {
    const u = nx * cos + ny * sin;
    const v = ny * cos - nx * sin;
    let min = 0, max = 0;
    for (const [x, y] of envelope.points) {
      const projection = x * u + y * v;
      min = Math.min(min, projection);
      max = Math.max(max, projection);
    }
    const center = node.x * nx + node.y * ny;
    const margin = gap / 2 + envelope.pixelMargin;
    limits[i * 2] = center + min - margin;
    limits[i * 2 + 1] = center + max + margin;
  }
  return limits;
}

function intersects(a, b) {
  for (let i = 0; i < a.length; i += 2) {
    if (a[i + 1] < b[i] || b[i + 1] < a[i]) return false;
  }
  return true;
}

// Solve once for the entire growth cycle. Never evict an unfolding leaf when
// a neighboring flower opens. Keep each organ rooted at its original petiole.
export function spaceOrgans(nodes, {width, height, gap}) {
  const priority = {flower:2, leaf:1, bud:0};
  const ordered = [...nodes].sort((a,b) =>
    priority[b.kind] - priority[a.kind] || b.length - a.length || a.seed - b.seed);
  const accepted = [];
  const reserved = [];
  for (const node of ordered) {
    let placed = false;
    for (const fraction of [1, .84, .70]) {
      const candidate = {...node, length:node.length * fraction, width:node.width * fraction};
      const envelope = organEnvelope(candidate);
      for (const turn of turns) {
        candidate.angle = node.angle + turn;
        const bounds = footprint(candidate, envelope, gap);
        if (bounds[0] < 0 || bounds[1] > width || bounds[8] < 0 || bounds[9] > height) continue;
        if (reserved.some(other => intersects(bounds, other))) continue;
        accepted.push(candidate);
        reserved.push(bounds);
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  return accepted.sort((a,b) => a.depth - b.depth);
}
