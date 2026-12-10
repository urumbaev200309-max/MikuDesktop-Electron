// Управление компьютером: мышь, клавиатура, чтение интерфейса. Драйверы: Windows (PowerShell+user32/UIA),
// Linux (xdotool), macOS (cliclick + osascript). Все координаты — абсолютные пиксели экрана.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const sleep = ms => new Promise(r => setTimeout(r, ms));

const PS_SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue'",
  'Add-Type -TypeDefinition @"',
  'using System;',
  'using System.Runtime.InteropServices;',
  'public class MikuW {',
  '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
  '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);',
  '  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, int e);',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, int e);',
  '  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);',
  '}',
  '"@',
  '[void][MikuW]::SetProcessDPIAware()',
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName Microsoft.VisualBasic',
  'Add-Type -AssemblyName UIAutomationClient',
  'Add-Type -AssemblyName UIAutomationTypes',
  'function Get-Uia {',
  '  $h=[MikuW]::GetForegroundWindow()',
  '  $root=[System.Windows.Automation.AutomationElement]::FromHandle($h)',
  '  $walker=[System.Windows.Automation.TreeWalker]::ControlViewWalker',
  '  $res=New-Object System.Collections.ArrayList',
  '  $stack=New-Object System.Collections.Stack',
  '  $stack.Push(@($root,0))',
  '  $sw=[Diagnostics.Stopwatch]::StartNew()',
  '  while($stack.Count -gt 0 -and $res.Count -lt 160 -and $sw.ElapsedMilliseconds -lt 3500){',
  '    $it=$stack.Pop(); $el=$it[0]; $d=$it[1]',
  '    try{',
  '      $c=$el.Current; $r=$c.BoundingRectangle',
  '      if(-not $c.IsOffscreen -and $r.Width -gt 6 -and $r.Height -gt 6 -and ($c.Name -ne "" -or $c.IsKeyboardFocusable)){',
  '        $t=$c.ControlType.ProgrammaticName.Replace("ControlType.","")',
  '        $nm=($c.Name -replace "[~|\\r\\n]"," ")',
  '        [void]$res.Add($nm+"~"+$t+"~"+[int]$r.X+"~"+[int]$r.Y+"~"+[int]$r.Width+"~"+[int]$r.Height)',
  '      }',
  '    }catch{}',
  '    if($d -lt 12){ try{ $ch=$walker.GetFirstChild($el); $tmp=@(); while($ch -ne $null -and $tmp.Count -lt 60){ $tmp+=,$ch; $ch=$walker.GetNextSibling($ch) }; for($i=$tmp.Count-1;$i -ge 0;$i--){ $stack.Push(@($tmp[$i],($d+1))) } }catch{} }',
  '  }',
  '  return ($res -join "|")',
  '}',
  '$tab=[char]9',
  'while($true){',
  '  $line=[Console]::In.ReadLine()',
  '  if($line -eq $null){break}',
  '  $p=$line.Split($tab)',
  '  $out="ok"',
  '  try{',
  '    switch($p[0]){',
  '      "move"{[void][MikuW]::SetCursorPos([int]$p[1],[int]$p[2])}',
  '      "down"{$f=@{left=2;right=8;middle=32}[$p[1]]; [MikuW]::mouse_event($f,0,0,0,0)}',
  '      "up"{$f=@{left=4;right=16;middle=64}[$p[1]]; [MikuW]::mouse_event($f,0,0,0,0)}',
  '      "wheel"{[MikuW]::mouse_event(2048,0,0,[int]$p[1],0)}',
  '      "keys"{[System.Windows.Forms.SendKeys]::SendWait($p[1])}',
  '      "title"{$sb=New-Object System.Text.StringBuilder 256; [void][MikuW]::GetWindowText([MikuW]::GetForegroundWindow(),$sb,256); $out=$sb.ToString()}',
  '      "uia"{$out=Get-Uia}',
  '      "wins"{$out=((Get-Process | Where-Object {$_.MainWindowTitle} | ForEach-Object { $_.ProcessName+" - "+$_.MainWindowTitle }) -join "|")}',
  '      "focus"{[Microsoft.VisualBasic.Interaction]::AppActivate($p[1])}',
  '      "vol"{$k=[byte][int]$p[1]; $n=[int]$p[2]; for($i=0;$i -lt $n;$i++){ [MikuW]::keybd_event($k,0,0,0); [MikuW]::keybd_event($k,0,2,0) }}',
  '    }',
  '  }catch{ $out="err "+$_.Exception.Message }',
  '  $out=[string]$out',
  '  [Console]::Out.WriteLine($out.Replace([string][char]13," ").Replace([string][char]10,"|"))',
  '  [Console]::Out.Flush()',
  '}'
].join('\n');

