/* 기존 관리자에 옮겨 온 새 관리자 기능(2026-12-01): 인기 상품, 화면 설정, 상품 이미지(선반 커버·대표 뒷면).
   app.js보다 먼저 읽는다. packs·products·render·toast는 app.js의 전역을 호출 시점에 쓴다. */

const INSIGHT_PERIODS = [
  ["1d", "오늘", 1],
  ["7d", "최근 7일", 7],
  ["30d", "최근 30일", 30],
  ["all", "전체", 0],
];
let insightPeriod = "7d";
let insightRank = "sale";
let appDisplayDraft = null;
// 목업 확인용 버튼(예시 숫자, 처음 목록)은 주소에 ?dev=1 을 붙였을 때만 보인다.
const DEV_TOOLS = new URLSearchParams(location.search).get("dev") === "1";

function insightImg(src) {
  if (!src) return "";
  if (/^(data:|https?:|blob:|\/)/.test(src)) return src;
  return `/assets/photocards/${src}`;
}

// 파일을 줄여서 data URL로. 선반 이미지는 투명 PNG를 그대로 살린다.
function insightReadImage(file, max, type) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(type, 0.86));
      };
      image.onerror = reject;
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ── 뽑기 확률 ──
// 등급별 가중치와 '남은 장수 반영'을 정한다. 계산은 shared/data.js의 Data.drawChances 하나만 쓴다(앱 뽑기와 같은 식).
let drawRuleDraft = null;
let drawRuleProduct = "";

function drawRulePool(product) {
  return bundlePacks(product).flatMap((pack) => (pack.cards || []).map((card) => ({ ...card, eventName: eventTitle(pack) || pack.album || "" })));
}

