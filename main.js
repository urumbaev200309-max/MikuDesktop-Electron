const { app, BrowserWindow, globalShortcut, ipcMain, Tray, Menu, screen, clipboard, nativeImage,
  dialog, desktopCapturer, Notification, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
  app.commandLine.appendSwitch('no-sandbox'); // AppImage на новых Ubuntu иначе часто не стартует
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
}
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

// ───────────── настройки ─────────────
const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini', url: '', model: 'gemini-3.5-flash-lite' },
  { id: 'groq', label: 'Groq (быстрый)', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'meta-llama/llama-4-scout-17b-16e-instruct' },
  { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free' },
  { id: 'openai', label: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
  { id: 'deepseek', label: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' },
  { id: 'mistral', label: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest' },
  { id: 'together', label: 'Together AI', url: 'https://api.together.xyz/v1/chat/completions', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { id: 'xai', label: 'xAI Grok', url: 'https://api.x.ai/v1/chat/completions', model: 'grok-4-fast' },
  { id: 'cerebras', label: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama-3.3-70b' },
  { id: 'sambanova', label: 'SambaNova', url: 'https://api.sambanova.ai/v1/chat/completions', model: 'Meta-Llama-3.3-70B-Instruct' },
  { id: 'nvidia', label: 'NVIDIA NIM', url: 'https://integrate.api.nvidia.com/v1/chat/completions', model: 'meta/llama-3.3-70b-instruct' },
  { id: 'perplexity', label: 'Perplexity', url: 'https://api.perplexity.ai/chat/completions', model: 'sonar' },
  { id: 'custom', label: 'Свой (OpenAI-compatible)', url: '', model: '' }
];
const DEF = {
  provider: 'gemini', apiKey: '', url: '', model: '',
  personality: 'Ты — дружелюбная, живая и остроумная пиксельная Хацунэ Мику, помощник на компьютере.',
  hotkey: 'CommandOrControl+Alt+M', summonToCursor: true, alwaysOnTop: true, autostart: false, blip: true,
  size: 150, notes: '', history: [], pos: null
};
let cfg = { ...DEF };
const cfgFile = () => path.join(app.getPath('userData'), 'settings.json');
const modelFile = () => path.join(app.getPath('userData'), 'model.json');
function loadCfg() { try { cfg = { ...DEF, ...JSON.parse(fs.readFileSync(cfgFile(), 'utf8')) }; } catch { cfg = { ...DEF }; } }
function saveCfg() { try { fs.mkdirSync(path.dirname(cfgFile()), { recursive: true }); fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 1)); } catch {} }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───────────── окно маскота ─────────────
let win = null, settingsWin = null, tray = null, mode = 'compact', loc = { x: 0, y: 0 };
const FULL = { w: 520, h: 720, cx: 260, cy: 440 }; // сверху — реплики, в центре — маскот и круг
function dims(m) {
  if (m === 'full') return FULL;
  const s = cfg.size + 70; return { w: s, h: s, cx: s / 2, cy: s / 2 };
}
let home = null; // где Мику стояла до открытия большого окна
function setMode(m, keep) {
  const b = win.getBounds();
  let abs = { x: b.x + loc.x, y: b.y + loc.y };           // центр маскота на экране
  const d = dims(m);
  const wa = screen.getDisplayNearestPoint(abs).workArea;
  if (m === 'full') {
    if (mode !== 'full') home = { ...abs };
    const R = Math.round((cfg.size / 2 + 20) + 100 + 16);  // радиус круга меню с запасом
    const lo = (a, w, r) => (w >= 2 * r ? [a + r, a + w - r] : [a + w / 2, a + w / 2]);
    const [x0, x1] = lo(wa.x, wa.width, R), [y0, y1] = lo(wa.y, wa.height, R);
    abs = { x: clamp(abs.x, x0, x1), y: clamp(abs.y, y0, y1) };
  } else if (home && !keep) {
    abs = home; home = null;                               // вернулась на своё место
  } else home = null;
  let nx = Math.round(abs.x - d.cx), ny = Math.round(abs.y - d.cy);
  if (m === 'full') {
    nx = clamp(nx, wa.x, Math.max(wa.x, wa.x + wa.width - d.w));
    ny = clamp(ny, wa.y, Math.max(wa.y, wa.y + wa.height - d.h));
  }
  loc = { x: abs.x - nx, y: abs.y - ny }; mode = m;
  win.setMinimumSize(1, 1); win.setMaximumSize(9999, 9999);
  win.setBounds({ x: nx, y: ny, width: d.w, height: d.h });
  win.setMinimumSize(d.w, d.h); win.setMaximumSize(d.w, d.h);
  return loc;
}
function createMain() {
  const wa = screen.getPrimaryDisplay().workArea, s = cfg.size + 70;
  const p = cfg.pos || { x: wa.x + wa.width - s - 40, y: wa.y + wa.height - s - 40 };
  loc = { x: s / 2, y: s / 2 };
  win = new BrowserWindow({
    x: p.x, y: p.y, width: s, height: s, transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: cfg.alwaysOnTop, skipTaskbar: true, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.setMinimumSize(s, s); win.setMaximumSize(s, s);
  if (cfg.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
}
function summon() {
  if (!win || win.isDestroyed()) { createMain(); return; }
  if (!win.isVisible()) win.show();
  if (cfg.summonToCursor && mode === 'compact') {
    const p = screen.getCursorScreenPoint(), s = cfg.size + 70;
    win.setBounds({ x: Math.round(p.x - s / 2), y: Math.round(p.y - s / 2), width: s, height: s });
    loc = { x: s / 2, y: s / 2 };
  }
  win.focus(); win.webContents.focus();
  win.webContents.send('summon');
}
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 560, height: 780, title: 'Мику — настройки', backgroundColor: '#0b1c20', autoHideMenuBar: true, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
}
function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'assets', 'miku_idle.png')).resize({ width: 24, height: 24 });
    tray = new Tray(img); tray.setToolTip('Мику');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Позвать Мику', click: summon },
      { label: 'Настройки', click: openSettings },
      { type: 'separator' },
      { label: 'Выход', click: () => app.quit() }
    ]));
    tray.on('click', summon);
  } catch {}
}
function regHotkey() {
  globalShortcut.unregisterAll();
  try { return globalShortcut.register(cfg.hotkey, summon); } catch { return false; }
}
function applyAutostart() {
  if (process.platform === 'linux') {
    const f = path.join(os.homedir(), '.config', 'autostart', 'miku-desktop.desktop');
    try {
      if (cfg.autostart) {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Miku\nExec="${process.env.APPIMAGE || process.execPath}"\nX-GNOME-Autostart-enabled=true\n`);
      } else if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {}
  } else app.setLoginItemSettings({ openAtLogin: !!cfg.autostart });
}
const broadcast = (ch, ...a) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(ch, ...a));

// ───────────── ИИ ─────────────
let abortCtl = null;
const ACTION_HINT = '\nТы умеешь управлять компьютером. Если пользователь просит действие на ПК (открыть программу/сайт, кликнуть, ввести текст, нажать клавишу), ' +
  'ОБЯЗАТЕЛЬНО добавь после текста по одной строке JSON на каждое действие (без ``` и без пояснений), в нужном порядке: ' +
  '{"pc_action":"open_app","text":"название"} {"pc_action":"open_url","text":"адрес"} {"pc_action":"type","text":"что ввести"} ' +
  '{"pc_action":"key","text":"enter|esc|tab|backspace|delete|f5|up|down|left|right"} {"pc_action":"hotkey","keys":["ctrl","c"]} ' +
  '{"pc_action":"click|double_click|right_click","x":0,"y":0} (x,y — 0..1000 от левого верхнего угла экрана; клики делай только если тебе приложен скриншот). ' +
  'Не говори, что не умеешь управлять ПК — просто сделай действие.';
function systemPrompt() {
  const notes = cfg.notes.trim() ? `\nЗаметки пользователя:\n${cfg.notes.trim().slice(0, 1500)}` : '';
  return `${cfg.personality}\nОтвечай по-русски, живо и коротко (1–4 предложения), без markdown. ` +
    `Начинай ответ с эмоции в квадратных скобках: [happy] [sad] [angry] [surprised] [love] [laugh] [shy] [think] [wink] [neutral]. ` +
    `Система: ${process.platform}, время: ${new Date().toLocaleString('ru-RU')}.${notes}` + ACTION_HINT;
}
async function captureScreen() {
  win.hide(); await sleep(200);
  try {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 800 } });
    const pick = src.find((s) => String(s.display_id) === String(d.id)) || src[0];
    return pick ? pick.thumbnail.toJPEG(70).toString('base64') : null;
  } finally { win.showInactive(); }
}
async function callModel({ text, image, audio }, signal) {
  const prov = PROVIDERS.find((p) => p.id === cfg.provider) || PROVIDERS[0];
  const model = cfg.model.trim() || prov.model;
  const hist = cfg.history.slice(-10);
  const userText = text || (audio ? 'Ответь на то, что сказано в аудио.' : '');
  if (prov.id === 'gemini') {
    const contents = [];
    hist.forEach(([u, a]) => { contents.push({ role: 'user', parts: [{ text: u }] }, { role: 'model', parts: [{ text: a }] }); });
    const parts = [{ text: userText }];
    if (image) parts.push({ inlineData: { mimeType: 'image/jpeg', data: image } });
    if (audio) parts.push({ inlineData: { mimeType: audio.mime, data: audio.data } });
    contents.push({ role: 'user', parts });
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey.trim() },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${(j.error && j.error.message || '').slice(0, 200)}`);
    return ((j.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  }
  if (audio) throw new Error('Голосовой ввод работает с Gemini. Выбери его в настройках или пиши текстом.');
  const url = (cfg.url.trim() || prov.url);
  if (!url) throw new Error('Не указан URL провайдера (⚙ Настройки).');
  const messages = [{ role: 'system', content: systemPrompt() }];
  hist.forEach(([u, a]) => messages.push({ role: 'user', content: u }, { role: 'assistant', content: a }));
  messages.push({ role: 'user', content: image
    ? [{ type: 'text', text: userText }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } }]
    : userText });
  const r = await fetch(url, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey.trim() },
    body: JSON.stringify({ model, messages })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${prov.label} ${r.status}: ${(j.error && (j.error.message || j.error) || '').toString().slice(0, 200)}`);
  return (j.choices?.[0]?.message?.content || '').trim();
}
function openApp(name) {
  return new Promise((resolve) => {
    const raw = String(name || '').trim();
    if (!raw || /[&|<>^"`$;\n\r]/.test(raw)) return resolve(false);
    const key = raw.toLowerCase();
    const winMap = {
      'блокнот': 'notepad', 'notepad': 'notepad',
      'калькулятор': 'calc', 'calc': 'calc',
      'проводник': 'explorer', 'файлы': 'explorer', 'explorer': 'explorer',
      'браузер': 'https://google.com', 'хром': 'chrome', 'chrome': 'chrome',
      'edge': 'msedge', 'firefox': 'firefox', 'терминал': 'cmd', 'cmd': 'cmd',
      'диспетчер задач': 'taskmgr', 'настройки': 'ms-settings:'
    };
    const linMap = {
      'блокнот': 'gedit', 'калькулятор': 'gnome-calculator', 'проводник': 'xdg-open ' + os.homedir(),
      'терминал': 'x-terminal-emulator', 'браузер': 'xdg-open https://google.com',
      'хром': 'google-chrome', 'firefox': 'firefox'
    };
    const mapped = (process.platform === 'win32' ? winMap[key] : linMap[key]) || raw;
    if (/^(https?:\/\/|ms-settings:)/i.test(mapped) || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(mapped) && !/\.(exe|lnk|msc|bat|cmd|app|sh|appimage)$/i.test(mapped))) {
      shell.openExternal(/^(https?:|ms-settings:)/i.test(mapped) ? mapped : 'https://' + mapped);
      return resolve(true);
    }
    let p;
    try {
      if (process.platform === 'win32') {
        p = spawn('cmd', ['/c', 'start', '', mapped], { detached: true, stdio: 'ignore', windowsHide: true });
      } else if (mapped.startsWith('xdg-open ')) {
        const parts = mapped.split(/\s+/);
        p = spawn(parts[0], parts.slice(1), { detached: true, stdio: 'ignore' });
      } else {
        p = spawn(mapped.toLowerCase().replace(/\s+/g, '-'), [], { detached: true, stdio: 'ignore' });
      }
    } catch { return resolve(false); }
    p.on('error', () => resolve(false)); p.unref();
    setTimeout(() => resolve(true), 350);
  });
}

// Окно Мику перехватывает фокус и клики — на время действия прячем его, иначе ввод уходит в неё саму
async function runPcAction(act, data = {}) {
  const type = String(act || '').toLowerCase();
  const direct = type === 'open_app' || type === 'open_url';
  let hid = false;
  if (!direct && win && !win.isDestroyed() && win.isVisible()) { win.hide(); hid = true; await sleep(300); }
  try { return await runPcActionRaw(act, data); }
  finally { if (hid) { await sleep(150); if (win && !win.isDestroyed()) win.showInactive(); } }
}
let pcErr = '';
function runPcActionRaw(act, data = {}) {
  return new Promise((resolve) => {
    const type = String(act || '').toLowerCase();
    if (type === 'open_app') return openApp(data.text || data.app || '').then(resolve);
    if (type === 'open_url') {
      const u = String(data.text || data.url || '').trim();
      if (u) shell.openExternal(/^https?:/.test(u) ? u : 'https://' + u);
      return resolve(!!u);
    }
    if (process.platform === 'win32') {
      const psLines = [];
      if (type === 'type') {
        clipboard.writeText(String(data.text || ''));
        psLines.push("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')");
      } else if (type === 'key') {
        const kMap = { enter: '{ENTER}', esc: '{ESC}', tab: '{TAB}', backspace: '{BACKSPACE}', space: ' ' };
        const k = kMap[String(data.text || 'enter').toLowerCase()] || `{${String(data.text || 'ENTER').toUpperCase()}}`;
        psLines.push(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${k}')`);
      } else if (type === 'hotkey' && Array.isArray(data.keys)) {
        const modMap = { ctrl: '^', control: '^', alt: '%', shift: '+' };
        let seq = '';
        for (const k of data.keys) {
          const lk = String(k).toLowerCase();
          seq += modMap[lk] || (lk.length === 1 ? lk : `{${lk.toUpperCase()}}`);
        }
        psLines.push(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${seq}')`);
      } else if (type === 'click' || type === 'double_click' || type === 'right_click') {
        const d = screen.getPrimaryDisplay(), sf = d.scaleFactor || 1;
        const x = Math.round(Math.min(1000, Math.max(0, Number(data.x) || 0)) / 1000 * d.bounds.width * sf);
        const y = Math.round(Math.min(1000, Math.max(0, Number(data.y) || 0)) / 1000 * d.bounds.height * sf);
        const [dn, up] = type === 'right_click' ? ['0x08', '0x10'] : ['0x02', '0x04'];
        const one = `[W.U]::mouse_event(${dn},0,0,0,0); [W.U]::mouse_event(${up},0,0,0,0);`;
        psLines.push(`Add-Type -MemberDefinition '[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);[DllImport("user32.dll")]public static extern void mouse_event(int f,int dx,int dy,int c,int i);' -Name U -Namespace W; [void][W.U]::SetProcessDPIAware(); [void][W.U]::SetCursorPos(${x},${y}); Start-Sleep -Milliseconds 80; ${one}${type === 'double_click' ? ' Start-Sleep -Milliseconds 60; ' + one : ''}`);
      } else return resolve(false);
      const b64 = Buffer.from(psLines.join('; '), 'utf16le').toString('base64');
      const p = spawn('powershell', ['-NoProfile', '-EncodedCommand', b64], { windowsHide: true, stdio: 'ignore' });
      p.on('error', () => resolve(false));
      p.on('close', (c) => resolve(c === 0));
      return;
    }
    // Linux (xdotool)
    let args = null;
    if (type === 'type') { clipboard.writeText(String(data.text || '')); args = ['key', 'ctrl+v']; }
    else if (type === 'key') args = ['key', String(data.text || 'Return')];
    else if (type === 'hotkey' && Array.isArray(data.keys)) args = ['key', data.keys.join('+')];
    else if (type === 'click' || type === 'double_click' || type === 'right_click') {
      const d = screen.getPrimaryDisplay().bounds;
      const x = Math.round(Math.min(1000, Math.max(0, Number(data.x) || 0)) / 1000 * d.width);
      const y = Math.round(Math.min(1000, Math.max(0, Number(data.y) || 0)) / 1000 * d.height);
      const btn = type === 'right_click' ? '3' : '1';
      args = ['mousemove', String(x), String(y), 'click', ...(type === 'double_click' ? ['--repeat', '2', btn] : [btn])];
    }
    if (!args) return resolve(false);
    const p = spawn('xdotool', args, { stdio: 'ignore' });
    p.on('error', () => { pcErr = 'Для управления ПК на Linux нужен xdotool (sudo apt install xdotool) и сессия X11 — на Wayland не работает.'; resolve(false); });
    p.on('close', (c) => resolve(c === 0));
  });
}
async function tryOffline(t) {
  const m = t.match(/^(?:открой|открыть|запусти|зайди в|open)\s+(.+)$/i);
  if (m) {
    const ok = await openApp(m[1].trim());
    return ok ? { text: `[happy] Открываю ${m[1].trim()}!`, emotion: 'happy' } : { text: `[sad] Не нашла «${m[1].trim()}».`, emotion: 'sad' };
  }
  return null;
}
function extractActions(raw) {
  const actions = []; let clean = '', i = 0;
  while (i < raw.length) {
    if (raw[i] === '{') {
      let depth = 0, j = i, str = false;
      for (; j < raw.length; j++) {
        const c = raw[j];
        if (str) { if (c === '\\') j++; else if (c === '"') str = false; }
        else if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) break;
      }
      if (depth === 0 && j < raw.length) {
        try { const o = JSON.parse(raw.slice(i, j + 1)); if (o && o.pc_action) { actions.push(o); i = j + 1; continue; } } catch {}
      }
    }
    clean += raw[i++];
  }
  return { clean: clean.replace(/```[a-z]*\s*```/gi, '').trim(), actions };
}
ipcMain.handle('ai:ask', async (_e, req = {}) => {
  const text = String(req.text || '').trim();
  if (!req.audio && !req.screen) { const off = await tryOffline(text); if (off && (off.emotion === 'happy' || !cfg.apiKey.trim())) return { text: off.text.replace(/^\[\w+\]\s*/, ''), emotion: off.emotion }; }
  if (!cfg.apiKey.trim()) return { error: 'Мне нужен API-ключ! Открой ⚙ Настройки, выбери провайдера и вставь ключ.', emotion: 'think' };
  abortCtl = new AbortController();
  try {
    let image = null;
    if (req.screen || /(на экране|мой экран|скриншот|посмотри на экран|нажми|кликни|клик|щёлкни|щелкни|click)/i.test(text)) image = await captureScreen();
    const raw = await callModel({ text: (req.q && !text ? req.q : text), image, audio: req.audio }, abortCtl.signal);
    const { clean: cleanRaw, actions } = extractActions(raw);
    let failed = false; pcErr = '';
    for (const a of actions.slice(0, 8)) { if (!(await runPcAction(a.pc_action, a))) failed = true; await sleep(350); }
    const m = cleanRaw.match(/^\s*\[(\w+)\]\s*/);
    let reply = cleanRaw.replace(/^\s*\[\w+\]\s*/, '').trim() || 'Готово!';
    if (failed) reply += '\n(Не получилось выполнить действие на ПК. ' + pcErr + ')';
    cfg.history.push([text || (req.audio ? '🎤 (голос)' : req.q || ''), reply]); cfg.history = cfg.history.slice(-40); saveCfg();
    return { text: reply, emotion: m ? m[1].toLowerCase() : 'neutral' };
  } catch (e) {
    if (e.name === 'AbortError') return { cancelled: true };
    return { error: 'Ой, не получилось: ' + (e.message || e), emotion: 'sad' };
  } finally { abortCtl = null; }
});
ipcMain.handle('ai:cancel', () => { if (abortCtl) abortCtl.abort(); });

// ───────────── системное ─────────────
async function cpuUsage() {
  const snap = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); a.t += t; a.i += c.times.idle; return a; }, { t: 0, i: 0 });
  const a = snap(); await sleep(300); const b = snap();
  return Math.round((1 - (b.i - a.i) / Math.max(1, b.t - a.t)) * 100);
}
ipcMain.handle('sys:scan', async () => {
  const tot = os.totalmem(), free = os.freemem(), gb = (n) => (n / 1073741824).toFixed(1);
  const lines = [`🩺 Скан ПК`, `CPU: ${os.cpus()[0]?.model?.trim() || '?'} — загрузка ${await cpuUsage()}%`,
    `RAM: ${gb(tot - free)} / ${gb(tot)} ГБ (${Math.round((1 - free / tot) * 100)}%)`];
  try { const s = fs.statfsSync(os.homedir()); lines.push(`Диск: свободно ${gb(s.bavail * s.bsize)} из ${gb(s.blocks * s.bsize)} ГБ`); } catch {}
  lines.push(`Аптайм: ${Math.floor(os.uptime() / 3600)} ч ${Math.floor(os.uptime() / 60) % 60} мин`);
  return lines.join('\n');
});
ipcMain.handle('sys:clipboard', () => clipboard.readText());
ipcMain.handle('sys:timer', (_e, min) => {
  setTimeout(() => {
    try { new Notification({ title: 'Мику', body: `⏱ Таймер на ${min} мин закончился!` }).show(); } catch {}
    if (win) { if (!win.isVisible()) win.showInactive(); win.webContents.send('say', `Таймер на ${min} минут закончился! Пора отдохнуть ♪`, 'happy'); }
  }, min * 60000);
});

