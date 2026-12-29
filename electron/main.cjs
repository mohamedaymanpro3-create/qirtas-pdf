const { app, BrowserWindow, shell } = require('electron');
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

function extractPdfPathFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 1; i < argv.length; i++) {
    const arg = String(argv[i] || '').replace(/^"+|"+$/g, '');
    if (!arg || arg.startsWith('--')) continue;
    if (arg.toLowerCase().endsWith('.pdf') && fs.existsSync(arg)) {
      return arg;
    }
  }
  return null;
}

function notifyRendererOfIncomingPdf() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    mainWindow.webContents
      .executeJavaScript('window.__qirtasOpenIncomingPdf && window.__qirtasOpenIncomingPdf();')
      .catch(() => {});
  }
}

function setIncomingPdfPath(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    pendingPdfPath = filePath;
    notifyRendererOfIncomingPdf();
  }
}

function startLocalServer(distDir) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let pathname = decodeURIComponent(reqUrl.pathname);

        // API لفتح ملفات PDF القادمة من النظام (Windows Open With / Default PDF Reader)
        if (pathname === '/__incoming_pdf/meta') {
          if (pendingPdfPath && fs.existsSync(pendingPdfPath)) {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ hasFile: true, name: path.basename(pendingPdfPath) }));
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ hasFile: false }));
          }
          return;
        }

        if (pathname === '/__incoming_pdf/data') {
          if (pendingPdfPath && fs.existsSync(pendingPdfPath)) {
            const target = pendingPdfPath;
            pendingPdfPath = null;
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
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('dom-ready', () => {
    mainWindow.webContents.executeJavaScript('window.QirtasDesktop = true;').catch(() => {});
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

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingPdfPath = extractPdfPathFromArgv(process.argv);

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
    if (filePath && filePath.toLowerCase().endsWith('.pdf')) {
      setIncomingPdfPath(filePath);
    }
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
