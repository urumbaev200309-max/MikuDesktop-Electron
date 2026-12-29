// Настоящие движки для модулей (из телефонной версии): Stockfish по протоколу UCI и встроенные решатели настольных игр.
// Движок думает сам — модель только читает позицию с экрана и делает ход.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const TAG = 'sf_17.1';
const REL = `https://github.com/official-stockfish/Stockfish/releases/download/${TAG}/`;

/** Какие сборки Stockfish подходят этой системе (от самой быстрой к самой совместимой). */
function candidates(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return ['stockfish-windows-x86-64-avx2.zip', 'stockfish-windows-x86-64-sse41-popcnt.zip', 'stockfish-windows-x86-64.zip'];
  if (platform === 'darwin') return arch === 'arm64' ? ['stockfish-macos-m1-apple-silicon.tar'] : ['stockfish-macos-x86-64-avx2.tar', 'stockfish-macos-x86-64-sse41-popcnt.tar', 'stockfish-macos-x86-64.tar'];
  return arch === 'arm64' ? ['stockfish-android-armv8.tar'] : ['stockfish-ubuntu-x86-64-avx2.tar', 'stockfish-ubuntu-x86-64-sse41-popcnt.tar', 'stockfish-ubuntu-x86-64.tar'];
}

// ───────────────────────── Шахматы: FEN и клетки ─────────────────────────
function normalizeFen(raw) {
  const f = String(raw || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!f.length) return { error: 'пустой FEN' };
  const def = ['', 'w', '-', '-', '0', '1']; while (f.length < 6) f.push(def[f.length]);
  const rows = f[0].split('/');
  if (rows.length !== 8) return { error: `в FEN должно быть 8 горизонталей через «/», найдено ${rows.length}` };
  for (let i = 0; i < 8; i++) {
    let n = 0;
    for (const ch of rows[i]) { if (/[1-8]/.test(ch)) n += +ch; else if (/[pnbrqkPNBRQK]/.test(ch)) n++; else return { error: `лишний символ «${ch}» в FEN` }; }
    if (n !== 8) return { error: `горизонталь ${8 - i} даёт ${n} клеток вместо 8` };
  }
  const cnt = c => [...f[0]].filter(x => x === c).length;
  if (cnt('K') !== 1 || cnt('k') !== 1) return { error: 'в FEN должно быть ровно по одному королю каждого цвета' };
  if (/[Pp]/.test(rows[0] + rows[7])) return { error: 'пешка на крайней горизонтали — позиция считана неверно' };
  if (f[1] !== 'w' && f[1] !== 'b') return { error: 'чей ход: нужно w или b' };
  return { fen: f.slice(0, 6).join(' ') };
}
/** Центр клетки в тех же координатах, что у рамки доски (board = [x,y,x2,y2]); flip — чёрные снизу. */
function squareCenter(sq, board, flip) {
  const f = sq.charCodeAt(0) - 97, r = sq.charCodeAt(1) - 49;
  if (!(f >= 0 && f < 8 && r >= 0 && r < 8) || !board) return null;
  const w = (board[2] - board[0]) / 8, h = (board[3] - board[1]) / 8;
  return { x: Math.round(board[0] + (flip ? 7 - f + 0.5 : f + 0.5) * w), y: Math.round(board[1] + (flip ? r + 0.5 : 7 - r + 0.5) * h) };
}

