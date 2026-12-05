import {drawOrgan, organEnvelope} from './organs.js';

const scenes = new WeakMap(), surfaces = new WeakMap(), stamps = new Map();
const tau = Math.PI*2, pixel = 1.25;
const clamp = (x,lo=0,hi=1) => Math.max(lo,Math.min(hi,x));
const mix = (a,b,t) => a+(b-a)*t;
const ease = x => {x=clamp(x);return x*x*(3-2*x);};
function hash(n) {
  n = Math.imul(n ^ (n>>>16), 0x45d9f3b);
  n = Math.imul(n ^ (n>>>16), 0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function random(seed) { let n=seed; return ()=>hash(n+=17389); }
function halton(n,base) {
  let f=1,r=0;
  while(n>0) {f/=base;r+=f*(n%base);n=Math.floor(n/base);}
  return r;
}
function lightField(x,y) {
  return clamp(.54+.21*Math.sin(.013*x+.007*y+.9*Math.sin(y*.009))
    +.17*Math.cos(.021*y-.011*x)+.104*Math.sin(x*.033+y*.019));
}

// A two-pass distance transform describes the space each blade may open into.
// The letters never become paint paths. Individual shoots can bridge the clearings.
function clearings(scene) {
  const step=1.8,w=Math.ceil(scene.width/step)+2,h=Math.ceil(scene.height/step)+2;
  const data=new Float32Array(w*h).fill(48);
  for(const p of scene.pathsNear(0,scene.height)) for(const q of p.points) {
    const x=Math.round(q.x/step),y=Math.round(q.y/step);
    if(x>=0&&x<w&&y>=0&&y<h)data[y*w+x]=0;
  }
  const diag=step*Math.SQRT2;
  for(let y=1;y<h;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    data[i]=Math.min(data[i],data[i-1]+step,data[i-w]+step,data[i-w-1]+diag,data[i-w+1]+diag);
  }
  for(let y=h-2;y>=0;y--)for(let x=w-2;x>=1;x--){
    const i=y*w+x;
    data[i]=Math.min(data[i],data[i+1]+step,data[i+w]+step,data[i+w+1]+diag,data[i+w-1]+diag);
  }
  return (x,y)=>{
    const ix=clamp(Math.round(x/step),0,w-1),iy=clamp(Math.round(y/step),0,h-1);
    return data[iy*w+ix];
  };
}

const bark=[
  ['#293f34','#38513b','#536544','#668252'],
  ['#314837','#4d653e','#71824b','#9da56b'],
  ['#3b4e36','#627344','#8d9557','#b3b475']
];
function build(scene,lineHeight,scale) {
  const W=scene.width,H=scene.height,dist=clearings(scene);
  const bank=Array.from({length:Math.ceil(H/lineHeight)},()=>({
    low:Infinity,high:-Infinity,layers:Array.from({length:3},()=>({stems:[],leaves:[]}))
  }));
  const occStep=4,ow=Math.ceil(W/occStep)+4,oh=Math.ceil(H/occStep)+4;
  let occupied;
  const patch=16,pw=Math.ceil(W/patch)+2,ph=Math.ceil(H/patch)+2;
  const cover=new Float32Array(pw*ph);
  function canopy(x,y) {
    return clamp(Math.floor(y/patch),0,ph-1)*pw+clamp(Math.floor(x/patch),0,pw-1);
  }
  const occ=(x,y)=>clamp(Math.round(y/occStep)+1,0,oh-1)*ow+clamp(Math.round(x/occStep)+1,0,ow-1);
  const border=(x,y)=>{
    // Four independent, scalloped growth fronts. Tips may overhang the fern bed.
    const left=x-12.5-7*Math.sin(y*.039+1.8*Math.sin(y*.011))-3.5*Math.cos(y*.076);
    const right=W-x-13-7.5*Math.sin(y*.031+2.5)-3*Math.cos(y*.089);
    const top=y-12-7.5*Math.sin(x*.037+.6)-3.5*Math.cos(x*.073);
    const bottom=H-y-13-8*Math.sin(x*.031+2.4)-3.5*Math.cos(x*.078);
    return ease((Math.min(left,right,top,bottom)+2)/17);
  };
  const opening=(x,y)=>scale*(3.35+.8*Math.sin(.043*x+.026*y)+.68*Math.cos(.041*y-.013*x));
  function register(layer,type,item,y0,y1,start,end) {
    const i0=Math.max(0,Math.floor(y0/lineHeight)), i1=Math.min(bank.length-1,Math.floor(y1/lineHeight));
    for(let i=i0;i<=i1;i++){
      const tile=bank[i];tile.layers[layer][type].push(item);
      tile.low=Math.min(tile.low,start);tile.high=Math.max(tile.high,end);
    }
  }
  // Late branches still unfold fully before the last tick.
  const growthClock=t=>t<=1670 ? Math.max(0,t) : 1670 + 117*(1-Math.exp(-(t-1670)/117));
  function addStem(points,rank,thick,lighting,bridges) {
    for(let start=0;start<points.length-1;){
      const a=points[start]; const after=Math.min(points.length-1,start+3);
      const b=points[after],mid=points[(start+after)>>1];
      const edge=border(mid.x,mid.y);
      if(edge>.015){
        const tone=lightField(mid.x,mid.y)*.70+lighting*.30;
        const passage=ease((dist(mid.x,mid.y)-.8)/(opening(mid.x,mid.y)+2.2));
        const alpha=(.48+.49*rank/2)*(bridges?.86:mix(.36,1,passage))*ease(edge*1.56);
        const local=points.slice(start,after+1);
        const path=new Path2D();path.moveTo(a.x,a.y);
        let ymin=a.y,ymax=a.y;
        for(const p of local.slice(1)){path.lineTo(p.x,p.y);ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);}
        const u=(start+after)/(2*(points.length-1));
        const radius=thick*(1-.55*u)*(1+.09*Math.sin(u*17+lighting*4));
        const shade=rank===0 ? Math.min(2,Math.floor(tone*3)) : clamp(Math.floor(tone*3.55),0,3);
        const seg={path,points:local,alpha,color:bark[rank][shade],width:radius,a:a.t,b:b.t};
        register(rank,'stems',seg,ymin-radius-2,ymax+radius+2,a.t,b.t);
      }
      start=after;
    }
  }
  function blade(x,y,axis,side,size,species,kind,rank,t,seed,tip,bridges) {
    if(x < -22 || x > W+22 || y < -22 || y > H+22) return;
    const rn=random(seed), light=lightField(x,y), clearance=opening(x,y);
    const leaf=kind==='leaf', stalk=leaf ? size*(.14+.14*rn()) : 3.5+rn()*3;
    const design=.76+rn()*.43;
    let best;
    for(let m=0;m<5;m++){
      const lean=side*(design+([0,.34,-.32,.65,-.53][m]));
      const angle=axis+lean;
      const dirX=Math.cos(angle),dirY=Math.sin(angle);
      const attachX=x+dirX*stalk,attachY=y+dirY*stalk;
      let near=50, contacts=0;
      for(const [forward,sideways] of [[.24,0],[.49,-.23],[.49,.23],[.76,0],[1,0]]) {
        const xx=attachX+(dirX*forward-dirY*sideways)*size, yy=attachY+(dirY*forward+dirX*sideways)*size;
        near=Math.min(near,dist(xx,yy));contacts+=occupied[occ(xx,yy)];
      }
      const fitness=Math.min(near/(clearance+1.6),1.2)*2.4 - contacts*.37 - .06*m;
      if(!best || fitness>best.fitness) best={fitness,near,contacts,angle,attachX,attachY};
    }
    const {near,contacts,angle,attachX,attachY}=best, edge=border(attachX,attachY);
    if(edge<.025 || rn()>.27+.73*ease(edge*1.8))return;
    // Most shoots open away from the pen stroke. A few pass through in deep shade.
    const reveal=ease((near-clearance*.24)/(clearance+1.8));
    if(!bridges && near<clearance*.47 && rn() < (rank===0?.18:.84))return;
    if(contacts> (rank===0?10:8) && rn()<.84)return;
    const shade = bridges?.87:mix(rank===0?.51:.20,1,reveal);
    let alpha = ([.59,.87,.99][rank]) * (.79+.21*edge) * shade;
    if(leaf && tip<.15)alpha*=.85;
    const brightness=clamp(light*.62+rn()*.27+rank*.09-.06);
    const sizeClass=Math.min(2,Math.floor(rn()*3)),angleIndex=Math.round(angle*24/tau);
    const type=kind+species+sizeClass+'/'+angleIndex+'/'+Math.round(brightness*4);
    let form=stamps.get(type);
    if(!form){
      const n=species==='ivy'?19:species==='pea'?18:20;
      const width=species==='ivy'?[.77,.87,.95][sizeClass]:species==='pea'?(leaf?.54:.92):(leaf?.70:.80);
      form={species,kind,x:0,y:0,angle:angleIndex*tau/24,length:n,width:n*width,
        seed:813+sizeClass*223,light:Math.round(brightness*4)/4};
      const envelope=organEnvelope(form),c=Math.cos(form.angle),s=Math.sin(form.angle);
      const xs=[],ys=[];
      for(const [u,v] of envelope.points) {xs.push(u*c-v*s);ys.push(u*s+v*c);}
      const pad=envelope.pixelMargin;
      form.bounds=[Math.min(...xs)-pad,Math.max(...xs)+pad,Math.min(...ys)-pad,Math.max(...ys)+pad];
      stamps.set(type,form);
    }
    const k=size/form.length, limits=form.bounds;
    if(attachX+limits[0]*k<1 || attachX+limits[1]*k>W-1 ||
      attachY+limits[2]*k<1 || attachY+limits[3]*k>H-1)return;
    const start=t+.36+rn()*1.24, end=start+1.8+rn()*4.0;
    addStem([{x,y,t},{x:attachX,y:attachY,t:start+.5}],rank,rank===0?.65:1.04,brightness*.7,bridges);
    const item={x:attachX,y:attachY,size:size/form.length,form,alpha,a:start,b:end};
    register(rank,'leaves',item,attachY-size*1.25-3,attachY+size*1.25+3,start,end);
    const bodyX=attachX+Math.cos(angle)*size*.53,bodyY=attachY+Math.sin(angle)*size*.53;
    const ci=canopy(bodyX,bodyY), mass=size*size*alpha/(patch*patch);
    cover[ci]+=mass;
    if(ci>pw&&ci<cover.length-pw-1){cover[ci-1]+=mass*.22;cover[ci+1]+=mass*.22;cover[ci-pw]+=mass*.22;cover[ci+pw]+=mass*.22;}
    for(const f of [.28,.5,.74]) {
      const ii=occ(attachX+Math.cos(angle)*f*size,attachY+Math.sin(angle)*f*size);
      occupied[ii]=Math.min(4,occupied[ii]+1);
    }
  }
  const sizeFactor=clamp(.72+.23*scale,.84,1.12);
  function axis(origin,heading,length,rank,seed,species,lateral,baseTime,bridge,spray) {
    const rn=random(seed), phase=rn()*tau, twist=(rn()-.5)*1.4;
    const step=4.5, n=Math.max(3,Math.ceil(length/step)), points=[];
    let x=origin.x,y=origin.y,a=heading,local=baseTime;
    const sign=rn()<.5?-1:1, curl=rn()<.17&&!lateral?sign*(1.35+rn()*1.6):0;
    const leafPitch=(lateral ? [7.2,8.1,10.3][rank] : [9.2,13.5,15.4][rank])*sizeFactor*(.82+rn()*.37);
    let leafAt=4+rn()*leafPitch,branchAt=17+rn()*24,num=0,side=rn()<.5?-1:1;
    const stemWidth=(lateral?[.85,1.18,1.55]:[1.25,2.0,3.05])[rank]*sizeFactor;
    let lastNominal=scene.growthTime(x,y);
    const pulse=rn()*tau,branches=[],leaves=[];
    for(let i=0;i<=n;i++){
      const u=i/n, d=u*length;
      points.push({x,y,t:growthClock(local)});
      if(d>=leafAt && u<.99) {
        const taper=.58+.42*Math.sin(Math.PI*(.17+.77*u));
        const leafSize=([9.7,15.9,22.4][rank])*(lateral?.85:1)*(taper)*(.69+.62*rn())*sizeFactor;
        const flower = spray && lateral && u>.51 && u<.91 && rn()<.49;
        leaves.push({x,y,a,side,size:flower?(10+5*rn())*sizeFactor:leafSize,
          type:flower?(rn()<.76?'flower':'bud'):'leaf',species:flower?(spray===1?'pea':'bell'):species,
          t:growthClock(local),seed:seed+1199*++num,u});
        side*=-1;leafAt+=leafPitch*(.79+.45*rn());
      }
      if(!lateral && d>=branchAt && u<.91){
        const bs=(branches.length%2===0?1:-1)*sign;
        branches.push({x,y,a:a+bs*(.64+rn()*.51),len:(26+rn()*54)*(1.13-.43*u)*sizeFactor,t:local+1.2+rn()*4,
          seed:seed+Math.imul(162083,branches.length+3),bloom:spray&&rn()<.32?spray:0});
        branchAt+=(rank===0?23:rank===1?31:42)*(.65+rn()*.77)*sizeFactor;
      }
      if(i===n)break;
      const wind=.62*Math.sin(.012*y+.005*x+phase)+.35*Math.cos(.02*x-.003*y+pulse);
      const desired=lateral?heading+twist*u+.39*Math.sin(Math.PI*u+phase)*u:
        heading+wind+.58*Math.sin(u*Math.PI*2.1+pulse)+curl*ease((u-.72)/.28);
      a+=Math.atan2(Math.sin(desired-a),Math.cos(desired-a))*(lateral?.22:.125);
      const dx=length/n*Math.cos(a),dy=length/n*Math.sin(a);x+=dx;y+=dy;
      const nominal=scene.growthTime(x,y);
      local+=Math.max(.27,step*(lateral?.12:.145)+Math.max(0,nominal-lastNominal)*.68);
      lastNominal=nominal;
    }
    addStem(points,rank,stemWidth,lightField(origin.x,origin.y),bridge);
    for(const l of leaves)blade(l.x,l.y,l.a,l.side,l.size,l.species,l.type,rank,l.t,l.seed,l.u,bridge);
    for(const b of branches)axis(b,b.a,b.len,rank,b.seed,species,true,b.t,bridge&&rn()<.28,b.bloom);
  }
  for(let rank=0;rank<3;rank++){
    occupied=new Uint8Array(ow*oh);
    const area=[9900,12500,26500][rank]*sizeFactor*sizeFactor;
    const count=Math.ceil((W+140)*(H+180)/area);
    for(let i=0;i<count;i++){
      const seed=257923+rank*424849+Math.imul(i+1,668873),rn=random(seed);
      const u=(halton(i+1,2)+.376*rank)%1,v=(halton(i+1,3)+.217*rank)%1;
      let x=(W+160)*u-80+(rn()-.5)*38, y=(H+210)*v-105+(rn()-.5)*64;
      if(i===0&&rank===1){x=W*.14;y=18;}
      const phase=rn()*tau;
      const heading=-.84 + .83*Math.sin(y*.008+x*.005)+.59*Math.cos(x*.012-y*.004)+
        (rn()-.5)*1.21 + (rn()<.49?Math.PI:0)+(rank===0?.32:0);
      const len=([180,240,268][rank]+rn()*[105,150,170][rank])*sizeFactor;
      const tax=rn(),species=rank===0?(tax<.68?'pea':'bell'):rank===1?(tax<.43?'ivy':tax<.77?'pea':'bell'):(tax<.78?'ivy':'bell');
      const bloom=rank>0&&rn()<(rank===1?.115:.29)?(rn()<.60?1:2):0;
      const birth=i===0&&rank===1 ? 0 : Math.max(0,scene.growthTime(x,y)-10+(rn()-.5)*45);
      axis({x,y},heading,len,rank,seed,species,false,birth,rank===2&&rn()<.12,bloom);
    }
  }
  // Ferns colonize pockets that remain illuminated under the established climbers.
  // Their alternating pinnae produce a fine, continuous back plane of foliage.
  occupied=new Uint8Array(ow*oh);
  const fill=Math.ceil(W*H/(160*sizeFactor));
  for(let i=0;i<fill;i++){
    const seed=826031+Math.imul(i+1,85711),rn=random(seed);
    const x=W*halton(i+1,2)+(rn()-.5)*12,y=H*halton(i+1,3)+(rn()-.5)*10;
    const initial=y<lineHeight*1.3 ? 1.16 : 0;
    if(border(x,y)<.36 || cover[canopy(x,y)]>1.10+initial+.40*lightField(x,y))continue;
    const angle=-.69+.72*Math.sin(y*.012+x*.006)+.5*Math.cos(x*.023-y*.007)+(rn()-.5)*1.55+(rn()<.5?Math.PI:0);
    const length=(37+rn()*42)*sizeFactor;
    const origin={x:x-.45*length*Math.cos(angle),y:y-.45*length*Math.sin(angle)};
    axis(origin,angle,length,0,seed,rn()<.59?'pea':'bell',true,Math.max(0,scene.growthTime(origin.x,origin.y)-14+rn()*24),false,0);
  }
  return {bank,dist};
}

function stem(ctx,s,time) {
  if(time<=s.a)return;
  ctx.strokeStyle=s.color;ctx.lineWidth=s.width;ctx.globalAlpha=s.alpha;
  if(time>=s.b){ctx.stroke(s.path);return;}
  const points=s.points,p=points[0];
  ctx.beginPath();ctx.moveTo(p.x,p.y);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(time>=b.t){ctx.lineTo(b.x,b.y);continue;}
    const f=clamp((time-a.t)/Math.max(.001,b.t-a.t));
    ctx.lineTo(mix(a.x,b.x,f),mix(a.y,b.y,f));break;
  }
  ctx.stroke();
}

