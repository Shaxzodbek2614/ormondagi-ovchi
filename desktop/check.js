'use strict';

/* Dasturni o'zi tekshiradi: OVCHI_CHECK=<papka> bilan ishga tushsa, o'yin yuklanishini,
   kutubxonalar internetsiz kelishini va xona havolasini tekshirib, skrinshot olib yopiladi.
   OVCHI_OFFLINE=1 bo'lsa internet so'rovlari to'sib qo'yiladi. */

const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = async function check(win) {
  const outDir = path.resolve(process.env.OVCHI_CHECK);
  const offline = process.env.OVCHI_OFFLINE === '1';
  fs.mkdirSync(outDir, { recursive: true });
  const report = { offline, errors: [], external: [] };

  win.webContents.on('console-message', (event, ...legacy) => {
    const level = event.level ?? legacy[0], message = event.message ?? legacy[1];
    if (level === 'error' || level === 3) report.errors.push(message);
  });
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, done) => {
    report.external.push(details.url);
    done({ cancel: offline });
  });

  const run = (code) => win.webContents.executeJavaScript(code);
  const ready = async () => {
    for (let i = 0; i < 60; i++) {
      if (await run("typeof animals !== 'undefined' && animals.length > 0").catch(() => false)) return true;
      await wait(500);
    }
    return false;
  };
  const shot = async (name) => fs.writeFileSync(path.join(outDir, name), (await win.webContents.capturePage()).toPNG());

  try {
    report.loaded = await ready();
    await wait(1500);
    report.page = await run(`({ title: document.title, three: THREE.REVISION, animals: animals.length,
      desktop: !!window.desktop, origin: location.origin, lang: i18n.lang, system: navigator.language,
      missing: [...i18n.missing] })`);
    await shot('menu.png');

    if (!offline && report.loaded) {
      // Xost bo'lib xona ochamiz: kutubxonalar dastur ichidan yuklanishi va havola saytga olib borishi kerak
      await run('createRoom()');
      await wait(1000);
      report.roomLoaded = await ready();
      fs.writeFileSync(path.join(outDir, 'room.txt'), await run('roomCode'));
      await wait(Number(process.env.OVCHI_ROOM_WAIT ?? 8000)); // PeerJS va server yo'li ulanadi, do'st kirishi mumkin
      report.room = await run(`({ peer: typeof Peer, mqtt: typeof mqtt, host: network.isHost, code: roomCode,
        link: ui.lobbyLink.value, status: ui.lobbyStatus.textContent, players: [...network.roster.values()].map((m) => m.name) })`);
      await shot('room.png');
    }
  } catch (error) {
    report.failure = String(error?.stack ?? error);
  }

  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`OVCHI_CHECK ${JSON.stringify(report)}`);
  app.exit(report.loaded && !report.failure ? 0 : 1);
};
