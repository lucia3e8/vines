export class VineFrame extends HTMLElement {
  /** Export the vine artwork at the current size, independently of the slotted HTML. */
  toBlob(callback: BlobCallback): void;
}

declare global {
  interface HTMLElementTagNameMap {
    'vine-frame': VineFrame;
  }
}
