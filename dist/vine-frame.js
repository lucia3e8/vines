import { drawVine } from './vines.js';
import { encodeInkPng } from './eink-png.js';

/**
 * A growing, transparent border for slotted HTML. The host's size is set by
 * normal CSS layout. Give its contents enough padding to clear the foliage.
 * Species: ivy, pea, bell. Placement: frame, text. Growth: 0 (bare) to 1.
 */
export class VineFrame extends HTMLElement {
  static observedAttributes = ['species', 'placement', 'growth', 'appearance'];
  #canvas;
  #observer;
  #frame = null;

  constructor() {
    super();
    const root = this.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      :host{display:block;position:relative;isolation:isolate}
      :host([appearance="eink"]){background:white;color:black}
      :host([appearance="eink"]) canvas{image-rendering:pixelated}
      canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}
    </style><slot></slot><canvas aria-hidden="true"></canvas>`;
    this.#canvas = root.querySelector('canvas');
    this.#observer = new ResizeObserver(() => this.#schedule());
  }

  connectedCallback() {
    this.#observer.observe(this);
    this.#schedule();
  }
  disconnectedCallback() {
    this.#observer.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }
  attributeChangedCallback() {
    if (this.isConnected) this.#schedule();
  }
  #schedule() {
    if (this.#frame !== null) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = null;
      this.#paint();
    });
  }
  #paint() {
    drawVine(this.#canvas, {
      species:this.getAttribute('species') || 'ivy',
      layout:this.getAttribute('placement') || 'frame',
      growth:this.hasAttribute('growth') ? Number(this.getAttribute('growth')) : 1,
      appearance:this.getAttribute('appearance') || 'dark'
    });
  }
  /** Export only the vine at its current display size and device pixel ratio. */
  toBlob(callback) {
    this.#paint();
    if (this.getAttribute('appearance') === 'eink') {
      encodeInkPng(this.#canvas).then(callback, () => callback(null));
    } else {
      this.#canvas.toBlob(callback, 'image/png');
    }
  }
}
if (!customElements.get('vine-frame')) customElements.define('vine-frame', VineFrame);
