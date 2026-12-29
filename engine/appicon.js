// Иконка приложения, которая подстраивается под текущую модель: цвет — из гаммы маскота, а сам маскот
// стоит в уголке чуть наклонённый (рядом с сердечком). Чистый JS: рисует RGBA-буфер и умеет кодировать PNG.
const zlib = require('zlib');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function hexRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, s, l];
}
function hslRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}

/** Самый частый яркий цвет спрайта — как на телефоне (ModelPack.dominantColor). sprite = {w,h,data:RGBA}. */
function dominant(sprite) {
  const { w, h, data } = sprite, step = Math.max(1, Math.floor(Math.min(w, h) / 48)), counts = new Map();
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4; if (data[i + 3] < 200) continue;
    const [, s, l] = rgbHsl([data[i], data[i + 1], data[i + 2]]), v = Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    if (v >= 0.3 && s >= 0.18 && l > 0.08) { const k = (data[i] & 0xF0) << 16 | (data[i + 1] & 0xF0) << 8 | (data[i + 2] & 0xF0); counts.set(k, (counts.get(k) || 0) + 1); }
  }
  let best = null, bn = 0; for (const [k, n] of counts) if (n > bn) { bn = n; best = k; }
  return best == null ? null : [best >> 16 & 255, best >> 8 & 255, best & 255];
}

/** Палитра иконки из акцентного цвета (hex) — по умолчанию бирюзовая, как у Мику. */
function palette(accentRgb, accent2Rgb) {
  const [h, s] = accentRgb ? rgbHsl(accentRgb) : [174, 0.8]; const sat = clamp(s, 0.55, 0.95);
  return {
    top: hslRgb(h, 0.55 * sat + 0.1, 0.17), bot: hslRgb(h, 0.5 * sat + 0.1, 0.07), edge: hslRgb(h, 0.95, 0.72), edge2: hslRgb(h, 0.6, 0.27),
    bubble: hslRgb(h, 0.9, 0.96), bar: hslRgb(h, sat, 0.36), accent2: accent2Rgb || (h > 110 && h < 270 ? hslRgb(h + 160, 1, 0.72) : hslRgb(h - 28, 1, 0.8)),   // к холодной гамме — розовый, к тёплой — светлый соседний тон
     spark: [255, 214, 102]
  };
}

