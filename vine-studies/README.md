# Underleaf

This checkout contains the fieldbook, the reusable **underleaf-vines** browser library, and the source growth simulation.

## Use the library in another project

The versioned npm tarball is in `dist/releases/`. From a consuming project on Selene:

```sh
mkdir -p vendor
cp /home/lucia/growth/vine-studies/dist/releases/underleaf-vines-1.0.0.tgz vendor/
npm install ./vendor/underleaf-vines-1.0.0.tgz
```

Import `underleaf-vines/element` for a responsive HTML border, or import `drawVine` and `encodeInkPng` from `underleaf-vines` for canvas artwork. The [library guide](dist/README.md) covers the API, growth, and color and one-bit PNG export. The [standalone example](dist/examples/basic.html) exercises both interfaces.

## Run the fieldbook

```sh
python3 -m http.server 8000 --directory dist
```

Open `http://localhost:8000/` for the fieldbook, `/?appearance=eink` for e-ink, or `/examples/basic.html` for the minimal integration.

## Build a release

The simulations are checked in. To change the underlying compositions, edit `simulation/grow.mjs` and run `node simulation/grow.mjs`. Consumers only need the browser package.

Set the release version in `dist/package.json`, update the versioned install examples and fieldbook download link, and run:

```sh
npm run package:library
```

This runs `npm pack` on the library manifest and builds `dist/underleaf-renderer.zip` from the same packaged files. The fieldbook, fonts, hosting configuration, and release archives are outside the package allowlist.
