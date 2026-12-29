const $ = id => document.getElementById(id);
const CACHE = "tengo-offline-reader-v2";
const ASSETS = ["/offline/index.html", "/offline/style.css", "/offline/study.js"];
let allCards = [], cards = [], index = 0, readToken = 0, revealed = false, gesture = null;

async function cacheReady() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active || !registration.scope.endsWith("/offline/")) return false;
  const cache = await caches.open(CACHE);
  return (await Promise.all(ASSETS.map(path => cache.match(path)))).every(Boolean);
}
function showReady(ready) {
  $("offline-status").textContent = ready ? "Trang ngoại tuyến đã sẵn sàng. Hãy lưu đường dẫn này." : "Chuẩn bị khi có mạng, rồi lưu đường dẫn này để mở lại.";
  $("prepare").textContent = ready ? "Chuẩn bị lại trang ngoại tuyến" : "Chuẩn bị trang ngoại tuyến";
}
async function inspectCache() {
  if (!("serviceWorker" in navigator) || !("caches" in globalThis)) {
    $("prepare").disabled = true;
    $("offline-status").textContent = "Trình duyệt này chưa hỗ trợ lưu trang ngoại tuyến.";
    return;
  }
  try { showReady(await cacheReady()); } catch { showReady(false); }
}
$("prepare").addEventListener("click", async () => {
  $("prepare").disabled = true;
  $("offline-status").textContent = "Đang chuẩn bị trang ngoại tuyến…";
  let timeout;
  try {
    await navigator.serviceWorker.register("/offline/worker.js", {scope: "/offline/"});
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("timeout")), 15000); }),
    ]);
    if (!await cacheReady()) throw new Error("cache not ready");
    showReady(true);
  } catch {
    $("offline-status").textContent = "Chưa thể chuẩn bị. Hãy kết nối mạng và thử lại.";
  } finally {
    clearTimeout(timeout);
    $("prepare").disabled = false;
  }
});

const str = value => typeof value === "string" ? value.trim() : "";
function searchKey(value) {
  return value.normalize("NFKC").toLowerCase().normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/đ/g, "d").normalize("NFC").trim().replace(/\s+/g, " ");
}
function readCards(value) {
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
function render() {
  const card = cards[index];
  const reverse = $("direction").value === "reverse";
  $("filters").hidden = !allCards.length;
  $("clear").hidden = !allCards.length;
  $("filter-status").textContent = allCards.length ? cards.length + " / " + allCards.length + " thẻ" +
    (cards.length ? "" : " · Không có thẻ khớp") : "";
  $("reader").hidden = !card;
  $("card").dataset.direction = reverse ? "reverse" : "forward";
  $("position").textContent = card ? (index + 1) + " / " + cards.length : "";
  $("title").textContent = card ? (reverse ? card.meaning : card.title) : "";
  $("reading").textContent = card?.reading ?? "";
  $("meaning").textContent = card ? (reverse ? card.title : card.meaning) : "";
  $("answer").hidden = !revealed;
  $("reveal").textContent = revealed ? "Ẩn đáp án" : "Hiện đáp án";
  $("reveal").setAttribute("aria-expanded", String(revealed));
  $("prev").disabled = index <= 0;
  $("next").disabled = index >= cards.length - 1;
}
function move(step) {
  const next = index + step;
  if (next < 0 || next >= cards.length) return;
  index = next;
  revealed = false;
  render();
}
function applyFilters() {
  const previous = cards[index];
  const kind = $("kind").value;
  const term = searchKey($("search").value);
  cards = allCards.filter(card => (kind === "all" || card.kind === kind) &&
    (!term || card.terms.some(value => value.includes(term))));
  index = Math.max(0, cards.indexOf(previous));
  revealed = false;
  render();
}
function resetFilters() {
  $("search").value = "";
  $("kind").value = "all";
  $("direction").value = "forward";
}
function clearPack() {
  readToken++;
  allCards = [];
  cards = [];
  resetFilters();
  index = 0;
  revealed = false;
  $("pack").value = "";
  $("file-status").textContent = "Chọn bản sao thư viện JSON để bắt đầu.";
  $("error").hidden = true;
  $("error").textContent = "";
  render();
}
$("pack").addEventListener("change", async event => {
  const token = ++readToken;
  const file = event.target.files[0];
  if (!file) { clearPack(); return; }
  allCards = []; cards = []; resetFilters(); index = 0; revealed = false; render();
  $("error").hidden = true;
  $("file-status").textContent = "Đang đọc tệp…";
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("Tệp vượt quá 10 MB.");
    const text = await file.text();
    if (token !== readToken) return;
    const next = readCards(JSON.parse(text));
    if (!next.length) throw new Error("Không tìm thấy mục có từ và nghĩa/giải thích để ôn.");
    allCards = next;
    $("file-status").textContent = allCards.length + " thẻ đã sẵn sàng.";
    applyFilters();
  } catch (error) {
    if (token !== readToken) return;
    $("error").textContent = error instanceof SyntaxError ? "Tệp JSON không hợp lệ." : String(error?.message || "Không đọc được tệp.");
    $("error").hidden = false;
    $("file-status").textContent = "Chưa có bộ ôn.";
    $("pack").value = "";
  }
});
$("clear").addEventListener("click", clearPack);
$("search").addEventListener("input", applyFilters);
$("kind").addEventListener("change", applyFilters);
$("direction").addEventListener("change", () => { revealed = false; render(); });
$("reveal").addEventListener("click", () => { revealed = !revealed; render(); });
$("prev").addEventListener("click", () => move(-1));
$("next").addEventListener("click", () => move(1));
$("card").addEventListener("touchstart", event => {
  if (event.touches.length !== 1) { gesture = null; return; }
  const touch = event.touches[0];
  gesture = {x: touch.clientX, y: touch.clientY, id: touch.identifier};
}, {passive:true});
$("card").addEventListener("touchcancel", () => { gesture = null; });
$("card").addEventListener("touchend", event => {
  const start = gesture;
  gesture = null;
  if (!start || event.touches.length) return;
  const end = Array.from(event.changedTouches).find(touch => touch.identifier === start.id);
  if (!end) return;
  const dx = end.clientX - start.x, dy = end.clientY - start.y;
  if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.45) move(dx < 0 ? 1 : -1);
}, {passive:true});
window.addEventListener("pagehide", clearPack);
void inspectCache();
