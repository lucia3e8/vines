import { drawVine } from './underleaf.js';
import './vine-frame.js';

const studies = {
  ivy: {
    name: 'Common ivy', latin: 'Hedera helix', figure: '01',
    note: 'Look for the pale veins on the five-lobed leaves. Younger tips catch the light along the edge of the older canopy.',
    inkNote: 'Five-lobed leaves carry pale cuts along their veins. Follow the darker stems through the fuller corner.',
    colors: ['#173b30','#2e603e','#4a8447','#60954d','#97b760','#d7df95']
  },
  pea: {
    name: 'Sweet pea', latin: 'Lathyrus odoratus', figure: '02',
    note: 'Paired leaflets give way to fine, curling tendrils. The blush-pink flowers open in small groups along the climbing shoots.',
    inkNote: 'Look for the paired leaflets and fine tendrils. The open petals leave small pockets of white among the darker leaves.',
    colors: ['#1d3b35','#3e6350','#648b5c','#809e68','#b7c889','#e7e5ad']
  },
  bell: {
    name: 'Cathedral bells', latin: 'Cobaea scandens', figure: '03',
    note: 'Violet bells hang below arching shoots. A turn in the stem reveals the cooler undersides of the leaves.',
    inkNote: 'The bells hang beneath the arching shoots. Each cup opens to a scalloped rim.',
    colors: ['#153b38','#286953','#488e68','#64a778','#a6c997','#e1e7bf']
  }
};
const $ = id => document.getElementById(id);
const icon = id => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const initialTone = new URL(location.href).searchParams.get('appearance');
const state = {species:'ivy',layout:'frame',tone:['eink','paper'].includes(initialTone) ? initialTone : 'forest',age:100};
const appearances = {forest:'dark',paper:'light',eink:'eink'};
const canvas = $('vine');
const viewer = document.querySelector('.viewer');
const slider = $('age');
let animation = 0;
let inkTimer = 0;
let resizeFrame = 0;
let expanded = false;

for (const [key, study] of Object.entries(studies)) {
  const button = document.createElement('button');
  button.className = 'species';
  button.dataset.species = key;
  button.setAttribute('aria-pressed', String(key === state.species));
  button.innerHTML = '<span class="thumb"><canvas aria-hidden="true"></canvas></span><span><strong>' + study.name + '</strong><i class="latin">' + study.latin + '</i></span><span class="indicator">' + icon('check') + '</span>';
  $('speciesList').append(button);
}

