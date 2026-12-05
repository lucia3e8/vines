import {drawOrgan} from './organs.js';
import {spaceOrgans} from './spacing.js';

const clamp = n => Math.max(0,Math.min(1,n));
const mix = (a,b,u) => a+(b-a)*u;
const ease = u => {u=clamp(u);return u*u*(3-2*u);};

function random(seed) {
  return () => {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Each shoot has a continuous centreline and a clock measured in arc length.
// Side shoots inherit their parent's position, tangent and age at the node.
function sampleStem(count, pointAt, born, span) {
  const points = [];
  let length = 0;
  for (let i=0;i<=count;i++) {
    const p = pointAt(i/count);
    if (i) length += Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y);
    points.push({...p,d:length});
  }
  for (let i=0;i<points.length;i++) {
    const p=points[i], a=points[Math.max(0,i-1)], b=points[Math.min(count,i+1)];
    p.angle=Math.atan2(b.y-a.y,b.x-a.x);
    p.time=born+span*p.d/Math.max(length,.001);
  }
  return points;
}

function spline(a,b,c,d,u) {
  return .5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u);
}

// Several rooted plants share the page. A hanging vine grows into the space
// left between the ascending shoots. Coordinates scale with the garden.
const plants = [
  {species:'ivy',seed:22,born:0,span:1490, points:[
    [-.02,.99],[.10,.84],[.32,.69],[.27,.52],[.14,.39],[.20,.23],[.38,.12],[.46,.035]]},
  {species:'bell',seed:171,born:35,span:1230, points:[
    [1.015,.025],[.85,.105],[.80,.24],[.57,.32],[.54,.44],[.67,.54],[.63,.64]]},
  {species:'pea',seed:3061,born:80,span:1580, points:[
    [.76,1.01],[.66,.87],[.72,.75],[.89,.64],[.92,.47],[.79,.39],[.78,.31]]},
  {species:'pea',seed:604,born:205,span:1140, points:[
    [-.01,.27],[.11,.21],[.14,.12],[.30,.065],[.40,-.02]]},
  {species:'ivy',seed:853,born:320,span:1110, points:[
    [.26,1.015],[.42,.90],[.42,.78],[.53,.69],[.50,.56]]}
];

