// Reads the MusicXML document inside a compressed .mxl file.
import { decodeXml } from './xml-text.js';

// The engine's own limit for an unpacked entry. A few hundred KB of ZIP can
// otherwise unpack to hundreds of MB.
export const MAX_ENTRY_BYTES = 32 * 1024 * 1024;

async function inflate(bytes, limit) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const chunks = [];
  let size = 0;
  // Leaving the loop early cancels the stream.
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('the .mxl file unpacks to more than Composer reads');
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export async function musicXmlFromMxl(bytes, { limit = MAX_ENTRY_BYTES } = {}) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('not a ZIP file');
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true); index += 1) {
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const local = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.set(name, async () => {
      const data = bytes.subarray(start, start + size);
      return decodeXml(method === 8 ? await inflate(data, limit) : data);
    });
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  const container = await entries.get('META-INF/container.xml')?.();
  const rootFile = container?.match(/full-path="([^"]+)"/)?.[1];
  const read = entries.get(rootFile);
  if (!read) throw new Error('the .mxl file has no MusicXML document');
  return read();
}