// ───────────────────────── Stockfish (UCI) ─────────────────────────
class Stockfish {
  /** dir — папка движков в userData; log(msg) — необязательно */
  constructor(dir) { this.dir = dir; this.proc = null; this.buf = ''; this.waiters = []; this.lines = []; this.lastUse = 0; this.idleT = null; this.chain = Promise.resolve(); }
  get meta() { try { return JSON.parse(fs.readFileSync(path.join(this.dir, 'stockfish.json'), 'utf8')); } catch (_) { return null; } }
  /** Путь к бинарнику: установленный модулем → переменная MIKU_STOCKFISH → системный stockfish из PATH. */
  binary() {
    const m = this.meta; if (m && m.path && fs.existsSync(m.path)) return m.path;
    if (process.env.MIKU_STOCKFISH && fs.existsSync(process.env.MIKU_STOCKFISH)) return process.env.MIKU_STOCKFISH;
    for (const d of String(process.env.PATH || '').split(path.delimiter)) {
      for (const n of process.platform === 'win32' ? ['stockfish.exe'] : ['stockfish', 'stockfish-ubuntu-x86-64-avx2']) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return p; } catch (_) {} }
    }
    return null;
  }
  installed() { return !!this.binary(); }

  // --- процесс и разбор строк ---
  _feed(chunk) {
    this.buf += chunk; const parts = this.buf.split(/\r?\n/); this.buf = parts.pop();
    for (const l of parts) { this.lines.push(l); }
    this._wake();
  }
  _wake() {
    for (const w of [...this.waiters]) {
      while (this.lines.length) { const l = this.lines.shift(); if (w.on) w.on(l); if (l.startsWith(w.prefix)) { clearTimeout(w.t); this.waiters.splice(this.waiters.indexOf(w), 1); w.res(l); break; } }
      if (!this.waiters.includes(w)) break;
    }
  }
  _wait(prefix, ms, on) { return new Promise(res => { const w = { prefix, on, res, t: setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); res(null); }, ms) }; this.waiters.push(w); this._wake(); }); }
  _send(s) { try { this.proc.stdin.write(s + '\n'); } catch (_) {} }
  alive() { return !!(this.proc && this.proc.exitCode === null && !this.proc.killed); }

  async _start(bin) {
    if (this.alive() && this.bin === bin) return null;
    this.shutdown();
    return new Promise(async resolveStart => {
      let p;
      try { p = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); } catch (e) { return resolveStart('не удалось запустить движок: ' + e.message); }
      let failed = null; p.on('error', e => { failed = e.message; this._wake(); });
      p.on('exit', () => { if (this.proc === p) this.proc = null; });
      p.stdout.setEncoding('utf8'); p.stdout.on('data', c => this._feed(c)); p.stderr.on('data', () => {});
      p.stdin.on('error', () => {});
      this.proc = p; this.bin = bin; this.buf = ''; this.lines = [];
      this._send('uci');
      let poll; const ok = await Promise.race([this._wait('uciok', 20000), new Promise(r => { poll = setInterval(() => { if (failed || !this.alive()) r(null); }, 100); })]);
      clearInterval(poll);
      if (!ok) { const why = failed || 'не ответил на UCI (не подходит этому процессору?)'; this.shutdown(); return resolveStart('движок ' + why); }
      const threads = Math.max(1, Math.min(8, os.cpus().length - 1 || 1));
      this._send(`setoption name Threads value ${threads}`);
      this._send('setoption name Hash value 256');
      this._send('setoption name UCI_LimitStrength value false');   // полная сила, без ограничения Elo
      this._send('setoption name Skill Level value 20');
      this._send('setoption name MultiPV value 1');
      this._send('isready');
      if (!(await this._wait('readyok', 30000))) { this.shutdown(); return resolveStart('движок завис при запуске (грузит нейросеть)'); }
      resolveStart(null);
    });
  }
  shutdown() {
    clearTimeout(this.idleT); this.idleT = null;
    for (const w of this.waiters.splice(0)) { clearTimeout(w.t); w.res(null); }
    if (this.proc) { try { this.proc.stdin.write('quit\n'); } catch (_) {} const p = this.proc; setTimeout(() => { try { p.kill(); } catch (_) {} }, 400); }
    this.proc = null; this.lines = []; this.buf = '';
  }
  _idle() { clearTimeout(this.idleT); this.idleT = setTimeout(() => this.shutdown(), 180000); if (this.idleT.unref) this.idleT.unref(); }

  /** Анализ позиции. Запросы идут по очереди. @returns {best, depth, score, pv, error, over} */
  analyze(fenRaw, movetime = 3000) {
    const job = this.chain.then(() => this._analyze(fenRaw, movetime), () => this._analyze(fenRaw, movetime));
    this.chain = job.catch(() => {}); return job;
  }
  async _analyze(fenRaw, movetime) {
    const n = normalizeFen(fenRaw); if (n.error) return { error: 'Плохой FEN: ' + n.error };
    const bin = this.binary(); if (!bin) return { error: 'Stockfish не установлен — установи модуль «Шахматы» в настройках.' };
    for (let attempt = 1; attempt <= 2; attempt++) {
      const err = await this._start(bin); if (err) return { error: err };
      this.lines = []; let dep = 0, score = '', pv = '', nodes = 0;
      this._send('ucinewgame'); this._send(`position fen ${n.fen}`);
      const mt = Math.max(200, Math.min(30000, movetime | 0 || 3000));
      this._send(`go movetime ${mt}`);
      const l = await this._wait('bestmove', mt + 25000, s => {
        if (s.startsWith('info ') && s.includes(' pv ') && s.includes(' score ')) {
          const t = s.split(' '), after = k => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : undefined; };
          if (after('depth')) dep = +after('depth'); if (after('nodes')) nodes = +after('nodes');
          const si = t.indexOf('score'); if (si >= 0) { const v = +t[si + 2]; score = t[si + 1] === 'mate' ? `мат в ${Math.abs(v)} (${v > 0 ? 'в пользу стороны, чей ход' : 'против стороны, чей ход'})` : `${v >= 0 ? '+' : ''}${(v / 100).toFixed(2)} пешки (для стороны, чей ход)`; }
          pv = t.slice(t.indexOf('pv') + 1, t.indexOf('pv') + 9).join(' ');
        }
      });
      this.lastUse = Date.now(); this._idle();
      if (!l) { this.shutdown(); if (attempt === 1) continue; return { error: 'движок не ответил вовремя' }; }
      const p = l.split(' '), best = p[1];
      if (!best || best === '(none)' || best === '0000') return { over: true, score, depth: dep };
      const pi = p.indexOf('ponder');
      return { best, ponder: pi >= 0 ? p[pi + 1] : '', depth: dep, score, pv, nodes, fen: n.fen };
    }
    return { error: 'движок недоступен' };
  }

  /** Установка: скачивает официальный релиз Stockfish, распаковывает, проверяет запуск. onProgress(текст, 0..1) */
  async install(onProgress = () => {}, fetchFn) {
    fetchFn = fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (this.installed() && !process.env.MIKU_FORCE_INSTALL) { const e = await this.selfTest(); if (!e) return { ok: true, already: true }; }
    if (!fetchFn) return { error: 'нет сетевого модуля (нужен Node 18+)' };
    fs.mkdirSync(this.dir, { recursive: true });
    const errs = [];
    for (const name of candidates()) {
      const tmp = path.join(this.dir, 'dl-' + name), out = path.join(this.dir, 'stockfish-' + TAG);
      try {
        onProgress(`Скачиваю ${name}…`, 0);
        const res = await fetchFn(REL + name, { redirect: 'follow' });
        if (!res.ok) { errs.push(`${name}: HTTP ${res.status}`); continue; }
        const total = +res.headers.get('content-length') || 80e6; let got = 0;
        const src = Readable.fromWeb(res.body); src.on('data', c => { got += c.length; onProgress(`Скачиваю Stockfish… ${Math.round(got / 1048576)} МБ`, Math.min(0.9, got / total * 0.9)); });
        await pipeline(src, fs.createWriteStream(tmp));
        onProgress('Распаковываю…', 0.92);
        fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
        await new Promise((ok, bad) => execFile('tar', ['-xf', tmp, '-C', out], { timeout: 120000, windowsHide: true }, e => (e ? bad(e) : ok())));
        const exe = this._findExe(out); if (!exe) { errs.push(`${name}: в архиве нет движка`); continue; }
        if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
        onProgress('Проверяю движок…', 0.96);
        fs.writeFileSync(path.join(this.dir, 'stockfish.json'), JSON.stringify({ path: exe, tag: TAG, asset: name }));
        const bad = await this.selfTest();
        if (bad) { errs.push(`${name}: ${bad}`); try { fs.unlinkSync(path.join(this.dir, 'stockfish.json')); } catch (_) {} continue; }
        try { fs.unlinkSync(tmp); } catch (_) {}
        onProgress('Готово!', 1); return { ok: true, asset: name };
      } catch (e) { errs.push(`${name}: ${String(e.message).slice(0, 80)}`); }
      finally { try { fs.unlinkSync(tmp); } catch (_) {} }
    }
    return { error: 'Не удалось установить Stockfish. ' + errs.join(' · ') + '. Можно поставить его сам (на Linux: sudo apt install stockfish) — Мику найдёт его в PATH.' };
  }
  _findExe(dir) {
    let best = null;
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/^(src|scripts|wiki)$/i.test(e.name)) walk(p); }
        else if (/^stockfish/i.test(e.name) && !/\.(txt|md|cff)$/i.test(e.name)) { const sz = fs.statSync(p).size; if (sz > 1e6 && (!best || sz > best.sz)) best = { p, sz }; }
      }
    })(dir);
    return best && best.p;
  }
  async selfTest() {
    const r = await this._analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 600);
    this.shutdown();
    return r.error || (r.best ? null : 'пустой ответ движка');
  }
  uninstall() {
    this.shutdown();
    try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch (_) {}
  }
}

