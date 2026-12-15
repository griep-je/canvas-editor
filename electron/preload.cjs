const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('canvasDesktop', {
  openProject: () => ipcRenderer.invoke('project:open'),
  saveFile: (relativePath, contents) => ipcRenderer.invoke('project:save-file', { relativePath, contents }),
  saveProject: (files) => ipcRenderer.invoke('project:save-all', { files })
});
