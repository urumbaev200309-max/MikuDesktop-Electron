// Мозг: запросы к нейросети (Gemini / OpenAI-совместимые / Claude), решение следующего шага, разбор ошибок, расшифровка голоса.
const { resolve } = require('./providers');
const mods = require('./modules');
const rel = require('./relation');

function extractJson(raw) {
  let t = String(raw || '').trim().replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

async function postJson(url, body, headers, signal) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  const txt = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${txt.slice(0, 160)}`);
  return JSON.parse(txt);
}

/** opts: { image (b64 jpeg), audio {mime,data}, json (ждём JSON), signal, system } */
async function callModel(s, prompt, opts = {}) {
  const p = resolve(s);
  if (p.needsKey && !p.key) throw new Error('NO_KEY');
  const { image, audio, json, signal, system } = opts;
  if (p.kind === 'gemini') {
    const parts = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: 'image/jpeg', data: image } });
    if (audio) parts.push({ inlineData: { mimeType: audio.mime, data: audio.data } });
    const body = { contents: [{ role: 'user', parts }] };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (json) body.generationConfig = { responseMimeType: 'application/json' };
    const j = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`, body, { 'x-goog-api-key': p.key }, signal);
    return ((j.candidates || [])[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
  }
  if (audio) throw new Error('Голос понимает только Gemini — выбери его или пиши текстом.');
  if (!p.url) throw new Error('NO_URL');
  if (p.kind === 'anthropic') {
    const content = [];
    if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
    content.push({ type: 'text', text: prompt });
    const j = await postJson(p.url, { model: p.model, max_tokens: 1500, system: system || undefined, messages: [{ role: 'user', content }] }, { 'x-api-key': p.key, 'anthropic-version': '2023-06-01' }, signal);
    return (j.content || []).map(x => x.text || '').join('').trim();
  }
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  msgs.push({ role: 'user', content: image ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } }] : prompt });
  const headers = p.key ? { Authorization: 'Bearer ' + p.key } : {};
  const j = await postJson(p.url, { model: p.model, messages: msgs }, headers, signal);
  return String(j.choices?.[0]?.message?.content || '').trim();
}

const NEG = /(?:^|[\s,.;!?])((?:без|никаких|кроме)\s+[^,.;!?\n]{2,40}|не\s+(?:рисуй|делай|используй|добавляй|трогай|нажимай|открывай|удаляй|пиши|меняй|ставь|включай|выключай|закрывай|отправляй|звони|покупай|заливай|штрихуй|обводи)[^,.;!?\n]{0,40}|нельзя\s+[^,.;!?\n]{2,40})/gi;
function constraintsLine(goal) {
  const found = [...new Set([...String(goal || '').matchAll(NEG)].map(m => m[1].trim()))].slice(0, 6);
  return found.length ? '\nСТРОГИЕ ОГРАНИЧЕНИЯ ПОЛЬЗОВАТЕЛЯ (важнее всех правил, нарушать нельзя, сверяйся на каждом шаге): ' + found.join('; ') + '. «без штриховки» = в draw не заливай штриховкой, только контуры; «без контура» = без линий контура; «без заливки» = только линии.' : '';
}

