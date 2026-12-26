// A ZIP archive without compression, enough to hand over several parts at once.
(function initZip(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeZip = api;
})(typeof globalThis === 'object' ? globalThis : this, function zipFactory() {
  'use strict';

  const TABLE = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // `fields` are [byteLength, value] pairs, written little-endian.
  function record(fields) {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
    let offset = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(offset, value, true);
      else view.setUint32(offset, value, true);
      offset += size;
    }
    return new Uint8Array(view.buffer);
  }

  async function deflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // A compressed MusicXML (.mxl) file holding `xml`.
  async function mxl(xml) {
    const container = '<?xml version="1.0" encoding="UTF-8"?>\n<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>\n';
    const files = [
      { name: 'META-INF/container.xml', data: container },
      { name: 'score.musicxml', data: xml },
    ];
    for (const file of files) {
      const plain = new TextEncoder().encode(file.data);
      Object.assign(file, { data: await deflate(plain), crc: crc32(plain), size: plain.length });
    }
    return zip(files);
  }

  // `files` are { name, data } with data as a string or bytes. Data that is
  // already deflated comes with the `crc` and `size` of what it unpacks to.
  function zip(files) {
    const encoder = new TextEncoder();
    const chunks = [];
    const directory = [];
    let offset = 0;
    for (const file of files) {
      const name = encoder.encode(file.name);
      const data = typeof file.data === 'string' ? encoder.encode(file.data) : Uint8Array.from(file.data);
      // Version 2.0, UTF-8 names, stored, dated 1980-01-01.
      const common = [
        [2, 20],
        [2, 0x0800],
        [2, file.size === undefined ? 0 : 8],
        [2, 0],
        [2, 0x21],
        [4, file.crc ?? crc32(data)],
        [4, data.length],
        [4, file.size ?? data.length],
        [2, name.length],
        [2, 0],
      ];
      chunks.push(record([[4, 0x04034b50], ...common]), name, data);
      directory.push(record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
      offset += 30 + name.length + data.length;
    }
    const size = directory.reduce((sum, chunk) => sum + chunk.length, 0);
    const end = record([
      [4, 0x06054b50],
      [2, 0],
      [2, 0],
      [2, files.length],
      [2, files.length],
      [4, size],
      [4, offset],
      [2, 0],
    ]);
    const output = new Uint8Array(offset + size + end.length);
    let position = 0;
    for (const chunk of [...chunks, ...directory, end]) {
      output.set(chunk, position);
      position += chunk.length;
    }
    return output;
  }

  // Parts may share a name; files in one archive may not.
  function uniqueNames(stems, extension) {
    const used = new Set();
    return stems.map((stem) => {
      let name = `${stem}.${extension}`;
      for (let number = 2; used.has(name.toLowerCase()); number++) name = `${stem} ${number}.${extension}`;
      used.add(name.toLowerCase());
      return name;
    });
  }

  return { zip, mxl, crc32, uniqueNames };
});
