// Underleaf 3D fieldbook: form, mood and seed controls, growth
// playback, mesh readout, method dialog and model export.
import { grow3d } from './sim/grow3d.js';
import { formNames } from './sim/armatures.js';
import { createStudio, moodNames } from './viewer/scene.js';
import { exportModel, FORMATS } from './viewer/exporters.js';
import { PRINT_HEIGHT_MM, TRUE_SCALE } from './geo/serialize.js';

const forms = {
  airtag: { name: 'AirTag', figure: '01', note: 'A real-size keychain case. Four stout vines root in a snug cradle, weave over both faces and embrace the eyelet, with bare spots left so the stems stay visible.' },
  wrap: { name: 'Wrap', figure: '02', note: 'Four vines wind around a rounded pillow, two in each direction, and graft wherever they cross. Blossoms cover every side but the flat underside it stands on.' },
  column: { name: 'Column', figure: '03', note: 'The same counter-wound lattice stood on end. It rises from four flared feet and draws together into a rounded crown, with flowers all the way around.' },
  arch: { name: 'Arch', figure: '04', note: 'Each leg is a pair of twined vines. The two legs run past each other across the crown and fuse, so the whole arch prints as one connected piece.' },
  sprig: { name: 'Sprig', figure: '05', note: 'A single cutting with stubby side branches. Use it to study the dimpled centers and rounded rims up close, or to watch a star-shaped bud open.' },
};
const method = [
  ['One flower', 'Every organ is the same five-petaled star blossom: plump pointed petals, crisp sinuses cut halfway in, a rounded rim and a sunken dimple at the center. There are no leaves or tendrils. Only size, cup, tilt and turn vary.'],
  ['One color', 'Vines and flowers share a single frosted material with no textures, so every detail you can read comes from the silhouette, the relief and the shadows it casts.'],
  ['Four sizes', 'The largest blossoms are placed first and stand proudest on short stout stalks. Medium, small and baby blossoms then go wherever the blanket is still most open, sitting closer to the vine.'],
  ['Shingling', 'Each blossom reserves only a thin core disk about half its width. Cores never touch, so the dimples stay distinct, while the outer petals are free to overlap. Places are settled before anything grows, so nothing pops in or out.'],
  ['Unfolding', 'A blossom starts as a closed five-lobed bud with its petals folded steeply over the center, then swells and opens into its wide face. It appears only once its stalk has arrived.'],
  ['Print and export', 'The buttons save exactly the growth stage on the plate. STL is scaled to 120 mm tall in millimeters with Z up, ready for Bambu Studio, PrusaSlicer or Cura. The wrap, column and arch stand flat on the bed. The sprig has no foot, so print it with supports. The AirTag case is different: every format is saved at true size in millimeters, lying face up, without the AirTag and key ring shown on the plate. It is meant for powder-bed flexible TPU, which needs no supports. For the other forms GLB stays Y-up and keeps the single material, and OBJ opens almost anywhere.'],
  ['AirTag fit', 'Made for powder-bed 88A TPU (SLS or MJF). The pocket follows the 31.9 × 8 mm AirTag with 0.25 mm to spare. The front lip closes to a Ø 24.8 mm window and holds the AirTag for good; the back lip stops at Ø 29.0 mm, so the AirTag snaps in from behind under your thumbs with about 10% stretch, and nothing grows across that opening. No petal tip is thinner than 0.9 mm, vines are at least 2.5 mm and stalks 1.8 mm thick, and the reinforced eyelet keeps a 3.2 mm wall around its clear 6.8 mm hole. A rigid print will not flex enough to let the AirTag in.'],
];

const DEFAULTS = { form: 'airtag', mood: 'blush', growth: 100, seed: 7, airtag: true, support: false, turntable: false, speed: 1 };
const DURATION = 15000;                                        // ms for 0 → 100% at 1×
const $ = (id) => document.getElementById(id);
const icon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clampPct = (x) => Math.max(0, Math.min(100, x));
const count = new Intl.NumberFormat('en-US');

