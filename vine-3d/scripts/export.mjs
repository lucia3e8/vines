#!/usr/bin/env node
// Headless export of one growth stage:
//   node scripts/export.mjs --species ivy --form column --growth 0.8 --seed 3 --out vine.stl --height-mm 120
// The extension of --out picks the format: .glb | .stl | .obj
// STL is always physical: --height-mm tall (default 120), Z-up and standing on
// z = 0 as slicers expect, or on y = 0 with --up y. GLB and OBJ keep
// sculptural units unless --height-mm is given (GLB then in meters, OBJ in mm).
import { writeFileSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { MeshStandardMaterial } from 'three';
import { grow3d, speciesNames } from '../src/sim/grow3d.js';
import { formNames } from '../src/sim/armatures.js';
import { createVineRig } from '../src/geo/buildVine.js';
import { toOBJ, toSTL, toGLB, scaledParts, PRINT_HEIGHT_MM } from '../src/geo/serialize.js';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--help' || a === '-h') args.help = true;
  else if (a.startsWith('--')) { const [k, v] = a.slice(2).split('='); args[k] = v ?? process.argv[++i]; }
}
const usage = `Usage: node scripts/export.mjs [--species ${speciesNames.join('|')}] [--form ${formNames.join('|')}] [--growth 0..1] [--seed N] [--height-mm ${PRINT_HEIGHT_MM}] [--up z|y (.stl only, default z)] --out file.(glb|stl|obj)`;
if (args.help) { console.log(usage); process.exit(0); }
const fail = (message) => { console.error(`${message}\n${usage}`); process.exit(1); };

const species = args.species ?? 'ivy', form = args.form ?? 'column';
const growth = Number(args.growth ?? 1), seed = Number(args.seed ?? 1);
if (!speciesNames.includes(species)) fail(`Unknown species "${species}"`);
if (!formNames.includes(form)) fail(`Unknown form "${form}"`);
if (!(growth >= 0 && growth <= 1)) fail(`--growth must be in [0, 1], got "${args.growth}"`);
if (!Number.isInteger(seed)) fail(`--seed must be an integer, got "${args.seed}"`);
const out = resolve(args.out ?? `vine-${species}-${form}-${seed}.glb`), ext = extname(out).toLowerCase();
if (!['.glb', '.stl', '.obj'].includes(ext)) fail(`Unsupported extension "${ext}"`);

const height = args['height-mm'] === undefined ? (ext === '.stl' ? PRINT_HEIGHT_MM : null) : Number(args['height-mm']), up = args.up ?? (ext === '.stl' ? 'z' : 'y');
if (height !== null && !(height > 0 && Number.isFinite(height))) fail(`--height-mm must be a positive number, got "${args['height-mm']}"`);
if (!['y', 'z'].includes(up) || (up === 'z' && ext !== '.stl')) fail('--up is y or z, and z applies to .stl only');

const plan = grow3d(species, form, seed);
const rig = createVineRig(plan, new MeshStandardMaterial({ color: 0xe8e3d8, roughness: 0.84, metalness: 0 }));
rig.update(growth);
const grown = rig.snapshot(), stats = rig.getStats(), title = `Underleaf 3D ${species} ${form} seed ${seed} growth ${growth}`;
if (!grown.length) fail(`Nothing has grown yet at growth ${growth}`);
const parts = height === null ? grown : scaledParts(grown, ext === '.glb' ? height / 1000 : height, up);
const data = ext === '.obj' ? toOBJ(parts, title) : ext === '.stl' ? toSTL(parts, `${title} ${height} mm`) : toGLB(parts, { name: rig.group.name });
writeFileSync(out, data);

// Read the file back and validate its structure.
const bytes = readFileSync(out), size = statSync(out).size;
let ok = size > 0, detail = '';
if (ext === '.stl') {
  const n = bytes.readUInt32LE(80);
  ok = size === 84 + 50 * n && n === stats.triangles;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++) for (let v = 0; v < 9; v++) {
    const x = bytes.readFloatLE(84 + 50 * t + 12 + 4 * v), k = v % 3;
    lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x);
  }
  const vertical = up === 'z' ? 2 : 1;
  ok &&= Math.abs(lo[vertical]) < 1e-3 && Math.abs(hi[vertical] - height) < 1e-2;
  detail = `${n} facets, ${hi.map((v, k) => (v - lo[k]).toFixed(1)).join(' x ')} mm, ${up} from ${lo[vertical].toFixed(3)}`;
} else if (ext === '.glb') {
  const jsonLength = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  const binLength = bytes.readUInt32LE(20 + jsonLength);
  ok = bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === size
    && bytes.readUInt32LE(16) === 0x4e4f534a && bytes.readUInt32LE(24 + jsonLength) === 0x004e4942
    && binLength === json.buffers[0].byteLength && 28 + jsonLength + binLength === size
    && json.meshes.length === parts.length && json.materials.length === 1;
  detail = `nodes ${json.nodes.slice(1).map((n) => n.name).join(', ')}`;
} else {
  const text = bytes.toString('utf8');
  const count = (re) => (text.match(re) ?? []).length, v = count(/^v /gm), f = count(/^f /gm);
  ok = v === stats.vertices && f === stats.triangles && count(/^vn /gm) === v && !/NaN|Infinity/.test(text);
  detail = `${v} v, ${f} f, groups ${parts.map((p) => p.name).join(', ')}`;
}
console.log(`${ok ? 'OK' : 'INVALID'} ${out}  ${(size / 1024).toFixed(0)} KB  ${stats.stems} stems, ${stats.organs} organs, ${stats.triangles} triangles  (${detail})`);
process.exit(ok ? 0 : 1);
