import { searchKey, readCards, saveStudyPack, saveStudyCheckpoint, hasSavedPack, loadSavedStudy, deleteSavedPack, listStudyHistory, saveStudySession, clearStudyHistory, summarizeStudyHistory, cacheReady, prepareReader } from "./pack-store.js";
const $ = id => document.getElementById(id);
let allCards = [], cards = [], index = 0, readToken = 0, revealed = false, gesture = null;
let storageReady = false, storageBusy = false, savedAvailable = false, managementExpanded = true;
// Object identity stays local to a session; persist only original card indexes for saved packs.
const hardCards = new Set();
// Session-only order and self-assessment; the canonical pack keeps its original order.
let shuffledCards = null;
const seenCards = new Set(), ratings = new Map();
let sessionId = null, sessionDay = null, savedSessionSignature = null;
let historyReady = false, historyBusy = false, historyRecords = [];
let trendSpan = 7, trendModel = null, trendSelectedDay = "";
const countFormat = new Intl.NumberFormat("vi-VN");
let hardOnly = false, lastCardIndex = 0;
let savedRevision = null, checkpointWrites = Promise.resolve(), checkpointSequence = 0;
const retryHardChanges = new Map();

function showReady(ready) {
  $("ready-indicator").textContent = ready ? "Giao diện sẵn sàng ngoại tuyến" : "Giao diện chưa sẵn sàng";
  $("offline-status").textContent = ready ? "Trang ngoại tuyến đã sẵn sàng. Hãy lưu đường dẫn này." : "Chuẩn bị khi có mạng, rồi lưu đường dẫn này để mở lại.";
  $("prepare").textContent = ready ? "Chuẩn bị lại trang ngoại tuyến" : "Chuẩn bị trang ngoại tuyến";
}
async function inspectCache() {
  if (!("serviceWorker" in navigator) || !("caches" in globalThis)) {
    $("prepare").disabled = true;
    $("ready-indicator").textContent = "Không hỗ trợ lưu giao diện";
    $("offline-status").textContent = "Trình duyệt này chưa hỗ trợ lưu trang ngoại tuyến.";
    return;
  }
  try { showReady(await cacheReady()); } catch { showReady(false); }
}
$("prepare").addEventListener("click", async () => {
  $("prepare").disabled = true;
  $("ready-indicator").textContent = "Đang chuẩn bị giao diện…";
  $("offline-status").textContent = "Đang chuẩn bị trang ngoại tuyến…";
  try {
    await prepareReader();
    showReady(true);
  } catch {
    $("ready-indicator").textContent = "Giao diện chưa sẵn sàng";
    $("offline-status").textContent = "Chưa thể chuẩn bị. Hãy kết nối mạng và thử lại.";
  } finally {
    $("prepare").disabled = false;
  }
});

