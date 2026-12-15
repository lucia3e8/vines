# Underleaf 3D — Rev 2 (`3d-rev2`): Compact, Printable, Succulent-Chunky Flora

Revision 2 evolves `3d-rev1` (preserved at git tag/branch `3d-rev1`) from airy, delicate plaster studies into **compact, dense, 3D-printable botanical sculptures** whose flowers and foliage are **fleshy, chunky like succulent leaves, nestled close together, and richly abundant** — still expressed **100% through single-color 3D shape** and smoothly growing from `0% → 100%`.

---

## 1. Core Sculptural & Printability Shift (`rev1` → `rev2`)

| Aspect | `3d-rev1` (Airy Plaster) | `3d-rev2` (Printable Succulent Sculpture) |
| --- | --- | --- |
| **Overall form** | Tall, airy, long arching shoots & dangling curtains | Compact, stout, dense, sculptural clusters with wide grounded footing |
| **Stem thickness** | Slender (`0.030–0.042` over height `3.2`) | Stout structural stems (`0.068–0.088` over height `~2.0`, ~2.2–2.8× heavier relative proportion) |
| **Petioles & stalks** | Long, delicate (`0.008–0.012`) | Short, thick, stubby (`0.028–0.045`, length shrunk ~45–55%), nestling organs snugly against stems |
| **Tendrils & stamens** | Hair-thin floating springs & wire filaments | Chunky ceramic-scroll curls hugging the stem; stout sculpted bell pistil/stamen boss |
| **Leaf cross-section** | Thin blade (`0.007–0.016`) pinched to knife-edge margin | Plump fleshy succulent blade (`0.065–0.11×` length) with rounded beveled rim & convex keeled underside |
| **Flower cross-section** | Delicate paper-thin petals (`0.004–0.007`) | **Chunky, succulent-leaf-thick petals & thick-walled bells** (`0.09–0.18×` length) with plump rounded rims & chiseled facet planes |
| **Density & abundance** | Airy spacing (`gap 0.022`, ~15–25% flowering) | **Close-packed, abundant bloom clusters** (~55–80% flowering, multi-flower rosettes/clusters, organs closely nestled/kissing for self-supporting printability) |
| **Print readiness** | Raw Three.js units (~3 units) | Watertight closed 2-manifolds, flat build-plate footing (`y ≥ 0`), `.stl` scaled cleanly to physical **millimeters** (120 mm target height) |

---

## 2. Plump Succulent Shell Geometry (`src/geo/mesh.js`, `src/geo/organs3d.js`)

In `3d-rev1`, `Sheet` collapsed `margin === 1` vertices into a single zero-thickness knife edge (`top = bot = 0`). That creates razor-thin edges that look papery and fail to slice/print cleanly.

### 2.1 Beveled / Rounded Plump Margins (`mesh.js`)
Upgrade the closed-shell builder (or add a dedicated `succulentShell` helper alongside `shell`) so that **margins have real rounded bevel thickness** instead of pinching to a zero-width knife edge:
- Instead of collapsing the perimeter row to a single razor line, keep a clean **perimeter bevel / rolled rim strip** connecting the upper skin perimeter to the lower skin perimeter via a rounded mid-edge ring (`marginThick > 0`, pushed slightly outward along the surface tangent so the rim reads as a tactile, rounded succulent edge!).
- At single-vertex pole tips (such as a succulent leaf apex / mucronate tip), taper smoothly to a crisp, chiseled-yet-solid pointed crown (never an infinitely thin paper spike).
- Every generated organ MUST remain a **strictly closed, watertight 2-manifold with outward-facing normals** (verified by `scripts/verify-geo.mjs`).

### 2.2 Succulent Cross-Section Profile (Used Across All Flowers & Leaves)
Real succulent leaves (*Echeveria*, *Sedum*, *Crassula*, *Graptopetalum*) read unmistakably in monochrome because of three geometric signatures:
1. **Flat-to-gently-cupped upper (adaxial) face** with clean bevel shoulders that catch crisp studio highlights.
2. **Deep, convex, keeled underside (abaxial belly)** — thick fleshy curvature swelling smoothly down to a bold dorsal keel ridge (`bot` is `2.5×–4×` deeper than `top`), giving dramatic weight and shadow depth from side and low angles.
3. **Plump rounded rim & chiseled pointed apex (mucro)**: thick rounded edges transitioning smoothly into a crisp sculptural tip.