function buildPrompt(o) {
  const s = o.settings;
  const hist = (o.history || []).map(h => `${h.role}: ${h.text}`).join('\n');
  const mode = s.askFirst
    ? 'ОСТОРОЖНОСТЬ: не действуй по своей инициативе. Если пользователь просто беседует или спрашивает — action="done" и ответ словами. Если просьба неоднозначна или действие необратимо (удаление, отправка, платежи) — action="ask" и ОДИН короткий вопрос.'
    : 'Действуй уверенно, если просьба понятна; уточняй только при реальной неоднозначности или необратимых действиях (action="ask").';
  const vision = o.vision
    ? `КООРДИНАТЫ: ВСЕ x, y, x2, y2 — в НОРМАЛИЗОВАННОЙ системе 0..1000 относительно ТЕКУЩЕГО изображения: (0,0) — левый верх, (1000,1000) — правый низ. На снимке подписана сетка через каждые 100 единиц; определяй x и y цели по сетке ОТДЕЛЬНО. Красные крестики — куда ты кликала на прошлом шаге: цель не под крестиком = промах, сдвинь точку.${o.zoomed ? '\nВИД: сейчас УВЕЛИЧЕННЫЙ участок экрана — координаты внутри него снова 0..1000, ты можешь кликать прямо по нему.' : ''}`
    : 'ЗРЕНИЯ У ТЕБЯ НЕТ (модель не читает картинки): скриншота не будет. Действуй инструментами без кликов (файлы, окна, поиск, команды) и горячими клавишами (key), а мышью не целься.';
  return `${o.personality}
${rel.promptLine(o.relation)}${mode}
${vision}
Система: ${o.env}
Что ты знаешь о пользователе: ${(o.facts || []).join('; ') || 'пока ничего'}${s.notes && s.notes.trim() ? '\nЗаметки пользователя: ' + s.notes.trim().slice(0, 800) : ''}
${o.lessons ? 'ЧТО Я УЖЕ ЗНАЮ (🎓 научил пользователь, ✅ рабочий путь, ⚠ прошлая ошибка — применяй):\n' + o.lessons + '\n' : ''}${o.modules ? o.modules + '\n' : ''}Диалог:
${hist}
ЗАПРОС: "${o.goal}"${constraintsLine(o.goal)}
Уже сделано (out — результат инструмента, failed — не сработало): ${JSON.stringify(o.steps.slice(-8))}
Элементы интерфейса активного окна (name/type/x/y/размер в 0..1000): ${o.ui || 'нет данных'}

ДЕЙСТВИЯ (action): click(x,y), double_click(x,y), right_click(x,y), drag(x,y→x2,y2,amount=мс), hold(x,y,amount=мс), scroll(amount=шагов, +вниз/−вверх), key(text — "ctrl+c", "enter", "alt+tab", "ctrl+l"), type(text — в поле в фокусе; target="clear" — сперва выделить всё и заменить; amount=1 — нажать Enter после), type_into(x,y,text — кликнуть в поле и напечатать; amount=1 → потом Enter; target="clear" заменит содержимое) — ЛУЧШИЙ способ писать в чатах, формах и поиске, type_keys(text — побуквенный набор, если вставка не сработала), triple_click(x,y — выделить строку), middle_click(x,y), move(x,y — навести курсор), keys(text="ctrl+a ctrl+c" — несколько сочетаний подряд через пробел), draw(x,y,x2,y2 — холст; content=JSON, см. РИСОВАНИЕ), zoom(x,y — приблизить участок вокруг точки и посмотреть ближе; ИСПОЛЬЗУЙ, если цель мелкая или не уверена), wait(amount=мс), open_url(text), open_app(target), run_command(text — ВСЕГДА requires_confirm=true), done, ask.
ИНСТРУМЕНТЫ БЕЗ КЛИКОВ (предпочитай их кликам; результат придёт в "out"): fs_list(text=папка) · fs_read(text=файл) · fs_search(text=папка, target=часть имени) · fs_write(text=файл, content=текст, target="append" для дозаписи) · fs_mkdir(text) · fs_copy(text, target) · fs_move(text, target) · fs_delete(text — в корзину) · fs_open(text) · fs_reveal(text) · win_list() · win_focus(text=часть заголовка) · clip_read() · clip_write(content) · notify(text) · volume(text="up|down|mute" или amount=0..100) · sys_info() · proc_list() · proc_kill(text=имя) · remind(text, amount=минуты) · lock() · web_get(text=URL) · web_search(text=запрос) · screen_info() · engine(target, text — движок установленного модуля: шахматы/крестики-нолики/4 в ряд/судоку; формат смотри в описании модуля) · art(content=SVG, text=название — красивый рисунок в окне и в Изображения/Miku).
Файлы доступны только в разрешённых папках; пути пиши как "~/Documents/файл.txt". Не придумывай содержимое файлов — сначала fs_read.
ВОЗМОЖНОСТИ: ты УМЕЕШЬ управлять компьютером (мышь, клавиатура, окна, файлы), открывать приложения и рисовать — никогда не отвечай «не могу», «не умею» или «у меня нет доступа». Если нужно разрешение — просто выполни действие: приложение само спросит пользователя; при его отказе спокойно остановись.
ПЛАН: перед ПЕРВЫМ действием (не done/ask) заполни "plan" — 1–3 коротких строки. Не торопись: если неясно, что нужно, — action="ask".
ПЕЧАТЬ ЗА ПОЛЬЗОВАТЕЛЯ: просьбы «напиши/ответь/отправь/набери … в Telegram/WhatsApp/Discord/почте/форме» — ЯВНАЯ команда, выполняй сразу, без переспрашиваний и без requires_confirm. Порядок: открой нужный чат (клик по чату или ctrl+k / поиск), type_into(x,y центра поля «Сообщение», text=текст, amount=1 → Enter отправит). Если текст не указан — сочини сама, коротко, в стиле пользователя, на языке собеседника. Переспроси ТОЛЬКО если неясно, КОМУ писать. Не комментируй «не могу печатать» — ты можешь. Если после ввода текста на скриншоте его нет — повтори type_keys.
РИСОВАНИЕ. (1) Красивая картина: action=art, content=ПОЛНАЯ SVG (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">) — композиция, градиенты (linearGradient/radialGradient), плавные path-кривые C/Q/A, тени, детали, 20–80 элементов, продуманная палитра; НИКАКИХ овалов-«каракуль» вместо формы — выводи контуры кривыми; text=название. (2) Рисовать мышью в Paint/браузере/любом холсте: сначала выбери кисть и толщину, затем draw: x,y,x2,y2 — прямоугольник холста на скриншоте, content=JSON {"svg":"<svg viewBox=\"0 0 1000 1000\">…</svg>"} или {"strokes":[{"color":"#d33","pts":[[x,y],…]}]} (0..1000 внутри рисунка) или {"image":"~/Pictures/x.png","colors":8}; чтобы менялись цвета, добавь "palette":[{"color":"#ff0000","x":..,"y":..}] — координаты цветных ячеек палитры на скриншоте; "brush":толщина кисти px (по умолчанию 6). Для мыши в SVG используй сплошные fill/stroke-цвета (градиенты для мыши не работают — разбей на полосы цветов).
ПРАВИЛА: 0) без явной просьбы ничего не делай (болтовня и вопросы — только слова). 1) клик — в ЦЕНТР элемента. 2) перед type сначала click по полю (или сразу type_into). 3) шорткаты надёжнее мыши: ctrl+l для адреса, ctrl+t, ctrl+w, alt+tab. 4) не повторяй провалившийся шаг больше раза — смени способ (zoom, шорткат, type_keys, другая точка). 5) перед done убедись по скриншоту, что результат достигнут. 6) requires_confirm=true только для необратимого, о чём пользователь НЕ просил прямо (удаление файлов, покупки, команды терминала); отправка сообщения по просьбе пользователя подтверждения НЕ требует. 7) новый устойчивый факт о пользователе — в "remember" (не пароли и карты). 8) "emotion": happy|love|laugh|surprised|sad|shy|wink|angry|think|neutral.
ЭМОЦИИ (поле emotion): happy|excited|love|laugh|giggle|surprised|sad|cry|shy|wink|angry|annoyed|think|proud|sleepy|confused|scared|bored|dizzy|hug|nod|shake_no|bow|clap|sigh|stretch|peek|wiggle|dance|wave|sparkle|neutral — выбирай самую точную, не только happy и neutral, и меняй между фразами.
Отвечай ТОЛЬКО валидным JSON:
{"thought":"что вижу и почему этот шаг (до 25 слов)","action":"done","reply":"живой ответ","emotion":"neutral","x":0,"y":0,"x2":0,"y2":0,"text":"","target":"","amount":0,"content":"","plan":"","requires_confirm":false,"remember":""}`;
}