function renderStorageButtons() {
  $("save-local").hidden = !allCards.length;
  $("save-local").disabled = !storageReady || storageBusy || !allCards.length;
  $("open-local").disabled = !storageReady || storageBusy || !savedAvailable;
  $("delete-local").disabled = !storageReady || storageBusy || !savedAvailable;
  $("save-local").textContent = savedAvailable ? "Lưu / thay bộ đã lưu" : "Lưu toàn bộ bộ ôn hiện tại";
}
async function inspectStoredPack() {
  if (!("indexedDB" in globalThis)) {
    $("storage-status").textContent = "Trình duyệt không hỗ trợ lưu bộ ôn. Vẫn có thể mở tệp JSON.";
    return;
  }
  storageBusy = true;
  renderStorageButtons();
  try {
    savedAvailable = await hasSavedPack();
    storageReady = true;
    $("storage-status").textContent = savedAvailable ? "Có một bộ ôn đã lưu trên thiết bị." : "Chưa có bộ ôn đã lưu.";
  } catch {
    $("storage-status").textContent = "Không thể truy cập bộ nhớ trình duyệt. Vẫn có thể mở tệp JSON.";
  } finally { storageBusy = false; renderStorageButtons(); }
}
async function runStorage(action, onFailure) {
  if (!storageReady || storageBusy) return;
  storageBusy = true;
  renderStorageButtons();
  try { await action(); }
  catch {
    $("storage-status").textContent = "Không thực hiện được. Hãy giữ tệp JSON và thử lại.";
    onFailure?.();
  }
  finally { storageBusy = false; renderStorageButtons(); }
}
function showStudySave(message) {
  $("study-save-status").textContent = message;
  $("study-save-status").hidden = !message;
}
function showResumeStatus(message) {
  $("resume-status").textContent = message;
  $("resume-status").hidden = !message;
}
function currentCheckpoint() {
  if (!allCards.length) return null;
  const cardIndex = allCards.indexOf(cards[index]);
  if (cardIndex >= 0) lastCardIndex = cardIndex;
  return {cardIndex:Math.min(lastCardIndex, allCards.length - 1), direction: $("direction").value};
}
function hardSnapshot() {
  return allCards.flatMap((card, cardIndex) => hardCards.has(card) ? [cardIndex] : []);
}
function markChangesSince(previous) {
  const before = new Set(previous), after = new Set(hardSnapshot());
  return [...new Set([...before, ...after])].filter(i => before.has(i) !== after.has(i))
    .map(cardIndex => ({cardIndex, difficult:after.has(cardIndex)}));
}
function rememberPosition(hardChanges = []) {
  const revision = savedRevision, position = currentCheckpoint(), token = readToken;
  if (!revision || !position) return;
  const sequence = ++checkpointSequence;
  showResumeStatus("Đang lưu tiến độ…");
  // Queue writes so quick taps cannot complete out of order. The store verifies
  // the revision before writing, even if another window replaces or deletes it.
  checkpointWrites = checkpointWrites.then(async () => {
    const attached = savedRevision === revision && token === readToken;
    const changes = new Map(attached ? retryHardChanges : []);
    for (const change of hardChanges) changes.set(change.cardIndex, change);
    if (attached) retryHardChanges.clear();
    let saved;
    try { saved = await saveStudyCheckpoint(revision, position, [...changes.values()]); }
    catch (error) {
      if (savedRevision === revision && token === readToken) {
        for (const [i, change] of changes) retryHardChanges.set(i, change);
      }
      throw error;
    }
    if (savedRevision !== revision || token !== readToken) return;
    if (!saved) {
      savedRevision = null;
      retryHardChanges.clear();
      showResumeStatus("Bộ đã lưu đã thay đổi. Mở lại bộ đã lưu để tiếp tục lưu tiến độ.");
    } else if (sequence === checkpointSequence) {
      showResumeStatus("Đã lưu vị trí và thẻ khó trên thiết bị.");
    }
  }).catch(() => {
    if (savedRevision === revision && token === readToken && sequence === checkpointSequence) {
      showResumeStatus("Chưa lưu được tiến độ. Hãy thử lại hoặc lưu bộ ôn.");
    }
  });
}
function detachSavedStudy() {
  savedRevision = null;
  retryHardChanges.clear();
  showResumeStatus("");
}
function focusStudy() {
  $("study-area").focus({preventScroll:true});
  $("study-area").scrollIntoView({block:"start", behavior:"auto"});
}
function shuffleCards(source) {
  const result = [...source];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  // Make the order change observable even if the random permutation equals the source.
  if (result.length > 1 && result.every((card, i) => card === source[i])) {
    result.push(result.shift());
  }
  return result;
}
function resetSession() {
  seenCards.clear();
  ratings.clear();
  sessionId = null;
  sessionDay = null;
  savedSessionSignature = null;
  showSessionSave("");
}
function localDay(date = new Date()) {
  const pad = value => String(value).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}
