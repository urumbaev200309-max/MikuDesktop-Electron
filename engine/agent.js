// Цикл агента: план → (одобрение) → смотрит на экран → решает → действует → ждёт реакции экрана → учится на ошибках.
const { Tools } = require('./tools');
const { resolve } = require('./providers');
const rel = require('./relation');
const mods = require('./modules');
const D = require('./draw');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const MOD = process.platform === 'darwin' ? 'cmd' : 'ctrl';
const GUI = new Set(['click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'move', 'drag', 'hold', 'type', 'type_into', 'type_keys', 'key', 'keys', 'scroll', 'draw']);
const CHANGE_ACTIONS = new Set(['click', 'double_click', 'triple_click', 'right_click', 'type', 'type_into', 'type_keys', 'key', 'keys', 'drag', 'scroll', 'draw', 'open_url', 'open_app']);
const NEGATIVE = /^\s*(нет[,.! ]|не так|неправильно|не то|ты ошиб|опять не|не работает|так не надо)/i;
const NOHATCH = /без\s+(штрих|заштрих)|не\s+(штрихуй|заштриховывай|используй\s+штрих)/i;
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

function sigDiff(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 255;
  let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}
function describe(st) {
  const m = { click: 'нажимаю', double_click: 'двойной клик', triple_click: 'тройной клик', middle_click: 'средняя кнопка', move: 'навожу курсор', type_into: 'пишу в поле', type_keys: 'печатаю по буквам', keys: 'жму сочетания', draw: 'рисую', art: 'рисую картину', screen_info: 'смотрю экраны', right_click: 'правый клик', drag: 'перетаскиваю', hold: 'удерживаю', type: 'печатаю', key: 'жму клавиши', scroll: 'прокручиваю', zoom: 'смотрю ближе',
    open_app: 'открываю приложение', open_url: 'открываю ссылку', run_command: 'команда', wait: 'жду',
    fs_list: 'смотрю папку', fs_read: 'читаю файл', fs_search: 'ищу файл', fs_write: 'пишу файл', fs_move: 'переношу файл', fs_copy: 'копирую', fs_delete: 'в корзину', win_list: 'смотрю окна', win_focus: 'переключаю окно',
    web_search: 'ищу в интернете', web_get: 'читаю страницу', volume: 'громкость', sys_info: 'смотрю систему', proc_list: 'смотрю процессы', proc_kill: 'закрываю процесс', remind: 'ставлю напоминание', engine: 'считаю движком', clip_read: 'смотрю буфер', clip_write: 'кладу в буфер', notify: 'уведомляю', lock: 'блокирую экран' };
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


  /** Рисование мышью по холсту: step.x,y,x2,y2 — прямоугольник холста (0..1000), step.content — JSON {svg|strokes|image, palette, brush, colors}. */
  async _draw(step, P, shot, signal) {
    const { control, perms } = this.d;
    let art; try { art = JSON.parse(step.content || '{}'); } catch (_) { art = /<svg/i.test(step.content || '') ? { svg: step.content } : {}; }
    if (typeof art === 'string' && /<svg/i.test(art)) art = { svg: art };
    if (NOHATCH.test(this.goal || '')) art.nohatch = true;
    if (!art.svg && !(art.strokes && art.strokes.length) && !art.image) return { ok: false, out: 'draw: нет данных — нужен svg, strokes или image в content' };
    const a = P(step.x, step.y), b = P(step.x2, step.y2), marks = [[step.x, step.y], [step.x2, step.y2]];
    if (b.x - a.x < 40 || b.y - a.y < 40) return { ok: false, out: 'draw: укажи прямоугольник холста x,y (левый верх) и x2,y2 (правый низ) на скриншоте', marks };
    const rect = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, brush = clampN(+art.brush || 6, 1, 60);
    let layers;
    try {
      if (art.image) {
        if (!this.d.loadImage) return { ok: false, out: 'draw: картинки не поддерживаются' };
        const img = await this.d.loadImage(perms.safePath(art.image), clampN(Math.round(rect.w / brush), 40, 320));
        layers = D.fit(D.imageToLayers(img, { colors: art.colors || 8 }), rect);
      } else {
        const probe = art.svg ? D.svgToShapes(art.svg) : { w: 1000, h: 1000 };
        const k = Math.max(probe.w / rect.w, probe.h / rect.h);
        layers = D.fit(D.artToLayers(art, brush * k), rect);
      }
    } catch (e) { return { ok: false, out: 'draw: ' + e.message, marks }; }
    const total = layers.reduce((n, l) => n + l.strokes.length, 0);
    if (!total) return { ok: false, out: 'draw: получилось 0 штрихов — проверь данные', marks };
    if (total > 7000) return { ok: false, out: `draw: слишком много штрихов (${total}) — упрости рисунок или увеличь brush`, marks };
    let setColor = null;
    if (Array.isArray(art.palette) && art.palette.length) {
      const sw = art.palette.map(p => ({ rgb: D.hexRgb(D.parseColor(p.color) || '#000000'), at: P(+p.x || 0, +p.y || 0) })); let lastSw = null;
      setColor = async hex => {
        const c = D.hexRgb(hex); let best = sw[0], bd = 1e9; for (const e of sw) { const d = (e.rgb[0] - c[0]) ** 2 + (e.rgb[1] - c[1]) ** 2 + (e.rgb[2] - c[2]) ** 2; if (d < bd) { bd = d; best = e; } }
        if (best !== lastSw) { await control.click(best.at.x, best.at.y); await sleep(140); lastSw = best; }
      };
    }
    this.d.status('acting', `рисую: ${total} штрихов`);
    const res = await D.paint(control, layers, { signal, setColor, delay: 3, progress: (n, t) => this.d.status('acting', `рисую ${n}/${t}`) });
    return { ok: true, out: res.aborted ? 'Остановилась на полпути.' : `Готово — ${res.done} штрихов${setColor ? '' : ' (одним цветом — дай palette, чтобы я меняла цвета)'}!`, marks };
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
    this.goal = goal; this.d.emote && this.d.emote('begin');
    this.d.status('thinking', '');
    const steps = []; let marks = []; let app = ''; let approved = !s.planFirst; let view = null; let outcome = 0; let noSight = 0;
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
          relation: { trust: r.trust, name: rel.state(store).name }, personality: this.d.persona ? this.d.persona() : s.personality, ui, env: this.d.env(app), signal
        });
        if (signal.aborted) break;
        if (step.remember) store.addFact(step.remember);
        if (step.reply) { this.d.say(step.reply, step.emotion); store.addHistory('Мику', step.reply); }
        else if (step.emotion) this.d.say('', step.emotion);
        if (step.action === 'done' || step.action === 'ask') { if (step.action === 'done') outcome = 1; break; }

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
            if (!sees) { if (++noSight > 2) { this.d.say('Моя модель не видит экран, поэтому мышью управлять не могу. Выбери модель со зрением (Gemini, Claude, GPT-4o) в настройках — или проси через команды и горячие клавиши.', 'neutral'); break; } steps.push({ action: step.action, target: '', ok: false, changed: true, failed: true, out: 'экрана не видно: используй инструменты и key' }); continue; }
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
            case 'triple_click': { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.click(p.x, p.y, { count: 3 }); break; }
            case 'middle_click': { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.click(p.x, p.y, { button: 'middle' }); break; }
            case 'move': { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.move(p.x, p.y); break; }
            case 'type': case 'type_into': case 'type_keys': {
              if (step.action === 'type_into') { const p = P(step.x, step.y); marks = [[step.x, step.y]]; await control.click(p.x, p.y); await sleep(160); }
              if (/clear|replace|замен/i.test(step.target)) { await control.key(MOD + '+a'); await sleep(70); }
              if (step.action === 'type_keys' || /keys/i.test(step.target)) await control.typeKeys(step.text); else await control.typeText(step.text);
              if (step.amount === 1) { await sleep(180); await control.key('enter'); }
              break;
            }
            case 'keys': { const rr = await control.keys(step.text); ok = !String(rr).startsWith('err'); break; }
            case 'draw': {
              const r = await this._draw(step, P, shot, signal); ok = r.ok; marks = r.marks || [];
              if (!r.ok) steps.push({ action: 'draw', target: '', ok: false, changed: true, failed: true, out: r.out });
              else this.d.say(r.out, 'happy');
              break;
            }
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
        if (last3.length === 3 && last3.every(x => x.failed && x.action === step.action)) { outcome = -1; this.d.say(this.d.line('fail'), 'sad'); break; }
        this.d.status('thinking', '');
      }
    } catch (e) {
      if (!signal.aborted) { outcome = -1; this.d.say(this.d.line('fail'), 'sad'); }
    } finally {
      this.running = false; this.d.status('idle', '');
      if (!signal.aborted && steps.length && outcome && this.d.emote) this.d.emote(outcome > 0 ? 'success' : 'fail');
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
