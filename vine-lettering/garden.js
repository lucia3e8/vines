import {createGarden} from './climbers.js?v=3';

const duration = 30 * 60;
const opening = 550;
const key = 'underleaf.garden.clock.v1';
const canvas = document.querySelector('#garden');
const slider = document.querySelector('#age');
const transport = document.querySelector('#play');
const jump = document.querySelector('#jump');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let garden;
let elapsed = reducedMotion ? duration : opening;
let running = !reducedMotion;
let origin = Date.now();
let lastSecond = -1;
let timer = 0;
try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (stored && Number.isFinite(stored.elapsed) && Number.isFinite(stored.saved)) {
    const away = stored.running ? Math.max(0,(Date.now()-stored.saved)/1000) : 0;
    elapsed = Math.max(0,Math.min(duration,stored.elapsed+away));
    running = Boolean(stored.running) && !reducedMotion && elapsed < duration;
  }
} catch { /* A private browsing session can keep time in memory. */ }
function now() {
  return Math.min(duration,elapsed+(running ? Math.max(0,(Date.now()-origin)/1000) : 0));
}
function remember() {
  try { localStorage.setItem(key,JSON.stringify({elapsed:now(),running,saved:Date.now()})); } catch {}
}
function setTime(time, play) {
  elapsed = Math.min(duration,Math.max(0,time));
  origin = Date.now();
  running = play && elapsed < duration;
  lastSecond = -1;
  remember();
}
function format(value) {
  const n=Math.floor(value);
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}
function draw() {
  clearTimeout(timer);
  const time=now();
  if (running && time>=duration) setTime(duration,false);
  const second=Math.floor(time);
  if (second!==lastSecond) {
    slider.value=String(second);
    slider.setAttribute('aria-valuetext',format(time)+' of 30 minutes');
    document.querySelector('#elapsed').textContent=format(time)+' / 30:00';
    const label=running?'Pause growth':time>=duration?'Replay growth':'Resume growth';
    transport.setAttribute('aria-label',label);transport.title=label;
    transport.firstElementChild.className=running?'pause-icon':'play-icon';
    jump.textContent=time>=duration?'From seed':'Full growth';
    lastSecond=second;
  }
  if (document.hidden) return;
  if (garden) garden.paint(time);
  if (running) timer=setTimeout(draw,150);
}

transport.addEventListener('click',()=>{
  if (now()>=duration) setTime(0,true);
  else setTime(now(),!running);
  draw();
});
jump.addEventListener('click',()=>{
  const restart=now()>=duration;
  setTime(restart?0:duration,restart&&!reducedMotion);
  draw();
});
slider.addEventListener('input',()=>{
  setTime(Number(slider.value),false);
  draw();
});
window.addEventListener('pagehide',remember);
document.addEventListener('visibilitychange',()=>{if(document.hidden)remember();draw();});
new ResizeObserver(([entry])=>{
  const width=Math.round(entry.contentRect.width),height=Math.round(entry.contentRect.height);
  if (!width || !height || (garden?.width===width && garden?.height===height)) return;
  garden=createGarden(canvas,width,height);
  draw();
}).observe(canvas);
remember();
