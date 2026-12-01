/* 새 관리자 1단계: 상품(일반 랜덤 / 레어 특전) + 인기 상품.
   데이터는 store.js의 loadStore/saveStore로만 읽고 쓴다. */

let store = loadStore();
let page = "products";
let tab = "random"; // random | rare
let editId = "";
let dirty = false;
let period = "7d";
let rankBy = "sale";

const main = document.getElementById("main");

// ── 공용 ──
function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.hidden = true;
  }, 1800);
}

function artistLabel(id) {
  return (typeof ARTISTS !== "undefined" ? ARTISTS : []).find((artist) => artist.id === id)?.name || id || "미분류";
}

function packById(id) {
  return store.packs.find((entry) => entry.id === id);
}

function productName(item) {
  if (item.displayName) return item.displayName;
  return `${artistLabel(item.artistId)} ${item.line === "rare" ? "Rare" : ""} Photocard`.replace(/\s+/g, " ");
}

function stockOf(item) {
  return item.cards.reduce((sum, card) => sum + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0);
}

function img(src) {
  if (!src) return "";
  if (/^(data:|https?:|blob:|\/)/.test(src)) return src;
  return `/assets/photocards/${src}`;
}

function linePacks(line) {
  return store.packs.filter((item) => !item.deletedAt && item.line === line).sort((a, b) => a.sort - b.sort);
}

function markDirty() {
  dirty = true;
  const bar = document.getElementById("savebar");
  if (bar) bar.classList.add("on");
}

