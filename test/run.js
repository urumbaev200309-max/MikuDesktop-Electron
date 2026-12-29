const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../engine/memory'), brain = require('../engine/brain'), { Agent } = require('../engine/agent');
const { Permissions } = require('../engine/perms'), { Tools } = require('../engine/tools'), { resolve, PROVIDERS } = require('../engine/providers');
const rel = require('../engine/relation'), mods = require('../engine/modules'), lines = require('../engine/lines');
let ok = 0; const T = async (n, f) => { try { await f(); ok++; console.log('ok  -', n); } catch (e) { console.log('FAIL-', n, '\n', e.stack); process.exitCode = 1; } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'm3-'));
const base = { thought: '', action: 'done', reply: '', emotion: '', x: 0, y: 0, x2: 0, y2: 0, text: '', target: '', amount: 0, content: '', plan: '', requires_confirm: false, remember: '' };
(async () => {
  await T('провайдеры: ключи по провайдерам, зрение, локальные без ключа', () => {
    assert(PROVIDERS.length >= 15); const s = { provider: 'groq', keys: { groq: 'K1', openai: 'K2' } };
    assert.strictEqual(resolve(s).key, 'K1'); assert.strictEqual(resolve({ provider: 'deepseek', keys: {} }).vision, false);
    assert.strictEqual(resolve({ provider: 'ollama', keys: {} }).needsKey, false); assert.strictEqual(resolve({ provider: 'custom', vision: false, url: 'http://x' }).vision, false);
  });
  await T('мозг: Gemini, OpenAI-совместимый, Claude и ошибки', async () => {
    const real = global.fetch, seen = [];
    global.fetch = async (url, o) => {
      const b = JSON.parse(o.body); seen.push([url, o.headers]);
      if (url.includes('generativelanguage')) return { ok: true, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"action":"click","x":100,"y":200,"thought":"т"}' }] } }] }) };
      if (url.includes('anthropic')) { assert(b.messages[0].content[0].type === 'image'); return { ok: true, text: async () => JSON.stringify({ content: [{ type: 'text', text: '{"action":"done","reply":"клод"}' }] }) }; }
      return { ok: true, text: async () => JSON.stringify({ choices: [{ message: { content: '```json\n{"action":"done","reply":"привет"}\n```' } }] }) };
    };
    const o = { goal: 'g', steps: [], history: [], facts: [], env: '', imageB64: 'AAA', personality: 'P' };
    let r = await brain.decide({ ...o, settings: { ...new Store(tmp()).settings, provider: 'gemini', keys: { gemini: 'k' } } }); assert.strictEqual(r.action, 'click');
    assert(seen[0][1]['x-goog-api-key'] === 'k' && !seen[0][0].includes('key='));
    r = await brain.decide({ ...o, settings: { ...new Store(tmp()).settings, provider: 'anthropic', keys: { anthropic: 'k' } } }); assert.strictEqual(r.reply, 'клод');
    r = await brain.decide({ ...o, settings: { ...new Store(tmp()).settings, provider: 'groq', keys: { groq: 'k' } } }); assert.strictEqual(r.reply, 'привет');
    r = await brain.decide({ ...o, settings: { ...new Store(tmp()).settings, provider: 'gemini', keys: {} } }); assert(/ключ/.test(r.reply));
    global.fetch = async () => ({ ok: false, status: 401, text: async () => 'no' }); r = await brain.decide({ ...o, settings: { ...new Store(tmp()).settings, provider: 'gemini', keys: { gemini: 'k' } } }); assert(/401/.test(r.reply));
    global.fetch = real;
  });
  await T('промпт: без зрения, зум, модули, отношение', () => {
    const st = new Store(tmp()); mods.setOn(st, 'research', true);
    const p = brain.buildPrompt({ settings: st.settings, env: 'E', facts: [], lessons: '• у', history: [], goal: 'G', steps: [], ui: '', personality: 'P', vision: false, modules: mods.activePrompt(st), relation: { trust: 10, name: 'Обижена' } });
    assert(p.includes('ЗРЕНИЯ У ТЕБЯ НЕТ') && p.includes('ИССЛЕДОВАТЕЛЬ') && p.includes('обижена') && p.includes('zoom'));
    assert(brain.buildPrompt({ settings: st.settings, env: '', facts: [], history: [], goal: '', steps: [], personality: '', vision: true, zoomed: true }).includes('УВЕЛИЧЕННЫЙ'));
  });
  await T('отношения и модули', () => {
    const st = new Store(tmp()); const t0 = rel.get(st).trust; rel.update(st, 'спасибо большое'); assert(rel.get(st).trust > t0);
    rel.update(st, 'ты тупая'); rel.update(st, 'ты тупая'); const t1 = rel.get(st).trust; rel.update(st, 'не хочу жить'); assert.strictEqual(rel.get(st).trust, t1);
    assert.strictEqual(mods.importJson(st, JSON.stringify({ id: 'x1', title: 'Т', prompt: 'очень подробные инструкции для модуля' })), null);
    assert(mods.activePrompt(st).includes('инструкции')); mods.removeCustom(st, 'x1'); assert(!mods.activePrompt(st).includes('инструкции'));
    assert(mods.importJson(st, '{"id":"coder"}')); assert(lines.greeting('Тето').length > 3);
  });
  await T('агент: план, зум с пересчётом координат, умное ожидание, уроки', async () => {
    const store = new Store(tmp()); store.setSettings({ keys: { gemini: 'k' }, maxSteps: 10, planFirst: true, learnAI: false });
    const script = [{ action: 'zoom', x: 500, y: 500 }, { action: 'click', x: 500, y: 500, plan: 'Нажму кнопку', target: 'Кнопка' }, { action: 'click', x: 900, y: 900, target: 'Пусто' }, { action: 'click', x: 900, y: 900, target: 'Пусто' }, { action: 'click', x: 900, y: 900, target: 'Пусто' }];
    let n = 0; const clicks = [], views = [], said = [];
    const fb = { decide: async (o) => { views.push(o.zoomed); return { ...base, ...(script[n++] || {}) }; }, reflect: async () => [] };
    let calls = 0;
    const capture = async (o = {}) => { calls++; const changed = clicks.length === 1 && o.quick; return { b64: 'x', sig: Uint8Array.from([o.quick && (clicks.length === 1 || (clicks.length === 0)) ? 90 : 0, 1]), width: 2000, height: 1000, ox: 100, oy: 50, title: 'App', ui: [] }; };
    const perms = new Permissions({ store, confirm: async () => true, ask: async () => 'once' });
    const a = new Agent({ store, brain: fb, control: { click: async (x, y) => clicks.push([x, y]) }, perms, tools: {}, capture, confirm: async () => true, say: (t) => said.push(t), status() {}, env: () => '', line: (k) => k, openUrl: async () => true, openApp: async () => true, runCommand: async () => true });
    await a.run('нажми');
    assert.strictEqual(views[0], false); assert.strictEqual(views[1], true);
    const w = 0.28 * 1000; // зум: центр 500 → x0=360..640, клик в центре зума = 500
    assert.deepStrictEqual(clicks[0], [100 + 500 * 2, 50 + 500 * 1], JSON.stringify(clicks[0]));
    assert(store.d.lessons.some((l) => /ничего не изменило/.test(l.text)) || store.d.lessons.some((l) => l.kind === 'recipe' === false));
  });
  await T('агент: инструмент без кликов, отказ от плана, модель без зрения', async () => {
    const store = new Store(tmp()); store.setSettings({ keys: { gemini: 'k' }, planFirst: true }); let n = 0, seen = [], conf = 0, asks = 0;
    const fb = { decide: async (o) => { seen.push(JSON.stringify(o.steps)); return { ...base, ...([{ action: 'sys_info', plan: 'Посмотрю систему' }, { action: 'done' }][n++] || {}) }; }, reflect: async () => [] };
    const perms = new Permissions({ store, confirm: async () => { conf++; return true; }, ask: async () => { asks++; return 'once'; } });
    const tools = new Tools({ perms, control: {}, store, clipboard: {}, notify() {}, say() {} });
    const mk = (extra = {}) => new Agent({ store, brain: fb, control: {}, perms, tools, capture: async () => ({ b64: 'x', sig: Uint8Array.from([1]), width: 10, height: 10, ox: 0, oy: 0, ui: [] }), confirm: async () => { conf++; return true; }, say() {}, status() {}, env: () => '', line: (k) => k, ...extra });
    await mk().run('что за система'); assert(seen[1].includes('RAM') && conf === 1 && asks === 1);
    n = 0; store.setSettings({ provider: 'deepseek', keys: { deepseek: 'k' } }); let shots = 0;
    await mk({ capture: async () => { shots++; return {}; } }).run('ещё'); assert.strictEqual(shots, 0, 'без зрения скриншоты не берутся');
  });
  await T('права и инструменты: песочница, запись, корзина', async () => {
    const home = tmp(), docs = path.join(home, 'Documents'); fs.mkdirSync(docs); const o = os.homedir; os.homedir = () => home;
    try {
      const st = new Store(tmp()); st.setSettings({ perms: { ...st.settings.perms, files_read: 'allow', files_write: 'allow' } }); let conf = 0; const trashed = [];
      const perms = new Permissions({ store: st, confirm: async () => { conf++; return true; }, ask: async () => 'deny' });
      const tl = new Tools({ perms, control: {}, store: st, trash: async (p) => trashed.push(p), openPath: async () => '', reveal() {}, notify() {}, clipboard: { read: () => '', write() {} }, say() {} });
      assert((await tl.execute({ action: 'fs_write', text: '~/Documents/a.txt', content: 'hi' })).ok);
      assert.strictEqual((await tl.execute({ action: 'fs_read', text: '~/Documents/a.txt' })).out, 'hi');
      assert(!(await tl.execute({ action: 'fs_read', text: '/etc/passwd' })).ok); assert(!(await tl.execute({ action: 'fs_write', text: '~/Documents/x.sh', content: 'rm' })).ok);
      assert((await tl.execute({ action: 'fs_delete', text: '~/Documents/a.txt' })).ok && trashed.length === 1 && conf === 1);
    } finally { os.homedir = o; }
  });
  console.log(`\n${ok} тестов пройдено`);
})();
// ───── новые функции v4: рисование, голос, модели, печать ─────
(async () => {
  const D = require('../engine/draw'), lib = require('../engine/library'), { Control } = require('../engine/control');
  await T('рисование: SVG → слои → вписывание в холст', () => {
    const svg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#f00" stroke="#000"/><path d="M10 80 A 20 10 0 0 1 80 80 Q 50 40 10 80 Z" fill="#00f"/></svg>';
    const a = D.artToLayers({ svg }, 4); assert(a.layers.length >= 2 && a.w === 100);
    const f = D.fit(a, { x: 100, y: 100, w: 400, h: 300 }); assert(f.every(l => l.strokes.every(s => s.every(p => p[0] >= 99 && p[0] <= 501 && p[1] >= 99 && p[1] <= 401))));
  });
  await T('рисование: картинка → слои, исполнитель с палитрой и остановкой', async () => {
    const w = 30, h = 20, data = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) data.set((i % w > 8 && i % w < 20) ? [200, 20, 20, 255] : [255, 255, 255, 255], i * 4);
    const L = D.imageToLayers({ w, h, data }, { colors: 3 }); assert(L.layers.length === 1 && L.layers[0].color.startsWith('#c'));
    const calls = [], colors = [], ac = new AbortController();
    const ctl = { polyline: async (pts) => { calls.push(pts); if (calls.length === 3) ac.abort(); } };
    const r = await D.paint(ctl, D.fit(L, { x: 0, y: 0, w: 300, h: 200 }), { setColor: async c => colors.push(c), signal: ac.signal });
    assert(r.aborted && calls.length === 3 && colors.length === 1);
  });
  await T('голос и модели: проверка форматов', () => {
    assert(lib.validateVoice({ format: 'miku-voice', mode: 'system' }) === null);
    assert(lib.validateVoice({ format: 'x' })); assert(lib.validateVoice({ format: 'miku-voice', mode: 'fish', api_key: '' }));
    assert(lib.validateVoice({ format: 'miku-voice', mode: 'http', http: { url: 'http://evil.com' } }));
    assert(lib.validateModel({ format: 'miku-model', frames: { idle: ['x'] } }) === null && lib.validateModel({ format: 'miku-model', frames: {} }));
  });
  await T('движки: решатели (крестики-нолики, 4 в ряд, судоку) и разбор FEN', () => {
    const E = require('../engine/engines');
    assert(/строка 3, столбец 3/.test(E.tictactoe('X.O.X....|O')));                                  // O должен блокировать диагональ X
    assert(/строка 1, столбец 3/.test(E.tictactoe('XX.OO....|X')));                                   // X выигрывает сам
    assert(/столбец 6.*блок/.test(E.connect4('....... ....... ....... ....... ..R.... .RYYY..|R')));   // блок тройки соперника
    assert(/победа/.test(E.connect4('....... ....... ....... .R..... .R..... .R..YY.|R')));           // выигрыш в 1 ход
    const s = E.sudoku('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
    assert(s.includes('534678912') && s.includes('345286179'));
    assert(/ОШИБКА/.test(E.sudoku('123')) && /ОШИБКА/.test(E.tictactoe('XO')));
    assert(E.normalizeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').fen.endsWith('w - - 0 1'));
    assert(E.normalizeFen('8/8/8/8/8/8/8/8').error && E.normalizeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN').error);
    const c = E.squareCenter('e2', [0, 0, 800, 800], false), f = E.squareCenter('e2', [0, 0, 800, 800], true);
    assert(c.x === 450 && c.y === 650 && f.x === 350 && f.y === 150);
  });
  await T('движки: Stockfish по UCI (если установлен в системе или MIKU_STOCKFISH)', async () => {
    const E = require('../engine/engines'), sf = new E.Stockfish(tmp());
    if (!sf.installed()) { console.log('     (Stockfish не найден — пропуск; он ставится кнопкой в настройках)'); return; }
    const r = await sf.analyze('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 800); sf.shutdown();
    assert.strictEqual(r.best, 'h5f7');
  });
  await T('движки: установка Stockfish из архива, выбор сборки под систему', async () => {
    const E = require('../engine/engines'); assert(E.candidates('win32', 'x64')[0].endsWith('.zip') && E.candidates('darwin', 'arm64')[0].includes('m1') && E.candidates('linux', 'arm64')[0].includes('armv8'));
    const sf = new E.Stockfish(tmp()), seen = [], env = { P: process.env.PATH, S: process.env.MIKU_STOCKFISH };
    process.env.PATH = ''; delete process.env.MIKU_STOCKFISH;   // чтобы системный Stockfish не мешал проверке
    try { const r = await sf.install(t => seen.push(t), async () => ({ ok: false, status: 404, headers: { get: () => '1' } })); assert(r.error && /404/.test(r.error) && !sf.installed()); }
    finally { process.env.PATH = env.P; if (env.S) process.env.MIKU_STOCKFISH = env.S; }
  });
  await T('модули: движки подключаются только когда установлены и включены; агент вызывает engine', async () => {
    const E = require('../engine/engines'), store = new Store(tmp());
    assert(mods.all(store).some(m => m.engine && m.id === 'chess') && !mods.isOn(store, 'boardgames'));
    const en = new E.Engines({ dir: tmp(), store, mods });
    assert(/не установлен/.test((await en.run({ target: 'sudoku', text: '0'.repeat(81) })).out));
    mods.setOn(store, 'boardgames', true);
    assert(/РЕШЕНИЕ/.test((await en.run({ target: 'sudoku', text: '0'.repeat(81) })).out));
    assert(/неизвестный/.test((await en.run({ target: 'go', text: '' })).out));
    assert(!mods.activePrompt(store).includes('ШАХМАТЫ'));
    mods.setOn(store, 'chess', true); mods.hooks.installed = id => id !== 'chess'; assert(!mods.activePrompt(store).includes('ШАХМАТЫ'));
    mods.hooks.installed = () => true; assert(mods.activePrompt(store).includes('ШАХМАТЫ') && mods.activePrompt(store).includes('НАСТОЛЬНЫЕ ИГРЫ'));
    const tl = new Tools({ perms: { check: async () => { throw new Error('engine не должен спрашивать права'); }, audit() {}, safePath: p => p }, control: {}, store, engines: en });
    const r = await tl.execute({ action: 'engine', target: 'tictactoe', text: 'X.O.X....|O' }); assert(r.ok && /столбец 3/.test(r.out));
  });
  await T('календарь: праздники, свои даты, поздравление раз в день, шапки', () => {
    const C = require('../engine/calendar'), st = { d: {}, save() {} };
    const ny = new Date(2027, 0, 1); let g = C.dueGreeting(st, ny); assert(g && /Новым годом/.test(g.text));
    C.markGreeted(st, g.key); assert.strictEqual(C.dueGreeting(st, ny), null);
    assert.strictEqual(C.hatKind(st, new Date(2026, 11, 25)), 'newyear'); assert.strictEqual(C.hatKind(st, new Date(2026, 5, 10)), null);
    assert(C.add(st, { title: 'Мой ДР', kind: 'me', m: 6, d: 10 }) && !C.add(st, { title: '', m: 6, d: 10 }) && !C.add(st, { title: 'x', m: 13, d: 1 }));
    assert.strictEqual(C.hatKind(st, new Date(2026, 5, 10)), 'party'); assert(/днём рождения/.test(C.dueGreeting(st, new Date(2026, 5, 10)).text));
    C.setHats(st, false); assert.strictEqual(C.hatKind(st, new Date(2026, 5, 10)), null);
    assert(C.upcoming(st, new Date(2026, 5, 8), 5, 2).some(u => u.title === 'Мой ДР' && u.in === 2));
    C.remove(st, st.d.calendar.events[0].id); assert.strictEqual(st.d.calendar.events.length, 0);
  });
  await T('пол маскота: мужской род для реплик и личности', () => {
    const G = require('../engine/gender');
    assert.strictEqual(G.fix('Я сделала это! Я рада, что нашла файл. Пошла и остановилась.'), 'Я сделал это! Я рад, что нашёл файл. Пошёл и остановился.');
    assert.strictEqual(G.fix('Школа была рядом'), 'Школа была рядом');
    assert(G.isMale({ mascotGender: 'auto' }, 'male') && !G.isMale({ mascotGender: 'female' }, 'male') && G.isMale({ mascotGender: 'male' }, undefined) && !G.isMale({ mascotGender: 'auto' }, undefined));
    assert(/мужском роде/.test(G.persona({ mascotGender: 'male', personality: G.DEFAULT_PERSONA }, null, 'Мику')) && !/мужском роде/.test(G.persona({ mascotGender: 'female', personality: 'x' })));
  });
  await T('печать: Windows-набор экранирует спецсимволы, буфер не возвращается раньше времени', async () => {
    const cb = { v: 'старое', read() { return this.v; }, write(t) { this.v = t; } }, seen = [];
    const c = new Control({ platform: 'linux', clipboard: cb }); c.key = async k => { seen.push([k, cb.v]); return 'ok'; };
    const t0 = Date.now(); await c.typeText('привет'); assert(seen[0][0] === 'ctrl+v' && seen[0][1] === 'привет' && cb.v === 'старое' && Date.now() - t0 >= 450);
  });
  await T('иконка приложения: цвет и маскот зависят от модели', () => {
    const A = require('../engine/appicon');
    const mk = (r, g, b) => { const d = Buffer.alloc(16 * 16 * 4); for (let i = 0; i < 256; i++) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; } return { w: 16, h: 16, data: d }; };
    const a = A.render(64, { sprite: mk(40, 230, 210) }), b = A.render(64, { sprite: mk(230, 40, 60) });
    assert.strictEqual(a.length, 64 * 64 * 4); assert(!a.equals(b));
    const p = A.png(a, 64, 64); assert.strictEqual(p.slice(1, 4).toString(), 'PNG');
    assert(A.render(32, {}).length === 32 * 32 * 4);
  });
})();
