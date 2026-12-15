# Underleaf 3D — Conceptual & Technical Design Specification

Extending `lucia3e8/vines` (`vine-studies` and `vine-lettering`) into **sculptural, growing 3D botanical models** expressed **purely through shape in a single monochrome color**.

---

## 1. Core Aesthetic & Design Principles

1. **Form without color**: The entire plant — woody leaders, fine twigs, tendrils, petioles, leaves, calyxes, petals, stamens, and buds — shares **one single matte monochrome material** (no color variation, no painted textures, no vertex color hacks). All botanical legibility comes purely from **3D silhouette, surface curvature, raised venation relief, fold angles, cast shadows, and occlusion**.
2. **Faithful botanical identity**: Preserve Underleaf's three distinct climbing species, translated into true 3D morphology:
   - **Common ivy (*Hedera helix*)**: Five-lobed palmate leaves with deep sinuses, crisp radial raised palmate veins and subtly puffed inter-vein lamina, woody tapering leaders, lush axillary canopy forks with hanging pendant curtains, and spherical 3D umbels of tiny faceted buds.
   - **Sweet pea (*Lathyrus odoratus*)**: Pinnately compound leaves (arching rachis with 2 pairs of smooth oval leaflets folded gently along their midribs) terminating in **3D helical corkscrew tendrils**, plus delicate 3D papilionaceous flowers (upright recurved pleated **banner**, paired cupped **wings**, curved boat-shaped **keel**, and 5-toothed **calyx**).
   - **Cathedral bells (*Cobaea scandens*)**: Arching shoots bearing finely serrated ovate-lanceolate leaves with deep central midrib troughs, gravity-drooping flower racemes, and large hanging 3D **campanulate fluted bells** (5 longitudinal pleats, 5-lobed scalloped flared rim, ruffled leafy 5-lobed calyx collar, and curved exserted style + 5 stamens emerging from the shadowed throat).
3. **Continuous morphological growth (`growth ∈ [0, 1]`)**:
   - Deterministic, pre-solved timeline: every stem and organ has a `birth` and `finish` time.
   - **Zero popping or mid-growth eviction**: A 3D volumetric spacing solver reserves mature 3D space upfront (prioritizing flowers > leaves > buds, trying slight scale & 3D orientation adjustments before letting crowded nodes remain dormant and pruning orphaned terminal petioles).
   - **True 3D unfolding (never mere uniform scaling)**:
     - Stems elongate smoothly along arc length while thickening/hardening behind the living pointed apical bud.
     - Leaves emerge tightly **conduplicate (folded face-to-face along the midrib)** and curled forward, then progressively **unfurl open** in fold angle, arch, and breadth.
     - Tendrils extend as slender filaments, then progressively **coil into 3D helices**.
     - Flowers open from closed sculptural buds (pea banner lifting and reflexing back; cathedral bell rim lobes peeling outward and stamens extending; ivy umbel pedicels fanning radially).
4. **Tangible 3D models**:
   - Every organ is a **closed, solid thin shell** (upper and lower surfaces with tapered thickness — thicker at petiole base and midrib, finely beveled at margins — zero single-sided flat cards).
   - Real-time scrubbing and playback in a calm archival 3D fieldbook studio, **plus** direct export of the current growth stage as `.glb`, `.stl`, and `.obj` (in-browser AND via headless Node CLI).

---

## 2. Project Layout (`~/sources/vines/vine-3d`)