function renderDrawRule() {
  if (!drawRuleDraft) drawRuleDraft = Data.drawRule();
  const d = drawRuleDraft;
  const changed = JSON.stringify(d) !== JSON.stringify(Data.drawRule());
  // 미리보기 상품이 자기 규칙을 쓰면 그 규칙으로 보여 준다(기본 규칙과 다름을 알림)
  const list = products.filter((item) => !item.deletedAt).sort((a, b) => bundleTitle(a).localeCompare(bundleTitle(b), "ko"));
  if (!list.some((item) => item.id === drawRuleProduct)) drawRuleProduct = list[0]?.id || "";
  const product = list.find((item) => item.id === drawRuleProduct);
  const pool = product ? drawRulePool(product) : [];
  const chances = Data.drawChances(pool, d).sort((a, b) => b.chance - a.chance);
  const pct = (value) => `${(value * 100).toFixed(value && value < 0.001 ? 3 : 1)}%`;
  const grades = Object.keys(RARITY_LABEL);
  const gradeName = (id) => (RARITY_LABEL[id] || id).split(" ")[0];
  const byGrade = grades.map((id) => {
    const rows = chances.filter((entry) => (entry.card.rarity || "NORMAL") === id);
    return { id, kinds: rows.length, chance: rows.reduce((sum, entry) => sum + entry.chance, 0) };
  });
  const out = pool.length - chances.length;
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div><button type="button" class="text-btn" data-menu="bundles">← 판매 상품</button><p class="hint">뽑기 <b>기본 규칙</b>이에요. 따로 정하지 않은 판매 상품은 모두 이 규칙을 따라요. 상품마다 바꾸려면 판매 상품 › 상품 › 뽑기 확률에서 정해요.</p></div>
      <div class="actions">
        <button class="text-btn" type="button" data-draw-reset>기본값으로</button>
        <button class="save" type="button" data-draw-save ${changed ? "" : "disabled"}>저장하기</button>
      </div>
    </div>
    <section class="policy-block">
      <h3>등급별 가중치</h3>
      <p class="hint">숫자가 클수록 잘 나와요. 0이면 그 등급은 안 나와요.</p>
      <div class="grid fields">
        ${grades.map((id) => `<label>${esc(RARITY_LABEL[id] || id)}<input type="number" min="0" max="${Data.drawWeightMax}" step="0.1" data-draw-rarity="${id}" value="${esc(String(d.rarity[id] ?? 1))}" /></label>`).join("")}
      </div>
    </section>
    <section class="policy-block">
      <h3>남은 장수 반영</h3>
      <p class="hint">남은 장수를 반영하면 많이 남은 카드가 더 잘 나와서 재고가 고르게 줄어요.</p>
      <div class="grid fields">
        <label>방식
          <select data-draw-bystock>
            <option value="0" ${d.byStock ? "" : "selected"}>종류별 같은 확률 (남은 장수와 무관)</option>
            <option value="1" ${d.byStock ? "selected" : ""}>남은 장수가 많을수록 잘 나옴</option>
          </select>
        </label>
      </div>
      <p class="hint">재고 0장인 카드는 나오지 않아요. 카드 한 종만 조정하려면 카드 관리에서 가중치를 바꿔요.</p>
    </section>
    <section class="policy-block">
      <h3>확률 미리보기 <small>저장 전 값으로 계산</small></h3>
      <div class="grid fields">
        <label>상품<select data-draw-product>${list.map((item) => `<option value="${esc(item.id)}" ${item.id === drawRuleProduct ? "selected" : ""}>${esc(bundleTitle(item))}</option>`).join("")}</select></label>
      </div>
      <p class="hint">지금 뽑을 수 있는 카드 <b>${chances.length}</b>종${out > 0 ? ` · 재고 0장이라 빠진 카드 ${out}종` : ""}${byGrade.filter((row) => row.kinds).map((row) => ` · ${esc(gradeName(row.id))} ${row.kinds}종 합계 <b>${pct(row.chance)}</b>`).join("")}</p>
      <div class="table-wrap">
        <table class="order-table draw-table">
          <thead><tr><th>관리번호</th><th>행사</th><th>멤버</th><th>등급</th><th>남은 장수</th><th>카드 가중치</th><th>확률</th></tr></thead>
          <tbody>${chances.map(({ card, chance }) => `<tr><td class="id">${esc(card.code || card.no || "")}</td><td>${esc(card.eventName)}</td><td>${esc(card.member || "미확인")}</td><td>${esc(gradeName(card.rarity || "NORMAL"))}</td><td class="num">${card.stock === "" || card.stock == null ? "미입력" : `${esc(String(card.stock))}장`}</td><td class="num">${esc(String(Number(card.weight) > 0 ? Number(card.weight) : 1))}</td><td class="num"><b>${pct(chance)}</b></td></tr>`).join("") || `<tr><td class="empty" colspan="7">뽑을 수 있는 카드가 없어요.</td></tr>`}</tbody>
        </table>
      </div>
    </section>`;
}

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!drawRuleDraft) return;
  if (target.dataset.drawRarity !== undefined) {
    const value = Number(target.value);
    drawRuleDraft.rarity[target.dataset.drawRarity] = Number.isFinite(value) && value >= 0 ? Math.min(value, Data.drawWeightMax) : 1;
  } else if (target.dataset.drawBystock !== undefined) drawRuleDraft.byStock = target.value === "1";
  else if (target.dataset.drawProduct !== undefined) drawRuleProduct = target.value;
  else return;
  render();
});
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-draw-reset]")) { drawRuleDraft = Data.drawRuleDefault(); render(); return; }
  if (event.target.closest("[data-draw-save]")) {
    Data.saveDrawDefault(drawRuleDraft);
    drawRuleDraft = null;
    toast("뽑기 기본 규칙을 저장했어요");
    render();
  }
});

// ── 인기 상품 ──
function insightStats(periodId) {
  const days = INSIGHT_PERIODS.find((entry) => entry[0] === periodId)?.[2] || 0;
  const since = days ? Date.now() - days * 86400000 : 0;
  const map = new Map();
  readStats().events.forEach((event) => {
    if (event.t < since) return;
    const row = map.get(event.id) || { view: 0, buy: 0, sale: 0, sold: 0 };
    if (event.type === "view") row.view += 1;
    if (event.type === "buy") row.buy += 1;
    if (event.type === "sale") {
      row.sale += 1;
      row.sold += Number(event.n) || 1;
    }
    map.set(event.id, row);
  });
  return map;
}

function insightRate(row) {
  if (!row || !row.view) return "—";
  return `${((row.sale / row.view) * 100).toFixed(1)}%`;
}

function renderPopularScreen() {
  const stats = insightStats(insightPeriod);
  const items = activeBundles().map((item) => ({ item, row: stats.get(item.id) || { view: 0, buy: 0, sale: 0, sold: 0 } }));
  const key = { sale: (entry) => entry.row.sold, view: (entry) => entry.row.view, rate: (entry) => (entry.row.view ? entry.row.sale / entry.row.view : -1) }[insightRank];
  items.sort((a, b) => key(b) - key(a));
  const total = items.reduce((sum, entry) => ({ view: sum.view + entry.row.view, sold: sum.sold + entry.row.sold }), { view: 0, sold: 0 });
  const max = Math.max(1, ...items.map(key));
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>인기 상품</h2>
      <div class="actions">
        <label class="inline-field">기간 <select data-insight-period>${INSIGHT_PERIODS.map(([id, label]) => `<option value="${id}" ${id === insightPeriod ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label class="inline-field">순위 기준
          <select data-insight-rank>
            <option value="sale" ${insightRank === "sale" ? "selected" : ""}>판매 장수</option>
            <option value="view" ${insightRank === "view" ? "selected" : ""}>조회</option>
            <option value="rate" ${insightRank === "rate" ? "selected" : ""}>전환율</option>
          </select>
        </label>
      </div>
    </div>
    <p class="hint">조회 = 상세를 연 횟수, 전환율 = 결제 건수 ÷ 조회.</p>
    <div class="insight-kpis">
      <div><span>조회</span><b>${total.view.toLocaleString()}</b></div>
      <div><span>판매 장수</span><b>${total.sold.toLocaleString()}장</b></div>
      <div><span>상품</span><b>${items.length}개</b></div>
    </div>
    <div class="table-wrap">
      <table class="product-table insight-rank">
        <thead><tr><th class="num">순위</th><th>상품</th><th>구분</th><th class="bar-col"></th><th class="num">조회</th><th class="num">뽑기 클릭</th><th class="num">판매 장수</th><th class="num">전환율</th></tr></thead>
        <tbody>${items.map((entry, index) => `
          <tr data-open-bundle="${esc(entry.item.id)}">
            <td class="num">${index + 1}</td>
            <td><b>${esc(bundleTitle(entry.item))}</b></td>
            <td><span class="line-badge ${entry.item.tier !== "normal" ? "rare" : ""}">${esc(tierLabelOf(entry.item.tier))}</span></td>
            <td class="bar-col"><i class="insight-bar" style="width:${Math.max(0, (key(entry) / max) * 100)}%"></i></td>
            <td class="num">${entry.row.view.toLocaleString()}</td>
            <td class="num">${entry.row.buy.toLocaleString()}</td>
            <td class="num">${entry.row.sold.toLocaleString()}장</td>
            <td class="num">${insightRate(entry.row)}</td>
          </tr>`).join("")}</tbody>
      </table>
    </div>
    <p class="hint">
      ${DEV_TOOLS ? `<button type="button" class="text-btn" data-insight-demo>예시 숫자 채우기</button>
      <button type="button" class="text-btn" data-insight-clear>집계 지우기</button>` : ""}</p>`;
}

// 예시 숫자: 화면을 보기 위한 가짜 집계. '집계 지우기'로 지운다.
function insightDemoStats() {
  const events = readStats().events;
  const now = Date.now();
  activeBundles().forEach((item, index) => {
    const views = 40 + ((index * 37) % 160);
    for (let i = 0; i < views; i += 1) {
      const t = now - Math.floor((((i * 7919) % 1000) / 1000) * 25 * 86400000);
      events.push({ t, type: "view", id: item.id, n: 1 });
      if (i % 4 === 0) events.push({ t, type: "buy", id: item.id, n: 1 });
      if (i % (item.tier !== "normal" ? 9 : 6) === 0) events.push({ t, type: "sale", id: item.id, n: i % 3 === 0 ? 5 : 1 });
    }
  });
  Data.put("stats", { events });
}

// ── 화면 설정 ── 손님 앱 홈·가수 페이지·상세의 문구와 표시 여부. 저장 키 DISPLAY_KEY(shared/common.js).
// 왼쪽은 설정 목록(질문 한 줄 + 값 하나), 오른쪽은 미리보기 하나. 미리보기는 보기만 하고 누르지 않는다(2026-12-04).
let adTab = "home";
function adSample() {
  const rare = (typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : []);
  const groups = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []);
  const backs = (id) => (rare.find((item) => item.id === id)?.cards || []).map((card) => insightImg(card.back)).filter(Boolean).slice(0, 3);
  const group = groups.find((item) => item.id === "seventeen-random") || groups[0] || {};
  return {
    rareA: { name: "코르티스", price: "13,000", kinds: 3, backs: backs("cortis-rare") },
    rareB: { name: "세븐틴", price: "11,000", kinds: 1, backs: backs("seventeen-rare"), low: true },
    normal: { name: group.artist || "SEVENTEEN", price: "8,000", kinds: group.kinds || 41, covers: (group.shelfCovers?.length ? group.shelfCovers : group.covers || []).slice(0, 3) },
    cards: (rare.find((item) => item.id === "blackpink-rare")?.cards || []).slice(0, 6).map((card) => insightImg(card.back)),
  };
}

function adText(key, cls = "") {
  const value = appDisplayDraft[key] ?? "";
  return value ? `<span class="ad-txt ${cls}">${esc(value)}</span>` : "";
}

function adFan(backs) {
  return `<div class="ad-fan">${backs.map((src, index) => `<img class="f${index}" src="${esc(src)}" alt="" />`).join("")}</div>`;
}

function adRareSection(s) {
  const d = appDisplayDraft;
  const tile = (item) => `
    <div class="ad-tile">
      <div class="ad-band"><b>RARE</b>${item.low ? `<span class="ad-low">${adText("lowStockLabel", "low")}</span>` : ""}</div>
      ${adFan(item.backs)}
      <strong>${esc(item.name)}</strong>
      <span class="ad-price">${item.price} TP</span>
      ${d.showRareKinds ? `<span class="ad-kinds">특전 ${item.kinds}종</span>` : ""}
    </div>`;
  return `
    <section class="ad-sec">
      <div class="ad-sec-head">${adText("rareTitle", "title")}<span class="ad-more">전체보기 ›</span></div>
      ${adText("rareSub", "sub")}
      <div class="ad-rail">${tile(s.rareA)}${tile(s.rareB)}</div>
    </section>`;
}

function adNormalSection(s) {
  const d = appDisplayDraft;
  return `
    <section class="ad-sec">
      <div class="ad-sec-head">${adText("normalTitle", "title")}<span class="ad-more">전체보기 ›</span></div>
      ${adText("normalSub", "sub")}
      <div class="ad-shelf-row">
        <div class="ad-shelf-copy">
          <span class="ad-normal-tag">NORMAL</span>
          <strong>${esc(s.normal.name)}</strong>
          <span class="ad-price">${s.normal.price} TP</span>
          ${d.showNormalKinds ? `<span class="ad-kinds">포토카드 ${s.normal.kinds}종</span>` : ""}
        </div>
        <div class="ad-shelf">${s.normal.covers.map((src) => `<img src="${esc(insightImg(src))}" alt="" />`).join("")}</div>
      </div>
      <div class="ad-more-btn">더보기</div>
    </section>`;
}

function adPreview(s) {
  const d = appDisplayDraft;
  if (adTab === "artist") {
    const banner = (kind) => kind === "rare"
      ? `<div class="ad-banner rare"><div><b>${esc(d.rareTitle || "레어 랜덤")}</b><span>13,000 TP</span>${d.showArtistKinds ? `<span class="ad-kinds">특전 3종</span>` : ""}</div>${adFan(s.rareA.backs)}</div>`
      : `<div class="ad-banner"><div><b>${esc(d.normalTitle || "일반 랜덤")}</b><span>12,000 TP</span>${d.showArtistKinds ? `<span class="ad-kinds">포토카드 13종</span>` : ""}</div><div class="ad-shelf small">${s.normal.covers.slice(0, 2).map((src) => `<img src="${esc(insightImg(src))}" alt="" />`).join("")}</div></div>`;
    const normalFirst = d.artistOrder !== "rare-first";
    return `<div class="ad-top">코르티스</div>${normalFirst ? banner("normal") + banner("rare") : banner("rare") + banner("normal")}`;
  }
  if (adTab === "detail") {
    const grid = (list, show) => `<div class="ad-grid">${list.map((src, index) => `<div class="ad-cell">${src ? `<img src="${esc(src)}" alt="" />` : ""}${index === 1 && show ? "<em>품절</em>" : ""}</div>`).join("")}</div>`;
    return `<div class="ad-top">구성</div>
      <p class="ad-cap">일반 상품</p>${grid(s.cards.slice(0, 3), d.showNormalCardSoldout)}
      <p class="ad-cap">레어 상품</p>${grid(s.cards.slice(3, 6), d.showRareCardSoldout)}
      <p class="ad-note">가운데 카드가 다 나갔다고 가정한 예시예요.</p>`;
  }
  const rareFirst = d.homeOrder !== "normal-first";
  return `<div class="ad-top">포토카드</div>${rareFirst ? adRareSection(s) + adNormalSection(s) : adNormalSection(s) + adRareSection(s)}`;
}

// 설정 한 줄. kind: num | text | yes(보여 줄까요) | pick(둘 중 하나)
function adRow(label, key, kind, opt = {}) {
  const d = appDisplayDraft;
  let control = "";
  if (kind === "num") control = `<span class="unit"><input type="number" data-app-display="${key}" ${opt.attrs || ""} value="${Number(d[key]) || ""}" />${opt.unit || ""}</span>`;
  else if (kind === "text") control = `<input type="text" data-app-display="${key}" value="${esc(d[key] ?? "")}" placeholder="${esc(DEFAULT_DISPLAY[key] || "")}" />`;
  else if (kind === "yes") control = `<select data-app-display-yes="${key}"><option value="1" ${d[key] ? "selected" : ""}>${opt.on || "보여 줘요"}</option><option value="0" ${d[key] ? "" : "selected"}>${opt.off || "숨겨요"}</option></select>`;
  else control = `<select data-app-display="${key}">${opt.options.map(([value, text]) => `<option value="${value}" ${d[key] === value ? "selected" : ""}>${text}</option>`).join("")}</select>`;
  return `<label class="set-row"><span>${label}${opt.help ? `<small>${opt.help}</small>` : ""}</span>${control}</label>`;
}

function renderAppDisplay() {
  if (!appDisplayDraft) appDisplayDraft = displaySetting();
  const d = appDisplayDraft;
  const changed = JSON.stringify(d) !== JSON.stringify(displaySetting());
  const group = (id, title, rows) => `<section class="ad-group ${adTab === id ? "on" : ""}" data-ad-sec="${id}"><h3>${title}</h3>${rows.join("")}</section>`;
  const tabs = [["home", "홈"], ["artist", "가수 화면"], ["detail", "상품 상세"]];
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">손님 앱에 보이는 모습을 정해요. 값을 고치면 오른쪽 미리보기가 바뀌고, <b>저장하기</b>를 눌러야 앱에 반영돼요.</p>
      <div class="actions">
        <button class="text-btn" type="button" data-app-display-reset>기본값으로</button>
        <button class="save" type="button" data-app-display-save ${changed ? "" : "disabled"}>저장하기</button>
      </div>
    </div>
    <div class="ad-layout">
      <div class="ad-settings">
        ${group("home", "홈", [
          adRow("무엇을 먼저 보여 줄까요?", "homeOrder", "pick", { options: [["rare-first", "레어 먼저"], ["normal-first", "일반 먼저"]] }),
          adRow("레어 상품을 몇 개까지 보여 줄까요?", "rareHomeMax", "num", { attrs: 'min="1" max="30"', unit: "개", help: "나머지는 전체보기에서 보여요" }),
          adRow("레어 상품을 자동으로 넘길까요?", "rareAutoSlide", "yes", { on: "자동으로 넘겨요", off: "넘기지 않아요" }),
          d.rareAutoSlide ? adRow("몇 초마다 넘길까요?", "rareSlideSeconds", "num", { attrs: 'min="2" max="15"', unit: "초" }) : "",
          adRow("일반 상품을 한 번에 몇 개 보여 줄까요?", "normalPageSize", "num", { attrs: 'min="1" max="20"', unit: "개", help: "더보기를 누르면 그만큼 더 보여요" }),
          adRow("레어 전체보기에서 한 번에 몇 개 보여 줄까요?", "rarePageSize", "num", { attrs: 'min="2" max="30" step="2"', unit: "개", help: "두 줄로 보여서 짝수로 적어요" }),
          adRow("레어 상품에 '특전 N종'을 보여 줄까요?", "showRareKinds", "yes"),
          adRow("일반 상품에 '포토카드 N종'을 보여 줄까요?", "showNormalKinds", "yes"),
          adRow("레어 상품이 몇 장 이하로 남으면 알려 줄까요?", "lowStock", "num", { attrs: 'min="1"', unit: "장 이하", help: "상품마다 따로 정한 값이 있으면 그 값을 써요" }),
          adRow("그때 보여 줄 문구", "lowStockLabel", "text"),
        ])}
        ${group("artist", "가수 화면", [
          adRow("무엇을 먼저 보여 줄까요?", "artistOrder", "pick", { options: [["normal-first", "일반 먼저"], ["rare-first", "레어 먼저"]] }),
          adRow("상품에 'N종'을 보여 줄까요?", "showArtistKinds", "yes"),
        ])}
        ${group("detail", "상품 상세", [
          adRow("일반 상품에서 다 나간 카드에 '품절'을 보여 줄까요?", "showNormalCardSoldout", "yes"),
          adRow("레어 상품에서 다 나간 카드에 '품절'을 보여 줄까요?", "showRareCardSoldout", "yes"),
        ])}
        ${group("text", "제목과 설명", [
          adRow("레어 구역 제목", "rareTitle", "text"),
          adRow("레어 구역 설명", "rareSub", "text", { help: "비우면 안 보여요" }),
          adRow("일반 구역 제목", "normalTitle", "text"),
          adRow("일반 구역 설명", "normalSub", "text", { help: "비우면 안 보여요" }),
          adRow("스페셜 상품 이름", "superTitle", "text", { help: "스페셜 상품이 생기면 쓰여요" }),
        ])}
      </div>
      <div class="ad-side">
        <div class="filters">${tabs.map(([id, label]) => `<button type="button" class="${adTab === id ? "on" : ""}" data-ad-tab="${id}">${label}</button>`).join("")}</div>
        <div class="ad-phone">${adPreview(adSample())}</div>
        <p class="ad-note">미리보기예요. 상품 이름과 가격은 예시예요.</p>
      </div>
    </div>`;
}

// ── 상품 이미지(판매 상품 편집 화면 아래) ──
function bundleShelfSection(product) {
  const group = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).find((entry) => entry.id === product.id);
  const custom = product.shelfCovers;
  const autoCovers = [...new Set(bundlePacks(product).map((item) => item.cover).filter(Boolean))];
  const fallback = group?.shelfCovers?.length ? group.shelfCovers : group?.covers?.length ? group.covers : autoCovers;
  const list = custom.length ? custom : fallback;
  return `
    <section class="policy-block">
      <h3>선반 이미지 <small>앨범 실물 비율 · 최대 5장</small></h3>
      <div class="insight-shelf">${list.map((src, index) => `
        <figure>
          <img src="${esc(insightImg(src))}" alt="" />
          ${custom.length ? `
          <div>
            <button type="button" class="text-btn" data-shelf-move="${index}" data-dir="-1" ${index === 0 ? "disabled" : ""}>◀</button>
            <button type="button" class="text-btn" data-shelf-remove="${index}" data-ask-delete>빼기</button>
            <button type="button" class="text-btn" data-shelf-move="${index}" data-dir="1" ${index === list.length - 1 ? "disabled" : ""}>▶</button>
          </div>` : ""}
        </figure>`).join("")}
        ${list.length < 5 ? `<label class="insight-add">+ 이미지 올리기<input type="file" accept="image/png,image/webp" data-shelf-add hidden /></label>` : ""}
      </div>
      <p class="hint">${custom.length ? "올린 이미지를 쓰고 있어요." : "지금은 자동(묶인 앨범 이미지)이에요. 하나라도 올리면 올린 이미지로 바뀌어요."}
        규칙: <b>모든 앨범을 같은 정사각 투명 PNG에 같은 축척으로, 바닥을 아래에 맞춰</b> 저장해 주세요.
        ${custom.length ? `<button type="button" class="text-btn" data-shelf-reset>자동으로 되돌리기</button>` : ""}</p>
    </section>`;
}

