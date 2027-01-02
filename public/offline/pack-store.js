// Shared by the online export and standalone reader. Never save full exports.
const PACK_DB = "tengo-offline-packs-v1", PACK_STORE = "packs", PACK_KEY = "current", STATE_KEY = "study-state", HARD_KEY = "hard-state", HISTORY_KEY = "session-history";
const CACHE = "tengo-offline-reader-v11";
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
async function transact(mode, operation) {
  const db = await openPackDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PACK_STORE, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error("Storage error"));
      tx.onabort = () => reject(tx.error || new Error("Storage aborted"));
      operation(tx.objectStore(PACK_STORE), value => { result = value; });
    });
  } finally { db.close(); }
}
function usePackStore(mode, operation) {
  return transact(mode, (store, done) => {
    const request = operation(store);
    request.onsuccess = () => done(request.result);
  });
}
function checkpointFor(value, count) {
  return {
    cardIndex: Number.isInteger(value?.cardIndex) && value.cardIndex >= 0 && value.cardIndex < count ? value.cardIndex : 0,
    direction: value?.direction === "reverse" ? "reverse" : "forward",
  };
}
function hardIndexesFor(value, count) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(i => Number.isInteger(i) && i >= 0 && i < count))].sort((a,b) => a-b);
}
function hardStateFor(record, revision, count) {
  return record?.revision === revision && record?.count === count ? hardIndexesFor(record.indexes, count) : [];
}
function publicPack(record) {
  if (!record) return record;
  const {format, version, items} = record;
  return {format, version, items};
}
// Store numeric progress and difficult-card indexes bound to the random pack revision.
// Search, filters and revealed answers are never persisted; replacements invalidate old readers.
export async function saveStudyPack(cards, position, hardIndexes = []) {
  if (!cards.length || cards.length > 3000) throw new Error("Không có thẻ phù hợp để lưu.");
  const pack = packForDevice(cards);
  const revision = globalThis.crypto.randomUUID();
  const count = pack.items.length;
  const checkpoint = checkpointFor(position, count);
  await transact("readwrite", store => {
    store.put({...pack, offlineRevision: revision}, PACK_KEY);
    store.put({revision, count, ...checkpoint}, STATE_KEY);
    store.put({revision, count, indexes:hardIndexesFor(hardIndexes, count)}, HARD_KEY);
  });
  return {count, revision};
}
export async function saveCards(cards) {
  return (await saveStudyPack(cards)).count;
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
  return publicPack(await usePackStore("readonly", store => store.get(PACK_KEY)));
}
export async function loadSavedStudy() {
  return transact("readwrite", (store, done) => {
    const request = store.get(PACK_KEY);
    request.onsuccess = () => {
      const record = request.result;
      if (!record) { store.delete(STATE_KEY); store.delete(HARD_KEY); done(null); return; }
      const pack = publicPack(record);
      const count = Array.isArray(pack.items) ? pack.items.length : 0;
      const revision = typeof record.offlineRevision === "string" && record.offlineRevision
        ? record.offlineRevision : globalThis.crypto.randomUUID();
      const state = store.get(STATE_KEY);
      state.onsuccess = () => {
        const valid = state.result?.revision === revision && state.result?.count === count;
        const checkpoint = checkpointFor(valid ? state.result : null, count);
        // A v6 pack has no revision; upgrade in place, preserving all cards.
        if (revision !== record.offlineRevision) store.put({...pack, offlineRevision:revision}, PACK_KEY);
        if (!valid) store.put({revision, count, ...checkpoint}, STATE_KEY);
        const hard = store.get(HARD_KEY);
        hard.onsuccess = () => {
          const hardIndexes = hardStateFor(hard.result, revision, count);
          if (hard.result?.revision !== revision || hard.result?.count !== count) {
            store.put({revision, count, indexes:hardIndexes}, HARD_KEY);
          }
          done({pack, revision, checkpoint, hardIndexes});
        };
      };
    };
  });
}
export async function saveStudyCheckpoint(revision, position, hardChanges = []) {
  return transact("readwrite", (store, done) => {
    const request = store.get(STATE_KEY);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.revision !== revision) { done(false); return; }
      store.put({revision, count:current.count, ...checkpointFor(position, current.count)}, STATE_KEY);
      // Moving through cards does not rewrite difficult marks. Explicit changes
      // merge into the latest saved list, including changes made in another window.
      if (!hardChanges.length) { done(true); return; }
      const hard = store.get(HARD_KEY);
      hard.onsuccess = () => {
        const indexes = new Set(hardStateFor(hard.result, revision, current.count));
        for (const change of hardChanges) {
          const i = change?.cardIndex;
          if (!Number.isInteger(i) || i < 0 || i >= current.count || typeof change.difficult !== "boolean") continue;
          if (change.difficult) indexes.add(i);
          else indexes.delete(i);
        }
        store.put({revision, count:current.count, indexes:[...indexes].sort((a,b)=>a-b)}, HARD_KEY);
        done(true);
      };
    };
  });
}
export async function deleteSavedPack() {
  await transact("readwrite", store => {
    store.delete(PACK_KEY);
    store.delete(STATE_KEY);
    store.delete(HARD_KEY);
  });
}
// Separate, opt-in aggregate history: no vocabulary, pack identity, search or FSRS data.
const HISTORY_LIMIT = 180;
function normalizeSession(record) {
  if (!record || typeof record.id !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(record.id) ||
      typeof record.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(record.day) ||
      !Number.isSafeInteger(record.savedAt) || record.savedAt < 0) return null;
  const {id, day, savedAt, total, seen, remembered, review} = record;
  if (![total,seen,remembered,review].every(n => Number.isInteger(n) && n >= 0 && n <= 3000) ||
      seen < 1 || seen > total || remembered + review > seen) return null;
  return {id, day, savedAt, total, seen, remembered, review};
}
function historyFor(value) {
  if (!Array.isArray(value)) return [];
  const byId = new Map();
  for (const raw of value) {
    const record = normalizeSession(raw);
    if (record && (!byId.has(record.id) || byId.get(record.id).savedAt < record.savedAt)) byId.set(record.id, record);
  }
  return [...byId.values()].sort((a,b) => b.savedAt - a.savedAt).slice(0, HISTORY_LIMIT);
}
// Calendar-day arithmetic is anchored to the caller's local date key, then uses
// UTC solely to step through date labels without DST or timezone drift.
export function summarizeStudyHistory(records, span, endDay) {
  const length = span === 30 ? 30 : 7;
  if (typeof endDay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(endDay)) throw new Error("Invalid history date");
  const anchor = new Date(endDay + "T00:00:00Z");
  if (!Number.isFinite(anchor.getTime()) || anchor.toISOString().slice(0,10) !== endDay) throw new Error("Invalid history date");
  const empty = () => ({sessions:0, seen:0, remembered:0, review:0, unrated:0});
  const days = Array.from({length}, (_, i) => {
    const date = new Date(anchor.getTime());
    date.setUTCDate(date.getUTCDate() - (length - 1 - i));
    return {day:date.toISOString().slice(0,10), ...empty()};
  });
  const byDay = new Map(days.map(day => [day.day, day]));
  for (const row of historyFor(records)) {
    const day = byDay.get(row.day);
    if (!day) continue;
    day.sessions++;
    day.seen += row.seen;
    day.remembered += row.remembered;
    day.review += row.review;
    day.unrated += row.seen - row.remembered - row.review;
  }
  const totals = empty();
  for (const day of days) for (const key of Object.keys(totals)) totals[key] += day[key];
  const rated = totals.remembered + totals.review;
  return {days, totals, rememberedRate:rated ? Math.round(100 * totals.remembered / rated) : null};
}
export async function listStudyHistory() {
  return historyFor(await usePackStore("readonly", store => store.get(HISTORY_KEY)));
}
export async function saveStudySession(summary) {
  const session = normalizeSession({...summary, savedAt:Date.now()});
  if (!session) throw new Error("Kết quả phiên không hợp lệ.");
  return transact("readwrite", (store, done) => {
    const request = store.get(HISTORY_KEY);
    request.onsuccess = () => {
      const next = historyFor([session, ...historyFor(request.result).filter(row => row.id !== session.id)]);
      store.put(next, HISTORY_KEY);
      done(next);
    };
  });
}
export async function clearStudyHistory() {
  await usePackStore("readwrite", store => store.delete(HISTORY_KEY));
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
