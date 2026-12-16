#!/usr/bin/env node
// Deterministic Apple AirTag reference model:
//   node scripts/make-airtag-glb.mjs   ->   public/models/apple-airtag.glb
// Two closed solids of revolution in physical millimeters (31.90 x 31.90 x 8.00),
// centered on the origin: the glossy white body faces +Z, the steel cap -Z.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Color } from 'three';
import { TAG, DOME, SEAM, UNIT_MM } from '../src/sim/airtag.js';
import { MeshBuilder, ring, bridge, capStart, capEnd, manifoldDefects } from '../src/geo/mesh.js';
import { toGLB, readGLB } from '../src/geo/serialize.js';

const OUT = fileURLToPath(new URL('../public/models/apple-airtag.glb', import.meta.url)), SEGMENTS = 160;
const R = DOME * UNIT_MM, HALF = TAG.half * UNIT_MM, WAIST = TAG.waist * UNIT_MM, RIM = TAG.radius * UNIT_MM - WAIST;
const RECESS = 13, CAP = 12.9;                                     // radii of the step in the body and of the steel cap
const dome = (r) => HALF - R + Math.sqrt(R * R - r * r);           // height of the domed face at radius r

// Revolve a profile [[r, z], ...] running from the +Z pole to the -Z pole.
function lathe(name, material, profile) {
  const b = new MeshBuilder(), X = [1, 0, 0], Y = [0, -1, 0];      // X x Y = -Z, the direction of travel
  const rings = profile.slice(1, -1), top = b.vertex(0, 0, profile[0][1]);
  let last = null;
  for (const [r, z] of rings) {
    const next = ring(b, [0, 0, z], X, Y, SEGMENTS, r);
    if (last === null) capStart(b, top, next, SEGMENTS); else bridge(b, last, next, SEGMENTS);
    last = next;
  }
  capEnd(b, last, b.vertex(0, 0, profile.at(-1)[1]), SEGMENTS);
  b.computeNormals();
  return { name, material, positions: b.pos.slice(0, b.nv * 3), normals: b.nrm.slice(0, b.nv * 3), indices: b.idx.slice(0, b.ni) };
}
const span = (n, at) => Array.from({ length: n }, (_, i) => at(i / (n - 1)));
// Rounded corner: a quarter ellipse from a to b, bulging toward the corner c.
const round = (a, c, b, n = 5) => span(n, (t) => { const u = Math.cos(t * Math.PI / 2), v = Math.sin(t * Math.PI / 2); return [0, 1].map((k) => c[k] + (a[k] - c[k]) * (1 - v) + (b[k] - c[k]) * (1 - u)); });

const contact = R * Math.sin(SEAM), waist = span(41, (t) => { const a = Math.PI / 2 - SEAM - t * (Math.PI - 2 * SEAM); return [RIM + WAIST * Math.cos(a), WAIST * Math.sin(a)]; });
const lip = -dome(RECESS + 0.1), floor = -2.4;
const body = [
  [0, HALF], ...span(22, (t) => { const r = contact * (t * 0.96 + 0.03); return [r, dome(r)]; }), ...waist,
  ...round([RECESS + 0.1, lip], [RECESS, lip], [RECESS, lip + 0.1]),
  [RECESS, floor - 0.06], [RECESS - 0.06, floor], [RECESS * 0.5, floor], [0, floor],
];
const edge = -dome(CAP - 0.14), inner = floor - 0.05;
const cap = [
  [0, inner], [CAP * 0.5, inner], [CAP - 0.1, inner], [CAP, inner - 0.08], [CAP, edge + 0.14],
  ...round([CAP, edge + 0.12], [CAP, edge], [CAP - 0.14, edge]),
  ...span(22, (t) => { const r = (CAP - 0.2) * (1 - t * 0.97); return [r, -dome(r)]; }), [0, -HALF],
];
const srgb = (hex) => [...new Color(hex).toArray(), 1];            // glTF factors are linear
const parts = [
  lathe('AirTag_Body', { name: 'Glossy white polycarbonate', color: srgb('#f6f6f3'), roughness: 0.14, metalness: 0 }, body),
  lathe('AirTag_MetalCap', { name: 'Polished stainless steel', color: srgb('#d9dde2'), roughness: 0.15, metalness: 0.94 }, cap),
];
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, toGLB(parts, { name: 'Apple_AirTag' }));

const { meshes, size } = readGLB(readFileSync(OUT));
const ok = [31.9, 31.9, 8].every((v, k) => Math.abs(size[k] - v) <= 0.05) && meshes.every((m) => manifoldDefects(m.indices) === 0);
console.log(`${ok ? 'OK' : 'INVALID'} ${OUT}  ${size.map((v) => v.toFixed(3)).join(' x ')} mm  ${meshes.map((m) => `${m.name} ${m.indices.length / 3} triangles, ${m.material.name}`).join('; ')}`);
process.exit(ok ? 0 : 1);
