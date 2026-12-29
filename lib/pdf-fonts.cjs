// The fonts print pages and PDFs are set in. Edwin, MuseScore's text font, comes
// first; Noto Sans for other alphabets and Japanese are always loaded as fallbacks. The Chinese and Korean fonts are large, so they
// are fetched only for a score the first two cannot set.
const BASE_FONTS = ['Edwin-Roman.otf', 'NotoSans-Regular.ttf', 'NotoSansJP-Regular.ttf'];
const CHINESE_FONT = 'NotoSansSC-Regular.ttf';
const KOREAN_FONT = 'NotoSansKR-Regular.ttf';

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/;
const HAN = /[\u2e80-\u2fdf\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{3ffff}]/u;
const KANA = /[\u3040-\u30ff]/;
const MISSING_GLYPH = /no glyph/i;

/**
 * The fonts to try when the base fonts lack a character of `text`, fallbacks in
 * order; null when no other font would help. Shared ideographs keep their
 * Japanese shapes in a score with kana, and take Chinese shapes without it.
 */
function widerFonts(text) {
  const han = HAN.test(text);
  const hangul = HANGUL.test(text);
  if (!han && !hangul) return null;
  const [edwin, latin, japanese] = BASE_FONTS;
  const chinese = han ? [CHINESE_FONT] : [];
  const korean = hangul ? [KOREAN_FONT] : [];
  const ideographs = KANA.test(text) ? [japanese, ...chinese] : [...chinese, japanese];
  return [edwin, latin, ...ideographs, ...korean];
}

/**
 * Runs `attempt(fontNames)` with the base fonts, and once more with wider ones
 * if a character has no glyph. `remembered` (a Set) keeps which kinds of text
 * needed them, so an edited score does not fail first every time.
 */
async function withFonts(text, attempt, remembered = new Set()) {
  const wider = widerFonts(text);
  const kind = wider?.join();
  if (wider && remembered.has(kind)) return attempt(wider);
  try {
    return await attempt(BASE_FONTS);
  } catch (error) {
    if (!wider || !MISSING_GLYPH.test(String(error?.message ?? error))) throw error;
    const result = await attempt(wider);
    remembered.add(kind);
    return result;
  }
}

module.exports = { BASE_FONTS, CHINESE_FONT, KOREAN_FONT, widerFonts, withFonts };
