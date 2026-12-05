// Continuous leaf and petal surfaces are sampled into locally oriented, square-pixel sprites.
// The atlas preserves a floating-point attachment point for each independently growing organ.
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const mix = (a, b, t) => a + (b - a) * t;
const tau = Math.PI * 2;
const palettes = {
  ivy: ['133a32','1c4f3a','25633e','317345','408548','519650','6ba552','88b45e','adca72','d8e198'],
  ivyGold: ['293d2e','345039','42633c','527642','698845','82984b','9baa54','b4bc62','ccd079','e5e3a0'],
  pea: ['1d3b35','2c5240','3e6350','507953','648b5c','809e68','9bb378','b7c889','cbd695','e7e5ad'],
  peaGold: ['253f34','355443','46694a','5b7c50','748e57','8ea765','aabb71','c3cd87','d5db9a','e9e9b4'],
  bell: ['153b38','1e5147','286953','387c5e','488e68','64a778','87ba87','a6c997','bfd9a9','e1e7bf'],
  bellGold: ['1d4035','2c5542','3a6b4c','4e8158','66935e','80a768','9abb79','b4cc87','ccd99d','e6e6b7'],
  rose: ['592d42','76374e','99475b','b95b68','d57177','e98e88','f1a696','f7bda5','ffd4b6','ffe7ce'],
  wine: ['4e3146','693850','893f5b','a74d67','bf6076','d77784','e89693','f1aca2','fac8af','ffdec3'],
  violet: ['322d56','443969','554781','66589c','7a6bb6','9382c9','ad9ad9','c6b1e7','ddcbef','eee1f6'],
  violetWarm: ['3c3057','513d70','6a4888','815ba0','9772b6','ad87cb','c4a2db','d4b8e7','e4d2f0','f4e5f7'],
  gold: ['484934','635b37','827445','9e8750','b69c5c','cbb267','dcc579','ead58c','f4e4a4','fff2c2']
};
for (const colors of Object.values(palettes)) {
  for (let i = 0; i < colors.length; i++) {
    const value = parseInt(colors[i], 16);
    colors[i] = [value >> 16, (value >> 8) & 255, value & 255];
  }
}

