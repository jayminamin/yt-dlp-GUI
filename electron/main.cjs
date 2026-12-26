const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

let mainWindow = null;
let httpServer = null;
let serverPort = 34175;
let allowQuit = false;
let quitPromptPending = false;
let shutdownInProgress = false;
let quitCheckInFlight = false;

function requestLocalJson(method, pathname, bodyObj, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: serverPort,
        path: pathname,
        method,
        timeout: timeoutMs,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : undefined,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk.toString('utf8');
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function performShutdownAndQuit() {
  if (shutdownInProgress) return;
  shutdownInProgress = true;
  quitPromptPending = false;
  allowQuit = true;
  try {
    await requestLocalJson('POST', '/api/operations/shutdown', { permanent: true }, 3500);
  } catch {
    // Ignore errors during final shutdown
  }
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      // ignore
    }
    httpServer = null;
  }
  app.quit();
}

async function checkAndPromptQuit() {
  if (allowQuit || shutdownInProgress || quitPromptPending || quitCheckInFlight) return;
  if (!httpServer) {
    allowQuit = true;
    app.quit();
    return;
  }
  quitCheckInFlight = true;
  try {
    const summary = await requestLocalJson('GET', '/api/operations/active', null, 1500);
    if (summary && typeof summary.total === 'number' && summary.total > 0) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        quitPromptPending = true;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        mainWindow.webContents.send('mediaforge:confirm-quit-request', summary);
        return;
      }

      const activeLines = [];
      if (summary.activeDownloads > 0) {
        activeLines.push(
          `${summary.activeDownloads} active download${summary.activeDownloads === 1 ? '' : 's'}`,
        );
      }
      if (summary.queuedDownloads > 0) {
        activeLines.push(
          `${summary.queuedDownloads} queued download${summary.queuedDownloads === 1 ? '' : 's'}`,
        );
      }
      if (summary.activeFetches > 0) {
        activeLines.push(
          `${summary.activeFetches} link fetch${summary.activeFetches === 1 ? '' : 'es'}`,
        );
      }
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'Stop active operations?',
        message: 'Stop active operations and quit?',
        detail: `Closing yt-dlp GUI will stop ${activeLines.join(', ')}.`,
        buttons: ['Keep Running', 'Stop & Quit'],
        defaultId: 0,
        cancelId: 0,
      });
      if (response === 1) {
        await performShutdownAndQuit();
      }
      return;
    }

    await performShutdownAndQuit();
  } finally {
    quitCheckInFlight = false;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function resolveBundledFfmpeg() {
  try {
    let ffmpegPath = require('ffmpeg-static');
    if (typeof ffmpegPath === 'string' && ffmpegPath.trim()) {
      ffmpegPath = ffmpegPath.replace(/app\.asar([\\/])/g, 'app.asar.unpacked$1');
      if (fs.existsSync(ffmpegPath)) {
        if (process.platform !== 'win32') {
          try {
            fs.chmodSync(ffmpegPath, 0o755);
          } catch {
            // Ignore chmod failures on read-only paths
          }
        }
        return ffmpegPath;
      }
    }
  } catch {
    // Fall back to userData/system ffmpeg
  }
  return '';
}

function resolveBundledYtdlp(appRoot) {
  const fileName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'bin', fileName) : '',
    path.join(appRoot, 'build-resources', 'bin', fileName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(candidate, 0o755);
        } catch {
          // Ignore chmod failures on read-only paths
        }
      }
      return candidate;
    }
  }
  return '';
}

