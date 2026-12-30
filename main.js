const { app, BrowserWindow, globalShortcut, ipcMain, Tray, Menu, screen, clipboard, nativeImage, dialog, desktopCapturer, Notification, session, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, exec } = require('child_process');
const { Store } = require('./engine/memory');
const brain = require('./engine/brain');
const { Control } = require('./engine/control');
const { Agent } = require('./engine/agent');
const { Permissions, CATS } = require('./engine/perms');
const { Tools } = require('./engine/tools');
const { PROVIDERS, resolve } = require('./engine/providers');
const mods = require('./engine/modules');
const library = require('./engine/library');
const rel = require('./engine/relation');
const lines = require('./engine/lines');
const monitor = require('./engine/monitor');
const { Engines } = require('./engine/engines');
const calendar = require('./engine/calendar');
const gender = require('./engine/gender');
const appicon = require('./engine/appicon');

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}
if (!app.requestSingleInstanceLock()) app.quit();

let store, control, agent, perms, tools, engines, win = null, settingsWin = null, helperWin = null, tray = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const userDir = () => app.getPath('userData');
const modelFile = () => path.join(userDir(), 'model.json');
const modelJson = () => { try { return JSON.parse(fs.readFileSync(modelFile(), 'utf8')); } catch (_) { return {}; } };
const isMale = () => !!store && gender.isMale(store.settings, modelJson().gender);
const fixText = t => (isMale() ? gender.fix(t) : t);   // мужской маскот говорит о себе в мужском роде
const toWin = (ch, ...a) => { try { if (ch === 'say' && typeof a[0] === 'string') a[0] = fixText(a[0]); if (ch === 'emote' && typeof a[1] === 'string') a[1] = fixText(a[1]); win && !win.isDestroyed() && win.webContents.send(ch, ...a); } catch (_) {} };
const broadcast = (ch, ...a) => { if (ch === 'model-changed') setTimeout(() => refreshIcon(), 80); BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send(ch, ...a); } catch (_) {} }); };

// ───────────── иконка приложения: цвет и маскот в уголке — от текущей модели ─────────────
let appIcon = null;
const spriteOf = im => { const { width: w, height: h } = im.getSize(), bgra = im.toBitmap(), data = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h * 4; i += 4) { data[i] = bgra[i + 2]; data[i + 1] = bgra[i + 1]; data[i + 2] = bgra[i]; data[i + 3] = bgra[i + 3]; } return { w, h, data }; };
function refreshIcon() {
  try {
    let j = {}; try { j = JSON.parse(fs.readFileSync(modelFile(), 'utf8')); } catch (_) {}
    const idle = j.frames && j.frames.idle; let sp = null;
    if (Array.isArray(idle)) sp = appicon.spriteFromRows(idle, j.palette);
    else if (idle && idle.png) sp = spriteOf(nativeImage.createFromBuffer(Buffer.from(idle.png, 'base64')));
    else if (!idle) sp = spriteOf(nativeImage.createFromPath(path.join(__dirname, 'renderer', 'assets', 'miku_idle.png')));
    const th = j.theme || {};
    appIcon = nativeImage.createFromBuffer(appicon.png(appicon.render(256, { sprite: sp, accent: th.accent || j.accent, accent2: th.accent2 }), 256, 256));
    if (process.env.MIKU_ICON_DUMP) fs.writeFileSync(process.env.MIKU_ICON_DUMP, appIcon.toPNG());   // для проверки
    for (const w of [win, settingsWin, helperWin, artWin]) if (w && !w.isDestroyed()) { try { w.setIcon(appIcon); } catch (_) {} }
    if (tray) { try { tray.setImage(appIcon.resize({ width: 32, height: 32 })); } catch (_) {} }
    if (process.platform === 'darwin' && app.dock) { try { app.dock.setIcon(appIcon); } catch (_) {} }
  } catch (e) { if (process.env.MIKU_ICON_DUMP) console.error('icon error', e); }
}
const modelName = () => { try { return JSON.parse(fs.readFileSync(modelFile(), 'utf8')).name || 'Мику'; } catch (_) { return 'Мику'; } };
const line = k => lines.pick(k, modelName());