function normalizeStep(c) {
  const n = v => (Number.isFinite(+v) ? Math.round(+v) : 0);
  return {
    thought: String(c.thought || '').slice(0, 200), action: String(c.action || 'done'), reply: String(c.reply || ''), emotion: String(c.emotion || ''),
    x: n(c.x), y: n(c.y), x2: n(c.x2), y2: n(c.y2), text: String(c.text || ''), target: String(c.target || ''), amount: n(c.amount),
    content: String(c.content || ''), plan: String(c.plan || ''), requires_confirm: !!c.requires_confirm, remember: String(c.remember || '')
  };
}

async function decide(o) {
  let last;
  const p = resolve(o.settings);
  const prompt = buildPrompt({ ...o, vision: p.vision && !!o.imageB64, modules: o.modules });
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const raw = await callModel(o.settings, prompt, { image: p.vision ? o.imageB64 : null, json: true, signal: o.signal });
      return normalizeStep(JSON.parse(extractJson(raw)));
    } catch (e) {
      last = e;
      if (e.name === 'AbortError' || e.message === 'NO_KEY' || e.message === 'NO_URL') break;
      if (attempt < 4 && /HTTP (429|503|500|502|504)/.test(e.message) && !/PerDay|per day|daily/i.test(e.message)) { const h = /retry(?:Delay|-after|\s+in)\D{0,6}(\d+(?:\.\d+)?)/i.exec(e.message); await new Promise(r => setTimeout(r, Math.min(20000, Math.max(1500, h ? h[1] * 1000 : 2500 * attempt)))); continue; }
      if (attempt === 1 && e instanceof SyntaxError) continue;
      break;
    }
  }
  const say = (reply, emotion = 'sad') => normalizeStep({ action: 'done', reply, emotion });
  if (last && last.message === 'NO_KEY') return say('Мне нужен API-ключ — открой настройки (⚙) и вставь его.', 'think');
  if (last && last.message === 'NO_URL') return say('Не указан адрес провайдера — загляни в настройки.', 'think');
  if (last && last.name === 'AbortError') return say('', '');
  if (last && /HTTP 401|HTTP 403/.test(last.message)) return say('Ключ не подошёл (401/403). Проверь его в настройках.');
  if (last && /HTTP (429|503)/.test(last.message)) return say('Серверы перегружены. Давай чуть позже?');
  if (last && /fetch failed|ENOTFOUND|ECONN/.test(String(last.message) + String(last.cause || ''))) return say('Похоже, нет связи с сервером…');
  if (last && /HTTP/.test(last.message)) return say('Ошибка сервера: ' + last.message.slice(0, 120));
  return say('Не смогла разобрать ответ нейросети. Повтори, пожалуйста!');
}

async function reflect(settings, goal, steps, feedback, app) {
  const prompt = `Ты — Мику. Проанализируй прогон задачи на компьютере${app ? ' (окно: ' + app + ')' : ''}.
Задача: "${goal}". ${feedback ? 'Пользователь недоволен: "' + feedback + '". ' : ''}
Шаги (ok — выполнено, changed — изменился ли экран): ${JSON.stringify(steps.slice(-12))}
Сформулируй 1–3 коротких урока по-русски (до 140 символов): что не сработало и что делать иначе в этом приложении. Ответ — только JSON-массив строк.`;
  try {
    const raw = await callModel(settings, prompt, {});
    const m = raw.match(/\[[\s\S]*\]/);
    return JSON.parse(m ? m[0] : '[]').filter(x => typeof x === 'string').slice(0, 3);
  } catch (_) { return []; }
}

async function transcribe(settings, audio) {
  return callModel(settings, 'Дословно запиши, что сказано в аудио, по-русски, без комментариев. Если речи нет — верни пустую строку.', { audio });
}

module.exports = { decide, reflect, transcribe, callModel, extractJson, normalizeStep, buildPrompt };
