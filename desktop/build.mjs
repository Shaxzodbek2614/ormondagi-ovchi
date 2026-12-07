/* O'yin fayllarini desktop/app/ papkasiga yig'adi va internetdan yuklanadigan kutubxonalarni
   (Three.js, PeerJS, MQTT) dastur ichiga qo'yadi. Saytdagi asl fayllar o'zgarmaydi.
   Ishga tushirish: npm run start yoki npm run package:mac */

import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const game = path.resolve(here, '..');
const out = path.join(here, 'app');
const modules = path.join(here, 'node_modules');

/** Matnda aniq bir joyni almashtiradi. Topilmasa yig'ish to'xtaydi: jim xato bo'lmasin. */
function swap(text, from, to, file) {
  if (!text.includes(from)) throw new Error(`${file}: "${from}" topilmadi`);
  return text.split(from).join(to);
}

/** CDN'dagi versiya o'rnatilgan paket versiyasiga mos kelishini tekshiradi. */
async function sameVersion(text, name, file) {
  const wanted = text.match(new RegExp(`${name}@([\\d.]+)`))?.[1];
  const installed = JSON.parse(await readFile(path.join(modules, name, 'package.json'), 'utf8')).version;
  if (wanted !== installed) {
    throw new Error(`${file} ${name}@${wanted} ishlatadi, o'rnatilgani ${installed}: desktop/package.json'ni yangilang`);
  }
  return wanted;
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(game, 'index.html'), path.join(out, 'index.html'));
await cp(path.join(game, 'css'), path.join(out, 'css'), { recursive: true });
await cp(path.join(game, 'js'), path.join(out, 'js'), { recursive: true });

const vendor = path.join(out, 'vendor');
await mkdir(path.join(vendor, 'three', 'addons', 'utils'), { recursive: true });
const copy = (from, to) => cp(path.join(modules, from), path.join(vendor, to));
await copy('three/build/three.module.js', 'three/three.module.js');
await copy('three/examples/jsm/utils/BufferGeometryUtils.js', 'three/addons/utils/BufferGeometryUtils.js');
await copy('three/LICENSE', 'three/LICENSE');
await copy('peerjs/dist/peerjs.min.js', 'peerjs.min.js');
await copy('mqtt/dist/mqtt.min.js', 'mqtt.min.js');

const edit = async (file, change) => {
  const target = path.join(out, file);
  await writeFile(target, await change(await readFile(target, 'utf8')));
};

await edit('index.html', async (text) => {
  const three = await sameVersion(text, 'three', 'index.html');
  text = swap(text, `https://cdn.jsdelivr.net/npm/three@${three}/build/three.module.js`, './vendor/three/three.module.js', 'index.html');
  return swap(text, `https://cdn.jsdelivr.net/npm/three@${three}/examples/jsm/`, './vendor/three/addons/', 'index.html');
});
await edit('js/network.js', async (text) => {
  const peerjs = await sameVersion(text, 'peerjs', 'network.js');
  return swap(text, `https://cdn.jsdelivr.net/npm/peerjs@${peerjs}/dist/peerjs.min.js`, 'vendor/peerjs.min.js', 'network.js');
});
await edit('js/relay.js', async (text) => {
  const mqtt = await sameVersion(text, 'mqtt', 'relay.js');
  return swap(text, `https://cdn.jsdelivr.net/npm/mqtt@${mqtt}/dist/mqtt.min.js`, 'vendor/mqtt.min.js', 'relay.js');
});

console.log(`O'yin fayllari yig'ildi: ${path.relative(process.cwd(), out) || out}`);
