import { drawOrgan } from './organs.js';

// Geometry stays in the designer's coordinates. This is the pitch of a visible stem pixel.
const pitch = 1.23;
const organScale = 1.42;
const states = new WeakMap();
const cap = (x, lo=0, hi=1) => Math.min(hi,Math.max(lo,x));
const mix = (a,b,t) => a+(b-a)*t;
function noise(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function pigment(hex) {
  const n = parseInt(hex,16);
  return new Uint32Array(Uint8Array.of(n>>16,n>>8&255,n&255,255).buffer)[0];
}
const pigments = [
  ['263c32','304c35','3d5e3d','4b7041','5a8248','6e9350','82a75c','96b56b','a9c378','bdcf88','d1db9e','e2e8b4'],
  ['193f35','20553b','286943','377d48','499153','60a25c','77b56a','8fc578','a5d68b','bede98','d2e5aa','e8edbb'],
  ['303d2e','3f4e31','4d6036','5f7340','718449','879551','9aa65c','acb86b','bdc578','cdd28b','dce0a4','e9e8b7']
].map(r => r.map(pigment));

function radialProfile(d,length,phase,width) {
  const shaft = width + .18*Math.sin(d*.136+phase) + .11*Math.cos(d*.257-phase);
  const node = Math.max(0,Math.cos(d*.31+phase) - .86)*1.4;
  return (shaft+node)*(.66+.34*cap((length-d)/8));
}

// Rasterize a cylindrical shoot. First contact determines when a pixel arrives. The
// closest point determines its final surface normal, including at self-crossings.
function shoot(path, grid, width, height, twig = false) {
  const points = path.points;
  if (!points.length) return null;
  const seed = path.seed >>> 0, phase = noise(seed+17)*Math.PI*2;
  const caliber = twig ? .70 : (path.length < 8 ? 1.62 : 2.06) + noise(seed+26)*.37;
  const extent = caliber + 1;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for (const p of points) {
    minX=Math.min(minX,p.x); maxX=Math.max(maxX,p.x);
    minY=Math.min(minY,p.y); maxY=Math.max(maxY,p.y);
  }
  const left=cap(Math.floor((minX-extent)/pitch),0,width-1), top=cap(Math.floor((minY-extent)/pitch),0,height-1);
  const right=cap(Math.ceil((maxX+extent)/pitch),0,width-1), bottom=cap(Math.ceil((maxY+extent)/pitch),0,height-1);
  const stride=right-left+1, count=stride*(bottom-top+1);
  const nearest=new Float32Array(count).fill(Infinity), first=new Float32Array(count).fill(Infinity);
  const rgb=new Uint32Array(count), sap=new Uint32Array(count);
  const hues=pigments[noise(seed+55)<.11 ? 2 : noise(seed+12)<.67 ? 1 : 0];
  const length = Math.max(.001,path.length);
  const end = Math.max(1,points.length-1);
  for (let i=0;i<end;i++) {
    const a=points[i], b=points[i+1] || a;
    const dx=b.x-a.x, dy=b.y-a.y, l2=dx*dx+dy*dy, l=Math.sqrt(l2)||1;
    const ux=dx/l, uy=dy/l, da=a.d, db=b.d;
    const x0=Math.max(left,Math.floor((Math.min(a.x,b.x)-extent)/pitch));
    const x1=Math.min(right,Math.floor((Math.max(a.x,b.x)+extent)/pitch));
    const y0=Math.max(top,Math.floor((Math.min(a.y,b.y)-extent)/pitch));
    const y1=Math.min(bottom,Math.floor((Math.max(a.y,b.y)+extent)/pitch));
    for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
      const px=(x+.5)*pitch-a.x, py=(y+.5)*pitch-a.y;
      const u=l2 ? cap((px*dx+py*dy)/l2) : 0;
      const d=mix(da,db,u), radius=twig ? caliber : radialProfile(d,length,phase,caliber);
      const ex=px-u*dx, ey=py-u*dy, r2=(ex*ex+ey*ey)/(radius*radius);
      if (r2>1) continue;
      const index=(y-top)*stride+x-left;
      const arrival = cap((d + r2 * Math.min(2.7,length*.12))/length);
      if (arrival<first[index]) first[index]=arrival;
      if (r2>=nearest[index]) continue;
      nearest[index]=r2;
      const nx=ex/radius, ny=ey/radius, nz=Math.sqrt(1-r2);
      const light= -.48*nx - .69*ny + .57*nz;
      const side=(uy*ex-ux*ey)/radius;
      const fiber= Math.cos(6.7*side + .105*d + phase + .8*Math.sin(.081*d));
      let tone=3.6+4.7*light+.52*fiber+.49*Math.sin(.068*d+phase);
      if (fiber>.66 && light>.36) tone += .75;
      if (r2>.76 && light<.15) tone -= .7;
      if (!twig && d>length-4.2) tone += .76;
      rgb[index]=hues[cap(Math.round(tone),0,hues.length-1)];
      sap[index]=pigments[1][cap(Math.round(tone+1.45),0,hues.length-1)];
    }
  }
  const indices=[], births=[], colors=[], young=[];
  for (let i=0;i<count;i++) {
    if (!Number.isFinite(first[i])) continue;
    const offset=(top+Math.floor(i/stride))*width+left+i%stride;
    indices.push(offset); births.push(first[i]); colors.push(rgb[i]); young.push(sap[i]);
    if (!twig) grid[offset]=1;
  }
  return {start:path.start,end:path.end,indices:Uint32Array.from(indices),births:Float32Array.from(births),colors:Uint32Array.from(colors),young:Uint32Array.from(young)};
}