// ───────────────────────── Решатели настольных игр ─────────────────────────
const norm = c => { const l = String(c).toLowerCase(); if (l === '0') return 0; return 'xrх1'.includes(l) ? 1 : 'oyо2'.includes(l) ? 2 : 0; };
function cells(txt, n) {
  const parts = String(txt).split('|'), raw = [...parts[0]].filter(ch => !/\s/.test(ch) && ch !== '/');
  if (raw.length !== n) return null;
  const b = raw.map(norm), a = b.filter(v => v === 1).length, o = b.filter(v => v === 2).length;
  const t = parts[1] && parts[1].trim()[0] ? norm(parts[1].trim()[0]) : 0;
  return { b, me: t || (a <= o ? 1 : 2) };
}
const L3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const win3 = b => { for (const l of L3) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return b[l[0]]; return 0; };
function mm3(b, p, me, d) {
  const w = win3(b); if (w) return w === me ? 10 - d : d - 10;
  if (b.every(v => v)) return 0;
  let best = p === me ? -99 : 99;
  for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = p; const s = mm3(b, 3 - p, me, d + 1); b[i] = 0; best = p === me ? Math.max(best, s) : Math.min(best, s); }
  return best;
}
function tictactoe(txt) {
  const c = cells(txt, 9); if (!c) return 'ОШИБКА: нужны 9 клеток по строкам сверху вниз, напр. «XO. .X. ..O»; X/O/точка — пусто. Чей ход — в конце после | (например «|O»).';
  const { b, me } = c; if (win3(b) || b.every(v => v)) return 'игра окончена';
  let bi = -1, bs = -999;
  for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = me; const s = mm3(b, 3 - me, me, 1); b[i] = 0; if (s > bs) { bs = s; bi = i; } }
  return `ЛУЧШИЙ ХОД: строка ${Math.floor(bi / 3) + 1}, столбец ${bi % 3 + 1} (сверху/слева, с 1). Нажми в центр этой клетки.`;
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];
const c4drop = (b, c) => { for (let r = 5; r >= 0; r--) if (!b[r * 7 + c]) return r; return -1; };
function c4wins(b, r, c) {
  const p = b[r * 7 + c];
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    let n = 1;
    for (const s of [1, -1]) { let rr = r + dr * s, cc = c + dc * s; while (rr >= 0 && rr < 6 && cc >= 0 && cc < 7 && b[rr * 7 + cc] === p) { n++; rr += dr * s; cc += dc * s; } }
    if (n >= 4) return true;
  }
  return false;
}
function c4heur(b, p) {
  let s = 0;
  for (let r = 0; r < 6; r++) { const v = b[r * 7 + 3]; if (v === p) s += 3; else if (v === 3 - p) s -= 3; }
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    const er = r + dr * 3, ec = c + dc * 3; if (er < 0 || er > 5 || ec < 0 || ec > 6) continue;
    let m = 0, o = 0;
    for (let k = 0; k < 4; k++) { const v = b[(r + dr * k) * 7 + c + dc * k]; if (v === p) m++; else if (v) o++; }
    if (m > 0 && o > 0) continue;
    s += [0, 1, 5, 40, 0][m] - [0, 1, 5, 45, 0][o];
  }
  return s;
}
class Timeout extends Error {}
function c4nm(b, p, depth, a0, bt, dl) {
  if (Date.now() > dl) throw new Timeout();
  if (depth === 0) return c4heur(b, p);
  let a = a0, any = false;
  for (const c of ORDER) {
    const r = c4drop(b, c); if (r < 0) continue; any = true;
    b[r * 7 + c] = p;
    const s = c4wins(b, r, c) ? 100000 + depth : -c4nm(b, 3 - p, depth - 1, -bt, -a, dl);
    b[r * 7 + c] = 0;
    if (s > a) a = s; if (a >= bt) break;
  }
  return any ? a : 0;
}
function connect4(txt, ms = 3500) {
  const cc = cells(txt, 42); if (!cc) return 'ОШИБКА: нужны 42 клетки: 6 строк по 7, сверху вниз, строки через пробел или /, напр. «....... ....... ....... ...X... ..XO... .XOXO..»; X/O или R/Y, точка — пусто. Чей ход — в конце после | (например «|O»), иначе определится по числу фигур.';
  const { b, me } = cc; let best = -1; const dl = Date.now() + ms;
  for (const pl of [me, 3 - me]) for (let c = 0; c < 7; c++) {
    const r = c4drop(b, c); if (r < 0) continue; b[r * 7 + c] = pl; const w = c4wins(b, r, c); b[r * 7 + c] = 0;
    if (w && (pl === me || best < 0)) { best = c; if (pl === me) return `ЛУЧШИЙ ХОД: столбец ${c + 1} (слева, с 1) — победа! Нажми на этот столбец.`; }
  }
  if (best >= 0) return `ЛУЧШИЙ ХОД: столбец ${best + 1} (слева, с 1) — обязательный блок: у соперника выигрыш в 1 ход. Нажми на этот столбец.`;
  let d = 1;
  try {
    while (d <= 14) {
      let bs = -999999, bc = -1;
      for (const c of ORDER) { const r = c4drop(b, c); if (r < 0) continue; b[r * 7 + c] = me; const s = -c4nm(b, 3 - me, d - 1, -999999, 999999, dl); b[r * 7 + c] = 0; if (s > bs) { bs = s; bc = c; } }
      if (bc >= 0) best = bc; d++;
    }
  } catch (e) { if (!(e instanceof Timeout)) throw e; }
  return best < 0 ? 'игра окончена (поле полное)' : `ЛУЧШИЙ ХОД: столбец ${best + 1} (слева, с 1), глубина ~${d - 1}. Нажми на этот столбец.`;
}

