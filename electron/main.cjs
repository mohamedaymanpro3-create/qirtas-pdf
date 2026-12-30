const electron = require('electron');
const { app, BrowserWindow, shell, ipcMain, session, desktopCapturer } = electron;
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

let server = null;
let mainWindow = null;
let pendingPdfPath = null;
let preferredCaptureSourceId = null;

/**
 * استخراج مسار ملف PDF من وسائط التشغيل (process.argv / commandLine)
 * يدعم المسارات والأسماء العربية والمسافات وعناوين file://
 */
function normalizeIncomingArg(rawArg) {
  let s = String(rawArg || '').trim().replace(/^["']+|["']+$/g, '');
  if (!s || s.startsWith('--')) return null;

  if (s.toLowerCase().startsWith('file://')) {
    try {
      const u = new URL(s);
      s = decodeURIComponent(u.pathname);
      if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(s)) {
        s = s.slice(1);
      }
    } catch {
      return null;
    }
  }

  try {
    const resolved = path.resolve(s);
    if (!fs.existsSync(resolved)) return null;
    const st = fs.statSync(resolved);
    if (!st.isFile()) return null;
    if (resolved.toLowerCase().endsWith('.pdf')) return resolved;

    // فحص التوقيع السحري %PDF- للملفات بدون امتداد
    const fd = fs.openSync(resolved, 'r');
    try {
      const buf = Buffer.alloc(5);
      fs.readSync(fd, buf, 0, 5, 0);
      if (buf.toString('ascii') === '%PDF-') return resolved;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  return null;
}

function extractPdfPathFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 1; i < argv.length; i++) {
    const found = normalizeIncomingArg(argv[i]);
    if (found) return found;
  }
  return null;
}

function notifyRendererOfIncomingPdf() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  if (pendingPdfPath && fs.existsSync(pendingPdfPath)) {
    try {
      mainWindow.webContents.send('qirtas:open-pdf', {
        name: path.basename(pendingPdfPath),
        path: pendingPdfPath,
      });
    } catch {
      // ignore
    }
    mainWindow.webContents
      .executeJavaScript('window.__qirtasOpenIncomingPdf && window.__qirtasOpenIncomingPdf();')
      .catch(() => {});
  }
}

function setIncomingPdfPath(filePath) {
  const normalized = normalizeIncomingArg(filePath);
  if (normalized) {
    pendingPdfPath = normalized;
    notifyRendererOfIncomingPdf();
  }
}

function startLocalServer(distDir, stateAccessor) {
  const getPending = stateAccessor ? stateAccessor.getPending : () => pendingPdfPath;
  const clearPending = stateAccessor ? stateAccessor.clearPending : () => { pendingPdfPath = null; };

  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let pathname = decodeURIComponent(reqUrl.pathname);

        // API لفتح ملفات PDF القادمة من النظام (Windows Explorer / Open With / Default PDF Reader)
        if (pathname === '/__incoming_pdf/meta') {
          const target = getPending();
          if (target && fs.existsSync(target)) {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ hasFile: true, name: path.basename(target), path: target }));
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ hasFile: false }));
          }
          return;
        }

        if (pathname === '/__incoming_pdf/data') {
          const target = getPending();
          if (target && fs.existsSync(target)) {
            clearPending();
            const buf = fs.readFileSync(target);
            res.writeHead(200, {
              'Content-Type': 'application/pdf',
              'Content-Length': buf.length,
              'Cache-Control': 'no-store',
            });
            res.end(buf);
          } else {
            res.writeHead(404);
            res.end('No incoming PDF');
          }
          return;
        }

        if (pathname === '/') pathname = '/index.html';

        const safePath = path.normalize(path.join(distDir, pathname));
        if (!safePath.startsWith(distDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let filePath = safePath;
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          if (path.extname(pathname)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          filePath = path.join(distDir, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': pathname === '/index.html' ? 'no-cache' : 'public, max-age=86400',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
    });

    const ports = [47386, 47387, 47388, 47389, 47390, 0];
    let idx = 0;
    const tryListen = () => {
      const p = ports[idx++];
      srv.once('error', (err) => {
        if (idx < ports.length && err && err.code === 'EADDRINUSE') {
          tryListen();
        } else {
          reject(err);
        }
      });
      srv.listen(p, '127.0.0.1', () => {
        const addr = srv.address();
        resolve({ server: srv, port: addr.port });
      });
    };
    tryListen();
  });
}