// The exterior flood also finds enclosed letter counters. New blades can only
// open into the exterior, and must clear neighboring strokes and older leaves.
function exterior(grid,w,h) {
  const open=new Uint8Array(grid.length), queue=new Int32Array(grid.length);
  let front=0,back=0;
  const visit=i=>{if (!grid[i]&&!open[i]) {open[i]=1;queue[back++]=i;}};
  for (let x=0;x<w;x++) {visit(x);visit((h-1)*w+x);}
  for (let y=1;y<h-1;y++) {visit(y*w);visit(y*w+w-1);}
  while (front<back) {
    const i=queue[front++], x=i%w;
    if (x) visit(i-1);
    if (x<w-1) visit(i+1);
    if (i>=w) visit(i-w);
    if (i<grid.length-w) visit(i+w);
  }
  return open;
}
function atDistance(path,d) {
  const pts=path.points;
  let lo=1, hi=pts.length-1;
  while (lo<hi) {const mid=(lo+hi)>>1;if(pts[mid].d<d)lo=mid+1;else hi=mid;}
  const a=pts[lo-1],b=pts[lo], t=cap((d-a.d)/Math.max(.001,b.d-a.d));
  return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),angle:Math.atan2(b.y-a.y,b.x-a.x)};
}
function decorate(path, open, occupied, w,h, twigs, organs) {
  if (path.length<26 || path.points.length<2 || /^[\s\p{P}\p{S}]+$/u.test(path.glyph ?? 'a')) return;
  const seed=path.seed>>>0;
  let d=13+37*noise(seed+839), order=0;
  while (d<path.length-5) {
    const s=(seed+Math.imul(++order,879317))>>>0;
    const base=atDistance(path,d), sign=noise(s+14)<.5 ? -1 : 1;
    const bloom=noise(s+26)<.105;
    const folded = !bloom && noise(s+63)<.24;
    const length = (bloom ? 9.4 : folded ? 6.9 : 11.6) + (folded ? 2 : 3.6)*noise(s+33);
    const width = length * (bloom ? .98 : folded ? .74 : .87+.17*noise(s+51));
    let best;
    for (let k=0;k<6;k++) {
      const angle=base.angle+sign*(k%2===0?1:-1)*(.80+Math.floor(k/2)*.36+.27*noise(s+39));
      const ux=Math.cos(angle), uy=Math.sin(angle), stalk=2.2+1.25*noise(s+91);
      const leafX=base.x+stalk*ux, leafY=base.y+stalk*uy;
      const footprint=[];
      let clear=true;
      for (let forward=.14;forward<1.17 && clear;forward+=.13) {
        const halfWidth=1.05+(Math.sin(Math.PI*cap(forward))*.54+.045)*width;
        for(let side=-halfWidth;side<=halfWidth;side+=pitch) {
          const x=Math.floor((leafX+ux*length*forward-uy*side)/pitch);
          const y=Math.floor((leafY+uy*length*forward+ux*side)/pitch);
          const i=y*w+x;
          if (x<1||x>=w-1||y<1||y>=h-1||!open[i]||occupied[i]) {clear=false;break;}
          footprint.push(i);
        }
      }
      if (!clear) continue;
      // Favor a slight upward turn, while leaving room for occasional pendent bells.
      const score=.65*noise(s+267+k) + (bloom?.05:-.25)*uy - .025*k;
      if (!best || score>best.score) best={score,angle,leafX,leafY,stalk,footprint};
    }
    if (best) {
      for(const i of best.footprint) occupied[i]=1;
      const birth=mix(path.start,path.end,d/path.length);
      const duration=(bloom ? 3.5 : 2.4)+1.35*noise(s+84);
      const joint=.38+.30*noise(s+255);
      const tip={x:best.leafX,y:best.leafY,d:best.stalk};
      const twig=shoot({points:[{...base,d:0},tip],length:best.stalk,start:birth,end:birth+joint,seed:s},occupied,w,h,true);
      if(twig)twigs.push(twig);
      organs.push({
        start:birth+joint*.67,end:birth+duration,
        organ:{x:best.leafX*organScale,y:best.leafY*organScale,angle:best.angle,
          length:length*organScale,width:width*organScale,kind:bloom ? (noise(s+832)<.14?'bud':'flower') : 'leaf',
          species:bloom ? (noise(s+52)<.57?'pea':'bell') : 'ivy',seed:s,light:(folded ? .52 : .73)+.24*noise(s+41)}
      });
    }
    d+=53+35*noise(s+523);
  }
}

