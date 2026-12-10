// Мозг: запросы к нейросети (Gemini / Groq / OpenRouter / любой OpenAI-совместимый) и разбор ответа.
const { byId } = require('./providers');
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

async function callModel(s, prompt, imageB64, expectJson, signal) {
  const prov = byId(s.provider); const key = (s.apiKey || '').trim();
  if (!key && !prov.noKey) throw new Error('NO_KEY');
  const model = (s.model || '').trim() || prov.model; const img = prov.vision ? imageB64 : null;
  if (prov.kind === 'gemini') {
    const parts = [{ text: prompt }]; if (img) parts.push({ inlineData: { mimeType: 'image/jpeg', data: img } });
    const body = { contents: [{ parts }] }; if (expectJson) body.generationConfig = { responseMimeType: 'application/json' };
    const j = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, body, { 'x-goog-api-key': key }, signal);
    return j.candidates[0].content.parts.map(p => p.text || '').join('');
  }
  const url = (s.url || '').trim() || prov.url; if (!url) throw new Error('NO_URL');
  if (prov.kind === 'anthropic') {
    const content = []; if (img) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img } }); content.push({ type: 'text', text: prompt });
    const j = await postJson(url, { model, max_tokens: 1200, messages: [{ role: 'user', content }] }, { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal);
    return (j.content || []).map(c => c.text || '').join('');
  }
  const content = img ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + img } }] : prompt;
  const headers = key ? { Authorization: 'Bearer ' + key } : {};
  const j = await postJson(url, { model, messages: [{ role: 'user', content }] }, headers, signal);
  return j.choices[0].message.content;
}

function buildPrompt(o) {
  const hist = (o.history || []).map(h => `${h.role}: ${h.text}`).join('\n');
  const mode = o.settings.askFirst
    ? 'ОСТОРОЖНОСТЬ: не действуй по своей инициативе. Если пользователь просто беседует или спрашивает — action="done" и ответ словами. Если просьба неоднозначна или действие необратимо (удаление, отправка, платежи) — action="ask" и ОДИН короткий вопрос.'
    : 'Действуй уверенно, если просьба понятна; уточняй только при реальной неоднозначности или необратимых действиях (action="ask").';
  return `${o.settings.personality}
${mode}
КООРДИНАТЫ: ВСЕ x, y, x2, y2 даны в НОРМАЛИЗОВАННОЙ системе 0..1000: (0,0) — левый верх скриншота, (1000,1000) — правый низ. На скриншоте подписана сетка через каждые 100 единиц. Определяй x и y цели по сетке ОТДЕЛЬНО. Красные крестики — куда ты кликала на прошлом шаге: если цель не под крестиком, ты промахнулась — сдвинь точку.
Система: ${o.env}
Что ты знаешь о пользователе: ${(o.facts || []).join('; ') || 'пока ничего'}
${o.lessons ? 'УРОКИ ИЗ ПРОШЛЫХ ОШИБОК (обязательно учти):\n' + o.lessons + '\n' : ''}Диалог:
${hist}
ЗАПРОС: "${o.goal}"
Уже сделано: ${JSON.stringify(o.steps.slice(-8))}
Элементы интерфейса активного окна (name/type/x/y/w/h в 0..1000): ${o.ui || 'нет данных'}

ДЕЙСТВИЯ (action): click(x,y), double_click(x,y), right_click(x,y), drag(x,y→x2,y2,amount=мс), hold(x,y,amount=мс — удерживать кнопку мыши), type(text — печать в текущее поле), key(text — сочетание, например "ctrl+c", "enter", "alt+tab"), scroll(amount=шагов, +вниз/−вверх), wait(amount=мс), open_url(text), open_app(target), run_command(text — команда оболочки, ВСЕГДА requires_confirm=true), done, ask.
ИНСТРУМЕНТЫ БЕЗ КЛИКОВ (предпочитай их кликам, когда подходят; результат придёт в "out" следующего шага; text/target/content/amount — аргументы):
  fs_list(text=папка) · fs_read(text=файл) · fs_search(text=папка, target=часть имени) · fs_write(text=файл, content=текст, target="append" для дозаписи) · fs_mkdir(text) · fs_copy(text=откуда, target=куда) · fs_move(text, target) · fs_delete(text — в корзину) · fs_open(text=файл) · fs_reveal(text)
  win_list() · win_focus(text=часть заголовка окна) · clip_read() · clip_write(content) · notify(text) · volume(text="up|down|mute" или amount=0..100) · sys_info() · proc_list() · proc_kill(text=имя процесса)
  remind(text, amount=минуты) · lock() · web_get(text=URL — прочитать страницу) · web_search(text=запрос)
  Файлы доступны только в разрешённых папках (Рабочий стол, Документы, Загрузки, Изображения, Музыка, Видео). Пути пиши как "~/Documents/файл.txt". Не придумывай содержимое файлов — сначала fs_read.
ПЛАН: перед ПЕРВЫМ действием (не done/ask) заполни "plan" — 1–3 коротких строки, что именно ты сделаешь; пользователь одобрит или откажет. Не торопись: если неясно, что именно нужно, — action="ask".
ГОЛОВОЛОМКИ: puzzle(target=tictactoe|connect4|sudoku, text=доска: строки через /, символы X O и точка для пустой клетки; через | можно указать, кем ходить, например X.O/.X./..O|X) — офлайн-решатель, используй его вместо угадывания.
ОТНОШЕНИЯ: в КАЖДОМ ответе заполни tone (kind|neutral|rude|abusive — тон ТЕКУЩЕГО сообщения) и risk (normal|lewd|scary|illegal).
${o.relNote || ''}
ПРАВИЛА: 0) без явной просьбы пользователя ничего не делай: болтовня и вопросы — только слова. 1) точка клика — ЦЕНТР нужного элемента. 2) Перед type убедись, что поле в фокусе (сначала click). 3) Не повторяй провалившийся шаг больше раза — смени подход. 4) Если задач несколько, не ставь done, пока не выполнены все. 5) Удаление, отправка, покупки, команды: requires_confirm=true. 6) Новый устойчивый факт о пользователе пиши в "remember" (не пароли и не карты). 7) "emotion": happy|love|laugh|surprised|sad|shy|wink|angry|think|neutral.
Отвечай ТОЛЬКО валидным JSON:
{"action":"done","reply":"живой ответ Мику","emotion":"neutral","x":0,"y":0,"x2":0,"y2":0,"text":"","target":"","amount":0,"content":"","plan":"","requires_confirm":false,"remember":"","tone":"neutral","risk":"normal"}`;
}

