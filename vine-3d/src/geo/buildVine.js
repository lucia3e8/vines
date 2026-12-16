// VinePlan -> live Three.js rig. Pure BufferGeometry work (no DOM), shared by
// the browser viewer and the headless scripts.
//
//   const rig = createVineRig(plan, material);
//   scene.add(rig.group); rig.update(growth);
//
// Group children: 'Stems' and 'Blossoms', preceded by 'Cradle' on forms with a
// printed base, all sharing the one monochrome material.
import { BufferGeometry, BufferAttribute, Group, Mesh, DynamicDrawUsage, Sphere, Box3, Vector3 } from 'three';
import { clamp } from '../sim/math3d.js';
import { MeshBuilder } from './mesh.js';
import { mergeStems } from './stems3d.js';
import { buildOrgan } from './organs3d.js';
import { airtagCase } from './airtagCase.js';

export const groupNames = (plan) => (plan.support.base ? ['Cradle', 'Stems', 'Blossoms'] : ['Stems', 'Blossoms']);
const UNFURL_STEPS = 256;      // unfurl quantization: 0 = unborn, UNFURL_STEPS = mature

function bounded(geometry, plan) {
  const { min, max, center, radius } = plan.bounds, pad = 0.25;
  geometry.boundingSphere = new Sphere(new Vector3(...center), radius + pad);
  geometry.boundingBox = new Box3(new Vector3(min[0] - pad, min[1] - pad, min[2] - pad), new Vector3(max[0] + pad, max[1] + pad, max[2] + pad));
  return geometry;
}

// Merged stem tubes, rebuilt on every change into capacity-managed buffers.
class StemBatch {
  constructor(name, plan, material) {
    this.plan = plan;
    this.stems = plan.stems;
    this.builder = new MeshBuilder();
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.name = name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.capacity = [0, 0];
    this.visible = 0;
    // Mature size is (nearly always) the largest: allocate once.
    if (this.stems.length) { mergeStems(this.stems, 1, this.builder); this.allocate(); }
  }
  allocate() {
    const b = this.builder;
    this.capacity = [Math.ceil(b.nv * 1.15) + 64, Math.ceil(b.ni * 1.15) + 192];
    const geometry = bounded(new BufferGeometry(), this.plan);
    const attr = (size, item) => { const a = new BufferAttribute(new Float32Array(size * item), item); a.setUsage(DynamicDrawUsage); return a; };
    geometry.setAttribute('position', attr(this.capacity[0], 3));
    geometry.setAttribute('normal', attr(this.capacity[0], 3));
    const index = new BufferAttribute(new Uint32Array(this.capacity[1]), 1);
    index.setUsage(DynamicDrawUsage);
    geometry.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }
  update(growth) {
    if (!this.stems.length) { this.mesh.visible = false; return; }
    const b = mergeStems(this.stems, growth, this.builder);
    if (b.nv > this.capacity[0] || b.ni > this.capacity[1]) this.allocate();
    const g = this.mesh.geometry;
    g.attributes.position.array.set(b.pos.subarray(0, b.nv * 3));
    g.attributes.normal.array.set(b.nrm.subarray(0, b.nv * 3));
    g.index.array.set(b.idx.subarray(0, b.ni));
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.index.needsUpdate = true;
    g.setDrawRange(0, b.ni);
    this.visible = b.visible;
    this.mesh.visible = b.ni > 0;
  }
  get vertices() { return this.stems.length ? this.builder.nv : 0; }
  get indices() { return this.stems.length ? this.builder.ni : 0; }
  dispose() { this.mesh.geometry.dispose(); }
}

