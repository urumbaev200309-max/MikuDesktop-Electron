// Библиотека моделей (miku-model) и голосов (miku-voice). Форматы совместимы с телефонной версией.
const fs = require('fs');
const path = require('path');

const MODEL_MAX = 64 * 1048576, SAMPLE_MAX = 1500000, SAMPLES_TOTAL = 6000000;
const MODEL_PROMPT = `Создай файл модели для приложения Miku AI Помощник: один валидный JSON, без пояснений и без markdown — только JSON.
Персонаж: <ОПИШИ СВОЕГО ПЕРСОНАЖА>. Стиль: <пиксель-арт 32x32 / 48x48 / чиби — на выбор>.

ФОРМАТ:
{
 "format": "miku-model", "version": 2, "name": "Имя", "scale": 8,
 "palette": {"1":"#1B1B2F","2":"#FFB74D","3":"#FFFFFF"},
 "frames": {"idle": ["...строки..."], "blink": ["..."]},
 "animations": {"idle": {"speed": 1, "frames": [["idle",1300],["idle2",1300]], "motion": {"bobY":3,"bobHz":0.45}}},
 "aliases": {"excited":"happy","proud":"happy","cry":"sad"},
 "theme": {"accent":"#00e5cc","accent2":"#ff6fa5","bgTop":"#0b2d32"}
}
Кадр — массив строк одной длины: '.' — прозрачный пиксель, остальные символы — ключи палитры. Либо {"png":"base64 без data:"} для готовой картинки. Размер кадров любой (хоть 16x16, хоть 256x256), но ВСЕ кадры одного размера, ноги у нижнего края по центру. Ограничений на число кадров, размеры и число анимаций нет — рисуй столько, сколько нужно, но держи файл компактным.

КАДРЫ (обязателен только idle; чем больше нарисуешь, тем живее персонаж; недостающие приложение заменяет ближайшими):
покой: idle, idle2, idle3, idle4, blink, look_l, look_r
речь: talk1, talk2, talk3
ходьба: walk1, walk2, walk3, walk4
радость: happy, happy2, excited, laugh1, laugh2, giggle, cheer1, cheer2, proud, sparkle, wink
нежность: love1, love2, hug, shy
грусть: sad, sad2, cry
злость: angry, annoyed
удивление и страх: surprised, surprised2, scared, dizzy, confused
мысли и скука: think1, think2, think3, bored
сон: sleep, sleep2, sleep3, yawn, sleepy
жесты: wave1, wave2, wave3, dance1, dance2, dance3, dance4, held

АНИМАЦИИ (id), которые вызывает приложение: idle, talk, think, happy, excited, proud, cheer, laugh, giggle, clap, wave, dance, surprised, scared, dizzy, confused, held, spin, poke, nod, shake_no, bow, wiggle, peek, stretch, sleep, sleepy, yawn, bored, sigh, sad, cry, angry, annoyed, love, hug, shy, wink, sparkle, look, walk.
Если анимации с таким id нет, приложение берёт встроенную и показывает в ней твои кадры. Описывай animations только там, где персонаж должен двигаться по-особому.
Анимация: {"speed": 1, "frames": [["имя_кадра", миллисекунды], ...], "motion": {...}}
motion (всё необязательно): bobY (px вверх-вниз), bobHz, hop (px прыжка), hopHz, swayX (px вбок), rotate (градусы), rotateHz, tilt (постоянный наклон), squash (-0.15..0.15), shakeX (px дрожи), shakeHz, flipHz (поворот вокруг оси, 1.4 = оборот за 0.7 с).
aliases: {"эмоция":"другая_анимация"} — для эмоций, которые не рисовал (например "excited":"happy", "scared":"surprised").

КОГДА КАКАЯ РЕАКЦИЯ: тап — poke или happy; серия тапов — annoyed, затем dizzy, затем angry; долгое удержание — hug; быстрый бросок — spin; подключение зарядки — sparkle; отключение — sigh; утро — stretch; успех задачи — proud; неудача — cry; ответ с эмоцией — одноимённая анимация.

КАЧЕСТВО: один стиль и одна палитра во всех кадрах; контур одного цвета; эмоции передавай глазами, бровями и ртом, а не перерисовкой всей фигуры; соседние кадры одной анимации отличаются на 1–3 детали, чтобы движение было плавным; лицо симметрично; положение ног не меняется между кадрами одного действия.
Верни только JSON.`;
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 28) || 'model';
const MODES = ['builtin', 'samples', 'system', 'http', 'fish'];

