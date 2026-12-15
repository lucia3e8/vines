// Underleaf 3D fieldbook: specimen, form, mood and seed controls, growth
// playback, mesh readout, method dialog and model export.
import { grow3d, speciesNames } from './sim/grow3d.js';
import { formNames } from './sim/armatures.js';
import { outlines, smoothOutline } from './geo/contours.js';
import { createStudio, moodNames } from './viewer/scene.js';
import { exportModel, FORMATS } from './viewer/exporters.js';

const studies = {
  ivy: {
    name: 'Common ivy', latin: 'Hedera helix', figure: '01',
    note: 'Five-lobed palmate leaves with deep sinuses. A raised vein runs from the stalk to each lobe tip and the blade pillows gently between them. Woody leaders taper as they climb, and small round umbels of buds stand clear of the older foliage.',
  },
  pea: {
    name: 'Sweet pea', latin: 'Lathyrus odoratus', figure: '02',
    note: 'Each compound leaf carries two pairs of oval leaflets, creased along the midrib, and ends in a tendril that reaches out straight before it coils into a helix. The papilionaceous blossoms lift a pleated banner above two cupped wings and a boat-shaped keel.',
  },
  bell: {
    name: 'Cathedral bells', latin: 'Cobaea scandens', figure: '03',
    note: 'Fluted bells hang under arching shoots, each with five pleats, a scalloped rim and a ruffled calyx collar, and the style and stamens curve out of the shadowed throat. The serrated leaves keep a deep groove along the midrib.',
  },
};
const formLabels = { column: 'Column', arch: 'Arch', sprig: 'Sprig' };
const method = [
  ['One color', 'Stems, leaves, tendrils and flowers all share a single matte material. There are no textures and no painted veins, so every detail you can read comes from the silhouette, the relief and the shadows it casts.'],
  ['Bishop frames', 'Each stem is a smooth curve resampled by arc length. A reference frame is carried along it by parallel transport, turning only as much as the curve does, so the swept tubes never twist and each leaf leaves its node at a steady angle.'],
  ['Reserved space', 'Before anything grows, each leaf and flower claims an oriented box the size of its mature form. Boxes are tested against each other and against the main stems. A crowded organ first turns on its stalk, then shrinks, and only then stays dormant, which is why nothing pops in or out during growth.'],
  ['Unfolding', 'Leaves are born conduplicate, folded face to face along the midrib, and open in fold angle, arch and breadth as they age. Tendrils extend before they coil, bells peel back their rim lobes, and the pea banner lifts and reflexes.'],
  ['Solid shells', 'Every organ is a closed shell with an upper and a lower surface joined at the margin, thicker at the stalk and midrib and thin at the edge. Stems are capped at both ends, so each part is a watertight solid.'],
  ['Export', 'The GLB, STL and OBJ buttons save exactly the growth stage on the plate. GLB keeps the named groups and the single material, STL is ready for a slicer, and OBJ opens almost anywhere.'],
];

const DEFAULTS = { species: 'ivy', form: 'arch', mood: 'alabaster', growth: 100, seed: 7, support: false, turntable: false, speed: 1 };
const DURATION = 15000;                                        // ms for 0 → 100% at 1×
const $ = (id) => document.getElementById(id);
const icon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clampPct = (x) => Math.max(0, Math.min(100, x));
const count = new Intl.NumberFormat('en-US');

function sanitize(patch, base) {
  const next = { ...base };
  if (speciesNames.includes(patch.species)) next.species = patch.species;
  if (formNames.includes(patch.form)) next.form = patch.form;
  if (moodNames.includes(patch.mood)) next.mood = patch.mood;
  if (patch.growth != null && patch.growth !== '' && Number.isFinite(Number(patch.growth))) next.growth = clampPct(Number(patch.growth));
  if (patch.seed != null && patch.seed !== '' && Number.isFinite(Number(patch.seed))) next.seed = Math.abs(Math.trunc(Number(patch.seed))) % 4294967296;
  if ([0.5, 1, 2].includes(Number(patch.speed))) next.speed = Number(patch.speed);
  for (const flag of ['support', 'turntable']) {
    if (patch[flag] != null) next[flag] = patch[flag] === true || patch[flag] === '1' || patch[flag] === 'true';
  }
  return next;
}

const state = sanitize(Object.fromEntries(new URL(location.href).searchParams), DEFAULTS);
const viewer = document.querySelector('.viewer');
const slider = $('age');
let studio = null, animation = 0, expanded = false, urlTimer = 0;