// All blossoms in a single merged geometry. Each one owns a
// fixed slot (its topology never changes); organs are ordered by birth, so
// the born ones are always a prefix and the draw range simply grows.
class OrganBatch {
  constructor(name, plan, material) {
    const scratch = this.scratch = new MeshBuilder();
    this.organs = plan.organs;                                    // sorted by birth
    this.slots = [];
    let nv = 0, ni = 0;
    const parts = [];
    for (const organ of this.organs) {
      buildOrgan(organ, 1, scratch);
      const slot = { v0: nv, vn: scratch.nv, i0: ni, in: scratch.ni, q: UNFURL_STEPS };
      this.slots.push(slot);
      parts.push({ pos: scratch.pos.slice(0, scratch.nv * 3), nrm: scratch.nrm.slice(0, scratch.nv * 3), idx: scratch.idx.slice(0, scratch.ni) });
      nv += scratch.nv; ni += scratch.ni;
    }
    this.pos = new Float32Array(nv * 3); this.nrm = new Float32Array(nv * 3); this.idx = new Uint32Array(ni);
    parts.forEach((part, k) => {
      const slot = this.slots[k];
      this.place(slot, this.organs[k], part.pos, part.nrm);
      for (let i = 0; i < part.idx.length; i++) this.idx[slot.i0 + i] = part.idx[i] + slot.v0;
    });
    const geometry = bounded(new BufferGeometry(), plan);
    const dynamic = (array) => { const a = new BufferAttribute(array, 3); a.setUsage(DynamicDrawUsage); return a; };
    geometry.setAttribute('position', dynamic(this.pos));
    geometry.setAttribute('normal', dynamic(this.nrm));
    geometry.setIndex(new BufferAttribute(this.idx, 1));
    geometry.setDrawRange(0, 0);
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.born = 0; this.active = 0;
  }
  // Local (forward, right, up) -> world, written into the organ's slot.
  place(slot, o, pos, nrm) {
    const f = o.forward, r = o.right, u = o.up, p = o.pos, P = this.pos, N = this.nrm;
    for (let i = 0, w = slot.v0 * 3; i < slot.vn * 3; i += 3, w += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2], a = nrm[i], b = nrm[i + 1], c = nrm[i + 2];
      P[w] = p[0] + f[0] * x + r[0] * y + u[0] * z;
      P[w + 1] = p[1] + f[1] * x + r[1] * y + u[1] * z;
      P[w + 2] = p[2] + f[2] * x + r[2] * y + u[2] * z;
      N[w] = f[0] * a + r[0] * b + u[0] * c;
      N[w + 1] = f[1] * a + r[1] * b + u[1] * c;
      N[w + 2] = f[2] * a + r[2] * b + u[2] * c;
    }
  }
  update(growth) {
    const g = this.mesh.geometry, position = g.attributes.position, normal = g.attributes.normal;
    let born = 0, active = 0, changed = 0;
    for (let k = 0; k < this.organs.length; k++) {
      const o = this.organs[k];
      if (growth <= o.birth) break;                               // sorted by birth: the rest are unborn
      born++;
      const t = clamp((growth - o.birth) / Math.max(1e-6, o.finish - o.birth));
      const q = Math.max(1, Math.round(t * UNFURL_STEPS)), slot = this.slots[k];
      if (q < UNFURL_STEPS) active++;
      if (q === slot.q) continue;                                 // mature or unchanged: untouched
      const s = buildOrgan(o, q / UNFURL_STEPS, this.scratch);
      if (s.nv !== slot.vn || s.ni !== slot.in) throw new Error(`Blossom ${o.seed} changed topology while unfurling`);
      this.place(slot, o, s.pos, s.nrm);
      slot.q = q;
      position.addUpdateRange(slot.v0 * 3, slot.vn * 3);
      normal.addUpdateRange(slot.v0 * 3, slot.vn * 3);
      changed++;
    }
    if (changed) {
      // Too many ranges (or nobody consuming them, as in Node): upload whole.
      if (position.updateRanges.length > 96) { position.clearUpdateRanges(); normal.clearUpdateRanges(); }
      position.needsUpdate = normal.needsUpdate = true;
    }
    this.born = born; this.active = active;
    g.setDrawRange(0, this.indices);
    this.mesh.visible = born > 0;
  }
  get vertices() { const s = this.slots[this.born - 1]; return s ? s.v0 + s.vn : 0; }
  get indices() { const s = this.slots[this.born - 1]; return s ? s.i0 + s.in : 0; }
  dispose() { this.mesh.geometry.dispose(); }
}

// The case base stands complete from the first moment; only the vines grow.
class BaseBatch {
  constructor(name, plan, material) {
    const { positions, normals, indices } = airtagCase(), geometry = bounded(new BufferGeometry(), plan);
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.vertices = positions.length / 3;
    this.indices = indices.length;
  }
  update() {}
  dispose() { this.mesh.geometry.dispose(); }
}

const BATCHES = { Cradle: BaseBatch, Stems: StemBatch, Blossoms: OrganBatch };

export function createVineRig(plan, material) {
  const group = new Group();
  group.name = `Vine_${plan.form}_${plan.seed}`;
  const names = groupNames(plan), batches = Object.fromEntries(names.map((name) => [name, new BATCHES[name](name, plan, material)]));
  for (const name of names) group.add(batches[name].mesh);
  const radii = plan.organs.map((o) => o.radius);
  let current = -1, matureHeight = 1;

  function update(growth) {
    const g = clamp(Number.isFinite(growth) ? growth : 0);
    if (g === current) return;
    current = g;
    for (const name of names) batches[name].update(g);
  }

  function getStats() {
    const { Stems, Blossoms } = batches, sum = (key) => names.reduce((total, name) => total + batches[name][key], 0);
    return {
      growth: current,
      stems: Stems.visible, blossoms: Blossoms.born, unfolding: Blossoms.active,
      triangles: sum('indices') / 3,
      vertices: sum('vertices'),
      // Smallest and largest mature blossom, in studio units.
      blossomSpan: radii.length ? [2 * Math.min(...radii), 2 * Math.max(...radii)] : null,
      matureHeight,
    };
  }

  // Exactly what is visible now, trimmed and in world space, for exporters:
  // [{ name, positions, normals, indices }] (empty groups are skipped).
  function snapshot() {
    const out = [];
    for (const name of names) {
      const batch = batches[name], nv = batch.vertices, ni = batch.indices;
      if (!ni) continue;
      const g = batch.mesh.geometry;
      out.push({
        name,
        positions: g.attributes.position.array.slice(0, nv * 3),
        normals: g.attributes.normal.array.slice(0, nv * 3),
        indices: g.index.array.slice(0, ni),
      });
    }
    return out;
  }

  // Width, height and depth of what is visible now.
  function getSize() {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const name of names) {
      const batch = batches[name], P = batch.mesh.geometry.attributes.position?.array, n = batch.vertices * 3;
      for (let i = 0; i < n; i++) { const k = i % 3, v = P[i]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
    }
    return min[0] <= max[0] ? max.map((v, k) => v - min[k]) : null;
  }
  function dispose() {
    for (const name of names) batches[name].dispose();
    group.clear();
  }

  update(1);
  matureHeight = getSize()?.[1] ?? 1;
  update(0);
  return { group, plan, update, getStats, getSize, snapshot, dispose };
}

// Clean polylines for the optional ghost armature: [[ [x, y, z], ... ], ...]
// (closed loops repeat their first point).
export function buildSupportLines(plan) {
  const curves = plan.support?.guideGeometry?.curves ?? [];
  return curves.map((c) => {
    const pts = c.points.map((p) => [p[0], p[1], p[2]]);
    if (c.closed && pts.length) pts.push([...pts[0]]);
    return pts;
  });
}