// 파일을 줄여서 data URL로. 선반 이미지는 투명 PNG를 그대로 살린다.
function readImage(file, max, type) {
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

// ── 집계 ──
const PERIODS = [
  ["1d", "오늘", 1],
  ["7d", "최근 7일", 7],
  ["30d", "최근 30일", 30],
  ["all", "전체", 0],
];

function statsBy(periodId) {
  const days = PERIODS.find((entry) => entry[0] === periodId)?.[2] || 0;
  const since = days ? Date.now() - days * 86400000 : 0;
  const map = new Map();
  loadStats().forEach((event) => {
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

function rate(row) {
  if (!row || !row.view) return "—";
  return `${((row.sale / row.view) * 100).toFixed(1)}%`;
}

// ── 상품 목록 ──
function renderProducts() {
  const items = linePacks(tab);
  const stats = statsBy(period);
  const rows = items.map((item, index) => {
    const row = stats.get(item.id) || {};
    const thumb = item.line === "rare"
      ? (item.heroBacks[0] || item.cards.find((card) => card.back)?.back)
      : (item.shelfCovers[0] || item.cover);
    const left = stockOf(item);
    return `
      <tr data-edit="${esc(item.id)}">
        <td class="order">
          <button type="button" data-move="${esc(item.id)}" data-dir="-1" ${index === 0 ? "disabled" : ""} aria-label="위로">▲</button>
          <button type="button" data-move="${esc(item.id)}" data-dir="1" ${index === items.length - 1 ? "disabled" : ""} aria-label="아래로">▼</button>
        </td>
        <td>${thumb ? `<img class="thumb ${item.line}" src="${esc(img(thumb))}" alt="" />` : `<span class="thumb empty"></span>`}</td>
        <td><b>${esc(artistLabel(item.artistId))}</b><small>${esc(productName(item))}</small></td>
        <td class="num">${Number(item.price || 0).toLocaleString("ko-KR")} TP</td>
        <td class="num stock-cell">${left}장${item.line === "rare" && left > 0 && left <= (Number(item.lowStock) || Number(displaySetting().lowStock) || DEFAULT_LOW_STOCK) ? `<em class="stock-flag low">● ${esc(displaySetting().lowStockLabel)}</em>` : ""}${left === 0 ? `<em class="stock-flag out">품절</em>` : ""}</td>
        <td>${esc(SALE_STATES.find((entry) => entry[0] === item.status)?.[1] || item.status)}</td>
        <td>${item.home ? "노출" : `<em class="tag">미노출</em>`}</td>
        <td class="num">${(row.view || 0).toLocaleString()}</td>
        <td class="num">${(row.sold || 0).toLocaleString()}장</td>
        <td class="num">${rate(row)}</td>
      </tr>`;
  }).join("");
  main.innerHTML = `
    <header class="head">
      <div>
        <h1>상품</h1>
        <p class="sub">홈 노출 순서는 ▲▼로 바꿔요. 줄을 누르면 상품 설정이 열려요.</p>
      </div>
      <label class="period">집계 기간 ${periodSelect()}</label>
    </header>
    <div class="tabs">
      <button type="button" data-tab="random" class="${tab === "random" ? "on" : ""}">일반 랜덤 <small>${linePacks("random").length}</small></button>
      <button type="button" data-tab="rare" class="${tab === "rare" ? "on" : ""}">레어 특전 <small>${linePacks("rare").length}</small></button>
    </div>
    <table class="list">
      <thead><tr><th>순서</th><th></th><th>상품</th><th class="num">가격</th><th class="num">재고</th><th>판매</th><th>홈</th><th class="num">조회</th><th class="num">판매 장수</th><th class="num">전환율</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="10" class="empty">상품이 없어요.</td></tr>`}</tbody>
    </table>
    ${savebar()}`;
}

function periodSelect() {
  return `<select data-period>${PERIODS.map(([id, label]) => `<option value="${id}" ${id === period ? "selected" : ""}>${label}</option>`).join("")}</select>`;
}

function savebar() {
  return `
    <div class="savebar${dirty ? " on" : ""}" id="savebar">
      <span>저장하지 않은 변경이 있어요.</span>
      <button type="button" data-revert>되돌리기</button>
      <button type="button" class="primary" data-save>저장</button>
    </div>`;
}

// ── 상품 설정 ──
function renderEditor() {
  const item = packById(editId);
  if (!item) {
    editId = "";
    renderProducts();
    return;
  }
  const rare = item.line === "rare";
  const units = unitsOf(item);
  const unitOptions = (selected) => [`<option value="">묶음 없음</option>`, ...units.map((unit) => `<option value="${esc(unit.id)}" ${unit.id === selected ? "selected" : ""}>${esc(unitLabel(unit))}</option>`)].join("");
  main.innerHTML = `
    <header class="head">
      <div>
        <button type="button" class="back" data-back>← 상품 목록</button>
        <h1>${esc(artistLabel(item.artistId))} <span class="line ${item.line}">${rare ? "레어 특전" : "일반 랜덤"}</span></h1>
        <p class="sub">${esc(productName(item))}</p>
      </div>
    </header>

    <section class="box">
      <h2>기본</h2>
      <div class="grid">
        <label>상품명<input data-f="displayName" value="${esc(item.displayName || "")}" placeholder="${esc(productName({ ...item, displayName: "" }))}" /></label>
        <label>가격 (TP)<input data-f="price" type="number" min="0" step="100" value="${Number(item.price || 0)}" /></label>
        <label>판매 상태<select data-f="status">${SALE_STATES.map(([id, label]) => `<option value="${id}" ${id === item.status ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label>홈 노출<select data-f="home"><option value="1" ${item.home ? "selected" : ""}>노출</option><option value="0" ${item.home ? "" : "selected"}>미노출</option></select></label>
        ${rare ? `<label>소량 재고 기준<span class="unit"><input data-f="lowStock" type="number" min="1" value="${Number(item.lowStock) || Number(displaySetting().lowStock) || DEFAULT_LOW_STOCK}" /><em>장 이하</em></span></label>` : ""}
      </div>
      <p class="hint">재고가 0이 되면 판매 상태와 상관없이 앱에 품절로 보여요.${rare ? " 레어는 남은 장수 대신 기준 이하일 때 '소량 재고'만 보여요." : ""}</p>
    </section>

    ${rare ? heroSection(item) : shelfSection(item)}

    <section class="box">
      <h2>구성 묶음 <small>특전 종류·판매처를 정하면 앱의 특전 뱃지와 구성 묶음이 바뀌어요</small></h2>
      <table class="units">
        <thead><tr><th>묶음 이름 (앱 구성 제목)</th><th>특전 종류</th><th>판매처</th><th class="num">카드</th><th>앱 뱃지 미리보기</th></tr></thead>
        <tbody>${units.map((unit) => `
          <tr>
            <td><input data-unit="${esc(unit.id)}" data-uf="name" value="${esc(unit.name || "")}" /></td>
            <td><select data-unit="${esc(unit.id)}" data-uf="badge">${PERK_TYPES.map((type) => `<option value="${esc(type.id)}" ${type.id === (unit.badge || "") ? "selected" : ""}>${type.label}</option>`).join("")}</select></td>
            <td><input data-unit="${esc(unit.id)}" data-uf="eventName" value="${esc(unit.eventName || "")}" placeholder="예: 에버라인, YES24, 위드뮤" /></td>
            <td class="num">${item.cards.filter((card) => card.unitId === unit.id).length}</td>
            <td>${chipPreview(unit)}</td>
          </tr>`).join("")}</tbody>
      </table>
      <button type="button" class="ghost" data-add-unit>+ 묶음 추가</button>
    </section>

    <section class="box">
      <h2>카드 <small>${item.cards.length}종 · 재고 ${stockOf(item)}장</small></h2>
      <table class="cards">
        <thead><tr><th>P번호</th><th>앞면</th><th>뒷면</th><th>멤버</th><th>등급</th><th>현재 재고</th><th>구성 묶음</th><th></th></tr></thead>
        <tbody>${item.cards.map((card, index) => `
          <tr>
            <td><input class="code" data-card="${index}" data-cf="code" value="${esc(card.code || "")}" placeholder="P000" /></td>
            <td>${faceCell(card.front, index, "front")}</td>
            <td>${faceCell(card.back, index, "back")}</td>
            <td><input data-card="${index}" data-cf="member" value="${esc(card.member || "")}" /></td>
            <td><select data-card="${index}" data-cf="rarity">${(typeof RARITIES !== "undefined" ? RARITIES : ["NORMAL", "RARE"]).map((value) => `<option value="${value}" ${value === (card.rarity || "NORMAL") ? "selected" : ""}>${esc((typeof RARITY_LABEL !== "undefined" && RARITY_LABEL[value]) || value)}</option>`).join("")}</select></td>
            <td><input class="stock" data-card="${index}" data-cf="stock" type="number" min="0" value="${Number(card.stock) || 0}" /></td>
            <td><select data-card="${index}" data-cf="unitId">${unitOptions(card.unitId)}</select></td>
            <td><button type="button" class="text danger" data-remove-card="${index}">빼기</button></td>
          </tr>`).join("")}</tbody>
      </table>
      <button type="button" class="ghost" data-add-card>+ 카드 추가</button>
    </section>
    ${savebar()}`;
}

function unitLabel(unit) {
  const badge = unit.badge ? ` · ${unit.badge}` : "";
  const seller = unit.eventName ? ` · ${unit.eventName}` : "";
  return `${unit.name || unit.id}${badge}${seller}`;
}

// 앱 rareBadgeLabels와 같은 규칙으로 뱃지 글자를 만든다.
function chipText(unit) {
  if (!unit.badge) return "";
  if (unit.badge === "특전") return unit.eventName && unit.eventName !== "판매처 미확인" ? `${unit.eventName} 특전` : "특전";
  return [unit.eventName, unit.badge].filter(Boolean).join(" ");
}

function chipPreview(unit) {
  const text = chipText(unit);
  return text ? `<span class="chip">${esc(text)}</span>` : `<span class="muted">뱃지 없음 (앨범 수록)</span>`;
}

function faceCell(src, index, face) {
  return `
    <label class="face">
      ${src ? `<img src="${esc(img(src))}" alt="" />` : `<span class="face-empty">없음</span>`}
      <input type="file" accept="image/*" data-face="${face}" data-face-index="${index}" hidden />
    </label>`;
}

function shelfSection(item) {
  const group = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).find((entry) => entry.id === item.id);
  const custom = item.shelfCovers;
  const fallback = group?.shelfCovers?.length ? group.shelfCovers : group?.covers || [];
  const list = custom.length ? custom : fallback;
  return `
    <section class="box">
      <h2>선반 이미지 <small>앨범 실물 비율 · 최대 5장</small></h2>
      <div class="shelf">${list.map((src, index) => `
        <figure>
          <img src="${esc(img(src))}" alt="" />
          ${custom.length ? `
          <div class="mini">
            <button type="button" data-shelf-move="${index}" data-dir="-1" ${index === 0 ? "disabled" : ""}>◀</button>
            <button type="button" data-shelf-remove="${index}">빼기</button>
            <button type="button" data-shelf-move="${index}" data-dir="1" ${index === list.length - 1 ? "disabled" : ""}>▶</button>
          </div>` : ""}
        </figure>`).join("")}
        ${list.length < 5 ? `<label class="add-shelf">+ 이미지 올리기<input type="file" accept="image/png,image/webp" data-shelf-add hidden /></label>` : ""}
      </div>
      <p class="hint">${custom.length ? "관리자에서 올린 이미지를 쓰고 있어요." : "지금은 기본 이미지예요. 하나라도 올리면 올린 이미지로 바뀌어요."}
        이미지 규칙: <b>모든 앨범을 같은 정사각 투명 PNG(예: 1200×1200)에 같은 축척으로, 바닥을 아래에 맞춰</b> 저장해 주세요. 그래야 선반에서 크기 차이가 실물처럼 보여요.
        ${custom.length ? `<button type="button" class="text" data-shelf-reset>기본 이미지로 되돌리기</button>` : ""}</p>
    </section>`;
}

function heroSection(item) {
  const backs = [...new Set(item.cards.map((card) => card.back).filter(Boolean))];
  const picked = item.heroBacks;
  return `
    <section class="box">
      <h2>대표 이미지 <small>홈·상세 부채꼴에 쓸 특전 뒷면 3장 · 누른 순서대로</small></h2>
      <div class="backs">${backs.map((src) => {
        const order = picked.indexOf(src);
        return `<button type="button" class="back-pick${order >= 0 ? " on" : ""}" data-hero="${esc(src)}"><img src="${esc(img(src))}" alt="" />${order >= 0 ? `<b>${order + 1}</b>` : ""}</button>`;
      }).join("")}</div>
      <p class="hint">${picked.length ? `${picked.length}장 골랐어요.` : "고르지 않으면 특전 종류별로 한 장씩 자동으로 골라요."} 앞면은 구매 전에 보여 주지 않아서 뒷면만 고를 수 있어요.
        ${picked.length ? `<button type="button" class="text" data-hero-reset>자동으로 되돌리기</button>` : ""}</p>
    </section>`;
}

// ── 인기 상품 ──
function renderPopular() {
  const stats = statsBy(period);
  const items = store.packs.filter((item) => !item.deletedAt).map((item) => ({ item, row: stats.get(item.id) || { view: 0, buy: 0, sale: 0, sold: 0 } }));
  const key = { sale: (entry) => entry.row.sold, view: (entry) => entry.row.view, rate: (entry) => (entry.row.view ? entry.row.sale / entry.row.view : -1) }[rankBy];
  items.sort((a, b) => key(b) - key(a));
  const total = items.reduce((sum, entry) => ({ view: sum.view + entry.row.view, sold: sum.sold + entry.row.sold }), { view: 0, sold: 0 });
  const max = Math.max(1, ...items.map(key));
  main.innerHTML = `
    <header class="head">
      <div>
        <h1>인기 상품</h1>
        <p class="sub">손님 개인 정보 없이 상품별 합계만 봐요. 조회 = 상세를 연 횟수, 판매 장수 = 결제된 카드 수, 전환율 = 결제 건수 ÷ 조회.</p>
      </div>
      <div class="tools">
        <label class="period">기간 ${periodSelect()}</label>
        <label class="period">순위 기준
          <select data-rank>
            <option value="sale" ${rankBy === "sale" ? "selected" : ""}>판매 장수</option>
            <option value="view" ${rankBy === "view" ? "selected" : ""}>조회</option>
            <option value="rate" ${rankBy === "rate" ? "selected" : ""}>전환율</option>
          </select>
        </label>
      </div>
    </header>
    <div class="kpis">
      <div><span>조회</span><b>${total.view.toLocaleString()}</b></div>
      <div><span>판매 장수</span><b>${total.sold.toLocaleString()}장</b></div>
      <div><span>상품</span><b>${items.length}개</b></div>
    </div>
    <table class="list rank">
      <thead><tr><th class="num">순위</th><th>상품</th><th>구분</th><th class="bar-col"></th><th class="num">조회</th><th class="num">뽑기 클릭</th><th class="num">판매 장수</th><th class="num">전환율</th></tr></thead>
      <tbody>${items.map((entry, index) => `
        <tr data-edit="${esc(entry.item.id)}">
          <td class="num">${index + 1}</td>
          <td><b>${esc(artistLabel(entry.item.artistId))}</b><small>${esc(productName(entry.item))}</small></td>
          <td><span class="line ${entry.item.line}">${entry.item.line === "rare" ? "레어" : "일반"}</span></td>
          <td class="bar-col"><i class="bar" style="width:${Math.max(0, (key(entry) / max) * 100)}%"></i></td>
          <td class="num">${entry.row.view.toLocaleString()}</td>
          <td class="num">${entry.row.buy.toLocaleString()}</td>
          <td class="num">${entry.row.sold.toLocaleString()}장</td>
          <td class="num">${rate(entry.row)}</td>
        </tr>`).join("")}</tbody>
    </table>
    <p class="hint">지금 숫자는 <b>이 브라우저에서 손님 앱을 쓴 기록</b>만이에요. 실제 손님 전체 수치는 서버가 붙어야 모여요.
      <button type="button" class="text" data-demo-stats>예시 숫자 채우기</button>
      <button type="button" class="text danger" data-clear-stats>집계 지우기</button></p>`;
}

// ── 화면 설정 ──
// 손님 앱 홈·가수 페이지·상세의 문구와 표시 여부. 저장 키 DISPLAY_KEY(shared/common.js).
let displayDraft = null;
const DISPLAY_TEXTS = [
  ["rareTitle", "레어 섹션 제목", "홈·전체보기·가수 페이지"],
  ["rareSub", "레어 섹션 설명", "비우면 안 보여요"],
  ["normalTitle", "일반 섹션 제목", "홈·가수 페이지"],
  ["normalSub", "일반 섹션 설명", "비우면 안 보여요"],
  ["superTitle", "희귀 상품 이름", "희귀 상품이 생기면 쓰여요"],
  ["lowStockLabel", "적게 남았을 때 문구", "RARE 띠 아래"],
];
const DISPLAY_SWITCHES = [
  ["showRareKinds", "레어 목록에 '특전 N종' 보이기"],
  ["showNormalKinds", "일반 목록에 '포토카드 N종' 보이기"],
  ["showArtistKinds", "가수 페이지 배너에 'N종' 보이기"],
  ["showNormalCardSoldout", "일반 상세 구성에서 다 나간 카드에 '품절' 표시"],
  ["showRareCardSoldout", "레어 상세 구성에서 다 나간 카드에 '품절' 표시"],
  ["rareAutoSlide", "홈 레어 목록 자동 넘김"],
];

function renderDisplay() {
  if (!displayDraft) displayDraft = displaySetting();
  const d = displayDraft;
  main.innerHTML = `
    <header class="head">
      <div>
        <h1>화면 설정</h1>
        <p class="sub">손님 앱의 문구와 표시 여부를 바꿔요. 저장하면 같은 브라우저의 손님 앱에 바로 반영돼요.</p>
      </div>
    </header>
    <section class="box">
      <h2>문구</h2>
      <div class="grid">${DISPLAY_TEXTS.map(([key, label, help]) => `
        <label>${label}<input data-display="${key}" value="${esc(d[key] ?? "")}" placeholder="${esc(DEFAULT_DISPLAY[key] || "")}" /><small class="muted">${help}</small></label>`).join("")}
      </div>
    </section>
    <section class="box">
      <h2>표시</h2>
      <div class="switches">${DISPLAY_SWITCHES.map(([key, label]) => `
        <label class="switch-row"><input type="checkbox" data-display-flag="${key}" ${d[key] ? "checked" : ""} /><span>${label}</span></label>`).join("")}
      </div>
      <div class="grid" style="margin-top:14px">
        <label>레어 '${esc(d.lowStockLabel)}' 기본 기준<span class="unit"><input data-display="lowStock" type="number" min="1" value="${Number(d.lowStock) || 5}" /><em>장 이하</em></span><small class="muted">상품 설정에서 따로 정한 값이 있으면 그 값이 먼저예요.</small></label>
        <label>홈 레어 목록 최대 개수<span class="unit"><input data-display="rareHomeMax" type="number" min="1" max="30" value="${Number(d.rareHomeMax) || 10}" /><em>개</em></span><small class="muted">넘는 상품은 '전체보기'에서 보여요.</small></label>
        <label>홈 일반 목록 한 번에<span class="unit"><input data-display="normalPageSize" type="number" min="1" max="20" value="${Number(d.normalPageSize) || 5}" /><em>개씩</em></span><small class="muted">'더보기'를 누르면 그만큼 더 보여요.</small></label>
        <label>레어 전체보기 한 번에<span class="unit"><input data-display="rarePageSize" type="number" min="2" max="30" step="2" value="${Number(d.rarePageSize) || 6}" /><em>개씩</em></span><small class="muted">2열이라 짝수로 맞춰요(홀수는 한 개 올림).</small></label>
        <label>자동 넘김 간격<span class="unit"><input data-display="rareSlideSeconds" type="number" min="2" max="15" value="${Number(d.rareSlideSeconds) || 3}" /><em>초</em></span></label>
        <label>홈 섹션 순서<select data-display="homeOrder"><option value="rare-first" ${d.homeOrder !== "normal-first" ? "selected" : ""}>레어 위 · 일반 아래</option><option value="normal-first" ${d.homeOrder === "normal-first" ? "selected" : ""}>일반 위 · 레어 아래</option></select></label>
        <label>가수 페이지 순서<select data-display="artistOrder"><option value="normal-first" ${d.artistOrder !== "rare-first" ? "selected" : ""}>일반 → 레어</option><option value="rare-first" ${d.artistOrder === "rare-first" ? "selected" : ""}>레어 → 일반</option></select></label>
      </div>
    </section>
    <p class="hint"><button type="button" class="text" data-display-reset>기본값으로 되돌리기</button></p>
    <div class="savebar on">
      <span>화면 설정은 '저장'을 눌러야 반영돼요.</span>
      <button type="button" data-display-revert>되돌리기</button>
      <button type="button" class="primary" data-display-save>저장</button>
    </div>`;
}

// ── 화면 ──
function render() {
  document.querySelectorAll("[data-page]").forEach((button) => button.classList.toggle("on", button.dataset.page === page));
  if (page === "display") renderDisplay();
  else if (page === "popular") renderPopular();
  else if (editId) renderEditor();
  else renderProducts();
}

// ── 이벤트 ──
document.addEventListener("click", async (event) => {
  const target = event.target.closest("button, [data-edit]");
  if (!target) return;
  if (target.dataset.page) {
    page = target.dataset.page;
    editId = "";
    displayDraft = null;
  } else if (target.hasAttribute("data-display-save")) {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(displayDraft || displaySetting()));
    toast("화면 설정을 저장했어요.");
  } else if (target.hasAttribute("data-display-revert")) {
    displayDraft = null;
    toast("저장된 설정으로 되돌렸어요.");
  } else if (target.hasAttribute("data-display-reset")) {
    displayDraft = { ...DEFAULT_DISPLAY };
    toast("기본값을 불러왔어요. 저장을 눌러야 반영돼요.");
  } else if (target.dataset.tab) {
    tab = target.dataset.tab;
  } else if (target.dataset.move) {
    event.stopPropagation();
    const list = linePacks(tab);
    const index = list.findIndex((item) => item.id === target.dataset.move);
    const other = list[index + Number(target.dataset.dir)];
    if (!other) return;
    const current = list[index];
    [current.sort, other.sort] = [other.sort, current.sort];
    markDirty();
  } else if (target.dataset.edit && !event.target.closest("button")) {
    const item = packById(target.dataset.edit);
    if (!item) return;
    page = "products";
    tab = item.line;
    editId = item.id;
  } else if (target.hasAttribute("data-back")) {
    editId = "";
  } else if (target.hasAttribute("data-save")) {
    try {
      saveStore(store);
      dirty = false;
      toast("저장했어요. 같은 브라우저의 손님 앱에 바로 반영돼요.");
    } catch (error) {
      toast("저장 공간이 부족해요. 이미지 크기를 줄여 주세요.");
      console.warn(error);
      return;
    }
  } else if (target.hasAttribute("data-revert")) {
    store = loadStore();
    dirty = false;
    toast("마지막 저장 상태로 되돌렸어요.");
  } else if (target.hasAttribute("data-add-unit")) {
    const item = packById(editId);
    upsertUnit(item, { id: `${item.id}-unit-${Date.now().toString(36)}`, artistId: item.artistId, name: "새 묶음", badge: item.line === "rare" ? "특전" : "", eventName: "", eventType: item.line === "rare" ? "pob" : "album" });
    markDirty();
  } else if (target.hasAttribute("data-add-card")) {
    const item = packById(editId);
    item.cards.push({ no: String(item.cards.length + 1).padStart(2, "0"), code: "", member: "", front: "", back: "", version: "unset", unitId: unitsOf(item)[0]?.id || "", rarity: item.line === "rare" ? "RARE" : "NORMAL", stock: 0, weight: 1 });
    markDirty();
  } else if (target.dataset.removeCard != null) {
    const item = packById(editId);
    item.cards.splice(Number(target.dataset.removeCard), 1);
    markDirty();
  } else if (target.dataset.hero) {
    const item = packById(editId);
    const src = target.dataset.hero;
    const at = item.heroBacks.indexOf(src);
    if (at >= 0) item.heroBacks.splice(at, 1);
    else if (item.heroBacks.length < 3) item.heroBacks.push(src);
    else {
      toast("대표 이미지는 3장까지예요. 하나를 먼저 빼 주세요.");
      return;
    }
    markDirty();
  } else if (target.hasAttribute("data-hero-reset")) {
    packById(editId).heroBacks = [];
    markDirty();
  } else if (target.dataset.shelfMove != null) {
    const list = packById(editId).shelfCovers;
    const index = Number(target.dataset.shelfMove);
    const next = index + Number(target.dataset.dir);
    [list[index], list[next]] = [list[next], list[index]];
    markDirty();
  } else if (target.dataset.shelfRemove != null) {
    packById(editId).shelfCovers.splice(Number(target.dataset.shelfRemove), 1);
    markDirty();
  } else if (target.hasAttribute("data-shelf-reset")) {
    packById(editId).shelfCovers = [];
    markDirty();
  } else if (target.hasAttribute("data-demo-stats")) {
    fillDemoStats();
    toast("예시 숫자를 채웠어요. '집계 지우기'로 지울 수 있어요.");
  } else if (target.hasAttribute("data-clear-stats")) {
    localStorage.removeItem(STATS_KEY);
    toast("집계를 지웠어요.");
  } else {
    return;
  }
  render();
});

document.addEventListener("change", async (event) => {
  const el = event.target;
  const item = packById(editId);
  if (el.dataset.display) {
    displayDraft[el.dataset.display] = el.type === "number" ? Math.max(1, Number(el.value) || 1) : el.value;
    if (el.dataset.display !== "lowStockLabel") return;
  } else if (el.dataset.displayFlag) {
    displayDraft[el.dataset.displayFlag] = el.checked;
    return;
  } else if (el.matches("[data-period]")) {
    period = el.value;
  } else if (el.matches("[data-rank]")) {
    rankBy = el.value;
  } else if (el.dataset.f && item) {
    const field = el.dataset.f;
    if (field === "price" || field === "lowStock") item[field] = Math.max(0, Number(el.value) || 0);
    else if (field === "home") item.home = el.value === "1";
    else item[field] = el.value;
    markDirty();
    return;
  } else if (el.dataset.unit && item) {
    const base = unitsOf(item).find((unit) => unit.id === el.dataset.unit);
    const unit = { ...base, [el.dataset.uf]: el.value };
    if (el.dataset.uf === "badge") unit.eventType = PERK_TYPES.find((type) => type.id === el.value)?.eventType || "pob";
    upsertUnit(item, unit);
    markDirty();
  } else if (el.dataset.card != null && item) {
    const card = item.cards[Number(el.dataset.card)];
    const field = el.dataset.cf;
    card[field] = field === "stock" ? Math.max(0, Number(el.value) || 0) : el.value;
    markDirty();
    if (field !== "unitId") return;
  } else if (el.dataset.face && item && el.files?.[0]) {
    const card = item.cards[Number(el.dataset.faceIndex)];
    card[el.dataset.face] = await readImage(el.files[0], 900, "image/jpeg");
    markDirty();
  } else if (el.hasAttribute("data-shelf-add") && item && el.files?.[0]) {
    const group = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).find((entry) => entry.id === item.id);
    if (!item.shelfCovers.length) item.shelfCovers = [...(group?.shelfCovers || [])];
    item.shelfCovers.push(await readImage(el.files[0], 600, "image/png"));
    item.shelfCovers = item.shelfCovers.slice(0, 5);
    markDirty();
  } else {
    return;
  }
  render();
});

window.addEventListener("beforeunload", (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = "";
});

// 예시 숫자: 화면을 보기 위한 가짜 집계. 실제 기록과 섞이지 않게 지울 수 있다.
function fillDemoStats() {
  const events = loadStats();
  const now = Date.now();
  store.packs.forEach((item, index) => {
    const views = 40 + ((index * 37) % 160);
    for (let i = 0; i < views; i += 1) {
      const t = now - Math.floor(((i * 7919) % 1000) / 1000 * 25 * 86400000);
      events.push({ t, type: "view", id: item.id, n: 1 });
      if (i % 4 === 0) events.push({ t, type: "buy", id: item.id, n: 1 });
      if (i % (item.line === "rare" ? 9 : 6) === 0) events.push({ t, type: "sale", id: item.id, n: i % 3 === 0 ? 5 : 1 });
    }
  });
  localStorage.setItem(STATS_KEY, JSON.stringify({ events }));
}

render();
