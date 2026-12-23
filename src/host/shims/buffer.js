// Minimal `Buffer` for helpers shared with the desktop host. Only the calls
// those helpers make are supported: Buffer.from(ArrayBuffer | ArrayLike | string).
const encoder = new TextEncoder();
export const Buffer = {
  from(value) {
    if (typeof value === 'string') return encoder.encode(value);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return Uint8Array.from(value);
  },
  isBuffer() {
    return false;
  },
  byteLength(value) {
    return typeof value === 'string' ? encoder.encode(value).byteLength : value.byteLength;
  },
};
