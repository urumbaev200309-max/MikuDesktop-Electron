(async () => {
const $ = (s) => document.querySelector(s);
const I = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const TABS = [
  ['ai', 'Нейросеть', I('<path d="M12 2a5 5 0 0 0-5 5v1H6a3 3 0 0 0-3 3v2a3 3 0 0 0 3 3h1v1a5 5 0 0 0 10 0v-1h1a3 3 0 0 0 3-3v-2a3 3 0 0 0-3-3h-1V7a5 5 0 0 0-5-5z"/><circle cx="9.5" cy="11.5" r="1"/><circle cx="14.5" cy="11.5" r="1"/>')],
  ['look', 'Мику', I('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>')],
  ['perms', 'Права', I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>')],
  ['agent', 'Агент и модули', I('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>')],
  ['mem', 'Память', I('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>')],
  ['log', 'Журнал', I('<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>')],
  ['about', 'Клавиши', I('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>')]
];
let cfg = await miku.invoke('cfg:get'), tab = 'ai';
const save = async (p) => { const r = await miku.invoke('cfg:save', p); Object.assign(cfg, p); return r; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
const sw = (k, label, sub = '') => `<div class="row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><div class="sw"><input type="checkbox" data-k="${k}" ${cfg[k] ? 'checked' : ''}><i></i></div></div>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.btn'); if (!b) return;
  const r = document.createElement('span'), s = Math.max(b.offsetWidth, b.offsetHeight), rc = b.getBoundingClientRect();
  r.className = 'rip'; r.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - rc.left - s / 2}px;top:${e.clientY - rc.top - s / 2}px`; b.appendChild(r); setTimeout(() => r.remove(), 600);
});
function bind(root) {
  root.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('change', async () => {
    const k = el.dataset.k, v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? +el.value : el.value;
    const r = await save({ [k]: v });
    if (k === 'hotkey' && !r.hotkeyOk) { toast('Это сочетание занято системой'); el.value = cfg.hotkey; } else if (k !== 'size') toast('Сохранено');
  }));
}
function nav() {
  $('#nav').innerHTML = TABS.map(([id, t, ic]) => `<button data-t="${id}" class="${id === tab ? 'on' : ''}">${ic}${t}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach((b) => b.onclick = () => { tab = b.dataset.t; nav(); render(); });
}
async function accent() {
  const raw = await miku.invoke('model:get'); let a = '#7ff7ea', a2 = '#ff7aa8';
  try { const j = JSON.parse(raw); if (j.theme && j.theme.accent) { a = j.theme.accent; a2 = j.theme.accent2 || a2; } else if (j.palette) {
    const cnt = {}; for (const r of Object.values(j.frames.idle ? { idle: j.frames.idle } : {})) for (const row of r) for (const c of row) if (c !== '.') cnt[c] = (cnt[c] || 0) + 1;
    const top = Object.entries(cnt).sort((x, y) => y[1] - x[1]).map(([c]) => j.palette[c]).filter((c) => c && /^#/.test(c) && (() => { const n = parseInt(c.slice(1, 7), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 90 && (mx - mn) / mx > .35; })());
    if (top[0]) a = top[0]; if (top[1]) a2 = top[1]; } } catch {}
  document.documentElement.style.setProperty('--a', a); document.documentElement.style.setProperty('--a2', a2);
  $('#bn').textContent = (await miku.invoke('cfg:get')).modelName;
}
async function relBar() { const r = await miku.invoke('rel:get'); $('#trust span').style.width = r.trust + '%'; $('#trust span').style.background = r.color; $('#tl').textContent = `Отношение: ${r.name} (${r.trust}%)`; }

const P = {};
P.ai = () => {
  const cur = cfg.providers.find((p) => p.id === cfg.provider) || cfg.providers[0], local = cur.local;
  return `<h2>Нейросеть</h2><p class="sub">Любой провайдер и любой ключ — ключ хранится отдельно для каждого.</p>
  <div class="card"><h3>Провайдер</h3><div class="grid">${cfg.providers.map((p) => `<div class="pc ${p.id === cfg.provider ? 'on' : ''}" data-p="${p.id}"><b>${esc(p.label)}</b><span class="tag ${p.vision ? 'ok' : 'no'}">${p.local ? 'локально' : p.vision ? 'видит экран' : 'без зрения'}</span></div>`).join('')}</div></div>
  <div class="card"><h3>Доступ</h3>
  ${local ? '' : `<div class="row"><label>API-ключ<input type="password" id="key" placeholder="вставь ключ ${esc(cur.label)}" value="${esc((cfg.keys && cfg.keys[cfg.provider]) || '')}"></label></div>`}
  <div class="row"><label>Модель<small>по умолчанию: ${esc(cur.model || '—')}</small><input type="text" data-k="model" value="${esc(cfg.model)}" placeholder="${esc(cur.model)}"></label></div>
  ${local || cur.id === 'custom' ? `<div class="row"><label>Адрес (OpenAI-совместимый)<input type="text" data-k="url" value="${esc(cfg.url)}" placeholder="${esc(cur.url || 'http://localhost:1234/v1/chat/completions')}"></label></div>${sw('vision', 'Модель читает картинки', 'выключи, если модель текстовая')}` : ''}
  <div class="row"><button class="btn pri" id="test">Проверить связь</button><span class="st" id="tst"></span></div></div>`;
};
P.ai.after = () => {
  document.querySelectorAll('.pc').forEach((c) => c.onclick = async () => { await save({ provider: c.dataset.p, model: '', url: '' }); render(); });
  const k = $('#key'); if (k) k.onchange = () => save({ keys: { ...(cfg.keys || {}), [cfg.provider]: k.value.trim() } }).then(() => toast('Ключ сохранён'));
  $('#test').onclick = async () => {
    const st = $('#tst'); st.className = 'st'; st.textContent = 'проверяю…';
    const keys = { ...(cfg.keys || {}) }; if (k) keys[cfg.provider] = k.value.trim();
    const r = await miku.invoke('provider:test', { keys, model: cfg.model, url: cfg.url, provider: cfg.provider, vision: cfg.vision });
    st.className = 'st ' + (r.ok ? 'ok' : 'bad'); st.textContent = r.ok ? `работает · ${r.ms} мс · ${r.vision ? 'видит экран' : 'без зрения'}` : 'ошибка: ' + r.error;
  };
};
P.look = () => `<h2>Мику</h2><p class="sub">Облик, поведение и горячие клавиши.</p>
  <div class="card"><h3>Облик</h3><div class="row"><button class="btn" data-m="miku">Мику (стандарт)</button><button class="btn" data-m="teto">Касане Тето</button><button class="btn" data-m="sample">Пример модели</button><button class="btn pri" id="load">Загрузить свою (.json)</button></div>
  <small>Имя и цвета интерфейса подстраиваются под модель.</small>
  <div class="row"><label>Размер: <b id="szv">${cfg.size}</b> px<input type="range" min="100" max="220" step="5" data-k="size" value="${cfg.size}"></label></div></div>
  <div class="card"><h3>Поведение</h3>${sw('summonToCursor', 'Появляться у курсора', 'при вызове горячей клавишей')}${sw('alwaysOnTop', 'Поверх всех окон')}${sw('autostart', 'Запускать вместе с системой')}${sw('blip', 'Звук печати реплик')}${sw('idleChat', 'Говорить самой', 'раз в несколько минут')}${sw('monitor', 'Следить за ПК', 'предупреждать про память, диск и батарею')}
  <div class="row"><label>Горячая клавиша вызова<input type="text" id="hk" data-k="hotkey" value="${esc(cfg.hotkey)}" readonly><small>нажми поле и сочетание</small></label></div></div>
  <div class="card"><h3>Характер</h3><textarea data-k="personality">${esc(cfg.personality)}</textarea></div>`;
P.look.after = () => {
  document.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => { if (b.dataset.m === 'miku') await miku.invoke('model:reset'); else await miku.invoke('model:preset', b.dataset.m); toast('Облик изменён'); });
  $('#load').onclick = async () => { const r = await miku.invoke('model:load'); if (r.error) toast(r.error); else if (r.ok) toast('Загружено: ' + r.name); };
  const sz = document.querySelector('[data-k=size]'); sz.oninput = () => { $('#szv').textContent = sz.value; };
  const hk = $('#hk'); hk.onfocus = () => miku.invoke('hotkey:pause', true); hk.onblur = () => miku.invoke('hotkey:pause', false);
  hk.onkeydown = (e) => {
    e.preventDefault(); if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const m = [e.ctrlKey || e.metaKey ? 'CommandOrControl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean);
    if (!m.length) return toast('Нужен модификатор: Ctrl/Alt/Shift');
    hk.value = [...m, e.key.length === 1 ? e.key.toUpperCase() : e.key.replace('Arrow', '')].join('+'); hk.dispatchEvent(new Event('change')); hk.blur();
  };
};
P.perms = () => `<h2>Права и безопасность</h2><p class="sub">Мику действует только в рамках этих правил.</p>
  <div class="card"><h3>Категории</h3>${Object.entries(cfg.cats).map(([k, l]) => `<div class="row"><label>${esc(l)}</label><select data-perm="${k}" style="width:190px"><option value="ask">спрашивать</option><option value="allow">разрешено</option><option value="deny">запрещено</option></select></div>`).join('')}
  <small>Удаление, команды терминала, завершение процессов, блокировка и перезапись файлов спрашивают разрешение всегда.</small></div>
  <div class="card"><h3>Осторожность</h3>${sw('askFirst', 'Сначала спрашивать, а не действовать', 'без явной просьбы — только разговор')}${sw('planFirst', 'Показывать план и ждать одобрения')}${sw('safeMode', 'Подтверждать важные действия')}</div>
  <div class="card"><h3>Файлы и окна</h3><div class="row"><label>Дополнительные папки (через ;)<small>по умолчанию: Рабочий стол, Документы, Загрузки, Изображения, Музыка, Видео</small><input type="text" data-k="fsRoots" value="${esc(cfg.fsRoots)}"></label></div>
  <div class="row"><label>Чувствительные окна (слова через запятую)<small>в них действия только после отдельного «да»</small><input type="text" data-k="blockedWords" value="${esc(cfg.blockedWords)}"></label></div></div>`;
P.perms.after = () => document.querySelectorAll('[data-perm]').forEach((s) => { s.value = (cfg.perms || {})[s.dataset.perm] || 'ask'; s.onchange = () => { save({ perms: { ...cfg.perms, [s.dataset.perm]: s.value } }); toast('Сохранено'); }; });
P.agent = async () => {
  const ms = await miku.invoke('mod:list');
  return `<h2>Агент и модули</h2><p class="sub">Как умно и как осторожно она работает.</p>
  <div class="card"><h3>Обучение</h3>${sw('learning', 'Учиться на ошибках', 'запоминает, что не сработало, и учитывает в следующий раз')}${sw('learnAI', 'Разбирать ошибки нейросетью', 'отправляет историю шагов провайдеру')}
  <div class="row"><label>Максимум шагов за задачу: <b id="msv">${cfg.maxSteps}</b><input type="range" min="5" max="50" data-k="maxSteps" value="${cfg.maxSteps}"></label></div></div>
  <div class="card"><h3>Модули-навыки</h3>${ms.map((m) => `<div class="mod"><div><b>${esc(m.title)}</b><small>${esc(m.desc)}</small></div>${m.custom ? `<button class="btn dng" data-rm="${m.id}">Убрать</button>` : ''}<div class="sw"><input type="checkbox" data-mod="${m.id}" ${m.on ? 'checked' : ''}><i></i></div></div>`).join('')}
  <div class="row"><button class="btn pri" id="mimp">Импорт модуля (.json)</button><button class="btn" id="mai">Скопировать промпт для ИИ</button></div></div>`;
};
P.agent.after = () => {
  const r = document.querySelector('[data-k=maxSteps]'); r.oninput = () => { $('#msv').textContent = r.value; };
  document.querySelectorAll('[data-mod]').forEach((c) => c.onchange = () => miku.invoke('mod:toggle', c.dataset.mod, c.checked));
  document.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await miku.invoke('mod:remove', b.dataset.rm); render(); });
  $('#mimp').onclick = async () => { const x = await miku.invoke('mod:import'); if (x.error) toast(x.error); else if (x.ok) { toast('Модуль добавлен'); render(); } };
  $('#mai').onclick = async () => { await miku.invoke('mod:aiprompt'); toast('Скопировано — вставь в любой чат ИИ и допиши тему'); };
};
P.mem = async () => {
  const m = await miku.invoke('mem:get'), r = await miku.invoke('rel:get');
  return `<h2>Память</h2><p class="sub">Что Мику помнит о тебе.</p>
  <div class="card"><h3>Отношение</h3><div class="row"><b style="color:${r.color}">${r.name}</b><span>доверие ${r.trust}% · задач ${r.tasks} · добрых слов ${r.kind}</span><button class="btn" id="rrs">Сбросить</button></div></div>
  <div class="card"><h3>Факты о тебе</h3>${m.facts.length ? m.facts.map((f, i) => `<div class="item"><span>${esc(f)}</span><b class="x" data-f="${i}">✕</b></div>`).join('') : '<small>Пока ничего.</small>'}</div>
  <div class="card"><h3>Заметки</h3><textarea data-k="notes">${esc(cfg.notes)}</textarea></div>
  <div class="card"><h3>Уроки (${m.lessons.length})</h3>${m.lessons.slice(0, 12).map((l) => `<div class="item"><span>${l.app ? '<small>[' + esc(l.app) + ']</small> ' : ''}${esc(l.text)}</span></div>`).join('') || '<small>Пока нет.</small>'}
  <div class="row"><button class="btn dng" id="cl">Забыть уроки</button><button class="btn dng" id="ch">Очистить историю</button><button class="btn dng" id="cf">Забыть факты</button></div></div>`;
};
P.mem.after = () => {
  document.querySelectorAll('[data-f]').forEach((x) => x.onclick = async () => { await miku.invoke('mem:removeFact', +x.dataset.f); render(); });
  $('#cl').onclick = async () => { await miku.invoke('mem:clear', 'lessons'); render(); };
  $('#ch').onclick = async () => { await miku.invoke('mem:clear', 'history'); toast('История очищена'); };
  $('#cf').onclick = async () => { await miku.invoke('mem:clear', 'facts'); render(); };
  $('#rrs').onclick = async () => { await miku.invoke('rel:reset'); render(); relBar(); };
};
P.log = async () => {
  const a = await miku.invoke('audit:get');
  return `<h2>Журнал действий</h2><p class="sub">Что и когда Мику делала на компьютере.</p><div class="card"><table>${a.map((r) => `<tr><td>${new Date(r.t).toLocaleTimeString('ru-RU')}</td><td><b>${esc(r.tool)}</b></td><td>${esc(r.detail)}</td><td>${esc(r.result)}</td></tr>`).join('') || '<tr><td>Пока пусто.</td></tr>'}</table></div>`;
};
P.about = () => `<h2>Горячие клавиши</h2><p class="sub">Всегда работают, даже когда окно скрыто.</p>
  <div class="card"><div class="row"><kbd>${esc(cfg.hotkey)}</kbd><span>позвать Мику</span></div><div class="row"><kbd>Ctrl+Alt+X</kbd><span>аварийная остановка</span></div><div class="row"><kbd>Ctrl+Alt+Shift+Q</kbd><span>полностью выйти</span></div></div>
  <div class="card"><h3>Окно</h3><small>Режим пропуска кликов: ${cfg.shapeMode === 'shape' ? 'по форме (setShape)' : 'через наведение'} · ОС: ${esc(cfg.platform)}</small></div>`;
async function render() {
  const m = $('#main'); const c = await P[tab](); m.innerHTML = `<div class="panel">${c}</div>`; bind(m); P[tab].after && P[tab].after();
}
miku.on('cfg-changed', async () => { cfg = await miku.invoke('cfg:get'); });
miku.on('model-changed', async () => { cfg = await miku.invoke('cfg:get'); accent(); if (tab === 'look') render(); });
nav(); await accent(); relBar(); render();
})();
