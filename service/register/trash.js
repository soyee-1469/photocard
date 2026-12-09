// 삭제한 내역(2026-12-07). 무엇을 지우든 바로 없애지 않고 여기 모아 둔다. 자동으로 지우지 않고, 여기서 다시 삭제를 눌러야 완전히 지운다.
//   · 행사(카드 묶음)·판매 상품·가맹점은 원래 자리에서 '삭제 표시(deletedAt)'만 달고 남는다.
//   · 가수·가맹 그룹·행사에서 뺀 카드는 통째로 Data "trash"에 옮겨 둔다.
// 2026-12-09 사용자 결정: 내역에 모으는 건 상품 쪽(가수·행사·카드·판매 상품)과 가맹점·가맹 그룹뿐이다.
//   앨범·배너·공지·배송 국가·선반 커버 사진은 "정말 삭제?"를 한 번 묻고 바로 지운다(data-ask-delete). 다시 필요하면 새로 등록한다.
//   예전에 내역에 들어간 배너·공지 등은 되살리기·삭제가 계속 되도록 아래 처리를 남겨 둔다.
const TRASH_KIND = { pack: "행사 (카드 묶음)", product: "판매 상품", store: "가맹점", banner: "배너", notice: "공지", category: "가수", "fr-group": "가맹 그룹", card: "카드" };
let trashAsk = "";