function normalizeStep(c) {
  const n = v => (Number.isFinite(+v) ? Math.round(+v) : 0);
  return {
    action: String(c.action || 'done'), reply: String(c.reply || ''), emotion: String(c.emotion || ''),
    x: n(c.x), y: n(c.y), x2: n(c.x2), y2: n(c.y2), text: String(c.text || ''), target: String(c.target || ''),
    amount: n(c.amount), requires_confirm: !!c.requires_confirm, remember: String(c.remember || ''),
    content: String(c.content || ''), plan: String(c.plan || ''), tone: String(c.tone || 'neutral'), risk: String(c.risk || 'normal')
  };
}

async function decide(o) {
  let last, lastRaw = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw = await callModel(o.settings, buildPrompt(o), o.imageB64, true, o.signal); lastRaw = String(raw || '').trim();
      return normalizeStep(JSON.parse(extractJson(raw)));
    } catch (e) {
      last = e;
      if (e.name === 'AbortError' || e.message === 'NO_KEY') break;
      if (attempt === 1 && /HTTP (429|503)/.test(e.message)) { await new Promise(r => setTimeout(r, 1200)); continue; }
      if (attempt === 1 && e instanceof SyntaxError) continue;
      if (e instanceof SyntaxError && lastRaw) return normalizeStep({ action: 'done', reply: lastRaw.replace(/^[\s`]*(json)?/i, '').slice(0, 700) });
      break;
    }
  }
  if (last && last.message === 'NO_KEY') return normalizeStep({ action: 'done', reply: 'Ты ещё не вписал API-ключ — открой настройки в чате, и я всё смогу!', emotion: 'shy' });
  if (last && last.name === 'AbortError') return normalizeStep({ action: 'done', reply: '' });
  if (last && /HTTP (429|503)/.test(last.message)) return normalizeStep({ action: 'done', reply: 'Серверы перегружены. Давай чуть позже?', emotion: 'sad' });
  if (last && /fetch failed|ENOTFOUND|ECONN/.test(String(last.message) + String(last.cause || ''))) return normalizeStep({ action: 'done', reply: 'Похоже, нет интернета…', emotion: 'sad' });
  return normalizeStep({ action: 'done', reply: 'Ой, не смогла разобрать ответ нейросети. Повтори, пожалуйста!', emotion: 'sad' });
}

/** Разбор ошибок: 1–3 коротких урока (JSON-массив строк). */
async function reflect(settings, goal, steps, feedback, app) {
  const prompt = `Ты — Мику. Проанализируй прогон задачи на компьютере${app ? ' (окно: ' + app + ')' : ''}.
Задача: "${goal}". ${feedback ? 'Пользователь недоволен: "' + feedback + '". ' : ''}
Шаги (ok — выполнено, changed — изменился ли экран): ${JSON.stringify(steps.slice(-12))}
Сформулируй 1–3 коротких урока по-русски (до 140 символов каждый): что не сработало и что делать иначе в этом приложении. Ответ — только JSON-массив строк.`;
  try {
    const raw = await callModel(settings, prompt, null, false);
    const m = raw.match(/\[[\s\S]*\]/);
    const arr = JSON.parse(m ? m[0] : '[]');
    return arr.filter(x => typeof x === 'string').slice(0, 3);
  } catch (_) { return []; }
}

module.exports = { decide, reflect, callModel, extractJson, normalizeStep, buildPrompt };