const outlines = {
  ivy: [[0,0],[-.13,-.20],[-.15,-.36],[.01,-.34],[.12,-.29],[.08,-.43],[.29,-.58],[.37,-.61],[.35,-.43],[.37,-.28],[.44,-.225],[.60,-.254],[.80,-.148],[1.04,-.027],[.89,.089],[.72,.216],[.56,.255],[.43,.219],[.385,.275],[.375,.45],[.32,.57],[.24,.52],[.105,.38],[.126,.275],[-.025,.345],[-.137,.34],[-.087,.155]],
  pea: [[0,0],[.07,-.17],[.19,-.32],[.38,-.48],[.57,-.51],[.72,-.422],[.87,-.27],[.96,-.105],[1.07,-.034],[.975,.06],[.88,.23],[.72,.375],[.51,.46],[.32,.425],[.16,.28],[.05,.13]],
  bell: [[0,0],[-.12,-.22],[-.085,-.36],[.037,-.47],[.205,-.51],[.34,-.465],[.36,-.483],[.495,-.385],[.52,-.405],[.70,-.26],[.72,-.28],[.865,-.139],[1.08,-.004],[.89,.128],[.756,.249],[.716,.225],[.60,.362],[.55,.34],[.405,.441],[.362,.424],[.23,.502],[.081,.475],[-.035,.39],[-.084,.26],[-.055,.125]],
  banner: [[.16,.05],[.18,-.15],[.23,-.35],[.41,-.54],[.59,-.61],[.76,-.55],[.806,-.44],[.89,-.49],[.985,-.398],[1.014,-.265],[.961,-.087],[.845,.033],[.65,.134],[.45,.143],[.31,.158]],
  wing: [[.16,.057],[.36,-.086],[.53,-.225],[.69,-.228],[.841,-.132],[.905,-.016],[.837,.069],[.707,.104],[.627,.185],[.44,.281],[.29,.254]],
  keel: [[.17,.065],[.34,.129],[.485,.166],[.615,.099],[.755,.14],[.839,.247],[.78,.375],[.629,.433],[.488,.383],[.358,.266],[.235,.256]],
  cup: [[.015,-.05],[.09,-.139],[.30,-.187],[.49,-.25],[.63,-.33],[.76,-.485],[.87,-.56],[.846,-.39],[.966,-.32],[.925,-.16],[1.054,-.06],[1.016,.055],[.934,.177],[1.005,.348],[.912,.383],[.842,.315],[.819,.52],[.736,.44],[.593,.295],[.426,.196],[.209,.143],[.062,.09]],
  sepal: [[-.05,-.05],[.075,-.12],[.222,-.245],[.149,-.096],[.328,-.065],[.179,.016],[.298,.15],[.13,.103],[.147,.201],[.049,.123],[-.058,.055]],
  bud: [[-.07,0],[.09,-.138],[.245,-.256],[.507,-.302],[.734,-.226],[.87,-.125],[1,-.022],[.838,.143],[.636,.229],[.425,.243],[.201,.177],[.055,.073]]
};
// A high-resolution scanline table retains narrow sinuses and pointed petal folds.
// Intersections stay in model space, so rotating a leaf never rotates a pixel grid.
const contourRows = new WeakMap();
const rowDensity = 512;
function contains(points, x, y) {
  let rows = contourRows.get(points);
  if (!rows) {
    rows = new Array(2 * rowDensity);
    for (let row = 0; row < rows.length; row++) {
      const cut = (row + .5) / rowDensity - 1;
      const spans = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if ((a[1] > cut) !== (b[1] > cut)) spans.push(a[0] + (b[0] - a[0]) * (cut - a[1]) / (b[1] - a[1]));
      }
      rows[row] = spans.sort((a, b) => a - b);
    }
    contourRows.set(points, rows);
  }
  const crossings = rows[Math.floor((y + 1) * rowDensity)];
  if (!crossings) return false;
  for (let i = 0; i < crossings.length; i += 2) if (x >= crossings[i] && x <= crossings[i + 1]) return true;
  return false;
}
function rand(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const blendedRamps = new Map();
function ramp(a, b, t) {
  const step = Math.round(t * 6);
  const name = a + b + step;
  if (!blendedRamps.has(name)) blendedRamps.set(name, palettes[a].map((rgb, i) => rgb.map((n, k) => Math.round(mix(n, palettes[b][i][k], step / 6)))));
  return blendedRamps.get(name);
}

// Each lateral rib starts on the midrib and curves outward toward the leaf margin.
const ivyVeins = [[.015,-.105,-.315],[.01,.326,-.55],[.065,.322,.503],[.015,-.096,.30],[.33,.625,-.194],[.38,.65,.2],[.57,.79,-.105],[.54,.787,.131]];
const featherVeins = [[.10,.30,-.36],[.21,.46,-.44],[.36,.61,-.42],[.52,.74,-.31],[.65,.835,-.18],[.13,.33,.35],[.24,.48,.419],[.39,.62,.345],[.51,.71,.304],[.64,.82,.196]];

function leafSurface(s, u, v) {
  const {species, phase, facing, light, leafRamp, thinness, vigor, shimmer, step} = s;
  if (!contains(outlines[species], u, v)) return null;
  const sign = v < 0 ? -1 : 1;
  const across = Math.abs(v);
  const lamina = Math.sin(Math.PI * clamp(u));
  let intensity = (species === 'ivy' ? 2.08 : 2.48) + 2.85 * light + vigor + .63 * lamina + .77 * u;
  intensity += facing * sign * (.76 + .6 * lamina) - 1.1 * across;
  intensity += .42 * Math.sin(7.4 * u + 4.5 * v + phase) + .24 * Math.cos(9 * v - 3 * u + phase);
  let near = 1;
  for (const [base, end, ribWidth] of species === 'ivy' ? ivyVeins : featherVeins) {
    if (Math.sign(ribWidth) !== sign) continue;
    const t = v / ribWidth;
    if (t <= 0 || t >= .96) continue;
    const trajectory = mix(base, end, t) + .044 * Math.sin(Math.PI * t);
    const d = (u - trajectory) * thinness;
    near = Math.min(near, Math.abs(d) + .031 * t);
    if (d > .045 && d < .125) intensity -= .38 * (1 - t);
  }
  // Broken venation, brighter on a mature leaf's illuminated surface.
  if (step >= 2 && near < .036 + shimmer * .01) intensity += (species === 'ivy' ? 1.85 : 1) * (.45 + .6 * (1 - across));
  const rib = Math.abs(v + .014 * Math.sin(6 * u + phase));
  if (rib < .039 * (1 - .5 * clamp(u)) && u >= -.015) intensity += 1.1 + (species === 'ivy' ? .7 : .28);
  else if (v > .021 && v < .081) intensity -= .63;
  if (step === 0) intensity += 1.0;
  return leafRamp[clamp(Math.round(intensity), 0, 9)];
}

function petalColor(r, i) {
  return r[clamp(Math.round(i), 0, 9)];
}
function flowerSurface(s, u, v) {
  const {species, phase, light, bloomRamp, leafRamp, step} = s;
  const glow = (light - .55) * 2 + .38 * Math.sin(phase);
  if (s.kind === 'bud' || step === 0) {
    if (!contains(outlines.bud, u, v)) return null;
    const seam = v + .038 * Math.sin(3.1 * u);
    const base = 2.8 + 2.3 * u + (v < 0 ? 1.15 : -.25) + glow;
    const c = species === 'ivy' || u < .45 - .47 * v ? leafRamp : bloomRamp;
    return petalColor(c, base + (Math.abs(seam) < .04 ? 1.3 : 0));
  }
  if (species === 'ivy') {
    // A common umbel: short pedicels radiate outward from one junction.
    const ox = u - .24;
    if (u < .24 && u > -.055 && Math.abs(v) < .034) return leafRamp[5];
    for (let k = 0; k < 7; k++) {
      const a = -.98 + k * .324 + Math.sin(phase + 2 * k) * .067;
      const len = .60 + .13 * Math.cos(k * 3.31 + phase);
      const px = Math.cos(a) * len, py = Math.sin(a) * len * .9;
      const dx = ox - px, dy = v - py;
      if (dx * dx + dy * dy < .0125) return petalColor(palettes.gold, 5.5 - 16 * (dx + dy) + glow);
      const t = (ox * px + v * py) / (px * px + py * py);
      if (t > 0 && t < 1 && Math.hypot(ox - t * px, v - t * py) < .020) return leafRamp[5];
    }
    return null;
  }
  if (contains(outlines.sepal, u, v)) return petalColor(leafRamp, 3.8 + glow + (v < 0 ? 1.3 : 0) + 1.2 * u);
  if (species === 'pea') {
    if (contains(outlines.keel, u, v)) {
      const rib = v - .13 - .16 * Math.sin((u - .18) * 2.5);
      return petalColor(bloomRamp, 4.8 + glow + .9 * u + (rib < .016 ? -1.8 : .2) + (Math.abs(rib) < .055 ? 1.8 : 0));
    }
    if (contains(outlines.wing, u, v)) {
      const fold = v + .11 * Math.sin((u - .17) * 4.2) - .04;
      return petalColor(bloomRamp, 3.9 + 2.3 * u + glow + (fold > 0 ? -.95 : 1.0) + .75 * Math.cos(22 * fold));
    }
    if (contains(outlines.banner, u, v)) {
      const t = clamp((u - .16) / .9);
      const fan = Math.atan2(v - .12, u - .13);
      let tone = 3 + 4.5 * t - .85 * v + glow + .97 * Math.cos(fan * 12.4 + phase * .5) * (1 - .33 * t);
      if (v < -.37) tone += .9;
      return petalColor(bloomRamp, tone);
    }
  } else if (contains(outlines.cup, u, v)) {
    const radius = .13 + u * u * .44;
    const flute = v / radius;
    const throat = ((u - .901) / .115) ** 2 + ((v + .014) / .375) ** 2;
    if (throat < .84 && u < .935 + Math.abs(v) * .14) return petalColor(bloomRamp, 1.6 + glow + 1.2 * Math.abs(flute));
    if (u > .81 && u < 1.01 && Math.abs(v - .046) < .035) return palettes.gold[7];
    let tone = 3.25 + 2.8 * u + glow - .68 * flute;
    tone += .94 * Math.cos(flute * 7.1 + phase * .20) + .55 * Math.cos(flute * 13 - 1);
    if (u > .80 && throat > .80) tone += .8;
    return petalColor(bloomRamp, tone);
  }
  return null;
}

const colorSheets = [], inkSheets = [];
const sprites = new Map();
const sheetSize = 512;
function allocate(w, h, ink) {
  const sheets = ink ? inkSheets : colorSheets;
  let sheet = sheets.at(-1);
  if (sheet && sheet.x + w + 1 > sheetSize) { sheet.y += sheet.row + 1; sheet.x = 0; sheet.row = 0; }
  if (!sheet || sheet.y + h + 1 > sheetSize) {
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(sheetSize, sheetSize) : document.createElement('canvas');
    canvas.width = sheetSize; canvas.height = sheetSize;
    sheet = {canvas, ctx: canvas.getContext('2d'), x: 0, y: 0, row: 0, keys: []};
    sheets.push(sheet);
    if (sheets.length > 9) for (const k of sheets.shift().keys) sprites.delete(k);
  }
  const box = {sheet, x: sheet.x, y: sheet.y, w, h};
  sheet.x += w + 1; sheet.row = Math.max(sheet.row, h);
  return box;
}

// Sample the same continuous outlines used to paint the sprites. The midrib
// and the curled side of an opening blade are included in its reserved space.
const contours = {
  ivy: [outlines.ivy], pea: [outlines.pea], bell: [outlines.bell],
  bud: [outlines.bud], peaFlower: [outlines.bud,outlines.sepal,outlines.banner,outlines.wing,outlines.keel],
  bellFlower: [outlines.bud,outlines.sepal,outlines.cup],
  ivyFlower: [[[-.06,-.04],[.55,-.66],[1.09,-.35],[1.09,.35],[.55,.66],[-.06,.04]]]
};
const sampled = new Map();
function contourSamples(key) {
  if (sampled.has(key)) return sampled.get(key);
  const points = [];
  for (const path of contours[key]) {
    for (let i = 0; i < path.length; i++) {
      const [u,v] = path[i], [toU,toV] = path[(i+1) % path.length];
      const count = Math.max(1, Math.ceil(Math.abs(toU-u) / .17));
      for (let j = 0; j < count; j++) points.push([mix(u,toU,j/count),mix(v,toV,j/count)]);
    }
  }
  sampled.set(key, points);
  return points;
}
export function organEnvelope(organ) {
  const key = organ.kind === 'flower' ? organ.species + 'Flower' : organ.kind === 'bud' ? 'bud' : organ.species;
  const length = Math.max(2,Math.round(organ.length)), width = Math.max(2,Math.round(organ.width));
  const variant = Math.abs(Math.round(organ.seed)) % 991;
  const bend = (rand(variant + 632) - .5) * .34, skew = (rand(variant + 73) - .5) * .30;
  const phase = rand(variant + 59) * tau;
  const points = [[0,0],[1.09 * length,0],[-.18 * length,0]];
  for (const [u,v] of contourSamples(key)) {
    const curve = bend * Math.sin(Math.PI * clamp(u)) + skew * u * u;
    const y = v * (1 + (v > 0 ? .11 : -.11) * Math.sin(phase + u * .8)) + curve;
    points.push([u * length, y * width]);
  }
  // Covers the sampled pixel square, subpixel edge sampling, and curvature
  // between contour samples. The gap itself is added separately by the solver.
  const pixelMargin = 1.18 * clamp((length + width) * .046, 1.55, 2.75) + .038 * width;
  return {points, pixelMargin};
}

// A second cut inside each display pixel lets a fine white rib survive in small leaves.
// The original coverage mask supplies the exact stepped silhouette for every growth stage.
const inkRes = 2;
function engrave(mask, box, s, cell, getPoint) {
  const tile = box.sheet.ctx.createImageData(box.w, box.h);
  const stride = mask.width;
  const filled = (x,y) => x >= 0 && y >= 0 && x < box.w && y < box.h &&
    mask.data[4 * ((y >> 1) * stride + (x >> 1)) + 3] !== 0;
  const inkStep = cell / inkRes;
  const {species,kind,length,width,step} = s;
  const face = s.facing > 0 ? 1 : -1;
  const exposure = .62 * s.light + .22 * s.shimmer + .16 * Math.abs(s.facing);
  const openFace = exposure > (species === 'ivy' ? .82 : species === 'pea' ? .61 : .72);
  const leaf = kind === 'leaf';
  const creaseWidth = inkStep * .57;
  const {edgeRadius, miniature} = s;
  const sideRibs = species === 'ivy'
    ? [[.06,.29,-.52],[.078,.27,.44],[.35,.61,-.17],[.41,.67,.14]]
    : [[.19,.44,-.36],[.32,.59,.32],[.51,.73,-.23]];
  const veins = (u,v) => {
    // Truncate branches before the margin so the tip and lobes keep a solid rim.
    const mid = (.012 * Math.sin(4.8 * u + s.phase) - .006) * width;
    if (u > .018 && u < .89 && Math.abs(v*width-mid) < creaseWidth*(1.17-.41*u)) return true;
    if (length < 14 || step < 2) return false;
    for (let i = 0; i < sideRibs.length; i++) {
      if (i >= 2 && length < (species === 'ivy' ? 28 : 23)) break;
      const [start,end,extent] = sideRibs[i];
      const t = v / extent;
      if (t <= .035 || t >= .84) continue;
      const run = (end-start)*length, rise = extent*width;
      const ribX = start + (end-start)*t + .024*Math.sin(Math.PI*t);
      const distance = Math.abs((u-ribX)*length * rise) / Math.hypot(run,rise);
      if (distance < creaseWidth*(1.01-.25*t)) return true;
    }
    return false;
  };
  const regions = kind === 'flower' && species === 'pea' && step > 0 ? new Uint8Array(box.w*box.h) : null;
  for (let y=0; y<box.h; y++) for (let x=0; x<box.w; x++) {
    if (!filled(x,y)) continue;
    const p = 4*(y*box.w+x);
    tile.data[p+3] = 255;
    const [u,v] = getPoint(x,y);
    const edge = !filled(x-edgeRadius,y) || !filled(x+edgeRadius,y) || !filled(x,y-edgeRadius) || !filled(x,y+edgeRadius);
    let paper;
    if (leaf && miniature) {
      // A miniature has room for one connected pale cut and a substantial dark heel.
      const arch = Math.sin(Math.PI*clamp((u-.19)/.69));
      const side = v*face;
      paper = u > .19 && u < .88 && side > -.037 && side < (.17 + .18*exposure)*arch;
    } else if (leaf) {
      const rib = veins(u,v);
      const side = v * face;
      // One smooth crescent of reflected light on the face that turns toward the sky.
      const arch = Math.sin(Math.PI * clamp((u-.025)/.95));
      if (openFace) {
        const shadow = side < -.10 - .20*arch || u < .065;
        paper = !rib && !shadow;
      } else {
        const window = species === 'ivy' ? .25 : species === 'pea' ? .12 : .15;
        const blade = side > .067 && side < window * arch * (exposure + .1) &&
          u > .12 && u < .85;
        paper = rib || (blade && (species !== 'ivy' || exposure > .59));
      }
    } else if (kind === 'bud' || step === 0) {
      const seam = v + .035*Math.sin(3.1*u);
      paper = u > .27 && seam < .05 && seam > -.17;
    } else if (species === 'ivy') {
      paper = mask.data[4*((y>>1)*stride+(x>>1))] > 125;
    } else if (contains(outlines.sepal,u,v)) {
      paper = false;
    } else if (species === 'pea') {
      // The banner, wings and keel overlap. A single dark stroke defines each overlap.
      const region = contains(outlines.keel,u,v) ? 3 : contains(outlines.wing,u,v) ? 2 : 1;
      regions[y*box.w+x] = region;
      const lowerLip = region === 3 && v > .255 + .085*Math.sin(3.8*u);
      paper = !lowerLip && (region !== 2 || u > (miniature ? .53 : .38) || v < -.045);
    } else {
      const throat = ((u-.895)/.097)**2 + ((v+.02)/.29)**2;
      const groove = (.13+.32*u*u)*.36;
      paper = throat >= 1 && !(u < .67 && v > groove && v < groove+.05) && !(u > .71 && v > .22 + .12*Math.sin(4.5*u));
      if (u > .83 && u < .98 && Math.abs(v-.045) < .047) paper = true;
    }
    if (paper && !edge) tile.data[p] = tile.data[p+1] = tile.data[p+2] = 255;
  }
  if (regions) {
    for (let y=1; y<box.h-1; y++) for (let x=1; x<box.w-1; x++) {
      const p = y*box.w+x, region = regions[p];
      if (region < 2) continue;
      if ([regions[p-1],regions[p+1],regions[p-box.w],regions[p+box.w]].some(n => n>0 && n<region)) {
        tile.data[4*p] = tile.data[4*p+1] = tile.data[4*p+2] = 0;
      }
    }
  }
  return tile;
}

const unfoldWidths = [.37,.59,.82,1];
const coverSamples = [[-.27,-.21],[.23,-.29],[-.21,.28],[.29,.18]];
function bake(key, species, kind, length, width, orientation, light, variant, step, ink, miniature, edgeRadius) {
  const a = orientation, sine = Math.sin(a), cosine = Math.cos(a);
  const bend = (rand(variant + 632) - .5) * .34;
  const skew = (rand(variant + 73) - .5) * .30;
  const colorDrift = rand(variant + 95);
  const w = width * unfoldWidths[step];
  const cell = clamp((length + width) * .046, 1.55, 2.75);
  const surface = {
    species, kind, step, light, phase: rand(variant + 59) * tau,
    facing: clamp((.66 * sine - .76 * cosine) * .88 + (rand(variant + 20) - .5) * .88, -1, 1),
    thinness: length / w, vigor: (rand(variant + 809) - .5) * 1.75, shimmer: rand(variant + 29),
    leafRamp: ramp(species, species + 'Gold', colorDrift * colorDrift * .88),
    bloomRamp: species === 'pea' ? ramp('rose','wine',colorDrift * .8) : ramp('violet','violetWarm',colorDrift * .75)
  };
  const xs = [], ys = [];
  for (const u of [-.20,1.12]) for (const v of [-.86,.86]) {
    xs.push(cosine * length * u - sine * w * v); ys.push(sine * length * u + cosine * w * v);
  }
  const left = Math.floor(Math.min(...xs) / cell) - 1, top = Math.floor(Math.min(...ys) / cell) - 1;
  const cols = Math.ceil(Math.max(...xs) / cell) - left + 1, rows = Math.ceil(Math.max(...ys) / cell) - top + 1;
  const res = ink ? inkRes : 1;
  const box = allocate(cols*res,rows*res,ink);
  const data = box.sheet.ctx.createImageData(cols,rows);
  const sample = (x, y) => {
    const u = (cosine * x + sine * y) / length;
    if (u < -.18 || u > 1.09) return null;
    let v = (-sine * x + cosine * y) / w;
    v -= bend * Math.sin(Math.PI * clamp(u)) + skew * u * u + (3 - step) * .027 * u * u;
    v /= 1 + (v > 0 ? .11 : -.11) * Math.sin(surface.phase + u * .8);
    if (Math.abs(v) > .66) return null;
    return kind === 'leaf' ? leafSurface(surface, u, v) : flowerSurface(surface, u, v);
  };
  for (let py = 0; py < rows; py++) for (let px = 0; px < cols; px++) {
    const x = (left + px + .5) * cell, y = (top + py + .5) * cell;
    let c = sample(x, y);
    if (!c) {
      let hits = 0;
      for (const [dx, dy] of coverSamples) {
        const edge = sample(x + dx * cell, y + dy * cell);
        if (edge && ++hits === 2) { c = edge; break; }
      }
      if (!c) continue;
    }
    const p = 4 * (py * cols + px);
    data.data[p] = c[0]; data.data[p+1] = c[1]; data.data[p+2] = c[2]; data.data[p+3] = 255;
  }
  let tile = data;
  if (ink) {
    const getPoint = (px,py) => {
      const x = (left + (px+.5)/res)*cell, y = (top + (py+.5)/res)*cell;
      const u = (cosine*x + sine*y)/length;
      let v = (-sine*x + cosine*y)/w;
      v -= bend*Math.sin(Math.PI*clamp(u)) + skew*u*u + (3-step)*.027*u*u;
      v /= 1 + (v>0 ? .11 : -.11)*Math.sin(surface.phase+u*.8);
      return [u,v];
    };
    tile = engrave(data,box,{...surface,length,width:w,miniature,edgeRadius},cell,getPoint);
  }
  box.sheet.ctx.putImageData(tile, box.x, box.y);
  box.sheet.keys.push(key);
  const sprite = {box, cell: cell/res, left: left*res, top: top*res};
  sprites.set(key, sprite);
  return sprite;
}

/** Draw one attached organ. Its position and expansion remain continuous at the plate scale. */
export function drawOrgan(ctx, organ, growth = 1, appearance = 'dark') {
  if (growth <= .006 || !(organ.length > 0 && organ.width > 0)) return;
  const species = organ.species || 'ivy', kind = organ.kind || 'leaf';
  const size = clamp(growth), length = Math.max(2, Math.round(organ.length)), width = Math.max(2, Math.round(organ.width));
  const angle = Math.round((organ.angle || 0) * 30) / 30;
  const seed = Number(organ.seed) || 0;
  const variant = Math.abs(Math.round(Number.isInteger(seed) ? seed : seed * 1048573)) % 991;
  const incidentLight = organ.light ?? .62;
  const light = Math.round(clamp(incidentLight - (appearance === 'light' ? .12 : 0)) * 15) / 15;
  const step = size < .16 ? 0 : size < .33 ? 1 : size < .58 ? 2 : 3;
  const ink = appearance === 'eink';
  const expansion = Math.pow(size, .60);
  const transform = ink ? ctx.getTransform() : null;
  let miniature = false, edgeRadius = 1;
  if (ink) {
    const scale = Math.min(Math.hypot(transform.a,transform.b), Math.hypot(transform.c,transform.d)) * expansion;
    const pixel = clamp((length + width)*.046, 1.55, 2.75);
    miniature = length*scale < 14 || width*scale < 7;
    edgeRadius = clamp(Math.round(inkRes/(pixel*scale)), 1, 5);
  }
  const key = [species,kind,length,width,angle,light,variant,step,ink,miniature,edgeRadius].join('/');
  const {box, cell, left, top} = sprites.get(key) || bake(key,species,kind,length,width,angle,light,variant,step,ink,miniature,edgeRadius);
  const pitch = cell * expansion;
  ctx.imageSmoothingEnabled = false;
  let x = organ.x + left*pitch, y = organ.y + top*pitch, w = box.w*pitch, h = box.h*pitch;
  if (ink && transform.b === 0 && transform.c === 0 && transform.a > 0 && transform.d > 0) {
    const x0 = Math.round(x*transform.a + transform.e), y0 = Math.round(y*transform.d + transform.f);
    w = (Math.round((x+w)*transform.a + transform.e) - x0)/transform.a;
    h = (Math.round((y+h)*transform.d + transform.f) - y0)/transform.d;
    x = (x0-transform.e)/transform.a; y = (y0-transform.f)/transform.d;
  }
  ctx.drawImage(box.sheet.canvas, box.x, box.y, box.w, box.h, x,y,w,h);
}
