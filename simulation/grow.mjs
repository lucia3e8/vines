// Generate the finite trellis and cutting specimens. Run with node simulation/grow.mjs.
import {spaceOrgans} from '../dist/spacing.js';
import {writeFileSync} from 'node:fs';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const lerp = (a, b, k) => a + (b - a) * k;
function randomSequence(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6d2b79f5 | 0;
    let v = Math.imul(seed ^ seed >>> 15, 1 | seed);
    v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v;
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}
function along(pts) {
  const distances = [0];
  for (let i=1; i<pts.length; i++) distances.push(distances.at(-1)+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  return {pts, distances, len: distances.at(-1)};
}
function sample(line, t) {
  const d=clamp(t,0,1)*line.len;
  let lo=0, hi=line.distances.length-1;
  while (lo+1<hi) {const m=(lo+hi)>>1; if (line.distances[m]<=d) lo=m; else hi=m;}
  const a=line.pts[lo], b=line.pts[hi], f=(d-line.distances[lo])/(line.distances[hi]-line.distances[lo]||1);
  return [lerp(a[0],b[0],f),lerp(a[1],b[1],f),Math.atan2(b[1]-a[1],b[0]-a[0])];
}
// Clamped cubic B-splines give the trellis continuous tangent and curvature.
// A few widely spaced controls describe each gesture; the stem grows along it.
function guideCurve(controls) {
  const first=controls[0], last=controls.at(-1);
  const knots=[first,first,...controls,last,last], points=[];
  for(let i=0;i<knots.length-3;i++) {
    const [a,b,c,d]=knots.slice(i,i+4);
    const steps=Math.max(4,Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/1.3));
    for(let j=0;j<steps;j++) {
      const t=j/steps, t2=t*t, t3=t2*t;
      const weights=[(1-t)**3, 3*t3-6*t2+4, -3*t3+3*t2+3*t+1, t3];
      points.push([0,1].map(k=>(weights[0]*a[k]+weights[1]*b[k]+weights[2]*c[k]+weights[3]*d[k])/6));
    }
  }
  points.push(last);
  return along(points);
}