// ───────────── окно-оверлей ─────────────
// Одно окно на весь рабочий стол. Прозрачные места пропускают клики насквозь (setShape), поэтому
// размер окна никогда не меняется — меню, реплики и ввод не могут «подрезаться».
function displayForPoint(p) { return screen.getDisplayNearestPoint(p || screen.getCursorScreenPoint()); }
// Окно чуть меньше экрана (на 2px с каждой стороны): если оно закрывает монитор целиком, Windows считает его
// полноэкранным и прячет/блокирует панель задач (в т.ч. автоскрываемую). Уровень 'floating' — ниже панели задач и диалогов.
const INSET = 2;
const fitArea = wa => ({ x: wa.x + INSET, y: wa.y + INSET, width: wa.width - 2 * INSET, height: wa.height - 2 * INSET });
const OVERLAY_LEVEL = 'screen-saver'; // 'floating' уходил под обычные окна; панель задач теперь спасает зазор INSET, а не уровень
function createMain() {
  const wa = fitArea(screen.getPrimaryDisplay().workArea);
  win = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height, transparent: true, frame: false, resizable: false, movable: false, hasShadow: false,
    skipTaskbar: true, show: false, backgroundColor: '#00000000', alwaysOnTop: !!store.settings.alwaysOnTop, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.setAlwaysOnTop(!!store.settings.alwaysOnTop, OVERLAY_LEVEL);
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) {}
  setIgnoreNow(true);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
}
// Клики сквозь прозрачные места: вместо win.setShape (на Windows он обрезает саму картинку — строка и меню выглядели «вырезанными» —
// и неверно считает масштаб экрана) главный процесс сам проверяет, попал ли курсор в интерактивную область, и переключает
// setIgnoreMouseEvents. Всё окно при этом рисуется целиком.
const shapeMode = () => 'shape';
const IS_LINUX = process.platform === 'linux';
let hitRects = [{ x: 0, y: 0, width: 1, height: 1 }], hitLock = false, ignoreNow = null;
function applyLinuxShape() {
  if (!win || win.isDestroyed()) return;
  try {
    win.setIgnoreMouseEvents(false);
    if (hitLock) {
      const b = win.getBounds();
      win.setShape([{ x: 0, y: 0, width: Math.max(1, b.width), height: Math.max(1, b.height) }]);
    } else {
      win.setShape(hitRects.map(r => ({
        x: Math.round(r.x), y: Math.round(r.y),
        width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.round(r.height))
      })));
    }
  } catch (_) {}
}
function setIgnoreNow(v) {
  if (IS_LINUX) { applyLinuxShape(); return; }
  if (ignoreNow === v || !win || win.isDestroyed()) return;
  ignoreNow = v;
  try { win.setIgnoreMouseEvents(v, { forward: true }); } catch (_) {}
}
function applyHit(x, y) {
  if (IS_LINUX) return;
  if (hitLock) return setIgnoreNow(false);
  const inside = hitRects.some(r => r.round
    ? Math.hypot(x - (r.x + r.width / 2), y - (r.y + r.height / 2)) <= r.width / 2
    : x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height);
  setIgnoreNow(!inside);
}
function shape(rects) {
  hitRects = rects.map(r => ({ x: r.x, y: r.y, width: r.width, height: r.height, round: !!r.round }));
  if (!win || win.isDestroyed()) return;
  if (IS_LINUX) { applyLinuxShape(); return; }
  const p = screen.getCursorScreenPoint(), b = win.getBounds(); applyHit(p.x - b.x, p.y - b.y);
}
// Курсор опрашивается в главном процессе: окно с setShape не получает pointermove вне своей формы,
// поэтому меню не могло ни «перевооружиться» после клика, ни закрыться при уходе курсора.
let lastCur = '';
function startCursorPoll() {
  let tick = 0;
  setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    // раз в ~1.5 с подтверждаем «поверх всех окон»: Windows иногда роняет topmost-флаг, когда активируется другое приложение
    if (++tick % 60 === 0 && store.settings.alwaysOnTop) { try { if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, OVERLAY_LEVEL); win.moveTop(); } catch (_) {} }
    const p = screen.getCursorScreenPoint(), b = win.getBounds(), x = p.x - b.x, y = p.y - b.y, k = x + ',' + y;
    if (k === lastCur) return; lastCur = k; applyHit(x, y); toWin('cursor', { x, y });
  }, 25);
}
ipcMain.on('shape:set', (_e, rects) => shape(Array.isArray(rects) && rects.length ? rects : [{ x: 0, y: 0, width: 1, height: 1 }]));
ipcMain.on('win:lock', (_e, v) => { hitLock = !!v; if (IS_LINUX) applyLinuxShape(); else if (hitLock) setIgnoreNow(false); });
ipcMain.on('win:ignore', (_e, v) => { if (IS_LINUX) return; try { win.setIgnoreMouseEvents(!!v, { forward: true }); } catch (_) {} });
ipcMain.handle('win:focus', () => { try { win.focus(); win.webContents.focus(); } catch (_) {} });
ipcMain.handle('win:hide', () => win && win.hide());