// ───────────── окно / конфиг ─────────────
ipcMain.handle('cfg:get', () => ({ ...cfg, providers: PROVIDERS, platform: process.platform }));
ipcMain.handle('cfg:save', (_e, patch = {}) => {
  const prev = { ...cfg }, res = { ok: true, hotkeyOk: true };
  if ('size' in patch) patch.size = clamp(Math.round(+patch.size || 150), 100, 200);
  Object.assign(cfg, patch);
  if ('hotkey' in patch) {
    res.hotkeyOk = regHotkey();
    if (!res.hotkeyOk) { cfg.hotkey = prev.hotkey; regHotkey(); }
  }
  if ('alwaysOnTop' in patch && win) win.setAlwaysOnTop(!!cfg.alwaysOnTop, 'screen-saver');
  if ('autostart' in patch) applyAutostart();
  if ('size' in patch && win && mode === 'compact') setMode('compact');
  saveCfg(); broadcast('cfg-changed'); return res;
});
ipcMain.handle('win:mode', (_e, m) => setMode(m === 'full' ? 'full' : 'compact'));
let dragBase = null;
ipcMain.handle('win:dragStart', () => { const l = setMode('compact', true); const b = win.getBounds(); dragBase = { x: b.x, y: b.y, w: b.width, h: b.height }; return l; });
ipcMain.on('win:dragMove', (_e, dx, dy) => { if (dragBase && win) win.setBounds({ x: Math.round(dragBase.x + dx), y: Math.round(dragBase.y + dy), width: dragBase.w, height: dragBase.h }); });
ipcMain.on('win:dragEnd', () => { if (win && mode === 'compact') { const b = win.getBounds(); cfg.pos = { x: b.x, y: b.y }; saveCfg(); } dragBase = null; });
ipcMain.handle('win:hide', () => win && win.hide());
ipcMain.handle('win:settings', openSettings);
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('hotkey:pause', (_e, pause) => { if (pause) globalShortcut.unregisterAll(); else regHotkey(); });

