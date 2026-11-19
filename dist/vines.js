import specimens from './specimens.js';
import { spaceOrgans } from './spacing.js';
import { drawOrgan } from './organs.js';

const shades = {
  ivy: ['#354631', '#586035', '#80834b', '#aaac6d', '#879556'],
  pea: ['#304c35', '#496744', '#789359', '#a4b778', '#7b9d68'],
  bell: ['#3c4831', '#5c6944', '#84975b', '#a8b575', '#92a768']
};
const canvasState = new WeakMap();
const packed = new WeakMap();
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const kinds = ['leaf', 'flower', 'bud'];

function prepare(specimen, species) {
  if (packed.has(specimen)) return packed.get(specimen);
  const [width,height,paths,organs] = specimen;
  const result = {
    width,
    height,
    paths: paths.slice().sort((a,b)=>a[3]-b[3]),
    organs: organs.map(([kind,x,y,angle,length,organWidth,birth,depth,seed,light])=>({
      kind:kinds[kind], x,y,angle,length,width:organWidth,birth,depth,seed,light,species
    })).sort((a,b)=>a.depth-b.depth)
  };
  packed.set(specimen,result);
  return result;
}

function rasterStems(ctx, cache, sim, growth, sx, sy, pixel, species, inkMode) {
  const layer=cache.layer;
  const w=Math.ceil(sim.width*sx/pixel), h=Math.ceil(sim.height*sy/pixel);
  if (layer.width!==w || layer.height!==h) {layer.width=w;layer.height=h;}
  const ink=cache.ink;
  ink.clearRect(0,0,w,h);
  const palette=shades[species];
  for(const [diam,birth,finish,depth,type,pts] of sim.paths) {
    if(growth<=birth) continue;
    const reached=clamp((growth-birth)/(finish-birth),0,1)*((pts.length>>1)-1);
    let priorX=pts[0]*sx/(8*pixel), priorY=pts[1]*sy/(8*pixel);
    const isWood=type===0&&diam>2;
    const base=inkMode?'#000':type===2?palette[4]:isWood?palette[1]:depth>4.5?palette[2]:palette[1];
    ink.fillStyle=base;
    for(let i=1;i<=Math.ceil(reached);i++){
      const part=Math.min(1,reached-i+1);
      const px=pts[i*2]*sx/(8*pixel), py=pts[i*2+1]*sy/(8*pixel);
      const x=priorX+(px-priorX)*part, y=priorY+(py-priorY)*part;
      const dx=x-priorX,dy=y-priorY;
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
      const taper=1-i/(pts.length>>1)*.62;
      const width=Math.max(1,Math.round(diam*taper/pixel));
      for(let j=0;j<steps;j++) {
        const t=j/steps;
        const ix=Math.round(priorX+t*dx),iy=Math.round(priorY+t*dy);
        ink.fillRect(ix,iy,width,width);
      }
      if(!inkMode && isWood && i%9<5){
        ink.fillStyle=depth<4?palette[2]:palette[3];
        ink.fillRect(Math.round(x),Math.round(y),1,1);
        ink.fillStyle=base;
      }
      priorX=x;priorY=y;
    }
  }
  ctx.drawImage(layer,0,0,w*pixel,h*pixel);
}

/**
 * Paint a deterministic growing vine on a transparent canvas. Dimensions default
 * to the canvas's CSS box. The caller supplies the background and the frame copy.
 */
function mobileTextModel(sim, cache, aspect) {
  const strength=clamp((1.96-aspect)/.55,0,1);
  if(strength===0) return sim;
  if(cache.mobile?.sim===sim && cache.mobile.strength===strength) return cache.mobile.model;
  // Reflow both the nodes and their supporting paths around the taller caption
  // reserve. The sinusoid keeps the two root positions inside the plate.
  const warp=(n,length,amount)=>n-strength*length*amount*Math.sin(2*Math.PI*n/length);
  const ax=x=>warp(x,sim.width,.075), ay=y=>warp(y,sim.height,.095);
  function project(x,y){
    const dx=ax(x)-sim.width*.5,dy=ay(y)-sim.height*.5;
    const r=Math.max(Math.abs(dx)/(sim.width*.35),Math.abs(dy)/(sim.height*.23),.015);
    const factor=1+strength*Math.log1p(Math.exp(12*(1.12-r)))/(12*r);
    return [sim.width*.5+dx*factor,sim.height*.5+dy*factor];
  }
  const model={
    ...sim,
    paths:sim.paths.map(([w,b,f,d,t,points,terminal])=>{
      const warped=[];
      for(let i=0;i<points.length;i+=2) {
        const [x,y]=project(points[i]/8,points[i+1]/8);
        warped.push(x*8,y*8);
      }
      return [w,b,f,d,t,warped,terminal];
    }),
    organs:sim.organs.map(o=>{
      const [x,y]=project(o.x,o.y);
      return {...o,x,y};
    })
  };
  cache.mobile={sim,strength,model};
  return model;
}

