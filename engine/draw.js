// Рисование мышью: SVG/штрихи/картинка → набор мазков по цветам → движения мыши по холсту другого приложения.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', brown: '#8b4513', cyan: '#00ffff', magenta: '#ff00ff', teal: '#008080', navy: '#000080', gold: '#ffd700', silver: '#c0c0c0', maroon: '#800000' };

function parseColor(c) {
  c = String(c || '').trim().toLowerCase();
  if (!c || c === 'none' || c === 'transparent') return null;
  if (NAMED[c]) return NAMED[c];
  let m = c.match(/^#([0-9a-f]{3})$/); if (m) return '#' + [...m[1]].map(x => x + x).join('');
  m = c.match(/^#([0-9a-f]{6})/); if (m) return '#' + m[1];
  m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/); if (m) return '#' + [m[1], m[2], m[3]].map(x => clamp(+x, 0, 255).toString(16).padStart(2, '0')).join('');
  return '#000000';                      // url(#градиент) и прочее — чёрный: для мыши берём основной цвет
}
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgbHex = c => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

// ---------- SVG path → ломаные ----------
function arcPts(x1, y1, rx, ry, phi, fa, fs, x2, y2, out) {
  if (!rx || !ry) { out.push([x2, y2]); return; }
  rx = Math.abs(rx); ry = Math.abs(ry); const p = phi * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const l = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (l > 1) { const s = Math.sqrt(l); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / (den || 1))); if (fa === fs) co = -co;
  const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dth > 0) dth -= 2 * Math.PI; else if (fs && dth < 0) dth += 2 * Math.PI;
  const n = Math.max(6, Math.ceil(Math.abs(dth) / (Math.PI / 24)));
  for (let i = 1; i <= n; i++) { const t = th1 + dth * i / n, x = rx * Math.cos(t), y = ry * Math.sin(t); out.push([cp * x - sp * y + cx, sp * x + cp * y + cy]); }
}
function pathToPolys(d) {
  const polys = []; let cur = null, x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, pc = '';
  const start = (nx, ny) => { cur = { pts: [[nx, ny]], closed: false }; polys.push(cur); sx = nx; sy = ny; };
  const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g; let m;
  const bez = (p0, p1, p2, p3) => { for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t; cur.pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); } };
  while ((m = re.exec(String(d || '')))) {
    const c = m[1], rel = c === c.toLowerCase(), C = c.toUpperCase(), a = (m[2].match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
    if (C === 'Z') { if (cur) { cur.closed = true; x = sx; y = sy; } pc = 'Z'; continue; }
    const need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C]; if (!need) continue;
    for (let i = 0; i + need <= a.length; i += need) {
      const v = a.slice(i, i + need); let c2 = C;
      if (C === 'M' && i > 0) c2 = 'L';
      if (c2 === 'M') { x = (rel ? x : 0) + v[0]; y = (rel ? y : 0) + v[1]; start(x, y); }
      else {
        if (!cur) start(x, y);
        if (c2 === 'L') { x = (rel ? x : 0) + v[0]; y = (rel ? y : 0) + v[1]; cur.pts.push([x, y]); }
        else if (c2 === 'H') { x = (rel ? x : 0) + v[0]; cur.pts.push([x, y]); }
        else if (c2 === 'V') { y = (rel ? y : 0) + v[0]; cur.pts.push([x, y]); }
        else if (c2 === 'C') { const o = rel ? [x, y] : [0, 0], p1 = [o[0] + v[0], o[1] + v[1]], p2 = [o[0] + v[2], o[1] + v[3]], p3 = [o[0] + v[4], o[1] + v[5]]; bez([x, y], p1, p2, p3); px = p2[0]; py = p2[1]; x = p3[0]; y = p3[1]; pc = 'C'; continue; }
        else if (c2 === 'S') { const o = rel ? [x, y] : [0, 0], p1 = pc === 'C' ? [2 * x - px, 2 * y - py] : [x, y], p2 = [o[0] + v[0], o[1] + v[1]], p3 = [o[0] + v[2], o[1] + v[3]]; bez([x, y], p1, p2, p3); px = p2[0]; py = p2[1]; x = p3[0]; y = p3[1]; pc = 'C'; continue; }
        else if (c2 === 'Q' || c2 === 'T') {
          const o = rel ? [x, y] : [0, 0]; let q, e;
          if (c2 === 'Q') { q = [o[0] + v[0], o[1] + v[1]]; e = [o[0] + v[2], o[1] + v[3]]; } else { q = pc === 'Q' ? [2 * x - px, 2 * y - py] : [x, y]; e = [o[0] + v[0], o[1] + v[1]]; }
          for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t; cur.pts.push([u * u * x + 2 * u * t * q[0] + t * t * e[0], u * u * y + 2 * u * t * q[1] + t * t * e[1]]); }
          px = q[0]; py = q[1]; x = e[0]; y = e[1]; pc = 'Q'; continue;
        } else if (c2 === 'A') { const ex = (rel ? x : 0) + v[5], ey = (rel ? y : 0) + v[6]; arcPts(x, y, v[0], v[1], v[2], !!v[3], !!v[4], ex, ey, cur.pts); x = ex; y = ey; }
      }
      pc = c2;
    }
  }
  return polys.filter(p => p.pts.length > 1);
}

