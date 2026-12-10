// Цикл агента: план → (одобрение) → смотрит на экран → решает → действует → ждёт реакции экрана → учится на ошибках.
const { Tools } = require('./tools');
const { resolve } = require('./providers');
const rel = require('./relation');
const mods = require('./modules');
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
  const m = { click: 'нажимаю', double_click: 'двойной клик', right_click: 'правый клик', drag: 'перетаскиваю', hold: 'удерживаю', type: 'печатаю', key: 'жму клавиши', scroll: 'прокручиваю', zoom: 'смотрю ближе',
    open_app: 'открываю приложение', open_url: 'открываю ссылку', run_command: 'команда', wait: 'жду',
    fs_list: 'смотрю папку', fs_read: 'читаю файл', fs_search: 'ищу файл', fs_write: 'пишу файл', fs_move: 'переношу файл', fs_copy: 'копирую', fs_delete: 'в корзину', win_list: 'смотрю окна', win_focus: 'переключаю окно',
    web_search: 'ищу в интернете', web_get: 'читаю страницу', volume: 'громкость', sys_info: 'смотрю систему', proc_list: 'смотрю процессы', proc_kill: 'закрываю процесс', remind: 'ставлю напоминание', clip_read: 'смотрю буфер', clip_write: 'кладу в буфер', notify: 'уведомляю', lock: 'блокирую экран' };
  return `${m[st.action] || st.action}${st.text || st.target ? ': ' + clip(st.text || st.target, 60) : ''}`;
}