// 대표 이미지는 기본이 자동이다(앱 rareBacks와 같은 규칙: 행사마다 한 장씩, 모자라면 앞에서부터 채움).
// 바꾸고 싶을 때만 '직접 고르기'로 3장까지 체크한다. 순서는 정하지 않는다(구성 순서대로 나온다).
function bundleCardsInOrder(product) {
  const seen = new Set();
  return bundlePacks(product).flatMap((item) => item.cards.map((card) => ({ ...card, unitId: item.id })))
    .filter((card) => card.back && !seen.has(card.back) && seen.add(card.back));
}

function autoHeroBacks(product, max = 3) {
  const cards = bundleCardsInOrder(product);
  const out = [];
  const units = new Set();
  cards.forEach((card) => {
    if (!units.has(card.unitId)) {
      units.add(card.unitId);
      out.push(card.back);
    }
  });
  cards.forEach((card) => {
    if (out.length < max && !out.includes(card.back)) out.push(card.back);
  });
  return out.slice(0, max);
}

let heroPicking = false;
function bundleHeroSection(product) {
  const cards = bundleCardsInOrder(product);
  const manual = product.heroBacks.length > 0;
  const shown = manual ? product.heroBacks : autoHeroBacks(product);
  const thumb = (src) => cards.find((card) => card.back === src);
  const current = shown.map((src) => {
    const card = thumb(src);
    return cardPair({ front: insightImg(card?.front || ""), back: insightImg(src), stock: card?.stock }, [card?.code, card?.member].filter(Boolean).join(" · "));
  }).join("");
  return `
    <section class="policy-block">
      <h3>대표 이미지 <small>${manual ? "직접 고른 카드" : "자동"} · 앱 부채꼴에는 이 카드들의 뒷면이 나와요</small></h3>
      <div class="hero-row">${current || `<p class="empty">행사를 먼저 넣어 주세요.</p>`}</div>
      <p class="hint">${manual ? `<button type="button" class="text-btn" data-hero-reset>자동으로 되돌리기</button>` : "행사마다 한 장씩 자동으로 골라요. 그대로 두면 돼요."}
        <button type="button" class="text-btn" data-hero-picking>${heroPicking ? "고르기 닫기" : "직접 고르기"}</button></p>
      ${heroPicking ? `
      <p class="hint">3장까지 체크해요. 뒷면이 겹치지 않게 골라 주세요. 순서는 구성 순서대로 자동이에요.</p>
      <div class="insight-backs">${cards.map((card) => {
        const on = product.heroBacks.includes(card.back);
        return `<button type="button" class="insight-back${on ? " on" : ""}" data-hero="${esc(card.back)}">
          ${cardPair({ ...card, front: insightImg(card.front || ""), back: insightImg(card.back) }, [card.code, card.member].filter(Boolean).join(" · "))}
          ${on ? "<b>✓</b>" : ""}</button>`;
      }).join("")}</div>` : ""}
    </section>`;
}