function sanitize(patch, base) {
  const next = { ...base };
  if (formNames.includes(patch.form)) next.form = patch.form;
  if (moodNames.includes(patch.mood)) next.mood = patch.mood;
  if (patch.growth != null && patch.growth !== '' && Number.isFinite(Number(patch.growth))) next.growth = clampPct(Number(patch.growth));
  if (patch.seed != null && patch.seed !== '' && Number.isFinite(Number(patch.seed))) next.seed = Math.abs(Math.trunc(Number(patch.seed))) % 4294967296;
  if ([0.5, 1, 2].includes(Number(patch.speed))) next.speed = Number(patch.speed);
  for (const flag of ['support', 'turntable', 'airtag']) {
    if (patch[flag] != null) next[flag] = patch[flag] === true || patch[flag] === '1' || patch[flag] === 'true';
  }
  return next;
}

const state = sanitize(Object.fromEntries(new URL(location.href).searchParams), DEFAULTS);
const viewer = document.querySelector('.viewer');
const slider = $('age');
let studio = null, animation = 0, expanded = false, urlTimer = 0;

// ---- Static markup ----------------------------------------------------------
for (const [key, { name, figure, note }] of Object.entries(forms)) {
  const article = document.createElement('article');
  article.className = 'note';
  article.dataset.form = key;
  article.innerHTML = `<span class="fig">Fig. ${figure}</span><h3>${name}</h3><p>${note}</p>`;
  $('noteList').append(article);
}
$('methodCopy').innerHTML = method.map(([title, text]) => `<h3>${title}</h3><p>${text}</p>`).join('');

// ---- Rendering state into the page ----------------------------------------
function press(container, attribute, value) {
  for (const button of container.children) button.setAttribute('aria-pressed', String(button.dataset[attribute] === String(value)));
}

function updateReadout() {
  if (!studio) return;
  const stats = studio.getStats();
  $('statStems').textContent = count.format(stats.stems);
  $('statBlossoms').textContent = count.format(stats.blossoms);
  const real = TRUE_SCALE[state.form], mm = real ?? PRINT_HEIGHT_MM / stats.matureHeight;
  $('statSizes').textContent = stats.blossomSpan ? `${stats.blossomSpan.map((v) => (real ? (v * mm).toFixed(1) : Math.round(v * mm))).join('–')} mm` : '–';
  $('statTriangles').textContent = count.format(stats.triangles);
}

// Physical size of the STL at this growth stage. Measuring walks every vertex,
// so it waits until the slider or playback settles.
let printTimer = 0;
function updatePrintNote() {
  clearTimeout(printTimer);
  printTimer = setTimeout(() => {
    if (animation) { updatePrintNote(); return; }
    const size = studio?.getSize(), real = TRUE_SCALE[state.form];
    if (!size) { $('printNote').textContent = ''; return; }
    const mm = real ?? PRINT_HEIGHT_MM / size[1];
    $('printNote').textContent = `${size.map((v) => Math.round(v * mm)).join(' × ')} mm · ${real ? '1:1 mm · 88A SLS TPU' : 'Z-up watertight STL'}`;
  }, 150);
}

function setPlayButton() {
  const playing = Boolean(animation);
  const text = playing ? 'Pause growth' : state.growth >= 100 ? 'Replay growth' : 'Play growth';
  $('play').setAttribute('aria-label', text);
  $('play').title = text;
  $('play').innerHTML = icon(playing ? 'pause' : state.growth >= 100 ? 'replay' : 'play');
}

function syncGrowth() {
  const display = Math.round(state.growth);
  slider.value = state.growth;
  slider.style.setProperty('--pct', state.growth + '%');
  slider.setAttribute('aria-valuetext', display + '% grown');
  $('ageOut').textContent = display + '%';
  studio?.setGrowth(state.growth / 100);
  updateReadout();
  updatePrintNote();
}

