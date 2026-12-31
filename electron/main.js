// LunarPeak macOS Desktop Main Process
// Serves the LunarPeak web bundle on a secure loopback origin so Web Bluetooth,
// WebCrypto SHA-256, ES modules, and persistent localStorage work seamlessly.

const { app, BrowserWindow, Menu, ipcMain, shell, session } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Enable Web Bluetooth across all Electron/macOS versions
app.commandLine.appendSwitch('enable-web-bluetooth');
app.commandLine.appendSwitch('enable-experimental-web-platform-features');

const APP_ROOT = path.resolve(__dirname, '..');
const PREFERRED_PORT = 19420;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let mainWindow = null;
let localServer = null;
let activeServerPort = PREFERRED_PORT;
let selectBluetoothCallback = null;
const sseClients = new Set();
let latestTelemetry = {
  connected: false,
  deviceName: 'LunarPeak',
  chamberType: '3DXL',
  operatingState: 'Idle',
  tempText: '76°F',
  targetText: '505°F',
  tempPct: 0.15,
  timerText: '',
  profileName: 'Live Rosin',
  ledHex: '#d8b474',
  totalDabs: 0,
  battSoc: 0,
};

function broadcastTelemetry(payload) {
  latestTelemetry = { ...latestTelemetry, ...payload };
  const chunk = `data: ${JSON.stringify(latestTelemetry)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(chunk);
    } catch {
      sseClients.delete(res);
    }
  }
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);

      // Live OBS Browser Source telemetry JSON endpoint
      if (reqPath === '/api/telemetry') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify(latestTelemetry));
        return;
      }

      // Live OBS Browser Source Server-Sent Events stream
      if (reqPath === '/api/stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        });
        res.write(`data: ${JSON.stringify(latestTelemetry)}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      const safeRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const fullPath = path.resolve(APP_ROOT, safeRel);

      // Guard against directory traversal outside app bundle
      if (!fullPath.startsWith(APP_ROOT)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
    });

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        // Fallback to any free ephemeral port if 19420 is taken
        server.listen(0, '127.0.0.1', () => {
          localServer = server;
          activeServerPort = server.address().port;
          resolve(activeServerPort);
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      localServer = server;
      activeServerPort = server.address().port;
      resolve(activeServerPort);
    });
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const sendAction = (action) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop-action', action);
    }
  };

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Device',
      submenu: [
        {
          label: 'Connect Puffco…',
          accelerator: 'CmdOrCtrl+K',
          click: () => sendAction('open-connect'),
        },
        {
          label: 'Account & Lunar Pass Store…',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => sendAction('open-account'),
        },
        {
          label: 'Start / Stop Heat Cycle',
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => sendAction('toggle-heat'),
        },
        { type: 'separator' },
        {
          label: 'Launch 3DXL Simulator',
          click: () => sendAction('demo-peak'),
        },
        {
          label: 'Disconnect',
          click: () => sendAction('disconnect'),
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open LunarPeak Studio Cloud',
          click: () => shell.openExternal('https://lunarpeak-studio.cloud.run'),
        },
        {
          label: 'LunarPeak on GitHub',
          click: () => shell.openExternal('https://github.com/iitzlunarttv/lunarpeak'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(port) {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 960,
    height: 760,
    minWidth: 420,
    minHeight: 620,
    backgroundColor: '#0b0d12',
    title: 'LunarPeak',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Allow Bluetooth & Web Bluetooth scanning permissions cleanly inside Electron
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'bluetooth' || permission === 'bluetoothScanning') return true;
    return true;
  });
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'bluetooth' || permission === 'bluetoothScanning' || permission === 'notifications') {
      callback(true);
      return;
    }
    callback(true);
  });
  ses.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'bluetooth') return true;
    return false;
  });

  // Stream discovered CoreBluetooth devices to LunarPeak's native in-app scanner modal
  mainWindow.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    event.preventDefault();
    selectBluetoothCallback = callback;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ble-device-list', deviceList);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.on('closed', () => {
    if (selectBluetoothCallback) {
      try { selectBluetoothCallback(''); } catch {}
      selectBluetoothCallback = null;
    }
    mainWindow = null;
  });
}

