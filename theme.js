// Тема и имя из miku-model: поле theme {a1,a2,dark} или цвета из палитры (самые используемые «цветные»).
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
const MIKU_THEME = { a1: '#00e5cc', a2: '#ff6fa5', dark: '#0b2d32', bg: '#071c20' };

function deriveTheme(model) {
  if (!model) return { ...MIKU_THEME };
  const t = model.theme;
  if (t && /^#[0-9a-f]{6}$/i.test(t.a1 || t.accent || '')) {
    const a1 = t.a1 || t.accent, a2 = t.a2 || t.accent2 || a1; const [h] = rgb2hsl(hex2rgb(a1));
    return { a1, a2, dark: t.dark || `hsl(${Math.round(h)} 55% 14%)`, bg: t.bg || `hsl(${Math.round(h)} 50% 8%)` };
  }
  const count = {};
  for (const rows of Object.values(model.frames || {})) if (Array.isArray(rows)) for (const row of rows) for (const ch of row) if (ch !== '.' && ch !== ' ') count[ch] = (count[ch] || 0) + 1;
  const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([ch]) => model.palette && model.palette[ch]).filter(c => /^#[0-9a-f]{6}$/i.test(c || ''));
  const vivid = c => { const [, s, l] = rgb2hsl(hex2rgb(c)); return s > 0.35 && l > 0.25 && l < 0.85; };
  const first = ranked.find(vivid); if (!first) return { ...MIKU_THEME };
  const h1 = rgb2hsl(hex2rgb(first))[0];
  const second = ranked.find(c => vivid(c) && Math.abs(rgb2hsl(hex2rgb(c))[0] - h1) > 30 && Math.abs(rgb2hsl(hex2rgb(c))[0] - h1) < 330) || first;
  return { a1: first, a2: second, dark: `hsl(${Math.round(h1)} 55% 14%)`, bg: `hsl(${Math.round(h1)} 50% 8%)` };
}
module.exports = { deriveTheme, MIKU_THEME };
