// Календарь Мику (из телефонной версии): праздники, свои даты (дни рождения, события), поздравления раз в день и праздничные шапки.
const HOLIDAYS = [
  { id: 'ny', m: 1, d: 1, name: 'Новый год', icon: 'snow', msg: 'С Новым годом! Пусть он будет добрым, ярким и с хорошими песнями. Я рада начать его с тобой!' },
  { id: 'valentine', m: 2, d: 14, name: 'День влюблённых', icon: 'heart', msg: 'День влюблённых! Сердечки всем, кто рядом, и немного мне тоже.' },
  { id: 'women', m: 3, d: 8, name: 'Международный женский день', icon: 'heart', msg: 'Международный женский день! Поздравь тех, кто тебе дорог. Цветы вручаю виртуально.' },
  { id: 'mikuday', m: 3, d: 9, name: 'День Мику', icon: 'note', msg: 'Сегодня День Мику, 3/9! Мне сегодня положено внимание. Споёшь со мной?' },
  { id: 'pi', m: 3, d: 14, name: 'День числа Пи', icon: 'star', msg: 'День числа Пи, 3,14! Самый круглый праздник года.' },
  { id: 'happy', m: 3, d: 20, name: 'День счастья', icon: 'smile', msg: 'Международный день счастья. Сделай сегодня что-нибудь, от чего станет лучше хоть одному человеку.' },
  { id: 'fool', m: 4, d: 1, name: 'День смеха', icon: 'smile', msg: 'Первое апреля! Я ничего не придумывала… кажется.' },
  { id: 'earth', m: 4, d: 22, name: 'День Земли', icon: 'leaf', msg: 'День Земли. Давай сегодня будем к планете чуть добрее.' },
  { id: 'music', m: 6, d: 21, name: 'День музыки', icon: 'note', msg: 'Сегодня День музыки! Включи любимую песню — я потанцую.' },
  { id: 'friend', m: 7, d: 30, name: 'День дружбы', icon: 'gift', msg: 'Международный день дружбы! Напиши сегодня тому, кого давно не слышал.' },
  { id: 'mikubday', m: 8, d: 31, name: 'День рождения Мику', icon: 'cake', msg: 'Сегодня день рождения Мику — мой! Ура! Подарки принимаются любые, лучше всего тёплые слова.' },
  { id: 'peace', m: 9, d: 21, name: 'День мира', icon: 'star', msg: 'Международный день мира. Тишины и спокойствия тебе сегодня.' },
  { id: 'halloween', m: 10, d: 31, name: 'Хэллоуин', icon: 'pumpkin', msg: 'Хэллоуин! Страшилки не обещаю, а вот конфетки — да.' },
  { id: 'kind', m: 11, d: 13, name: 'День доброты', icon: 'heart', msg: 'День доброты. Одно маленькое доброе дело — и день уже удался.' },
  { id: 'nye', m: 12, d: 31, name: 'Новогодняя ночь', icon: 'snow', msg: 'Сегодня новогодняя ночь! Загадай желание — я никому не скажу.' }
];
const KINDS = ['me', 'bday', 'event'];   // me — твой день рождения, bday — чей-то, event — событие

const cal = store => { const c = store.d.calendar = store.d.calendar || {}; c.events = c.events || []; c.greeted = c.greeted || []; if (c.hats === undefined) c.hats = true; return c; };
const mdy = (d = new Date()) => ({ m: d.getMonth() + 1, d: d.getDate(), y: d.getFullYear() });
const holidaysOn = (m, d) => HOLIDAYS.filter(h => h.m === m && h.d === d);
const eventsOn = (store, m, d, y) => cal(store).events.filter(e => e.m === m && e.d === d && (!e.y || e.y === y));

function add(store, e) {
  const title = String(e.title || '').trim().slice(0, 60), m = +e.m, d = +e.d;
  if (!title || !(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const c = cal(store);
  c.events.push({ id: String(Date.now()) + Math.floor(Math.random() * 1000), title, kind: KINDS.includes(e.kind) ? e.kind : 'event', m, d, y: +e.y || 0 });
  c.events = c.events.slice(-200); store.save(); return true;
}
function remove(store, id) { const c = cal(store); c.events = c.events.filter(e => e.id !== id); store.save(); }
function setHats(store, on) { cal(store).hats = !!on; store.save(); }

/** Какую шапку надеть: party (твой день рождения), newyear (20 дек — 8 янв) или null. */
function hatKind(store, date = new Date()) {
  const c = cal(store), { m, d, y } = mdy(date);
  if (!c.hats) return null;
  if (eventsOn(store, m, d, y).some(e => e.kind === 'me')) return 'party';
  if ((m === 12 && d >= 20) || (m === 1 && d <= 8)) return 'newyear';
  return null;
}
function upcoming(store, date = new Date(), days = 60, max = 4) {
  const out = [], k = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  for (let i = 1; i <= days && out.length < max; i++) {
    k.setDate(k.getDate() + 1); const { m, d, y } = mdy(k);
    holidaysOn(m, d).forEach(h => out.push({ in: i, title: h.name, icon: h.icon }));
    eventsOn(store, m, d, y).forEach(e => out.push({ in: i, title: e.title, icon: e.kind === 'event' ? 'flag' : 'cake' }));
  }
  return out.slice(0, max);
}
/** Поздравление, которое ещё не звучало сегодня: {key, text, anim} или null. */
function dueGreeting(store, date = new Date()) {
  const c = cal(store), { m, d, y } = mdy(date), day = `${y}-${m}-${d}`, seen = new Set(c.greeted);
  for (const e of eventsOn(store, m, d, y)) {
    const key = `${day}:${e.id}`;
    if (!seen.has(key)) return { key, anim: e.kind === 'event' ? 'wave' : 'cheer', text: e.kind === 'me' ? 'С днём рождения тебя! Пусть год выйдет лучше прошлого, а я буду рядом.' : e.kind === 'bday' ? `Сегодня день рождения: ${e.title}! Не забудь поздравить.` : `Напоминаю: сегодня ${e.title}.` };
  }
  for (const h of holidaysOn(m, d)) {
    const key = `${day}:${h.id}`;
    if (!seen.has(key)) return { key, text: h.msg, anim: h.icon === 'heart' ? 'love' : h.icon === 'note' ? 'dance' : 'sparkle' };
  }
  return null;
}
function markGreeted(store, key) { const c = cal(store); c.greeted = [...c.greeted, key].slice(-40); store.save(); }
const view = (store, date = new Date()) => ({ holidays: HOLIDAYS, events: cal(store).events, hats: cal(store).hats, upcoming: upcoming(store, date), today: mdy(date), hat: hatKind(store, date) });

module.exports = { HOLIDAYS, KINDS, holidaysOn, eventsOn, add, remove, setHats, hatKind, upcoming, dueGreeting, markGreeted, view };