function listenOnAvailablePort(expressApp, preferredPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(expressApp);

    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && preferredPort !== 0) {
        server.removeListener('error', onError);
        const fallbackServer = http.createServer(expressApp);
        fallbackServer.once('error', reject);
        fallbackServer.listen(0, '127.0.0.1', () => {
          const addr = fallbackServer.address();
          resolve({ server: fallbackServer, port: addr.port });
        });
        return;
      }
      reject(err);
    };

    server.once('error', onError);
    server.listen(preferredPort, '127.0.0.1', () => {
      server.removeListener('error', onError);
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function startLocalBackend() {
  const appRoot = app.getAppPath();
  process.env.NODE_ENV = 'production';
  process.env.MEDIAFORGE_DESKTOP = '1';
  process.env.MEDIAFORGE_NO_AUTO_LISTEN = '1';
  process.env.MEDIAFORGE_APP_ROOT = appRoot;
  process.env.MEDIAFORGE_DATA_DIR = app.getPath('userData');

  const bundledFfmpeg = resolveBundledFfmpeg();
  if (bundledFfmpeg) {
    process.env.MEDIAFORGE_FFMPEG_PATH = bundledFfmpeg;
  }

  const bundledYtdlp = resolveBundledYtdlp(appRoot);
  if (bundledYtdlp) {
    process.env.MEDIAFORGE_YTDLP_PATH = bundledYtdlp;
  }

  const spotdlName = process.platform === 'win32' ? 'spotdl.exe' : 'spotdl';
  const spotdlCandidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'bin', spotdlName) : '',
    path.join(appRoot, 'build-resources', 'bin', spotdlName),
  ].filter(Boolean);
  for (const candidate of spotdlCandidates) {
    if (fs.existsSync(candidate)) {
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(candidate, 0o755);
        } catch {
          // ignore
        }
      }
      process.env.MEDIAFORGE_SPOTDL_PATH = candidate;
      break;
    }
  }

  const serverBundlePath = path.join(appRoot, 'dist-electron', 'server.cjs');
  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(
      'Desktop server bundle is missing. Run "npm run build:desktop" first.',
    );
  }

  const { createAppServer } = require(serverBundlePath);
  const expressApp = await createAppServer();
  const bound = await listenOnAvailablePort(expressApp, 34175);
  httpServer = bound.server;
  serverPort = bound.port;
}

function createWindow(port) {
  const iconPath = path.join(app.getAppPath(), 'electron', 'resources', 'icon.png');
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#121214',
    title: 'yt-dlp GUI by jaymin',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(!isMac
      ? {
          titleBarOverlay: {
            color: '#121214',
            symbolColor: '#A1A1AA',
            height: 30,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);
  mainWindow.on('close', (event) => {
    if (process.platform === 'darwin' || allowQuit || shutdownInProgress || !httpServer) {
      return;
    }
    event.preventDefault();
    void checkAndPromptQuit();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('mediaforge:select-folder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choose Download Folder',
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle('mediaforge:show-in-folder', async (_event, filePath) => {
  if (typeof filePath === 'string' && filePath.length > 0) {
    const resolved = path.resolve(filePath);
    if (fs.existsSync(resolved)) {
      shell.showItemInFolder(resolved);
    } else {
      const parentDir = path.dirname(resolved);
      if (fs.existsSync(parentDir)) {
        await shell.openPath(parentDir);
      }
    }
  }
});

ipcMain.handle('mediaforge:open-file', async (_event, filePath) => {
  if (typeof filePath === 'string' && filePath.length > 0) {
    await shell.openPath(path.resolve(filePath));
  }
});

ipcMain.handle('mediaforge:open-folder', async (_event, folderPath) => {
  const target =
    typeof folderPath === 'string' && folderPath.length > 0
      ? path.resolve(folderPath)
      : path.resolve(os.homedir(), 'Downloads', 'MediaForge');
  fs.mkdirSync(target, { recursive: true });
  await shell.openPath(target);
});

ipcMain.handle('mediaforge:set-titlebar-theme', (_event, isDark) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const dark = Boolean(isDark);
  mainWindow.setBackgroundColor(dark ? '#121214' : '#EAECEF');
  if (process.platform !== 'darwin' && typeof mainWindow.setTitleBarOverlay === 'function') {
    mainWindow.setTitleBarOverlay({
      color: dark ? '#121214' : '#EAECEF',
      symbolColor: dark ? '#A1A1AA' : '#1D1D1F',
      height: 30,
    });
  }
});

ipcMain.handle('mediaforge:confirm-quit-response', async (_event, confirmed) => {
  if (!confirmed) {
    quitPromptPending = false;
    return;
  }
  await performShutdownAndQuit();
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  if (!gotLock) return;
  try {
    await startLocalBackend();
    createWindow(serverPort);
  } catch (err) {
    dialog.showErrorBox('yt-dlp GUI Startup Error', err.message || String(err));
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && httpServer) {
    createWindow(serverPort);
  }
});

app.on('before-quit', (event) => {
  if (allowQuit || !httpServer) {
    return;
  }
  event.preventDefault();
  void checkAndPromptQuit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
