'use strict';

/* Kompyuter dasturi: o'yin sahifasini o'z oynasida ochadi.
   Fayllar app://game/ manzilidan beriladi: shunda modul skriptlari va localStorage
   oddiy saytdagidek ishlaydi, internet faqat birga o'ynash uchun kerak. */

const { app, BrowserWindow, Menu, protocol, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = path.join(__dirname, 'app');
const START_URL = 'app://game/index.html';
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
};

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

/** app://game/... so'rovini app/ papkasidagi faylga aylantiradi. Papkadan tashqariga chiqib bo'lmaydi. */
async function serveFile(request) {
  const relative = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(ROOT, relative));
  if (!file.startsWith(ROOT + path.sep)) return new Response('Topilmadi', { status: 404 });
  try {
    const body = await fs.readFile(file);
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    return new Response(body, { headers: { 'content-type': type } });
  } catch {
    return new Response('Topilmadi', { status: 404 });
  }
}

function setMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null); // Windows va Linux'da menyu qatori kerak emas
    return;
  }
  // macOS'da menyusiz Cmd+Q, nusxa olish va qo'yish ishlamaydi
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'Ko‘rinish', submenu: [{ role: 'togglefullscreen', label: 'To‘liq ekran' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
    { role: 'windowMenu' },
  ]));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0d1510',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required', // o'yin ovozi birinchi bosishni kutmaydi
      backgroundThrottling: false, // xost oynani yig'ib qo'ysa ham o'yin to'xtamaydi
    },
  });

  // Tashqi havolalar oddiy brauzerda ochiladi, o'yin oynasi o'yindan boshqa sahifaga o'tmaydi
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://game/')) event.preventDefault();
  });
  // F11 hamma tizimda to'liq ekranni yoqadi va o'chiradi
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => win.show());
  win.loadURL(START_URL);
  return win;
}

app.whenReady().then(() => {
  protocol.handle('app', serveFile);
  setMenu();
  const win = createWindow();
  if (process.env.OVCHI_CHECK) require('./check')(win);
});

app.on('window-all-closed', () => app.quit());
