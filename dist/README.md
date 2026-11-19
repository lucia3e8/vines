# Underleaf vines

A dependency-free browser library for growing pixel-art vines around HTML or drawing them on a canvas. It includes common ivy, sweet pea, and cathedral bells. Each has a frame, a text surround, and a small sprig. Each growth stage can be drawn in color or one-bit e-ink.

## Install from the release

Copy the versioned tarball into your project's `vendor/` directory, then install it from the project root.

```sh
npm install ./vendor/underleaf-vines-1.0.0.tgz
```

Keep the tarball alongside the lockfile when sharing the project. Installation and rendering work offline. The bundle includes the plant data, with no remote fonts, assets, or API calls.

## Wrap HTML with a growing border

Register the element once in your application's browser entry point.

```js
import 'underleaf-vines/element';
```

```html
<style>
  .garden {
    display: grid;
    place-items: center;
    min-height: 16rem;
    padding: 3rem;
    background: #19281f;
    color: #f4f3df;
    text-align: center;
  }
</style>
<vine-frame class="garden" species="ivy" placement="frame" appearance="dark" growth="0.8">
  <h2>The winter garden</h2>
</vine-frame>
```

The border follows the host's size and leaves slotted content selectable and clickable. Set `placement="text"` for two sprays around a short inscription. Change `growth` between `0` and `1` to scrub or animate. For e-ink, use `appearance="eink"` and a white panel with black text. Between updates the element is static.

```js
const frame = document.querySelector('vine-frame');
frame.setAttribute('growth', '0.65');
const png = await new Promise(resolve => frame.toBlob(resolve));
```

The callback receives a PNG Blob, or `null` if encoding fails. The image contains the vine artwork. The HTML inside the frame stays on the page.

## Draw and export an exact-size canvas

```js
import { drawVine, encodeInkPng } from 'underleaf-vines';

const canvas = document.createElement('canvas');
drawVine(canvas, {
  species: 'bell', layout: 'frame', appearance: 'eink',
  growth: 1, width: 800, height: 480, pixelRatio: 1
});
const png = await encodeInkPng(canvas); // 800 × 480, opaque white, one bit per pixel
```

For color, use `appearance: 'dark'` on a dark backdrop or `'light'` on a pale one. Export color with the standard `canvas.toBlob(callback, 'image/png')` to retain transparency. Give a visible canvas a CSS width and height. Call `drawVine` again to change its size or growth stage. Each call clears the previous drawing.

| Canvas option | Values | Default |
| --- | --- | --- |
| `species` | `ivy`, `pea`, `bell` | `ivy` |
| `layout` | `frame`, `text`, `sprig` | `frame` |
| `appearance` | `dark`, `light`, `eink` | `dark` |
| `growth` | Number from 0 (bare) to 1 (mature) | 1 |
| `width`, `height` | Positive dimensions in CSS pixels | Canvas client size |
| `pixelRatio` | Positive backing-store scale, capped at 3 | Device pixel ratio, capped at 3 |
| `seed` | Integer for repeatable leaf-surface and spacing variations within a composition | 0 |

The root module exports `drawVine` and `encodeInkPng`. The `underleaf-vines/element` module registers `<vine-frame>` and exports its `VineFrame` class. Both entry points include TypeScript declarations. In an SSR application, load the element module on the client and draw after mounting the canvas. The browser supplies Canvas 2D and the DOM.

## Use the ZIP without a build step

Extract the browser ZIP to your static assets directory. Keep the JavaScript modules together and import them by URL.

```html
<script type="module">
  import './vine-frame.js';
  import { drawVine } from './underleaf.js';
</script>
```

The archive includes a working example with both entry points, a growth slider, and a one-bit PNG download. To run it, start a static server from the extracted folder and open `http://localhost:8000/examples/basic.html`.

```sh
python3 -m http.server 8000
```
