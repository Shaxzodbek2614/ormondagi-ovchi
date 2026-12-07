'use strict';

/* ==========================================================================
   TARJIMA
   O'yin kodi matnni o'zbekcha yozadi. Bu qatlam ekranga chiqqan matnni tanlangan
   tildagi jadvaldan (masalan, lang-en.js dagi LANG_EN) almashtiradi:
   - sahifadagi matnlar MutationObserver orqali avtomatik tarjima qilinadi;
   - canvas'ga chiziladigan matn uchun t(text) chaqiriladi.
   Jadvalda {} o'zgaruvchi qism: 'Xost tanladi: {}' -> 'Host picked: {}'.
   Tarjimada {0}, {1} bilan tartibni almashtirish mumkin, qiymat funksiya ham bo'lishi mumkin.
   Tarjima qilinmasligi kerak bo'lgan joyga translate="no" qo'ying.
   ========================================================================== */

const LANGUAGES = { uz: 'O‘zbekcha', en: 'English' };
const LANGUAGE_TABLES = { en: typeof LANG_EN === 'undefined' ? {} : LANG_EN };
const TRANSLATED_ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'];
const APOSTROPHES = /[‘’ʻʼ'`]/g;

const i18n = {
  lang: 'uz',
  exact: new Map(),
  patterns: [],
  cache: new Map(),
  missing: new Set(), // jadvalda topilmagan matnlar: sinovda shu ro'yxat tekshiriladi
  observer: null,
  title: document.title,
};

/** Tutuq belgilari har xil yozilsa ham bir xil topilsin: O‘rdak, O'rdak, Oʻrdak. */
const lookupKey = (text) => text.replace(APOSTROPHES, "'").replace(/\s+/g, ' ').trim();
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function compileLanguage(lang) {
  i18n.exact.clear();
  i18n.cache.clear();
  i18n.patterns = [];
  for (const [source, target] of Object.entries(LANGUAGE_TABLES[lang] ?? {})) {
    if (!source.includes('{}')) {
      i18n.exact.set(lookupKey(source), target);
      continue;
    }
    const body = source.replace(/\s+/g, ' ').trim().split('{}').map((part) => escapeRegExp(part).replace(APOSTROPHES, "[‘’ʻʼ'`]")).join('(.+?)');
    i18n.patterns.push({ regex: new RegExp(`^${body}$`), target, weight: source.replace(/\{\}/g, '').length });
  }
  // Uzunroq, aniqroq shablon birinchi tekshiriladi: '{} sizni yengdi' '{} {}'dan oldin
  i18n.patterns.sort((a, b) => b.weight - a.weight);
}

/** Tarjimadagi {} yoki {0} o'rniga topilgan qismlarni qo'yadi. */
function fillTemplate(target, values) {
  if (typeof target === 'function') return target(...values);
  let next = 0;
  return target.replace(/\{(\d*)\}/g, (_, index) => values[index === '' ? next++ : Number(index)] ?? '');
}

/** Bitta jumlani jadvaldan qidiradi. Topilmasa null. */
function lookup(text, depth = 0) {
  const key = lookupKey(text);
  if (!key) return null;
  const found = i18n.exact.get(key);
  if (found !== undefined) return found;

  // Kichik harf bilan boshlangan nom (masalan, "yarador bug‘u"): bosh harf bilan qidirib, kichik qilib qaytaramiz
  const first = key[0];
  if (first !== first.toUpperCase()) {
    const upper = i18n.exact.get(first.toUpperCase() + key.slice(1));
    if (typeof upper === 'string') return upper[0].toLowerCase() + upper.slice(1);
  }

  if (depth > 2) return null;
  const plain = text.replace(/\s+/g, ' ').trim(); // ismlardagi tutuq belgisi o'zgarmasin
  for (const pattern of i18n.patterns) {
    const match = plain.match(pattern.regex);
    if (!match) continue;
    // O'zgaruvchi qismlar ham tarjima qilinadi: hayvon nomi, missiya nomi. Ism va son o'zgarmaydi.
    const values = match.slice(1).map((value) => translateText(value, depth + 1, false));
    return fillTemplate(pattern.target, values);
  }
  return null;
}

/** Matnni tarjima qiladi. Boshidagi va oxiridagi bo'sh joy saqlanadi. */
function translateText(text, depth = 0, record = true) {
  const body = text.trim();
  if (!/[A-Za-z‘’ʻ]{2}/.test(body)) return text;
  const lead = text.slice(0, text.indexOf(body[0]));
  const trail = text.slice(lead.length + body.length);

  let result = lookup(body, depth);
  if (result === null) {
    // " · " yoki yangi qator bilan ulangan matn bo'laklab tarjima qilinadi
    const glue = ['\n', ' · '].find((mark) => body.includes(mark));
    if (glue) result = body.split(glue).map((part) => translateText(part, depth, record)).join(glue);
  }
  if (result === null) {
    if (record && /[a-z‘’ʻ']{3}/i.test(body) && !/^https?:/.test(body)) i18n.missing.add(body);
    return text;
  }
  return lead + result + trail;
}

/** Hozirgi tilga tarjima. Canvas'ga chiziladigan matn uchun ishlating. */
function t(text) {
  if (i18n.lang === 'uz' || typeof text !== 'string') return text;
  let result = i18n.cache.get(text);
  if (result === undefined) {
    result = translateText(text);
    if (i18n.cache.size > 4000) i18n.cache.clear();
    i18n.cache.set(text, result);
  }
  return result;
}

/* --------------------------------------------------------------------------
   Sahifadagi matn
   Har bir matn tuguni o'zining o'zbekcha asli (__src) va ekranda turgan matnini (__shown)
   eslab qoladi: til almashtirilganda aslidan qayta tarjima qilinadi.
   -------------------------------------------------------------------------- */

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT']);

function isTranslatable(element) {
  return element && !SKIPPED_TAGS.has(element.tagName) && !element.closest('[translate="no"]');
}

/** Tugundagi asl o'zbekcha matn: kod yangi matn yozgan bo'lsa, o'shani oladi. */
function sourceText(node) {
  return node.__src !== undefined && node.data === node.__shown ? node.__src : node.data;
}

function renderTextNode(node) {
  if (!isTranslatable(node.parentElement)) return;
  const source = sourceText(node);
  const shown = t(source);
  node.__src = source;
  node.__shown = shown;
  if (node.data !== shown) node.data = shown;
}

function renderAttribute(element, name) {
  // Kiritish maydonining matni tarjima qilinmaydi, lekin uning izohi (placeholder) qilinadi
  if (!element.hasAttribute(name) || element.closest('[translate="no"]')) return;
  const sources = element.__attrSrc ?? (element.__attrSrc = {});
  const shownAll = element.__attrShown ?? (element.__attrShown = {});
  const value = element.getAttribute(name);
  const source = sources[name] !== undefined && value === shownAll[name] ? sources[name] : value;
  const shown = t(source);
  sources[name] = source;
  shownAll[name] = shown;
  if (value !== shown) element.setAttribute(name, shown);
}

function renderTree(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    renderTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) renderTextNode(node);
  for (const name of TRANSLATED_ATTRIBUTES) {
    if (root.hasAttribute(name)) renderAttribute(root, name);
    for (const element of root.querySelectorAll(`[${name}]`)) renderAttribute(element, name);
  }
}

function watchPage(on) {
  if (!on) {
    i18n.observer?.disconnect();
    i18n.observer = null;
    return;
  }
  if (i18n.observer) return;
  i18n.observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') renderTextNode(record.target);
      else if (record.type === 'attributes') renderAttribute(record.target, record.attributeName);
      else record.addedNodes.forEach(renderTree);
    }
  });
  i18n.observer.observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: TRANSLATED_ATTRIBUTES,
  });
}

/** Tilni almashtiradi: sahifani qayta yuklamasdan hamma matn yangilanadi. */
function setLanguage(lang) {
  i18n.lang = LANGUAGES[lang] ? lang : 'uz';
  compileLanguage(i18n.lang);
  document.documentElement.lang = i18n.lang;
  document.title = t(i18n.title);
  renderTree(document.body);
  watchPage(i18n.lang !== 'uz');
}

/**
 * Matn o'zgargandagina yozadi. textContent bilan solishtirish tarjimada ishlamaydi:
 * ekranda inglizcha turgani uchun har kadrda qayta yozilib qoladi.
 */
function setText(element, text) {
  const node = element.firstChild;
  const current = node && node.nodeType === Node.TEXT_NODE && !node.nextSibling ? sourceText(node) : element.textContent;
  if (current !== text) element.textContent = text;
}

setLanguage(profile.settings.language);
