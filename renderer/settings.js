(async () => {
const $ = (s) => document.querySelector(s);
let cfg = await miku.cfg();
const isMac = cfg.platform === 'darwin';

const prettyKey = (a) => a.replace('CommandOrControl', 'Ctrl').replace('Super', cfg.platform === 'win32' ? 'Win' : 'Super').split('+').join(' + ');
function fill() {
  $('#hk').textContent = prettyKey(cfg.hotkey);
  const sel = $('#provider'); sel.innerHTML = cfg.providers.map((p) => `<option value="${p.id}">${p.label}</option>`).join(''); sel.value = cfg.provider;
  ['apiKey', 'model', 'url', 'personality'].forEach((k) => ($('#' + k).value = cfg[k] || ''));
  ['summonToCursor', 'alwaysOnTop', 'autostart', 'blip'].forEach((k) => ($('#' + k).checked = !!cfg[k]));
  $('#size').value = cfg.size; $('#sizeV').textContent = cfg.size;
  const p = cfg.providers.find((x) => x.id === cfg.provider); $('#model').placeholder = p && p.model || 'имя модели';
  $('#urlBox').style.display = cfg.provider === 'custom' ? 'block' : 'none';
}
fill();

let t = null;
function save(patch) { Object.assign(cfg, patch); clearTimeout(t); t = setTimeout(() => miku.save(patch), 250); }
$('#provider').onchange = (e) => { save({ provider: e.target.value }); fill(); };
['apiKey', 'model', 'url', 'personality'].forEach((k) => ($('#' + k).oninput = (e) => save({ [k]: e.target.value })));
['summonToCursor', 'alwaysOnTop', 'autostart', 'blip'].forEach((k) => ($('#' + k).onchange = (e) => save({ [k]: e.target.checked })));
$('#size').oninput = (e) => { $('#sizeV').textContent = e.target.value; save({ size: +e.target.value }); };

// ── запись комбинации клавиш ──
const KEYMAP = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', Escape: 'Escape', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };
let recording = false;
function stopRec() { recording = false; $('#hk').classList.remove('rec'); $('#hk').textContent = prettyKey(cfg.hotkey); miku.hotkeyPause(false); }
$('#hk').onclick = () => {
  if (recording) return stopRec();
  recording = true; $('#hk').classList.add('rec'); $('#hk').textContent = 'Жми комбинацию… (Esc — отмена)';
  $('#hkMsg').className = 'msg'; miku.hotkeyPause(true);
};
window.addEventListener('keydown', async (e) => {
  if (!recording) return; e.preventDefault();
  if (e.key === 'Escape') return stopRec();
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return;
  let key = KEYMAP[e.key] || (/^F\d{1,2}$/.test(e.key) ? e.key : null);
  if (!key && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  if (!key && /^Digit\d$/.test(e.code)) key = e.code.slice(5);
  if (!key && e.key.length === 1) key = e.key.toUpperCase();
  if (!key) return;
  const mods = [];
  if (e.ctrlKey) mods.push('CommandOrControl'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift'); if (e.metaKey) mods.push('Super');
  if (!mods.length && !/^F\d/.test(key)) { $('#hkMsg').className = 'msg'; $('#hkMsg').textContent = 'Добавь модификатор: Ctrl / Alt / Shift / Win.'; return; }
  const accel = [...mods, key].join('+');
  recording = false; $('#hk').classList.remove('rec');
  const r = await miku.save({ hotkey: accel }); cfg = await miku.cfg(); fill();
  $('#hkMsg').className = 'msg ' + (r.hotkeyOk ? 'ok' : ''); $('#hkMsg').textContent = r.hotkeyOk ? 'Готово: ' + prettyKey(accel) : 'Эта комбинация занята системой или другой программой — оставила прежнюю.';
});
window.addEventListener('blur', () => { if (recording) stopRec(); });
$('#hkReset').onclick = async () => { const r = await miku.save({ hotkey: 'CommandOrControl+Alt+M' }); cfg = await miku.cfg(); fill(); $('#hkMsg').className = 'msg ok'; $('#hkMsg').textContent = r.hotkeyOk ? 'Сброшено на Ctrl + Alt + M' : 'Не удалось зарегистрировать Ctrl + Alt + M.'; };

// ── своя модель ──
$('#mLoad').onclick = async () => { const r = await miku.modelLoad(); if (r.cancelled) return; $('#mMsg').className = 'msg ' + (r.ok ? 'ok' : ''); $('#mMsg').textContent = r.ok ? 'Модель «' + r.name + '» загружена!' : r.error; };
$('#mReset').onclick = async () => { await miku.modelReset(); $('#mMsg').className = 'msg ok'; $('#mMsg').textContent = 'Стандартная Мику вернулась.'; };
miku.on('cfg-changed', async () => { if (!recording) { cfg = await miku.cfg(); fill(); } });
})();
