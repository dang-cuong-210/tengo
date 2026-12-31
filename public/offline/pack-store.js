// Shared by the online export and standalone reader. Never save full exports.
const PACK_DB = "tengo-offline-packs-v1", PACK_STORE = "packs", PACK_KEY = "current";
const CACHE = "tengo-offline-reader-v6";
const ASSETS = ["/offline/index.html", "/offline/style.css", "/offline/study.js", "/offline/pack-store.js", "/offline/manifest.webmanifest", "/tengo-apple-touch.png", "/tengo-icon-192.png", "/tengo-icon-512.png"];

const str = value => typeof value === "string" ? value.trim() : "";
export function searchKey(value) {
  return value.normalize("NFKC").toLowerCase().normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/đ/g, "d").normalize("NFC").trim().replace(/\s+/g, " ");
}
export function readCards(value) {
  if (!value || value.format !== "tengo-knowledge-export" || value.version !== 1 ||
      !Array.isArray(value.items) || value.items.length > 3000) throw new Error("Hãy chọn bản sao thư viện JSON Tengo v1 (tối đa 3.000 mục).");
  const allowed = new Set(["vocabulary", "grammar", "kanji", "hanzi", "phrase"]);
  return value.items.flatMap(item => {
    if (!item || !allowed.has(item.kind)) return [];
    const a = item.attributes && typeof item.attributes === "object" ? item.attributes : {};
    const title = str(item.title);
    const meaning = str(item.meaning) || (item.kind === "grammar" ? str(a.explanation) : "");
    if (!title || title.length > 300 || !meaning || meaning.length > 10000) return [];
    const kana = [...(Array.isArray(a.onyomi) ? a.onyomi : []), ...(Array.isArray(a.kunyomi) ? a.kunyomi : [])].map(str).filter(Boolean);
    const reading = (str(a.reading) || str(a.pinyin) || kana.join(" · ")).slice(0, 2000);
    const terms = [title, meaning, reading].map(searchKey);
    return [{kind: item.kind, title, meaning, reading, terms}];
  });
}
function packForDevice(cards) {
  return {
    format: "tengo-knowledge-export", version: 1,
    items: cards.map(({kind, title, meaning, reading}) => ({kind, title, meaning, attributes: {reading}})),
  };
}
function openPackDb() {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(PACK_DB, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(PACK_STORE)) request.result.createObjectStore(PACK_STORE);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error("Storage blocked")); };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
async function usePackStore(mode, operation) {
  const db = await openPackDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PACK_STORE, mode);
      const request = operation(tx.objectStore(PACK_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || request.error);
      tx.onabort = () => reject(tx.error || new Error("Storage aborted"));
    });
  } finally { db.close(); }
}

export async function saveCards(cards) {
  if (!cards.length || cards.length > 3000) throw new Error("Không có thẻ phù hợp để lưu.");
  const pack = packForDevice(cards);
  await usePackStore("readwrite", store => store.put(pack, PACK_KEY));
  return pack.items.length;
}
export async function savePreparedPack(text) {
  if (typeof text !== "string" || new globalThis.TextEncoder().encode(text).byteLength > 10 * 1024 * 1024) {
    throw new Error("Tệp vượt quá 10 MB.");
  }
  return saveCards(readCards(JSON.parse(text)));
}
export async function hasSavedPack() {
  return (await usePackStore("readonly", store => store.count(PACK_KEY))) > 0;
}
export async function loadSavedPack() {
  return usePackStore("readonly", store => store.get(PACK_KEY));
}
export async function deleteSavedPack() {
  await usePackStore("readwrite", store => store.delete(PACK_KEY));
}
export async function cacheReady() {
  if (!globalThis.navigator?.serviceWorker || !globalThis.caches) return false;
  const registration = await globalThis.navigator.serviceWorker.getRegistration("/offline/index.html");
  if (registration?.active?.state !== "activated" || !registration.scope.endsWith("/offline/") ||
      registration.installing || registration.waiting || !await globalThis.caches.has(CACHE)) return false;
  const cache = await globalThis.caches.open(CACHE);
  return (await Promise.all(ASSETS.map(path => cache.match(path)))).every(Boolean);
}
export async function prepareReader() {
  if (!globalThis.navigator?.serviceWorker || !globalThis.caches) throw new Error("Offline unavailable");
  let timeout;
  const deadline = Date.now() + 16000;
  try {
    await Promise.race([
      (async () => {
        if (await cacheReady()) return;
        const registration = await globalThis.navigator.serviceWorker.register("/offline/worker.js", {scope:"/offline/"});
        if (!registration.installing && !registration.waiting && !await cacheReady()) await registration.update();
        while (Date.now() < deadline) {
          if (await cacheReady()) return;
          await new Promise(resolve => globalThis.setTimeout(resolve, 200));
        }
        throw new Error("Offline cache not ready");
      })(),
      new Promise((_, reject) => { timeout = globalThis.setTimeout(() => reject(new Error("Offline timeout")), 16000); }),
    ]);
  } finally { globalThis.clearTimeout(timeout); }
}