const SENDKEYS = { enter: '{ENTER}', return: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', backspace: '{BACKSPACE}', delete: '{DELETE}', del: '{DELETE}',
  up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}', home: '{HOME}', end: '{END}', pgup: '{PGUP}', pageup: '{PGUP}', pgdn: '{PGDN}', pagedown: '{PGDN}', space: ' ', insert: '{INSERT}' };
const XDO = { enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', backspace: 'BackSpace', delete: 'Delete', del: 'Delete', up: 'Up', down: 'Down', left: 'Left', right: 'Right',
  pgup: 'Prior', pageup: 'Prior', pgdn: 'Next', pagedown: 'Next', space: 'space', tab: 'Tab', ctrl: 'ctrl', alt: 'alt', shift: 'shift', win: 'super', super: 'super', cmd: 'super', home: 'Home', end: 'End' };
const MAC_CODES = { enter: 36, return: 36, tab: 48, esc: 53, escape: 53, backspace: 51, delete: 117, space: 49, left: 123, right: 124, down: 125, up: 126 };

function toSendKeys(combo) {
  const parts = String(combo).toLowerCase().split('+').map(s => s.trim()).filter(Boolean);
  let mods = '', key = '';
  for (const p of parts) {
    if (p === 'ctrl' || p === 'control') mods += '^';
    else if (p === 'alt') mods += '%';
    else if (p === 'shift') mods += '+';
    else if (SENDKEYS[p]) key = SENDKEYS[p];
    else if (/^f([1-9]|1[0-2])$/.test(p)) key = '{' + p.toUpperCase() + '}';
    else key = p.length === 1 && '+^%~(){}[]'.includes(p) ? '{' + p + '}' : p;
  }
  if (!key) return null;
  return mods ? `${mods}(${key})` : key;
}
function toXdo(combo) {
  return String(combo).split('+').map(s => s.trim().toLowerCase()).filter(Boolean).map(p => XDO[p] || (/^f\d+$/.test(p) ? p.toUpperCase() : p)).join('+');
}

class Control {
  constructor(o) {
    this.platform = o.platform || process.platform;
    this.tmpDir = o.tmpDir || require('os').tmpdir();
    this.clipboard = o.clipboard || null; // { read(), write(text) }
    this.ps = null; this.queue = []; this.buf = ''; this.busy = false;
  }
  get supported() { return ['win32', 'linux', 'darwin'].includes(this.platform); }

