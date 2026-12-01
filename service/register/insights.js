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
    <p class="hint">손님 개인 정보 없이 상품별 합계만 봐요. 조회 = 상세를 연 횟수, 판매 장수 = 결제된 카드 수, 전환율 = 결제 건수 ÷ 조회.</p>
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
    <p class="hint">지금 숫자는 <b>이 브라우저에서 손님 앱을 쓴 기록</b>만이에요. 실제 손님 전체 수치는 서버가 붙어야 모여요.
      <button type="button" class="text-btn" data-insight-demo>예시 숫자 채우기</button>
      <button type="button" class="text-btn" data-insight-clear>집계 지우기</button></p>`;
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
const APP_DISPLAY_TEXTS = [
  ["rareTitle", "레어 섹션 제목", "홈·전체보기·가수 페이지"],
  ["rareSub", "레어 섹션 설명", "비우면 안 보여요"],
  ["normalTitle", "일반 섹션 제목", "홈·가수 페이지"],
  ["normalSub", "일반 섹션 설명", "비우면 안 보여요"],
  ["superTitle", "스페셜 상품 이름", "스페셜 상품이 생기면 쓰여요"],
  ["lowStockLabel", "적게 남았을 때 문구", "RARE 띠 아래"],
];
const APP_DISPLAY_SWITCHES = [
  ["showRareKinds", "레어 목록에 '특전 N종' 보이기"],
  ["showNormalKinds", "일반 목록에 '포토카드 N종' 보이기"],
  ["showArtistKinds", "가수 페이지 배너에 'N종' 보이기"],
  ["showNormalCardSoldout", "일반 상세 구성에서 다 나간 카드에 '품절' 표시"],
  ["showRareCardSoldout", "레어 상세 구성에서 다 나간 카드에 '품절' 표시"],
  ["rareAutoSlide", "홈 레어 목록 자동 넘김"],
];

// 앱 화면 순서대로 보여 주고 그 자리에서 고친다(카카오톡 프로필 편집처럼). ✎ 글자는 눌러서 바로 고치고, 눈 스위치는 보이기/숨기기.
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

// 한글은 영문 두 칸쯤 차지한다. 글자 수에 맞춰 칸 너비를 잡는다.
function adWidth(text) {
  const wide = [...String(text)].reduce((n, ch) => n + (/[\u3131-\uD79D]/.test(ch) ? 1.75 : 1), 0);
  return Math.max(4, Math.ceil(wide) + 1);
}

// 제목·설명 글자는 자주 바꾸지 않아서 미리보기에서는 글자로만 보여 준다. 바꿀 때는 아래 '문구 바꾸기'에서.
function adText(key, cls = "") {
  const value = appDisplayDraft[key] ?? "";
  return value ? `<span class="ad-txt ${cls}">${esc(value)}</span>` : "";
}

function adEye(key, title) {
  const on = Boolean(appDisplayDraft[key]);
  return `<label class="ad-eye ${on ? "on" : ""}" title="${esc(title)}"><input type="checkbox" data-app-display-flag="${key}" ${on ? "checked" : ""} hidden /><span>${on ? "보임" : "숨김"}</span></label>`;
}

function adNum(key, attrs, unit) {
  return `<label class="ad-num"><input data-app-display="${key}" type="number" ${attrs} value="${Number(appDisplayDraft[key]) || ""}" />${unit}</label>`;
}

function adFan(backs) {
  return `<div class="ad-fan">${backs.map((src, index) => `<img class="f${index}" src="${esc(src)}" alt="" />`).join("")}</div>`;
}

function adRareSection(s) {
  const d = appDisplayDraft;
  const tile = (item, first) => `
    <div class="ad-tile">
      <div class="ad-band"><b>RARE</b>${item.low ? `<span class="ad-low">${adText("lowStockLabel", "low")}</span>` : ""}</div>
      ${adFan(item.backs)}
      <strong>${esc(item.name)}</strong>
      <span class="ad-price">${item.price} TP</span>
      <span class="ad-kinds ${d.showRareKinds ? "" : "off"}">특전 ${item.kinds}종 ${first ? adEye("showRareKinds", "레어 목록에 '특전 N종'") : ""}</span>
    </div>`;
  return `
    <section class="ad-sec" data-sec="rare">
      <div class="ad-sec-head">${adText("rareTitle", "title")}<span class="ad-more">전체보기 ›</span></div>
      ${adText("rareSub", "sub")}
      <div class="ad-rail">${tile(s.rareA, true)}${tile(s.rareB, false)}</div>
      <div class="ad-opts">
        <span>홈에 최대 ${adNum("rareHomeMax", 'min="1" max="30"', "개")}</span>
        <span>자동 넘김 ${adEye("rareAutoSlide", "홈 레어 목록 자동 넘김")} ${d.rareAutoSlide ? adNum("rareSlideSeconds", 'min="2" max="15"', "초마다") : ""}</span>
        <span>전체보기에서 ${adNum("rarePageSize", 'min="2" max="30" step="2"', "개씩")}</span>
        <span>'${esc(d.lowStockLabel || "")}' 기준 ${adNum("lowStock", 'min="1"', "장 이하")}</span>
      </div>
    </section>`;
}

function adNormalSection(s) {
  const d = appDisplayDraft;
  return `
    <section class="ad-sec" data-sec="normal">
      <div class="ad-sec-head">${adText("normalTitle", "title")}<span class="ad-more">전체보기 ›</span></div>
      ${adText("normalSub", "sub")}
      <div class="ad-shelf-row">
        <div class="ad-shelf-copy">
          <span class="ad-normal-tag">NORMAL</span>
          <strong>${esc(s.normal.name)}</strong>
          <span class="ad-price">${s.normal.price} TP</span>
          <span class="ad-kinds ${d.showNormalKinds ? "" : "off"}">포토카드 ${s.normal.kinds}종 ${adEye("showNormalKinds", "일반 목록에 '포토카드 N종'")}</span>
        </div>
        <div class="ad-shelf">${s.normal.covers.map((src) => `<img src="${esc(insightImg(src))}" alt="" />`).join("")}</div>
      </div>
      <div class="ad-more-btn">더보기 · ${adNum("normalPageSize", 'min="1" max="20"', "개씩")}</div>
    </section>`;
}

function adSwap(key, label) {
  return `<button type="button" class="ad-swap" data-ad-swap="${key}">⇅ ${label}</button>`;
}

function renderAppDisplay() {
  if (!appDisplayDraft) appDisplayDraft = displaySetting();
  const d = appDisplayDraft;
  const s = adSample();
  const rareFirst = d.homeOrder !== "normal-first";
  const normalFirst = d.artistOrder !== "rare-first";
  const banner = (kind) => kind === "rare"
    ? `<div class="ad-banner rare"><div><b>${esc(d.rareTitle || "레어 랜덤")}</b><span>13,000 TP</span><span class="ad-kinds ${d.showArtistKinds ? "" : "off"}">특전 3종</span></div>${adFan(s.rareA.backs)}</div>`
    : `<div class="ad-banner"><div><b>${esc(d.normalTitle || "일반 랜덤")}</b><span>12,000 TP</span><span class="ad-kinds ${d.showArtistKinds ? "" : "off"}">포토카드 13종</span></div><div class="ad-shelf small">${s.normal.covers.slice(0, 2).map((src) => `<img src="${esc(insightImg(src))}" alt="" />`).join("")}</div></div>`;
  const changed = JSON.stringify(d) !== JSON.stringify(displaySetting());
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>앱 화면 설정</h2>
      <div class="actions">
        <button class="text-btn" type="button" data-app-display-reset>기본값으로</button>
        <button class="save" type="button" data-app-display-save ${changed ? "" : "disabled"}>저장하기</button>
      </div>
    </div>
    <p class="hint">손님 앱에 보이는 순서대로예요. <b>보임/숨김</b>을 누르면 그 항목을 켜고 꺼요. 저장하면 같은 브라우저의 손님 앱에 반영돼요.</p>
    <div class="ad-phones">
      <div class="ad-col">
        <h4>① 홈 ${adSwap("homeOrder", "섹션 순서 바꾸기")}</h4>
        <div class="ad-phone">
          <div class="ad-top">포토카드</div>
          ${rareFirst ? adRareSection(s) + adNormalSection(s) : adNormalSection(s) + adRareSection(s)}
          <div class="ad-special"><span>스페셜 상품이 생기면 이 이름으로 나와요</span>${adText("superTitle", "title")}</div>
        </div>
      </div>
      <div class="ad-col">
        <h4>② 가수 페이지 ${adSwap("artistOrder", "배너 순서 바꾸기")}</h4>
        <div class="ad-phone">
          <div class="ad-top">코르티스</div>
          ${normalFirst ? banner("normal") + banner("rare") : banner("rare") + banner("normal")}
          <div class="ad-opts"><span>배너의 'N종' ${adEye("showArtistKinds", "가수 페이지 배너 N종")}</span></div>
        </div>
      </div>
      <div class="ad-col">
        <h4>③ 상품 상세 · 구성</h4>
        <div class="ad-phone">
          <div class="ad-top">구성</div>
          <p class="ad-cap">일반 상품 <span>다 나간 카드에 '품절' ${adEye("showNormalCardSoldout", "일반 상세 품절 표시")}</span></p>
          <div class="ad-grid">${s.cards.slice(0, 3).map((src, index) => `<div class="ad-cell">${src ? `<img src="${esc(src)}" alt="" />` : ""}${index === 1 && d.showNormalCardSoldout ? "<em>품절</em>" : ""}</div>`).join("")}</div>
          <p class="ad-cap">레어 상품 <span>다 나간 카드에 '품절' ${adEye("showRareCardSoldout", "레어 상세 품절 표시")}</span></p>
          <div class="ad-grid">${s.cards.slice(3, 6).map((src, index) => `<div class="ad-cell">${src ? `<img src="${esc(src)}" alt="" />` : ""}${index === 1 && d.showRareCardSoldout ? "<em>품절</em>" : ""}</div>`).join("")}</div>
          <p class="ad-note">가운데 카드가 다 나갔다고 가정한 예시예요.</p>
        </div>
      </div>
    </div>
    <details class="ad-texts">
      <summary>문구 바꾸기 <small>섹션 제목·설명 (자주 바꾸지 않아요)</small></summary>
      <div class="grid fields">${APP_DISPLAY_TEXTS.map(([key, label, help]) => `
        <label>${label}<input data-app-display="${key}" value="${esc(d[key] ?? "")}" placeholder="${esc(DEFAULT_DISPLAY[key] || "")}" /><span class="field-help">${help}</span></label>`).join("")}
      </div>
    </details>`;
}

// ── 상품 이미지(상품 묶기 편집 화면 아래) ──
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
            <button type="button" class="text-btn" data-shelf-remove="${index}">빼기</button>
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
  } else if (target.dataset.adSwap) {
    const key = target.dataset.adSwap;
    if (key === "homeOrder") appDisplayDraft.homeOrder = appDisplayDraft.homeOrder === "normal-first" ? "rare-first" : "normal-first";
    else appDisplayDraft.artistOrder = appDisplayDraft.artistOrder === "rare-first" ? "normal-first" : "rare-first";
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
  if (el.dataset.appDisplay) {
    appDisplayDraft[el.dataset.appDisplay] = el.type === "number" ? Math.max(1, Number(el.value) || 1) : el.value;
    render();
  } else if (el.dataset.appDisplayFlag) {
    appDisplayDraft[el.dataset.appDisplayFlag] = el.checked;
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
