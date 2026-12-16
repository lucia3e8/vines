// Pure serializers (no DOM, no Node APIs) for rig.snapshot() parts:
//   parts = [{ name, positions: Float32Array, normals: Float32Array, indices: Uint32Array }]
// toOBJ -> string, toSTL / toGLB -> Uint8Array.

import { UNIT_MM } from '../sim/airtag.js';

export const PRINT_HEIGHT_MM = 120;
// Forms with a real-life size: millimeters per studio unit.
export const TRUE_SCALE = { airtag: UNIT_MM };

export function partsExtent(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { positions: P } of parts) {
    for (let i = 0; i < P.length; i++) { const k = i % 3, v = P[i]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return { min, max, size: max.map((v, k) => v - min[k]) };
}

// Parts scaled uniformly to `height` units tall, centered over the origin and
// standing on y = 0. With up = 'z' the model is also turned a quarter about X,
// into the Z-up convention of slicer beds (so it stands on z = 0).
export function scaledParts(parts, height, up = 'y') {
  if (!parts.length) return parts;
  const { min, max, size } = partsExtent(parts), k = height / size[1];
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, turn = up === 'z';
  return parts.map((part) => {
    const P = part.positions, positions = new Float32Array(P.length), N = part.normals, normals = new Float32Array(N);
    for (let i = 0; i < P.length; i += 3) {
      const x = (P[i] - cx) * k, y = (P[i + 1] - min[1]) * k, z = (P[i + 2] - cz) * k;
      positions[i] = x; positions[i + 1] = turn ? -z : y; positions[i + 2] = turn ? y : z;
      if (turn) { normals[i + 1] = -N[i + 2]; normals[i + 2] = N[i + 1]; }
    }
    return { ...part, positions, normals };
  });
}

// Parts scaled by `k` and laid flat, face up: centered over the origin, their
// thin axis Z standing on z = 0.
export function flatParts(parts, k = UNIT_MM) {
  if (!parts.length) return parts;
  const { min, max } = partsExtent(parts), from = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
  return parts.map((part) => ({ ...part, positions: part.positions.map((v, i) => (v - from[i % 3]) * k) }));
}

export function toOBJ(parts, title = 'Underleaf 3D vine', note = 'Y-up') {
  const out = [`# ${title}`, `# single-material sculptural model, ${note}`];
  const n = (x) => (Math.abs(x) < 5e-7 ? '0' : x.toFixed(6).replace(/\.?0+$/, ''));
  let base = 1;
  for (const part of parts) {
    out.push(`o ${part.name}`, `g ${part.name}`);
    const P = part.positions, N = part.normals, I = part.indices;
    for (let i = 0; i < P.length; i += 3) out.push(`v ${n(P[i])} ${n(P[i + 1])} ${n(P[i + 2])}`);
    for (let i = 0; i < N.length; i += 3) out.push(`vn ${n(N[i])} ${n(N[i + 1])} ${n(N[i + 2])}`);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] + base, b = I[i + 1] + base, c = I[i + 2] + base;
      out.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    }
    base += P.length / 3;
  }
  return out.join('\n') + '\n';
}

// Binary STL (80-byte header, uint32 count, 50 bytes per facet).
export function toSTL(parts, title = 'Underleaf 3D vine') {
  const triangles = parts.reduce((sum, p) => sum + p.indices.length / 3, 0);
  const bytes = new Uint8Array(84 + triangles * 50), view = new DataView(bytes.buffer);
  for (let i = 0; i < Math.min(79, title.length); i++) bytes[i] = title.charCodeAt(i) & 0x7f;
  view.setUint32(80, triangles, true);
  let o = 84;
  for (const { positions: P, indices: I } of parts) {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      view.setFloat32(o, x / l, true); view.setFloat32(o + 4, y / l, true); view.setFloat32(o + 8, z / l, true);
      for (const [k, v] of [[12, a], [24, b], [36, c]]) {
        view.setFloat32(o + k, P[v], true); view.setFloat32(o + k + 4, P[v + 1], true); view.setFloat32(o + k + 8, P[v + 2], true);
      }
      o += 50;
    }
  }
  return bytes;
}

