const test = require('node:test');
const assert = require('node:assert/strict');
const { BASE_FONTS, widerFonts, withFonts } = require('./pdf-fonts.cjs');

const [text, latin, japanese] = BASE_FONTS;
const chinese = 'NotoSansSC-Regular.ttf';
const korean = 'NotoSansKR-Regular.ttf';

test('wider fonts follow the scripts of the text', () => {
  assert.equal(widerFonts('Allegro ♩ = 120'), null);
  assert.equal(widerFonts('さくら'), null);
  assert.deepEqual(widerFonts('樱花'), [text, latin, chinese, japanese]);
  assert.deepEqual(widerFonts('桜の花'), [text, latin, japanese, chinese]);
  assert.deepEqual(widerFonts('벚꽃'), [text, latin, japanese, korean]);
});

test('wider fonts are tried only after a missing glyph, then used straight away', async () => {
  const tried = [];
  const attempt = async (fonts) => {
    tried.push(fonts.length);
    if (!fonts.includes(chinese)) throw new Error('font measurement failed: font has no glyph for the text cluster');
    return 'pages';
  };
  const remembered = new Set();
  assert.equal(await withFonts('樱', attempt, remembered), 'pages');
  assert.equal(await withFonts('樱', attempt, remembered), 'pages');
  assert.deepEqual(tried, [3, 4, 4]);
  await assert.rejects(withFonts('樱', async () => Promise.reject(new Error('margins'))), /margins/);
  await assert.rejects(withFonts('abc', attempt), /no glyph/);
});
