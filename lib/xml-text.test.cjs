const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src/host/xml-text.js')));
const document = (encoding) => `<?xml version="1.0" encoding="${encoding}"?>\n<score-partwise><work><work-title>Étude</work-title></work></score-partwise>`;
const utf16 = (text, bom, bigEndian) => {
  const body = Buffer.from((bom ? '\ufeff' : '') + text, 'utf16le');
  return new Uint8Array(bigEndian ? body.swap16() : body);
};

test('MusicXML is decoded from UTF-16 with or without a byte order mark', async () => {
  const { decodeXml } = await load();
  const xml = document('UTF-16');
  for (const bom of [true, false]) for (const bigEndian of [true, false]) assert.equal(decodeXml(utf16(xml, bom, bigEndian)), xml, `bom ${bom}, big endian ${bigEndian}`);
});

test('MusicXML follows its declaration and falls back to UTF-8', async () => {
  const { decodeXml } = await load();
  assert.equal(decodeXml(new Uint8Array(Buffer.from(document('ISO-8859-1'), 'latin1'))), document('ISO-8859-1'));
  assert.equal(decodeXml(new Uint8Array(Buffer.from(`\ufeff${document('UTF-8')}`))), document('UTF-8'));
  assert.equal(decodeXml(new Uint8Array(Buffer.from(document('no-such-encoding')))), document('no-such-encoding'));
  // Re-saved as UTF-8 by a tool that left the old declaration.
  assert.equal(decodeXml(new Uint8Array(Buffer.from(document('UTF-16')))), document('UTF-16'));
});