function followDisplay(point) {
  const d = displayForPoint(point), b = win.getBounds(), wa = fitArea(d.workArea);
  if (b.x !== wa.x || b.y !== wa.y || b.width !== wa.width || b.height !== wa.height) {
    win.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
    toWin('display', { width: wa.width, height: wa.height });
  }
  return wa;
}
function summon() {
  if (!win) return;
  const p = screen.getCursorScreenPoint(); const wa = followDisplay(p);
  if (!win.isVisible()) win.showInactive();
  win.focus(); win.webContents.focus();
  toWin('summon', store.settings.summonToCursor ? { x: p.x - wa.x, y: p.y - wa.y } : null);
}
function raiseOnFocus(w) {
  w.on('focus', () => { try { w.setAlwaysOnTop(true, OVERLAY_LEVEL, 1); } catch (_) {} });
  w.on('blur', () => { try { w.setAlwaysOnTop(false); } catch (_) {} });
}
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 980, height: 720, minWidth: 760, minHeight: 560, title: 'Мику — настройки', backgroundColor: '#071a1e', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  settingsWin.setMenu(null); if (appIcon) settingsWin.setIcon(appIcon);
  raiseOnFocus(settingsWin);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
}
function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'assets', 'miku_idle.png')).resize({ width: 24, height: 24 });
    tray = new Tray(img); tray.setToolTip('Мику');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Позвать Мику', click: summon }, { label: 'Стоп', click: () => agent.stop() }, { label: 'Настройки', click: openSettings },
      { label: 'Усыпить / разбудить', click: () => toWin('sleep') }, { type: 'separator' }, { label: 'Выход', click: () => app.quit() }
    ]));
    tray.on('click', summon);
  } catch (_) {}
}
function regHotkeys() {
  globalShortcut.unregisterAll(); let ok = false;
  try { ok = globalShortcut.register(store.settings.hotkey, summon); } catch (_) {}
  try { globalShortcut.register('CommandOrControl+Alt+X', () => { agent.stop(); toWin('say', line('stopped'), 'neutral'); }); } catch (_) {}
  try { globalShortcut.register('CommandOrControl+Alt+Shift+Q', () => app.quit()); } catch (_) {}   // аварийный выход
  return ok;
}
function applyAutostart() {
  const s = store.settings;
  if (process.platform === 'linux') {
    const f = path.join(os.homedir(), '.config', 'autostart', 'miku-desktop.desktop');
    try {
      if (s.autostart) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Miku\nExec="${process.env.APPIMAGE || process.execPath}"\nX-GNOME-Autostart-enabled=true\n`); }
      else if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch (_) {}
  } else app.setLoginItemSettings({ openAtLogin: !!s.autostart });
}

// ───────────── экран ─────────────
function inputSpace() {
  const d = displayForPoint(win && win.isVisible() ? { x: win.getBounds().x + 5, y: win.getBounds().y + 5 } : undefined), sf = d.scaleFactor || 1;
  if (process.platform === 'darwin') return { w: d.size.width, h: d.size.height, ox: d.bounds.x, oy: d.bounds.y, d };
  let o = { x: d.bounds.x * sf, y: d.bounds.y * sf };
  if (process.platform === 'win32') { try { o = screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y }); } catch (_) {} }
  return { w: Math.round(d.size.width * sf), h: Math.round(d.size.height * sf), ox: o.x, oy: o.y, d };
}
const pending = new Map(); let annId = 0;
ipcMain.on('annotate:result', (_e, id, b64) => { const r = pending.get(id); if (r) { pending.delete(id); r(b64); } });
function annotate(jpeg, marks) {
  return new Promise(resolveP => {
    const id = ++annId; const t = setTimeout(() => { pending.delete(id); resolveP(jpeg.toString('base64')); }, 3000);
    pending.set(id, b64 => { clearTimeout(t); resolveP(b64 || jpeg.toString('base64')); });
    try { helperWin.webContents.send('annotate', id, 'data:image/jpeg;base64,' + jpeg.toString('base64'), marks); } catch (_) { clearTimeout(t); pending.delete(id); resolveP(jpeg.toString('base64')); }
  });
}
/** o: { marks, view:{x0,y0,w,h}|null, quick } — view приближает участок экрана (в 0..1000) */
async function capture(o = {}) {
  const sp = inputSpace(); const wasVisible = win && win.isVisible();
  if (wasVisible) win.hide();
  await sleep(o.quick ? 90 : 170);
  try {
    const k = Math.min(1, (o.view ? 2560 : 1600) / sp.w), tw = Math.round(sp.w * k), th = Math.round(sp.h * k);
    const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: tw, height: th } });
    const src = srcs.find(s => String(s.display_id) === String(sp.d.id)) || srcs[0];
    if (!src) throw new Error('нет источника экрана');
    let img = src.thumbnail;
    const sig = img.resize({ width: 32, height: 18 }).toBitmap();
    const base = { sig, width: sp.w, height: sp.h, ox: sp.ox, oy: sp.oy };
    if (o.quick) return base;
    if (o.view) {
      const v = o.view, sz = img.getSize();
      img = img.crop({ x: Math.round(v.x0 * sz.width / 1000), y: Math.round(v.y0 * sz.height / 1000), width: Math.max(8, Math.round(v.w * sz.width / 1000)), height: Math.max(8, Math.round(v.h * sz.height / 1000)) });
      const cs = img.getSize(); if (cs.width < 900) img = img.resize({ width: 960 });
    }
    const jpeg = img.toJPEG(o.view ? 82 : 78);
    const [title, ui] = o.view ? ['', []] : await Promise.all([control.activeTitle().catch(() => ''), control.uiElements().catch(() => [])]);
    const els = ui.map(e => ({ name: e.name, type: e.type, cx: (e.x + e.w / 2 - sp.ox) * 1000 / sp.w, cy: (e.y + e.h / 2 - sp.oy) * 1000 / sp.h, w: e.w * 1000 / sp.w, h: e.h * 1000 / sp.h }));
    return { ...base, b64: await annotate(jpeg, o.marks || []), title: String(title).slice(0, 80), ui: els };
  } finally { if (wasVisible) win.showInactive(); }
}

// ───────────── действия ОС ─────────────
const safeName = s => /^[^&|<>^"%\r\n;`$]{1,80}$/.test(s);
const SITES = [
  [/^(youtube|ютуб|ютьюб|you tube)$/i, 'https://www.youtube.com'], [/^(claude|клод|клауд)$/i, 'https://claude.ai'],
  [/^(deepseek|дипсик|дипсек)$/i, 'https://chat.deepseek.com'], [/^(chatgpt|чатгпт|чат гпт)$/i, 'https://chatgpt.com'],
  [/^(gemini|джемини|гемини)$/i, 'https://gemini.google.com'], [/^(google|гугл)$/i, 'https://www.google.com'],
  [/^(gmail|гмейл|джимейл)$/i, 'https://mail.google.com'], [/^(vk|вк|вконтакте)$/i, 'https://vk.com'],
  [/^(github|гитхаб)$/i, 'https://github.com'], [/^(twitch|твич)$/i, 'https://www.twitch.tv'], [/^(tiktok|тикток)$/i, 'https://www.tiktok.com']
];
function openApp(name) {
  return new Promise(res => {
    if (!safeName(name || '')) return res(false);
    const site = SITES.find(([r]) => r.test(name.trim()));
    if (site) { shell.openExternal(site[1]).catch(() => {}); return res(true); }
    // Windows: node экранирует кавычки как \\" и ломает `start ""` — запускаем через exec, и результат берём из кода выхода
    if (process.platform === 'win32') return exec(`start "" "${name}"`, { windowsHide: true, timeout: 8000 }, e => res(!e));
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(name)) { shell.openExternal(/^https?:/.test(name) ? name : 'https://' + name); return res(true); }
    let p;
    try {
      p = process.platform === 'darwin' ? spawn('open', ['-a', name], { detached: true, stdio: 'ignore' })
        : spawn('sh', ['-c', `(gtk-launch "${name}" || "${name.toLowerCase().replace(/\s+/g, '-')}" || xdg-open "${name}") >/dev/null 2>&1`], { detached: true, stdio: 'ignore' });
    } catch (_) { return res(false); }
    p.on('error', () => res(false)); p.unref(); setTimeout(() => res(true), 400);
  });
}
function runCommand(cmd) {
  return new Promise(res => {
    const bad = [/\brm\s+(-[a-z]+\s+)*(\/|~|\*)(\s|$)/i, /\bformat\b/i, /\bmkfs/i, /\bdel\s+\/[sq]/i, /\brd\s+\/s/i, /\bdd\s+.*of=\/dev/i, /:\(\)\s*\{/];
    if (!cmd || bad.some(r => r.test(cmd))) { toWin('say', 'Эту команду я не выполню — слишком опасна.', 'angry'); return res(false); }
    exec(cmd, { timeout: 15000, maxBuffer: 1 << 20 }, (e, out, err) => { const t = String(out || err || '').trim().slice(0, 300); if (t) toWin('say', 'Вывод: ' + t, 'neutral'); res(!e); });
  });
}
const dlg = o => { const parent = win && !win.isDestroyed() && win.isVisible() ? win : null; return parent ? dialog.showMessageBox(parent, o) : dialog.showMessageBox(o); };
async function confirmDialog(text) {
  toWin('say', 'Нужно подтверждение: ' + text.slice(0, 80), 'shy');
  const r = await dlg({ type: 'question', buttons: ['Разрешить', 'Отмена'], defaultId: 1, cancelId: 1, title: 'Мику просит разрешения', message: 'Выполнить действие?', detail: text, noLink: true });
  return r.response === 0;
}
async function askDialog({ label, desc }) {
  toWin('say', 'Можно мне: ' + label.toLowerCase() + '?', 'shy');
  const r = await dlg({ type: 'question', buttons: ['Разрешить на эту задачу', 'Всегда разрешать', 'Запретить'], defaultId: 0, cancelId: 2, title: 'Мику просит право', message: 'Право: ' + label, detail: desc, noLink: true });
  return ['once', 'always', 'deny'][r.response];
}


// ───────────── рисунок (SVG → окно + PNG), экраны, картинки ─────────────
let artWin = null;
async function showArt(svg, title) {
  const name = (String(title || 'рисунок').replace(/[^\wа-яё -]+/gi, '').trim().slice(0, 40) || 'рисунок');
  const dir = path.join(app.getPath('pictures'), 'Miku'); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''), base = path.join(dir, `${name} ${stamp}`);
  const m = svg.match(/viewBox\s*=\s*"[\d.\-]+[ ,]+[\d.\-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/i), vw = m ? +m[1] : 1000, vh = m ? +m[2] : 1000, k = 960 / Math.max(vw, vh);
  const W = Math.max(320, Math.round(vw * k)), H = Math.max(320, Math.round(vh * k));
  if (!artWin || artWin.isDestroyed()) {
    artWin = new BrowserWindow({ width: W, height: H, useContentSize: true, title: 'Рисунок Мику', backgroundColor: '#ffffff', autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true } });
    raiseOnFocus(artWin);
    await artWin.loadFile(path.join(__dirname, 'renderer', 'art.html'));
  } else { artWin.setContentSize(W, H); artWin.show(); }
  artWin.setTitle('Рисунок Мику — ' + name);
  const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  await artWin.webContents.executeJavaScript(`window.showArt(${JSON.stringify(url)})`);
  await sleep(3000);
  fs.writeFileSync(base + '.svg', svg);
  const png = (await artWin.webContents.capturePage()).toPNG(); fs.writeFileSync(base + '.png', png);
  return { png: base + '.png', svg: base + '.svg' };
}
function screenInfo() {
  const ds = screen.getAllDisplays(), pt = screen.getCursorScreenPoint();
  return ds.map((d, i) => `экран ${i + 1}${d.id === screen.getPrimaryDisplay().id ? ' (основной)' : ''}: ${d.size.width}x${d.size.height} в точке ${d.bounds.x},${d.bounds.y}, масштаб ${d.scaleFactor}`).join('; ') + `; курсор в ${pt.x},${pt.y}`;
}
function loadImage(file, maxW) {
  let im = nativeImage.createFromPath(file); if (im.isEmpty()) throw new Error('не удалось открыть картинку');
  const sz = im.getSize(); if (sz.width > maxW) im = im.resize({ width: maxW });
  const { width: w, height: h } = im.getSize(), bgra = im.toBitmap(), data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const a = bgra[i * 4 + 3] / 255; data[i * 4] = bgra[i * 4 + 2] * a + 255 * (1 - a); data[i * 4 + 1] = bgra[i * 4 + 1] * a + 255 * (1 - a); data[i * 4 + 2] = bgra[i * 4] * a + 255 * (1 - a); data[i * 4 + 3] = 255; }
  return { w, h, data };
}

