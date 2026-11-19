# Underleaf

Three growing pixel-art vine studies. Serve the fieldbook with `python3 -m http.server 8000 --directory dist`.

## Use a vine on a website

Copy `vine-frame.js`, `vines.js`, `eink-png.js`, `specimens.js`, `spacing.js`, and `organs.js` from `dist/` into the same public directory. Load the component once and put ordinary HTML inside it.

```html
<script type="module" src="/plants/vine-frame.js"></script>
<style>
  .plant-panel {
    display: grid;
    place-items: center;
    min-height: 16rem;
    padding: 3.5rem;
    background: #19281f;
    color: #f4f3df;
    text-align: center;
  }
</style>
<vine-frame class="plant-panel" species="ivy" placement="frame" growth="0.82">
  <h2>The winter garden</h2>
</vine-frame>
```

`species` accepts `ivy`, `pea`, or `bell`. Use `placement="frame"` for a rectangular border, or `placement="text"` for arcing sprays around a short central inscription. Set `appearance="light"` for color on pale backgrounds or `appearance="eink"` for black ink on white paper. Animate or scrub by changing `growth` between `0` and `1`. The border follows the host's dimensions, leaves links and controls clickable, and exports the current stage with `toBlob(callback)`. Color exports have a transparent background. E-ink exports are opaque, one-bit grayscale PNGs with a white background.

The lower-level `drawVine(canvas, options)` function accepts `appearance: 'eink'` and supports `layout: 'sprig'` for small cuttings. The two frame compositions and cutting are separately grown for each species.

## Regenerate the plants

Run `node simulation/grow.mjs` from this directory. The CPU solver generates the versioned specimen data in `dist/specimens.js`; the browser only needs the six browser modules. The fieldbook itself is buildless.
