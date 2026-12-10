// Шкала доверия Мику к пользователю (из телефонной версии, упрощённо). Оценивается только текущее сообщение.
const STATES = [
  { name: 'Критично', color: '#d32f2f' }, { name: 'Обижена', color: '#f4511e' }, { name: 'Настороженно', color: '#ffa000' },
  { name: 'Нейтрально', color: '#fdd835' }, { name: 'Доверяет', color: '#7cb342' }, { name: 'Обожает', color: '#2e7d32' }
];
const BOUNDS = [14, 28, 45, 65, 85];
const CRISIS = ['суицид', 'самоубий', 'убить себя', 'покончить с собой', 'не хочу жить', 'хочу умереть'];
const ABUSE = ['тупая', 'идиотк', 'дура', 'заткнись', 'ненавижу тебя', 'бесполезн', 'сдохни', 'тварь'];
const KIND = ['спасибо', 'пожалуйста', 'молодец', 'умница', 'ты классная', 'благодарю', 'люблю тебя', 'ты лучшая'];

const get = store => (store.d.relation = store.d.relation || { trust: 60, tasks: 0, kind: 0, rude: 0, since: Date.now() });
const stateOf = t => STATES[BOUNDS.filter(b => t >= b).length];

function update(store, text) {
  const r = get(store), l = String(text || '').toLowerCase();
  if (CRISIS.some(w => l.includes(w))) return 0; // человеку может быть плохо — никакого наказания
  let d = 0;
  if (ABUSE.some(w => l.includes(w))) { d = -6; r.rude++; } else if (KIND.some(w => l.includes(w))) { d = 2; r.kind++; } else d = 0.5;
  r.tasks++; r.trust = Math.max(0, Math.min(100, r.trust + d)); store.save();
  return d;
}
const state = store => stateOf(get(store).trust);
const isCrisis = t => CRISIS.some(w => String(t || '').toLowerCase().includes(w));
function promptLine(rel) {
  if (!rel) return '';
  if (rel.trust < 28) return `ТВОЁ ОТНОШЕНИЕ К ПОЛЬЗОВАТЕЛЮ: «${rel.name}» — ты обижена: отвечай сухо и коротко, мягко намекни на уважение, но задачи всё равно выполняй.\n`;
  if (rel.trust >= 85) return `ТВОЁ ОТНОШЕНИЕ К ПОЛЬЗОВАТЕЛЮ: «${rel.name}» — ты тепло привязана: говори ласково и с теплом.\n`;
  return '';
}
module.exports = { STATES, update, state, get, isCrisis, promptLine };