// ---------- SVG-разметка → штрихи ----------
function attrs(s) { const o = {}; String(s).replace(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, a, b) => { o[k.toLowerCase()] = a != null ? a : b; return ''; }); if (o.style) o.style.split(';').forEach(p => { const [k, v] = p.split(':'); if (k && v) o[k.trim().toLowerCase()] = v.trim(); }); return o; }
const ell = (cx, cy, rx, ry) => { const p = []; for (let i = 0; i <= 48; i++) { const t = i / 48 * 2 * Math.PI; p.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } return { pts: p, closed: true }; };
function svgToShapes(markup) {
  const root = String(markup).match(/<svg\b([^>]*)>/i), ra = root ? attrs(root[1]) : {};
  let vb = (ra.viewbox || '').split(/[\s,]+/).map(Number); if (vb.length !== 4 || vb.some(Number.isNaN)) vb = [0, 0, parseFloat(ra.width) || 1000, parseFloat(ra.height) || 1000];
  const shapes = []; const re = /<(path|circle|ellipse|rect|line|polyline|polygon)\b([^>]*?)\/?>/gi; let m;
  while ((m = re.exec(markup))) {
    const t = m[1].toLowerCase(), a = attrs(m[2]), n = k => parseFloat(a[k]) || 0; let polys = [];
    if (t === 'path') polys = pathToPolys(a.d);
    else if (t === 'circle') polys = [ell(n('cx'), n('cy'), n('r'), n('r'))];
    else if (t === 'ellipse') polys = [ell(n('cx'), n('cy'), n('rx'), n('ry'))];
    else if (t === 'rect') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); polys = [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], closed: true }]; }
    else if (t === 'line') polys = [{ pts: [[n('x1'), n('y1')], [n('x2'), n('y2')]], closed: false }];
    else { const v = (a.points || '').match(/-?[\d.]+/g) || []; const pts = []; for (let i = 0; i + 1 < v.length; i += 2) pts.push([+v[i], +v[i + 1]]); if (t === 'polygon' && pts.length) pts.push(pts[0]); polys = [{ pts, closed: t === 'polygon' }]; }
    const fill = a.fill === undefined ? '#000000' : parseColor(a.fill), stroke = parseColor(a.stroke);
    if (polys.length) shapes.push({ polys, fill: t === 'line' || t === 'polyline' ? null : fill, stroke, width: parseFloat(a['stroke-width']) || 1, opacity: parseFloat(a.opacity == null ? a['fill-opacity'] : a.opacity) });
  }
  return { w: vb[2], h: vb[3], x0: vb[0], y0: vb[1], shapes };
}

// ---------- заливка штриховкой (чётно-нечётное правило) ----------
function hatch(polys, spacing) {
  const edges = []; let y0 = Infinity, y1 = -Infinity;
  for (const p of polys) for (let i = 0; i + 1 < p.pts.length; i++) { const a = p.pts[i], b = p.pts[i + 1]; if (a[1] === b[1]) continue; edges.push(a[1] < b[1] ? [a, b] : [b, a]); y0 = Math.min(y0, a[1], b[1]); y1 = Math.max(y1, a[1], b[1]); }
  const out = []; let dir = 1;
  for (let y = y0 + spacing / 2; y < y1; y += spacing) {
    const xs = []; for (const [a, b] of edges) if (y >= a[1] && y < b[1]) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    xs.sort((p, q) => p - q);
    const row = []; for (let i = 0; i + 1 < xs.length; i += 2) row.push([[xs[i], y], [xs[i + 1], y]]);
    if (dir < 0) row.reverse().forEach(s => s.reverse()); out.push(...row); dir = -dir;
  }
  return out;
}
const chaikin = (pts, n = 2) => { for (let k = 0; k < n && pts.length > 2; k++) { const r = [pts[0]]; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; r.push([.75 * a[0] + .25 * b[0], .75 * a[1] + .25 * b[1]], [.25 * a[0] + .75 * b[0], .25 * a[1] + .75 * b[1]]); } r.push(pts[pts.length - 1]); pts = r; } return pts; };