  // ---------- Windows: постоянный процесс PowerShell ----------
  _ensurePs() {
    if (this.ps && !this.ps.killed) return;
    const f = path.join(this.tmpDir, 'miku_ctl.ps1');
    fs.mkdirSync(this.tmpDir, { recursive: true });
    fs.writeFileSync(f, PS_SCRIPT, 'utf8');
    this.ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    this.ps.stdout.setEncoding('utf8');
    this.ps.stdout.on('data', d => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).replace(/\r$/, ''); this.buf = this.buf.slice(i + 1);
        const cur = this.queue.shift(); if (cur) cur.resolve(line);
      }
    });
    this.ps.on('exit', () => { this.ps = null; for (const q of this.queue.splice(0)) q.resolve('err exit'); });
  }
  _ps(cmd, ...args) {
    this._ensurePs();
    return new Promise(resolve => {
      const t = setTimeout(() => resolve('err timeout'), 9000);
      this.queue.push({ resolve: v => { clearTimeout(t); resolve(v); } });
      this.ps.stdin.write([cmd, ...args].join('\t') + '\n');
    });
  }
  _run(file, args) {
    return new Promise(resolve => execFile(file, args, { timeout: 8000 }, (e, out) => resolve(e ? 'err ' + e.message : String(out).trim())));
  }

  // ---------- примитивы ----------
  async move(x, y) {
    x = Math.round(x); y = Math.round(y);
    if (this.platform === 'win32') return this._ps('move', x, y);
    if (this.platform === 'linux') return this._run('xdotool', ['mousemove', x, y].map(String));
    return this._run('cliclick', [`m:${x},${y}`]);
  }
  async down(btn = 'left') {
    if (this.platform === 'win32') return this._ps('down', btn);
    if (this.platform === 'linux') return this._run('xdotool', ['mousedown', { left: '1', middle: '2', right: '3' }[btn] || '1']);
    return this._run('cliclick', ['dd:.']);
  }
  async up(btn = 'left') {
    if (this.platform === 'win32') return this._ps('up', btn);
    if (this.platform === 'linux') return this._run('xdotool', ['mouseup', { left: '1', middle: '2', right: '3' }[btn] || '1']);
    return this._run('cliclick', ['du:.']);
  }
  async click(x, y, { button = 'left', count = 1 } = {}) {
    await this.move(x, y); await sleep(40);
    if (this.platform === 'darwin') {
      const c = { left: count > 1 ? 'dc' : 'c', right: 'rc', middle: 'c' }[button] || 'c';
      return this._run('cliclick', [`${c}:${Math.round(x)},${Math.round(y)}`]);
    }
    for (let i = 0; i < count; i++) { await this.down(button); await sleep(35); await this.up(button); await sleep(55); }
    return 'ok';
  }
  async drag(x1, y1, x2, y2, ms = 600) {
    await this.move(x1, y1); await sleep(60); await this.down('left'); await sleep(60);
    const n = Math.max(6, Math.min(60, Math.round(ms / 16)));
    for (let i = 1; i <= n; i++) { await this.move(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n); await sleep(ms / n); }
    await sleep(60); await this.up('left'); return 'ok';
  }
  async hold(x, y, ms = 800) { await this.move(x, y); await sleep(40); await this.down('left'); await sleep(Math.min(ms, 20000)); await this.up('left'); return 'ok'; }
  async scroll(steps) {
    steps = Math.max(-30, Math.min(30, Math.round(steps) || 3));
    if (this.platform === 'win32') { for (let i = 0; i < Math.abs(steps); i++) { await this._ps('wheel', steps > 0 ? -120 : 120); await sleep(25); } return 'ok'; }
    if (this.platform === 'linux') return this._run('xdotool', ['click', '--repeat', String(Math.abs(steps)), steps > 0 ? '5' : '4']);
    return this._run('osascript', ['-e', `tell application "System Events" to key code ${steps > 0 ? 125 : 126}`]);
  }
  async key(combo) {
    if (this.platform === 'win32') { const k = toSendKeys(combo); return k ? this._ps('keys', k) : 'err key'; }
    if (this.platform === 'linux') return this._run('xdotool', ['key', toXdo(combo)]);
    const parts = String(combo).toLowerCase().split('+').map(s => s.trim());
    const mods = parts.filter(p => ['ctrl', 'alt', 'shift', 'cmd', 'command', 'win'].includes(p)).map(p => ({ ctrl: 'control down', alt: 'option down', shift: 'shift down', cmd: 'command down', command: 'command down', win: 'command down' }[p]));
    const k = parts.find(p => !['ctrl', 'alt', 'shift', 'cmd', 'command', 'win'].includes(p)) || '';
    const using = mods.length ? ` using {${mods.join(', ')}}` : '';
    const act = MAC_CODES[k] !== undefined ? `key code ${MAC_CODES[k]}` : `keystroke "${k.replace(/"/g, '')}"`;
    return this._run('osascript', ['-e', `tell application "System Events" to ${act}${using}`]);
  }
  /** Печать любого текста (в т.ч. русского) через буфер обмена: надёжнее, чем эмуляция клавиш. */
  async typeText(text) {
    if (!this.clipboard) return 'err no clipboard';
    const old = this.clipboard.read();
    this.clipboard.write(String(text));
    await sleep(80);
    await this.key(this.platform === 'darwin' ? 'cmd+v' : 'ctrl+v');
    await sleep(220);
    this.clipboard.write(old);
    return 'ok';
  }
  async activeTitle() {
    if (this.platform === 'win32') return this._ps('title');
    if (this.platform === 'linux') return this._run('xdotool', ['getactivewindow', 'getwindowname']);
    return this._run('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true']);
  }
  /** Элементы активного окна: [{name,type,x,y,w,h}] в пикселях. Сейчас — только Windows (UI Automation). */
  async uiElements() {
    if (this.platform !== 'win32') return [];
    const raw = await this._ps('uia');
    if (!raw || raw.startsWith('err')) return [];
    return raw.split('|').map(s => s.split('~')).filter(a => a.length === 6).map(a => ({ name: a[0].slice(0, 50), type: a[1], x: +a[2], y: +a[3], w: +a[4], h: +a[5] }));
  }
  async listWindows() {
    if (this.platform === 'win32') return String(await this._ps('wins')).split('|').filter(Boolean).slice(0, 40);
    if (this.platform === 'linux') {
      const r = await this._run('wmctrl', ['-l']);
      if (!r.startsWith('err')) return r.split('\n').map(l => l.split(/\s+/).slice(3).join(' ')).filter(Boolean).slice(0, 40);
      const ids = (await this._run('xdotool', ['search', '--onlyvisible', '--name', '.'])).split('\n').filter(x => /^\d+$/.test(x)).slice(0, 30);
      const out = []; for (const id of ids) { const t = await this._run('xdotool', ['getwindowname', id]); if (t && !t.startsWith('err')) out.push(t); } return out;
    }
    return String(await this._run('osascript', ['-e', 'tell application "System Events" to get name of every process whose background only is false'])).split(', ').filter(Boolean);
  }
  async focusWindow(title) {
    title = String(title || '').replace(/[\t\r\n]/g, ' ').slice(0, 100); if (!title) return 'err пустое имя';
    if (this.platform === 'win32') { const r = await this._ps('focus', title); return r.startsWith('err') ? r : 'окно активировано'; }
    if (this.platform === 'linux') {
      let r = await this._run('wmctrl', ['-a', title]); if (!r.startsWith('err')) return 'окно активировано';
      r = await this._run('xdotool', ['search', '--name', title, 'windowactivate']); return r.startsWith('err') ? r : 'окно активировано';
    }
    return this._run('osascript', ['-e', `tell application "${title.replace(/"/g, '')}" to activate`]);
  }
  /** cmd: up | down | mute | число 0..100 */
  async volume(cmd, amount) {
    const num = /^\d+$/.test(cmd) ? +cmd : (cmd === '' || cmd === 'set' ? +amount : NaN); const lvl = Math.min(100, Math.max(0, num));
    if (this.platform === 'win32') {
      if (cmd === 'mute') await this._ps('vol', 173, 1);
      else if (cmd === 'up') await this._ps('vol', 175, 5); else if (cmd === 'down') await this._ps('vol', 174, 5);
      else if (!Number.isNaN(lvl)) { await this._ps('vol', 174, 50); await this._ps('vol', 175, Math.round(lvl / 2)); } else return 'err нужно up/down/mute/число';
      return 'готово';
    }
    if (this.platform === 'linux') {
      const a = cmd === 'mute' ? ['set-sink-mute', '@DEFAULT_SINK@', 'toggle'] : cmd === 'up' ? ['set-sink-volume', '@DEFAULT_SINK@', '+10%'] : cmd === 'down' ? ['set-sink-volume', '@DEFAULT_SINK@', '-10%'] : !Number.isNaN(lvl) ? ['set-sink-volume', '@DEFAULT_SINK@', lvl + '%'] : null;
      if (!a) return 'err нужно up/down/mute/число';
      let r = await this._run('pactl', a); if (r.startsWith('err') && !Number.isNaN(lvl)) r = await this._run('amixer', ['sset', 'Master', lvl + '%']);
      return r.startsWith('err') ? r : 'готово';
    }
    const cur = parseInt(await this._run('osascript', ['-e', 'output volume of (get volume settings)']), 10) || 50;
    const t = cmd === 'mute' ? 0 : cmd === 'up' ? cur + 10 : cmd === 'down' ? cur - 10 : lvl;
    if (Number.isNaN(t)) return 'err нужно up/down/mute/число';
    return this._run('osascript', ['-e', `set volume output volume ${Math.min(100, Math.max(0, t))}`]);
  }
  close() { try { this.ps && this.ps.kill(); } catch (_) {} this.ps = null; }
}

module.exports = { Control, toSendKeys, toXdo, PS_SCRIPT };
