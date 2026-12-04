const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mediaforgeDesktop', {
  isDesktop: true,
  platform: process.platform,
  selectFolder: () => ipcRenderer.invoke('mediaforge:select-folder'),
  showInFolder: (filePath) => ipcRenderer.invoke('mediaforge:show-in-folder', filePath),
  openFile: (filePath) => ipcRenderer.invoke('mediaforge:open-file', filePath),
  openFolder: (folderPath) => ipcRenderer.invoke('mediaforge:open-folder', folderPath),
  setTitleBarTheme: (isDark) => ipcRenderer.invoke('mediaforge:set-titlebar-theme', isDark),
});
