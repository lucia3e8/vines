# Underleaf 3D — Rev 4 (`3d-rev4`): Apple AirTag Blossom-Vine Case

Revision 4 imports a dimensionally accurate **Apple AirTag 3D file (`public/models/apple-airtag.glb`)** into the studio and grows our chunky, multi-size 5-petal blossom vines directly around it as a **sculptural, 3D-printable AirTag keychain case** — calibrated to the airy, vine-visible **~30%-rev3 aesthetic sweet spot** with a dedicated, reinforced **metal keychain ring eyelet** at the top.

*(Previous revisions remain preserved at git tags/branches `3d-rev1`, `3d-rev2`, and `3d-rev3`.)*

---

## 1. Imported Apple AirTag 3D File (`public/models/apple-airtag.glb`)

### 1.1 Exact Physical Engineering Dimensions
- **Outer Diameter**: `31.90 mm` (`R = 15.95 mm`)
- **Total Thickness**: `8.00 mm` (`Z ∈ [-4.00 mm, +4.00 mm]`)
- **Coordinate System & Scale**:
  - `1 studio unit = 10.0 mm` (so `AirTag` diameter = `3.19` units, thickness = `0.80` units).
  - Upright keychain orientation: circular disc lies in the `XY` plane, centered at `(0, 0, 0)`, glossy white polycarbonate front facing `+Z`, polished stainless-steel battery cap facing `-Z`, keychain loop at 12 o'clock (`+Y`).
- **Two-Part Realistic AirTag `.glb` (`scripts/make-airtag-glb.mjs` → `public/models/apple-airtag.glb`)**:
  - **`AirTag_Body`**: Axisymmetric closed solid matching the AirTag's pebble-lens profile — smoothly rounded perimeter waist (`R_waist ≈ 3.1 mm`), gently domed white front face (`+Z` apex at `+4.00 mm`), curving around the edge into the circular recessed step on the back (`Ø 26.0 mm`). PBR material: glossy white polycarbonate (`#f6f6f3`, `roughness: 0.14`, `metalness: 0.0`).
  - **`AirTag_MetalCap`**: Axisymmetric closed solid for the polished stainless-steel back battery cover (`Ø 25.8 mm`, gently domed to `-4.00 mm` with a crisp micro-bevel seam groove against the white body). PBR material: polished stainless steel (`#d9dde2`, `metalness: 0.94`, `roughness: 0.15`).
- **Real File Import in Viewer (`src/viewer/scene.js`)**:
  - Loaded directly from `/models/apple-airtag.glb` via Three.js `GLTFLoader` (converting mm → studio units automatically if imported in mm, or normalizing to exact `3.19 × 3.19 × 0.80` studio units).
  - Also supports an **`Import AirTag`** button (accepting `.glb`, `.gltf`, `.stl`, `.obj` via `GLTFLoader`/`STLLoader`/`OBJLoader`) so the user can swap in any custom AirTag CAD file anytime!
  - Includes a subtle, toggleable **reference brushed-steel split keychain ring** (`Ø 26 mm` outer, `2.2 mm` wire thickness) passing cleanly through the top eyelet so you immediately see how the metal ring hangs and clears the flowers.
  - Both the imported AirTag and metal keychain ring are **visual reference meshes only** — toggleable on/off in the plate toolbar, and **excluded** from `.STL` / `.OBJ` / `.GLB` case exports!

---

## 2. Printable AirTag Case Base & Keychain Eyelet (`src/geo/airtagCase.js`)

Because we aren't worrying about insertion mechanics yet (a clean single-piece continuous shell for visual & sculptural design first), the case base provides a **sleek, continuous, watertight sculptural cradle** that holds the AirTag snugly and anchors every growing vine stem cleanly:

