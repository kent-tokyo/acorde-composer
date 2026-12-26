// Which of the formats Composer opens a file is. The content decides where it
// can (a MEI file named .xml, say), the extension otherwise.

export const EXTENSIONS = Object.freeze({
  musicxml: ['musicxml', 'xml'],
  mxl: ['mxl'],
  midi: ['mid', 'midi', 'kar'],
  abc: ['abc'],
  mscz: ['mscz'],
  mscx: ['mscx'],
  gp: ['gp', 'gp3', 'gp4', 'gp5', 'gpx'],
  mei: ['mei'],
  kern: ['krn'],
  pae: ['pae'],
});

export const ALL_EXTENSIONS = Object.freeze(Object.values(EXTENSIONS).flat());

// Formats handled by the engine's `import_score_report`; Composer does not save
// back to them.
export const IMPORTED = new Set(['mscz', 'mscx', 'gp', 'mei', 'kern', 'pae']);

// Read as text in the browser; the others reach the engine as bytes.
export const TEXT = new Set(['musicxml', 'abc']);

const ascii = (bytes, start, end) => String.fromCharCode(...bytes.subarray(start, end));

// The names in a ZIP's central directory.
function zipNames(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) return [];
  const names = [];
  let offset = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true) && offset + 46 <= bytes.length; index += 1) {
    const length = view.getUint16(offset + 28, true);
    names.push(new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + length)));
    offset += 46 + length + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  return names;
}

// The root element of an XML document, looking past its declaration, doctype
// and comments. UTF-16 is read too.
function xmlRoot(bytes) {
  const head = bytes.subarray(0, 8192);
  const utf16 = head[0] === 0xff || head[0] === 0xfe ? (head[0] === 0xff ? 'utf-16le' : 'utf-16be') : head[1] === 0 ? 'utf-16le' : head[0] === 0 ? 'utf-16be' : null;
  const text = new TextDecoder(utf16 || 'utf-8').decode(head);
  if (!/^\ufeff?\s*</.test(text)) return null;
  return text.replace(/<!--[\s\S]*?-->/g, '').match(/<(?![?!])([\w.-]+:)?([\w.-]+)/)?.[2] || null;
}

function sniff(bytes) {
  if (ascii(bytes, 0, 4) === 'MThd') return 'midi';
  if (ascii(bytes, 0, 3) === 'BCF' || ascii(bytes, 1, 19) === 'FICHIER GUITAR PRO') return 'gp';
  if (ascii(bytes, 0, 2) === 'PK') {
    const names = zipNames(bytes);
    if (names.includes('Content/score.gpif')) return 'gp';
    if (names.some((name) => name.endsWith('.mscx'))) return 'mscz';
    return names.includes('META-INF/container.xml') ? 'mxl' : null;
  }
  const root = xmlRoot(bytes);
  if (root === 'mei') return 'mei';
  if (root === 'museScore') return 'mscx';
  return root === 'score-partwise' || root === 'score-timewise' ? 'musicxml' : null;
}

/** The format of the file called `name` holding `bytes`. */
export function detectFormat(name, bytes) {
  const extension = (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  const named = Object.keys(EXTENSIONS).find((format) => EXTENSIONS[format].includes(extension));
  // MusicXML is what a file that cannot be told apart is read as.
  return sniff(bytes) || named || 'musicxml';
}
