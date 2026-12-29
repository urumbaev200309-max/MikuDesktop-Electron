const { contextBridge, ipcRenderer, webUtils } = require('electron');
const INV = ['cfg:get', 'cfg:save', 'ai:ask', 'ai:voice', 'ai:cancel', 'sys:scan', 'sys:clipboard', 'sys:timer', 'model:get', 'models:list', 'models:use', 'models:add', 'models:addPath', 'models:addUrl', 'models:remove', 'models:rename', 'models:export', 'voice:get', 'voice:save', 'voice:reset', 'voice:import', 'voice:importAudio', 'voice:export', 'voice:tts', 'mem:get', 'mem:clear', 'mem:removeFact',
  'mod:list', 'mod:toggle', 'mod:import', 'mod:remove', 'mod:aiprompt', 'provider:test', 'audit:get', 'line', 'rel:get', 'win:settings', 'win:hide', 'win:focus', 'app:quit', 'hotkey:pause', 'rel:reset', 'ai:stop', 'lessons:teach', 'lessons:export', 'lessons:import', 'backup:export', 'backup:import', 'models:aiprompt', 'mod:install', 'mod:uninstall', 'cal:get', 'cal:add', 'cal:remove', 'cal:hats', 'hat:kind', 'hat:geom'];
const SEND = ['shape:set', 'win:ignore', 'win:lock', 'annotate:result'];
const ON = ['say', 'status', 'summon', 'cfg-changed', 'model-changed', 'voice-changed', 'annotate', 'display', 'sleep', 'cursor', 'emote', 'mod-progress', 'hat'];
contextBridge.exposeInMainWorld('miku', {
  invoke: (ch, ...a) => (INV.includes(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error('bad channel ' + ch))),
  send: (ch, ...a) => { if (SEND.includes(ch)) ipcRenderer.send(ch, ...a); },
  on: (ch, fn) => { if (ON.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)); },
  pathFor: f => { try { return webUtils.getPathForFile(f); } catch (_) { return ''; } },
  platform: process.platform
});
