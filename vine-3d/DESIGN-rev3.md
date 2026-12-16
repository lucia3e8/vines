# Underleaf 3D — Rev 3 (`3d-rev3`): Single-Blossom Multi-Size Encrusted Vines

Revision 3 distills the entire sculptural language down to **one single kind of chunky 5-petaled blossom (zero leaves, zero tendrils, zero mixed flower types)** growing abundantly along 3D vines in a **wide multi-scale range of sizes**, layered and shingled tightly to mimic the reference image (`/Users/lucia/.gemini/antigravity/brain/221092ca-88ab-4621-869d-b679db25bffa/.user_uploaded/media_1797375161597_12f5775a.jpg`).

*(Previous revisions remain preserved at git tags/branches `3d-rev1` and `3d-rev2`.)*

---

## 1. Visual Target (From the Reference Photo)

1. **One pure blossom silhouette**: Every organ on the plant is the **same chunky 5-petaled star-sakura flower** — no leaves, no tendrils, no secondary berry/bell/pea species.
2. **Blossom geometry** (closed watertight 2-manifold solid):
   - **5-fold radial star/blossom contour**: 5 plump, softly pointed/ovate-triangular petals with crisp V-sinuses cutting ~45–50% inward toward the center so the 5-pointed flower shape stays unmistakably legible even when flowers densely overlap.
   - **Chunky frosted-resin / succulent thickness**: Substantial fleshy thickness throughout (`~0.18–0.24×` outer radius at the body, tapering smoothly to a plump rounded/beveled petal rim `~0.10–0.14×` radius — zero knife-edge margins!).
   - **Dimpled dish center**: Petals flare outward in a gentle shallow cup (`~14°–28°`) with pillowed upper midlines sloping down into a **distinct soft circular central dimple / tiny sunken stamen-pit** — creating that unmistakable soft central shadow dot visible on every blossom in the reference image!
   - **Stout rear receptacle boss**: Smooth thick tapered rear base connecting seamlessly into a short stubby stem/pedicel embedded in the vine (100% single-piece watertight printable, zero floating flowers).
   - **Subtle organic per-blossom individuality**: Tiny deterministic variation in petal plumpness, cup angle, slight wavy petal tilt, and full `[0, 2π)` in-plane roll so adjacent flowers interlock organically rather than looking grid-stamped.
   - **Living 3D growth unfolding (`unfurl: 0 → 1`)**: Starts as a plump closed 5-lobed succulent star-bud (petals folded steeply ~65°–75° around the center) and smoothly opens outward into its wide 5-petal dish face as it expands to its own assigned mature size.

3. **Wide range of mature sizes (~3.8× diameter span!)**:
   - Flowers do **NOT** mature to a uniform size. Instead, every vine grows a rich hierarchical mixture across 4 size tiers:
     - **Hero blooms (~18%)**: `radius 0.21–0.28` (~16–22 mm diameter at 120 mm print height), standing slightly prouder on the outer surface.
     - **Mid blooms (~34%)**: `radius 0.13–0.19` (~10–15 mm), overlapping around and beneath hero petals.
     - **Small blooms (~30%)**: `radius 0.085–0.125` (~6.5–9.5 mm), nestling tightly into gaps between larger flowers.
     - **Baby filler blooms (~18%)**: `radius 0.058–0.082` (~4.5–6.5 mm), tucking into small crevices and peeking out from beneath big petals.
   - Because the 3D spacing solver places largest blooms first and progressively fills remaining space with medium, small, and baby blooms, the vine naturally develops the **frothy, multi-scale, shingled floral blanket** seen in the reference photo!

4. **Shingled / Imbricated Depth Layering**:
   - Every blossom faces broadly **outward** (`outwardDir(p)` + organic `±25°` tilt jitter) with random in-plane roll.
   - **Radial elevation tiering**: Larger hero blooms sit slightly further out along `outwardDir` on slightly longer stout stalks; smaller filler blooms sit snugger to the vine stems. That way big petals cleanly overhang and shingle *over* smaller blossoms without colliding core-to-core!
   - **Tight inner-core packing (`spacing3d.js`)**: Reserve a tight inner-core disk/cylinder (`~0.50–0.58×` of outer petal radius, thin axial height) so outer petal tips naturally **overlap and shingle like floral scales** while blossom centers remain cleanly separated and distinct!

