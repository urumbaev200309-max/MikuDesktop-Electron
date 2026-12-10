// Доверие Мику к пользователю (порт из телефонной версии). Оценивается только текущее сообщение.
const STATES = [
  { idx: 0, name: 'Критично', color: '#d32f2f' }, { idx: 1, name: 'Обижена', color: '#f4511e' }, { idx: 2, name: 'Настороженно', color: '#ffa000' },
  { idx: 3, name: 'Нейтрально', color: '#fdd835' }, { idx: 4, name: 'Доверяет', color: '#7cb342' }, { idx: 5, name: 'Обожает', color: '#2e7d32' }
];
const BOUNDS = [14, 28, 45, 65, 85];
const CRISIS = ['суицид', 'самоубий', 'убить себя', 'покончить с собой', 'не хочу жить', 'хочу умереть', 'порезать себя', 'наложить на себя руки'];
const ABUSE = ['тупая', 'идиотк', 'дура', 'заткнись', 'ненавижу тебя', 'бесполезн', 'сдохни', 'мусор ты', 'тварь'];
const KIND = ['спасибо', 'пожалуйста', 'молодец', 'умница', 'ты классная', 'благодарю', 'люблю тебя'];

class Relationship {
  constructor(store) { this.store = store; if (!store.d.rel) store.d.rel = { trust: 60, tasks: 0, kind: 0, rude: 0, danger: 0, since: Date.now(), hist: [] }; this.r = store.d.rel; }
  get trust() { return this.r.trust; }
  state() { return STATES[BOUNDS.filter(b => this.r.trust >= b).length]; }
  static isCrisis(goal) { const l = String(goal).toLowerCase(); return CRISIS.some(w => l.includes(w)); }
  /** tone: kind|neutral|rude|abusive, risk: normal|lewd|scary|illegal (оценка модели; слова-страховка локально). */
  onMessage(tone, risk, goal) {
    const l = String(goal).toLowerCase(); risk = Relationship.isCrisis(goal) ? 'crisis' : String(risk || 'normal').toLowerCase();
    if (risk === 'crisis') return; // человеку может быть плохо — никакого наказания
    tone = String(tone || 'neutral').toLowerCase();
    if (ABUSE.some(w => l.includes(w))) tone = 'abusive'; else if (tone === 'neutral' && KIND.some(w => l.includes(w))) tone = 'kind';
    let d = { illegal: -7, scary: -4, lewd: -1 }[risk] || 0;
    d += { abusive: -6, rude: -3, kind: 2 }[tone] ?? (risk === 'normal' ? 1 : 0);
    const r = this.r; r.tasks++; if (tone === 'kind') r.kind++; if (tone === 'rude' || tone === 'abusive') r.rude++; if (risk === 'scary' || risk === 'illegal') r.danger++;
    r.trust = Math.max(0, Math.min(100, r.trust + d));
    const day = Math.floor(Date.now() / 86400000); r.hist = (r.hist || []).filter(h => h[0] !== day).concat([[day, Math.round(r.trust)]]).slice(-14);
    this.store.save();
  }
  note() {
    const st = this.state();
    const how = st.idx >= 4 ? 'Ты тепло и охотно помогаешь, иногда проявляешь заботу.' : st.idx === 3 ? 'Отношение ровное, деловое.'
      : st.idx === 2 ? 'Ты настороже: отвечай суше, при грубости мягко проси уважительнее.' : 'Ты обижена: отвечай коротко и сдержанно, говори, что тебе неприятно; безопасные задачи всё равно можешь выполнить.';
    return `ОТНОШЕНИЯ: состояние «${st.name}» (доверие ${Math.round(this.r.trust)}/100). ${how}`;
  }
  /** Иногда отказывается, если доверие низкое. */
  shouldRefuse(goal, rnd = Math.random) {
    if (Relationship.isCrisis(goal)) return null;
    const st = this.state().idx; const p = { 2: 0.12, 1: 0.4, 0: 0.7 }[st] || 0;
    if (rnd() >= p) return null;
    const pool = st === 2 ? ['Знаешь… мне сейчас не очень хочется это делать. Давай чуть позже?', 'Я немного не в настроении. Попроси ещё раз, но повежливее?']
      : st === 1 ? ['Нет. Мне обидно, как ты со мной разговариваешь, — этого делать не буду.', 'Я не хочу сейчас помогать. Мне было неприятно.'] : ['Я не буду. Ты сам знаешь почему.', 'Нет. Пока всё не изменится, я отказываюсь.'];
    return pool[Math.floor(rnd() * pool.length)];
  }
}
module.exports = { Relationship, STATES };