function markSeen(card) {
  if (!sessionDay) sessionDay = localDay();
  seenCards.add(card);
}
function sessionSummary() {
  let remembered = 0, review = 0;
  for (const rating of ratings.values()) {
    if (rating === "remembered") remembered++;
    if (rating === "review") review++;
  }
  return {total:allCards.length, seen:seenCards.size, remembered, review};
}
function showSessionSave(message) {
  $("session-save-status").textContent = message;
  $("session-save-status").hidden = !message;
}
function renderHistoryControls() {
  const summary = sessionSummary();
  const unchanged = savedSessionSignature === JSON.stringify(summary);
  $("save-session").disabled = !historyReady || historyBusy || !summary.seen || unchanged;
  $("save-session").textContent = savedSessionSignature ? "Cập nhật kết quả phiên" : "Lưu kết quả phiên";
  $("clear-history").disabled = !historyReady || historyBusy || !historyRecords.length;
  $("confirm-clear-history").disabled = historyBusy || !historyRecords.length;
  $("trend-panel").hidden = !historyReady;
}
function formatDay(day) { return day.split("-").reverse().join("/"); }
function shortDay(day) { return day.slice(8,10) + "/" + day.slice(5,7); }
function svgNode(name, attributes = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = String(text);
  return node;
}
function axisCount(value) {
  return value >= 1000 ? String(Math.round(value / 100) / 10) + "k" : String(value);
}
function drawTrend() {
  const chart = $("trend-chart");
  if (!trendModel || !trendModel.totals.seen) { chart.replaceChildren(); return; }
  const days = trendModel.days;
  const top = 8, bottom = 150, left = 43, right = 314, height = bottom - top;
  const slot = (right - left) / days.length;
  const width = Math.max(2, slot * (days.length === 7 ? .68 : .76));
  const step = Math.max(1, Math.ceil(Math.max(...days.map(day => day.seen)) / 3));
  const maximum = 3 * step;
  const y = value => bottom - value / maximum * height;
  const children = [];
  for (let i = 0; i <= 3; i++) {
    const value = i * step;
    children.push(svgNode("line",{x1:left,x2:right,y1:y(value),y2:y(value),class:"trend-grid"}));
    children.push(svgNode("text",{x:left-5,y:y(value)+4,"text-anchor":"end",class:"trend-axis"},axisCount(value)));
  }
  for (const [i, day] of days.entries()) {
    const x = left + i * slot + (slot - width) / 2;
    const group = svgNode("g",{"data-day":day.day});
    group.append(svgNode("title",{},formatDay(day.day) + ": " + day.seen + " lượt xem; nhớ " + day.remembered + "; chưa nhớ " + day.review + "; chưa đánh giá " + day.unrated));
    if (day.day === trendSelectedDay) {
      group.append(svgNode("rect",{x:left+i*slot+1,y:top,width:Math.max(1,slot-2),height:height+2,rx:2,class:"trend-selection"}));
    }
    let base = 0;
    for (const field of ["remembered","review","unrated"]) {
      const amount = day[field];
      if (amount) group.append(svgNode("rect",{x,y:y(base+amount),width,height:amount / maximum * height,class:"trend-bar "+field}));
      base += amount;
    }
    children.push(group);
    if (days.length === 7 || i === 0 || i === days.length - 1 || i % 6 === 0) {
      // The last two 30-day ticks would otherwise crowd one another.
      if (days.length === 30 && i === 24) continue;
      const labelX = Math.max(28,Math.min(300,left+(i+.5)*slot));
      children.push(svgNode("text",{x:labelX,y:170,"text-anchor":"middle",class:"trend-axis"},shortDay(day.day)));
    }
  }
  chart.setAttribute("aria-label","Lượt xem thẻ theo "+days.length+" ngày; "+trendModel.totals.seen+" lượt xem. Chọn ngày bên dưới để xem số liệu.");
  chart.replaceChildren(...children);
}
function renderTrendDay() {
  if (!trendModel) return;
  trendSelectedDay = $("trend-day").value;
  const row = trendModel.days.find(day => day.day === trendSelectedDay);
  $("trend-detail").textContent = row ?
    formatDay(row.day) + " · " + countFormat.format(row.sessions) + " phiên · " + countFormat.format(row.seen) +
    " lượt xem · Nhớ " + countFormat.format(row.remembered) + " · Chưa nhớ " + countFormat.format(row.review) +
    " · Chưa đánh giá " + countFormat.format(row.unrated) : "";
  drawTrend();
}
function renderTrend() {
  if (!historyReady) return;
  trendModel = summarizeStudyHistory(historyRecords, trendSpan, localDay());
  const {days, totals, rememberedRate} = trendModel;
  $("trend-week").setAttribute("aria-pressed",String(trendSpan === 7));
  $("trend-month").setAttribute("aria-pressed",String(trendSpan === 30));
  $("trend-range").textContent = formatDay(days[0].day) + " – " + formatDay(days[days.length-1].day);
  $("trend-sessions").textContent = countFormat.format(totals.sessions);
  $("trend-seen").textContent = countFormat.format(totals.seen);
  $("trend-rate").textContent = rememberedRate === null ? "—" : rememberedRate + "%";
  $("trend-empty").hidden = totals.sessions !== 0;
  $("trend-visual").hidden = totals.sessions === 0;
  if (!days.some(day=>day.day===trendSelectedDay)) {
    trendSelectedDay = [...days].reverse().find(day=>day.sessions)?.day ?? days[days.length-1].day;
  }
  const options = [...days].reverse().map(day => {
    const option = document.createElement("option");
    option.value = day.day;
    option.textContent = formatDay(day.day) + " · " + countFormat.format(day.seen) + " lượt xem";
    return option;
  });
  $("trend-day").replaceChildren(...options);
  $("trend-day").value = trendSelectedDay;
  renderTrendDay();
}
function renderHistory() {
  const list = $("history-list");
  const days = new Map();
  for (const row of historyRecords) {
    if (!days.has(row.day)) days.set(row.day, []);
    days.get(row.day).push(row);
  }
  const dayLabel = key => key.split("-").reverse().join("/");
  const children = [];
  for (const [day, rows] of [...days].sort(([a],[b]) => b.localeCompare(a))) {
    const li = document.createElement("li");
    const details = document.createElement("details");
    details.open = children.length === 0;
    const title = document.createElement("summary");
    title.textContent = dayLabel(day) + " · " + rows.length + " phiên";
    const count = field => rows.reduce((sum,row) => sum + row[field], 0);
    const total = document.createElement("p");
    total.className = "muted";
    total.textContent = "Lượt xem " + count("seen") + " · Nhớ " + count("remembered") + " · Chưa nhớ " + count("review");
    const entries = document.createElement("ul");
    entries.className = "history-sessions";
    for (const row of rows) {
      const entry = document.createElement("li");
      entry.textContent = "Đã xem " + row.seen + "/" + row.total + " thẻ · Nhớ " + row.remembered + " · Chưa nhớ " + row.review;
      entries.append(entry);
    }
    details.append(title, total, entries);
    li.append(details);
    children.push(li);
  }
  list.replaceChildren(...children);
  $("history-status").textContent = historyRecords.length ? "Đã lưu " + historyRecords.length + " phiên ôn trên thiết bị." : "Chưa có phiên ôn đã lưu.";
  renderTrend();
  renderHistoryControls();
}
async function inspectHistory() {
  if (historyBusy) return;
  if (!("indexedDB" in globalThis)) {
    $("history-status").textContent = "Trình duyệt không hỗ trợ lưu lịch sử.";
    return;
  }
  historyBusy = true;
  renderHistoryControls();
  try {
    historyRecords = await listStudyHistory();
    if (sessionId && !historyRecords.some(row => row.id === sessionId)) {
      savedSessionSignature = null;
      showSessionSave("");
    }
    historyReady = true;
    renderHistory();
  } catch {
    historyReady = false;
    $("history-status").textContent = "Không thể đọc lịch sử trên thiết bị.";
  } finally { historyBusy = false; renderHistoryControls(); }
}
function renderSession(card) {
  const currentRating = ratings.get(card);
  $("rate-card").hidden = !card || !revealed;
  $("rate-remembered").setAttribute("aria-pressed", String(currentRating === "remembered"));
  $("rate-review").setAttribute("aria-pressed", String(currentRating === "review"));
  const {seen, remembered, review} = sessionSummary();
  $("seen-count").textContent = String(seen);
  $("remembered-count").textContent = String(remembered);
  $("review-count").textContent = String(review);
  renderHistoryControls();
}
function rateCard(rating) {
  const card = cards[index];
  if (!card || !revealed) return;
  markSeen(card);
  ratings.set(card, rating);
  renderSession(card);
}
function render() {
  const card = cards[index];
  const reverse = $("direction").value === "reverse";
  const hasPack = allCards.length > 0;
  if (!hasPack) managementExpanded = true;
  $("study-area").hidden = !hasPack;
  $("filters").hidden = !hasPack;
  $("management").hidden = hasPack && !managementExpanded;
  $("manage-toggle").setAttribute("aria-expanded", String(managementExpanded));
  $("manage-toggle").textContent = managementExpanded ? "Ẩn quản lý bộ ôn" : "Quản lý bộ ôn";
  $("clear").hidden = !allCards.length;
  $("filter-status").textContent = allCards.length ? cards.length + " / " + allCards.length + " thẻ" +
    (cards.length ? "" : " · Không có thẻ khớp") : "";
  $("reader").hidden = !card;
  $("card").dataset.direction = reverse ? "reverse" : "forward";
  $("position").textContent = card ? (index + 1) + " / " + cards.length : "";
  $("progress").max = Math.max(1, cards.length);
  $("progress").value = card ? index + 1 : 0;
  $("title").textContent = card ? (reverse ? card.meaning : card.title) : "";
  $("reading").textContent = card?.reading ?? "";
  $("meaning").textContent = card ? (reverse ? card.title : card.meaning) : "";
  $("answer").hidden = !revealed;
  $("reveal").textContent = revealed ? "Ẩn đáp án" : "Hiện đáp án";
  $("reveal").setAttribute("aria-expanded", String(revealed));
  $("prev").disabled = index <= 0;
  $("next").disabled = index >= cards.length - 1;
  $("mark-hard").disabled = !card;
  $("mark-hard").setAttribute("aria-pressed", String(Boolean(card && hardCards.has(card))));
  $("hard-only").textContent = "Chỉ ôn thẻ khó (" + hardCards.size + ")";
  $("hard-only").setAttribute("aria-pressed", String(hardOnly));
  $("hard-only").disabled = !hardOnly && hardCards.size === 0;
  $("shuffle").disabled = allCards.length < 2;
  $("shuffle").setAttribute("aria-pressed", String(Boolean(shuffledCards)));
  renderSession(card);
  renderStorageButtons();
}
function move(step) {
  const next = index + step;
  if (next < 0 || next >= cards.length) return;
  index = next;
  revealed = false;
  render();
  rememberPosition();
}
function applyFilters() {
  const previous = cards[index];
  const kind = $("kind").value;
  const term = searchKey($("search").value);
  cards = (shuffledCards ?? allCards).filter(card => (kind === "all" || card.kind === kind) &&
    (!hardOnly || hardCards.has(card)) && (!term || card.terms.some(value => value.includes(term))));
  index = Math.max(0, cards.indexOf(previous));
  revealed = false;
  render();
}
function resetFilters() {
  shuffledCards = null;
  resetSession();
  hardCards.clear();
  hardOnly = false;
  lastCardIndex = 0;
  $("search").value = "";
  $("kind").value = "all";
  $("direction").value = "forward";
}
function clearPack() {
  readToken++;
  detachSavedStudy();
  managementExpanded = true;
  showStudySave("");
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
  detachSavedStudy();
  managementExpanded = true;
  showStudySave("");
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
    focusStudy();
  } catch (error) {
    if (token !== readToken) return;
    $("error").textContent = error instanceof SyntaxError ? "Tệp JSON không hợp lệ." : String(error?.message || "Không đọc được tệp.");
    $("error").hidden = false;
    $("file-status").textContent = "Chưa có bộ ôn.";
    $("pack").value = "";
  }
});
$("save-local").addEventListener("click", () => {
  if (!allCards.length) return;
  const token = readToken, snapshot = allCards, position = currentCheckpoint(), marked = hardSnapshot();
  void runStorage(async () => {
    showStudySave("Đang lưu bộ ôn…");
    await checkpointWrites;
    const {count, revision} = await saveStudyPack(snapshot, position, marked);
    savedAvailable = true;
    const message = "Đã lưu " + count + " thẻ trên thiết bị.";
    $("storage-status").textContent = message;
    if (token === readToken && snapshot === allCards) {
      savedRevision = revision;
      retryHardChanges.clear();
      showStudySave(message);
      showResumeStatus("Đã lưu vị trí và thẻ khó trên thiết bị.");
      // Position or marks may have changed while the initial save was pending.
      rememberPosition(markChangesSince(marked));
    }
  }, () => { if (token === readToken && allCards.length) showStudySave("Không thể lưu bộ ôn. Hãy giữ JSON và thử lại."); });
});
$("open-local").addEventListener("click", () => {
  if (!savedAvailable) return;
  void runStorage(async () => {
    const token = ++readToken;
    detachSavedStudy();
    await checkpointWrites;
    const saved = await loadSavedStudy();
    if (!saved) {
      savedAvailable = false;
      $("storage-status").textContent = "Bộ ôn không còn trên thiết bị. Hãy chọn tệp JSON.";
      return;
    }
    if (token !== readToken) return;
    const next = readCards(saved.pack);
    if (!next.length) throw new Error("Empty pack");
    managementExpanded = false;
    showStudySave("");
    allCards = next; cards = []; index = 0; revealed = false; resetFilters();
    $("direction").value = saved.checkpoint.direction;
    for (const i of saved.hardIndexes) if (next[i]) hardCards.add(next[i]);
    $("pack").value = "";
    $("error").hidden = true;
    $("error").textContent = "";
    $("file-status").textContent = allCards.length + " thẻ từ bộ đã lưu.";
    $("storage-status").textContent = "Đã mở bộ ôn trên thiết bị.";
    applyFilters();
    index = Math.min(saved.checkpoint.cardIndex, cards.length - 1);
    lastCardIndex = index;
    savedRevision = saved.revision;
    render();
    showResumeStatus("Đã khôi phục vị trí " + (index + 1) + " / " + cards.length + " · " + hardCards.size + " thẻ khó.");
    focusStudy();
  });
});
$("delete-local").addEventListener("click", () => {
  if (!savedAvailable) return;
  void runStorage(async () => {
    await deleteSavedPack();
    savedAvailable = false;
    detachSavedStudy();
    $("storage-status").textContent = "Đã xóa bộ ôn đã lưu trên thiết bị. Tệp JSON gốc không thay đổi.";
  });
});
$("manage-toggle").addEventListener("click", () => {
  managementExpanded = !managementExpanded;
  render();
});
$("clear").addEventListener("click", () => {
  clearPack();
  $("management").scrollIntoView({block:"start",behavior:"auto"});
});
$("hard-only").addEventListener("click", () => {
  hardOnly = !hardOnly;
  applyFilters();
  rememberPosition();
});
$("shuffle").addEventListener("click", () => {
  if (allCards.length < 2) return;
  shuffledCards = shuffledCards ? null : shuffleCards(allCards);
  cards = [];
  index = 0;
  applyFilters();
  rememberPosition();
});
$("mark-hard").addEventListener("click", () => {
  const card = cards[index];
  if (!card) return;
  const cardIndex = allCards.indexOf(card);
  if (hardCards.has(card)) hardCards.delete(card);
  else hardCards.add(card);
  const change = {cardIndex, difficult:hardCards.has(card)};
  if (hardOnly) {
    const previousIndex = index;
    applyFilters();
    if (cards.length) {
      index = Math.min(previousIndex, cards.length - 1);
      render();
    } else $("hard-only").focus();
  } else render();
  rememberPosition([change]);
});
$("search").addEventListener("input", () => { applyFilters(); rememberPosition(); });
$("kind").addEventListener("change", () => { applyFilters(); rememberPosition(); });
$("direction").addEventListener("change", () => { revealed = false; render(); rememberPosition(); });
$("restart-study").addEventListener("click", () => {
  resetSession();
  if (shuffledCards) shuffledCards = shuffleCards(allCards);
  $("search").value = "";
  $("kind").value = "all";
  hardOnly = false;
  cards = [];
  index = 0;
  applyFilters();
  rememberPosition();
  focusStudy();
});
$("reveal").addEventListener("click", () => {
  if (!cards[index]) return;
  revealed = !revealed;
  if (revealed) markSeen(cards[index]);
  render();
});
$("rate-remembered").addEventListener("click", () => rateCard("remembered"));
$("rate-review").addEventListener("click", () => rateCard("review"));
$("save-session").addEventListener("click", async () => {
  const summary = sessionSummary(), signature = JSON.stringify(summary);
  if (!historyReady || historyBusy || !summary.seen || signature === savedSessionSignature) return;
  historyBusy = true;
  renderHistoryControls();
  let id = sessionId;
  const day = sessionDay ?? localDay();
  showSessionSave("Đang lưu kết quả…");
  try {
    id = sessionId ?? (sessionId = globalThis.crypto.randomUUID());
    historyRecords = await saveStudySession({id, day, ...summary});
    renderHistory();
    if (sessionId === id) {
      savedSessionSignature = signature;
      showSessionSave(signature === JSON.stringify(sessionSummary()) ? "Đã lưu kết quả phiên." : "Đã lưu; có kết quả mới chưa cập nhật.");
    }
  } catch {
    if (sessionId === id) showSessionSave("Chưa lưu được kết quả. Hãy thử lại.");
  } finally { historyBusy = false; renderHistoryControls(); }
});
$("clear-history").addEventListener("click", () => {
  $("history-confirm").hidden = false;
  $("confirm-clear-history").focus();
});
$("cancel-clear-history").addEventListener("click", () => {
  $("history-confirm").hidden = true;
  $("clear-history").focus();
});
$("confirm-clear-history").addEventListener("click", async () => {
  if (!historyReady || historyBusy || !historyRecords.length) return;
  historyBusy = true;
  renderHistoryControls();
  try {
    await clearStudyHistory();
    historyRecords = [];
    savedSessionSignature = null;
    showSessionSave("");
    $("history-confirm").hidden = true;
    renderHistory();
  } catch { $("history-status").textContent = "Chưa xóa được lịch sử. Hãy thử lại."; }
  finally { historyBusy = false; renderHistoryControls(); }
});
$("history-panel").addEventListener("toggle", () => { if ($("history-panel").open) void inspectHistory(); });
$("trend-week").addEventListener("click", () => { trendSpan = 7; trendSelectedDay = ""; renderTrend(); });
$("trend-month").addEventListener("click", () => { trendSpan = 30; trendSelectedDay = ""; renderTrend(); });
$("trend-day").addEventListener("change", renderTrendDay);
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
if (navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)")?.matches) {
  $("install-hint").textContent = "Đang mở từ biểu tượng riêng. Chuẩn bị và kiểm tra bộ ôn ngay trong phiên bản này.";
}
window.addEventListener("pagehide", clearPack);
void inspectCache();
void inspectStoredPack();
void inspectHistory();