function paint() {
  const attributes = {species:state.species, placement:state.layout, growth:String(state.age / 100), appearance:appearances[state.tone]};
  for (const [name, value] of Object.entries(attributes)) {
    if (canvas.getAttribute(name) !== value) canvas.setAttribute(name, value);
  }
}
function paintThumbs() {
  for (const button of $('speciesList').children) {
    drawVine(button.querySelector('canvas'), {species:button.dataset.species,layout:'sprig',growth:1,appearance:state.tone === 'eink' ? 'eink' : 'light'});
  }
}
function updateStudy() {
  const study = studies[state.species];
  $('figure').textContent = 'Fig. ' + study.figure;
  $('plateTitle').textContent = study.name;
  $('plateLatin').textContent = study.latin;
  const inkMode = state.tone === 'eink';
  $('note').textContent = inkMode ? study.inkNote : study.note;
  $('paletteLabel').textContent = inkMode ? 'Ink & paper' : 'Leaf palette';
  const colors = inkMode ? ['#000000','#ffffff'] : study.colors;
  $('chips').replaceChildren(...colors.map(color => {
    const chip = document.createElement('span');
    chip.style.backgroundColor = color;
    chip.title = color.toUpperCase();
    return chip;
  }));

  for (const button of $('speciesList').children) button.setAttribute('aria-pressed', String(button.dataset.species === state.species));
  paint();
}
function syncAge(value) {
  state.age = value;
  const display = Math.round(value);
  slider.value = display;
  slider.style.setProperty('--pct', display + '%');
  slider.setAttribute('aria-valuetext', display + '% grown');
  $('ageOut').textContent = display + '%';
  paint();
}
function setPlayButton(playing) {
  const text = playing ? 'Pause growth' : state.age >= 100 ? 'Replay growth' : 'Play growth';
  $('play').setAttribute('aria-label', text);
  $('play').title = text;
  $('play').innerHTML = icon(playing ? 'pause' : 'play');
}
function stop() {
  cancelAnimationFrame(animation);
  clearTimeout(inkTimer);
  animation = 0;
  inkTimer = 0;
  setPlayButton(false);
}
function play() {
  if (animation || inkTimer) { stop(); return; }
  const initial = state.age >= 100 ? 0 : state.age;
  if (state.tone === 'eink') {
    syncAge(initial);
    setPlayButton(true);
    const step = () => {
      syncAge(Math.min(100, state.age + 10));
      if (state.age >= 100) stop();
      else inkTimer = setTimeout(step, 1500);
    };
    inkTimer = setTimeout(step, 1500);
    return;
  }
  const start = performance.now();
  const duration = 15000;
  let last = -1;
  setPlayButton(true);
  const advance = now => {
    const next = Math.min(100, initial + (now - start) / duration * 100);
    if (now - last >= 40 || next === 100) {
      syncAge(next);
      last = now;
    }
    if (next === 100) { stop(); return; }
    animation = requestAnimationFrame(advance);
  };
  animation = requestAnimationFrame(advance);
}
$('play').addEventListener('click',play);
slider.addEventListener('input', () => { stop(); syncAge(Number(slider.value)); setPlayButton(false); });
$('speciesList').addEventListener('click', event => {
  const button = event.target.closest('[data-species]');
  if (!button) return;
  state.species = button.dataset.species;
  updateStudy();
});
$('placements').addEventListener('click', event => {
  const button = event.target.closest('[data-layout]');
  if (!button) return;
  state.layout = button.dataset.layout;
  for (const other of $('placements').children) other.setAttribute('aria-pressed', String(other === button));
  updateStudy();
});
function applyTone() {
  const inkMode = state.tone === 'eink';
  document.documentElement.classList.toggle('eink', inkMode);
  document.querySelector('meta[name="theme-color"]').content = inkMode ? '#ffffff' : '#f6f5ed';
  $('plate').dataset.tone = state.tone;
  for (const option of $('tones').children) option.setAttribute('aria-pressed', String(option.dataset.tone === state.tone));
  $('export').title = inkMode ? 'Download a 1-bit PNG on white paper' : 'Download a transparent PNG';
  updateStudy();
  paintThumbs();
}
$('tones').addEventListener('click', event => {
  const button = event.target.closest('button[data-tone]');
  if (!button || button.dataset.tone === state.tone) return;
  if (state.tone === 'eink' || button.dataset.tone === 'eink') stop();
  state.tone = button.dataset.tone;
  const url = new URL(location.href);
  if (state.tone === 'forest') url.searchParams.delete('appearance');
  else url.searchParams.set('appearance', state.tone);
  history.replaceState(history.state, '', url);
  applyTone();
});
function toggleExpand() {
  expanded = !expanded;
  viewer.classList.toggle('enlarged', expanded);
  document.body.classList.toggle('expanded', expanded);
  document.querySelectorAll('.masthead,.intro,.settings,.notes').forEach(element => {element.inert = expanded;});
  $('expand').innerHTML = icon(expanded ? 'collapse' : 'expand');
  $('expand').setAttribute('aria-label', expanded ? 'Close expanded plate' : 'Expand observation plate');
  $('expand').title = expanded ? 'Close expanded plate' : 'Expand plate';
  $('expand').focus({preventScroll:true});
}
$('expand').addEventListener('click',toggleExpand);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && expanded) toggleExpand();
});
$('methodCopy').innerHTML = '<p>The main stems follow long curves around a virtual support. Side shoots follow their parent’s direction as they fan outward, and flower stalks bend under gravity. Each leaf reserves space for its full outline before it unfolds. Crowded leaves turn on their stalks, grow smaller, or give way. The spacing is checked again when the frame changes size.</p><p>For each leaf and flower, the model samples light from 768 sky directions through the surrounding canopy. The browser turns the resulting surfaces into chunky pixels while keeping each attachment point free to sit between grid lines.</p><p>These three studies take their shapes and colors from ivy, sweet pea, and cathedral bells. Export PNG saves the visible growth stage. E-ink exports use one bit per pixel on white paper. Color exports have a transparent background.</p>';
$('methodButton').addEventListener('click', () => { stop(); $('method').showModal(); });
$('closeMethod').addEventListener('click', () => $('method').close());
$('method').addEventListener('click', event => {
  if (event.target !== $('method')) return;
  const rect = $('method').getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('method').close();
});
$('export').addEventListener('click', () => {
  const filename = state.species + '-' + state.layout + '-' + Math.round(state.age) + 'pct' + (state.tone === 'eink' ? '-eink' : '') + '.png';
  canvas.toBlob(blob => {
    if (!blob) { $('status').textContent = 'PNG export failed. Please try again.'; return; }
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 3000);
    $('status').textContent = 'Downloaded ' + filename;
  });
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
const observer = new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(paintThumbs);
});

observer.observe($('speciesList'));
applyTone();