function syncStudy() {
  const { name, figure } = forms[state.form], cased = state.form === 'airtag';
  $('figure').textContent = `Fig. ${figure} · ${name}`;
  for (const id of ['airtag', 'flip', 'import']) $(id).hidden = !cased;
  studio?.canvas.setAttribute('aria-label', `Star blossoms on vines grown as ${cased ? 'an AirTag keychain case' : `a ${state.form}`}, ${Math.round(state.growth)}% grown, in ${state.mood}`);
  press($('forms'), 'form', state.form);
  press($('moods'), 'mood', state.mood);
  press($('speeds'), 'speed', state.speed);
  for (const note of $('noteList').children) note.dataset.current = String(note.dataset.form === state.form);
  $('plate').dataset.mood = state.mood;
  $('seedOut').textContent = state.seed;
  $('resetSeed').disabled = state.seed === DEFAULTS.seed;
  for (const [id, flag, on, off] of [['airtag', 'airtag', 'Hide AirTag and key ring', 'Show AirTag and key ring'], ['support', 'support', 'Hide support', 'Show support'], ['turntable', 'turntable', 'Stop turntable', 'Start turntable']]) {
    $(id).setAttribute('aria-pressed', String(state[flag]));
    $(id).setAttribute('aria-label', state[flag] ? on : off);
    $(id).title = state[flag] ? on : off;
  }
}

function writeUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const url = new URL(location.href);
    for (const key of ['form', 'mood', 'growth', 'seed']) {
      const value = key === 'growth' ? Math.round(state.growth) : state[key];
      if (value === DEFAULTS[key]) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    history.replaceState(history.state, '', url);
  }, 200);
}

// ---- State changes ----------------------------------------------------------
function setState(patch = {}) {
  const next = sanitize(patch, state);
  const regrow = next.form !== state.form || next.seed !== state.seed;
  const moodChanged = next.mood !== state.mood, growthChanged = next.growth !== state.growth;
  Object.assign(state, next);
  if (studio) {
    if (moodChanged) studio.setMood(state.mood);
    if (regrow) studio.setVine(grow3d(state.form, state.seed), state.growth / 100);
    studio.setReferenceVisible(state.airtag);
    studio.setSupportVisible(state.support);
    studio.setTurntable(state.turntable);
  }
  if (regrow || moodChanged || growthChanged) $('exportNote').textContent = '';
  syncStudy();
  if (growthChanged || regrow) syncGrowth();
  setPlayButton();
  if (!animation) writeUrl();
  return getState();
}
const getState = () => ({ ...state, playing: Boolean(animation) });

function stop() {
  if (!animation) return;
  cancelAnimationFrame(animation);
  animation = 0;
  setPlayButton();
  writeUrl();
}

function play() {
  if (animation) { stop(); return; }
  if (state.growth >= 100) state.growth = 0;
  $('exportNote').textContent = '';
  let last = performance.now();
  const advance = (now) => {
    state.growth = clampPct(state.growth + (now - last) / DURATION * 100 * state.speed);
    last = now;
    syncGrowth();
    if (state.growth >= 100) { stop(); return; }
    animation = requestAnimationFrame(advance);
  };
  animation = requestAnimationFrame(advance);
  syncGrowth();
  setPlayButton();
}

// ---- Wiring -----------------------------------------------------------------
function choose(container, attribute, key, cast = String) {
  container.addEventListener('click', (event) => {
    const button = event.target.closest(`[data-${attribute}]`);
    if (button) setState({ [key]: cast(button.dataset[attribute]) });
  });
}
choose($('forms'), 'form', 'form');
choose($('moods'), 'mood', 'mood');
choose($('speeds'), 'speed', 'speed', Number);

