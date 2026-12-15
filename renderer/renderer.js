(async () => {
const $ = (s) => document.querySelector(s);
const stage = $('#stage'), mascot = $('#mascot'), bubble = $('#bubble'), bar = $('#inputbar'), inp = $('#inp'), ringEl = $('#ring'), label = $('#label'), chip = $('#chip');
const NS = 'http://www.w3.org/2000/svg';
let cfg = await miku.invoke('cfg:get');
const now = () => performance.now();

// ───────────── анимации ─────────────
const B = {
  idle: { f: [['idle', 1300], ['idle2', 1300], ['idle3', 1300], ['idle4', 1300]], m: { bobY: 3, bobHz: .45 } },
  talk: { f: [['talk1', 110], ['talk2', 110], ['talk3', 110], ['talk2', 110]], m: { bobY: 2, bobHz: 3 } },
  think: { f: [['think1', 450], ['think2', 450], ['think3', 450]], m: { rotate: 3, rotateHz: .5 } },
  happy: { f: [['happy', 300], ['happy2', 300]], m: { hop: 14, hopHz: 1.6 } },
  cheer: { f: [['cheer1', 250], ['cheer2', 250]], m: { hop: 18, hopHz: 2 } },
  laugh: { f: [['laugh1', 180], ['laugh2', 180]], m: { bobY: 5, bobHz: 5, rotate: 4, rotateHz: 5 } },
  wave: { f: [['wave1', 200], ['wave2', 200], ['wave3', 200], ['wave2', 200]], m: { bobY: 2, bobHz: 1 } },
  dance: { f: [['dance1', 220], ['dance2', 220], ['dance3', 220], ['dance4', 220]], m: { swayX: 10, rotate: 8, rotateHz: 1.4, hop: 8, hopHz: 2.8 } },
  surprised: { f: [['surprised', 200], ['surprised2', 200]], m: { hop: 10, hopHz: 3 } },
  sleep: { f: [['sleep', 1100], ['sleep2', 1100], ['sleep3', 1100]], m: { bobY: 2, bobHz: .3 } },
  yawn: { f: [['yawn', 1400]], m: { bobY: 2, bobHz: .6 } },
  love: { f: [['love1', 300], ['love2', 300]], m: { bobY: 4, bobHz: 1.5 } },
  shy: { f: [['shy', 900]], m: { rotate: 3, rotateHz: 1 } },
  wink: { f: [['wink', 700]], m: { bobY: 2, bobHz: 1 } },
  sparkle: { f: [['sparkle', 800]], m: { bobY: 3, bobHz: 1.2 } },
  sad: { f: [['sad', 700], ['sad2', 700]], m: { bobY: 1.5, bobHz: .4 } },
  angry: { f: [['angry', 300]], m: { swayX: 3, rotate: 2, rotateHz: 8 } },
  look: { f: [['look_l', 700], ['look_r', 700]], m: { bobY: 1, bobHz: .5 } },
  held: { f: [['held', 300]], m: { rotate: 6, rotateHz: 2 } },
  walk: { f: [['walk1', 140], ['walk2', 140], ['walk3', 140], ['walk4', 140]], m: { bobY: 4, bobHz: 3.5 } }
};
const SEC = { happy: 2600, sad: 2600, angry: 2200, surprised: 1800, love: 2600, laugh: 2600, shy: 2000, wink: 1200, sparkle: 1400, cheer: 2400 };
let pack = null; // своя модель
const cache = {};
function src(name) {
  if (pack) return pack.frames[name] || pack.frames.idle;
  return 'assets/miku_' + name + '.png';
}
function preload() { Object.values(B).forEach((a) => a.f.forEach(([n]) => { const u = src(n); if (!cache[u]) { const i = new Image(); i.src = u; cache[u] = i; } })); }
function getAnim(id) {
  if (pack && pack.anims[id]) { const a = pack.anims[id]; return { f: (a.frames || [['idle', 1000]]).map(([n, ms]) => [n, ms]), sp: a.speed || 1, m: a.motion || {} }; }
  const b = B[id] || B.idle;
  if (pack) return { f: [['idle', 1000]], sp: 1, m: b.m };
  return { f: b.f, sp: 1, m: b.m };
}

let thinking = false, talking = false, sleeping = false, dragging = false;
let tmpId = null, tmpUntil = 0, blinkUntil = 0, lastAct = now();
function baseId() { return sleeping ? 'sleep' : dragging ? 'held' : thinking ? 'think' : talking ? 'talk' : 'idle'; }
function playFun(id, ms) { tmpId = id; tmpUntil = now() + ms; }
let curId = '', anim = null, t0 = 0, curSrc = '';
function frame(ts) {
  const t = now();
  const id = (tmpId && t < tmpUntil) ? tmpId : baseId();
  if (id !== curId) { curId = id; anim = getAnim(id); t0 = t; }
  const total = anim.f.reduce((s, x) => s + x[1], 0) || 1;
  let e = ((t - t0) * anim.sp) % total, name = anim.f[0][0];
  for (const [n, ms] of anim.f) { if (e < ms) { name = n; break; } e -= ms; }
  if (id === 'idle' && t < blinkUntil) name = 'blink';
  const u = src(name);
  if (u !== curSrc) { curSrc = u; mascot.src = u; }
  const s = (t - t0) / 1000, m = anim.m, TAU = Math.PI * 2;
  const ty = -(m.bobY || 0) * Math.sin(TAU * (m.bobHz || 0) * s) - (m.hop || 0) * Math.abs(Math.sin(Math.PI * (m.hopHz || 0) * s));
  const tx = (m.swayX || 0) * Math.sin(TAU * (m.rotateHz || .5) * s);
  const rot = (m.rotate || 0) * Math.sin(TAU * (m.rotateHz || 0) * s) + (m.tilt || 0);
  const sq = (m.squash || 0) * Math.sin(TAU * (m.hopHz || m.bobHz || 1) * s);
  mascot.style.transform = `translate(${tx}px,${ty}px) rotate(${rot}deg) scale(${1 - sq},${1 + sq})`;
  requestAnimationFrame(frame);
}
async function loadPack() {
  pack = null;
  try {
    const raw = await miku.invoke('model:get');
    if (raw) pack = buildPack(JSON.parse(raw));
  } catch (e) { console.warn('model', e); pack = null; }
  curSrc = ''; curId = ''; preload(); applyTheme();
}
function buildPack(j) {
  const scale = Math.max(1, Math.min(16, j.scale || 8)), frames = {}, count = {};
  for (const [n, v] of Object.entries(j.frames || {})) {
    if (Array.isArray(v)) {
      const c = document.createElement('canvas'); c.width = v[0].length * scale; c.height = v.length * scale;
      const g = c.getContext('2d');
      v.forEach((row, y) => [...row].forEach((ch, x) => {
        const col = j.palette && j.palette[ch]; if (!col || ch === '.' || ch === ' ') return;
        g.fillStyle = col; g.fillRect(x * scale, y * scale, scale, scale);
        if (n === 'idle') count[ch] = (count[ch] || 0) + 1;
      }));
      frames[n] = c.toDataURL();
    } else if (v && v.png) frames[n] = 'data:image/png;base64,' + v.png;
  }
  if (!frames.idle) throw new Error('no idle');
  const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return { name: j.name, frames, anims: j.animations || {}, accent: top ? j.palette[top[0]].slice(0, 7) : null, theme: j.theme || null };
}
function hexHsl(h) {
  const r = parseInt(h.slice(1, 3), 16) / 255, g = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
function applyTheme() {
  const r = document.documentElement.style;
  if (pack && pack.theme && pack.theme.accent) {
    r.setProperty('--a1', pack.theme.accent); r.setProperty('--a2', pack.theme.accent2 || pack.theme.accent); r.setProperty('--dark', pack.theme.bgTop || '#0b2d32');
  } else if (pack && pack.accent) {
    const [h, s] = hexHsl(pack.accent);
    r.setProperty('--a1', `hsl(${h} ${Math.max(60, s * 100)}% 58%)`); r.setProperty('--a2', `hsl(${(h + 45) % 360} ${Math.max(60, s * 100)}% 66%)`);
    r.setProperty('--dark', `hsl(${h} 55% 12%)`);
  } else { r.setProperty('--a1', '#00e5cc'); r.setProperty('--a2', '#ff6fa5'); r.setProperty('--dark', '#0b2d32'); }
}

// ───────────── раскладка: одно окно на весь экран ─────────────
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const W = () => innerWidth, H = () => innerHeight;
const SIZE = () => cfg.size || 150, RIN = () => SIZE() / 2 + 20, ROUT = () => RIN() + 100;
let cx = 300, cy = 300, restore = null, dragging2 = false;
function place() {
  const s = stage.style; s.setProperty('--cx', cx + 'px'); s.setProperty('--cy', cy + 'px');
  const r = document.documentElement.style; r.setProperty('--size', SIZE() + 'px'); r.setProperty('--rout', ROUT() + 'px');
  placeBubble(); scheduleShape();
}
function clampMascot() { const m = SIZE() / 2 + 6; cx = clamp(cx, m, Math.max(m, W() - m)); cy = clamp(cy, m, Math.max(m, H() - m)); }
// реплика/ввод выше маскота, а если места нет — ниже; по горизонтали не выходят за экран
function placeBubble() {
  const top0 = cy - SIZE() / 2 - 12, bot0 = cy + SIZE() / 2 + (chip.classList.contains('on') ? 40 : 14);
  const stack = []; if (inputOpen) stack.push(bar); if (bubbleOn) stack.push(bubble);
  let hs = stack.map((e) => { const w = Math.min(e === bar ? 420 : 440, W() - 24); e.style.width = w + 'px'; return e.offsetHeight || 44; });
  const total = hs.reduce((a, b) => a + b + 8, 0);
  const above = top0 - total >= 8 || top0 - total > H() - bot0 - total;
  let y = above ? top0 : bot0;
  stack.forEach((e, i) => {
    const w = e.offsetWidth, h = hs[i];
    e.style.left = clamp(cx - w / 2, 8, Math.max(8, W() - w - 8)) + 'px';
    if (above) { y -= h; e.style.top = clamp(y, 4, H() - h - 4) + 'px'; y -= 8; } else { e.style.top = clamp(y, 4, H() - h - 4) + 'px'; y += h + 8; }
  });
}
// интерактивные области → main (setShape): всё остальное пропускает клики насквозь
let shapeQ = false;
function scheduleShape() { if (shapeQ) return; shapeQ = true; requestAnimationFrame(() => { shapeQ = false; sendShape(); }); }
const boxOf = (el, p = 4) => { const r = el.getBoundingClientRect(); return { x: r.left - p, y: r.top - p, width: r.width + 2 * p, height: r.height + 2 * p }; };
function sendShape() {
  if (cfg.shapeMode !== 'shape') return;
  const m = SIZE() / 2 + 8, rs = [{ x: cx - m, y: cy - m, width: 2 * m, height: 2 * m }];
  if (bubbleOn) rs.push(boxOf(bubble)); if (inputOpen) rs.push(boxOf(bar));
  if (ringOpen || ringClosing) { const R = ROUT() + 26; rs.push({ x: cx - R, y: cy - R, width: 2 * R, height: 2 * R, round: true }); }
  miku.send('shape:set', rs);
}
let ignoring = null;
function setIgnore(v) { if (ignoring === v) return; ignoring = v; miku.send('win:ignore', v); }
document.addEventListener('pointermove', (e) => {
  if (cfg.shapeMode === 'shape') return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  setIgnore(!(dragging2 || (el && (el === mascot || el === bubble || bar.contains(el) || (el.closest && el.closest('.seg'))))));
});
addEventListener('resize', () => { clampMascot(); place(); });
miku.on('display', () => { clampMascot(); place(); });

// ───────────── круговое меню ─────────────
const ITEMS = [
  ['ask', 'ask', 'Спросить', 1], ['voice', 'mic', 'Голос', 2], ['screen', 'eye', 'Экран', 1], ['scan', 'pulse', 'Скан ПК', 1],
  ['timer', 'timer', 'Таймер 25 мин', 2], ['notes', 'note', 'Заметки', 1], ['clip', 'clip', 'Буфер', 1], ['hist', 'history', 'История', 2],
  ['dance', 'music', 'Танец', 2], ['anims', 'sparkle', 'Анимации', 1], ['stop', 'stop', 'Стоп', 2], ['settings', 'sliders', 'Настройки', 1],
  ['hide', 'close', 'Убрать', 3], ['quit', 'power', 'Выход', 3]
];
const ICONS = {
  ask: ['M4 5h16v11H9l-5 4z'],
  mic: ['M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'],
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z'],
  pulse: ['M3 12h4l3-8 4 16 3-8h4'],
  timer: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 8v4l3 2'],
  note: ['M5 4h14v16H5z', 'M9 9h6', 'M9 13h6'],
  clip: ['M9 4h6v3H9z', 'M7 5H5v15h14V5h-2'],
  history: ['M4 12a8 8 0 1 0 3-6.2', 'M4 4v4h4', 'M12 8v4l3 2'],
  music: ['M9 18V6l10-2v12', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 'M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
  sparkle: ['M12 3l2.5 6 6.5.5-5 4.3 1.6 6.4L12 16.5 6.4 20.2 8 13.8 3 9.5 9.5 9z'],
  stop: ['M7 7h10v10H7z'],
  sliders: ['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M16 4v6', 'M8 14v6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  power: ['M12 3v8', 'M7 6.5a7 7 0 1 0 10 0']
};
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function buildRing() {
  ringEl.innerHTML = '';
  const C = 240, r0 = RIN(), r1 = ROUT(), n = ITEMS.length, step = Math.PI * 2 / n, gap = 0.045;
  el('circle', { class: 'deco', cx: C, cy: C, r: r1 + 14 }, ringEl);
  el('circle', { class: 'deco d2', cx: C, cy: C, r: r0 - 8 }, ringEl);
  const P = (r, a) => `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
  ITEMS.forEach(([id, icon, text, col], i) => {
    const a0 = -Math.PI / 2 - step / 2 + i * step + gap, a1 = -Math.PI / 2 - step / 2 + (i + 1) * step - gap, am = (a0 + a1) / 2;
    const color = col === 1 ? 'var(--a1)' : col === 2 ? 'var(--a2)' : '#9aa7aa';
    const g = el('g', { class: 'seg', 'data-id': id, 'data-label': text }, ringEl);
    g.style.setProperty('--i', i); g.style.setProperty('--c', color);
    g.style.setProperty('--dx', (Math.cos(am) * 9).toFixed(1) + 'px'); g.style.setProperty('--dy', (Math.sin(am) * 9).toFixed(1) + 'px');
    const inn = el('g', { class: 'in' }, g);
    const d = `M ${P(r1, a0)} A ${r1} ${r1} 0 0 1 ${P(r1, a1)} L ${P(r0, a1)} A ${r0} ${r0} 0 0 0 ${P(r0, a0)} Z`;
    el('path', { class: 'shape', d }, inn);
    el('path', { class: 'run', d, pathLength: 100 }, inn);
    const rm = (r0 + r1) / 2, ig = el('g', { transform: `translate(${(C + rm * Math.cos(am)).toFixed(1)} ${(C + rm * Math.sin(am)).toFixed(1)})` }, inn);
    const ico = el('g', { class: 'ico' }, ig), pg = el('g', { transform: 'translate(-14 -14) scale(1.17)' }, ico);
    ICONS[icon].forEach((d) => el('path', { d, pathLength: 1 }, pg));
    g.addEventListener('pointerenter', () => { label.textContent = text; label.classList.add('on'); tick(); });
    g.addEventListener('pointerleave', () => label.classList.remove('on'));
    g.addEventListener('click', () => { closeRing(); armed = false; (act[id] || (() => {}))(); });
  });
}
let ringOpen = false, ringClosing = false, armed = true, leaveT = null, hoverT = null;
async function openRing() {
  if (ringOpen || inputOpen || dragging) return;
  hideBubble(); wake();
  const R = ROUT() + 30; restore = { x: cx, y: cy };                    // у края экрана меню «подъезжает» внутрь
  cx = clamp(cx, Math.min(R, W() / 2), Math.max(W() - R, W() / 2)); cy = clamp(cy, Math.min(R, H() / 2), Math.max(H() - R, H() / 2));
  buildRing(); ringOpen = true; ringClosing = false; stage.classList.remove('ring-closing'); stage.classList.add('ring-on');
  playFun('happy', 1500); place();
}
function closeRing(instant) {
  clearTimeout(leaveT); leaveT = null; label.classList.remove('on');
  if (!ringOpen) return;
  ringOpen = false; stage.classList.remove('ring-on');
  const back = () => { if (restore) { cx = restore.x; cy = restore.y; restore = null; clampMascot(); } place(); };
  if (instant) { back(); return; }
  ringClosing = true; stage.classList.add('ring-closing');
  setTimeout(() => { ringClosing = false; stage.classList.remove('ring-closing'); back(); }, 230);
}
// Координаты курсора приходят и из DOM (pointermove), и из главного процесса (событие 'cursor', опрос 40 мс):
// окно с формой не видит курсор вне своей формы, поэтому только DOM-событий не хватало.
const hoverMode = () => (cfg.menuTrigger || 'hover') === 'hover';
function cancelHover() { clearTimeout(hoverT); hoverT = null; }
function armHover() { cancelHover(); hoverT = setTimeout(() => { hoverT = null; if (armed && !dragging && !inputOpen && !ringOpen) openRing(); }, 90); }
function onCursor(x, y) {
  const d = Math.hypot(x - cx, y - cy);
  if (!armed && d > SIZE() / 2 + 24) armed = true;
  if (ringOpen) {
    if (d > ROUT() + 30) { if (!leaveT) leaveT = setTimeout(() => closeRing(), 450); }
    else { clearTimeout(leaveT); leaveT = null; }
  } else if (hoverMode() && armed && !dragging && !inputOpen && d < SIZE() / 2 - 4) { if (hoverT == null) { wake(); armHover(); } }
  else if (hoverT != null && d > SIZE() / 2) cancelHover();
}
document.addEventListener('pointermove', (e) => onCursor(e.clientX, e.clientY));
miku.on('cursor', (p) => onCursor(p.x, p.y));
mascot.addEventListener('pointerenter', () => { wake(); if (hoverMode() && armed && !dragging && !inputOpen && !ringOpen) armHover(); });
mascot.addEventListener('pointerleave', cancelHover);

// ───────────── перетаскивание / клик ─────────────
let down = null;
mascot.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; mascot.setPointerCapture(e.pointerId); down = { sx: e.clientX, sy: e.clientY, ox: cx, oy: cy, moved: false }; miku.send('win:lock', true); });
mascot.addEventListener('pointermove', (e) => {
  if (!down) return;
  const dx = e.clientX - down.sx, dy = e.clientY - down.sy;
  if (!down.moved && Math.hypot(dx, dy) > 4) { down.moved = true; dragging = dragging2 = true; cancelHover(); closeRing(true); hideBubble(); closeInput(true); stage.classList.add('dragging'); restore = null; }
  if (down.moved) { cx = down.ox + dx; cy = down.oy + dy; clampMascot(); place(); }
});
mascot.addEventListener('pointerup', () => {
  const d = down; down = null; if (!d) return;
  miku.send('win:lock', false);
  if (d.moved) { dragging = dragging2 = false; stage.classList.remove('dragging'); armed = false; miku.invoke('cfg:save', { pos: { x: Math.round(cx), y: Math.round(cy) } }); place(); }
  else if (hoverMode()) { closeRing(true); armed = false; if (inputOpen) { closeInput(); hideBubble(); } else openInput('ask'); }
  else if (ringOpen) { closeRing(); armed = false; }                 // режим «по клику»: клик открывает/закрывает меню
  else if (inputOpen) { closeInput(); hideBubble(); }
  else openRing();
});
mascot.addEventListener('contextmenu', (e) => { e.preventDefault(); openRing(); });

// ───────────── реплика (печатная машинка) ─────────────
let bubbleOn = false, typeT = null, hideT = null, audioCtx = null;
function tick() { blip(900, .018); }
function blip(freq = 520 + Math.random() * 240, vol = .03) {
  if (!cfg.blip) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'square'; o.frequency.value = freq; g.gain.value = vol; g.gain.exponentialRampToValueAtTime(.0001, audioCtx.currentTime + .05);
    o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .05);
  } catch {}
}
function emote(e) { if (e && e !== 'neutral' && e !== 'think') playFun(B[e] ? e : 'happy', SEC[e] || 2000); }
function say(text, emo) {
  wake(); emote(emo); if (!text) return;
  clearInterval(typeT); clearTimeout(hideT);
  bubbleOn = true; bubble.classList.add('on'); bubble.textContent = ''; bubble.scrollTop = 0; talking = true; Voice.speak(text);
  let i = 0; const chars = [...text];
  typeT = setInterval(() => {
    bubble.textContent += chars[i++]; if (i % 2 === 0 && !Voice.playChar(chars[i - 1], cfg.blip)) blip(); bubble.scrollTop = bubble.scrollHeight; placeBubble(); scheduleShape();
    if (i >= chars.length) { clearInterval(typeT); talking = false; scheduleHide(text); }
  }, 26);
  placeBubble(); scheduleShape();
}
function scheduleHide(text) { clearTimeout(hideT); if (inputOpen) return; hideT = setTimeout(hideBubble, Math.max(4500, text.length * 60)); }
function hideBubble() {
  clearInterval(typeT); clearTimeout(hideT); talking = false; Voice.stop();
  if (!bubbleOn) return; bubbleOn = false; bubble.classList.remove('on'); scheduleShape();
}
bubble.addEventListener('click', hideBubble);
miku.on('say', (t, e) => say(t, e));
miku.on('status', (st, detail) => {
  thinking = st !== 'idle'; wake();
  chip.textContent = detail || (st === 'thinking' ? 'думаю' : ''); chip.classList.toggle('on', thinking); place();
});

// ───────────── ввод ─────────────
let inputOpen = false, inputMode = 'ask', inputOpenedAt = 0;
async function openInput(m = 'ask', prefill = '') {
  inputMode = m; closeRing(true); wake();
  inputOpen = true; inputOpenedAt = now(); bar.classList.add('on'); inp.placeholder = m === 'note' ? 'Что записать?' : 'Напиши команду или вопрос…'; inp.value = prefill;
  place(); await miku.invoke('win:focus'); window.focus(); setTimeout(() => inp.focus(), 30);
}
function closeInput() { if (!inputOpen) return; inputOpen = false; bar.classList.remove('on'); inp.blur(); place(); if (bubbleOn) scheduleHide(bubble.textContent); }
// Клики мимо окна проходят насквозь, поэтому «клик снаружи» не поймать — закрываем по потере фокуса и по простою
addEventListener('blur', () => setTimeout(() => {
  if (document.hasFocus()) return;
  if (ringOpen) closeRing();
  if (inputOpen && !inp.value.trim() && now() - inputOpenedAt > 1200) closeInput();
}, 150));
setInterval(() => { if (inputOpen && !inp.value.trim() && now() - inputOpenedAt > 30000) closeInput(); }, 2000);
async function submit() {
  const t = inp.value.trim(); if (!t) return;
  if (inputMode === 'note') {
    cfg.notes = (cfg.notes + '\n• ' + t).trim(); await miku.invoke('cfg:save', { notes: cfg.notes }); inp.value = '';
    closeInput(); return say('Записала!\n' + cfg.notes);
  }
  closeInput(); askAI(t);
}
inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); else if (e.key === 'Escape') { closeInput(); hideBubble(); } });
$('#go').addEventListener('click', submit);
miku.on('summon', (p) => { sleeping = false; lastAct = now(); armed = false; if (p) { cx = p.x; cy = p.y; clampMascot(); } openInput('ask'); });

async function askAI(text, extra = {}) {
  hideBubble(); const r = await miku.invoke('ai:ask', { text, ...extra });
  if (r && r.busy) say('Подожди, я ещё занята предыдущим!', 'shy');
}

// ───────────── голос (запись → WAV → Gemini) ─────────────
let rec = null;
async function toggleVoice() {
  if (rec) return stopVoice(true);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext({ sampleRate: 16000 }), srcN = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = []; let spoke = false, silent = 0; const t0 = now();
    proc.onaudioprocess = (e) => {
      const d = new Float32Array(e.inputBuffer.getChannelData(0)); chunks.push(d);
      const rms = Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
      if (rms > .02) { spoke = true; silent = 0; } else if (spoke) silent += d.length / ctx.sampleRate;
      if (silent > 1.3 || now() - t0 > 15000) stopVoice(true);
    };
    srcN.connect(proc); proc.connect(ctx.destination);
    rec = { stream, ctx, proc, chunks, rate: ctx.sampleRate }; thinking = false; wake();
    await say('🎤 Слушаю… говори!', 'happy');
  } catch { say('Не получилось включить микрофон.', 'sad'); }
}
function stopVoice(send) {
  if (!rec) return; const r = rec; rec = null;
  try { r.proc.disconnect(); r.stream.getTracks().forEach((t) => t.stop()); r.ctx.close(); } catch {}
  if (!send) return;
  const len = r.chunks.reduce((s, c) => s + c.length, 0); if (len < r.rate * .3) return hideBubble();
  const buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, r.rate, true); v.setUint32(28, r.rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len * 2, true);
  let o = 44; r.chunks.forEach((c) => c.forEach((s) => { v.setInt16(o, Math.max(-1, Math.min(1, s)) * 32767, true); o += 2; }));
  let bin = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  miku.invoke('ai:voice', { mime: 'audio/wav', data: btoa(bin) }).then((res) => { if (res && res.error) say(res.error, 'sad'); else if (res && res.empty) say('Не расслышала…', 'sad'); });
}

// ───────────── команды меню ─────────────
const act = {
  ask: () => openInput('ask'),
  voice: toggleVoice,
  screen: () => askAI('', { screen: true }),
  scan: async () => { thinking = true; const r = await miku.invoke('sys:scan'); thinking = false; say(r, 'neutral'); },
  timer: async () => { await miku.invoke('sys:timer', 25); say('Запустила таймер фокуса на 25 минут!', 'happy'); },
  notes: async () => { await openInput('note'); say(cfg.notes.trim() ? 'Заметки:\n' + cfg.notes.trim() : 'Заметок пока нет. Напиши — запишу!', 'neutral'); },
  clip: async () => { const t = (await miku.invoke('sys:clipboard')).trim(); if (t) openInput('ask', 'Помоги с текстом: ' + t.slice(0, 2000)); else say('Буфер пуст.', 'sad'); },
  hist: async () => { const m = await miku.invoke('mem:get'); const h = m.history.slice(-6).map((x) => `${x.role}: ${x.text.slice(0, 120)}`).join('\n'); say(h || 'История пока пуста.', 'neutral'); },
  dance: () => { playFun('dance', 6000); say('Танцуем! ♪', 'happy'); },
  anims: async () => { for (const id of ['wave', 'happy', 'laugh', 'love', 'shy', 'wink', 'sparkle', 'surprised', 'sad', 'angry', 'cheer', 'dance', 'yawn']) { playFun(id, 1600); say(id, ''); await new Promise((r) => setTimeout(r, 1700)); } hideBubble(); },
  stop: () => { miku.invoke('ai:cancel'); stopVoice(false); thinking = false; chip.classList.remove('on'); say('Остановлено!', 'neutral'); },
  settings: () => miku.invoke('win:settings'), hide: () => miku.invoke('win:hide'), quit: () => miku.invoke('app:quit')
};

// ───────────── жизнь маскота ─────────────
function wake() { lastAct = now(); if (sleeping) { sleeping = false; playFun('surprised', 900); } }
setInterval(() => { if (!sleeping && !thinking && !talking && !ringOpen && !inputOpen && !bubbleOn && !dragging && now() - lastAct > 60000) sleeping = true; }, 1000);
(function blinkLoop() { blinkUntil = now() + 140; setTimeout(blinkLoop, 2500 + Math.random() * 3500); })();
setInterval(() => {
  if (sleeping || thinking || talking || ringOpen || inputOpen || bubbleOn || dragging || (tmpId && now() < tmpUntil)) return;
  const pick = [['look', 1400], ['wink', 700], ['yawn', 1400], ['sparkle', 800], ['wave', 1600]][Math.floor(Math.random() * 5)];
  playFun(pick[0], pick[1]);
}, 22000);
// самостоятельные реплики
let nextChat = now() + 180000 + Math.random() * 240000;
setInterval(async () => {
  if (!cfg.idleChat || now() < nextChat || sleeping || thinking || talking || ringOpen || inputOpen || bubbleOn || dragging) return;
  nextChat = now() + 240000 + Math.random() * 360000; say(await miku.invoke('line', 'idle'), 'happy');
}, 10000);

miku.on('cfg-changed', async () => { cfg = await miku.invoke('cfg:get'); clampMascot(); place(); if (ringOpen) buildRing(); });
Voice.load(); miku.on('voice-changed', () => Voice.load());
miku.on('model-changed', async () => { await loadPack(); say(await miku.invoke('line', 'modelChanged'), 'happy'); });
miku.on('sleep', () => { sleeping = !sleeping; if (!sleeping) wake(); });
const p0 = cfg.pos;
cx = p0 ? p0.x : W() - SIZE() / 2 - 70; cy = p0 ? p0.y : H() - SIZE() / 2 - 50; clampMascot();
if (cfg.shapeMode !== 'shape') setIgnore(true);
await loadPack(); place();
requestAnimationFrame(frame);
setTimeout(async () => say(await miku.invoke('line', 'greet'), 'wave'), 1400);
window.__miku = { openRing, closeRing, say, openInput };
})();