export function createGarden(canvas,width,height) {
  const scale=Math.max(.78,Math.min(1.5,width/385,height/610));
  const W=width/scale,H=height/scale;
  const roots=[], candidates=[];
  function decorate(stem,rng,depth,flowering) {
    const pts=stem.points;
    const primary=depth===0;
    let side=rng()<.5?-1:1;
    let nextLeaf=primary?7:5, nextBranch=38+rng()*25, nextBloom=.53+rng()*.17;
    const total=pts.at(-1).d;
    for(const p of pts) {
      const u=p.d/total;
      if(primary && p.d>=nextBranch && u<.92) {
        const direction=(stem.forks++%2?1:-1);
        const a=p.angle+direction*(.62+.36*rng());
        const reach=(52+rng()*62)*(.78+.22*Math.sin(u*Math.PI));
        const bend=direction*(.46+rng()*.52);
        const end=p.time+Math.min(205,reach*1.65);
        const start=p.time+8;
        let x=p.x,y=p.y;
        const steps=Math.ceil(reach/2.4);
        const shoot=sampleStem(steps,t=>{
          if(t){const theta=a+bend*Math.sin(t*Math.PI*.78)-direction*.27*t*t;
            x+=Math.cos(theta)*reach/steps;y+=Math.sin(theta)*reach/steps;}
          return {x,y};
        },start,end-start);
        const branch={points:shoot,species:stem.species,thickness:1.6,depth:1};
        roots.push(branch);
        decorate(branch,rng,1,stem.species!=='ivy' && rng()<.45);
        nextBranch+=60+rng()*35;
      }
      if(p.d<nextLeaf || u>.986) continue;
      const atTip=(1-.52*ease((u-.67)/.33));
      const bloom=flowering && u>=nextBloom;
      const species=stem.species;
      const length=bloom?12+rng()*6:(primary?21:15)*(.74+.49*rng())*atTip*(species==='pea'?.85:1);
      const lean=.80+rng()*.59;
      const angle=bloom && species==='bell' ? Math.PI*(.38+.28*rng()) : p.angle+side*lean;
      const stalk=(bloom?5:2.4)+rng()*2.3;
      const x=p.x+stalk*Math.cos(angle),y=p.y+stalk*Math.sin(angle);
      const opening=p.time+3+rng()*10;
      candidates.push({
        species,kind:bloom?'flower':'leaf',x,y,angle,length,
        width:length*(bloom?.91:species==='ivy'?.92:species==='bell'?.72:.53),
        depth,seed:Math.floor(rng()*18000),light:.54+.40*rng(),
        base:p,born:opening,expanded:opening+(bloom?85:40)+rng()*31
      });
      if(bloom) nextBloom=u+.27+rng()*.19;
      side*=-1;
      nextLeaf+= (primary?18:13)*(.75+.55*rng());
    }
  }
  for(const plant of plants) {
    const rng=random(plant.seed),knots=plant.points.map(([x,y])=>({x:x*W,y:y*H}));
    const last=knots.length-1, phase=rng()*Math.PI*2;
    const length=knots.slice(1).reduce((total,p,i)=>total+Math.hypot(p.x-knots[i].x,p.y-knots[i].y),0);
    const points=sampleStem(Math.ceil(length/2.2),t=>{
      const i=Math.min(last-1,Math.floor(t*last)),u=t*last-i;
      const a=knots[Math.max(0,i-1)],b=knots[i],c=knots[i+1],d=knots[Math.min(last,i+2)];
      const wave=2.8*Math.sin(t*length*.033+phase)*Math.sin(t*Math.PI);
      return {x:spline(a.x,b.x,c.x,d.x,u)+wave,y:spline(a.y,b.y,c.y,d.y,u)};
    },plant.born,plant.span);
    const root={points,species:plant.species,thickness:plant.species==='pea'?2.7:3.8,depth:0,forks:0};
    roots.push(root);
    decorate(root,rng,0,false);
  }
  const leaves=spaceOrgans(candidates,{width:W,height:H,gap:1.65});
  // Normalize biological time once so the final unfolding lands at 30 minutes.
  const last=Math.max(...leaves.map(l=>l.expanded),...roots.map(s=>s.points.at(-1).time));
  const pixel=1.25;
  canvas.width=Math.ceil(W/pixel);canvas.height=Math.ceil(H/pixel);
  const ctx=canvas.getContext('2d');
  return {width,height,paint(seconds){
    const time=seconds*last/1800;
    ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
    ctx.clearRect(0,0,W,H);ctx.lineCap='round';ctx.lineJoin='round';ctx.imageSmoothingEnabled=false;
    for(const stem of roots) {
      const pts=stem.points, start=pts[0];
      if(time<=start.time)continue;
      const total=pts.at(-1).d;
      let tip=start, tangent=start.angle;
      // Thick, older wood narrows to a few bright pixels at the growing tip.
      for(let i=1;i<pts.length;i++) {
        const a=pts[i-1], b=pts[i];
        if(time<=a.time)break;
        const u=clamp((time-a.time)/(b.time-a.time));
        tip={x:mix(a.x,b.x,u),y:mix(a.y,b.y,u)};
        tangent=b.angle;
        const hardening=ease((time-a.time)/54);
        const thickness=stem.thickness*(1-.65*a.d/total)*(.46+.54*hardening);
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(tip.x,tip.y);
        ctx.strokeStyle=stem.depth?'#536c45':'#617347';ctx.lineWidth=thickness;ctx.stroke();
        ctx.beginPath();ctx.moveTo(a.x-.28,a.y-.33);ctx.lineTo(tip.x-.28,tip.y-.33);
        ctx.strokeStyle=hardening<.36?'#bfcb82':stem.species==='pea'?'#91a862':'#a2ac70';
        ctx.lineWidth=Math.max(.45,thickness*.35);ctx.stroke();
        if(u<1)break;
      }
      ctx.save();ctx.translate(tip.x,tip.y);ctx.rotate(tangent);
      const bud=stem.depth?1.8:2.8;
      ctx.fillStyle='#a2b771';ctx.beginPath();ctx.moveTo(-bud,.35);ctx.quadraticCurveTo(-.45,-bud,1.25*bud,-.8);
      ctx.quadraticCurveTo(.7*bud,1,-bud,.35);ctx.fill();ctx.restore();
    }
    for(const l of leaves) {
      if(time<=l.base.time)continue;
      const joint=clamp((time-l.base.time)/(l.born-l.base.time));
      ctx.beginPath();ctx.moveTo(l.base.x,l.base.y);ctx.lineTo(mix(l.base.x,l.x,joint),mix(l.base.y,l.y,joint));
      ctx.lineWidth=1.15;ctx.strokeStyle='#6e8650';ctx.stroke();
      if(time>l.born)drawOrgan(ctx,l,ease((time-l.born)/(l.expanded-l.born)),'dark');
    }
  }};
}
