const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mediaforgeDesktop', {
  isDesktop: true,
  selectFolder: () => ipcRenderer.invoke('mediaforge:select-folder'),
  showInFolder: (filePath) => ipcRenderer.invoke('mediaforge:show-in-folder', filePath),
  openFile: (filePath) => ipcRenderer.invoke('mediaforge:open-file', filePath),
  openFolder: (folderPath) => ipcRenderer.invoke('mediaforge:open-folder', folderPath),
});
