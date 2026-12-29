// Хранилище: настройки, история, факты о пользователе и «уроки» (обучение на ошибках).
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  provider: 'gemini', apiKey: '', keys: {}, url: '', model: '', vision: true,
  personality: 'Ты — дружелюбная, живая и остроумная пиксельная Хацунэ Мику, помощница на компьютере. Отвечай коротко, тепло и по-русски.',
  hotkey: 'CommandOrControl+Alt+M', summonToCursor: true, menuTrigger: 'hover', alwaysOnTop: true, autostart: false, blip: true, size: 150,
  idleChat: true, monitor: true, mascotGender: 'auto', notes: '', pos: null,
  safeMode: true, askFirst: false, planFirst: false, learning: true, learnAI: true, maxSteps: 25,
  perms: { screen: 'allow', control: 'ask', files_read: 'ask', files_write: 'ask', apps: 'ask', system: 'ask', network: 'ask' },
  fsRoots: '', blockedWords: 'парол, password, банк, bank, keepass, bitwarden, 1password, кошел, wallet, сбер, tinkoff, тинькофф, paypal, оплат, login, вход в',
  modules: { on: ['messenger', 'artist'], custom: [] }, modelId: 'miku', ver: 4
};

function tokens(s) {
  return new Set(String(s || '').toLowerCase().split(/[^a-zа-яё0-9]+/i).filter(w => w.length >= 3));
}
function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0; for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

