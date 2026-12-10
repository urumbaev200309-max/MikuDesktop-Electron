// Цикл агента: план → (одобрение) → смотрит на экран → решает → действует → проверяет → учится на ошибках.
const { Tools } = require('./tools');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GUI = new Set(['click', 'double_click', 'right_click', 'drag', 'hold', 'type', 'key', 'scroll']);
const CHANGE_ACTIONS = new Set(['click', 'double_click', 'right_click', 'type', 'key', 'drag', 'scroll', 'open_url', 'open_app']);
const NEGATIVE = /^\s*(нет[,.! ]|не так|неправильно|не то|ты ошиб|опять не|не работает|так не надо)/i;
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

function sigDiff(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 255;
  let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}
function describe(st) {
  const m = { click: 'нажать мышью', double_click: 'двойной клик', right_click: 'правый клик', drag: 'перетащить', hold: 'удерживать кнопку мыши', type: 'напечатать', key: 'нажать клавиши', scroll: 'прокрутить',
    open_app: 'открыть приложение', open_url: 'открыть ссылку', run_command: 'выполнить команду' };
  return `${m[st.action] || st.action}${st.text || st.target ? ': ' + clip(st.text || st.target, 80) : ''}`;
}

class Agent {
  constructor(d) {
    this.d = d; // store, brain, control, capture, confirm, perms, tools, say, status, openUrl, openApp, runCommand, env
    this.abort = null; this.running = false; this.last = null;
  }
  stop() { if (this.abort) this.abort.abort(); this.running = false; }

  async feedbackIfNegative(text) {
    const { store, brain } = this.d;
    if (!this.last || !NEGATIVE.test(text) || !store.settings.learning) return;
    store.addLesson(`Пользователь поправил: «${text.slice(0, 120)}» (задача «${this.last.goal.slice(0, 60)}»)`, this.last.app, 'feedback');
    if (store.settings.learnAI && store.settings.apiKey) {
      const ls = await brain.reflect(store.settings, this.last.goal, this.last.steps, text, this.last.app);
      ls.forEach(l => store.addLesson(l, this.last.app));
    }
    store.reinforce(false);
  }