1. **Snug Equatorial Cradle Shell (Open Front & Back Windows)**:
   - Wraps cleanly around the AirTag's `31.9 mm` perimeter with `+0.25 mm` print clearance (`inner equatorial radius = 16.20 mm` = `1.62` studio units).
   - Wall thickness `~1.5 mm` (`0.15` units), outer equatorial radius `~17.7 mm` (`1.77` units).
   - Curves gently inward over both the `+Z` front shoulder and `-Z` back shoulder (`lip reaches inward to radius ~12.4 mm`, leaving clean **`Ø 24.8 mm` circular open windows** on both front and back!) so the glossy white face and polished stainless-steel Apple back cap remain proudly visible and the speaker stays unobstructed!
   - Smooth rounded inner & outer lip edges; strictly closed watertight 2-manifold!
2. **Integrated Top Keychain Ring Eyelet (12 o'clock, `+Y`)**:
   - Seamless sculpted lug/boss rising smoothly from the top of the cradle rim (`y ≈ +1.70` to `+2.82`, i.e. ~`11 mm` tall above the AirTag rim).
   - **Pass-through bore**: Clean circular/rounded hole centered at `(0, +2.24, 0)` with **`Ø 6.8 mm` clear bore** (`inner hole radius = 0.34` units) and sturdy surrounding collar thickness `~2.8 mm` (`outer radius = 0.62` units), axial depth `~6.4 mm` (`Z ∈ [-0.32, +0.32]`), with smooth chamfered/rounded bore edges so a real metal split ring slides through effortlessly!
   - **Strict Keychain Keep-Out Zone**: A hard cylindrical exclusion zone of radius `0.50` units (`Ø 10.0 mm`, extending across all `Z`) centered on `(0, +2.24, 0)` guarantees **NO vine stem or blossom petal ever blocks, crosses, or intrudes into the metal keychain ring opening!**
   - **Strict AirTag Cavity Keep-Out Zone**: No vine stem or blossom petal may intrude inside the AirTag's `31.9 mm × 8.0 mm` interior volume (checked explicitly in `scripts/verify-geo.mjs`!).

---

## 3. Visible-Vine "~30% Sweet Spot" Blossom-Vine Choreography (`airtag` Form)

Lucia noted that `3d-rev3` looks best around **~30% growth**, where the sculptural climbing vines are clearly visible weaving underneath and between multi-size 5-petal blossoms rather than being buried under a solid carpet.

We bake that exact sculptural sweet spot directly into the **`airtag`** form:
- **Vine Choreography (`src/sim/armatures.js`)**:
  - **4 graceful intertwining vines** (`radius ~0.11–0.14` units = `2.2–2.8 mm` diameter at 1:1 mm scale!) rooting cleanly into the cradle rim near 6–7 o'clock and climbing upward around both the left and right edges of the AirTag, weaving gently across the `+Z` front bezel shoulder, wrapping over the `-Z` back bezel shoulder, and terminating gracefully as they embrace the left and right shoulders of the top keychain eyelet (stopping strictly clear of the eyelet bore!).
  - **Asymmetric Underleaf rhythm**: One crescent side (e.g. lower-left climbing to upper-left shoulder) is slightly fuller with a pair of weaving parallel vines and lush overlapping hero-to-baby blossoms; the opposite side (right flank) carries a lighter, more sinuous single vine with smaller dainty blossoms so you see **both** the crisp bare sculptural vine curves and the gleaming AirTag framing!
- **Multi-Size Blossoms (`~45–60` total blossoms at `100%` growth — never buried!)**:
  - Strictly the same single chunky 5-petal dimpled blossom from `rev3` (zero leaves, zero tendrils).
  - **4 proportional sizes calibrated to a real `31.9 mm` AirTag**:
    - **Hero blooms (~18%)**: `Ø 10.5–13.0 mm` (`radius 0.52–0.65` units) — statement blossoms perched on the bezel shoulders.
    - **Mid blooms (~34%)**: `Ø 7.2–9.8 mm` (`radius 0.36–0.49` units) — shingling along the weaving vines.
    - **Small blooms (~30%)**: `Ø 5.2–6.8 mm` (`radius 0.26–0.34` units) — nestled beside hero petals and framing the base of the keychain lug.
    - **Baby blooms (~18%)**: `Ø 3.8–4.8 mm` (`radius 0.19–0.24` units) — delicate tucked accents along the lighter right vine and inner bezel edge.
  - **Visible vines preserved**: Spacing leaves intentional breathing pockets along the climbing vines (especially between clusters and on the lighter flank) so the curved stems visibly cradle and connect the blossoms — matching the airy sculptural charm of `rev3 @ 30%` while maturing cleanly across `0% → 100%`!
  - **360° Front + Rim + Back coverage**: Blossoms grow around the outer equator AND tilt gently onto both the front (`+Z`) and back (`-Z`) shoulders so both faces of the AirTag case look finished, balanced, and sculptural when dangling on a keychain!

---

## 4. Export Scale, Studio Defaults & Controls

- **Default form**: **`AirTag`** (alongside `Wrap`, `Column`, `Arch`, `Sprig`), default mood **`Blush`**, default growth **`100%`** (calibrated to the visible-vine sweet spot — and scrubbing `0% → 100%` smoothly grows the vines & blossoms around the AirTag cradle!).
- **Plate tools**:
  - Add **`AirTag` toggle** (shows/hides the imported `apple-airtag.glb` + subtle reference metal keychain ring inside the case, visible only on `AirTag` form, ON by default).
  - Add subtle **`Import 3D`** button (or inside the AirTag form panel) to load a custom `.glb`/`.stl`/`.obj` reference device if desired.
  - Add a quick **`Flip` / Back view** button (or orbit freely) so Lucia can inspect both the white front face and polished stainless-steel back face effortlessly!
- **True 1:1 Millimeter Export for `AirTag`**:
  - On `AirTag`, `1 unit = 10 mm`, so `.STL`, `.OBJ`, and `.GLB` export the **case only** (cradle + keychain eyelet + vines + blossoms, excluding the reference AirTag & metal ring!) at **exact 1:1 physical millimeters** (`~44 × 54 × 15 mm`, lying flat on the build plate or Z-up standing — for an AirTag case, lying flat on its back `minZ = 0` or upright with clear dimensions shown in the sidebar, e.g. `44 × 54 × 15 mm · 1:1 mm watertight STL`!). Let's lay the AirTag case **flat (face-up, `minZ = 0` along the thin thickness axis)** in `.STL`? Wait: lying flat (`Z` = thin thickness ~15 mm, `XY` = 44 × 54 mm) is MUCH easier to 3D print than standing upright on a tiny curved bottom edge! Let's check: yes, flat face-up (`minZ = 0`) is how real AirTag cases are oriented in slicers!
  - Keep the other 4 forms (`Wrap`, `Column`, `Arch`, `Sprig`) exporting at `120 mm` tall Z-up just like `rev3`.

---

## 5. Verification Criteria (`scripts/verify-geo.mjs`)

1. `public/models/apple-airtag.glb` exists, loads cleanly, and measures exact **`31.90 × 31.90 × 8.00 mm`** (`±0.05 mm`).
2. `airtag` form passes across seeds 1–20 at `growth = 0.25, 0.6, 1.0`:
   - Cradle shell + keychain eyelet + every vine + every blossom are closed watertight 2-manifolds with outward normals and zero NaN/Inf.
   - **Zero AirTag cavity intrusion**: No case vertex/blossom pokes inside the `Ø 31.90 mm × 8.00 mm` AirTag keep-out volume!
   - **Zero keychain bore blockage**: No vine stem or blossom vertex enters the `Ø 6.8 mm` pass-through cylinder of the top keychain ring hole!
   - **Single connected piece**: Every vine connects solidly into the cradle shell; every blossom connects solidly to its vine stalk.
   - **Wide size range**: `maxDiameter / minDiameter >= 2.6` with ~40–65 blossoms at 100% (calibrated visible-vine sweet spot!).
   - **1:1 mm STL export** validates cleanly (~40–55 mm real AirTag case dimensions).
3. All existing forms (`wrap`, `column`, `arch`, `sprig`) continue passing all checks; `npm run build` finishes with zero warnings/errors.
