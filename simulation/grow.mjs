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
function cubic(anchors) {
  const points = [];
  for (let i=0;i<anchors.length-1;i++) {
    const a=anchors[Math.max(0,i-1)], b=anchors[i], c=anchors[i+1], d=anchors[Math.min(anchors.length-1,i+2)];
    const steps=Math.max(2,Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/2));
    for (let j=0;j<steps;j++) {
      const t=j/steps, t2=t*t, t3=t2*t;
      points.push([0,1].map(k=>(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t2+(-a[k]+3*b[k]-3*c[k]+d[k])*t3)*.5));
    }
  }
  points.push(anchors.at(-1));
  return along(points);
}
// Coordinates describe the trellis supports, not the silhouettes of the individual stems.
const supports={
 frame:{
 ivy:[
 [[70,402],[46,317],[65,249],[31,183],[54,118],[88,60],[164,55],[228,28],[306,52],[382,42],[448,47],[501,70]],
 [[70,402],[130,373],[201,396],[274,389],[349,407],[427,392],[503,401],[566,384],[629,367]],
 [[812,386],[851,333],[837,270],[865,206],[843,137],[862,75],[817,44],[739,55],[658,32],[581,57]],
 [[812,386],[745,393],[689,380],[626,397],[588,395]]],
 pea:[
 [[58,389],[81,327],[43,262],[63,211],[46,154],[83,111],[75,64],[135,49],[190,73],[241,45],[305,56],[368,37],[441,55]],
 [[58,389],[135,374],[196,400],[269,377],[337,399],[389,382]],
 [[836,397],[806,342],[851,277],[823,218],[856,155],[824,104],[836,67],[778,45],[715,77],[655,55],[597,72]],
 [[836,397],[748,376],[680,393],[613,378],[556,397],[499,381]]],
 bell:[
 [[65,387],[57,314],[72,253],[44,188],[77,118],[63,76],[132,48],[201,65],[260,46],[332,55],[400,72],[470,57],[549,72]],
 [[65,387],[144,391],[213,373],[264,391],[323,386],[378,398]],
 [[836,383],[856,305],[833,230],[857,159],[828,93],[779,62],[707,50],[648,66],[591,48]],
 [[836,383],[768,390],[718,376],[676,391],[613,376],[565,392],[506,382]]]
 },
 text:{
 ivy:[
 [[101,326],[105,266],[137,201],[126,150],[195,102],[276,88],[336,101],[400,81],[465,77]],
 [[101,326],[167,332],[247,354],[315,346],[365,358]],
 [[805,116],[790,166],[815,209],[790,269],[738,314],[661,325],[598,348],[546,337],[481,350]],
 [[805,116],[751,123],[690,97],[629,94]]],
 pea:[
 [[89,307],[114,262],[101,217],[147,184],[139,140],[205,125],[258,99],[321,113],[365,92]],
 [[89,307],[159,333],[221,324],[286,354],[356,342]],
 [[801,136],[771,172],[793,213],[759,249],[750,289],[680,299],[622,341],[568,325],[501,352]],
 [[801,136],[751,117],[689,128],[634,99],[582,112]]],
 bell:[
 [[93,306],[143,267],[120,217],[165,155],[214,121],[274,128],[339,94],[399,104],[453,88]],
 [[93,306],[163,317],[219,342],[277,331],[343,352]],
 [[807,136],[795,201],[779,243],[725,293],[653,308],[597,332],[546,323],[489,348]],
 [[807,136],[743,130],[698,105],[642,109],[581,91]]]
 },
 sprig:{
 ivy:[[[22,118],[62,93],[79,73],[105,65],[123,40],[159,23]],[[45,103],[75,109],[108,99],[141,105]]],
 pea:[[[26,119],[55,88],[80,88],[92,58],[119,43],[147,25]],[[55,90],[85,105],[119,90],[150,90]]],
 bell:[[[24,117],[56,89],[82,84],[103,58],[128,45],[158,32]],[[55,90],[83,102],[112,84],[139,81]]]
 }
};
function grow(species,layout,seed) {
 const rand=randomSequence(seed), between=(a,b)=>lerp(a,b,rand()), sign=()=>rand()<.5?-1:1;
 const width=layout==='sprig'?180:900, height=layout==='sprig'?145:440, sprig=layout==='sprig';
 const stems=[];
 let organs=[];
 const phases=Array.from({length:6},()=>rand()*TAU);
 const wind=(x,y)=>Math.sin(x*.021+y*.019+phases[0])+Math.sin(x*.044-y*.016+phases[1])*.55;
 const addStem=(line,w,start,end,depth,type=0)=>{
   if (line.len<.1) return;
   stems.push({line,w,start,end,depth,type});
 };
 // Grow a shoot through the capture radius of a chain of support points. The
 // tip integrates heading, circumnutation and support attraction in 0.7-unit increments.
 function leader(anchors) {
   const rail=cubic(anchors), p0=sample(rail,0), path=[[p0[0],p0[1]]];
   let x=p0[0],y=p0[1],theta=p0[2], phase=rand()*TAU;
   const freq=between(.058,.12), amplitude=between(.24,.58)*(species==='ivy'?.68:1);
   for(let s=.70;s<rail.len;s+=.70){
     const ahead=sample(rail,(s+6)/rail.len);
     const wanted=Math.atan2(ahead[1]-y,ahead[0]-x)+amplitude*Math.sin(s*freq+phase)+.075*wind(x,y);
     const turn=Math.atan2(Math.sin(wanted-theta),Math.cos(wanted-theta));
     theta+=clamp(turn,-.18,.18)*.17;
     x+=.70*Math.cos(theta); y+=.70*Math.sin(theta);
     path.push([x,y]);
   }
   return along(path);
 }
 function bend(x,y,theta,length,curl,gravity,margin=11) {
   const path=[[x,y]], noise=rand()*TAU;
   for(let d=.8;d<=length;d+=.8) {
     let dx=Math.cos(theta),dy=Math.sin(theta);
     let fx=dx, fy=dy+gravity*.023;
     if(x<margin) fx+=(margin-x)*.018;
     if(x>width-margin) fx-=(x-width+margin)*.018;
     if(y<margin) fy+=(margin-y)*.018;
     if(y>height-margin) fy-=(y-height+margin)*.018;
     const target=Math.atan2(fy,fx);
     theta+=Math.atan2(Math.sin(target-theta),Math.cos(target-theta))*.4+.8*curl/length+.0045*Math.sin(d*.06+noise);
     x+=Math.cos(theta)*.8; y+=Math.sin(theta)*.8; path.push([x,y]);
   }
   return along(path);
 }
 function note(kind,x,y,angle,size,ratio,birth,depth) {
   const tipx=x+Math.cos(angle)*size,tipy=y+Math.sin(angle)*size;
   if (tipx<2||tipx>width-2||tipy<2||tipy>height-2) size*=.73;
   organs.push({kind,x,y,angle,length:size,width:ratio*size,birth,depth,seed:Math.floor(rand()*2147483647)});
 }
 function stalk(x,y,theta,length,curl,start,depth,weight=1.05) {
   const l=bend(x,y,theta,length,curl,.27,9);
   addStem(l,weight,start,start+.026,depth,1);
   return sample(l,1);
 }
 function spiral(x,y,theta,reach,curl,when,depth) {
   const chirality=sign(), coilRadius=reach*.235, sweep=between(4.7,8.3), total=reach*.5+coilRadius*sweep*.60;
   const path=[[x,y]];
   for(let d=0;d<total;d+=.55) {
     const k=clamp((d-reach*.41)/(total-reach*.41),0,1);
     theta+=chirality*(.55/coilRadius)*k*(1+1.6*k)+curl*.55/total;
     x+=.55*Math.cos(theta);y+=.55*Math.sin(theta); path.push([x,y]);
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
     const frac=branchDistance/main.len,[x,y,t]=sample(main,frac);
     const d=depth+between(-3.1,2.8),birth=lerp(start,end,frac)+between(.015,.1);
     let ang=t+side*between(.57,1.24);
     // A lateral seeking light bends along the border instead of entering the text reserve.
     let len=(sprig?between(26,40):between(46,101))*(1.10-.25*frac);
     let turn=between(-.52,.52)-side*between(.24,.85);
     if(species==='bell' && y<height*.40 && rand()<.55) {ang=Math.atan2(Math.max(.35,Math.sin(ang)),Math.cos(ang));turn=Math.cos(ang)*between(.22,1.15);len*=.96;}
     const shoot=bend(x,y,ang,len,turn,species==='bell'?.8:.23,sprig?16:27);
     const finish=Math.min(.94,birth+len/(sprig?330:520)+.035);
     addStem(shoot,diam*.57,birth,finish,d,0); dress(shoot,1,birth,finish,d);
     if(species==='pea') {const [tx,ty,ta]=sample(shoot,1); spiral(tx,ty,ta,sprig?17:between(18,30),side*.66,finish-.025,d);}
     if(!sprig&&index%3===1) {
       const r=between(.37,.7),[sx,sy,st]=sample(shoot,r);
       const b=lerp(birth,finish,r)+.035;
       const twig=bend(sx,sy,st-side*.93,len*between(.32,.60),between(-.75,.75),.29,21);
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
     const stem=leader([p.pts[idx],...waypoints]);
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
     const canopy=fork(first,[47,234],[[76,217],[89,180],[88,147],[104,120],[92,89],[132,68],[172,82],[218,56],[258,65],[303,51]],.82,1.8,1.26,.70);
     fork(canopy,[134,68],[[146,83],[139,105],[153,121],[152,144],[165,155],[159,173]],.91,8.2,1.30,.60,true);
     fork(canopy,[217,56],[[242,68],[251,87],[269,98],[277,119],[274,140],[285,155],[281,174]],.96,6.7,1.09,1.05,true);
   } else if(species==='bell'){
     const canopy=fork(first,[48,191],[[69,156],[105,130],[118,87],[152,70],[185,86],[223,71]],.83,2.2,1.25,.74);
     fork(canopy,[151,70],[[162,87],[167,106],[154,125],[164,145],[160,162]],.96,7.6,1.39,.68,true);
   } else {
     const canopy=fork(first,[62,216],[[91,196],[108,164],[98,136],[130,103],[159,98],[191,73]],.79,2.7,1.20,.76);
     fork(canopy,[131,105],[[148,116],[157,130],[159,145],[174,152]],.93,7.3,1.20,.70,true);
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
