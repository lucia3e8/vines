// Browser downloads of the growth stage currently on the plate. STL carries
// physical millimeters, Z-up and standing on z = 0 as slicers expect; GLB and
// OBJ keep sculptural units. Forms with a real-life size (the AirTag case) are
// written at 1:1 mm in every format, lying face up. Only the vine rig is ever
// exported, never the AirTag or key ring shown with it.
import { toGLB, toSTL, toOBJ, scaledParts, flatParts, PRINT_HEIGHT_MM, TRUE_SCALE } from '../geo/serialize.js';

export const FORMATS = {
  glb: { label: 'glTF binary', mime: 'model/gltf-binary' },
  stl: { label: 'binary STL', mime: 'model/stl' },
  obj: { label: 'Wavefront OBJ', mime: 'text/plain' },
};

export function exportFilename({ form, growth }, format) {
  return `underleaf-blossom-${form}-${Math.round(growth)}pct.${format}`;
}

// studio: createStudio() result; state: { form, seed, growth (0–100) }.
// Returns { filename, bytes, triangles }, or null when nothing has grown yet.
export function exportModel(studio, format, state) {
  if (!FORMATS[format]) throw new Error(`Unknown export format "${format}"`);
  const { form, seed } = state, scale = TRUE_SCALE[form], grown = studio.snapshot();
  if (!grown.length) return null;
  const parts = scale ? flatParts(grown, scale) : grown, pct = Math.round(state.growth);
  const title = `Underleaf 3D blossom ${form} seed ${seed} growth ${pct}%`;
  const data = format === 'glb' ? toGLB(parts, { name: `Vine_${form}_${seed}`, ...studio.getMaterial() })
    : format === 'stl' ? (scale ? toSTL(parts, `${title} 1:1 mm`) : toSTL(scaledParts(parts, PRINT_HEIGHT_MM, 'z'), `${title} ${PRINT_HEIGHT_MM} mm`))
      : toOBJ(parts, title, scale ? '1:1 mm, lying face up on z = 0' : 'Y-up');
  const blob = new Blob([data], { type: FORMATS[format].mime });
  const filename = exportFilename(state, format);
  const href = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 4000);
  return { filename, bytes: blob.size, triangles: parts.reduce((sum, p) => sum + p.indices.length / 3, 0) };
}
