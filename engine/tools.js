// Инструменты Мику «без кликов»: файлы, окна, громкость, буфер, процессы, напоминания, чтение сайтов.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const META = {
  fs_list: ['files_read', 'список папки'], fs_read: ['files_read', 'чтение файла'], fs_search: ['files_read', 'поиск файла'],
  fs_write: ['files_write', 'запись в файл'], fs_mkdir: ['files_write', 'создание папки'], fs_copy: ['files_write', 'копирование'],
  fs_move: ['files_write', 'перемещение', true], fs_delete: ['files_delete', 'удаление в корзину'],
  fs_open: ['apps', 'открыть файл'], fs_reveal: ['apps', 'показать в папке'], win_list: ['apps', 'список окон'], win_focus: ['apps', 'переключить окно'],
  clip_read: ['system', 'чтение буфера обмена'], clip_write: ['system', 'запись в буфер обмена'], notify: ['system', 'уведомление'], volume: ['system', 'громкость'],
  sys_info: ['system', 'сведения о системе'], proc_list: ['system', 'список процессов'], proc_kill: ['system', 'завершение процесса', true],
  remind: ['system', 'напоминание'], engine: [null, 'движок модуля'], art: ['files_write', 'рисунок (SVG)'], screen_info: ['system', 'сведения об экранах'], lock: ['power', 'блокировка экрана'], web_get: ['network', 'чтение страницы'], web_search: ['network', 'поиск в интернете']
};
const EXEC_EXT = /\.(exe|bat|cmd|msi|ps1|vbs|js|jar|sh|app|lnk|scr|com|appimage|desktop|deb|rpm)$/i;
const PROTECTED_PROC = /^(system|svchost|csrss|winlogon|wininit|services|lsass|explorer|dwm|init|systemd|xorg|xwayland|cinnamon|gnome-shell|plasmashell|kwin.*|login|sshd|electron|miku)(\.exe)?$/i;
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1|\[?fc|\[?fd|.*\.local$|.*\.internal$)/i;

const run = (file, args, timeout = 8000) => new Promise(res => execFile(file, args, { timeout, maxBuffer: 1 << 20, windowsHide: true }, (e, out, err) => res({ ok: !e, out: String(out || err || (e && e.message) || '').trim() })));
const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…[обрезано]' : s; };

class Tools {
  constructor(d) { this.d = d; this.timers = []; } // d: perms, control, store, trash, openPath, reveal, notify, clipboard, say, fetch
  static isTool(a) { return Object.prototype.hasOwnProperty.call(META, a); }

  needsEach(step) {
    const m = META[step.action]; if (!m) return false;
    if (m[2]) return true;
    if (step.action === 'fs_write' && !/append|дозапис/i.test(step.target || '')) { try { return fs.existsSync(this.d.perms.safePath(step.text, { mustExist: false })); } catch (_) { return false; } }
    return false;
  }

  /** @returns {{ok:boolean, out:string}} */
  async execute(step) {
    const m = META[step.action]; if (!m) return { ok: false, out: 'неизвестный инструмент' };
    const P = this.d.perms; const desc = `${m[1]}: ${clip(step.text || step.target || '', 90)}`;
    try {
      if (m[0] && !(await P.check(m[0], desc, this.needsEach(step)))) { P.audit(step.action, step.text, 'отказано'); return { ok: false, out: 'пользователь не разрешил или категория запрещена' }; }
      const r = await this._do(step);
      P.audit(step.action, step.text || step.target, r.ok ? 'ok' : r.out);
      return r;
    } catch (e) { P.audit(step.action, step.text, 'ошибка: ' + e.message); return { ok: false, out: 'ошибка: ' + e.message }; }
  }

  async _do(s) {
    const P = this.d.perms, c = this.d.control, text = String(s.text || '');
    switch (s.action) {
      case 'engine': return this.d.engines ? this.d.engines.run(s) : { ok: false, out: 'движки недоступны' };
      case 'fs_list': {
        const p = P.safePath(text || '~/Desktop'); const items = fs.readdirSync(p, { withFileTypes: true }).slice(0, 80);
        return { ok: true, out: items.map(i => { let sz = ''; if (i.isFile()) { try { sz = ' ' + Math.round(fs.statSync(path.join(p, i.name)).size / 1024) + 'КБ'; } catch (_) {} } return (i.isDirectory() ? i.name + '/' : i.name + sz); }).join('; ') || '(пусто)' };
      }
      case 'fs_read': {
        const p = P.safePath(text); const st = fs.statSync(p); if (!st.isFile()) return { ok: false, out: 'это не файл' };
        if (st.size > 400000) return { ok: false, out: 'файл слишком большой (>400 КБ)' };
        const buf = fs.readFileSync(p); if (buf.includes(0)) return { ok: false, out: 'бинарный файл' };
        return { ok: true, out: clip(buf.toString('utf8'), 6000) };
      }
      case 'fs_search': {
        const root = P.safePath(text || '~/Documents'); const q = String(s.target || '').toLowerCase(); if (!q) return { ok: false, out: 'не указано что искать (target)' };
        const found = []; const queue = [[root, 0]]; let seen = 0;
        while (queue.length && found.length < 30 && seen < 4000) {
          const [dir, depth] = queue.shift();
          let items = []; try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
          for (const i of items) { seen++; if (i.name.startsWith('.')) continue; const full = path.join(dir, i.name);
            if (i.name.toLowerCase().includes(q)) found.push(full + (i.isDirectory() ? '/' : ''));
            if (i.isDirectory() && depth < 4) queue.push([full, depth + 1]); }
        }
        return { ok: true, out: found.join('; ') || 'ничего не найдено' };
      }
      case 'fs_write': {
        const p = P.safePath(text, { mustExist: false }); const content = String(s.content || '');
        if (EXEC_EXT.test(p)) return { ok: false, out: 'исполняемые файлы создавать нельзя' };
        if (content.length > 500000) return { ok: false, out: 'слишком большой текст' };
        if (/append|дозапис/i.test(s.target || '')) fs.appendFileSync(p, content); else fs.writeFileSync(p, content);
        return { ok: true, out: 'записано ' + content.length + ' симв.' };
      }
      case 'fs_mkdir': fs.mkdirSync(P.safePath(text, { mustExist: false }), { recursive: true }); return { ok: true, out: 'папка создана' };
      case 'fs_copy': case 'fs_move': {
        const a = P.safePath(text), b = P.safePath(s.target, { mustExist: false });
        if (fs.existsSync(b)) return { ok: false, out: 'назначение уже существует — перезаписывать не буду' };
        if (EXEC_EXT.test(b)) return { ok: false, out: 'нельзя создавать исполняемые файлы' };
        if (s.action === 'fs_copy') fs.cpSync(a, b, { recursive: true }); else fs.renameSync(a, b);
        return { ok: true, out: 'готово' };
      }
      case 'fs_delete': await this.d.trash(P.safePath(text)); return { ok: true, out: 'перемещено в корзину' };
      case 'fs_open': { const p = P.safePath(text); if (EXEC_EXT.test(p)) return { ok: false, out: 'программы запускать через open_app' }; const e = await this.d.openPath(p); return { ok: !e, out: e || 'открыто' }; }
      case 'fs_reveal': this.d.reveal(P.safePath(text)); return { ok: true, out: 'показано' };
      case 'win_list': return { ok: true, out: clip((await c.listWindows()).join('; '), 1500) || 'нет данных' };
      case 'win_focus': { const r = await c.focusWindow(text); return { ok: !String(r).startsWith('err'), out: String(r) }; }
      case 'clip_read': return { ok: true, out: clip(this.d.clipboard.read(), 2000) || '(пусто)' };
      case 'clip_write': this.d.clipboard.write(String(s.content || text)); return { ok: true, out: 'скопировано' };
      case 'notify': this.d.notify('Miku', clip(text, 200)); return { ok: true, out: 'показано' };
      case 'volume': { const r = await c.volume(text.toLowerCase().trim() || String(s.amount), s.amount); return { ok: !String(r).startsWith('err'), out: String(r) }; }
      case 'sys_info': return { ok: true, out: this._sysInfo() };
      case 'proc_list': return this._procList();
      case 'proc_kill': {
        const n = text.trim(); if (!/^[\w.\- ]{2,40}$/.test(n)) return { ok: false, out: 'некорректное имя' };
        if (PROTECTED_PROC.test(n)) return { ok: false, out: 'системный процесс — не трогаю' };
        const r = process.platform === 'win32' ? await run('taskkill', ['/IM', n.endsWith('.exe') ? n : n + '.exe', '/F']) : await run('pkill', ['-x', n]);
        return { ok: r.ok, out: clip(r.out, 200) || (r.ok ? 'завершён' : 'не найден') };
      }
      case 'remind': {
        const min = Math.min(Math.max(+s.amount || 1, 1), 1440); const msg = clip(text || 'Напоминание!', 120);
        const t = setTimeout(() => { this.d.notify('Miku напоминает', msg); this.d.say('⏰ ' + msg, 'happy'); }, min * 60000); this.timers.push(t);
        return { ok: true, out: `напомню через ${min} мин.` };
      }
      case 'lock': {
        const r = process.platform === 'win32' ? await run('rundll32.exe', ['user32.dll,LockWorkStation']) : process.platform === 'darwin' ? await run('pmset', ['displaysleepnow']) : await run('loginctl', ['lock-session']);
        return { ok: r.ok, out: r.ok ? 'экран заблокирован' : clip(r.out, 100) };
      }
      case 'art': {
        const svg = String(s.content || ''); if (!/<svg[\s>]/i.test(svg)) return { ok: false, out: 'в content нужна полная SVG-разметка (<svg viewBox=…>…</svg>)' };
        if (svg.length > 400000) return { ok: false, out: 'SVG слишком большой' }; if (/<script|onload\s*=|<foreignObject/i.test(svg)) return { ok: false, out: 'скрипты и foreignObject в SVG запрещены' };
        if (!this.d.art) return { ok: false, out: 'рисование не поддерживается' };
        const r = await this.d.art(svg, text || s.target || 'рисунок'); return { ok: true, out: `готово, сохранено: ${r.png}` };
      }
      case 'screen_info': return { ok: true, out: this.d.screenInfo ? await this.d.screenInfo() : 'нет данных' };
      case 'web_get': return this._webGet(text);
      case 'web_search': return this._webSearch(text);
    }
    return { ok: false, out: 'не реализовано' };
  }

  _sysInfo() {
    const gb = n => (n / 1073741824).toFixed(1); const cpus = os.cpus();
    let s = `ОС ${os.type()} ${os.release()}; CPU ${cpus[0] ? cpus[0].model.trim() : '?'} ×${cpus.length}; RAM свободно ${gb(os.freemem())} из ${gb(os.totalmem())} ГБ; аптайм ${(os.uptime() / 3600).toFixed(1)} ч`;
    if (process.platform !== 'win32') s += `; нагрузка ${os.loadavg().map(x => x.toFixed(2)).join('/')}`;
    try { const b = fs.readdirSync('/sys/class/power_supply').find(x => x.startsWith('BAT')); if (b) s += `; батарея ${fs.readFileSync('/sys/class/power_supply/' + b + '/capacity', 'utf8').trim()}% (${fs.readFileSync('/sys/class/power_supply/' + b + '/status', 'utf8').trim()})`; } catch (_) {}
    return s;
  }
  async _procList() {
    const r = process.platform === 'win32' ? await run('powershell.exe', ['-NoProfile', '-Command', 'Get-Process | Sort-Object WS -Descending | Select-Object -First 15 | ForEach-Object { $_.ProcessName + " " + [int]($_.WS/1MB) + "MB" }'])
      : process.platform === 'darwin' ? await run('ps', ['-Ao', 'comm,%mem', '-m']) : await run('ps', ['-eo', 'comm,%mem', '--sort=-%mem']);
    return { ok: r.ok, out: clip(r.out.split('\n').slice(0, 16).join('; '), 900) };
  }
  async _fetchText(url, timeout = 10000) {
    const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw new Error('только http/https');
    if (PRIVATE_HOST.test(u.hostname)) throw new Error('локальные адреса запрещены');
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await (this.d.fetch || fetch)(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 MikuDesktop' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.text()).slice(0, 1500000);
    } finally { clearTimeout(t); }
  }
  async _webGet(url) {
    const html = await this._fetchText(url);
    const t = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    return { ok: true, out: clip(t, 5000) };
  }
  async _webSearch(q) {
    if (!q.trim()) return { ok: false, out: 'пустой запрос' };
    const html = await this._fetchText('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q));
    const out = []; const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g; let m;
    while ((m = re.exec(html)) && out.length < 6) {
      let href = m[1].replace(/&amp;/g, '&'); const u = href.match(/uddg=([^&]+)/); if (u) href = decodeURIComponent(u[1]);
      out.push(m[2].replace(/<[^>]+>/g, '').trim() + ' — ' + href);
    }
    return { ok: out.length > 0, out: out.join('\n') || 'ничего не нашлось' };
  }
}

module.exports = { Tools, META, EXEC_EXT };