function sudoku(txt) {
  const raw = [...String(txt)].filter(ch => /[\d._]/.test(ch));
  if (raw.length !== 81) return `ОШИБКА: нужны 81 символ (9 строк по 9, пусто — 0 или точка), получено ${raw.length}.`;
  const g = raw.map(ch => (/\d/.test(ch) ? +ch : 0)), rows = Array(9).fill(0), cols = Array(9).fill(0), box = Array(9).fill(0);
  const pop = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  for (let i = 0; i < 81; i++) if (g[i]) {
    const bit = 1 << g[i], r = Math.floor(i / 9), c = i % 9, bx = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    if ((rows[r] | cols[c] | box[bx]) & bit) return 'ОШИБКА: в считанной сетке есть повтор цифр — перечитай экран.';
    rows[r] |= bit; cols[c] |= bit; box[bx] |= bit;
  }
  let nodes = 0;
  const solve = () => {
    if (++nodes > 5e6) return false;
    let bi = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) {
      const r = Math.floor(i / 9), c = i % 9, m = ~(rows[r] | cols[c] | box[Math.floor(r / 3) * 3 + Math.floor(c / 3)]) & 0x3FE, n = pop(m);
      if (n < bc) { bc = n; bi = i; bm = m; if (n <= 1) break; }
    }
    if (bi < 0) return true; if (bc === 0) return false;
    const r = Math.floor(bi / 9), c = bi % 9, bx = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v++) if (bm & (1 << v)) {
      const bit = 1 << v; g[bi] = v; rows[r] |= bit; cols[c] |= bit; box[bx] |= bit;
      if (solve()) return true;
      g[bi] = 0; rows[r] &= ~bit; cols[c] &= ~bit; box[bx] &= ~bit;
    }
    return false;
  };
  if (!solve()) return 'решения нет — вероятно, сетка считана с ошибкой.';
  return 'РЕШЕНИЕ (9 строк сверху вниз):\n' + Array.from({ length: 9 }, (_, r) => g.slice(r * 9, r * 9 + 9).join('')).join('\n');
}