```text
vine-3d/
├── DESIGN.md
├── package.json
├── vite.config.js
├── index.html
├── public/
│   └── fonts/                # Symlinked or copied from ../vine-studies/dist/fonts/
├── scripts/
│   ├── export.mjs            # Headless Node CLI to export .glb / .obj / .stl at any growth stage
│   └── verify-geo.mjs        # Automated geometry & simulation sanity checks
└── src/
    ├── sim/
    │   ├── math3d.js         # Seeded PRNG (mulberry32), Vec3 helpers, clamped cubic 3D B-splines, Bishop frames
    │   ├── armatures.js      # 3D curated guide supports: column, arch, sprig (plus optional ghost guide geometry)
    │   ├── spacing3d.js      # 3D OBB / multi-axis separating-plane volumetric collision solver
    │   └── grow3d.js         # Species-specific 3D growth simulation (ivy, pea, bell) -> immutable VinePlan
    ├── geo/
    │   ├── contours.js       # Exact Underleaf species contours & 2D/radial parameterization helpers
    │   ├── stems3d.js        # Tapered Bishop-frame swept tubes, subtle fluting, apical shoot buds, 3D helical tendrils
    │   ├── organs3d.js       # Closed solid-shell 3D leaves (with venation relief & unfolding), flowers, umbels, buds
    │   └── buildVine.js      # Pure Three.js BufferGeometry builder & incremental growth updater (Node + Browser)
    ├── viewer/
    │   ├── scene.js          # Three.js renderer, monochrome plaster material, 3-point + softbox lighting, shadows, OrbitControls
    │   └── exporters.js      # Browser .glb, .stl, .obj exporters for the current growth stage
    ├── styles.css            # Archival Underleaf fieldbook styling
    └── app.js                # Studio UI wiring, species/form/mood/seed controls, playback, stats, method dialog
```

**Strict architectural boundary**: `src/sim/*` and `src/geo/*` MUST have **zero DOM/window dependencies** (importing only pure JS and `three` core math/`BufferGeometry`), so both the browser viewer and `scripts/export.mjs` / `scripts/verify-geo.mjs` use the exact same code.

---

## 3. Mathematical & Geometric Specifications

### 3.1 Coordinate System & Scale
- Right-handed Y-up (`+Y` up, `+Z` toward default front camera).
- Units are roughly meters/decimeters scaled nicely to a ~3.0-unit bounding sphere:
  - `column`: vertical cylinder centered on Y axis, `y ∈ [0, 3.2]`, base radius `~0.58`.
  - `arch`: vaulted 3D archway centered on origin, span `x ∈ [-1.65, +1.65]`, height `y ∈ [0, 2.75]`, gentle Z weave `z ∈ [-0.45, +0.45]`.
  - `sprig`: sculptural diagonal specimen cutting spanning roughly `1.6 × 1.3 × 0.8` centered near origin for intimate close-up inspection.

### 3.2 Parallel-Transport (Bishop) Frames (`src/sim/math3d.js`)
- Every 3D stem curve is resampled by uniform arc length into points `P[0..n]`.
- Tangents `T[i]` are normalized central differences.
- Initial normal `N[0]` is chosen perpendicular to `T[0]` (aligned with world up or radial outward from armature, falling back cleanly if collinear).
- For `i = 1..n`, rotate `N[i-1]` by the minimal quaternion/Rodrigues rotation taking `T[i-1] → T[i]`, re-orthogonalize against `T[i]`, and compute `B[i] = T[i] × N[i]`.
- Store `{ pts, distances, tangents, normals, binormals, len }` on every stem.