### 2.3 Species-Specific `3d-rev2` Organ Sculpture

1. **Common Ivy (*Hedera helix*) — Plump Sculpted Ivy & Abundant Berry-Rosette Umbels**:
   - **Leaves**: Same unmistakable 5-lobed palmate Underleaf silhouette, now **fleshy and succulent-thick** (`thickness ~0.075–0.11×` length, rounded beveled lobe rims, bold sculpted dorsal vein ridges + crisp sunken upper vein channels, pillowed plump lobes). Tightly shingled/imbricated along the compact stems.
   - **Umbels (abundant & chunky!)**: Raised from 10% to **~55% of mature nodes** (and prominent on Sprig too!). Instead of spindly wire pedicels, each umbel is a **dense, sculpted hemispherical rosette/dome** of 9–13 chunky, plump, 5-faceted succulent florets/berries on short thick fused-at-base stalks — kissing tightly together like a carved succulent flowerhead!
   - **Buds**: Fat, chiseled 5-faceted succulent acorn-buds.

2. **Sweet Pea (*Lathyrus odoratus*) — Succulent-Thick Papilionaceous Rosette Clusters**:
   - **Flowers (chunky, succulent-petal, abundant!)**:
     - **Banner**: Thick, fleshy, pillowed heart-shaped hood (`thickness ~0.12–0.17×` length, rounded succulent margins, bold sculptural central crease and broad cupped upper face that lifts & reflexes cleanly as it opens).
     - **Wings (×2)**: Plump, chunky, fleshy lateral succulent petals hugging the keel with rounded edges and cupped cheeks.
     - **Keel**: Thick, solid sculptural boat-prow nestled snugly between the wings.
     - **Calyx**: Thick, fleshy 5-toothed succulent star cup cradling the bloom base.
   - **Paired Leaflets**: Short, stout rachises carrying plump, **jade-plant / *Crassula*-like fleshy oval leaflets** (thick convex keeled undersides, gently V-cupped upper faces, softly beveled edges).
   - **Tendrils**: Short, **chunky sculptural ceramic curls** (`radius ~0.022–0.028`, 1.8–2.5 tight turns hugging close to the shoot) — thick enough to 3D print cleanly without fragile dangling wires!

3. **Cathedral Bells (*Cobaea scandens*) — Thick-Walled Succulent Fluted Lantern Bells**:
   - **Flowers (chunky, abundant, close-clustered!)**:
     - **Corolla Bell**: Chunky, thick-walled sculpted bell (`wall thickness ~0.08–0.11×` length — 5×–8× thicker than `rev1`!), shorter/stouter juicy proportion (`width/length ~0.88–1.05`) with **deeply carved 5-fold flutes** and a **plump, rolled, 5-lobed scalloped rim lip** (resembling a carved alabaster *Cotyledon* / succulent lantern bell!).
     - **Calyx**: A **thick, fleshy 5-petal succulent rosette cap** (like a tiny 5-leaf *Echeveria* star) crowning the base of every bell!
     - **Pistil/Stamen Crown**: Replace the hair-thin wire filaments with a **stout, printable 5-lobed sculptural stamen-and-stigma boss** emerging slightly from the shadowed bell throat!
   - **Leaves**: Compact, **plump succulent serrated leaves** with fleshy rounded marginal teeth, deep midrib groove, thick keeled belly, nestled densely along the shoots.

---

## 3. Compact Printable Armatures & Abundant Clustering (`src/sim/`)

### 3.1 Compact, Self-Supporting Armatures (`src/sim/armatures.js`)
Every form is tightened into a dense, sculptural, desktop-printable silhouette:
- **`column` (Compact Succulent Pillar)**:
  - Tighter cylinder (`R = 0.40`, `H = 2.10`), 3 intertwined stout helical leaders wrapping ~2.0–2.3 turns so they form a dense braided botanical tower, plus 2 short sturdy overhanging upper shoulder clusters (not long floppy 1-unit hanging curtains!).
  - Flared/grounded root bases resting cleanly on `floorY = 0` so the sculpture stands flat on a 3D printer build plate.