// Across the lower two strata the cool umbra crosses individual blades with a
// feathered edge. The uppermost leaves and the occasional flowering shoots cross it.
function canopyShadow(canvas,field,line,y0) {
  const sw=canvas.width,sh=canvas.height,ctx=canvas.getContext('2d'),mask=ctx.createImageData(sw,sh);
  for(let py=0;py<sh;py++) for(let px=0;px<sw;px++){
    const x=(px+.5)*pixel,y=y0+(py+.5)*pixel;
    const opening=ease(1-(y-line.height*.64)/(line.height*.72));
    const sun=.55+.23*Math.sin(.020*x+.031*y)+.15*Math.cos(.064*x-.011*y)+.09*Math.sin(y*.083);
    const radius=line.scale*(3.8+1.35*Math.sin(.029*x+.031*y)+1.1*opening);
    const depth=(1-ease((field.dist(x,y)-radius*.37)/(radius*1.05+.65)))*clamp(.44+.49*opening+.38*sun,0,.99);
    mask.data[4*(py*sw+px)+3]=Math.round(depth*255);
  }
  ctx.putImageData(mask,0,0);
}
export function paintLine(canvas,line,time) {
  const world=line.scene;
  if(!world || !line.width || !line.height)return;
  let field=scenes.get(world);
  if(!field){field=build(world,line.height,line.scale);scenes.set(world,field);}
  const tile=field.bank[line.index];
  if(!tile)return;
  const dpr=Math.min(3,globalThis.devicePixelRatio||1);
  const width=Math.round(line.width*dpr),height=Math.round(line.height*dpr);
  let state=surfaces.get(canvas);
  if(!state || state.tile!==tile || canvas.width!==width || canvas.height!==height){
    canvas.width=width;canvas.height=height;
    const front=canvas.getContext('2d');
    const buffer=canvas.ownerDocument.createElement('canvas'),y0=Math.floor(line.offsetY/pixel)*pixel-pixel*2;
    buffer.width=Math.ceil(line.width/pixel)+1;buffer.height=Math.ceil((line.offsetY+line.height-y0)/pixel)+2;
    const shadow=canvas.ownerDocument.createElement('canvas');shadow.width=buffer.width;shadow.height=buffer.height;
    canopyShadow(shadow,field,line,y0);
    state={tile,front,buffer,ink:buffer.getContext('2d'),shadow,y0,prev:null};
    surfaces.set(canvas,state);
  }
  const t=time<=tile.low ? -1 : Math.min(time,tile.high);
  if(state.prev===t)return;
  state.prev=t;
  const {front,buffer,ink,y0}=state;
  front.setTransform(1,0,0,1,0,0);front.clearRect(0,0,width,height);
  if(t<0)return;
  ink.setTransform(1,0,0,1,0,0);ink.clearRect(0,0,buffer.width,buffer.height);
  ink.lineCap='round';ink.lineJoin='round';ink.imageSmoothingEnabled=false;
  for(const [z,layer] of tile.layers.entries()){
    if(z===2){
      ink.setTransform(1,0,0,1,0,0);ink.globalAlpha=1;
      ink.globalCompositeOperation='destination-out';ink.drawImage(state.shadow,0,0);ink.globalCompositeOperation='source-over';
    }
    ink.setTransform(1/pixel,0,0,1/pixel,0,-y0/pixel);
    for(const s of layer.stems)stem(ink,s,t);
    for(const l of layer.leaves){
      if(t<=l.a)continue;
      ink.globalAlpha=l.alpha;
      const k=l.size/pixel;
      ink.setTransform(k,0,0,k,l.x/pixel,(l.y-y0)/pixel);
      drawOrgan(ink,l.form,t>=l.b?1:ease((t-l.a)/(l.b-l.a)),'dark');
    }
  }
  ink.globalAlpha=1;
  front.imageSmoothingEnabled=false;
  front.setTransform(width/line.width,0,0,height/line.height,0,0);
  front.drawImage(buffer,0,y0-line.offsetY,buffer.width*pixel,buffer.height*pixel);
}