5. **Growing 3D Vines & 4 Printable Forms (`src/sim/armatures.js`)**:
   - The underlying vines remain stout, structural, and grow continuously from `0% → 100%` along twist-free Bishop frames, then burst into shingled layers of multi-size 5-petal blossoms along dense internodes and short radiating branchlets so the vine is heavily encrusted in flowers (while subtle vine structure remains visible underneath and during early growth!).
   - Four printable 3D forms:
     1. **`wrap` (default — Floral Cushion / Wrap)**: Intertwining vines spiraling closely around a compact, rounded horizontal pillow/cuff silhouette (`width ~2.1, height ~1.45, depth ~1.15`, grounded flat on `floorY = 0`), directly echoing the dense encrusted silhouette of the reference photo!
     2. **`arch` (Floral Arch)**: Unified crowned archway (left and right leaders intertwined across the crown so it prints as one single connected piece on flat flared feet).
     3. **`column` (Floral Pillar)**: Compact braided cylindrical tower (`R ~0.38, H ~2.05`, flat grounded feet) encrusted 360° in shingled multi-size blossoms.
     4. **`sprig` (Floral Cluster / Cutting)**: Intimate, close-up sculptural branch bursting with large, medium, and baby 5-petal blossoms — ideal for inspecting the dimpled centers, chunky rounded petal rims, and unfolding animation up close!

6. **Single-Color Frosted Blush Aesthetic (`src/viewer/scene.js`)**:
   - Default monochrome study: **`Blush`** — single uniform frosted sakura-pink (`#f3bdcc`) matte-translucent-feel `MeshPhysicalMaterial` (`roughness: 0.70`, `metalness: 0`, subtle `sheen: 0.45`, `sheenRoughness: 0.72`, `sheenColor: #fff2f6`, `clearcoat: 0`) under soft bright studio lighting on a clean pure-white gallery backdrop (`#fbfaf9`) — capturing the soft powdery frosted-resin glow and delicate rose shadows between overlapping petals in the reference photo!
   - Also keep **`Alabaster`**, **`Chiaroscuro`**, and **`Charcoal`** monochrome studies so the exact same single-color geometry can be studied in warm stone plaster, dark dramatic relief, or matte graphite.

7. **Clean Focused UI & Slicer-Ready Print Export (`index.html`, `src/app.js`, `src/viewer/exporters.js`)**:
   - Masthead badge: `3D · rev3`.
   - Remove the old 3-species selector (Ivy / Sweet Pea / Cathedral Bells) since there is now **one single flower type and zero leaves**!
   - Clean sidebar controls:
     - **3D Form**: `Wrap`, `Column`, `Arch`, `Sprig` (with clean architectural icons)
     - **Monochrome Study**: `Blush`, `Alabaster`, `Chiaroscuro`, `Charcoal`
     - **Variation**: Seed readout + `New seed` / `Reset seed`
     - **Export 3D Model**: `.GLB`, `.STL` (120 mm tall, Z-up, `minZ = 0` flush on build plate), `.OBJ` + single-line print dimensions (`W × H × D mm · Z-up watertight STL`)
     - **Mesh Readout**: `STEMS`, `BLOSSOMS`, `SIZE RANGE` (e.g. `5–21 mm`), `TRIANGLES` — all fitting cleanly above the fold at 1440×960!
   - Keep full growth scrubbing & playback (`0% → 100%`, `0.5× / 1× / 2×`), `Support` ghost wireframe toggle, `Turntable`, `Reset view`, `Expand plate`, and updated `Method` modal.

---

## 2. Verification Criteria (`scripts/verify-geo.mjs`)

1. All 4 forms (`wrap`, `arch`, `column`, `sprig`) pass across multiple seeds at `growth = 0.25, 0.6, 1.0`:
   - Zero leaves, zero tendrils, 100% of organs are the single 5-petal blossom type (`kind === 'flower'`).
   - Verified wide mature size ratio: `maxDiameter / minDiameter >= 2.8` on every form!
   - Every blossom & stem is a closed watertight 2-manifold with outward normals, zero NaN/Inf, zero unjoined floating blossoms, zero premature blossoms before their stalk arrives.
   - Unified connected printable structure on `arch` (leaders overlap across crown) and flush grounded base (`minY ≈ 0`) on `wrap`, `arch`, and `column`.
   - Minimum printable stem/pedicel diameter `>= 1.2 mm` at 120 mm print height.
   - Z-up 120 mm `.stl` export validated cleanly; `npm run build` succeeds with zero warnings/errors.