$('play').addEventListener('click', play);
slider.addEventListener('input', () => { stop(); setState({ growth: Number(slider.value) }); });
$('newSeed').addEventListener('click', () => setState({ seed: 1 + Math.floor(Math.random() * 999999) }));
$('resetSeed').addEventListener('click', () => setState({ seed: DEFAULTS.seed }));
$('support').addEventListener('click', () => setState({ support: !state.support }));
$('turntable').addEventListener('click', () => setState({ turntable: !state.turntable }));
$('resetView').addEventListener('click', () => studio?.resetCamera());

$('airtag').addEventListener('click', () => setState({ airtag: !state.airtag }));
$('flip').addEventListener('click', () => studio?.flip());
$('import').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async () => {
  const [file] = $('importFile').files;
  $('importFile').value = '';                                    // so the same file can be chosen again
  if (!file || !studio) return;
  let message;
  try {
    if (!await studio.importReference(file)) return;
    setState({ airtag: true });
    message = `Showing ${file.name} in the case. Reload the page for the stock AirTag.`;
  } catch (error) {
    console.error(error);
    message = `Could not open ${file.name}. Use a self-contained .glb, .gltf, .stl or .obj file.`;
  }
  $('exportNote').textContent = message;
  $('status').textContent = message;
});

$('exports').addEventListener('click', (event) => {
  const button = event.target.closest('[data-format]');
  if (!button || !studio) return;
  const format = button.dataset.format;
  let message, brief;
  try {
    const result = exportModel(studio, format, state);
    message = result
      ? `Saved ${result.filename} (${FORMATS[format].label}, ${count.format(result.triangles)} triangles, ${(result.bytes / 1048576).toFixed(1)} MB).`
      : 'Nothing has grown yet. Move the growth stage forward first.';
    if (result) brief = `Saved .${format} · ${(result.bytes / 1048576).toFixed(1)} MB`;
  } catch (error) {
    console.error(error);
    message = `The ${format.toUpperCase()} export failed. Please try again.`;
  }
  $('exportNote').textContent = brief ?? message;
  $('status').textContent = message;
});

function toggleExpand() {
  expanded = !expanded;
  viewer.classList.toggle('enlarged', expanded);
  document.body.classList.toggle('expanded', expanded);
  document.querySelectorAll('.masthead,.intro,.settings,.notes').forEach((element) => { element.inert = expanded; });
  const text = expanded ? 'Close expanded plate' : 'Expand plate';
  $('expand').innerHTML = icon(expanded ? 'collapse' : 'expand');
  $('expand').setAttribute('aria-label', text);
  $('expand').title = text;
  $('expand').focus({ preventScroll: true });
}
$('expand').addEventListener('click', toggleExpand);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && expanded && !$('method').open) toggleExpand();
});

$('methodButton').addEventListener('click', () => { stop(); $('method').showModal(); });
$('closeMethod').addEventListener('click', () => $('method').close());
$('method').addEventListener('click', (event) => {
  if (event.target !== $('method')) return;
  const rect = $('method').getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('method').close();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

// ---- Start ------------------------------------------------------------------
try {
  studio = createStudio($('stage'));
  studio.setMood(state.mood);
  studio.setReferenceVisible(state.airtag);
  studio.setVine(grow3d(state.form, state.seed), state.growth / 100);
  studio.setSupportVisible(state.support);
  studio.setTurntable(state.turntable);
} catch (error) {
  console.error(error);
  studio = null;
  $('stage').innerHTML = '<p class="stage-error">This plate needs WebGL, which is not available in this browser.</p>';
  for (const button of document.querySelectorAll('.plate-tools button:not(#expand), #exports button')) button.disabled = true;
}
syncStudy();
syncGrowth();
setPlayButton();

// Inspection and scripted screenshots.
window.__underleaf3d = {
  setState,
  getState,
  setCamera: (position, target) => studio?.setCamera(position, target),
  getStats: () => studio?.getStats() ?? null,
  resetCamera: () => studio?.resetCamera(0),
  flip: (duration) => studio?.flip(duration),
  capture: () => studio?.capture() ?? null,
};