class Agent {
  constructor(d) {
    this.d = d; // store, brain, control, capture, confirm, perms, tools, say, status, openUrl, openApp, runCommand, env, line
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
    const s = store.settings, prov = resolve(s);
    this.abort = new AbortController(); this.running = true;
    const signal = this.abort.signal;
    perms && perms.newRun();
    store.addHistory('Вы', goal);
    rel.update(store, goal);
    await this.feedbackIfNegative(goal);
    this.d.status('thinking', '');
    const steps = []; let marks = []; let app = ''; let approved = !s.planFirst; let view = null;
    const sees = (!perms || perms.mode('screen') !== 'deny') && prov.vision;
    const blank = { b64: null, sig: new Uint8Array(0), width: 1, height: 1, ox: 0, oy: 0, title: '', ui: [] };
    try {
      for (let n = 1; n <= s.maxSteps; n++) {
        if (signal.aborted) break;
        const shot = sees ? await capture({ marks, view }) : blank;
        app = shot.title || app;
        const ui = (shot.ui || []).slice(0, 120).map(e => `${e.name}/${e.type}/${Math.round(e.cx)}/${Math.round(e.cy)}/${Math.round(e.w)}x${Math.round(e.h)}`).join('; ');
        const r = rel.get(store);
        const step = await brain.decide({
          settings: s, goal, imageB64: shot.b64, zoomed: !!view, steps, history: store.recentHistory(10).slice(0, -1), facts: store.d.facts,
          lessons: s.learning ? store.relevantLessons(goal, app) : '', modules: mods.activePrompt(store),
          relation: { trust: r.trust, name: rel.state(store).name }, personality: s.personality, ui, env: this.d.env(app), signal
        });
        if (signal.aborted) break;
        if (step.remember) store.addFact(step.remember);
        if (step.reply) { this.d.say(step.reply, step.emotion); store.addHistory('Мику', step.reply); }
        else if (step.emotion) this.d.say('', step.emotion);
        if (step.action === 'done' || step.action === 'ask') break;

        const isTool = Tools.isTool(step.action), isGui = GUI.has(step.action);
        const acting = isTool || isGui || ['open_app', 'open_url', 'run_command'].includes(step.action);

        if (step.action === 'zoom') {                       // «посмотреть ближе» — не действие над системой
          const base = view || { x0: 0, y0: 0, w: 1000, h: 1000 };
          const cx = base.x0 + Math.min(Math.max(step.x, 0), 1000) * base.w / 1000, cy = base.y0 + Math.min(Math.max(step.y, 0), 1000) * base.h / 1000;
          const w = Math.max(120, base.w * 0.28), h = Math.max(120, base.h * 0.28);
          view = { x0: Math.min(Math.max(cx - w / 2, 0), 1000 - w), y0: Math.min(Math.max(cy - h / 2, 0), 1000 - h), w, h };
          marks = []; steps.push({ action: 'zoom', target: `${Math.round(cx)},${Math.round(cy)}`, ok: true, changed: true, failed: false });
          if (steps.filter(x => x.action === 'zoom').length > 8) { this.d.say('Слишком долго разглядываю — остановлюсь.', 'sad'); break; }
          continue;
        }

        if (acting && !approved) {
          if (!(await this.d.confirm(`Мику хочет сделать:\n${clip(step.plan || describe(step), 300)}`))) { this.d.say(this.d.line('denied'), 'neutral'); break; }
          approved = true;
        }
        if (perms && !isTool) {
          let allowed = true;
          if (isGui) {
            if (!sees) { this.d.say('Без зрения мышью целиться не буду — давай через инструменты и горячие клавиши.', 'neutral'); break; }
            allowed = (await perms.check('control', 'управлять мышью и клавиатурой')) && (await perms.checkWindow(shot.title));
          } else if (step.action === 'open_app' || step.action === 'open_url') allowed = await perms.check('apps', describe(step));
          else if (step.action === 'run_command') allowed = await perms.check('shell', `Команда терминала:\n${clip(step.text, 200)}`);
          if (!allowed) { this.d.say(this.d.line('denied'), 'neutral'); perms.audit(step.action, step.text || step.target, 'отказано'); break; }
        }
        if (perms && step.requires_confirm && !isTool && step.action !== 'run_command' && s.safeMode && !(await this.d.confirm(`Важное действие:\n${describe(step)}`))) { this.d.say(this.d.line('denied'), 'neutral'); break; }

        this.d.status('acting', describe(step));
        if (isTool) {
          const res = await this.d.tools.execute(step);
          steps.push({ action: step.action, target: clip(step.text || step.target, 50), ok: res.ok, changed: true, failed: !res.ok, out: clip(res.out, 900) });
          if (!res.ok && /не разрешил/.test(res.out)) { this.d.say(this.d.line('denied'), 'neutral'); break; }
          this.d.status('thinking', ''); continue;
        }

        const v = view || { x0: 0, y0: 0, w: 1000, h: 1000 };
        const P = (x, y) => {
          const nx = v.x0 + Math.min(Math.max(x, 0), 1000) * v.w / 1000, ny = v.y0 + Math.min(Math.max(y, 0), 1000) * v.h / 1000;
          return { x: Math.round(shot.ox + nx * shot.width / 1000), y: Math.round(shot.oy + ny * shot.height / 1000) };
        };
        marks = []; let ok = true;
        try {
          switch (step.action) {
            case 'click': case 'double_click': case 'right_click': {
              const p = P(step.x, step.y); marks = [[step.x, step.y]];
              await control.click(p.x, p.y, { button: step.action === 'right_click' ? 'right' : 'left', count: step.action === 'double_click' ? 2 : 1 }); break;
            }
            case 'drag': { const a = P(step.x, step.y), b = P(step.x2, step.y2); marks = [[step.x, step.y], [step.x2, step.y2]]; await control.drag(a.x, a.y, b.x, b.y, step.amount || 600); break; }
            case 'hold': { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.hold(p.x, p.y, step.amount || 800); break; }
            case 'type': await control.typeText(step.text); break;
            case 'key': { const rr = await control.key(step.text); ok = !String(rr).startsWith('err'); break; }
            case 'scroll': await control.scroll(step.amount || 3); break;
            case 'wait': await sleep(Math.min(Math.max(step.amount || 800, 200), 8000)); break;
            case 'open_url': ok = await this.d.openUrl(step.text); break;
            case 'open_app': ok = await this.d.openApp(step.target || step.text); break;
            case 'run_command': ok = await this.d.runCommand(step.text); break;
            default: ok = false;
          }
        } catch (e) { ok = false; }
        perms && perms.audit(step.action, step.text || step.target || `${step.x},${step.y}`, ok ? 'ok' : 'ошибка');
        view = null;
        // умное ожидание: ждём, пока экран реально изменится (приложение открылось, меню раскрылось)
        let changed = true;
        if (sees && step.action !== 'wait') {
          const slow = step.action === 'open_app' || step.action === 'open_url';
          const t0 = Date.now(), maxMs = slow ? 5500 : 1000;
          await sleep(slow ? 800 : 400); changed = false;
          while (true) { const after = await capture({ quick: true }); if (sigDiff(shot.sig, after.sig) > 1.2) { changed = true; break; } if (Date.now() - t0 > maxMs || signal.aborted) break; await sleep(300); }
          if (changed && slow) await sleep(500);
        }
        const failed = !ok || (sees && !changed && CHANGE_ACTIONS.has(step.action));
        steps.push({ action: step.action, target: step.target || clip(step.text, 30), ok, changed, failed, at: [step.x, step.y] });
        if (failed && ok) this.d.say('Экран не изменился — присмотрюсь внимательнее.', 'think');
        const last3 = steps.slice(-3);
        if (last3.length === 3 && last3.every(x => x.failed && x.action === step.action)) { this.d.say(this.d.line('fail'), 'sad'); break; }
        this.d.status('thinking', '');
      }
    } catch (e) {
      if (!signal.aborted) this.d.say(this.d.line('fail'), 'sad');
    } finally {
      this.running = false; this.d.status('idle', '');
      if (!signal.aborted && s.learning && steps.length) {
        store.analyzeRun(goal, app, steps);
        const bad = steps.filter(x => x.failed);
        if (bad.length && s.learnAI && (s.apiKey || (s.keys && s.keys[s.provider]))) brain.reflect(s, goal, steps, '', app).then(ls => ls.forEach(l => store.addLesson(l, app))).catch(() => {});
      }
      this.last = { goal, app, steps };
    }
  }
}

module.exports = { Agent, sigDiff, NEGATIVE, describe };