// ───────────── агент ─────────────
function buildAgent() {
  perms = new Permissions({ store, confirm: confirmDialog, ask: askDialog });
  tools = new Tools({
    perms, control, store, trash: p => shell.trashItem(p), openPath: p => shell.openPath(p), reveal: p => shell.showItemInFolder(p),
    notify: (t, b) => { try { new Notification({ title: t, body: b }).show(); } catch (_) {} },
    clipboard: { read: () => clipboard.readText(), write: t => clipboard.writeText(t) }, say: (t, e) => toWin('say', t, e),
    engines, art: showArt, screenInfo: async () => screenInfo() + '; активное окно: ' + await control.activeTitle().catch(() => '?')
  });
  agent = new Agent({
    persona: () => gender.persona(store.settings, modelJson().gender, modelName()),
    store, brain, control, capture, confirm: confirmDialog, perms, tools, openApp, runCommand, line, loadImage,
    openUrl: async u => { if (!/^https?:\/\//i.test(u || '')) return false; await shell.openExternal(u); return true; },
    env: a => `${new Date().toLocaleString('ru-RU')}; ОС: ${process.platform}; активное окно: ${a || 'неизвестно'}`,
    emote: k => toWin('emote', k), say: (text, emo) => toWin('say', text, emo), status: (st, detail) => toWin('status', st, detail || '')
  });
}
async function tryOffline(t) {
  const m = t.match(/^(?:открой|открыть|запусти|зайди в|open)\s+(.+)$/i); if (!m) return null;
  const name = m[1].trim();
  if (!(await perms.check('apps', 'открыть: ' + name))) return { text: line('denied'), emotion: 'neutral' };
  const ok = await openApp(name); perms.audit('open_app', name, ok ? 'ok' : 'не найдено');
  return ok ? { text: `Открываю ${name}!`, emotion: 'happy' } : { text: `Не нашла «${name}».`, emotion: 'sad' };
}
async function runGoal(text, extra = {}) {
  const tm = /^(научись|правило)\s*[:：]\s*([\s\S]+)$/i.exec(text);
  if (tm) {
    const ok = store.teach('', tm[2]);
    store.addHistory('Вы', text);
    toWin('say', ok ? 'Запомнила правило! 🎓' : 'Правило слишком короткое.', ok ? 'happy' : 'shy');
    return { ok: true };
  }
  if (agent.running) return { busy: true };
  const off = !extra.screen ? await tryOffline(text) : null;
  if (off) { store.addHistory('Вы', text); store.addHistory('Мику', off.text); toWin('say', off.text, off.emotion); return { ok: true }; }
  const goal = extra.screen && !text ? 'Посмотри на мой экран: что там происходит и чем ты можешь помочь?' : text;
  agent.run(goal);
  return { ok: true };
}
ipcMain.handle('ai:stop', () => { agent.stop(); toWin('say', line('stopped'), 'surprised'); return true; });
ipcMain.handle('lessons:teach', (_e, app, text) => (store.teach(String(app || '').trim().slice(0, 40), text) ? { ok: true } : { error: 'Правило слишком короткое.' }));
ipcMain.handle('lessons:export', async () => {
  const r = await dialog.showSaveDialog(settingsWin || win, { defaultPath: 'miku_lessons.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, JSON.stringify({ type: 'miku-lessons', v: 2, lessons: store.d.lessons }));
  return { ok: true, count: store.d.lessons.length };
});
ipcMain.handle('lessons:import', async () => {
  const r = await dialog.showOpenDialog(settingsWin || win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  try {
    const j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    if (j.type !== 'miku-lessons' || !Array.isArray(j.lessons)) return { error: 'Это не файл обучений Мику.' };
    return { ok: true, count: store.importLessons(j.lessons) };
  } catch (_) { return { error: 'Не удалось прочитать файл.' }; }
});
ipcMain.handle('ai:ask', (_e, req = {}) => runGoal(String(req.text || '').trim(), req));
ipcMain.handle('ai:cancel', () => { agent.stop(); toWin('status', 'idle', ''); return true; });
ipcMain.handle('ai:voice', async (_e, audio) => {
  try { const text = (await brain.transcribe(store.settings, audio)).trim(); if (!text) return { empty: true }; toWin('say', '«' + text + '»', 'neutral'); runGoal(text); return { ok: true, text }; }
  catch (e) { return { error: e.message === 'NO_KEY' ? 'Нужен API-ключ Gemini в настройках.' : String(e.message).slice(0, 160) }; }
});
ipcMain.handle('provider:test', async (_e, patch) => {
  const s = { ...store.settings, ...(patch || {}), keys: { ...store.settings.keys, ...((patch || {}).keys || {}) } };
  const t0 = Date.now();
  try { await brain.callModel(s, 'Ответь одним словом: ок', {}); return { ok: true, ms: Date.now() - t0, vision: resolve(s).vision }; }
  catch (e) { return { ok: false, error: e.message === 'NO_KEY' ? 'нет ключа' : String(e.message).slice(0, 140) }; }
});

// ───────────── система ─────────────
ipcMain.handle('sys:scan', async () => {
  const gb = n => (n / 1073741824).toFixed(1), tot = os.totalmem(), free = os.freemem();
  const L = ['Скан ПК', `CPU: ${os.cpus()[0]?.model?.trim() || '?'} — загрузка ${await monitor.cpuUsage()}%`, `RAM: ${gb(tot - free)} / ${gb(tot)} ГБ (${Math.round((1 - free / tot) * 100)}%)`];
  try { const s = fs.statfsSync(os.homedir()); L.push(`Диск: свободно ${gb(s.bavail * s.bsize)} из ${gb(s.blocks * s.bsize)} ГБ`); } catch (_) {}
  const b = monitor.battery(); if (b) L.push(`Батарея: ${b.pct}%${b.charging ? ' (заряжается)' : ''}`);
  L.push(`Аптайм: ${Math.floor(os.uptime() / 3600)} ч ${Math.floor(os.uptime() / 60) % 60} мин`);
  return L.join('\n');
});
ipcMain.handle('sys:clipboard', () => clipboard.readText());
ipcMain.handle('sys:timer', (_e, min) => {
  setTimeout(() => { try { new Notification({ title: 'Мику', body: `Таймер на ${min} мин закончился!` }).show(); } catch (_) {} if (win) { if (!win.isVisible()) win.showInactive(); toWin('say', `Таймер на ${min} минут закончился! Пора отдохнуть ♪`, 'happy'); } }, min * 60000);
  return true;
});

// ───────────── настройки, память, модули ─────────────
ipcMain.handle('cfg:get', () => ({ ...store.settings, providers: PROVIDERS.map(p => ({ id: p.id, label: p.label, model: p.model, url: p.url, vision: p.vision, local: !!p.local })), cats: CATS, platform: process.platform, shapeMode: shapeMode(), modelName: modelName() }));
ipcMain.handle('cfg:save', (_e, patch = {}) => {
  const prev = { ...store.settings }, res = { ok: true, hotkeyOk: true };
  if ('size' in patch) patch.size = clamp(Math.round(+patch.size || 150), 100, 220);
  store.setSettings(patch);
  if ('hotkey' in patch) { res.hotkeyOk = regHotkeys(); if (!res.hotkeyOk) { store.setSettings({ hotkey: prev.hotkey }); regHotkeys(); } }
  if ('alwaysOnTop' in patch && win) win.setAlwaysOnTop(!!store.settings.alwaysOnTop, OVERLAY_LEVEL);
  if ('autostart' in patch) applyAutostart();
  broadcast('cfg-changed'); return res;
});
ipcMain.handle('hotkey:pause', (_e, pause) => { if (pause) globalShortcut.unregisterAll(); else regHotkeys(); });
ipcMain.handle('win:settings', openSettings);
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('line', (_e, k) => fixText(k === 'greet' ? lines.greeting(modelName()) : line(k)));
ipcMain.handle('rel:get', () => { const r = rel.get(store); const st = rel.state(store); return { trust: Math.round(r.trust), name: st.name, color: st.color, tasks: r.tasks, kind: r.kind, rude: r.rude }; });
ipcMain.handle('rel:reset', () => { store.d.relation = { trust: 60, tasks: 0, kind: 0, rude: 0, since: Date.now() }; store.save(); return true; });
ipcMain.handle('mem:get', () => ({ facts: store.d.facts, lessons: store.d.lessons.map(l => ({ text: l.text, app: l.app, kind: l.kind, hits: l.hits })), history: store.recentHistory(30) }));
ipcMain.handle('mem:clear', (_e, what) => { if (what === 'lessons') store.clearLessons(); else if (what === 'history') store.clearHistory(); else if (what === 'facts') { store.d.facts = []; store.save(); } return true; });
ipcMain.handle('mem:removeFact', (_e, i) => { store.removeFact(i); return true; });
ipcMain.handle('audit:get', () => (store.d.audit || []).slice(-80).reverse());
ipcMain.handle('mod:list', () => mods.all(store).map(m => ({ id: m.id, title: m.title, desc: m.desc, custom: !!m.custom, engine: !!m.engine, installed: !m.engine || (m.id === 'chess' ? engines.installed('chess') : mods.isOn(store, m.id)), on: mods.isOn(store, m.id) && (!m.engine || engines.installed(m.id)) })));
ipcMain.handle('mod:toggle', (_e, id, on) => { if (on && !engines.installed(id)) return false; mods.setOn(store, id, !!on); return true; });
// Установка модуля-движка: Stockfish скачивается и проверяется запуском, решатели включаются сразу.
ipcMain.handle('mod:install', async (_e, id) => {
  const m = mods.all(store).find(x => x.id === id); if (!m || !m.engine) return { error: 'Этот модуль не требует установки' };
  const r = await engines.install(id, (text, p) => broadcast('mod-progress', id, text, p), (u, o) => net.fetch(u, o));   // net.fetch — через системные прокси
  if (r.ok) { mods.setOn(store, id, true); broadcast('cfg-changed'); }
  return r;
});
ipcMain.handle('mod:uninstall', (_e, id) => { engines.uninstall(id); mods.setOn(store, id, false); return true; });
ipcMain.handle('mod:remove', (_e, id) => { mods.removeCustom(store, id); return true; });
ipcMain.handle('mod:aiprompt', () => { clipboard.writeText(mods.AI_PROMPT); return true; });
ipcMain.handle('mod:import', async () => {
  const r = await dialog.showOpenDialog(settingsWin || win, { title: 'Модуль (.json)', filters: [{ name: 'module', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return { cancelled: true };
  try { const err = mods.importJson(store, fs.readFileSync(r.filePaths[0], 'utf8')); return err ? { error: err } : { ok: true }; } catch (e) { return { error: String(e.message) }; }
});

// ───────────── календарь ─────────────
ipcMain.handle('cal:get', () => calendar.view(store));
ipcMain.handle('cal:add', (_e, ev) => { const ok = calendar.add(store, ev || {}); toWin('hat', calendar.hatKind(store)); return ok; });
ipcMain.handle('cal:remove', (_e, id) => { calendar.remove(store, id); toWin('hat', calendar.hatKind(store)); return true; });
ipcMain.handle('cal:hats', (_e, on) => { calendar.setHats(store, on); toWin('hat', calendar.hatKind(store)); return true; });
ipcMain.handle('hat:kind', () => calendar.hatKind(store));
// Где у кадра голова: считаем здесь (в рендерере холст с file:// «грязный» и пиксели читать нельзя). Алгоритм как на телефоне.
const geomCache = new Map();
ipcMain.handle('hat:geom', (_e, url) => {
  url = String(url || ''); if (geomCache.has(url)) return geomCache.get(url);
  let g = null;
  try {
    const im = url.startsWith('data:') ? nativeImage.createFromDataURL(url) : nativeImage.createFromPath(path.join(__dirname, 'renderer', url.replace(/^\.?\//, '')));
    const { width: w, height: h } = im.getSize(), px = im.toBitmap();
    if (w && h && px.length >= w * h * 4) {
      let minX = w, maxX = -1, minY = h, maxY = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 40) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      if (maxX >= 0) {
        const bw = maxX - minX + 1; let headY = minY, cx = (minX + maxX) / 2;
        for (let y = minY; y <= maxY; y++) { let n = 0, sx = 0; for (let x = minX; x <= maxX; x++) if (px[(y * w + x) * 4 + 3] > 40) { n++; sx += x; } if (n >= bw * 0.30) { headY = y; cx = sx / n; break; } }
        g = { w, h, minX, maxX, minY, maxY, headY, cx };
      }
    }
  } catch (_) {}
  if (geomCache.size > 300) geomCache.clear(); geomCache.set(url, g); return g;
});

// ───────────── своя модель (miku-model JSON) ─────────────
ipcMain.handle('model:get', () => { try { return fs.readFileSync(modelFile(), 'utf8'); } catch (_) { return null; } });

app.on('second-instance', summon);
// Перед первым запуском новой версии копируем данные (*.json) в backups/pre-<версия> — на случай, если что-то пойдёт не так.
function backupBeforeUpgrade() {
  try {
    const dir = userDir(), mark = path.join(dir, 'last-version.txt'), cur = app.getVersion();
    let prev = ''; try { prev = fs.readFileSync(mark, 'utf8').trim(); } catch (_) {}
    if (prev && prev !== cur) {
      const to = path.join(dir, 'backups', 'pre-' + cur); fs.mkdirSync(to, { recursive: true });
      for (const f of fs.readdirSync(dir)) if (/\.json$/i.test(f)) { try { fs.copyFileSync(path.join(dir, f), path.join(to, f)); } catch (_) {} }
      const all = fs.readdirSync(path.join(dir, 'backups')).sort(); while (all.length > 5) fs.rmSync(path.join(dir, 'backups', all.shift()), { recursive: true, force: true });
    }
    fs.writeFileSync(mark, cur);
  } catch (_) {}
}
app.whenReady().then(() => {
  backupBeforeUpgrade();
  store = new Store(userDir());
  control = new Control({ tmpDir: path.join(userDir(), 'tmp'), clipboard: { read: () => clipboard.readText(), write: t => clipboard.writeText(t) } });
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media');
  engines = new Engines({ dir: path.join(userDir(), 'engines'), store, mods });
  mods.hooks.installed = id => engines.installed(id);
  buildAgent();
  library.register({ ipcMain, dialog, nativeImage, userDir, broadcast, store, parent: () => settingsWin || win, appDir: __dirname, modelFile });
  setTimeout(() => {
    helperWin = new BrowserWindow({ show: false, width: 100, height: 100, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
    helperWin.loadFile(path.join(__dirname, 'renderer', 'helper.html'));
    createMain(); createTray(); refreshIcon(); regHotkeys(); applyAutostart(); startCursorPoll();
    try {
      const { powerMonitor } = require('electron');
      let lastGreet = 0;
      const greet = () => { if (Date.now() - lastGreet < 5 * 3600000) return; lastGreet = Date.now(); toWin('emote', 'greet', lines.greeting(modelName())); };
      powerMonitor.on('on-ac', () => toWin('emote', 'plug'));
      powerMonitor.on('on-battery', () => toWin('emote', 'unplug'));
      powerMonitor.on('unlock-screen', greet);
      powerMonitor.on('resume', greet);
      powerMonitor.on('lock-screen', () => toWin('emote', 'sleepy'));
    } catch (_) {}
    // календарь: поздравление с праздником или твоей датой — один раз в день; шапка по сезону
    const calCheck = () => {
      if (!win || win.isDestroyed()) return;
      toWin('hat', calendar.hatKind(store));
      if (agent.running) return;
      const g = calendar.dueGreeting(store); if (g) { calendar.markGreeted(store, g.key); toWin('say', g.text, g.anim); }
    };
    setTimeout(calCheck, 5000); setInterval(calCheck, 10 * 60000);
    setInterval(async () => {                                 // мониторинг ПК: предупреждает, если что-то не так
      if (!store.settings.monitor || agent.running || !win || !win.isVisible()) return;
      const w = await monitor.check(); if (w) toWin('say', w.text, w.emotion);
    }, 90000);
  }, process.platform === 'linux' ? 350 : 0);
});
app.on('will-quit', () => { try { engines.shutdown(); } catch (_) {} globalShortcut.unregisterAll(); try { control.close(); } catch (_) {} });
app.on('window-all-closed', () => {});
