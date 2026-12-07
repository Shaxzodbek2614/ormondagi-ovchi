'use strict';

// O'yin sahifasiga dastur ichida ishlayotganini bildiradi.
// Xona havolasi saytga olib boradi: do'st brauzerdan ham, dasturdan ham kira oladi.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  shareUrl: 'https://shaxzodbek2614.github.io/ormondagi-ovchi/',
});