class Store {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'miku.json');
    this.d = { settings: { ...DEFAULTS, perms: { ...DEFAULTS.perms }, keys: {}, modules: { on: ['messenger', 'artist'], custom: [] } }, history: [], facts: [], lessons: [], uiMemory: {}, audit: [] };
    this.lastShown = [];
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.d = { ...this.d, ...raw, settings: { ...DEFAULTS, ...(raw.settings || {}), perms: { ...DEFAULTS.perms, ...((raw.settings || {}).perms || {}) }, keys: { ...((raw.settings || {}).keys || {}) }, modules: { ...DEFAULTS.modules, ...((raw.settings || {}).modules || {}) } } };
      if ((this.d.settings.ver || 0) < 4) {   // миграция: мягче по умолчанию, чтобы Мику реально действовала; новые модули включаются сами
        const st = this.d.settings; st.askFirst = false; st.planFirst = false; st.ver = 4;
        st.modules = { ...(st.modules || {}), on: [...new Set([...(st.modules && st.modules.on || []), 'messenger', 'artist'])], custom: (st.modules && st.modules.custom) || [] };
      }
    } catch (_) {}
  }
  save() {
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.d)); } catch (_) {}
  }
  get settings() { return this.d.settings; }
  setSettings(p) { Object.assign(this.d.settings, p || {}); this.save(); }
  addAudit(e) { this.d.audit = (this.d.audit || []).concat([e]).slice(-300); this.save(); }

  addHistory(role, text) {
    this.d.history.push({ role, text: String(text).slice(0, 600) });
    this.d.history = this.d.history.slice(-120); this.save();
  }
  recentHistory(n = 12) { return this.d.history.slice(-n); }
  clearHistory() { this.d.history = []; this.save(); }
  removeFact(i) { this.d.facts.splice(i, 1); this.save(); }
  addFact(f) {
    f = String(f || '').trim().slice(0, 160);
    if (!f || this.d.facts.includes(f)) return;
    this.d.facts.push(f); this.d.facts = this.d.facts.slice(-40); this.save();
  }

  // ---------- уроки ----------
  addLesson(text, app = '', kind = 'fail', extra = {}) {
    text = String(text || '').trim().slice(0, 260);
    if (text.length < 8) return false;
    const t = tokens(text);
    for (const l of this.d.lessons) {
      if (l.app === app && overlap(t, tokens(l.text)) >= 0.7) {
        l.hits = Math.max((l.hits || 1) + 1, extra.hits || 0); l.score = (l.score || 0) + (extra.score || 0); l.ts = Math.max(l.ts || 0, extra.ts || Date.now());
        if (kind === 'user') l.kind = 'user';
        if (text.length > l.text.length && l.kind === kind) l.text = text;
        this.save(); return true;
      }
    }
    this.d.lessons.push({ text, app, kind, hits: extra.hits || 1, score: extra.score || 0, ts: extra.ts || Date.now() });
    if (this.d.lessons.length > 200) {
      const w = l => (l.kind === 'user' ? 1e6 : 0) + this.lessonWeight(l);
      this.d.lessons.sort((a, b) => w(b) - w(a)); this.d.lessons.length = 160;
    }
    this.save(); return true;
  }
  lessonWeight(l, now = Date.now()) {
    const base = (l.hits || 1) + (l.score || 0) * 2;
    if (l.kind === 'user') return base + 8;
    return base * Math.pow(0.5, (now - (l.ts || now)) / (45 * 86400000));
  }
  teach(app, text) { return this.addLesson(text, String(app || '').trim() || '*', 'user', { hits: 3 }); }
  importLessons(list) {
    let n = 0;
    for (const l of list || []) if (l && this.addLesson(l.text, l.app || '', l.kind || 'fail', { hits: l.hits || 1, score: l.score || 0, ts: l.ts })) n++;
    return n;
  }
  relevantLessons(goal, app = '', limit = 8) {
    const g = tokens(goal), now = Date.now();
    const scored = this.d.lessons.map(l => {
      const mine = !!(l.app && l.app !== '*' && app && app.toLowerCase().includes(l.app.toLowerCase()));
      const rel = overlap(g, tokens(l.text)), w = this.lessonWeight(l, now);
      if (!mine && l.app !== '*' && rel < 0.4) return null;
      if (w <= 0 && l.kind !== 'user') return null;
      return { l, s: (mine ? 3 : l.app === '*' ? 1 : 0) + rel * 5 + w * 0.3 + (l.kind === 'user' ? 2 : 0) };
    }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, limit);
    this.lastShown = scored.map(x => x.l);
    const icon = l => (l.kind === 'user' || l.kind === 'feedback' ? '🎓' : l.kind === 'recipe' ? '✅' : '⚠');
    return scored.map(x => `• ${icon(x.l)} ${x.l.app && x.l.app !== '*' ? '[' + x.l.app + '] ' : ''}${x.l.text}`).join('\n');
  }
  reinforce(success) {
    for (const l of this.lastShown) { if (success) l.score = (l.score || 0) + 1; else if (l.kind !== 'user') l.score = (l.score || 0) - 1; }
    this.d.lessons = this.d.lessons.filter(l => l.kind === 'user' || (l.score || 0) > -3);
    this.lastShown = []; this.save();
  }
  clearLessons() { this.d.lessons = []; this.d.uiMemory = {}; this.save(); }

  /** Локальный разбор прогона: что не сработало → короткие уроки, успех → «рецепт». */
  analyzeRun(goal, app, steps) {
    const failures = steps.filter(s => s.failed);
    for (const f of failures.slice(0, 3)) {
      if (!f.ok) this.addLesson(`${f.action} «${f.target || ''}» не выполнилось — смени способ (другая точка, горячая клавиша, другой элемент).`, app);
      else this.addLesson(`${f.action} «${f.target || ''}» ничего не изменило на экране — цель была не там: проверь красный крестик, сдвинь точку или выбери соседний элемент.`, app);
    }
    if (!failures.length) {
      const seq = steps.filter(s => s.ok && !['wait', 'done'].includes(s.action)).slice(0, 7).map(s => s.target ? `${s.action}(${String(s.target).slice(0, 24)})` : s.action);
      if (seq.length >= 3) this.addLesson(`Рецепт «${String(goal).slice(0, 50)}»: ${seq.join(' → ')}`, app, 'recipe');
    }
    this.reinforce(failures.length === 0);
  }
}

module.exports = { Store, DEFAULTS, tokens, overlap };
