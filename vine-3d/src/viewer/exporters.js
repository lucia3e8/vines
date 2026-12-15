// Browser downloads of the growth stage currently on the plate.
import { toGLB, toSTL, toOBJ } from '../geo/serialize.js';

export const FORMATS = {
  glb: { label: 'glTF binary', mime: 'model/gltf-binary' },
  stl: { label: 'binary STL', mime: 'model/stl' },
  obj: { label: 'Wavefront OBJ', mime: 'text/plain' },
};

export function exportFilename({ species, form, growth }, format) {
  return `underleaf-${species}-${form}-${Math.round(growth)}pct.${format}`;
}

// studio: createStudio() result; state: { species, form, seed, growth (0–100) }.
// Returns { filename, bytes, triangles }, or null when nothing has grown yet.
export function exportModel(studio, format, state) {
  if (!FORMATS[format]) throw new Error(`Unknown export format "${format}"`);
  const parts = studio.snapshot();
  if (!parts.length) return null;
  const { species, form, seed } = state, pct = Math.round(state.growth);
  const title = `Underleaf 3D ${species} ${form} seed ${seed} growth ${pct}%`;
  const data = format === 'glb' ? toGLB(parts, { name: `Vine_${species}_${form}_${seed}`, ...studio.getMaterial() })
    : format === 'stl' ? toSTL(parts, title)
      : toOBJ(parts, title);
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