function trashStore() { return Data.get("trash", []) || []; }
function trashAdd(kind, name, payload) {
  Data.put("trash", [...trashStore(), { id: `T${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, name: name || TRASH_KIND[kind], deletedAt: new Date().toISOString(), payload }]);
}
function trashTime(deletedAt) { return new Date(String(deletedAt).replace(" ", "T")).getTime() || 0; }
// 저장을 누르지 않고 나가서 원래 것이 그대로 남아 있으면, 삭제한 내역에 둘 이유가 없다.
function trashStillThere(entry) {
  const p = entry.payload || {};
  if (entry.kind === "banner") return banners.some((item) => item.id === p.id);
  if (entry.kind === "notice") return notices.some((item) => item.id === p.id);
  if (entry.kind === "category") return categories.some((item) => item.id === p.id);
  if (entry.kind === "fr-group") return fr.groups.some((item) => item.id === p.id);
  return false;
}
function trashItems() {
  const kept = trashStore().filter((entry) => !trashStillThere(entry));
  if (kept.length !== trashStore().length) Data.put("trash", kept);
  return [
    ...packs.filter((item) => item.deletedAt).map((item) => ({ key: `pack:${item.id}`, kind: "pack", name: productTitle(item), deletedAt: item.deletedAt })),
    ...products.filter((item) => item.deletedAt && !item.purgedAt).map((item) => ({ key: `product:${item.id}`, kind: "product", name: bundleTitle(item), deletedAt: item.deletedAt })),
    ...(fr.removed || []).filter((item) => !item.purgedAt).map((item) => ({ key: `store:${item.id}`, kind: "store", name: item.name, deletedAt: item.deletedAt })),
    ...kept.map((entry) => ({ key: `etc:${entry.id}`, kind: entry.kind, name: entry.name, deletedAt: entry.deletedAt })),
  ].sort((a, b) => trashTime(b.deletedAt) - trashTime(a.deletedAt));
}

function trashErase(key) {
  const [type, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (type === "pack") {
    packs = packs.filter((item) => item.id !== id);
    banners.forEach((banner) => { if (banner.packId === id) banner.packId = ""; });
    saveRegister();
  } else if (type === "product") {
    // 자동 등록이 같은 상품을 다시 만들지 않도록, 지운 표시는 남기고 내역에서만 뺀다.
    const product = products.find((item) => item.id === id);
    if (product) product.purgedAt = new Date().toISOString();
    saveRegister();
  } else if (type === "store") {
    // 지난 발주가 가맹점 이름을 보여 줄 수 있게 이름 기록은 남긴다.
    const store = (fr.removed || []).find((item) => item.id === id);
    if (store) store.purgedAt = new Date().toISOString();
    frSave();
  } else {
    Data.put("trash", trashStore().filter((entry) => entry.id !== id));
  }
}
function trashRestore(key) {
  const [type, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (type === "pack") {
    const item = packs.find((entry) => entry.id === id);
    if (item) delete item.deletedAt;
    saveRegister();
  } else if (type === "product") {
    const product = products.find((entry) => entry.id === id);
    if (!product) return "";
    if (products.some((entry) => entry !== product && !entry.deletedAt && entry.artistId === product.artistId && bundleGroupOf(entry) === bundleGroupOf(product))) return "같은 가수·구분의 상품이 이미 있어서 되살릴 수 없어요.";
    delete product.deletedAt;
    saveRegister();
  } else if (type === "store") {
    const store = (fr.removed || []).find((entry) => entry.id === id);
    if (!store) return "";
    delete store.deletedAt;
    fr.removed = fr.removed.filter((entry) => entry !== store);
    fr.franchises.push(store);
    frSave();
    frPaintRole();
  } else {
    const entry = trashStore().find((item) => item.id === id);
    if (!entry) return "";
    const p = entry.payload;
    if (entry.kind === "banner") { banners.push(p); saveRegister(); }
    else if (entry.kind === "category") { categories.push(p); saveRegister(); }
    else if (entry.kind === "notice") { notices.push(p); saveNotices(); }
    else if (entry.kind === "fr-group") { fr.groups.push(p); frSave(); }
    else if (entry.kind === "card") {
      const pack = packs.find((item) => item.id === p.packId);
      if (!pack) return "이 카드가 있던 행사가 없어서 되살릴 수 없어요.";
      pack.cards.splice(Math.min(p.index, pack.cards.length), 0, p.card);
      saveRegister();
    }
    Data.put("trash", trashStore().filter((item) => item.id !== id));
  }
  return "";
}
// 예전 판이 부르던 자리. 자동 삭제는 하지 않는다.
function trashPurgeOld() {}

function renderTrash() {
  const list = trashItems();
  const row = (item) => {
    const asking = trashAsk === item.key;
    return `<tr>
      <td>${esc(TRASH_KIND[item.kind] || item.kind)}</td>
      <td>${esc(item.name || "—")}</td>
      <td>${esc(String(item.deletedAt).slice(0, 10))}</td>
      <td>${asking
        ? `<span class="fr-low">되돌릴 수 없어요.</span> <button class="text-btn fr-danger" type="button" data-trash-erase="${esc(item.key)}">완전히 삭제</button> <button class="text-btn" type="button" data-trash-cancel>취소</button>`
        : `<button class="text-btn" type="button" data-trash-restore="${esc(item.key)}">되살리기</button> <button class="text-btn" type="button" data-trash-ask="${esc(item.key)}">삭제</button>`}</td>
    </tr>`;
  };
  document.getElementById("main").innerHTML = `
    <p class="hint">삭제한 가수·행사·카드·판매 상품·가맹점·가맹 그룹이 여기 모여요. 되살릴 수 있고, 여기서 <b>삭제</b>를 눌러야 완전히 지워져요. 앨범·배너·공지·배송 국가·선반 커버 사진은 여기 오지 않고 바로 지워져요.</p>
    <table class="order-table trash-table">
      <thead><tr><th>종류</th><th>이름</th><th>삭제한 날</th><th></th></tr></thead>
      <tbody>${list.map(row).join("") || `<tr><td class="empty" colspan="4">삭제한 내역이 없어요.</td></tr>`}</tbody>
    </table>`;
}

document.addEventListener("click", (event) => {
  const target = event.target.closest ? event.target : null;
  if (!target) return;
  const restore = target.closest("[data-trash-restore]");
  const ask = target.closest("[data-trash-ask]");
  const erase = target.closest("[data-trash-erase]");
  if (restore) {
    const problem = trashRestore(restore.dataset.trashRestore);
    toast(problem || "되살렸어요");
  } else if (ask) {
    trashAsk = ask.dataset.trashAsk;
  } else if (erase) {
    trashErase(erase.dataset.trashErase);
    trashAsk = "";
    toast("완전히 삭제했어요");
  } else if (target.closest("[data-trash-cancel]")) {
    trashAsk = "";
  } else return;
  render();
});

// 바로 지우는 버튼(data-ask-delete): 첫 번째 누름은 "정말 삭제?"로 바꾸기만 하고, 4초 안에 한 번 더 누르면 지운다.
window.addEventListener("click", (event) => {
  const button = event.target.closest?.("[data-ask-delete]");
  if (!button || button.dataset.armed) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const label = button.textContent;
  button.dataset.armed = "1";
  button.classList.add("ask-armed");
  button.textContent = "정말 삭제?";
  button.title = "한 번 더 누르면 지워요. 되돌릴 수 없어요";
  setTimeout(() => {
    if (!button.isConnected) return;
    delete button.dataset.armed;
    button.classList.remove("ask-armed");
    button.textContent = label;
  }, 4000);
}, true);
