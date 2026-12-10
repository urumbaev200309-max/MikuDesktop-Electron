// Права Мику: что можно без вопросов, что — с вопросом, что нельзя. Песочница для файлов, чувствительные окна, журнал.
const fs = require('fs');
const os = require('os');
const path = require('path');

const CATS = {
  screen: 'Смотреть на экран', control: 'Управлять мышью и клавиатурой', files_read: 'Читать файлы и папки', files_write: 'Создавать и менять файлы',
  apps: 'Открывать приложения и окна', system: 'Громкость, буфер обмена, уведомления, процессы, напоминания', network: 'Читать сайты и искать в интернете'
};
// эти категории спрашивают КАЖДЫЙ раз, их нельзя поставить на «всегда разрешено»
const ALWAYS_ASK = new Set(['files_delete', 'shell', 'power']);
const DEFAULT_PERMS = { screen: 'allow', control: 'ask', files_read: 'ask', files_write: 'ask', apps: 'ask', system: 'ask', network: 'ask' };
const DEFAULT_BLOCKED = 'парол, password, банк, bank, keepass, bitwarden, 1password, кошел, wallet, сбер, tinkoff, тинькофф, paypal, оплат, login, вход в';

const SENSITIVE_PATH = /(\.ssh|\.gnupg|\.aws|\.kube|\.docker|google-chrome|chromium|brave|mozilla|firefox|appdata\/(local|roaming)\/(google|mozilla|microsoft|brave)|login data|cookies|\.env$|id_rsa|id_ed25519|keychain|wallet\.dat|passwords?\.|\.pem$|\.key$|\/etc\/|\/proc\/|\/sys\/|\/boot\/|windows\/system32|program files)/i;

class Permissions {
  /** d: { store, confirm(text)->bool, ask({cat,desc})->'once'|'always'|'deny' } */
  constructor(d) { this.d = d; this.runGrants = new Set(); this.titleOK = new Set(); }
  get s() { return this.d.store.settings; }
  newRun() { this.runGrants.clear(); this.titleOK.clear(); }

  mode(cat) { return (this.s.perms && this.s.perms[cat]) || DEFAULT_PERMS[cat] || 'ask'; }

  async check(cat, desc, each = false) {
    if (ALWAYS_ASK.has(cat) || each) {
      if (this.mode(cat) === 'deny') return false;
      return this.d.confirm(`${desc}`);
    }
    const m = this.mode(cat);
    if (m === 'deny') return false;
    if (m === 'allow' || this.runGrants.has(cat)) return true;
    const r = await this.d.ask({ cat, label: CATS[cat] || cat, desc });
    if (r === 'always') { this.d.store.setSettings({ perms: { ...DEFAULT_PERMS, ...(this.s.perms || {}), [cat]: 'allow' } }); return true; }
    if (r === 'once') { this.runGrants.add(cat); return true; }
    return false;
  }

  // ---- чувствительные окна ----
  blockedWords() { return String(this.s.blockedWords == null ? DEFAULT_BLOCKED : this.s.blockedWords).toLowerCase().split(',').map(x => x.trim()).filter(Boolean); }
  isSensitiveTitle(title) { const t = String(title || '').toLowerCase(); return !!t && this.blockedWords().some(w => t.includes(w)); }
  async checkWindow(title) {
    if (!this.isSensitiveTitle(title) || this.titleOK.has(title)) return true;
    const ok = await this.d.confirm(`Окно «${title}» похоже на чувствительное (пароли, банк). Разрешить Мику действовать в нём?`);
    if (ok) this.titleOK.add(title);
    return ok;
  }

  // ---- песочница файлов ----
  roots() {
    const h = os.homedir();
    const base = ['Desktop', 'Рабочий стол', 'Documents', 'Документы', 'Downloads', 'Загрузки', 'Pictures', 'Изображения', 'Music', 'Музыка', 'Videos', 'Видео'].map(n => path.join(h, n));
    const extra = String(this.s.fsRoots || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean);
    return [...base, ...extra].filter(p => { try { return fs.existsSync(p); } catch (_) { return false; } });
  }
  /** Возвращает безопасный абсолютный путь или бросает Error с причиной. */
  safePath(p, { mustExist = true } = {}) {
    if (!p || typeof p !== 'string') throw new Error('не указан путь');
    let abs = p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p;
    abs = path.resolve(abs);
    let real = abs;
    try { real = fs.realpathSync(abs); } catch (_) {
      if (mustExist) throw new Error('путь не найден');
      try { real = path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs)); } catch (_) { throw new Error('папка не найдена'); }
    }
    const norm = real.replace(/\\/g, '/');
    if (SENSITIVE_PATH.test(norm.toLowerCase())) throw new Error('это защищённое место (пароли/ключи/система)');
    const ok = this.roots().some(r => { let rr = r; try { rr = fs.realpathSync(r); } catch (_) {} return real === rr || real.startsWith(rr + path.sep); });
    if (!ok) throw new Error('вне разрешённых папок (Рабочий стол, Документы, Загрузки, Изображения, Музыка, Видео или добавленные в настройках)');
    return real;
  }

  audit(tool, detail, result) { this.d.store.addAudit({ t: Date.now(), tool, detail: String(detail || '').slice(0, 140), result: String(result || '').slice(0, 100) }); }
}

module.exports = { Permissions, CATS, ALWAYS_ASK, DEFAULT_PERMS, DEFAULT_BLOCKED, SENSITIVE_PATH };