function openBundle() {
  return products.find((entry) => entry.id === bundleId);
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  const product = screen === "bundles" ? openBundle() : null;
  if (target.hasAttribute("data-insight-demo")) {
    insightDemoStats();
    toast("예시 숫자를 채웠어요. '집계 지우기'로 지울 수 있어요.");
  } else if (target.hasAttribute("data-insight-clear")) {
    Data.remove("stats");
    toast("집계를 지웠어요.");
  } else if (target.dataset.adTab) {
    adTab = target.dataset.adTab;
  } else if (target.hasAttribute("data-app-display-save")) {
    Data.put("display", appDisplayDraft || displaySetting());
    toast("화면 설정을 저장했어요.");
  } else if (target.hasAttribute("data-app-display-revert")) {
    appDisplayDraft = null;
    toast("저장된 설정으로 되돌렸어요.");
  } else if (target.hasAttribute("data-app-display-reset")) {
    appDisplayDraft = { ...DEFAULT_DISPLAY };
    toast("기본값을 불러왔어요. 저장을 눌러야 반영돼요.");
  } else if (target.hasAttribute("data-hero-picking")) {
    heroPicking = !heroPicking;
  } else if (product && target.dataset.hero) {
    const src = target.dataset.hero;
    const set = new Set(product.heroBacks);
    if (set.has(src)) set.delete(src);
    else if (set.size < 3) set.add(src);
    else {
      toast("3장까지예요. 하나를 먼저 빼 주세요.");
      return;
    }
    // 순서는 구성 순서대로 맞춘다.
    product.heroBacks = bundleCardsInOrder(product).map((card) => card.back).filter((back) => set.has(back));
  } else if (product && target.hasAttribute("data-hero-reset")) {
    product.heroBacks = [];
  } else if (product && target.dataset.shelfMove != null) {
    const list = product.shelfCovers;
    const index = Number(target.dataset.shelfMove);
    const next = index + Number(target.dataset.dir);
    [list[index], list[next]] = [list[next], list[index]];
  } else if (product && target.dataset.shelfRemove != null) {
    product.shelfCovers.splice(Number(target.dataset.shelfRemove), 1);
  } else if (product && target.hasAttribute("data-shelf-reset")) {
    product.shelfCovers = [];
  } else {
    return;
  }
  render();
});

