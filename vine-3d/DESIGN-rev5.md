# Underleaf 3D — Rev 5 (`3d-rev5`): 88A SLS/MJF TPU Order-Ready AirTag Case

Revision 5 engineers the `3d-rev4` Apple AirTag blossom-vine case specifically for **powder-bed SLS / MJF flexible TPU (Ultrasint TPU01 / Shore 88A–90A)** so you can export the `.STL`, upload it directly to Craftcloud / PCBWay / JLC3DP with **zero DFM warnings**, and **snap a real Apple AirTag in from the back with your thumbs** while keeping the iconic frosted-blossom silhouette intact.

*(Previous revisions remain preserved at git tags/branches `3d-rev1`, `3d-rev2`, `3d-rev3`, and `3d-rev4`.)*

---

## 1. 88A SLS TPU Mechanical & DFM Requirements

| Parameter | `3d-rev4` | `3d-rev5` (88A SLS TPU Target) | Why |
| --- | --- | --- | --- |
| **Front lip window (`+Z`)** | `Ø 24.8 mm` (`lip = 1.24`) | **`Ø 24.8 mm` (`lipFront = 1.24`)** | Locks the AirTag securely from popping out the front; identical front look |
| **Back pop-in window (`-Z`)** | `Ø 24.8 mm` (~29% stretch — too tight) | **`Ø 29.0 mm` (`lipBack = 1.45`)** | Only **~10.0% stretch** over `Ø 31.9 mm` AirTag — textbook 88A TPU thumb-snap insertion with `1.45 mm` 360° retention undercut |
| **Rear insertion corridor (`-Z`)** | Rear blossoms could overhang inside `r < 14.5 mm` | **Clear `Ø 29.2 mm` (`r ≥ 1.46`) rear corridor** | Keeps the flexible back pop-in lip supple & unobstructed so the AirTag glides straight in |
| **Cradle wall thickness** | `1.5 mm` (`0.15`) | **`1.6 mm` (`0.16`)**, smooth rounded lips | Sturdy snap-fit collar that won't tear when stretching in 88A TPU |
| **AirTag pocket clearance** | `0.25 mm` per side | **`0.25 mm` per side** (`≥ 0.22 mm` verified) | Snug, rattle-free fit for slightly powdery SLS TPU surface |
| **Keychain eyelet collar** | `2.8 mm` wall, `6.4 mm` depth | **`3.2 mm` wall (`outer = 0.66`), `7.0 mm` depth (`half = 0.35`)** around **`Ø 6.8 mm` bore** | Resists stretching/elongation under daily key-ring pull in flexible 88A TPU |
| **Smallest baby blossoms** | `Ø 3.8 mm` (`~0.58 mm` petal tips) | **`Ø 5.0–6.0 mm`** with **minimum tip thickness `≥ 0.90 mm`** (`mid-petal ≥ 1.25 mm`) | Passes standard `0.8–1.0 mm` SLS TPU vendor DFM checks cleanly with zero fragile tips |
| **Hero blossoms** | `Ø 10.5–13.0 mm` | **`Ø 11.0–13.5 mm`** (`≥ 2.4×` size contrast preserved!) | Keeps unmistakable multi-size floral rhythm |
| **Vine & pedicel diameters** | Vine `≥ 2.46 mm`, pedicel `≥ 1.56 mm` | **Vine `≥ 2.5 mm`, pedicel `≥ 1.8 mm`** deeply embedded into cradle & blossom bosses | Prevents blossoms from peeling or tearing off when flexing the 88A TPU case |

---

## 2. Exact SDF & Geometry Changes

### 2.1 Asymmetric Cradle Shell (`src/sim/airtag.js`, `src/geo/airtagCase.js`)
- Split `CRADLE.lip` into `CRADLE.lipFront = 1.24` (`Ø 24.8 mm` on `+Z`) and `CRADLE.lipBack = 1.45` (`Ø 29.0 mm` on `-Z`), with `CRADLE.wall = 0.16` (`1.6 mm`).
- In `shellDistance(p)`: select `lipAngle = p[2] >= 0 ? LIP_FRONT_ANGLE : LIP_BACK_ANGLE` smoothly (since `a = atan2(|z|, u)` only approaches `lipAngle` where `|z| > 0`, the front `+Z` and back `-Z` sides meet with $C^\infty$ continuity at the equator `z = 0`!).
- Upgrade `EYELET`: `{ y: 2.26, bore: 0.34, outer: 0.66, half: 0.35, round: 0.11 }`, `KEEP_CLEAR = 0.54` so the `3.2 mm` reinforced collar has smooth filleted bore edges and strong blend fillets into the cradle top.

