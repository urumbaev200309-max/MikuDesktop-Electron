// Решатели головоломок (порт движков телефона): крестики-нолики, «4 в ряд», судоку. Работают офлайн.
const norm = c => (c === 'X' || c === 'x' || c === '1' ? 1 : c === 'O' || c === 'o' || c === '0' || c === '2' ? 2 : 0);

function tictactoe(txt) {
  const [boardTxt, turnTxt] = String(txt).split('|'); const raw = [...boardTxt.replace(/[\s/]/g, '')];
  if (raw.length !== 9) return 'Нужно 9 клеток (X, O, .) — например "X.O/.X./..O|X"';
  const b = raw.map(norm); const a = b.filter(v => v === 1).length, o = b.filter(v => v === 2).length;
  const me = norm((turnTxt || '').trim()[0]) || (a <= o ? 1 : 2);
  const L = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const win = bd => { for (const [x, y, z] of L) if (bd[x] && bd[x] === bd[y] && bd[y] === bd[z]) return bd[x]; return 0; };
  const mm = (bd, p, d) => { const w = win(bd); if (w) return w === me ? 10 - d : d - 10; if (bd.every(Boolean)) return 0;
    let best = p === me ? -99 : 99; for (let i = 0; i < 9; i++) if (!bd[i]) { bd[i] = p; const s = mm(bd, 3 - p, d + 1); bd[i] = 0; best = p === me ? Math.max(best, s) : Math.min(best, s); } return best; };
  let bi = -1, bs = -999; for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = me; const s = mm(b, 3 - me, 1); b[i] = 0; if (s > bs) { bs = s; bi = i; } }
  return bi < 0 ? 'Ходов нет' : `Ход: клетка ${bi + 1} (строка ${Math.floor(bi / 3) + 1}, столбец ${bi % 3 + 1}), оценка ${bs}`;
}

function connect4(txt) {
  const [boardTxt, turnTxt] = String(txt).split('|'); const raw = [...boardTxt.replace(/[\s/]/g, '')];
  if (raw.length !== 42) return 'Нужно 6 строк по 7 клеток (X, O, .), сверху вниз';
  const b = raw.map(norm); const a = b.filter(v => v === 1).length, o = b.filter(v => v === 2).length; const me = norm((turnTxt || '').trim()[0]) || (a <= o ? 1 : 2);
  const wins = (bd, p) => { for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
    const er = r + dr * 3, ec = c + dc * 3; if (er < 0 || er > 5 || ec < 0 || ec > 6) continue; let n = 0; for (let k = 0; k < 4; k++) if (bd[(r + dr * k) * 7 + c + dc * k] === p) n++; if (n === 4) return true; } return false; };
  const drop = (bd, c, p) => { for (let r = 5; r >= 0; r--) if (!bd[r * 7 + c]) { bd[r * 7 + c] = p; return r; } return -1; };
  const score = (bd, p) => { let s = 0; for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
    const er = r + dr * 3, ec = c + dc * 3; if (er < 0 || er > 5 || ec < 0 || ec > 6) continue; let m = 0, q = 0; for (let k = 0; k < 4; k++) { const v = bd[(r + dr * k) * 7 + c + dc * k]; if (v === p) m++; else if (v) q++; }
    if (!q) s += [0, 1, 4, 20][m] || 0; if (!m) s -= [0, 1, 4, 24][q] || 0; } return s + (bd[3 + 7 * 5] === p ? 3 : 0); };
  const order = [3, 2, 4, 1, 5, 0, 6]; const dl = Date.now() + 2500;
  const nm = (bd, p, d, al, be) => { if (Date.now() > dl) return 0; if (d === 0) return score(bd, p) - score(bd, 3 - p); let best = -1e9, any = false;
    for (const c of order) { if (bd[c]) continue; any = true; const r = drop(bd, c, p); const s = wins(bd, p) ? 100000 + d : -nm(bd, 3 - p, d - 1, -be, -al); bd[r * 7 + c] = 0; if (s > best) best = s; if (best > al) al = best; if (al >= be) break; } return any ? best : 0; };
  let best = -1, bs = -1e9; for (let d = 2; d <= 9 && Date.now() < dl; d++) { let cb = -1, cs = -1e9; for (const c of order) { if (b[c]) continue; const r = drop(b, c, me);
      const s = wins(b, me) ? 100000 + d : -nm(b, 3 - me, d - 1, -1e9, 1e9); b[r * 7 + c] = 0; if (s > cs) { cs = s; cb = c; } } if (Date.now() <= dl && cb >= 0) { best = cb; bs = cs; } }
  return best < 0 ? 'Ходов нет' : `Ход: бросить в столбец ${best + 1} (слева направо), оценка ${bs}`;
}

function sudoku(txt) {
  const raw = [...String(txt).replace(/[^0-9._]/g, '')]; if (raw.length !== 81) return 'Нужно 81 символ (цифры, пустые — точка)';
  const g = raw.map(ch => (/\d/.test(ch) ? +ch : 0)); const rows = Array(9).fill(0), cols = Array(9).fill(0), box = Array(9).fill(0);
  for (let i = 0; i < 81; i++) if (g[i]) { const bit = 1 << g[i], r = Math.floor(i / 9), c = i % 9; if ((rows[r] | cols[c] | box[Math.floor(r / 3) * 3 + Math.floor(c / 3)]) & bit) return 'В условии есть конфликт'; rows[r] |= bit; cols[c] |= bit; box[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= bit; }
  const dl = Date.now() + 4000;
  const solve = () => { if (Date.now() > dl) return false; let bi = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) { const r = Math.floor(i / 9), c = i % 9, m = ~(rows[r] | cols[c] | box[Math.floor(r / 3) * 3 + Math.floor(c / 3)]) & 0x3fe; let n = 0; for (let x = m; x; x &= x - 1) n++; if (n < bc) { bc = n; bi = i; bm = m; if (n <= 1) break; } }
    if (bi < 0) return true; const r = Math.floor(bi / 9), c = bi % 9, bx = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v++) { const bit = 1 << v; if (!(bm & bit)) continue; g[bi] = v; rows[r] |= bit; cols[c] |= bit; box[bx] |= bit; if (solve()) return true; g[bi] = 0; rows[r] &= ~bit; cols[c] &= ~bit; box[bx] &= ~bit; } return false; };
  if (!solve()) return 'Решения нет (или не нашлось за 4 секунды)';
  return Array.from({ length: 9 }, (_, r) => g.slice(r * 9, r * 9 + 9).join('')).join('\n');
}
function solve(kind, text) { const k = String(kind || '').toLowerCase(); if (/tic|крест/.test(k)) return tictactoe(text); if (/connect|4|ряд/.test(k)) return connect4(text); if (/sudo|судок/.test(k)) return sudoku(text); return 'Поддерживаются: tictactoe, connect4, sudoku'; }
module.exports = { solve, tictactoe, connect4, sudoku };