document.addEventListener("change", async (event) => {
  const el = event.target;
  // 고친 줄이 속한 묶음의 미리보기로 바꿔 준다(제목·설명은 홈에서 보인다).
  const adSec = el.closest("[data-ad-sec]")?.dataset.adSec;
  if (adSec && (el.dataset.appDisplay || el.dataset.appDisplayYes)) adTab = adSec === "text" ? "home" : adSec;
  if (el.dataset.appDisplay) {
    appDisplayDraft[el.dataset.appDisplay] = el.type === "number" ? Math.max(1, Number(el.value) || 1) : el.value;
    render();
  } else if (el.dataset.appDisplayYes) {
    appDisplayDraft[el.dataset.appDisplayYes] = el.value === "1";
    render();
  } else if (el.matches("[data-insight-period]")) {
    insightPeriod = el.value;
    render();
  } else if (el.matches("[data-insight-rank]")) {
    insightRank = el.value;
    render();
  } else if (el.hasAttribute("data-shelf-add") && el.files?.[0]) {
    const product = openBundle();
    if (!product) return;
    if (!product.shelfCovers.length) {
      const group = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).find((entry) => entry.id === product.id);
      product.shelfCovers = [...(group?.shelfCovers || [])];
    }
    product.shelfCovers.push(await insightReadImage(el.files[0], 600, "image/png"));
    product.shelfCovers = product.shelfCovers.slice(0, 5);
    render();
  }
});