// Binary glTF 2.0: one node per named group under a root, uint32 indices,
// float32 POSITION + NORMAL. Parts share one matte material unless they bring
// their own { name, color, roughness, metalness }.
export function toGLB(parts, { name = 'Vine', color = [0.91, 0.89, 0.85, 1], roughness = 0.84 } = {}) {
  const shared = { name: 'Monochrome', color, roughness, metalness: 0 }, materials = [...new Set(parts.map((p) => p.material ?? shared))];
  const views = [], accessors = [], meshes = [], nodes = [{ name, children: [] }], chunks = [];
  let offset = 0;
  const addView = (array, target) => {
    const data = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    chunks.push([offset, data]);
    offset += Math.ceil(data.byteLength / 4) * 4;
    return views.length - 1;
  };
  for (const part of parts) {
    const P = part.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
    const position = accessors.push({ bufferView: addView(P, 34962), componentType: 5126, count: P.length / 3, type: 'VEC3', min: lo, max: hi }) - 1;
    const normal = accessors.push({ bufferView: addView(part.normals, 34962), componentType: 5126, count: P.length / 3, type: 'VEC3' }) - 1;
    const indices = accessors.push({ bufferView: addView(part.indices, 34963), componentType: 5125, count: part.indices.length, type: 'SCALAR' }) - 1;
    meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices, material: materials.indexOf(part.material ?? shared), mode: 4 }] });
    nodes[0].children.push(nodes.push({ name: part.name, mesh: meshes.length - 1 }) - 1);
  }
  const gltf = {
    asset: { version: '2.0', generator: 'Underleaf 3D' },
    scene: 0, scenes: [{ name, nodes: [0] }], nodes, meshes,
    materials: materials.map((m) => ({ name: m.name, pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metalness, roughnessFactor: m.roughness } })),
    buffers: [{ byteLength: offset }], bufferViews: views, accessors,
  };
  if (!parts.length) { delete gltf.meshes; delete gltf.materials; delete gltf.buffers; delete gltf.bufferViews; delete gltf.accessors; delete nodes[0].children; }
  let json = JSON.stringify(gltf);
  while (json.length % 4) json += ' ';
  const jsonBytes = new Uint8Array(json.length);
  for (let i = 0; i < json.length; i++) jsonBytes[i] = json.charCodeAt(i);   // generator emits ASCII only
  const hasBin = offset > 0, total = 12 + 8 + jsonBytes.length + (hasBin ? 8 + offset : 0);
  const bytes = new Uint8Array(total), view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.length, true); view.setUint32(16, 0x4e4f534a, true);
  bytes.set(jsonBytes, 20);
  if (hasBin) {
    const start = 20 + jsonBytes.length;
    view.setUint32(start, offset, true); view.setUint32(start + 4, 0x004e4942, true);
    for (const [at, data] of chunks) bytes.set(data, start + 8 + at);
  }
  return bytes;
}

// Read back a binary glTF written by toGLB, for the headless checks:
// { json, meshes: [{ name, material, positions, normals, indices }], min, max, size }.
export function readGLB(bytes) {
  const data = Uint8Array.from(bytes), view = new DataView(data.buffer);          // a copy: file buffers may be unaligned
  const jsonLength = view.getUint32(12, true), start = 28 + jsonLength;
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== data.length) throw new Error('Not a complete binary glTF 2.0 file');
  if (view.getUint32(16, true) !== 0x4e4f534a || view.getUint32(start - 4, true) !== 0x004e4942) throw new Error('Unexpected glTF chunks');
  const json = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + jsonLength)));
  const read = (index, Type, width) => { const a = json.accessors[index]; return new Type(data.buffer, start + json.bufferViews[a.bufferView].byteOffset, a.count * width); };
  const meshes = json.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const { attributes, indices, material } = json.meshes[n.mesh].primitives[0];
    return { name: n.name, material: json.materials[material], positions: read(attributes.POSITION, Float32Array, 3), normals: read(attributes.NORMAL, Float32Array, 3), indices: read(indices, Uint32Array, 1) };
  });
  return { json, meshes, ...partsExtent(meshes) };
}
