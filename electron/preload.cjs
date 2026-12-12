'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('nexus', {
  getLibrary: invoke('library:get'),
  scan: invoke('library:scan'),
  launch: invoke('game:launch'),
  hide: invoke('game:hide'),
  showFolder: invoke('game:showFolder'),
  refreshMedia: invoke('media:refresh'),
  refetchMissing: invoke('media:refetchMissing'),
  addFolder: invoke('folders:add'),
  updateFolder: invoke('folders:update'),
  removeFolder: invoke('folders:remove'),
  emulatorPreset: invoke('emulator:preset'),
  addPcGame: invoke('pc:add'),
  updatePcGame: invoke('pc:update'),
  removePcGame: invoke('pc:remove'),
  pickGame: invoke('dialog:game'),
  setCover: invoke('media:setCover'),
  clearCover: invoke('media:clearCover'),
  musicList: invoke('music:list'),
  wantOst: invoke('ost:want'),
  setOst: invoke('ost:set'),
  refreshOst: invoke('ost:refresh'),
  pickFolder: invoke('dialog:folder'),
  pickExe: invoke('dialog:exe'),
  setSettings: invoke('settings:set'),
  setSecrets: invoke('secrets:set'),
  onMedia: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('media:update', h);
    return () => ipcRenderer.removeListener('media:update', h);
  },
  onTools: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on('tools', h);
    return () => ipcRenderer.removeListener('tools', h);
  },
  onSession: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('session', h);
    return () => ipcRenderer.removeListener('session', h);
  },
});
