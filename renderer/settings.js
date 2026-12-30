(async () => {
const $ = (s) => document.querySelector(s);
const I = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const TABS = [
  ['ai', 'Нейросеть', I('<path d="M12 2a5 5 0 0 0-5 5v1H6a3 3 0 0 0-3 3v2a3 3 0 0 0 3 3h1v1a5 5 0 0 0 10 0v-1h1a3 3 0 0 0 3-3v-2a3 3 0 0 0-3-3h-1V7a5 5 0 0 0-5-5z"/><circle cx="9.5" cy="11.5" r="1"/><circle cx="14.5" cy="11.5" r="1"/>')],
  ['look', 'Мику', I('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>')],
  ['voice', 'Голос', I('<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>')],
  ['perms', 'Права', I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>')],
  ['agent', 'Агент и модули', I('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>')],
  ['cal', 'Календарь', I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>')],
  ['mem', 'Память', I('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>')],
  ['log', 'Журнал', I('<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>')],
  ['about', 'Клавиши', I('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>')]
];
let cfg = await miku.invoke('cfg:get'), tab = 'ai';
const save = async (p) => { const r = await miku.invoke('cfg:save', p); Object.assign(cfg, p); return r; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
document.addEventListener('click', async (e) => { if (e.target && e.target.id === 'mai2') { await miku.invoke('models:aiprompt'); toast('Скопировано — вставь в любой чат ИИ и допиши персонажа'); } });
const sw = (k, label, sub = '') => `<div class="row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><label class="sw"><input type="checkbox" data-k="${k}" ${cfg[k] ? 'checked' : ''}><i></i></label></div>`;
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
let MS = [];
function drawThumb(host, th) {
  host.innerHTML = ''; if (!th) return;
  if (th.png) { const im = new Image(); im.src = 'data:image/png;base64,' + th.png; host.appendChild(im); return; }
  const rows = th.rows || [], w = (rows[0] || '').length, h = rows.length; if (!w || !h) return;
  const c = document.createElement('canvas'), k = Math.max(1, Math.floor(96 / Math.max(w, h))); c.width = w * k; c.height = h * k; const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { const col = th.palette && th.palette[ch]; if (!col || ch === '.' || ch === ' ') return; g.fillStyle = col; g.fillRect(x * k, y * k, k, k); }));
  host.appendChild(c);
}
P.voice = async () => {
  const v = (await miku.invoke('voice:get')) || { mode: 'builtin' }, m = v.mode || 'builtin', sy = v.system || {};
  const voices = await new Promise((res) => { const f = () => speechSynthesis.getVoices(); const a = f(); if (a.length) return res(a); speechSynthesis.onvoiceschanged = () => res(f()); setTimeout(() => res(f()), 900); });
  const ru = voices.filter((x) => /^ru/i.test(x.lang)), rest = voices.filter((x) => !/^ru/i.test(x.lang));
  const opt = (x) => `<option value="${esc(x.name)}" ${sy.voice === x.name ? 'selected' : ''}>${esc(x.name)} (${esc(x.lang)})</option>`;
  const sl = (id, label, min, max, step, val) => `<div class="row"><label>${label}: <b id="${id}v">${val}</b><input type="range" min="${min}" max="${max}" step="${step}" data-v="${id}" value="${val}"></label></div>`;
  return `<h2>Голос</h2><p class="sub">Как Мику звучит. Файлы голоса (.json miku-voice) совместимы с телефонной версией.</p>
  <div class="card"><h3>Режим</h3><div class="row"><label><select data-v="mode">
    <option value="builtin" ${m === 'builtin' ? 'selected' : ''}>Вокалоид-писк по буквам (встроенный)</option>
    <option value="samples" ${m === 'samples' ? 'selected' : ''}>Свой звук (по буквам)</option>
    <option value="system" ${m === 'system' ? 'selected' : ''}>Системный голос — читает реплики вслух</option>
    <option value="fish" ${m === 'fish' ? 'selected' : ''}>Fish Audio (клон голоса, нужен ключ)</option>
    <option value="http" ${m === 'http' ? 'selected' : ''}>Свой TTS по API (из JSON)</option></select></label></div></div>
  ${m === 'system' ? `<div class="card"><h3>Системный голос</h3>
    <div class="row"><label>Голос<select data-v="svoice"><option value="">По умолчанию</option>${ru.map(opt).join('')}${rest.length ? '<option disabled>── другие языки ──</option>' + rest.map(opt).join('') : ''}</select></label></div>
    <div class="row"><label>Язык<input type="text" data-v="slang" value="${esc(sy.language || 'ru-RU')}"></label></div>
    ${sl('spitch', 'Высота', 0.3, 2, 0.05, sy.pitch || 1.3)}${sl('srate', 'Скорость', 0.3, 2.5, 0.05, sy.rate || 1.05)}
    ${voices.length ? '' : '<small>В системе нет голосов. На Linux установи speech-dispatcher и espeak-ng / RHVoice.</small>'}</div>` : ''}
  ${m === 'samples' ? `<div class="card"><h3>Свой звук</h3><div class="row"><button class="btn pri" id="vaud">Выбрать звук (wav/mp3/ogg)</button><small>${v.samples ? 'Загружено звуков: ' + Object.keys(v.samples).length : 'Короткий звук 0,1–0,5 с: его высота меняется по буквам.'}</small></div>
    ${sl('bpitch', 'Базовая высота', 0.5, 2, 0.05, v.base_pitch || 1)}${sl('vari', 'Разброс', 0, 0.6, 0.02, v.variation == null ? 0.15 : v.variation)}</div>` : ''}
  ${m === 'fish' ? `<div class="card"><h3>Fish Audio</h3>
    <div class="row"><label>API-ключ<input type="password" data-v="fkey" value="${esc(v.api_key || '')}" placeholder="fish.audio → API"></label></div>
    <div class="row"><label>ID голоса (reference_id)<input type="text" data-v="fid" value="${esc(v.voice_id || v.reference_id || '')}"></label></div>
    <div class="row"><label>Модель<select data-v="fmodel">${['s1', 'speech-1.6', 'speech-1.5'].map((x) => `<option ${((v.fish_model || 's1') === x) ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div></div>` : ''}
  ${m === 'http' ? `<div class="card"><h3>Свой TTS</h3><small>${v.http ? 'Настроен: ' + esc(String(v.http.url).slice(0, 60)) : 'Нажми «Импорт» и выбери miku-voice .json с блоком http.'}</small></div>` : ''}
  <div class="card"><h3>Действия</h3><div class="row"><button class="btn pri" id="vtest">▶ Проверить</button><button class="btn" id="vimp">📥 Импорт голоса (.json)</button><button class="btn" id="vexp">📤 Экспорт</button><button class="btn dng" id="vreset">↺ Сбросить</button></div>
  <small>Звук печати реплик включается в разделе «Мику» (переключатель «Звук печати реплик»).</small></div>`;
};
P.voice.after = () => {
  const save = async (patch, quiet) => { const r = await miku.invoke('voice:save', patch); if (r.error) toast(r.error); else if (!quiet) toast('Сохранено'); await Voice.load(); };
  let cur = null; miku.invoke('voice:get').then((x) => { cur = x || { mode: 'builtin' }; });
  const sysPatch = (k, val) => ({ system: { ...((cur && cur.system) || {}), [k]: val } });
  const apply = async (el) => {
    const k = el.dataset.v, val = el.type === 'range' ? +el.value : el.value; let p = null;
    if (k === 'mode') { await save({ mode: val }); render(); return; }
    if (k === 'svoice') p = sysPatch('voice', val); else if (k === 'slang') p = sysPatch('language', val); else if (k === 'spitch') p = sysPatch('pitch', val); else if (k === 'srate') p = sysPatch('rate', val);
    else if (k === 'bpitch') p = { base_pitch: val }; else if (k === 'vari') p = { variation: val };
    else if (k === 'fkey') p = { api_key: val.trim() }; else if (k === 'fid') p = { voice_id: val.trim() }; else if (k === 'fmodel') p = { fish_model: val };
    if (p) { await save(p, el.type === 'range'); cur = { ...(cur || {}), ...p }; }
  };
  document.querySelectorAll('[data-v]').forEach((el) => {
    if (el.type === 'range') el.addEventListener('input', () => { const l = $('#' + el.dataset.v + 'v'); if (l) l.textContent = el.value; clearTimeout(el._t); el._t = setTimeout(() => apply(el), 350); });
    else el.addEventListener('change', () => apply(el));
  });
  const aud = $('#vaud'); if (aud) aud.onclick = async () => { const r = await miku.invoke('voice:importAudio'); if (r.error) toast(r.error); else if (r.ok) { toast('Звук загружен'); await Voice.load(); render(); } };
  $('#vtest').onclick = async () => {
    await Voice.load(); const txt = 'Привет! Я Мику, давай дружить!'; Voice.stop();
    if (['system', 'http', 'fish'].includes(Voice.mode())) { Voice.speak(txt); return; }
    [...txt].forEach((ch, i) => setTimeout(() => Voice.playChar(ch, true), i * 55));
  };
  $('#vimp').onclick = async () => { const r = await miku.invoke('voice:import'); if (r.error) toast(r.error); else if (r.ok) { toast('Голос загружен: ' + r.name); await Voice.load(); render(); } };
  $('#vexp').onclick = async () => { const r = await miku.invoke('voice:export'); if (r.ok) toast('Файл сохранён'); else if (r.error) toast(r.error); };
  $('#vreset').onclick = async () => { await miku.invoke('voice:reset'); await Voice.load(); toast('Голос сброшен'); render(); };
};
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
P.look = async () => { MS = await miku.invoke('models:list'); return `<h2>Мику</h2><p class="sub">Облик, поведение и горячие клавиши.</p>
  <div class="card"><h3>Модели</h3><p class="sub" style="margin:0 0 10px">Выбери облик, добавь свой (.json miku-model, PNG, JPG, WEBP) или перетащи файл сюда.</p><div class="row"><button class="btn" id="mai2">📋 Промпт для ИИ-генерации модели</button></div>
  <div class="gal" id="gal">${(MS || []).map((m, i) => `<div class="mdl ${m.active ? 'on' : ''}" data-id="${esc(m.id)}"><div class="mth" data-i="${i}"></div><b>${esc(m.name)}</b><div class="mb"><button class="btn" data-use>${m.active ? '✓ Выбрана' : 'Выбрать'}</button>${m.builtin ? '' : '<button class="btn" data-ren title="Переименовать">✎</button><button class="btn dng" data-del title="Удалить">✕</button>'}</div></div>`).join('')}</div>
  <div class="row"><button class="btn pri" id="madd">＋ Добавить модель</button><button class="btn" id="murl">🔗 По ссылке</button><button class="btn" id="mtpl">💾 Шаблон модели</button></div>
  <div class="row" id="murlrow" style="display:none"><input type="text" id="murlin" placeholder="https://…/модель.json или картинка"><button class="btn pri" id="murlgo">Загрузить</button></div>
  <small>Имя и цвета интерфейса подстраиваются под модель.</small></div>
  <div class="card"><h3>Размер</h3><div class="row"><label>Размер: <b id="szv">${cfg.size}</b> px<input type="range" min="100" max="220" step="5" data-k="size" value="${cfg.size}"></label></div></div>
  <div class="card"><h3>Поведение</h3><div class="row"><label>Меню по кругу<small>«по клику» — наведение ничего не открывает; ПКМ работает всегда</small><select data-k="menuTrigger"><option value="hover" ${cfg.menuTrigger !== 'click' ? 'selected' : ''}>при наведении (клик — строка ввода)</option><option value="click" ${cfg.menuTrigger === 'click' ? 'selected' : ''}>по клику (ввод — через меню или горячую клавишу)</option></select></label></div>${sw('summonToCursor', 'Появляться у курсора', 'при вызове горячей клавишей')}${sw('alwaysOnTop', 'Поверх всех окон')}${sw('autostart', 'Запускать вместе с системой')}${sw('blip', 'Звук печати реплик')}${sw('idleChat', 'Говорить самой', 'раз в несколько минут')}${sw('monitor', 'Следить за ПК', 'предупреждать про память, диск и батарею')}
  <div class="row"><label>Горячая клавиша вызова<input type="text" id="hk" data-k="hotkey" value="${esc(cfg.hotkey)}" readonly><small>нажми поле и сочетание</small></label></div></div>
  <div class="card"><h3>Пол маскота</h3><div class="row"><label>Как Мику говорит о себе<small>«мужской» — все реплики и ответы переписываются в мужском роде (сделал, рад, готов). «Авто» берёт пол из файла модели (поле gender).</small><select data-k="mascotGender"><option value="auto" ${cfg.mascotGender !== 'male' && cfg.mascotGender !== 'female' ? 'selected' : ''}>авто (из модели)</option><option value="female" ${cfg.mascotGender === 'female' ? 'selected' : ''}>женский</option><option value="male" ${cfg.mascotGender === 'male' ? 'selected' : ''}>мужской</option></select></label></div></div>
  <div class="card"><h3>Характер</h3><textarea data-k="personality">${esc(cfg.personality)}</textarea></div>`; };
P.look.after = () => {
  MS.forEach((m, i) => { const h = document.querySelector(`.mth[data-i="${i}"]`); if (h) drawThumb(h, m.thumb); });
  const msg = (r, ok) => { if (r && r.error) toast(r.error); else if (r && r.ok) toast(ok || 'Готово'); };
  document.querySelectorAll('.mdl').forEach((c) => {
    const id = c.dataset.id;
    c.querySelector('[data-use]').onclick = async () => msg(await miku.invoke('models:use', id), 'Облик изменён');
    const d = c.querySelector('[data-del]'); if (d) d.onclick = async () => { if (d.dataset.sure) { msg(await miku.invoke('models:remove', id), 'Удалено'); render(); } else { d.dataset.sure = 1; d.textContent = 'Точно?'; setTimeout(() => { d.dataset.sure = ''; d.textContent = '✕'; }, 2500); } };
    const r = c.querySelector('[data-ren]'); if (r) r.onclick = () => { const b = c.querySelector('b'), inp = document.createElement('input'); inp.type = 'text'; inp.value = b.textContent; inp.maxLength = 30; b.replaceWith(inp); inp.focus(); inp.select(); const ok = async () => { msg(await miku.invoke('models:rename', id, inp.value), 'Переименовано'); render(); }; inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') render(); }; inp.onblur = ok; };
  });
  $('#madd').onclick = async () => { const r = await miku.invoke('models:add'); if (!r.cancelled) { msg(r, 'Добавлено и выбрано'); render(); } };
  $('#mtpl').onclick = async () => { const r = await miku.invoke('models:export', 'miku'); if (!r.cancelled) msg(r, 'Шаблон сохранён'); };
  $('#murl').onclick = () => { const w = $('#murlrow'); w.style.display = w.style.display === 'none' ? 'flex' : 'none'; };
  $('#murlgo').onclick = async () => { const r = await miku.invoke('models:addUrl', $('#murlin').value.trim()); msg(r, 'Добавлено и выбрано'); if (r.ok) render(); };
  const gal = $('#gal');
  document.querySelector('.panel').ondragover = (e) => { e.preventDefault(); gal.classList.add('drop'); };
  document.querySelector('.panel').ondragleave = () => gal.classList.remove('drop');
  document.querySelector('.panel').ondrop = async (e) => { e.preventDefault(); gal.classList.remove('drop'); const ps = [...e.dataTransfer.files].map((f) => miku.pathFor(f)).filter(Boolean); if (!ps.length) return; const r = await miku.invoke('models:addPath', ps); msg(r, 'Добавлено и выбрано'); if (r.ok) render(); };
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
  <div class="card"><h3>Модули-движки</h3><p class="sub" style="margin:0 0 6px">Здесь думает настоящая программа, а не нейросеть: Мику только читает позицию с экрана и делает ход.</p>${ms.filter((m) => m.engine).map((m) => `<div class="mod" data-eng="${m.id}"><div><b>${esc(m.title)}</b><small>${esc(m.desc)}</small><div class="pbar" hidden><i></i></div><small class="pt"></small></div>${m.installed && m.on ? `<span class="tag ok">✓ установлен</span><button class="btn dng" data-un="${m.id}">Удалить</button><label class="sw"><input type="checkbox" data-mod="${m.id}" checked><i></i></label>` : m.installed ? `<label class="sw"><input type="checkbox" data-mod="${m.id}"><i></i></label>` : `<button class="btn pri" data-in="${m.id}">Установить</button>`}</div>`).join('')}</div>
  <div class="card"><h3>Модули-навыки</h3>${ms.filter((m) => !m.engine).map((m) => `<div class="mod"><div><b>${esc(m.title)}</b><small>${esc(m.desc)}</small></div>${m.custom ? `<button class="btn dng" data-rm="${m.id}">Убрать</button>` : ''}<label class="sw"><input type="checkbox" data-mod="${m.id}" ${m.on ? 'checked' : ''}><i></i></label></div>`).join('')}
  <div class="row"><button class="btn pri" id="mimp">Импорт модуля (.json)</button><button class="btn" id="mai">Скопировать промпт для ИИ</button></div></div>`;
};
P.agent.after = () => {
  const r = document.querySelector('[data-k=maxSteps]'); r.oninput = () => { $('#msv').textContent = r.value; };
  document.querySelectorAll('[data-mod]').forEach((c) => c.onchange = () => miku.invoke('mod:toggle', c.dataset.mod, c.checked));
  document.querySelectorAll('[data-in]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.in, row = b.closest('.mod'); b.disabled = true; b.textContent = 'Установка…';
    const bar = row.querySelector('.pbar'); bar.hidden = false;
    const r = await miku.invoke('mod:install', id);
    if (r.error) { toast(r.error.slice(0, 160)); render(); } else { toast('Модуль установлен'); render(); }
  });
  document.querySelectorAll('[data-un]').forEach((b) => b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно?'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Удалить'; }, 2500); return; } await miku.invoke('mod:uninstall', b.dataset.un); toast('Модуль удалён'); render(); });
  document.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await miku.invoke('mod:remove', b.dataset.rm); render(); });
  $('#mimp').onclick = async () => { const x = await miku.invoke('mod:import'); if (x.error) toast(x.error); else if (x.ok) { toast('Модуль добавлен'); render(); } };
  $('#mai').onclick = async () => { await miku.invoke('mod:aiprompt'); toast('Скопировано — вставь в любой чат ИИ и допиши тему'); };
};
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
let CAL = null, calY = new Date().getFullYear(), calM = new Date().getMonth() + 1, calSel = null;
P.cal = async () => {
  CAL = await miku.invoke('cal:get'); const t = CAL.today; if (!calSel) calSel = { m: t.m, d: t.d, y: t.y };
  const first = (new Date(calY, calM - 1, 1).getDay() + 6) % 7, days = new Date(calY, calM, 0).getDate(), cells = [];
  for (let i = 0; i < first; i++) cells.push('<i></i>');
  for (let d = 1; d <= days; d++) {
    const hol = CAL.holidays.some((h) => h.m === calM && h.d === d), ev = CAL.events.some((e) => e.m === calM && e.d === d && (!e.y || e.y === calY));
    const cls = ['day', hol ? 'hol' : '', ev ? 'ev' : '', t.y === calY && t.m === calM && t.d === d ? 'today' : '', calSel.y === calY && calSel.m === calM && calSel.d === d ? 'sel' : ''].join(' ');
    cells.push(`<button class="${cls}" data-d="${d}">${d}${hol || ev ? '<u></u>' : ''}</button>`);
  }
  const { m, d, y } = calSel, hs = CAL.holidays.filter((h) => h.m === m && h.d === d), es = CAL.events.filter((e) => e.m === m && e.d === d && (!e.y || e.y === y));
  const kindName = { me: 'мой день рождения', bday: 'день рождения', event: 'событие' };
  return `<h2>Календарь</h2><p class="sub">Мику поздравляет с праздниками и твоими датами — один раз в день, когда включён компьютер.</p>
  <div class="card"><div class="calh"><button class="btn" id="cprev">‹</button><b>${MONTHS[calM - 1]} ${calY}</b><button class="btn" id="cnext">›</button></div>
  <div class="calg"><span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span>Вс</span>${cells.join('')}</div></div>
  <div class="card"><h3>${d} ${MONTHS[m - 1].toLowerCase().replace(/ь$/, 'я').replace(/т$/, 'та').replace(/й$/, 'я')}</h3>
  ${hs.map((h) => `<div class="item"><span>🎉 <b>${esc(h.name)}</b><br><small>${esc(h.msg)}</small></span></div>`).join('')}
  ${es.map((e) => `<div class="item"><span>${e.kind === 'event' ? '📌' : '🎂'} <b>${esc(e.title)}</b> <small>${kindName[e.kind] || ''}${e.y ? '' : ' · каждый год'}</small></span><b class="x" data-ev="${e.id}">✕</b></div>`).join('')}
  ${!hs.length && !es.length ? '<small>В этот день пока ничего нет.</small>' : ''}
  <div class="row"><input type="text" id="evt" placeholder="Название: «Мой день рождения», «Маша», «Дедлайн»…"><select id="evk" style="max-width:190px"><option value="me">мой день рождения</option><option value="bday">день рождения друга</option><option value="event">событие</option></select></div>
  <div class="row"><label style="min-width:0;flex:none"><input type="checkbox" id="evy" checked> повторять каждый год</label><button class="btn pri" id="eva">＋ Добавить на этот день</button></div></div>
  <div class="card"><h3>Скоро</h3>${CAL.upcoming.length ? CAL.upcoming.map((u) => `<div class="item"><span>через ${u.in} дн. — ${esc(u.title)}</span></div>`).join('') : '<small>Ближайшие 60 дней без праздников.</small>'}</div>
  <div class="card"><h3>Шапки</h3><div class="row"><label>Праздничные шапки на Мику<small>новогодняя с 20 декабря по 8 января, колпак — в твой день рождения</small></label><label class="sw"><input type="checkbox" id="hats" ${CAL.hats ? 'checked' : ''}><i></i></label></div></div>`;
};
P.cal.after = () => {
  document.querySelectorAll('.day').forEach((b) => b.onclick = () => { calSel = { m: calM, d: +b.dataset.d, y: calY }; render(); });
  $('#cprev').onclick = () => { if (--calM < 1) { calM = 12; calY--; } render(); };
  $('#cnext').onclick = () => { if (++calM > 12) { calM = 1; calY++; } render(); };
  document.querySelectorAll('[data-ev]').forEach((x) => x.onclick = async () => { await miku.invoke('cal:remove', x.dataset.ev); render(); });
  $('#eva').onclick = async () => { const ok = await miku.invoke('cal:add', { title: $('#evt').value, kind: $('#evk').value, m: calSel.m, d: calSel.d, y: $('#evy').checked ? 0 : calSel.y }); if (!ok) return toast('Впиши название'); toast('Добавлено 📅'); render(); };
  $('#hats').onchange = async (e) => { await miku.invoke('cal:hats', e.target.checked); toast('Сохранено'); };
};
P.mem = async () => {
  const m = await miku.invoke('mem:get'), r = await miku.invoke('rel:get');
  return `<h2>Память</h2><p class="sub">Что Мику помнит о тебе.</p>
  <div class="card"><h3>Отношение</h3><div class="row"><b style="color:${r.color}">${r.name}</b><span>доверие ${r.trust}% · задач ${r.tasks} · добрых слов ${r.kind}</span><button class="btn" id="rrs">Сбросить</button></div></div>
  <div class="card"><h3>Факты о тебе</h3>${m.facts.length ? m.facts.map((f, i) => `<div class="item"><span>${esc(f)}</span><b class="x" data-f="${i}">✕</b></div>`).join('') : '<small>Пока ничего.</small>'}</div>
  <div class="card"><h3>Заметки</h3><textarea data-k="notes">${esc(cfg.notes)}</textarea></div>
  <div class="card"><h3>Уроки (${m.lessons.length})</h3>${m.lessons.slice(-12).reverse().map((l) => `<div class="item"><span>${l.kind === 'user' || l.kind === 'feedback' ? '🎓' : l.kind === 'recipe' ? '✅' : '⚠'} ${l.app && l.app !== '*' ? '<small>[' + esc(l.app) + ']</small> ' : ''}${esc(l.text)}</span></div>`).join('') || '<small>Пока нет.</small>'}
  <div class="row"><button class="btn dng" id="cl">Забыть уроки</button><button class="btn dng" id="ch">Очистить историю</button><button class="btn dng" id="cf">Забыть факты</button></div></div>
  <div class="card"><h3>Научить и сохранить</h3><p class="sub" style="margin:0 0 10px">🎓 — правила от тебя, ✅ — пути, что сработали, ⚠ — прошлые ошибки. В чате тоже работает: «научись: …».</p>
  <div class="row"><input id="tapp" placeholder="Приложение (можно пусто)" style="max-width:220px"><input id="trule" placeholder="Правило: что и как делать"><button class="btn" id="tbtn">🎓 Научить</button></div>
  <div class="row"><button class="btn" id="lex">Сохранить обучения</button><button class="btn" id="lim">Загрузить обучения</button></div>
  <div class="row"><button class="btn" id="bex">💾 Сохранить всё в файл</button><button class="btn" id="bim">📂 Восстановить всё</button></div></div>`;
};
P.mem.after = () => {
  document.querySelectorAll('[data-f]').forEach((x) => x.onclick = async () => { await miku.invoke('mem:removeFact', +x.dataset.f); render(); });
  $('#cl').onclick = async () => { await miku.invoke('mem:clear', 'lessons'); render(); };
  $('#ch').onclick = async () => { await miku.invoke('mem:clear', 'history'); toast('История очищена'); };
  $('#cf').onclick = async () => { await miku.invoke('mem:clear', 'facts'); render(); };
  $('#tbtn').onclick = async () => { const r = await miku.invoke('lessons:teach', $('#tapp').value, $('#trule').value); if (r && r.error) return toast(r.error); toast('Запомнила 🎓'); render(); };
  $('#lex').onclick = async () => { const r = await miku.invoke('lessons:export'); if (r && r.ok) toast('Сохранено: ' + r.count); };
  $('#lim').onclick = async () => { const r = await miku.invoke('lessons:import'); if (r && r.error) return toast(r.error); if (r && r.ok) { toast('Загружено: ' + r.count); render(); } };
  $('#bex').onclick = async () => { const keys = confirm('Включить API-ключи в файл? Хранить его нужно в тайне.'); const r = await miku.invoke('backup:export', keys); if (r && r.error) return toast(r.error); if (r && r.ok) toast('Мику сохранена целиком'); };
  $('#bim').onclick = async () => { const r = await miku.invoke('backup:import'); if (r && r.error) return toast(r.error); if (r && r.ok) { toast('Мику восстановлена'); render(); } };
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
miku.on('mod-progress', (id, text, p) => { const row = document.querySelector(`[data-eng="${id}"]`); if (!row) return; const bar = row.querySelector('.pbar'); bar.hidden = false; bar.firstElementChild.style.width = Math.round((p || 0) * 100) + '%'; row.querySelector('.pt').textContent = text; });
miku.on('cfg-changed', async () => { cfg = await miku.invoke('cfg:get'); });
miku.on('model-changed', async () => { cfg = await miku.invoke('cfg:get'); accent(); if (tab === 'look') render(); });
nav(); await accent(); relBar(); render();
})();
