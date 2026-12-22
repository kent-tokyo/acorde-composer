// Practice mode: repeat a passage, starting slowly and speeding up each time.
(function initPractice(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordePractice = api;
})(typeof globalThis === 'object' ? globalThis : this, function practiceFactory() {
  'use strict';
  const percent = (pass) => Math.min(100, 60 + 10 * pass);
  const tempo = (base, pass) => Math.round((base * percent(pass)) / 100);
  return { percent, tempo };
});
