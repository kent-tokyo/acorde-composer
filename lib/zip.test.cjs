const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { zip, crc32, uniqueNames } = require('../src/zip.js');

test('a stored ZIP lists every file with its size and checksum', () => {
  const data = Buffer.from(
    zip([
      { name: 'ピアノ.musicxml', data: '<score/>' },
      { name: 'b.mid', data: [77, 84] },
    ]),
  );
  const end = data.length - 22;
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  assert.equal(data.readUInt16LE(end + 10), 2);
  const directory = data.readUInt32LE(end + 16);
  assert.equal(data.readUInt32LE(directory), 0x02014b50);
  assert.equal(data.readUInt32LE(0), 0x04034b50);
  assert.equal(data.readUInt32LE(14), zlib.crc32('<score/>'));
  assert.equal(crc32(Buffer.from('abc')), zlib.crc32('abc'));
  const start = 30 + data.readUInt16LE(26);
  assert.equal(data.subarray(start, start + 8).toString(), '<score/>');
});

test('parts with the same name get their own file', () => {
  assert.deepEqual(uniqueNames(['Piano', 'piano', 'Piano'], 'mid'), ['Piano.mid', 'piano 2.mid', 'Piano 3.mid']);
});

test('an .mxl file is compressed and reads back as its MusicXML', async () => {
  const { mxl } = require('../src/zip.js');
  const { musicXmlFromMxl } = await import('../src/host/mxl.js');
  const xml = `<score-partwise>${'<measure/>'.repeat(200)}</score-partwise>`;
  const bytes = await mxl(xml);
  assert.ok(bytes.length < xml.length);
  assert.equal(await musicXmlFromMxl(bytes), xml);
});
