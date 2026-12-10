const { contextBridge, ipcRenderer } = require('electron');
const INV = ['cfg:get', 'cfg:save', 'ai:ask', 'ai:voice', 'ai:cancel', 'sys:scan', 'sys:clipboard', 'sys:timer', 'model:get', 'model:load', 'model:reset', 'model:preset', 'mem:get', 'mem:clear', 'mem:removeFact',
  'mod:list', 'mod:toggle', 'mod:import', 'mod:remove', 'mod:aiprompt', 'provider:test', 'audit:get', 'line', 'rel:get', 'win:settings', 'win:hide', 'win:focus', 'app:quit', 'hotkey:pause', 'rel:reset'];
const SEND = ['shape:set', 'win:ignore', 'annotate:result'];
const ON = ['say', 'status', 'summon', 'cfg-changed', 'model-changed', 'annotate', 'display', 'sleep'];
contextBridge.exposeInMainWorld('miku', {
  invoke: (ch, ...a) => (INV.includes(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error('bad channel ' + ch))),
  send: (ch, ...a) => { if (SEND.includes(ch)) ipcRenderer.send(ch, ...a); },
  on: (ch, fn) => { if (ON.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)); },
  platform: process.platform
});