/** Рисует иконку size×size. opts: { accent:'#hex', accent2:'#hex', sprite:{w,h,data} } → Buffer RGBA */
function render(size = 256, opts = {}) {
  const G = 32, sc = size / G, buf = Buffer.alloc(size * size * 4);
  const acc = hexRgb(opts.accent) || (opts.sprite && dominant(opts.sprite)) || null;
  const P = palette(acc, hexRgb(opts.accent2));
  const set = (x, y, c, a = 255) => { if (x < 0 || y < 0 || x >= size || y >= size) return; const i = (y * size + x) * 4; if (a === 255) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255; } else { const k = a / 255, ia = buf[i + 3] / 255; buf[i] = Math.round(c[0] * k + buf[i] * (1 - k)); buf[i + 1] = Math.round(c[1] * k + buf[i + 1] * (1 - k)); buf[i + 2] = Math.round(c[2] * k + buf[i + 2] * (1 - k)); buf[i + 3] = Math.max(buf[i + 3], a); } };
  const cell = (gx, gy, c) => { for (let y = 0; y < sc; y++) for (let x = 0; x < sc; x++) set(Math.floor(gx * sc) + x, Math.floor(gy * sc) + y, c); };
  const inside = (x, y, r) => { // скруглённый квадрат 32×32, радиус r клеток
    const cx = x < r ? r : x > G - 1 - r ? G - 1 - r : x, cy = y < r ? r : y > G - 1 - r ? G - 1 - r : y; return (x - cx) ** 2 + (y - cy) ** 2 <= (r + 0.5) ** 2; };
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    if (!inside(x, y, 7)) continue; const t = y / (G - 1);
    const edge = !inside(x - 1, y, 7) || !inside(x + 1, y, 7) || !inside(x, y - 1, 7) || !inside(x, y + 1, 7), edge2 = !inside(x - 2, y, 6) || !inside(x + 2, y, 6) || !inside(x, y - 2, 6) || !inside(x, y + 2, 6);
    cell(x, y, edge ? P.edge : edge2 ? P.edge2 : P.top.map((v, k) => Math.round(v + (P.bot[k] - v) * t)));
  }
  // речевой пузырь с эквалайзером
  for (let y = 6; y <= 21; y++) for (let x = 5; x <= 26; x++) { const cr = (x < 8 || x > 23) && (y < 9 || y > 18); if (cr && !((x === 5 || x === 26) && (y === 6 || y === 21) ? false : Math.abs((x < 8 ? 8 - x : x - 23)) + Math.abs((y < 9 ? 9 - y : y - 18)) <= 3)) continue; cell(x, y, P.bubble); }
  for (const [x, y] of [[10, 22], [10, 23], [10, 24], [10, 25], [11, 22], [11, 23], [11, 24], [12, 22], [12, 23], [13, 22]]) cell(x, y, P.bubble);
  for (const [bx, bh] of [[8, 4], [11, 8], [14, 5], [17, 9], [20, 6], [23, 3]]) { for (let y = 18 - bh; y <= 18; y++) { cell(bx, y, P.bar); cell(bx + 1, y, P.bar); } cell(bx, 18 - bh, P.accent2); cell(bx + 1, 18 - bh, P.accent2); }
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) cell(24 + dx, 3 + dy, P.spark);
  // сердечко слева внизу
  for (const [x, y] of [[4, 24], [5, 23], [6, 24], [7, 23], [8, 24], [4, 25], [5, 26], [6, 27], [7, 26], [8, 25], [5, 25], [6, 25], [7, 25], [6, 26]]) cell(x + 0, y + 1, P.accent2);
  // маскот в правом нижнем краю: чуть больше сердечка, наклонён вбок
  const sp = opts.sprite;
  if (sp && sp.w > 0 && sp.h > 0) {
    let x0 = sp.w, y0 = sp.h, x1 = -1, y1 = -1;
    for (let y = 0; y < sp.h; y++) for (let x = 0; x < sp.w; x++) if (sp.data[(y * sp.w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 >= x0) {
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, target = 9.5 * sc, k = target / Math.max(bw, bh);  // ≈9,5 клетки против 5 у сердечка
      const ang = -17 * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang), cx = 24.6 * sc, cy = 24.6 * sc, R = Math.ceil(target * 0.95);
      const sample = (u, v) => { // билинейно по премультиплицированным цветам
        u = clamp(u, 0, sp.w - 1.001); v = clamp(v, 0, sp.h - 1.001); const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy; let r = 0, g = 0, b = 0, a = 0;
        for (const [dx, dy, wt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const i = ((iy + dy) * sp.w + ix + dx) * 4, al = sp.data[i + 3] / 255 * wt; r += sp.data[i] * al; g += sp.data[i + 1] * al; b += sp.data[i + 2] * al; a += al; }
        return a > 0 ? [r / a, g / a, b / a, a] : [0, 0, 0, 0];
      };
      const px = [], mask = new Map();
      for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, ux = dx * ca + dy * sa, uy = -dx * sa + dy * ca;    // обратный поворот
        const s = sample(x0 + bw / 2 + ux / k, y0 + bh / 2 + uy / k); if (s[3] > 0.04) { px.push([x, y, s]); mask.set(y * size + x, 1); }
      }
      const ol = Math.max(1, Math.round(sc * 0.55)); // светлая обводка, чтобы маскот не сливался с фоном
      for (let y = Math.floor(cy - R) - ol; y <= cy + R + ol; y++) for (let x = Math.floor(cx - R) - ol; x <= cx + R + ol; x++) {
        if (mask.has(y * size + x)) continue; let near = false;
        for (let oy = -ol; oy <= ol && !near; oy++) for (let ox = -ol; ox <= ol; ox++) if (ox * ox + oy * oy <= ol * ol && mask.has((y + oy) * size + x + ox)) { near = true; break; }
        if (near) set(x, y, P.edge2.map(v => Math.min(255, v + 90)).map((v, i) => Math.round((v + P.bubble[i]) / 2)), 235);
      }
      for (const [x, y, s] of px) set(x, y, [Math.round(s[0]), Math.round(s[1]), Math.round(s[2])], Math.round(clamp(s[3], 0, 1) * 255));
    }
  }
  return buf;
}

/** RGBA → PNG (без внешних библиотек). */
function png(rgba, w, h) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Спрайт из модели miku-model: строки палитры → RGBA (для png-кадров нужен декодер — см. main.js). */
function spriteFromRows(rows, palette) {
  const h = rows.length, w = rows[0].length, data = Buffer.alloc(w * h * 4);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { const c = palette && palette[ch] && hexRgb(palette[ch]); if (c && ch !== '.' && ch !== ' ') { const i = (y * w + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; } }));
  return { w, h, data };
}
module.exports = { render, png, dominant, palette, spriteFromRows, hexRgb };