### 3.3 Curated 3D Armatures (`src/sim/armatures.js`)
Each armature returns:
- `leaders`: array of primary 3D control-point polylines (smoothed via clamped cubic 3D B-splines) + start/end timing offsets.
- `forks`: optional secondary canopy & hanging pendant curtains (just like Underleaf's `frame` shoulder canopy + pendant curtains!).
- `outwardDir(point)`: vector pointing radially outward from the support at `point` (used to fan lateral shoots outward into open air and orient leaves phototropically!).
- `guideGeometry`: lightweight data describing the subtle optional ghost support (e.g. faint slender wireframe cylinder rings/staves for `column`, slender vaulted arch ribs for `arch`, none or delicate botanical pin/ring for `sprig`).

Form details:
1. **`column`**:
   - 2 primary helical leaders starting on opposite sides of the base (`y = 0`), winding ~1.6–1.9 turns upward to `y ≈ 3.1` with organic sinusoidal wander in radius and azimuth.
   - 1 secondary shorter basal leader rising ~55% up the column to enrich lower volume.
   - 2 axillary canopy/pendant forks detaching near the upper third (`y ≈ 2.2–2.6`) and arching outward/downward as graceful hanging curtains.
2. **`arch`**:
   - 2 paired root bases at `(-1.55, 0, 0)` and `(+1.55, 0, 0)` (each sending a long ascending arch shoot + a shorter spreading basal runner along the ground/plinth, echoing Underleaf's `frame`!).
   - Left ascending leader climbs past the crown; right ascending leader stops slightly short, creating Underleaf's signature asymmetrical breathing gap at the upper right.
   - A lush sheltered secondary canopy fork + 2 draping pendant curtains hang into the upper-left vault shoulder.
3. **`sprig`**:
   - 1 graceful S-curved primary shoot sweeping diagonally upward and slightly toward the viewer in 3D, with 3–4 short well-spaced laterals, generous leaf/flower scale, and zero clutter — designed as the close-up hero study of form!

### 3.4 Species Growth Rules (`src/sim/grow3d.js`)
- **Phyllotaxis**: Rather than purely flat left/right alternation, nodes advance around the stem using a natural phyllotactic roll offset combined with an outward/skyward phototropic bias so leaves fill 3D volume around the stem without turning completely upside down.
- **Common ivy (`ivy`)**:
  - Thicker woody primary leaders (`baseRadius ~0.042`), tapering smoothly; laterals `~0.58×`, twigs `~0.38×`.
  - Single petiole + 5-lobed palmate leaf per node (`length ~0.26–0.44` depending on order/maturity, `width ~0.85–1.05 × length`), with periodic small 3D umbels (`~10%` on mature/upper nodes) and terminal tiny leaves + buds on pendant tips.
- **Sweet pea (`pea`)**:
  - More slender herbaceous stems (`baseRadius ~0.030`).
  - Compound leaf clusters at each node: a gently arching **rachis** bearing 2 pairs of opposing oval **leaflets** (basal pair larger, distal pair slightly smaller) and terminating in a **3D helical tendril** (`~65%` chance, plus tendrils at tips of lateral shoots!).
  - Flowering nodes send up a longer curving **peduncle** bearing 1–2 zygomorphic sweet pea **flowers** (and often an accompanying terminal **bud**).
- **Cathedral bells (`bell`)**:
  - Medium arching shoots (`baseRadius ~0.034`).
  - Simple or paired serrated ovate-lanceolate leaves with pronounced midrib channel.
  - Flowering nodes drop a **gravity-curving raceme** (bending downward under `+gravity`) bearing 1–3 hanging **bell flowers** (with the distal-most often a still-closed 5-pleated lantern **bud**), all oriented downward (`-Y` with slight gentle sway) so their scalloped rims and stamens hang naturally under gravity!

### 3.5 3D Volumetric Spacing Solver (`src/sim/spacing3d.js`)
- Each organ's mature 3D bounding box in local frame `(forward, right, up)` is computed from its species/kind (`[uMin..uMax] × [-vMax..+vMax] × [wMin..wMax]` + `gap`).
- Collision check uses exact **3D Oriented Bounding Box (OBB) Separating Axis Theorem (15 axes: 3 from A, 3 from B, 9 cross products)** accelerated by fast bounding-sphere pre-rejection.
- Also checks clearance against primary thick stem segments (using segment-to-sphere/capsule distance from organ center, excluding the organ's own attachment point) so leaves don't impale the main woody vine!
- Resolution order: `flower` / `umbel` (priority 2) > `leaf` (priority 1) > `bud` (priority 0), then larger `length`, then deterministic `seed`.
- For each candidate: try scale factors `[1.0, 0.86, 0.72]` × small 3D orientation perturbations (yaw/pitch/roll offsets in radians around attachment point, starting with `[0,0,0]`). Accept the first collision-free placement; otherwise omit the organ and prune any terminal petiole/pedicel linked to its `seed`.

### 3.6 Sculptural 3D Organ Meshes (`src/geo/organs3d.js`)

**Critical requirement**: Every organ must be a **closed solid manifold shell** (top surface + bottom surface stitched cleanly along the margin, with smooth normals on the lamina and crisp edge definition where veins/pleats meet).

1. **Common Ivy Leaf (5-lobed palmate)**:
   - Reuse Underleaf's exact 5-lobed silhouette (`outlines.ivy`) centered around the petiole attachment sinus `(0, 0)`.
   - Construct via a **radial / polar contour mesh** centered near `(0.14, 0)` (interior point with clear line-of-sight to every point on the 5-lobed boundary!):
     - Sample `N_theta = 48` (or 56) angular rays carefully anchored to include all 5 lobe apexes and all 4 sinus valleys!
     - Sample `N_r = 7` radial rings from `r = 0` to `r = R(θ)`.
     - **3D Relief**:
       - Raise **5 crisp primary palmate veins** radiating from the petiole base `(0, 0)` toward each of the 5 lobe tips (a smooth narrow ridge on the underside + crisp recessed channel/rib on the upper side, with thickness peaking along the veins!).
       - Subtle **inter-vein bullate dome cushion** (gentle convex pillowing between adjacent veins) + soft wavy margin undulation!
       - **Longitudinal arch** (rises slightly near petiole, arches gracefully downward toward the central tip) + **transverse V-cupping** across the blade.
     - **Unfolding (`unfurl ∈ [0, 1]`)**:
       - `fold = (1 - smoothstep(0, 1, unfurl))^1.4`: folds both lateral halves upward toward the `+up` axis (conduplicate fold up to ~70° per side at `unfurl → 0`), pulls lobes slightly forward, and scales overall size by `unfurl^0.62`.

2. **Sweet Pea Leaflet (smooth ovate-elliptic)**:
   - `(u, v)` grid (`12 × 9`) bounded by Underleaf's `outlines.pea` half-width profile `w(u)`.
   - Clean central **V-fold along the midrib**, gentle longitudinal arch, subtle pinnate lateral vein corrugations, tapered solid shell thickness.
   - Unfolds from a tightly folded clam-like conduplicate blade (`~75°` fold) into a soft open cupped oval.

3. **Cathedral Bells Leaf (serrated ovate-lanceolate)**:
   - `(u, v)` grid (`16 × 10`) bounded by Underleaf's `outlines.bell` serrated margin profile (preserving the crisp marginal teeth!).
   - Pronounced recessed central midrib groove with raised underside keel, distinct herringbone feather-vein ribs, graceful downward-pointing acuminate tip.
   - Unfolds from a tightly pleated narrow spear into a gracefully arched serrated blade.

4. **Sweet Pea Flower (3D Papilionaceous Blossom)**:
   - Composite closed-shell meshes built in local flower frame:
     - **Calyx**: 5-toothed bell cup at base.
     - **Banner**: Broad heart-shaped/notched upright petal (`14 × 10` solid shell) with radial fan pleats; starts folded forward over the bud and **lifts & reflexes backward** as `unfurl` goes `0 → 1`.
     - **Wings (×2)**: Left & right cupped side petals flanking the keel, spreading slightly as `unfurl` increases.
     - **Keel**: Curved boat-like lower petal tucked between the wings.

5. **Cathedral Bells Flower (3D Fluted Hanging Bell)**:
   - **Calyx**: 5-lobed ruffled leafy saucer collar at the base (`u ≈ 0`).
   - **Corolla Bell**: Solid-walled tubular-campanulate cup (`40` circumferential segments × `14` axial rings, inner + outer wall connected at the rim!):
     - Radius profile swells from narrow neck into wide campanulate bell, strongly modulated by `cos(5 * θ)` longitudinal pleats and 5 rounded scalloped rim lobes that flare and recurve outward as `unfurl → 1`!
     - At `unfurl → 0`, the rim pinches inward into a tight 5-ribbed pointed lantern bud!
   - **Pistil & Stamens**: Central curved slender style + 5 curved filaments tipped with tiny sculpted ellipsoidal anthers, extending cleanly out of the bell throat as `unfurl > 0.35`.

6. **Common Ivy Umbel**:
   - Swollen hemispherical receptacle + 9–11 slender tapered radiating pedicels + tiny 5-faceted dome florets/berries at each tip; pedicels elongate and fan outward as `unfurl: 0 → 1`.

7. **Sculpted Buds (`kind === 'bud'`)**:
   - Pointed teardrop/ovoid closed mesh with 3–5 subtle twisted longitudinal petal seams + miniature hugging 5-sepal basal cup.

### 3.7 Tapered 3D Stems & Helical Tendrils (`src/geo/stems3d.js`)
- Swept circular/slightly fluted cross-section (`8–10` radial segments for leaders/canopy, `6` for laterals/petioles/tendrils) along the Bishop frame up to `arcLength = u * stem.len`.
- Radius at arc fraction `s ∈ [0, 1]` along the currently grown segment:
  - Base-to-tip taper + temporal hardening behind the growing tip so fresh shoots start slender and thicken gracefully as the vine ages.
  - Smooth rounded/pointed **apical shoot tip cap** closing the growing tip (and closed base cap so stems are watertight!).
- **Sweet Pea Tendrils**:
  - Parameterized as a 3D tapered filament transitioning smoothly into a tight 3D helix (`2.5–4.5` coils, slight organic wobble).
  - As `u` grows from `0 → 1`, the tendril first reaches outward nearly straight, then coils progressively tighter from mid-shaft to tip (`coilProgress = smoothstep(0.22, 1.0, u)`), creating unmistakable botanical coiling motion!

---

## 4. Monochrome Studio Viewer & Fieldbook UI

### 4.1 Monochrome Presentation Presets (Strictly ONE Vine Color per Preset)
1. **Alabaster** (default): Warm matte plaster vine (`#e8e3d8`, `roughness: 0.84`, `metalness: 0.0`) against warm archival gallery stone (`#f4f2eb`) with soft floor shadows.
2. **Chiaroscuro**: Crisp bone-white matte sculpture (`#efede7`, `roughness: 0.80`) against deep forest-obsidian charcoal (`#141817`) with dramatic raking key + delicate rim lighting.
3. **Charcoal**: Deep matte graphite/slate sculpture (`#363a38`, `roughness: 0.86`) against pale crisp paper (`#f7f6f1`) — the 3D counterpart to Underleaf's e-ink study!

### 4.2 Lighting Rig
- Procedural studio softbox environment via `PMREMGenerator` + `RoomEnvironment` (subtle intensity ~0.35 so shadows stay rich and sculptural, never washed out).
- **Key `DirectionalLight`**: Upper-front-left, `2048×2048` `PCFSoftShadowMap`, tight shadow frustum fitted to the active armature bounds, carefully tuned `shadow.bias` and `shadow.normalBias` to eliminate shadow acne on thin leaves.
- **Hemisphere Fill Light**: Subtle cool sky / warm bounce fill.
- **Rim `DirectionalLight`**: Subtle grazing backlight from rear-right to separate thin leaves and coiled tendrils from the background.
- **Ground Shadow Catcher**: Soft `ShadowMaterial` plane beneath `column` and `arch` (`opacity: 0.14–0.22`).

### 4.3 Controls & Export
- **Top masthead**: `Underleaf` mark + `3D` subtitle, `Method` modal explaining the single-color 3D sculptural growth pipeline.
- **Specimen index**: Common ivy (*Hedera helix*), Sweet pea (*Lathyrus odoratus*), Cathedral bells (*Cobaea scandens*).
- **Form**: `Column`, `Arch`, `Sprig` (plus camera smoothly frames each form; `Reset view` and `Turntable` buttons in plate corner, plus `Support` toggle to show/hide subtle ghost armature).
- **Monochrome study**: `Alabaster`, `Chiaroscuro`, `Charcoal`.
- **Variation**: Seed badge + `New seed` button.
- **Growth bar**: Play/Pause/Replay button, smooth `0% → 100%` scrubber (`Sprout · Climbing · Mature`), speed toggle (`0.5× / 1× / 2×`).
- **3D Model Export**: Export the **exact visible growth stage** as:
  - `.glb` (glTF Binary — universal 3D web/Blender/viewer format, preserving named groups `Stems`, `Leaves`, `Flowers`, `Buds`, `Tendrils` and the single matte material)
  - `.stl` (binary STL — ready for 3D printing / CAD)
  - `.obj` (Wavefront OBJ — universal mesh interchange)
- **Live specimen metrics** (subtle mono readout): stems, organs, triangles.

---

## 5. Verification Criteria

1. `node scripts/verify-geo.mjs` runs cleanly across all `3 species × 3 forms` at `growth = 0.25, 0.6, 1.0`:
   - Zero NaN/Infinity vertices or normals.
   - Strictly monotonic stem/organ growth counts and bounding volume from `0 → 1`.
   - Non-zero, well-proportioned bounding boxes matching each armature.
   - Zero orphaned terminal petioles; 3D spacing solver actively prevents severe leaf overlap.
2. `node scripts/export.mjs` exports valid non-empty `.obj` and `.stl` (and `.glb`) files.
3. `npm run build` succeeds with zero errors or warnings.
4. Visual browser inspection confirms unmistakable botanical identity of ivy, sweet pea, and cathedral bells purely from single-color 3D shape, smooth 60fps growth playback, crisp leaf veins & flower sculpture, and clean UI.