// IPC handlers for macOS Bluetooth Device Picker
ipcMain.on('ble-select-device', (_event, deviceId) => {
  if (selectBluetoothCallback) {
    const cb = selectBluetoothCallback;
    selectBluetoothCallback = null;
    try {
      cb(deviceId || '');
    } catch {}
  }
});

ipcMain.on('ble-cancel-scan', () => {
  if (selectBluetoothCallback) {
    const cb = selectBluetoothCallback;
    selectBluetoothCallback = null;
    try {
      cb('');
    } catch {}
  }
});

// Live OBS Stream Overlay telemetry broadcast & preview window
ipcMain.on('telemetry-update', (_event, payload) => {
  if (payload && typeof payload === 'object') {
    broadcastTelemetry(payload);
  }
});

ipcMain.on('open-overlay-preview', (_event, url) => {
  const targetUrl =
    typeof url === 'string' && url.startsWith(`http://127.0.0.1:${activeServerPort}/`)
      ? url
      : `http://127.0.0.1:${activeServerPort}/overlay.html`;
  const previewWin = new BrowserWindow({
    width: 460,
    height: 260,
    title: 'LunarPeak OBS Overlay Preview',
    backgroundColor: '#12151e',
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  previewWin.loadURL(targetUrl);
});

ipcMain.on('open-bt-settings', () => {
  if (process.platform === 'darwin') {
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth').catch(() => {});
  }
});

ipcMain.on('open-external-url', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    shell.openExternal(url).catch(() => {});
  }
});

ipcMain.on('focus-app-window', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  if (typeof app.focus === 'function') {
    try { app.focus({ steal: true }); } catch {}
  }
});

// ---------- Native macOS Swift CoreBluetooth Helper Bridge ----------
let bleHelperProc = null;
let bleHelperBuf = '';
let bleReqSeq = 1;
const blePending = new Map();

function resolveBleHelperPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'lunar-ble-helper'),
    path.join(APP_ROOT, 'build', 'lunar-ble-helper'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function ensureBleHelper() {
  if (bleHelperProc && !bleHelperProc.killed) return bleHelperProc;
  const binPath = resolveBleHelperPath();
  if (!binPath) {
    throw new Error('Native CoreBluetooth helper binary not found in app bundle.');
  }

  const proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  bleHelperProc = proc;
  bleHelperBuf = '';

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    bleHelperBuf += chunk;
    let idx;
    while ((idx = bleHelperBuf.indexOf('\n')) !== -1) {
      const line = bleHelperBuf.slice(0, idx).trim();
      bleHelperBuf = bleHelperBuf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.event) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('native-ble-event', msg);
        }
      } else if (msg.reqId && blePending.has(msg.reqId)) {
        const { resolve, reject, timer } = blePending.get(msg.reqId);
        clearTimeout(timer);
        blePending.delete(msg.reqId);
        if (msg.ok) resolve(msg.data);
        else reject(new Error(msg.error || 'CoreBluetooth command failed'));
      }
    }
  });

  proc.on('exit', () => {
    if (bleHelperProc === proc) bleHelperProc = null;
    for (const [id, entry] of blePending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Native CoreBluetooth helper exited unexpectedly'));
      blePending.delete(id);
    }
  });

  return proc;
}

ipcMain.handle('native-ble-cmd', (_event, payload) => {
  return new Promise((resolve, reject) => {
    let proc;
    try {
      proc = ensureBleHelper();
    } catch (err) {
      reject(err);
      return;
    }
    const reqId = `r${bleReqSeq++}`;
    const timeoutMs = payload?.cmd === 'connect' ? 20000 : 12000;
    const timer = setTimeout(() => {
      if (blePending.has(reqId)) {
        blePending.delete(reqId);
        reject(new Error(`CoreBluetooth timeout (${payload?.cmd || 'cmd'})`));
      }
    }, timeoutMs);

    blePending.set(reqId, { resolve, reject, timer });
    try {
      proc.stdin.write(JSON.stringify({ ...payload, reqId }) + '\n');
    } catch (err) {
      clearTimeout(timer);
      blePending.delete(reqId);
      reject(err);
    }
  });
});

app.whenReady().then(async () => {
  buildAppMenu();
  const port = await startStaticServer();
  createWindow(port);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(port);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (bleHelperProc) {
    try { bleHelperProc.kill(); } catch {}
    bleHelperProc = null;
  }
  if (localServer) {
    try { localServer.close(); } catch {}
    localServer = null;
  }
});