function validateModel(j) {
  if (!j || j.format !== 'miku-model') return 'Это не miku-model (нет поля format).';
  if (!j.frames || !j.frames.idle) return 'Нужен кадр idle.';
  return null;
}
function validateVoice(j) {
  if (!j || j.format !== 'miku-voice') return 'Это не miku-voice (нет поля format).';
  if (!MODES.includes(String(j.mode || 'system').toLowerCase())) return 'mode должен быть builtin, samples, system, http или fish.';
  if (j.mode === 'fish' && (!String(j.api_key || '').trim() || !String(j.voice_id || j.reference_id || '').trim())) return 'Для Fish Audio нужны api_key и voice_id.';
  if (j.mode === 'http') { const u = String((j.http || {}).url || ''); if (!urlOk(u)) return 'http.url должен начинаться с https:// (http — только для localhost).'; }
  if (j.mode === 'samples') {
    const s = j.samples || {}, ks = Object.keys(s); if (!ks.length || ks.length > 60) return 'Нужно от 1 до 60 звуков в samples.';
    let tot = 0; for (const k of ks) { const n = Buffer.byteLength(String(s[k]).split('base64,').pop(), 'base64'); tot += n; if (n > SAMPLE_MAX) return `Звук «${k}» больше 1,5 МБ.`; }
    if (tot > SAMPLES_TOTAL) return 'Звуки вместе больше 6 МБ.';
  }
  return null;
}
function urlOk(u) { if (/^https:\/\//i.test(u)) return true; return /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(u); }

function register(c) {
  const { ipcMain, dialog, nativeImage, userDir, broadcast, store, parent, appDir, modelFile } = c;
  const modelsDir = () => { const d = path.join(userDir(), 'models'); fs.mkdirSync(d, { recursive: true }); return d; };
  const voiceFile = () => path.join(userDir(), 'voice.json');
  const BUILTIN = [{ id: 'miku', name: 'Мику (стандарт)' }, { id: 'teto', name: 'Касане Тето', file: 'teto_model.json' }, { id: 'sample', name: 'Пример модели', file: 'sample_model.json' }];
  const activeId = () => store.settings.modelId || 'miku';
  const fileOf = id => { const b = BUILTIN.find(x => x.id === id); return b ? (b.file ? path.join(appDir, b.file) : null) : path.join(modelsDir(), path.basename(String(id)).replace(/\.json$/i, '') + '.json'); };

  function fromImage(buf, name) {
    let im = nativeImage.createFromBuffer(buf); if (im.isEmpty()) throw new Error('Не удалось открыть картинку (нужен PNG/JPG/WEBP).');
    const sz = im.getSize(); if (Math.max(sz.width, sz.height) > 512) im = sz.height >= sz.width ? im.resize({ height: 512 }) : im.resize({ width: 512 });
    return { format: 'miku-model', version: 1, name: String(name).slice(0, 80), scale: 1, palette: {}, frames: { idle: { png: im.toPNG().toString('base64') } } };
  }
  function saveModel(j) {
    const err = validateModel(j); if (err) throw new Error(err);
    let id = slug(j.name), n = 1; while (fs.existsSync(path.join(modelsDir(), id + '.json'))) id = slug(j.name) + '_' + (++n);
    fs.writeFileSync(path.join(modelsDir(), id + '.json'), JSON.stringify(j)); return { id, name: j.name || id };
  }
  function addFile(f) {
    if (fs.statSync(f).size > MODEL_MAX) throw new Error('Файл больше 64 МБ.');
    const buf = fs.readFileSync(f), ext = path.extname(f).toLowerCase();
    if (ext === '.json') { const j = JSON.parse(buf.toString('utf8')); if (!j.name) j.name = path.basename(f, '.json'); return saveModel(j); }
    return saveModel(fromImage(buf, path.basename(f, ext)));
  }
  function thumb(j) {
    const idle = j.frames && j.frames.idle;
    if (Array.isArray(idle)) return { rows: idle, palette: j.palette || {} };
    if (idle && idle.png) { try { const im = nativeImage.createFromBuffer(Buffer.from(idle.png, 'base64')); return { png: im.resize({ height: 96 }).toPNG().toString('base64') }; } catch (_) {} }
    return null;
  }
  function use(id) {
    if (id === 'miku') { try { fs.unlinkSync(modelFile()); } catch (_) {} }
    else { const src = fileOf(id); if (!src || !fs.existsSync(src)) throw new Error('Модель не найдена.'); fs.copyFileSync(src, modelFile()); }
    store.setSettings({ modelId: id }); broadcast('model-changed');
  }
  const wrap = f => async (...a) => { try { return await f(...a); } catch (e) { return { error: String(e.message || e).slice(0, 200) }; } };

  ipcMain.handle('models:list', wrap(() => {
    const out = [], act = activeId();
    for (const b of BUILTIN) {
      let th = null;
      if (b.id === 'miku') { try { th = { png: nativeImage.createFromPath(path.join(appDir, 'assets', 'miku', 'idle.png')).resize({ height: 96 }).toPNG().toString('base64') }; } catch (_) {} }
      else { try { th = thumb(JSON.parse(fs.readFileSync(path.join(appDir, b.file), 'utf8'))); } catch (_) {} }
      out.push({ id: b.id, name: b.name, builtin: true, active: act === b.id, thumb: th });
    }
    for (const f of fs.readdirSync(modelsDir()).filter(x => x.endsWith('.json'))) {
      try { const j = JSON.parse(fs.readFileSync(path.join(modelsDir(), f), 'utf8')); const id = f.slice(0, -5); out.push({ id, name: j.name || id, builtin: false, active: act === id, thumb: thumb(j) }); } catch (_) {}
    }
    return out;
  }));
  ipcMain.handle('models:use', wrap(id => { use(String(id)); return { ok: true }; }));
  ipcMain.handle('models:add', wrap(async () => {
    const r = await dialog.showOpenDialog(parent(), { title: 'Модель Мику: .json или картинка', filters: [{ name: 'Модель / картинка', extensions: ['json', 'png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile', 'multiSelections'] });
    if (r.canceled || !r.filePaths.length) return { cancelled: true };
    const added = r.filePaths.map(addFile); use(added[added.length - 1].id); return { ok: true, added };
  }));
  ipcMain.handle('models:addPath', wrap(paths => {
    const added = []; for (const f of (paths || []).slice(0, 10)) { if (/\.(json|png|jpe?g|webp)$/i.test(f)) added.push(addFile(f)); }
    if (!added.length) return { error: 'Нужны .json, .png, .jpg или .webp.' }; use(added[added.length - 1].id); return { ok: true, added };
  }));
  ipcMain.handle('models:addUrl', wrap(async url => {
    if (!/^https:\/\//i.test(url || '')) return { error: 'Нужна ссылка https://…' };
    const r = await fetch(url, { redirect: 'follow' }); if (!r.ok) return { error: 'HTTP ' + r.status };
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > MODEL_MAX) return { error: 'Файл больше 64 МБ.' };
    const ct = String(r.headers.get('content-type') || ''), nm = decodeURIComponent((new URL(url).pathname.split('/').pop() || 'model').replace(/\.[a-z]+$/i, ''));
    const j = /json|text/.test(ct) || buf[0] === 0x7b ? JSON.parse(buf.toString('utf8')) : fromImage(buf, nm);
    if (!j.name) j.name = nm; const a = saveModel(j); use(a.id); return { ok: true, added: [a] };
  }));
  ipcMain.handle('models:remove', wrap(id => {
    if (BUILTIN.some(b => b.id === id)) return { error: 'Встроенную модель удалить нельзя.' };
    const f = fileOf(id); if (!f || !fs.existsSync(f)) return { error: 'Файл модели не найден — обнови список.' };
    if (activeId() === id) use('miku');
    try { fs.unlinkSync(f); } catch (e) { return { error: 'Не удалось удалить файл: ' + e.message }; }
    broadcast('model-changed'); return { ok: true };
  }));
  ipcMain.handle('models:rename', wrap((id, name) => {
    if (BUILTIN.some(b => b.id === id)) return { error: 'Встроенную модель переименовать нельзя.' };
    const f = fileOf(id), j = JSON.parse(fs.readFileSync(f, 'utf8')); j.name = String(name || '').trim().slice(0, 80) || j.name; fs.writeFileSync(f, JSON.stringify(j));
    if (activeId() === id) fs.copyFileSync(f, modelFile()); broadcast('model-changed'); return { ok: true };
  }));
  ipcMain.handle('models:export', wrap(async id => {
    const src = id === 'miku' ? path.join(appDir, 'sample_model.json') : fileOf(id);
    const r = await dialog.showSaveDialog(parent(), { defaultPath: (id === 'miku' ? 'miku_template' : id) + '.json', filters: [{ name: 'miku-model', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { cancelled: true }; fs.copyFileSync(src, r.filePath); return { ok: true };
  }));

  // ───────────── голос ─────────────
  const readV = () => { try { return JSON.parse(fs.readFileSync(voiceFile(), 'utf8')); } catch (_) { return null; } };
  const writeV = v => { fs.writeFileSync(voiceFile(), JSON.stringify(v)); broadcast('voice-changed'); };
  ipcMain.handle('models:aiprompt', () => { require('electron').clipboard.writeText(MODEL_PROMPT); return true; });
  ipcMain.handle('backup:export', wrap(async withKeys => {
    const r = await dialog.showSaveDialog(parent(), { defaultPath: 'miku_backup.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const d = JSON.parse(JSON.stringify(store.d));
    if (!withKeys) { d.settings.apiKey = ''; d.settings.keys = {}; }
    const models = {};
    for (const f of fs.readdirSync(modelsDir())) if (f.endsWith('.json')) models[f] = fs.readFileSync(path.join(modelsDir(), f), 'utf8');
    let voice = null;
    try { voice = fs.readFileSync(voiceFile(), 'utf8'); } catch (_) {}
    fs.writeFileSync(r.filePath, JSON.stringify({ type: 'miku-backup', v: 2, time: Date.now(), data: d, models, voice }));
    return { ok: true, models: Object.keys(models).length };
  }));
  ipcMain.handle('backup:import', wrap(async () => {
    const r = await dialog.showOpenDialog(parent(), { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    if (j.type !== 'miku-backup' || !j.data) return { error: 'Это не файл резервной копии Мику.' };
    const keep = { apiKey: store.settings.apiKey, keys: { ...(store.settings.keys || {}) } };
    const ds = j.data.settings || {};
    store.d = { ...store.d, ...j.data, settings: { ...store.d.settings, ...ds, perms: { ...store.d.settings.perms, ...(ds.perms || {}) }, apiKey: ds.apiKey || keep.apiKey, keys: { ...keep.keys, ...(ds.keys || {}) } } };
    store.save();
    for (const [f, txt] of Object.entries(j.models || {})) { const n = path.basename(f); if (/\.json$/i.test(n)) fs.writeFileSync(path.join(modelsDir(), n), String(txt)); }
    if (j.voice) fs.writeFileSync(voiceFile(), String(j.voice));
    try { use(store.settings.modelId || 'miku'); } catch (_) {}
    broadcast('cfg-changed'); broadcast('model-changed'); broadcast('voice-changed');
    return { ok: true };
  }));
  ipcMain.handle('voice:get', () => readV());
  ipcMain.handle('voice:save', wrap(patch => {
    const v = { format: 'miku-voice', version: 1, name: 'Мой голос', mode: 'builtin', ...(readV() || {}), ...(patch || {}) };
    if (!MODES.includes(v.mode)) return { error: 'Неизвестный режим голоса.' }; writeV(v); return { ok: true };
  }));
  ipcMain.handle('voice:reset', () => { try { fs.unlinkSync(voiceFile()); } catch (_) {} broadcast('voice-changed'); return true; });
  ipcMain.handle('voice:import', wrap(async () => {
    const r = await dialog.showOpenDialog(parent(), { title: 'Голос Мику (.json)', filters: [{ name: 'miku-voice', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { cancelled: true };
    if (fs.statSync(r.filePaths[0]).size > 8000000) return { error: 'Файл больше 8 МБ.' };
    const j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); const err = validateVoice(j); if (err) return { error: err };
    writeV(j); return { ok: true, name: j.name || 'Голос' };
  }));
  ipcMain.handle('voice:importAudio', wrap(async () => {
    const r = await dialog.showOpenDialog(parent(), { title: 'Короткий звук для голоса (wav/mp3/ogg)', filters: [{ name: 'Аудио', extensions: ['wav', 'mp3', 'ogg'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { cancelled: true };
    const buf = fs.readFileSync(r.filePaths[0]); if (buf.length > SAMPLE_MAX) return { error: 'Звук слишком длинный: нужен короткий файл (до 1,5 МБ, лучше 0,1–0,5 секунды).' };
    const old = readV() || {};
    writeV({ ...old, format: 'miku-voice', version: 1, name: path.basename(r.filePaths[0]).slice(0, 40), mode: 'samples', samples: { default: buf.toString('base64') }, variation: old.variation || 0.16, base_pitch: old.base_pitch || 1 });
    return { ok: true };
  }));
  ipcMain.handle('voice:export', wrap(async () => {
    const v = readV() || { format: 'miku-voice', version: 1, name: 'Мой голос', mode: 'system', system: { language: 'ru-RU', pitch: 1.3, rate: 1.05, voice: '' }, base_pitch: 1, variation: 0.15 };
    const r = await dialog.showSaveDialog(parent(), { defaultPath: 'miku_voice.json', filters: [{ name: 'miku-voice', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { cancelled: true }; fs.writeFileSync(r.filePath, JSON.stringify(v, null, 2)); return { ok: true };
  }));
  ipcMain.handle('voice:tts', wrap(async text => {
    const v = readV(); if (!v) return { error: 'Голос не настроен.' };
    text = String(text || '').slice(0, 600); let h = v.http;
    if (v.mode === 'fish') h = { url: 'https://api.fish.audio/v1/tts', method: 'POST', headers: { Authorization: 'Bearer ' + String(v.api_key).trim(), model: v.fish_model || 's1' }, body: { text: '{text}', reference_id: String(v.voice_id || v.reference_id).trim(), format: 'mp3' }, response: 'audio', format: 'mp3' };
    if (!h || !urlOk(String(h.url))) return { error: 'Внешний TTS не настроен.' };
    const form = h.body_type === 'form', esc = JSON.stringify(text).slice(1, -1), method = (h.method || 'POST').toUpperCase();
    const bodyStr = (typeof h.body === 'string' ? h.body : JSON.stringify(h.body || {})).replace(/\{text\}/g, form ? encodeURIComponent(text) : esc);
    const r = await fetch(String(h.url).replace('{text}', encodeURIComponent(text)), { method, headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...(h.headers || {}) }, body: method === 'GET' ? undefined : bodyStr });
    if (!r.ok) return { error: 'TTS HTTP ' + r.status };
    let buf;
    if (h.response === 'json') { const j = await r.json(); let x = j; for (const k of String(h.json_path || 'audio').split('.')) x = x && x[k]; if (!x) return { error: 'В ответе TTS нет аудио (json_path).' }; buf = Buffer.from(String(x).split('base64,').pop(), 'base64'); }
    else buf = Buffer.from(await r.arrayBuffer());
    const f = String(h.format || 'mp3').toLowerCase();
    return { mime: f === 'wav' ? 'audio/wav' : f === 'ogg' ? 'audio/ogg' : 'audio/mpeg', data: buf.toString('base64') };
  }));
}
module.exports = { register, validateModel, validateVoice, slug };
