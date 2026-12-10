// Мониторинг ПК (из телефонной версии «здоровье телефона»): предупреждает, если что-то не так. Кулдаун на каждую тему.
const os = require('os');
const fs = require('fs');
const cooldown = new Map();

async function cpuUsage() {
  const snap = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); a.t += t; a.i += c.times.idle; return a; }, { t: 0, i: 0 });
  const a = snap(); await new Promise(r => setTimeout(r, 400)); const b = snap();
  return Math.round((1 - (b.i - a.i) / Math.max(1, b.t - a.t)) * 100);
}
function battery() {
  try { const b = fs.readdirSync('/sys/class/power_supply').find(x => x.startsWith('BAT')); if (!b) return null;
    return { pct: +fs.readFileSync(`/sys/class/power_supply/${b}/capacity`, 'utf8'), charging: /charging|full/i.test(fs.readFileSync(`/sys/class/power_supply/${b}/status`, 'utf8')) }; } catch (_) { return null; }
}
/** @returns {{key,text,emotion}|null} */
async function check(now = Date.now()) {
  const found = [];
  const ram = 1 - os.freemem() / os.totalmem();
  if (ram > 0.92) found.push({ key: 'ram', text: `Оперативка почти забита (${Math.round(ram * 100)}%). Может, закрыть пару вкладок?`, emotion: 'surprised' });
  try { const s = fs.statfsSync(os.homedir()); const free = s.bavail / s.blocks; if (free < 0.06) found.push({ key: 'disk', text: `На диске остаётся мало места (${Math.round(free * 100)}%). Давай почистим Загрузки?`, emotion: 'sad' }); } catch (_) {}
  const b = battery();
  if (b && !b.charging && b.pct <= 15) found.push({ key: 'bat', text: `Батарея ${b.pct}%. Подключи зарядку!`, emotion: 'sad' });
  if (!found.length && (await cpuUsage()) > 95) found.push({ key: 'cpu', text: 'Процессор работает на пределе. Что-то сильно грузит ноутбук.', emotion: 'surprised' });
  for (const f of found) { if (now - (cooldown.get(f.key) || 0) > 20 * 60000) { cooldown.set(f.key, now); return f; } }
  return null;
}
module.exports = { check, cpuUsage, battery };