// ───────────────────────── Диспетчер для агента ─────────────────────────
class Engines {
  /** d: { dir, store, mods } */
  constructor(d) { this.d = d; this.sf = new Stockfish(path.join(d.dir, 'stockfish')); }
  /** step: { target, text, amount, x, y, x2, y2 } — рамка доски x..y2 в тех же координатах, что и клики */
  async run(step) {
    const mods = this.d.mods, store = this.d.store;
    const t = String(step.target || '').toLowerCase().trim(), text = String(step.text || step.content || '');
    try {
      if (/^(chess|stockfish|шахматы)/.test(t)) {
        if (!mods.isOn(store, 'chess')) return { ok: false, out: 'модуль «Шахматы» не установлен или выключен (Настройки → Агент и модули)' };
        const r = await this.sf.analyze(text, step.amount >= 300 ? Math.min(step.amount, 20000) : 3000);
        if (r.error) return { ok: false, out: 'ОШИБКА: ' + r.error };
        if (r.over) return { ok: true, out: 'партия окончена: у стороны, которая ходит, нет легальных ходов (мат или пат)' };
        const flip = /flip|black|чёрн|черн/.test(t), board = step.x2 > step.x && step.y2 > step.y ? [step.x, step.y, step.x2, step.y2] : null;
        const from = r.best.slice(0, 2), to = r.best.slice(2, 4), promo = r.best[4];
        let where = '';
        if (board) { const a = squareCenter(from, board, flip), b = squareCenter(to, board, flip); if (a && b) where = ` Центры клеток на экране: «${from}» x=${a.x},y=${a.y}; «${to}» x=${b.x},y=${b.y} (кликни сначала первую, потом вторую; доска ${flip ? 'повёрнута чёрными вниз' : 'белыми вниз'}).`; }
        return { ok: true, out: `ЛУЧШИЙ ХОД STOCKFISH: ${r.best} (из ${from} в ${to}${promo ? `, превращение в «${promo}»` : ''}). Ход рассчитан для ${r.fen.split(' ')[1] === 'b' ? 'ЧЁРНЫХ' : 'БЕЛЫХ'} (по твоему FEN). Оценка ${r.score || '?'}, глубина ${r.depth}, линия: ${r.pv || '—'}.${where} Если король ходит на 2 клетки — это рокировка: двигай короля. Сделай ровно этот ход и потом перечитай позицию.` };
      }
      const games = { tictactoe: 'tictactoe', ttt: 'tictactoe', крестики: 'tictactoe', connect4: 'connect4', '4inrow': 'connect4', '4вряд': 'connect4', sudoku: 'sudoku', судоку: 'sudoku' };
      const g = games[t];
      if (!g) return { ok: false, out: `неизвестный движок «${step.target}». Доступны: chess, chess-flip, tictactoe, connect4, sudoku` };
      if (!mods.isOn(store, 'boardgames')) return { ok: false, out: 'модуль «Настольные игры» не установлен или выключен (Настройки → Агент и модули)' };
      const out = g === 'tictactoe' ? tictactoe(text) : g === 'connect4' ? connect4(text) : sudoku(text);
      return { ok: !out.startsWith('ОШИБКА'), out };
    } catch (e) { return { ok: false, out: 'ошибка движка: ' + String(e.message).slice(0, 100) }; }
  }
  /** Установка движка модуля (для шахмат — скачивание Stockfish). */
  async install(id, onProgress, fetchFn) {
    if (id === 'chess') return this.sf.install(onProgress, fetchFn);
    return { ok: true };
  }
  installed(id) { return id === 'chess' ? this.sf.installed() : true; }
  uninstall(id) { if (id === 'chess') this.sf.uninstall(); }
  shutdown() { this.sf.shutdown(); }
}

module.exports = { Engines, Stockfish, tictactoe, connect4, sudoku, normalizeFen, squareCenter, candidates, TAG };