function prepare(canvas,line,gw,gh) {
  const mask=new Uint8Array(gw*gh);
  const stems=[],twigs=[],organs=[];
  for (const path of line.paths) {
    const stem=shoot(path,mask,gw,gh);
    if (stem)stems.push(stem);
  }
  const open=exterior(mask,gw,gh), occupied=new Uint8Array(mask.length);
  for (const path of line.paths) decorate(path,open,occupied,gw,gh,twigs,organs);
  const surface=canvas.ownerDocument.createElement('canvas');
  surface.width=gw;surface.height=gh;
  const ctx=surface.getContext('2d');
  const frame=ctx.createImageData(gw,gh);
  return {stems:stems.concat(twigs),organs,surface,ctx,frame,words:new Uint32Array(frame.data.buffer)};
}

/** Paint at absolute simulation time in seconds. All attachment points use CSS-pixel coordinates. */
export function paintLine(canvas,line,time) {
  const w=line.width,h=line.height;
  if (!(w>0 && h>0)) return;
  const dpr=Math.min(4,globalThis.devicePixelRatio||1);
  const cw=Math.max(1,Math.round(w*dpr)),ch=Math.max(1,Math.round(h*dpr));
  let state=states.get(canvas);
  if (!state || state.line!==line || state.cw!==cw || state.ch!==ch) {
    if (canvas.width!==cw)canvas.width=cw;
    if (canvas.height!==ch)canvas.height=ch;
    let start=Infinity,end=-Infinity;
    for (const path of line.paths) {start=Math.min(start,path.start);end=Math.max(end,path.end);}
    const ctx=canvas.getContext('2d');
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cw,ch);
    state={line,cw,ch,start,end:end+5,ctx,art:null,last:-Infinity}; states.set(canvas,state);
  }
  const now=time<=state.start||!line.paths.length ? -Infinity : Math.min(time,state.end);
  if (state.last===now) return;
  state.last=now;
  const ctx=state.ctx;
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cw,ch);
  if (now===-Infinity) return;
  if (!state.art) state.art=prepare(canvas,line,Math.ceil(w/pitch),Math.ceil(h/pitch));
  const art=state.art;
  art.words.fill(0);
  for(const stem of art.stems) {
    if (now<=stem.start) continue;
    const part=now>=stem.end ? 1 : (now-stem.start)/(stem.end-stem.start);
    const hardened = (now-stem.start-.95)/Math.max(.001,stem.end-stem.start);
    for(let i=0;i<stem.indices.length;i++) {
      const born=stem.births[i];
      if(born<=part) art.words[stem.indices[i]]=born>hardened ? stem.young[i] : stem.colors[i];
    }
  }
  art.ctx.putImageData(art.frame,0,0);
  ctx.imageSmoothingEnabled=false;
  ctx.setTransform(cw/w,0,0,ch/h,0,0);
  ctx.drawImage(art.surface,0,0,art.surface.width*pitch,art.surface.height*pitch);
  ctx.scale(1/organScale,1/organScale);
  for(const node of art.organs) {
    if (now<=node.start) continue;
    const t=cap((now-node.start)/Math.max(.001,node.end-node.start));
    drawOrgan(ctx,node.organ,t*t*(3-2*t),'dark');
  }
  ctx.setTransform(1,0,0,1,0,0);
}
