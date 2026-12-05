// PNG grayscale, one bit per pixel. The default canvas encoder stores RGBA.
const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const crcTable = Uint32Array.from({length: 256}, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

function chunk(type, bytes) {
  const block = new Uint8Array(bytes.length + 12);
  const words = new DataView(block.buffer);
  words.setUint32(0, bytes.length);
  block.set(new TextEncoder().encode(type), 4);
  block.set(bytes, 8);
  let crc = 0xffffffff;
  for (const byte of block.subarray(4, block.length - 4)) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  words.setUint32(block.length - 4, ~crc);
  return block;
}

// A standards-compliant zlib stream for browsers without CompressionStream.
// Stored blocks need little working memory on a monochrome reader.
function storedDeflate(bytes) {
  const blockSize = 65535;
  const out = new Uint8Array(6 + bytes.length + Math.ceil(bytes.length / blockSize) * 5);
  const words = new DataView(out.buffer);
  out.set([0x78, 0x01]);
  let offset = 2;
  for (let i = 0; i < bytes.length; i += blockSize) {
    const size = Math.min(blockSize, bytes.length - i);
    out[offset] = Number(i + size === bytes.length);
    words.setUint16(offset + 1, size, true);
    words.setUint16(offset + 3, ~size, true);
    out.set(bytes.subarray(i, i + size), offset + 5);
    offset += size + 5;
  }
  let a = 1, b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  words.setUint32(offset, (b << 16) | a);
  return out;
}

export async function encodeInkPng(canvas) {
  const {width, height} = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const stride = 1 + Math.ceil(width / 8);
  const rows = new Uint8Array(stride * height);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const start = y * stride + 1; // Each row starts with a zero filter byte.
    for (let x = 0; x < width; x++, p += 4) {
      const darkness = (255 - pixels[p]) * pixels[p + 3] / 255;
      if (darkness < 128) rows[start + (x >>> 3)] |= 0x80 >>> (x & 7);
    }
  }
  const header = new Uint8Array(13);
  const words = new DataView(header.buffer);
  words.setUint32(0, width);
  words.setUint32(4, height);
  header[8] = 1;
  const compressed = typeof CompressionStream === 'function'
    ? new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
    : storedDeflate(rows);
  return new Blob([signature, chunk('IHDR', header), chunk('IDAT', compressed), chunk('IEND', new Uint8Array())], {type:'image/png'});
}