// ───────────── своя модель Мику (miku-model JSON) ─────────────
ipcMain.handle('model:get', () => { try { return fs.readFileSync(modelFile(), 'utf8'); } catch { return null; } });
ipcMain.handle('model:reset', () => { try { fs.unlinkSync(modelFile()); } catch {} broadcast('model-changed'); return true; });
ipcMain.handle('model:load', async () => {
  const r = await dialog.showOpenDialog(settingsWin || win, { title: 'Модель Мику (.json)', filters: [{ name: 'miku-model', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return { cancelled: true };
  try {
    const f = r.filePaths[0];
    if (fs.statSync(f).size > 6 * 1048576) return { error: 'Файл больше 6 МБ.' };
    const raw = fs.readFileSync(f, 'utf8'), j = JSON.parse(raw);
    if (j.format !== 'miku-model') return { error: 'Это не miku-model (поле format).' };
    if (!j.frames || !j.frames.idle) return { error: 'Нужен кадр idle.' };
    fs.writeFileSync(modelFile(), raw); broadcast('model-changed'); return { ok: true, name: j.name || 'Модель' };
  } catch (e) { return { error: 'Не удалось прочитать: ' + e.message }; }
});

app.on('second-instance', summon);
app.whenReady().then(() => {
  if (!gotLock) return;
  loadCfg();
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media');
  setTimeout(() => { createMain(); createTray(); regHotkey(); }, process.platform === 'linux' ? 300 : 0);
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {});