### 2.2 Rear Pop-In Corridor & 88A Blossom Sizing (`src/sim/armatures.js`, `src/sim/grow3d.js`, `src/sim/spacing3d.js`, `src/geo/organs3d.js`)
- On the `airtag` form:
  - Keep rear (`z < 0`) vine paths hugging the outer bezel perimeter (`r ≥ 1.62` on the outer flank) and reject any blossom placement whose vertices intrude into the back insertion cylinder (`z < -0.15` and `hypot(x, y) < 1.46`, i.e. `Ø 29.2 mm` clear corridor on the back!).
  - Front (`+Z`) blossoms continue framing the `Ø 24.8 mm` front window gracefully just like `3d-rev4`!
  - Raise `airtag` 4-tier blossom radii slightly so every petal clears 88A SLS TPU DFM:
    - Hero: `0.55–0.68` (`Ø 11.0–13.6 mm`)
    - Mid: `0.40–0.51` (`Ø 8.0–10.2 mm`)
    - Small: `0.31–0.38` (`Ø 6.2–7.6 mm`)
    - Baby: `0.25–0.30` (`Ø 5.0–6.0 mm`)
  - In `src/geo/organs3d.js`: enforce a clean printable minimum thickness floor (when `organ.minThick` is set on `airtag`, e.g. `minThick = 0.095` studio units = `0.95 mm`) so small/baby blossoms maintain chunky, rounded `≥ 0.90 mm` petal tips and `≥ 1.25 mm` mid-petal bodies without looking lumpy on hero blooms!
  - Keep vine radius `≥ 0.125` (`≥ 2.5 mm` diameter) and pedicel radius `≥ 0.092` (`≥ 1.84 mm` diameter), embedded solidly into the cradle wall and blossom rear receptacle boss!
- Keep `wrap`, `column`, `arch`, and `sprig` completely unaffected and passing all checks!

### 2.3 Studio UI & Ready-to-Upload Export (`index.html`, `src/app.js`, `scripts/verify-geo.mjs`, `scripts/export.mjs`)
- Update masthead badge to `3D · rev5`.
- Update AirTag export caption to clearly read e.g. `47 × 53 × 17 mm · 1:1 mm · 88A SLS TPU` and refresh Method dialog note to explain the asymmetric `Ø 24.8 mm` front / `Ø 29.0 mm` back snap-in lip and `≥ 0.9 mm` 88A TPU minimum petal thickness.
- Add `exports/` to `vine-3d/.gitignore` and generate a permanent ready-to-upload STL at `vine-3d/exports/airtag-case-88a-tpu-seed7.stl` using `scripts/export.mjs`.
- Update `scripts/verify-geo.mjs` to assert ALL 88A SLS TPU DFM rules across seeds 1–20:
  1. Front window `Ø 24.8 mm` (`±0.2 mm`) & back pop-in window `Ø 29.0 mm` (`±0.2 mm`).
  2. Zero case/vine/blossom vertices intruding into the `Ø 29.0 mm` rear insertion corridor (`z < -0.25`, `r < 1.445`).
  3. AirTag cavity clearance `≥ 0.20 mm` everywhere.
  4. Keychain eyelet bore `Ø 6.8 mm` clear and collar thickness `≥ 3.0 mm`.
  5. Measured axial petal tip thickness `≥ 0.85 mm` on EVERY single blossom across seeds 1–20!
  6. Minimum vine diameter `≥ 2.4 mm` and minimum pedicel diameter `≥ 1.7 mm`.
  7. Watertight closed 2-manifolds, outward normals, single connected piece, and `maxDiameter / minDiameter >= 2.2`.
