// Visual references for the AirTag form: the imported AirTag and a brushed
// steel split ring through the eyelet. They live beside the vine rig, never in
// it, so no snapshot or export can contain them.
import { Box3, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { EYELET, TAG } from '../sim/airtag.js';

const STOCK = `${import.meta.env.BASE_URL}models/apple-airtag.glb`;
export const IMPORT_TYPES = ['glb', 'gltf', 'stl', 'obj'];
// Split ring in studio units: 26 mm outside, 2.2 mm wire, passing just above the
// bore's center so that it clears the eyelet all around. It hangs from EYELET.y,
// turned only as far as the 7 mm deep collar allows.
const RING = { radius: 1.19, wire: 0.11, yaw: 0.34, lean: 0.2, hang: 0.1 };
// Top of the ring, so the plate can be framed around it.
export const RING_TOP = EYELET.y + RING.hang + 2 * RING.radius + RING.wire;

// A double coil: round wire with a fine groove where the two turns meet.
function splitRing(envMap) {
  const profile = Array.from({ length: 49 }, (_, i) => {
    const a = Math.PI * 2 * i / 48, r = RING.wire * (1 - 0.2 * Math.exp(-((Math.sin(a) / 0.16) ** 2)));
    return new Vector2(RING.radius + r * Math.cos(a), r * Math.sin(a));
  });
  const geometry = new LatheGeometry(profile, 128);
  const material = new MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.92, roughness: 0.34, envMap });
  const mesh = new Mesh(geometry, material), hanger = new Group();
  mesh.rotation.z = Math.PI / 2;                                   // ring axis along X: the wire runs front to back
  mesh.position.y = RING.radius;
  hanger.name = 'KeychainRing';
  hanger.position.set(0, EYELET.y + RING.hang, 0);                      // hanging from the upper half of the bore
  hanger.rotation.set(0, RING.yaw, RING.lean, 'YXZ');
  hanger.add(mesh);
  return hanger;
}

function parse(extension, buffer) {
  if (extension === 'stl') {
    const geometry = new STLLoader().parse(buffer);
    geometry.deleteAttribute('normal');                            // often zero in the wild: recomputed in dress()
    return Promise.resolve(new Mesh(geometry));
  }
  if (extension === 'obj') return Promise.resolve(new OBJLoader().parse(new TextDecoder().decode(buffer)));
  return new GLTFLoader().parseAsync(buffer, '').then((gltf) => gltf.scene);
}

// Turn the thinnest axis to Z, then center and scale the object to fill the
// AirTag pocket without poking through it.
function fit(object) {
  const pocket = new Group();
  pocket.add(object);
  pocket.updateMatrixWorld(true);
  const size = new Box3().setFromObject(object, true).getSize(new Vector3());
  const thin = Math.min(size.x, size.y, size.z);
  if (!(Math.max(size.x, size.y, size.z) > 0 && Number.isFinite(thin))) throw new Error('The file contains no geometry');
  if (thin < 0.98 * size.z) { if (thin === size.y) pocket.rotation.x = Math.PI / 2; else pocket.rotation.y = -Math.PI / 2; }
  const holder = new Group();
  holder.add(pocket);
  holder.updateMatrixWorld(true);
  const box = new Box3().setFromObject(holder, true), full = box.getSize(new Vector3());
  const scale = Math.min(2 * TAG.radius / Math.max(full.x, full.y), full.z > 0 ? 2 * TAG.half / full.z : Infinity);
  pocket.position.sub(box.getCenter(new Vector3()));
  holder.scale.setScalar(scale);
  return holder;
}

function release(object) {
  object.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material ?? []].flat()) { for (const v of Object.values(m)) if (v?.isTexture && v !== m.envMap) v.dispose(); m.dispose(); }
  });
}

// onChange runs whenever the visible reference has changed.
export function createReference(envMap, onChange) {
  const group = new Group(), ring = splitRing(envMap);
  group.name = 'Reference';
  group.add(ring);
  let device = null, ticket = 0;

  function dress(object) {
    object.traverse((o) => {
      if (!o.isMesh) return;
      const bare = !o.material || o.material.type === 'MeshPhongMaterial' || o.material.type === 'MeshBasicMaterial';
      if (bare) { for (const m of [o.material ?? []].flat()) m.dispose(); o.material = new MeshPhysicalMaterial({ color: '#f6f6f3', roughness: 0.2 }); }
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      // Turn the softboxes so each face catches a highlight when seen head-on.
      for (const m of [o.material].flat()) {
        const steel = m.metalness > 0.5;
        m.envMap = envMap;
        m.envMapIntensity = 1.2;
        m.envMapRotation?.set(steel ? -0.8 : 1.1, steel ? 0.5 : 0.8, 0);
      }
      o.castShadow = o.receiveShadow = true;
    });
  }
  // The latest request wins, however long the others take.
  async function load(extension, source) {
    const mine = ++ticket, buffer = await source();
    const object = await parse(extension, buffer);
    if (mine !== ticket) { release(object); return false; }
    dress(object);
    const next = fit(object);
    if (device) { group.remove(device); release(device); }
    device = next;
    device.name = 'AirTag';
    group.add(device);
    onChange();
    return true;
  }
  ring.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });

  return {
    group,
    loadStock: () => load('glb', async () => {
      const response = await fetch(STOCK);
      if (!response.ok) throw new Error(`Could not load ${STOCK} (${response.status})`);
      return response.arrayBuffer();
    }),
    importFile(file) {
      const extension = file.name.split('.').pop().toLowerCase();
      if (!IMPORT_TYPES.includes(extension)) return Promise.reject(new Error('Choose a .glb, .gltf, .stl or .obj file'));
      return load(extension, () => file.arrayBuffer());
    },
    dispose() { ticket++; release(group); },
  };
}