// ---- Static markup ----------------------------------------------------------
const blade = (key) => smoothOutline(outlines[key], 8).map(([u, v], i) => `${i ? 'L' : 'M'}${u.toFixed(3)} ${v.toFixed(3)}`).join('') + 'Z';
// Sweet pea reads by its habit, not its leaflet: a rachis carrying one pair
// of leaflets and running on into a tendril that coils one and a half turns.
function peaThumb() {
  const coil = Array.from({ length: 49 }, (_, i) => {
    const t = i / 48, a = 3.98 + 9.6 * t, r = 0.235 - 0.185 * t;
    return `L${(0.5 + r * Math.cos(a)).toFixed(3)} ${(-0.3 + r * Math.sin(a)).toFixed(3)}`;
  }).join('');
  return `<path class="stalk" d="M-.74 .68Q-.4 .4 -.12 .1"/><path class="tendril" d="M-.12 .1C.03 -.04 .2 -.34 .343 -.475${coil}"/>`
    + `<path transform="translate(-.12 .1) rotate(-120) scale(.6)" d="${blade('pea')}"/><path transform="translate(-.12 .1) rotate(34) scale(.6)" d="${blade('pea')}"/>`;
}
const thumb = (key) => (key === 'pea' ? peaThumb() : `<path transform="rotate(-52) translate(-0.47 0)" d="${blade(key)}"/>`);
for (const [key, study] of Object.entries(studies)) {
  const button = document.createElement('button');
  button.className = 'species';
  button.dataset.species = key;
  button.innerHTML = `<span class="thumb"><svg viewBox="-0.84 -0.73 1.68 1.46" aria-hidden="true">${thumb(key)}</svg></span><span><strong>${study.name}</strong><i class="latin">${study.latin}</i></span><span class="indicator">${icon('check')}</span>`;
  $('speciesList').append(button);

  const note = document.createElement('article');
  note.className = 'note';
  note.dataset.species = key;
  note.innerHTML = `<span class="fig">Fig. ${study.figure} · ${study.name}</span><h3>${study.latin}</h3><p>${study.note}</p>`;
  $('noteList').append(note);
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
  $('statOrgans').textContent = count.format(stats.organs);
  $('statTriangles').textContent = count.format(stats.triangles);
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
}

function syncStudy() {
  const study = studies[state.species];
  $('figure').textContent = `Fig. ${study.figure} · ${formLabels[state.form]}`;
  $('plateTitle').textContent = study.name;
  $('plateLatin').textContent = study.latin;
  studio?.canvas.setAttribute('aria-label', `${study.name} grown as a ${state.form}, ${Math.round(state.growth)}% grown, in ${state.mood}`);
  press($('speciesList'), 'species', state.species);
  press($('forms'), 'form', state.form);
  press($('moods'), 'mood', state.mood);
  press($('speeds'), 'speed', state.speed);
  for (const note of $('noteList').children) note.dataset.current = String(note.dataset.species === state.species);
  $('plate').dataset.mood = state.mood;
  $('seedOut').textContent = state.seed;
  $('resetSeed').disabled = state.seed === DEFAULTS.seed;
  for (const [id, flag, on, off] of [['support', 'support', 'Hide support', 'Show support'], ['turntable', 'turntable', 'Stop turntable', 'Start turntable']]) {
    $(id).setAttribute('aria-pressed', String(state[flag]));
    $(id).setAttribute('aria-label', state[flag] ? on : off);
    $(id).title = state[flag] ? on : off;
  }
}

function writeUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const url = new URL(location.href);
    for (const key of ['species', 'form', 'mood', 'growth', 'seed']) {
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
  const regrow = next.species !== state.species || next.form !== state.form || next.seed !== state.seed;
  const moodChanged = next.mood !== state.mood, growthChanged = next.growth !== state.growth;
  Object.assign(state, next);
  if (studio) {
    if (moodChanged) studio.setMood(state.mood);
    if (regrow) studio.setVine(grow3d(state.species, state.form, state.seed), state.growth / 100);
    studio.setSupportVisible(state.support);
    studio.setTurntable(state.turntable);
  }
  if (regrow || moodChanged) $('exportNote').textContent = 'Saves the growth stage on the plate.';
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
choose($('speciesList'), 'species', 'species');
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

$('exports').addEventListener('click', (event) => {
  const button = event.target.closest('[data-format]');
  if (!button || !studio) return;
  const format = button.dataset.format;
  let message;
  try {
    const result = exportModel(studio, format, state);
    message = result
      ? `Saved ${result.filename} (${FORMATS[format].label}, ${count.format(result.triangles)} triangles, ${(result.bytes / 1048576).toFixed(1)} MB).`
      : 'Nothing has grown yet. Move the growth stage forward first.';
  } catch (error) {
    console.error(error);
    message = `The ${format.toUpperCase()} export failed. Please try again.`;
  }
  $('exportNote').textContent = message;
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
  studio.setVine(grow3d(state.species, state.form, state.seed), state.growth / 100);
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
  capture: () => studio?.capture() ?? null,
};
