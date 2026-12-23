// Minimal `node:path` for the browser host bundle (POSIX semantics on file names).
function basename(value, ext) {
  const base =
    String(value ?? '')
      .split(/[\\/]/)
      .pop() || '';
  return ext && base.endsWith(ext) ? base.slice(0, -ext.length) : base;
}
function extname(value) {
  const base = basename(value);
  const index = base.lastIndexOf('.');
  return index > 0 ? base.slice(index) : '';
}
module.exports = { basename, extname, sep: '/' };