// ── 판매 상품 안의 뽑기 확률(2026-12-10 사용자: 메뉴로 따로 빼지 말고 상품마다) ──
// 상품 편집 화면 오른쪽 칸. '기본 규칙 따름' 또는 '이 상품만 따로' + 이 상품 카드별 확률표.
let productDrawDraft = null; // { id, own, rule }
function productDrawSheet(product) {
  if (!productDrawDraft || productDrawDraft.id !== product.id) productDrawDraft = { id: product.id, own: Data.drawRuleOwn(product.id), rule: Data.drawRule(product.id) };
  const draft = productDrawDraft;
  const rule = draft.own ? draft.rule : Data.drawRule();
  const changed = draft.own !== Data.drawRuleOwn(product.id) || (draft.own && JSON.stringify(draft.rule) !== JSON.stringify(Data.drawRule(product.id)));
  const pool = drawRulePool(product);
  const chances = Data.drawChances(pool, rule).sort((a, b) => b.chance - a.chance);
  const pct = (value) => `${(value * 100).toFixed(value && value < 0.001 ? 3 : 1)}%`;
  const gradeName = (id) => (RARITY_LABEL[id] || id).split(" ")[0];
  const grades = Object.keys(RARITY_LABEL).filter((id) => pool.some((card) => (card.rarity || "NORMAL") === id));
  const byGrade = grades.map((id) => ({ id, kinds: chances.filter((entry) => (entry.card.rarity || "NORMAL") === id).length, chance: chances.filter((entry) => (entry.card.rarity || "NORMAL") === id).reduce((sum, entry) => sum + entry.chance, 0) }));
  return `<h3>뽑기 확률</h3>
    <div class="pdraw-mode oseg" role="group" aria-label="확률 규칙">
      <button type="button" class="${draft.own ? "" : "on"}" data-pdraw-own="0">기본 규칙 따름</button>
      <button type="button" class="${draft.own ? "on" : ""}" data-pdraw-own="1">이 상품만 따로</button>
    </div>
    <p class="hint">${draft.own ? "이 상품에만 쓰는 규칙이에요." : `모든 상품이 같이 쓰는 기본 규칙이에요. <button type="button" class="text-btn" data-menu="draw-rule">기본 규칙 바꾸기 ›</button>`}</p>
    ${grades.length <= 1 ? `<p class="hint">이 상품은 등급이 하나(${esc(gradeName(grades[0] || "NORMAL"))})라 등급 가중치는 없어요.</p>` : ""}
    ${`<div class="pdraw-fields">
      ${(grades.length > 1 ? grades : []).map((id) => `<label>${esc(gradeName(id))} 가중치<input type="number" min="0" max="${Data.drawWeightMax}" step="0.1" data-pdraw-rarity="${id}" value="${esc(String(rule.rarity[id] ?? 1))}" ${draft.own ? "" : "disabled"} /></label>`).join("")}
      <label>남은 장수 반영<select data-pdraw-bystock ${draft.own ? "" : "disabled"}><option value="0" ${rule.byStock ? "" : "selected"}>종류별 같은 확률</option><option value="1" ${rule.byStock ? "selected" : ""}>많이 남은 카드가 잘 나옴</option></select></label>
    </div>`}
    <p class="hint">뽑을 수 있는 카드 <b>${chances.length}</b>종${byGrade.length > 1 ? byGrade.filter((row) => row.kinds).map((row) => ` · ${esc(gradeName(row.id))} 합계 <b>${pct(row.chance)}</b>`).join("") : ""}${pool.length - chances.length > 0 ? ` · 재고 0장 ${pool.length - chances.length}종 빠짐` : ""}</p>
    <div class="table-wrap"><table class="order-table draw-table">
      <thead><tr><th>관리번호</th><th>멤버</th><th>등급</th><th>남은</th><th>확률</th></tr></thead>
      <tbody>${chances.map(({ card, chance }) => `<tr><td class="id">${esc(card.code || card.no || "")}</td><td>${esc(card.member || "미확인")}</td><td>${esc(gradeName(card.rarity || "NORMAL"))}</td><td class="num">${card.stock === "" || card.stock == null ? "—" : `${esc(String(card.stock))}장`}</td><td class="num"><b>${pct(chance)}</b></td></tr>`).join("") || `<tr><td class="empty" colspan="5">뽑을 수 있는 카드가 없어요.</td></tr>`}</tbody>
    </table></div>
    <div class="ochips"><button class="save" type="button" data-pdraw-save ${changed ? "" : "disabled"}>확률 저장</button></div>`;
}
document.addEventListener("click", (event) => {
  const own = event.target.closest("[data-pdraw-own]");
  if (own && productDrawDraft) { productDrawDraft.own = own.dataset.pdrawOwn === "1"; if (productDrawDraft.own && !Data.drawRuleOwn(productDrawDraft.id)) productDrawDraft.rule = Data.drawRule(); render(); return; }
  if (event.target.closest("[data-pdraw-save]") && productDrawDraft) {
    Data.saveDrawProduct(productDrawDraft.id, productDrawDraft.own ? productDrawDraft.rule : null);
    toast(productDrawDraft.own ? "이 상품의 뽑기 확률을 저장했어요" : "이 상품은 기본 규칙을 따라요");
    productDrawDraft = null;
    render();
  }
});
document.addEventListener("change", (event) => {
  const t = event.target;
  if (!productDrawDraft?.own) return;
  if (t.dataset.pdrawRarity !== undefined) { const v = Number(t.value); productDrawDraft.rule.rarity[t.dataset.pdrawRarity] = Number.isFinite(v) && v >= 0 ? Math.min(v, Data.drawWeightMax) : 1; render(); }
  else if (t.dataset.pdrawBystock !== undefined) { productDrawDraft.rule.byStock = t.value === "1"; render(); }
});