  async run(goal) {
    const { store, brain, control, capture, perms } = this.d;
    const s = store.settings;
    this.abort = new AbortController(); this.running = true;
    const signal = this.abort.signal;
    perms && perms.newRun();
    store.addHistory('Вы', goal);
    await this.feedbackIfNegative(goal);
    const rel = this.d.rel;
    if (rel) { const ref = rel.shouldRefuse(goal); if (ref) { this.d.say(ref, 'sad'); store.addHistory('Мику', ref); this.running = false; this.d.status('idle'); return; } }
    let relScored = false;
    this.d.status('thinking');
    const steps = []; let marks = []; let app = ''; let approved = !s.planFirst;
    const canSee = !perms || perms.mode('screen') !== 'deny';
    try {
      for (let n = 1; n <= s.maxSteps; n++) {
        if (signal.aborted) break;
        const shot = canSee ? await capture(marks) : { b64: null, sig: new Uint8Array(0), width: 1, height: 1, ox: 0, oy: 0, title: '', ui: [] };
        app = shot.title || app;
        const ui = (shot.ui || []).slice(0, 120).map(e => `${e.name}/${e.type}/${Math.round(e.cx)}/${Math.round(e.cy)}/${Math.round(e.w)}x${Math.round(e.h)}`).join('; ');
        const lessons = s.learning ? store.relevantLessons(goal, app) : '';
        const step = await brain.decide({
          settings: s, goal, imageB64: shot.b64, steps, history: store.recentHistory(10).slice(0, -1), facts: store.d.facts,
          lessons, ui, env: this.d.env(app), signal, relNote: rel ? rel.note() : ''
        });
        if (signal.aborted) break;
        if (rel && !relScored) { rel.onMessage(step.tone, step.risk, goal); relScored = true; this.d.relChanged && this.d.relChanged(); }
        if (step.remember) store.addFact(step.remember);
        if (step.reply) { this.d.say(step.reply, step.emotion); store.addHistory('Мику', step.reply); }
        else if (step.emotion) this.d.say('', step.emotion);
        if (step.action === 'done' || step.action === 'ask') break;

        const isTool = Tools.isTool(step.action), isGui = GUI.has(step.action);
        const acting = isTool || isGui || ['open_app', 'open_url', 'run_command'].includes(step.action);

        // 1) план: не торопимся — один раз спрашиваем на всю задачу
        if (acting && !approved) {
          if (!(await this.d.confirm(`Мику хочет сделать:\n${clip(step.plan || describe(step), 300)}`))) { this.d.say('Хорошо, ничего не делаю.', 'neutral'); break; }
          approved = true;
        }
        // 2) права на категорию
        if (perms && !isTool) {
          let allowed = true;
          if (isGui) {
            if (!canSee) { this.d.say('Мне запрещено смотреть на экран — вслепую мышью не управляю.', 'neutral'); break; }
            allowed = (await perms.check('control', 'управлять мышью и клавиатурой')) && (await perms.checkWindow(shot.title));
          } else if (step.action === 'open_app' || step.action === 'open_url') allowed = await perms.check('apps', describe(step));
          else if (step.action === 'run_command') allowed = await perms.check('shell', `Команда терминала:\n${clip(step.text, 200)}`);
          if (!allowed) { this.d.say('Хорошо, этого делать не буду.', 'neutral'); perms.audit(step.action, step.text || step.target, 'отказано'); break; }
        } else if (!perms && s.safeMode && step.requires_confirm && !(await this.d.confirm(describe(step)))) { this.d.say('Хорошо, отменяю!', 'neutral'); break; }
        if (perms && step.requires_confirm && !isTool && step.action !== 'run_command' && s.safeMode && !(await this.d.confirm(`Важное действие:\n${describe(step)}`))) { this.d.say('Хорошо, отменяю!', 'neutral'); break; }

        this.d.status('acting');
        // инструменты без кликов
        if (isTool) {
          const r = await this.d.tools.execute(step);
          steps.push({ action: step.action, target: clip(step.text || step.target, 50), ok: r.ok, changed: true, failed: !r.ok, out: clip(r.out, 900) });
          if (!r.ok && /не разрешил/.test(r.out)) { this.d.say('Хорошо, без этого обойдёмся.', 'neutral'); break; }
          this.d.status('thinking'); continue;
        }

        const P = (x, y) => ({ x: Math.round(shot.ox + Math.min(Math.max(x, 0), 1000) * shot.width / 1000), y: Math.round(shot.oy + Math.min(Math.max(y, 0), 1000) * shot.height / 1000) });
        marks = [];
        let ok = true;
        try {
          switch (step.action) {
            case 'click': case 'double_click': case 'right_click': {
              const p = P(step.x, step.y); marks = [[step.x, step.y]];
              await control.click(p.x, p.y, { button: step.action === 'right_click' ? 'right' : 'left', count: step.action === 'double_click' ? 2 : 1 });
              break;
            }
            case 'drag': {
              const a = P(step.x, step.y), b = P(step.x2, step.y2); marks = [[step.x, step.y], [step.x2, step.y2]];
              await control.drag(a.x, a.y, b.x, b.y, step.amount || 600); break;
            }
            case 'hold': { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.hold(p.x, p.y, step.amount || 800); break; }
            case 'type': await control.typeText(step.text); break;
            case 'key': { const r = await control.key(step.text); ok = !String(r).startsWith('err'); break; }
            case 'scroll': await control.scroll(step.amount || 3); break;
            case 'wait': await sleep(Math.min(Math.max(step.amount || 800, 200), 8000)); break;
            case 'open_url': ok = await this.d.openUrl(step.text); break;
            case 'open_app': ok = await this.d.openApp(step.target || step.text); break;
            case 'run_command': ok = await this.d.runCommand(step.text); break;
            default: ok = false;
          }
        } catch (e) { ok = false; }
        perms && perms.audit(step.action, step.text || step.target || `${step.x},${step.y}`, ok ? 'ok' : 'ошибка');
        await sleep(step.action === 'open_app' || step.action === 'open_url' ? 1400 : 550);
        const after = canSee ? await capture([], true) : shot;
        const changed = !canSee || sigDiff(shot.sig, after.sig) > 1.2;
        const failed = !ok || (!changed && CHANGE_ACTIONS.has(step.action));
        steps.push({ action: step.action, target: step.target || clip(step.text, 30), ok, changed, failed, at: [step.x, step.y] });
        if (failed && ok) this.d.say('Экран не изменился — проверю, не промахнулась ли я.', 'think');
        const last3 = steps.slice(-3);
        if (last3.length === 3 && last3.every(x => x.failed && x.action === step.action)) { this.d.say('Три раза подряд не вышло. Остановлюсь, чтобы не зациклиться.', 'sad'); break; }
        this.d.status('thinking');
      }
    } catch (e) {
      if (!signal.aborted) this.d.say('Ой, что-то пошло не так…', 'sad');
    } finally {
      this.running = false; this.d.status('idle');
      if (!signal.aborted && s.learning && steps.length) {
        store.analyzeRun(goal, app, steps);
        const bad = steps.filter(x => x.failed);
        if (bad.length && s.learnAI && s.apiKey) brain.reflect(s, goal, steps, '', app).then(ls => ls.forEach(l => store.addLesson(l, app))).catch(() => {});
      }
      this.last = { goal, app, steps };
    }
  }
}

module.exports = { Agent, sigDiff, NEGATIVE, describe };