/** Любой «арт» → слои [{color, strokes:[[ [x,y]... ]]}] в координатах рисунка + размер {w,h}. brush — толщина кисти в единицах рисунка. */
function artToLayers(art, brush) {
  const layers = new Map(); const add = (c, pts) => { if (pts.length < 2) return; if (!layers.has(c)) layers.set(c, []); layers.get(c).push(pts); };
  let w = 1000, h = 1000;
  if (art.svg) {
    const sv = svgToShapes(art.svg); w = sv.w; h = sv.h;
    for (const s of sv.shapes) {
      const polys = s.polys.map(p => ({ ...p, pts: p.pts.map(q => [q[0] - sv.x0, q[1] - sv.y0]) }));
      if (s.fill && !art.nohatch) hatch(polys.filter(p => p.pts.length > 2), Math.max(brush * 0.85, 0.5)).forEach(st => add(s.fill, st));
      if (s.stroke) polys.forEach(p => add(s.stroke, p.pts));
      else if (s.fill) polys.forEach(p => add(s.fill, p.pts));          // контур цветом заливки — ровный край
    }
  }
  for (const st of art.strokes || []) { const c = parseColor(st.color) || '#000000'; const pts = (st.pts || []).filter(p => Array.isArray(p) && p.length >= 2).map(p => [+p[0], +p[1]]); add(c, st.smooth === false ? pts : chaikin(pts)); }
  return { layers: [...layers].map(([color, strokes]) => ({ color, strokes })), w, h };
}

// ---------- картинка → слои (квантование цветов + строки) ----------
function quantize(rgba, n, k) {
  const total = n, step = Math.max(1, Math.floor(total / 5000)), sample = [];
  for (let i = 0; i < total; i += step) sample.push([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
  sample.sort((a, b) => lum(a) - lum(b));
  let cen = Array.from({ length: k }, (_, i) => sample[Math.floor((i + .5) * sample.length / k)].slice());
  const near = c => { let bi = 0, bd = 1e9; for (let j = 0; j < cen.length; j++) { const d = (c[0] - cen[j][0]) ** 2 + (c[1] - cen[j][1]) ** 2 + (c[2] - cen[j][2]) ** 2; if (d < bd) { bd = d; bi = j; } } return bi; };
  for (let it = 0; it < 6; it++) { const acc = cen.map(() => [0, 0, 0, 0]); for (const c of sample) { const j = near(c); acc[j][0] += c[0]; acc[j][1] += c[1]; acc[j][2] += c[2]; acc[j][3]++; } cen = cen.map((c, j) => acc[j][3] ? [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]] : c); }
  const idx = new Uint8Array(n); for (let i = 0; i < n; i++) idx[i] = near([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
  return { pal: cen, idx };
}
function imageToLayers(img, o = {}) {
  const { w, h, data } = img, k = clamp(o.colors || 8, 2, 24), { pal, idx } = quantize(data, w * h, k);
  const count = new Array(k).fill(0); for (let y of [0, h - 1]) for (let x = 0; x < w; x++) count[idx[y * w + x]]++; for (let x of [0, w - 1]) for (let y = 0; y < h; y++) count[idx[y * w + x]]++;
  let bg = count.indexOf(Math.max(...count)); if (lum(pal[bg]) < 215) bg = -1;                 // белый фон не рисуем — холст и так чистый
  const maxS = o.maxStrokes || 2600; let st = Math.max(1, Math.round(o.step || 1));
  const build = s => pal.map((c, j) => ({ j, c })).filter(e => e.j !== bg).sort((a, b) => lum(b.c) - lum(a.c)).map(({ j, c }) => {
    const strokes = []; let dir = 1;
    for (let y = Math.floor(s / 2); y < h; y += s) {
      const row = []; let x = 0;
      while (x < w) { if (idx[y * w + x] !== j) { x++; continue; } let e = x; while (e + 1 < w && idx[y * w + e + 1] === j) e++; row.push([[x, y], [e + 1, y]]); x = e + 1; }
      if (dir < 0) row.reverse().forEach(q => q.reverse()); strokes.push(...row); dir = -dir;
    } return { color: rgbHex(c), strokes };
  }).filter(l => l.strokes.length);
  let layers = build(st); while (layers.reduce((a, l) => a + l.strokes.length, 0) > maxS && st < 12) layers = build(++st);
  return { layers, w, h };
}

/** Вписать рисунок (w×h) в прямоугольник экрана {x,y,w,h} с сохранением пропорций → слои в пикселях экрана. */
function fit(art, rect) {
  const s = Math.min(rect.w / art.w, rect.h / art.h), ox = rect.x + (rect.w - art.w * s) / 2, oy = rect.y + (rect.h - art.h * s) / 2;
  return art.layers.map(l => ({ color: l.color, strokes: l.strokes.map(st => st.map(p => [Math.round(ox + p[0] * s), Math.round(oy + p[1] * s)])) }));
}

/** Исполнитель. ctl — Control (polyline), setColor(hex) — смена цвета в приложении (опц.), signal — AbortSignal. */
async function paint(ctl, layers, o = {}) {
  let n = 0; const total = layers.reduce((a, l) => a + l.strokes.length, 0);
  for (const l of layers) {
    if (o.signal && o.signal.aborted) break;
    if (o.setColor) await o.setColor(l.color);
    for (const st of l.strokes) {
      if (o.signal && o.signal.aborted) return { done: n, total, aborted: true };
      await ctl.polyline(st, o.delay || 3); n++;
      if (o.progress && n % 25 === 0) o.progress(n, total);
    }
  }
  return { done: n, total };
}
module.exports = { parseColor, pathToPolys, svgToShapes, hatch, chaikin, artToLayers, imageToLayers, fit, paint, quantize, hexRgb, rgbHex, sleep };
