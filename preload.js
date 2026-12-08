const { contextBridge, ipcRenderer } = require('electron');
const inv = (c) => (...a) => ipcRenderer.invoke(c, ...a);

contextBridge.exposeInMainWorld('miku', {
  cfg: inv('cfg:get'), save: inv('cfg:save'),
  mode: inv('win:mode'), dragStart: inv('win:dragStart'),
  dragMove: (dx, dy) => ipcRenderer.send('win:dragMove', dx, dy),
  dragEnd: () => ipcRenderer.send('win:dragEnd'),
  hide: inv('win:hide'), settings: inv('win:settings'), quit: inv('app:quit'),
  ask: inv('ai:ask'), cancel: inv('ai:cancel'),
  scan: inv('sys:scan'), clipboard: inv('sys:clipboard'), timer: inv('sys:timer'),
  modelLoad: inv('model:load'), modelGet: inv('model:get'), modelReset: inv('model:reset'),
  hotkeyPause: inv('hotkey:pause'),
  on: (ch, fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a))
});
