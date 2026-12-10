// Модули-навыки (из телефонной версии): включённые добавляют свои инструкции в мозг. Свои — из JSON.
const BUILTIN = [
  { id: 'coder', title: 'Программист', desc: 'Помогает с кодом, терминалом и ошибками.', prompt: 'МОДУЛЬ «ПРОГРАММИСТ»: при вопросах по коду отвечай точно, давай короткие рабочие примеры; ошибки разбирай по тексту (скриншот или буфер clip_read); команды терминала предлагай через run_command с requires_confirm=true.' },
  { id: 'research', title: 'Исследователь', desc: 'Ищет в интернете и читает страницы сама.', prompt: 'МОДУЛЬ «ИССЛЕДОВАТЕЛЬ»: на вопросы о фактах и новостях сначала web_search, затем web_get лучших 1–2 ссылок; отвечай своими словами и называй источники (домены).' },
  { id: 'files', title: 'Порядок в файлах', desc: 'Раскладывает Загрузки и Рабочий стол по папкам.', prompt: 'МОДУЛЬ «ПОРЯДОК В ФАЙЛАХ»: для уборки сначала fs_list, предложи схему папок (Документы, Изображения, Архивы…) и жди согласия, затем fs_mkdir и fs_move по одному файлу; удалять только в корзину и только с отдельным согласием.' },
  { id: 'translator', title: 'Переводчик', desc: 'Переводит текст из буфера и с экрана.', prompt: 'МОДУЛЬ «ПЕРЕВОДЧИК»: если просят перевести «это» — возьми текст из clip_read или со скриншота; верни перевод и положи его в буфер через clip_write.' }
];
const AI_PROMPT = 'Помоги создать модуль для ИИ-помощницы Мику. Верни ТОЛЬКО JSON: {"id":"латиницей","title":"Название","desc":"1 строка","prompt":"подробные инструкции для Мику: когда включаться, какие инструменты использовать и как"}. Тема модуля: ';

const cfg = store => (store.settings.modules = store.settings.modules || { on: [], custom: [] });
const all = store => [...BUILTIN, ...(cfg(store).custom || [])];
const isOn = (store, id) => cfg(store).on.includes(id);
function setOn(store, id, on) { const c = cfg(store); c.on = on ? [...new Set([...c.on, id])] : c.on.filter(x => x !== id); store.setSettings({ modules: c }); }
function activePrompt(store) {
  const on = all(store).filter(m => isOn(store, m.id));
  return on.length ? 'УСТАНОВЛЕННЫЕ МОДУЛИ (используй, когда уместно):\n' + on.map(m => m.prompt.slice(0, 1600)).join('\n') : '';
}
/** @returns null при успехе или текст ошибки */
function importJson(store, txt) {
  try {
    const o = JSON.parse(txt);
    const id = String(o.id || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24);
    if (!id || !o.title || String(o.prompt || '').length < 20) return 'Нужны поля id, title и prompt (от 20 символов)';
    if (BUILTIN.some(b => b.id === id)) return `id «${id}» занят встроенным модулем`;
    const c = cfg(store); c.custom = (c.custom || []).filter(m => m.id !== id).concat([{ id, title: String(o.title).slice(0, 30), desc: String(o.desc || '').slice(0, 120), prompt: String(o.prompt).slice(0, 3000), custom: true }]);
    c.on = [...new Set([...c.on, id])]; store.setSettings({ modules: c }); return null;
  } catch (e) { return 'Не похоже на модуль: ' + String(e.message).slice(0, 60); }
}
function removeCustom(store, id) { const c = cfg(store); c.custom = (c.custom || []).filter(m => m.id !== id); c.on = c.on.filter(x => x !== id); store.setSettings({ modules: c }); }
module.exports = { BUILTIN, AI_PROMPT, all, isOn, setOn, activePrompt, importJson, removeCustom };