// At each frame root the two outgoing controls point in opposite directions.
// That makes the bottom and side read as one stroke while both shoots grow.
const supports={
 frame:{
   ivy:[
     [[76,375],[39,339],[39,252],[65,162],[53,95],[97,51],[211,30],[328,61],[434,39],[502,55]],
     [[76,375],[110,408],[222,410],[368,375],[487,405],[619,379]],
     [[816,380],[854,348],[871,251],[836,161],[854,96],[816,50],[696,37],[588,61]],
     [[816,380],[778,412],[692,395],[627,379],[575,388]]],
   pea:[
     [[70,374],[39,340],[31,266],[77,178],[53,111],[91,65],[168,37],[275,75],[376,54],[446,42]],
     [[70,374],[101,408],[219,397],[312,372],[396,388]],
     [[822,375],[857,340],[871,264],[824,161],[852,100],[802,47],[690,36],[597,69]],
     [[822,375],[787,410],[674,390],[583,371],[501,393]]],
   bell:[
     [[73,374],[42,341],[44,265],[72,175],[48,108],[97,57],[202,33],[334,66],[444,41],[543,64]],
     [[73,374],[104,407],[202,407],[293,378],[380,393]],
     [[818,380],[855,345],[864,255],[834,158],[849,102],[806,57],[706,35],[597,66]],
     [[818,380],[781,415],[693,389],[592,375],[507,398]]]
 },
 text:{
   ivy:[
     [[116,302],[91,263],[125,193],[172,128],[251,84],[356,96],[461,75]],
     [[116,302],[141,341],[235,362],[310,340],[369,353]],
     [[789,135],[816,170],[800,234],[758,299],[671,343],[564,321],[484,350]],
     [[789,135],[762,100],[687,86],[624,102]]],
   pea:[
     [[117,295],[96,257],[134,194],[163,138],[237,97],[304,117],[367,90]],
     [[117,295],[138,333],[233,355],[304,337],[357,346]],
     [[776,146],[805,175],[801,232],[751,293],[674,322],[591,315],[506,355]],
     [[776,146],[747,117],[676,108],[629,124],[581,110]]],
   bell:[
     [[118,292],[94,259],[134,201],[169,153],[227,115],[314,123],[387,91],[453,93]],
     [[118,292],[142,325],[222,352],[286,334],[346,354]],
     [[785,149],[810,185],[783,252],[729,305],[643,341],[558,322],[496,350]],
     [[785,149],[760,113],[674,92],[585,103]]]
 },
 sprig:{
   ivy:[[[22,118],[49,102],[84,66],[121,59],[156,23]]],
   pea:[[[26,119],[48,91],[88,80],[110,50],[147,25]]],
   bell:[[[24,117],[58,97],[92,81],[111,53],[158,32]]]
 }
};
function grow(species,layout,seed) {
 const rand=randomSequence(seed), between=(a,b)=>lerp(a,b,rand()), sign=()=>rand()<.5?-1:1;
 const width=layout==='sprig'?180:900, height=layout==='sprig'?145:440, sprig=layout==='sprig';
 const stems=[];
 let organs=[];
 const phases=Array.from({length:6},()=>rand()*TAU);
 const addStem=(line,w,start,end,depth,type=0)=>{
   if (line.len<.1) return;
   stems.push({line,w,start,end,depth,type});
 };
 function leader(controls) {
   const rail=guideCurve(controls), path=[];
   const phase=rand()*TAU, wave=between(178,245);
   const amplitude=(species==='ivy'?2.4:3.5)*Math.min(1,rail.len/210);
   const steps=Math.ceil(rail.len/.7);
   for(let i=0;i<=steps;i++) {
     const t=i/steps, [x,y,heading]=sample(rail,t);
     const offset=amplitude*Math.sin(Math.PI*t)**2*Math.sin(TAU*t*rail.len/wave+phase);
     path.push([x-Math.sin(heading)*offset,y+Math.cos(heading)*offset]);
   }
   return along(path);
 }
 // A lateral borrows its parent's forward trajectory, then fans out to one
 // side of it. Scale the entire arc to available room before growing its tip.
 function lateral(parent,at,length,side,spread) {
   const count=Math.ceil(length/.8), samples=[];
   let clearance=1;
   for(let i=0;i<=count;i++) {
     const t=i/count, distance=at+length*t;
     const [x,y,angle]=sample(parent,distance/parent.len);
     const extension=Math.max(0,distance-parent.len);
     const cx=x+Math.cos(angle)*extension, cy=y+Math.sin(angle)*extension;
     const offset=side*spread*(.25*t+.75*Math.sin(1.72*t));
     const dx=-Math.sin(angle)*offset, dy=Math.cos(angle)*offset;
     for(const [pos,delta,span] of [[cx,dx,width],[cy,dy,height]]) {
       if(Math.abs(delta)>.001) clearance=Math.min(clearance,((delta>0?span-10:10)-pos)/delta);
     }
     samples.push([cx,cy,dx,dy]);
   }
   const fraction=clamp(clearance,0,1);
   return along(samples.map(([x,y,dx,dy])=>[x+fraction*dx,y+fraction*dy]));
 }
 // Short petioles and flower stalks each describe a single sustained bend.
 function bend(x,y,theta,length,curl,gravity) {
   const path=[[x,y]], count=Math.max(2,Math.ceil(length/.8)), step=length/count;
   const turn=clamp(curl+.26*gravity*Math.cos(theta),-1.12,1.12);
   for(let i=0;i<count;i++) {
     const t=(i+.5)/count, angle=theta+turn*t*(2-t);
     x+=Math.cos(angle)*step; y+=Math.sin(angle)*step; path.push([x,y]);
   }
   return along(path);
 }
 function note(kind,x,y,angle,size,ratio,birth,depth) {
   const tipx=x+Math.cos(angle)*size,tipy=y+Math.sin(angle)*size;
   if (tipx<2||tipx>width-2||tipy<2||tipy>height-2) size*=.73;
   organs.push({kind,x,y,angle,length:size,width:ratio*size,birth,depth,seed:Math.floor(rand()*2147483647)});
 }
 function stalk(x,y,theta,length,curl,start,depth,weight=1.05) {
   const l=bend(x,y,theta,length,curl,.27);
   addStem(l,weight,start,start+.026,depth,1);
   return sample(l,1);
 }
 function spiral(x,y,theta,reach,curl,when,depth) {
   const turn=sign()*between(1.55,2.35)+curl*.20, length=reach*1.18;
   const path=[[x,y]], count=Math.ceil(length/.55), step=length/count;
   for(let i=0;i<count;i++) {
     const t=(i+.5)/count, angle=theta+turn*t*t*(2-t);
     x+=step*Math.cos(angle); y+=step*Math.sin(angle); path.push([x,y]);
   }
   addStem(along(path),between(.85,1.25),when,when+.085,depth,2);
 }
 function leaflet(x,y,theta,size,when,depth) {
   const [tx,ty,tt]=stalk(x,y,theta,size*between(.22,.49),between(-.20,.20),when,depth);
   note(0,tx,ty,tt+between(-.26,.26),size, species==='ivy'?between(.78,1.05):between(.54,.83),when+.014,depth);
 }
 function placeCluster(x,y,theta,side,size,when,depth,flowers) {
    if(species==='ivy') {leaflet(x,y,theta,size,when,depth); return;}
    if(species==='pea') {
      const rach=bend(x,y,theta,size*between(1.42,1.88),between(-.36,.36),-.08);
      addStem(rach,1.05,when,when+.043,depth,1);
      for(const u of [.27,.76]) {
        const [rx,ry,rt]=sample(rach,u);
        for(const s of [-1,1]){
          const leafAngle=rt+s*between(.61,1.27);
          const [lx,ly] = stalk(rx,ry,leafAngle,size*.29,0,when+.031*u,depth);
          note(0,lx,ly,leafAngle,size*(1.05-.57*u)*between(.77,1.05),between(.46,.67),when+.031*u+.02,depth+between(-1,1));
        }
      }
      const [rx,ry,rt]=sample(rach,1);
      if(rand()<.53) spiral(rx,ry,rt,size*.63,side*.42,when+.03,depth);
      if(flowers) {
        const [px,py,pt]=stalk(x,y,theta-.4*side,size*between(1.08,1.74),side*between(.3,.9),when,depth+.7,1.22);
        note(1,px,py,pt+side*.15,size*between(.76,1.14),between(.79,.99),when+between(.07,.16),depth+1.5);
        if(rand()<.55) {
          const [bx,by,bt]=stalk(px,py,pt-side*.87,size*.37,-side*.23,when+.06,depth+.7);
          note(2,bx,by,bt,size*.47,.64,when+.12,depth+.9);
        }
      }
      return;
    }
    leaflet(x,y,theta,size,when,depth);
    if(flowers) {
      // Hanging racemes curve under the increasing weight of the floral buds.
      let mid=theta; if(Math.sin(mid)<0) mid+=side*.86;
      const rach=bend(x,y,mid,size*between(1.0,1.60),.42*Math.cos(mid),2.7);
      addStem(rach,1.32,when,when+.075,depth,1);
      const count=rand()<.61?3:2;
      for(let k=0;k<count;k++){
        const u=lerp(.40,1,k/(count-1)),[rx,ry,rt]=sample(rach,u);
        const a=1.57+(k%2?-1:1)*between(.44,1.03);
        const [px,py]=stalk(rx,ry,a,size*between(.36,.60),.43*Math.cos(a),when+.045*u,depth+.3);
        note(k===count-1&&rand()<.29?2:1,px,py,1.57+between(-.48,.48),size*between(.64,1.01)*(1.09-u*.23),between(.70,1.0),when+.08+.05*u,depth+1);
      }
    }
 }
 function dress(line,order,start,end,depth,scale=1,spacing=1,pendant=false) {
   let idx=0,side=sign(),node=between(.44,.86)*(order===0?37:22)*spacing;
   const base=species==='ivy'?31:species==='pea'?19.7:23;
   while(node<line.len-3) {
     const pos=node/line.len,[x,y,t]=sample(line,pos),phase=phases[3]+node*.029;
     const maturity=.86+.24*Math.sin(Math.PI*pos)-.20*pos;
     const size=base*between(.75,1.21)*maturity*(order===0?1.02:order===1?.91:.73)*scale*(sprig ? 1.35 : 1)*(pendant ? 1.28-.83*pos : 1);
     const theta=t+side*between(.72,1.57)+Math.sin(phase)*.15;
     const birth=lerp(start,end,pos);
     const flowerChance = sprig ? .54 : order===0 ? .15 : .25;
     placeCluster(x,y,theta,side,size,birth,depth+between(-1,1),rand()<flowerChance);
     if(species==='ivy'&&rand()<.12) {
       const [bx,by,bt]=stalk(x,y,t-side*.8,size*.34,0,birth,depth);
       note(2,bx,by,bt,size*.26,.52,birth+.045,depth);
     }
     side*=-1;
     idx++;
     node+=1.20*spacing*(order===0?between(24,42):between(15,24))*(species==='pea'?1.23:1)*(.93+.15*Math.sin(idx*.75+phases[5]));
   }
 }
 const rails=supports[layout][species],leaders=[];
 rails.forEach((anchors,i)=>{
   const start=(i===0?0:i===1?.055:i===2?.09:.135), end= (sprig?.73:.79) + between(-.06,.025);
   const main=leader(anchors),depth=between(3,7),diam=sprig?2.35:species==='ivy'?3.8:2.95;
   leaders.push({line:main,start,end});
   addStem(main,diam,start,end,depth,0);
   dress(main,0,start,end,depth,1,layout==='frame'&&i===2 ? 1.22 : 1);
   let branchDistance = sprig?between(28,42):between(22,52), side=sign(), index=0;
   while(branchDistance<main.len-18) {
     const frac=branchDistance/main.len;
     const d=depth+between(-3.1,2.8),birth=lerp(start,end,frac)+between(.015,.1);
     const len=(sprig?between(35,49):between(54,103))*(1.09-.22*frac);
     const shoot=lateral(main,branchDistance,len,side,len*between(.28,.47));
     const finish=Math.min(.94,birth+len/(sprig?330:520)+.035);
     addStem(shoot,diam*.57,birth,finish,d,0); dress(shoot,1,birth,finish,d);
     if(species==='pea') {const [tx,ty,ta]=sample(shoot,1); spiral(tx,ty,ta,sprig?17:between(18,30),side*.66,finish-.025,d);}
     if(!sprig&&index%3===1) {
       const r=between(.37,.7);
       const b=lerp(birth,finish,r)+.035;
       const twig=lateral(shoot,r*shoot.len,len*between(.36,.53),-side,len*.16);
       addStem(twig,diam*.38,b,b+.115,d-.5,0);dress(twig,2,b,b+.115,d-.5);
     }
     index++; side*=-1;
     branchDistance+=sprig?between(47,72):between(80,122);
   }
 });
 if(layout==='frame') {
   // Axillary shoots originate on the solved parent in continuous time. A
   // sheltered secondary leader and a hanging curtain concentrate mass in one
   // shoulder, while two exposed apices across the gap stay comparatively bare.
   function fork(parent, near, waypoints, tEnd, depth, fullness, spacing, pendant=false) {
     const p=parent.line;
     let idx=0,closest=Infinity;
     for(let i=0;i<p.pts.length;i++) {
       const dist=(p.pts[i][0]-near[0])**2+(p.pts[i][1]-near[1])**2;
       if(dist<closest){closest=dist;idx=i;}
     }
     const u=p.distances[idx]/p.len, birth=lerp(parent.start,parent.end,u)+.018;
     const [x,y,tangent]=sample(p,u);
     const lead=Math.min(24,Math.hypot(waypoints[0][0]-x,waypoints[0][1]-y)*.55);
     const stem=leader([[x,y],[x+lead*Math.cos(tangent),y+lead*Math.sin(tangent)],...waypoints]);
     addStem(stem,pendant?1.95:3.05,birth,tEnd,depth,0);
     dress(stem,pendant?1:0,birth,tEnd,depth,fullness,spacing,pendant);
     if(pendant && species==='ivy'){
       const [tx,ty,ta]=sample(stem,1);
       note(0,tx,ty,ta+.54,9,.68,tEnd+.012,depth+.25);
       note(2,tx,ty,ta-.33,6,.5,tEnd+.034,depth+.2);
     }
     return {line:stem,start:birth,end:tEnd};
   }
   const first=leaders[0];
   if(species==='ivy'){
     const canopy=fork(first,[48,234],[[80,179],[87,117],[121,80],[188,83],[242,58],[303,54]],.82,1.8,1.26,.70);
     fork(canopy,[130,85],[[165,93],[183,120],[180,146],[197,171]],.91,8.2,1.30,.60,true);
     fork(canopy,[217,72],[[250,76],[274,99],[282,135],[304,159]],.96,6.7,1.09,1.05,true);
   } else if(species==='bell'){
     const canopy=fork(first,[54,201],[[82,153],[110,106],[144,76],[190,80],[227,68]],.83,2.2,1.25,.74);
     fork(canopy,[143,83],[[171,95],[185,119],[183,149],[194,162]],.96,7.6,1.39,.68,true);
   } else {
     const canopy=fork(first,[56,214],[[85,172],[101,127],[142,99],[171,87],[204,74]],.79,2.7,1.20,.76);
     fork(canopy,[127,107],[[154,111],[170,133],[175,153]],.93,7.3,1.20,.70,true);
   }
 }
 // Retain the connection between each terminal stalk and its blade so a
 // dormant node cannot leave an empty petiole in a narrow composition.
 const pointKey = (x,y) => x.toFixed(4) + ',' + y.toFixed(4);
 const attached = new Map(organs.map(o => [pointKey(o.x,o.y),o.seed]));
 const starts = new Set(stems.map(s => pointKey(...s.line.pts[0])));
 for (const stem of stems) {
   if (stem.type !== 1) continue;
   const end = pointKey(...stem.line.pts.at(-1));
   if (!starts.has(end)) stem.terminal = attached.get(end);
 }
 const kinds = ['leaf','flower','bud'];
 const drafts = organs.map(o => ({...o, species, kind:kinds[o.kind]}));
 organs = spaceOrgans(drafts,{width,height,gap:sprig ? 2.8 : 4.2})
   .map(o => ({...o, kind:kinds.indexOf(o.kind)}));
 const living = new Set(organs.map(o => o.seed));
 const bearingStems = stems.filter(s => s.terminal === undefined || living.has(s.terminal));
 // Volumetric sky visibility. Each organ deposits an inclined, depth-separated
 // ellipsoid of foliage. Integrate extinction toward a stratified sky dome and
 // an extended directional light, starting beyond the organ's own surface.
 const cell=3.4, nx=Math.ceil(width/cell)+6,ny=Math.ceil(height/cell)+6,nz=27;
 const field=new Float32Array(nx*ny*nz);
 const lattice=(x,y,z)=>x+nx*(y+ny*z);
 for(const o of organs){
   const cu=Math.cos(o.angle),su=Math.sin(o.angle),cx=(o.x+o.length*.49*cu)/cell+3,cy=(o.y+o.length*.49*su)/cell+3,cz=6+o.depth*.55;
   const a=o.length*.49/cell+.35,b=o.width*.47/cell+.35,e=1.2+Math.abs(Math.sin(o.angle*2))*.85;
   const rad=Math.ceil(Math.max(a,b));
   for(let z=Math.max(0,Math.floor(cz-e));z<=Math.min(nz-1,cz+e);z++)
    for(let y=Math.max(0,Math.floor(cy-rad));y<=Math.min(ny-1,cy+rad);y++)
     for(let x=Math.max(0,Math.floor(cx-rad));x<=Math.min(nx-1,cx+rad);x++){
       const dx=x-cx,dy=y-cy, u=dx*cu+dy*su,v=-dx*su+dy*cu;
       const thick=1-(u*u/(a*a)+v*v/(b*b)+(z-cz)**2/(e*e));
       if(thick>0) field[lattice(x,y,z)]+=.66*Math.sqrt(thick);
     }
 }
 const rays=768, dirs=[];
 for(let i=0;i<rays;i++){const z=(i+.5)/rays,phi=i*2.399963229728653, r=Math.sqrt(1-z*z); dirs.push([r*Math.cos(phi),r*Math.sin(phi),z]);}
 let integrations=0;
 for(const o of organs){
   const cx=(o.x+o.length*.49*Math.cos(o.angle))/cell+3,cy=(o.y+o.length*.49*Math.sin(o.angle))/cell+3,cz=8.1+o.depth*.55;
   let energy=0,norm=0;
   for(const [dx,dy,dz] of dirs){
     const weight=.16+dz*.4+Math.pow(Math.max(0,-.47*dx-.66*dy+.58*dz),8)*3.2;
     let tau=0;
     for(let step=1;step<72;step+=1.07){
        const x=Math.round(cx+dx*step),y=Math.round(cy+dy*step),z=Math.round(cz+dz*step);
        if(z>=nz || x<0||y<0||x>=nx||y>=ny||tau>6) break;
        tau+=field[lattice(x,y,z)]*.61;integrations++;
     }
     energy+=Math.exp(-tau)*weight; norm+=weight;
   }
   const normal=.60+.24*Math.cos(o.angle+2.22)+.12*Math.sin(o.seed);
   o.light=clamp((energy/norm-.63)*1.48+.37*normal+.088*(o.depth-5),.04,.99);
 }
 // Keep complete leaf margins and thin terminal shoots inside transparent export bounds.
 let left=0, right=width, top=0, bottom=height;
 function include(x,y) {
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 for(const {line} of bearingStems) for(const [x,y] of line.pts) include(x,y);
 for(const o of organs) {
   const cos=Math.cos(o.angle),sin=Math.sin(o.angle);
   for(const [u,v] of [[-.18,-.26],[-.18,.26],[.28,-.63],[.28,.63],[.8,-.38],[.8,.38],[1.1,0]]) {
     include(o.x+cos*u*o.length-sin*v*o.width,o.y+sin*u*o.length+cos*v*o.width);
   }
 }
 const rim=sprig?2.5:5, fit=Math.min((width-2*rim)/(right-left),(height-2*rim)/(bottom-top));
 const dx=(width-fit*(right+left))/2,dy=(height-fit*(bottom+top))/2;
 const q=(n,k=100)=>Math.round(k*n)/k;
 const outStems=bearingStems.map(({line,w,start,end,depth,type,terminal})=>{
   const n=Math.max(2,Math.ceil(line.len/(type===2?1.8:3.8))+1);
   const pts=[]; for(let i=0;i<n;i++){const [x,y]=sample(line,i/(n-1));pts.push(Math.round((x*fit+dx)*8),Math.round((y*fit+dy)*8));}
   const path = [q(w*fit),q(start,1000),q(end,1000),q(depth),type,pts];
   if (terminal !== undefined) path.push(terminal);
   return path;
 });
 const outOrgans=organs.map(o=>[o.kind,q(o.x*fit+dx,8),q(o.y*fit+dy,8),q(o.angle,1000),q(o.length*fit,10),q(o.width*fit,10),q(o.birth,1000),q(o.depth),o.seed,q(o.light)]);
 return {specimen:[width,height,outStems,outOrgans],integrations};
}
if(!isMainThread){
 const {species,layout,seed}=workerData;
 parentPort.postMessage(grow(species,layout,seed));
} else {
 const sets={}, tasks=[];
 for(const [i,species] of ['ivy','pea','bell'].entries()) {
   sets[species]={};
   for(const [j,layout] of ['frame','text','sprig'].entries()) {
      const p=new Promise((resolve,reject)=>{
        const w=new Worker(new URL(import.meta.url),{workerData:{species,layout,seed:146721+i*8209+j*831}});
        w.once('message',({specimen,integrations})=>{sets[species][layout]=specimen; console.log(species,layout,specimen[2].length,'stems',specimen[3].length,'organs',integrations.toLocaleString(),'voxel samples'); resolve();});
        w.once('error',reject);
      }); tasks.push(p);
   }
 }
 await Promise.all(tasks);
 // Stable property order keeps unchanged specimens byte-identical across worker schedules.
 const ordered={};
 for(const s of ['ivy','pea','bell']) ordered[s]=Object.fromEntries(['frame','text','sprig'].map(l=>[l,sets[s][l]]));
 writeFileSync(new URL('../dist/specimens.js',import.meta.url),'// Generated by simulation/grow.mjs\nexport default '+JSON.stringify(ordered)+';\n');
}