async function createWindow() {
  if (session && session.defaultSession) {
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = new Set([
        'media',
        'display-capture',
        'mediaKeySystem',
        'fullscreen',
        'clipboard-read',
        'clipboard-sanitized-write',
      ]);
      callback(allowed.has(permission));
    });
    if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function' && desktopCapturer) {
      session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ['window', 'screen'] });
          const picked =
            (preferredCaptureSourceId && sources.find((s) => s.id === preferredCaptureSourceId)) ||
            sources.find((s) => s.name && s.name.includes('قِرْطَاس')) ||
            sources.find((s) => s.id.startsWith('screen:')) ||
            sources[0];
          if (picked) {
            callback({ video: picked, audio: 'loopback' });
          } else {
            callback({});
          }
        } catch {
          callback({});
        }
      });
    }
  }

  const distDir = path.join(__dirname, '..', 'dist');
  const started = await startLocalServer(distDir);
  server = started.server;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 540,
    title: 'قِرْطَاس — قارئ ومنظّم PDF العربي',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#ECEAE3',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingPdfPath && fs.existsSync(pendingPdfPath)) {
      notifyRendererOfIncomingPdf();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`http://127.0.0.1:${started.port}`)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${started.port}/index.html`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

if (app && typeof app.requestSingleInstanceLock === 'function') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    pendingPdfPath = extractPdfPathFromArgv(process.argv);

    if (ipcMain && typeof ipcMain.handle === 'function') {
      ipcMain.handle('qirtas:read-incoming-pdf', () => {
        if (pendingPdfPath && fs.existsSync(pendingPdfPath)) {
          const target = pendingPdfPath;
          pendingPdfPath = null;
          const buf = fs.readFileSync(target);
          return {
            hasFile: true,
            name: path.basename(target),
            path: target,
            bytes: new Uint8Array(buf),
          };
        }
        return { hasFile: false };
      });

      const getRecordingsDir = () => {
        let base;
        try {
          base = app.getPath('videos');
        } catch {
          base = app.getPath('documents');
        }
        const dir = path.join(base, 'قِرْطَاس - التسجيلات');
        fs.mkdirSync(dir, { recursive: true });
        return dir;
      };

      ipcMain.handle('qirtas:get-capture-sources', async () => {
        if (!desktopCapturer) return [];
        const sources = await desktopCapturer.getSources({
          types: ['window', 'screen'],
          thumbnailSize: { width: 200, height: 112 },
        });
        return sources.map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.id.startsWith('screen:') ? 'screen' : 'window',
        }));
      });

      ipcMain.handle('qirtas:set-capture-source', (_e, sourceId) => {
        preferredCaptureSourceId = sourceId || null;
        return true;
      });

      ipcMain.handle('qirtas:get-recordings-dir', () => getRecordingsDir());

      ipcMain.handle('qirtas:save-recording', (_e, payload) => {
        const dir = getRecordingsDir();
        const safeName = String((payload && payload.name) || `qirtas-${Date.now()}.webm`).replace(/[<>:"/\\|?*]/g, '-');
        const filePath = path.join(dir, safeName);
        const bytes = payload && payload.bytes ? Buffer.from(payload.bytes) : Buffer.alloc(0);
        fs.writeFileSync(filePath, bytes);
        return { ok: true, filePath, dirPath: dir };
      });

      ipcMain.handle('qirtas:open-recordings-folder', (_e, filePath) => {
        const dir = getRecordingsDir();
        if (filePath && fs.existsSync(filePath)) {
          shell.showItemInFolder(filePath);
        } else {
          shell.openPath(dir);
        }
        return true;
      });
    }

    app.on('second-instance', (_event, commandLine) => {
      const incoming = extractPdfPathFromArgv(commandLine);
      if (incoming) {
        setIncomingPdfPath(incoming);
      } else if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });

    app.on('open-file', (event, filePath) => {
      event.preventDefault();
      setIncomingPdfPath(filePath);
    });

    app.whenReady().then(createWindow);
  }

  app.on('window-all-closed', () => {
    if (server) {
      try { server.close(); } catch { /* ignore */ }
      server = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

module.exports = {
  extractPdfPathFromArgv,
  normalizeIncomingArg,
  startLocalServer,
};
