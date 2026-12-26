// Decodes the bytes of a MusicXML document. Besides UTF-8, exporters such as
// Sibelius write UTF-16, and older files declare a single-byte or Japanese
// encoding, so the byte order mark and the XML declaration decide.
function encodingOf(bytes) {
  const [a, b, c, d] = bytes;
  if (a === 0xff && b === 0xfe) return 'utf-16le';
  if (a === 0xfe && b === 0xff) return 'utf-16be';
  if (a === 0xef && b === 0xbb && c === 0xbf) return 'utf-8';
  // No byte order mark: "<?" in two-byte units.
  if (a === 0x3c && b === 0 && c === 0x3f && d === 0) return 'utf-16le';
  if (a === 0 && b === 0x3c && c === 0 && d === 0x3f) return 'utf-16be';
  const head = String.fromCharCode(...bytes.subarray(0, 200));
  return head.match(/^<\?xml[^>]*?encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/)?.[1] || 'utf-8';
}

export function decodeXml(bytes) {
  let decoder;
  try {
    decoder = new TextDecoder(encodingOf(bytes));
  } catch {
    decoder = new TextDecoder();
  }
  // A "UTF-16" declaration on bytes that are not two-byte units is wrong.
  if (decoder.encoding.startsWith('utf-16') && bytes[0] === 0x3c && bytes[1] !== 0) decoder = new TextDecoder();
  return decoder.decode(bytes);
}
