const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('waffleDesktop', {
  macTitleBar: process.platform === 'darwin',
  getConfig: () => ipcRenderer.invoke('waffle:get-config'),
  setPort: port => ipcRenderer.invoke('waffle:set-port', port),
  restart: () => ipcRenderer.invoke('waffle:restart'),
  checkUpdate: () => ipcRenderer.invoke('waffle:check-update'),
  applyUpdate: version => ipcRenderer.invoke('waffle:apply-update', version),
  onUpdateState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('waffle:update-state', listener)
    return () => ipcRenderer.removeListener('waffle:update-state', listener)
  },
  find: (text, opts) => ipcRenderer.send('waffle:find', text, opts),
  stopFind: () => ipcRenderer.send('waffle:find-stop'),
  onFindResult: callback => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('waffle:find-result', listener)
    return () => ipcRenderer.removeListener('waffle:find-result', listener)
  },
})