- **`arch` (Compact Sculptural Bower)**:
  - Stockier vaulted arch (`span ≈ 2.15`, `height ≈ 1.85`, `z-depth ≈ 0.36`), sturdy twin ascending legs with short spreading grounded root feet on `floorY = 0`, lush upper-left shoulder canopy with short compact overhanging bloom clusters, still preserving Underleaf's signature upper-right breathing gap.
- **`sprig` (Compact Succulent Bouquet Specimen)**:
  - Dense, juicy arching specimen cutting (`~1.15 × 0.95 × 0.65`) with 3–4 short stout laterals bursting with closely packed succulent leaves, abundant flowers, buds, and chunky curls — designed to sit cleanly as a Palm-sized sculptural study or desk print!

### 3.2 Abundant, Close-Together Growth (`src/sim/grow3d.js`, `src/sim/spacing3d.js`)
- **Tighter internodes** (`~0.55–0.65×` of `rev1`) and **shorter, stouter laterals** hugging closer to the armature so the vine reads as one cohesive, lush sculptural mass rather than sparse sticks.
- **Abundant flowering across ALL three species**:
  - `ivy`: ~50–60% of nodes bear plump hemispherical berry-rosette umbels nestled right beside/between the succulent 5-lobed leaves (including on `sprig`!).
  - `pea`: ~70–85% of nodes bear compact clusters of **2–4 chunky succulent blossoms + 1–2 fat buds** on short stout arching stalks, tightly nestled among fleshy paired leaflets!
  - `bell`: ~70–85% of nodes bear short stout drooping racemes of **2–4 thick-walled fluted bells + 1–2 plump 5-ribbed lantern buds**, packed densely along the arches and columns (lower floor clearance threshold so even lower-mid nodes bloom richly!).
- **Close-packing volumetric solver (`spacing3d.js`)**:
  - Tighten OBB spacing margin (`gap` small/negative nesting tolerance, e.g. `-0.015` to `-0.028` relative to organ size!) so neighboring chunky flowers and succulent leaves **nestle right up against and lightly kiss each other** into lush, structurally self-supporting bouquets — while still rejecting deep core-to-core overlaps (using a compact inner-core collision box ~`0.72–0.80×` of outer extents) so every single flower and leaf stays crisp, distinct, and readable!
  - Preserve **zero mid-growth popping**: spacing is still solved once upfront for the mature state, and every organ grows smoothly along `growth ∈ [0, 1]`.

---

## 4. Printable Export & Studio Updates (`src/geo/serialize.js`, `src/viewer/`, `src/app.js`)

1. **Physical Millimeter Scaling for 3D Printing**:
   - In `serialize.js` / `exporters.js` / `scripts/export.mjs`:
     - Export `.stl` scaled cleanly to **physical millimeters** targeting **120 mm height** (configurable via `--height-mm` in CLI, default `120` mm!) and shifted so `minY = 0` (sits flush on the slicer build plate!).
     - Keep `.glb` and `.obj` clean (with optional `--height-mm` or standard sculptural scale) and display the target print dimensions (e.g. `120 mm tall · watertight`) subtly beneath the Export 3D model buttons in the UI!
2. **Stout Grounded Root Footing (`stems3d.js`)**:
   - Primary leader bases (`d = 0` at `floorY = 0`) get a clean flat bottom cap resting at `y = 0` with a gentle sculptural root flare (`1.45×`) so `Column` and `Arch` prints sit solidly on a printer bed!
3. **Subtle Studio Badge & Copy Updates**:
   - Update masthead badge to `3D · rev2` and refresh Field Notes + Method modal copy slightly to reflect the compact, succulent-thick, 3D-printable sculptural form (while keeping the exact calm archival Underleaf aesthetic and all 3 monochrome moods: Alabaster, Chiaroscuro, Charcoal!).
4. **Verification (`scripts/verify-geo.mjs`)**:
   - Keep all watertight 2-manifold, outward-normal, growth-monotonicity, and scrub-speed checks across all 9 species × forms.
   - Add a **printability thickness assertion** verifying minimum stem/petiole radius at 120 mm print height (`≥ 1.2 mm` diameter for all printable stems/petioles/tendrils!) and non-zero flush-grounded bounding boxes (`minY ≥ -1e-4` for `column` and `arch`).
