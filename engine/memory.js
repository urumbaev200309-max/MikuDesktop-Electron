// Хранилище: настройки, история, факты о пользователе и «уроки» (обучение на ошибках).
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  provider: 'gemini', apiKey: '', keys: {}, url: '', model: '', vision: true,
  personality: 'Ты — дружелюбная, живая и остроумная пиксельная Хацунэ Мику, помощница на компьютере. Отвечай коротко, тепло и по-русски.',
  hotkey: 'CommandOrControl+Alt+M', summonToCursor: true, menuTrigger: 'hover', alwaysOnTop: true, autostart: false, blip: true, size: 150,
  idleChat: true, monitor: true, notes: '', pos: null,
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
  addLesson(text, app = '', kind = 'fail') {
    text = String(text || '').trim().slice(0, 220);
    if (text.length < 8) return;
    const t = tokens(text);
    for (const l of this.d.lessons) {
      if (l.app === app && overlap(t, tokens(l.text)) >= 0.7) { l.hits++; l.ts = Date.now(); this.save(); return; }
    }
    this.d.lessons.push({ text, app, kind, hits: 1, score: 0, ts: Date.now() });
    if (this.d.lessons.length > 150) {
      this.d.lessons.sort((a, b) => (b.score * 3 + b.hits) - (a.score * 3 + a.hits) || b.ts - a.ts);
      this.d.lessons.length = 120;
    }
    this.save();
  }
  relevantLessons(goal, app = '', limit = 6) {
    const g = tokens(goal);
    const scored = this.d.lessons.map(l => {
      let s = l.score + Math.min(l.hits, 3);
      if (l.app && app && app.toLowerCase().includes(l.app.toLowerCase())) s += 4;
      s += Math.round(overlap(g, tokens(l.text)) * 6);
      return { l, s };
    }).filter(x => x.s > 1).sort((a, b) => b.s - a.s).slice(0, limit);
    this.lastShown = scored.map(x => x.l);
    return scored.map(x => `• ${x.l.app ? '[' + x.l.app + '] ' : ''}${x.l.text}`).join('\n');
  }
  reinforce(success) {
    for (const l of this.lastShown) l.score += success ? 1 : -1;
    this.d.lessons = this.d.lessons.filter(l => l.score > -3);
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
