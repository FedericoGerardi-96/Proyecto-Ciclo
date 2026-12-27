import { readLogoImage } from './logo-image.js';

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(bytes);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

/** JPEG con un segmento APP0 y una tabla Huffman (C4) antes de las medidas. */
function jpeg(width: number, height: number): Buffer {
  const sof = Buffer.from([0xff, 0xc2, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc4, 0, 6, 9, 9, 9, 9, 0xff]),
    sof,
  ]);
}

describe('readLogoImage', () => {
  it('lee el formato y las medidas de un PNG y de un JPEG', () => {
    expect(readLogoImage(png(300, 80))).toEqual({ contentType: 'image/png', width: 300, height: 80 });
    expect(readLogoImage(jpeg(640, 480))).toEqual({ contentType: 'image/jpeg', width: 640, height: 480 });
  });

  it.each([
    ['vacío', Buffer.alloc(0)],
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['HTML', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['PNG cortado', png(10, 10).subarray(0, 20)],
    ['PNG sin medidas', png(0, 10)],
    ['JPEG cortado antes de las medidas', jpeg(10, 10).subarray(0, 18)],
    ['JPEG con un segmento de largo inválido', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
  ])('rechaza: %s', (_, bytes) => {
    expect(readLogoImage(bytes)).toBeNull();
  });
});