export function drawVine(canvas, options={}) {
  const species=Object.hasOwn(specimens,options.species)? options.species:'ivy';
  const layout=Object.hasOwn(specimens[species],options.layout)? options.layout:'frame';
  const source=prepare(specimens[species][layout],species);
  const w=options.width ?? canvas.clientWidth;
  const h=options.height ?? canvas.clientHeight;
  if(!(w>0 && h>0)) return;
  const requestedRatio=options.pixelRatio;
  const ratio=Math.min(3,Number.isFinite(requestedRatio) && requestedRatio>0 ? requestedRatio : globalThis.devicePixelRatio||1);
  const cw=Math.max(1,Math.round(w*ratio)), ch=Math.max(1,Math.round(h*ratio));
  if(canvas.width!==cw) canvas.width=cw;
  if(canvas.height!==ch) canvas.height=ch;
  let cache=canvasState.get(canvas);
  if(!cache) {
    const layer=canvas.ownerDocument.createElement('canvas');
    cache={ctx:canvas.getContext('2d'),layer,ink:layer.getContext('2d')};
    canvasState.set(canvas,cache);
  }
  const ctx=cache.ctx, sprig=layout==='sprig';
  const sim=layout==='text'?mobileTextModel(source,cache,w/h):source;
  const suppliedGrowth=options.growth??1;
  const stage=Number.isFinite(suppliedGrowth)?clamp(suppliedGrowth,0,1):1;
  const growth=stage*1.16;
  const appearance=options.appearance??'dark';
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,cw,ch);
  if(stage<=0) return;
  const wx=w/sim.width,hy=h/sim.height;
  const scale=sprig?Math.min(wx,hy):Math.min(wx*.55+hy*.45,wx*1.60,hy*1.50);
  const sx=sprig?1:wx/scale,sy=sprig?1:hy/scale;
  const ox=(w-sim.width*sx*scale)*.5,oy=(h-sim.height*sy*scale)*.5;
  ctx.setTransform(scale*cw/w,0,0,scale*ch/h,ox*cw/w,oy*ch/h);
  ctx.imageSmoothingEnabled=false;
  const inkMode=appearance==='eink';
  const nominalPixel=sprig?1.52:1.68;
  const pixel=inkMode?Math.max(nominalPixel,1/(scale*ratio)):nominalPixel;

  const seed=Number.isFinite(options.seed)?Math.trunc(options.seed):0;
  if (cache.composition?.sim !== sim || cache.composition.width !== w || cache.composition.height !== h || cache.composition.seed !== seed) {
    const nodes = sim.organs.map(node => ({...node, x:node.x*sx, y:node.y*sy, seed:(node.seed^seed)>>>0, originalSeed:node.seed}));
    const organs = spaceOrgans(nodes, {
      width:sim.width*sx, height:sim.height*sy,
      gap:Math.max(sprig ? 2.1 : 3.4, 1.5/scale)
    });
    const living = new Set(organs.map(o => o.originalSeed));
    const paths = sim.paths.filter(path => path[6] === undefined || living.has(path[6]));
    cache.composition = {sim, width:w, height:h, seed, organs, model:{...sim,paths}};
  }
  rasterStems(ctx,cache,cache.composition.model,growth,sx,sy,pixel,species,inkMode);
  for(const node of cache.composition.organs) {
    const age=growth-node.birth;
    if(age<=0) continue;
    const duration=node.kind==='flower'?.138:node.kind==='bud'?.082:.107;
    let unfurl=clamp(age/duration,0,1);
    unfurl=unfurl*unfurl*(3-2*unfurl);
    if(unfurl<.018) continue;
    drawOrgan(ctx,node,unfurl,appearance);
  }
}
