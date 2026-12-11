/* ── 데이터 창구 (2026-12-01) ──
   손님 앱·관리자가 저장하고 읽는 값은 모두 이 파일을 거친다. 다른 파일에는 localStorage가 없다.
   서버(DB)를 붙일 때는 이 파일의 안쪽만 바꾸면 된다. 화면 코드는 그대로 둔다.

   바꾸는 방법
   1. Data.ready(): 앱을 열 때 한 번, 아래 TABLES를 서버에서 받아 cache에 채운다(지금은 바로 끝난다).
      화면 코드는 Data.ready().then(...) 뒤에 그린다.
   2. Data.get(table): cache에서 바로 돌려준다(동기). 그래서 화면 코드는 await가 필요 없다.
   3. Data.put(table, value): cache를 바꾸고 서버에 보낸다(응답을 기다리지 않는다).
   4. Data.drawCards(): 뽑기. 서버에서는 '재고 확인 → 추첨 → 재고 차감 → 구매 기록'을 한 트랜잭션(RPC)으로.
      돌려받은 카드와 새 카탈로그(재고)를 cache에 넣는다.
   5. Data.device: 이 기기에만 남기는 값(처음 안내 본 여부, 환율 캐시 등). 서버에 보내지 않는다.

   표 이름 → 지금 저장 키 → 나중 DB (plans/photocard-db-plan.md, service/db/seed/README.md)
*/
const TABLES = {
  catalog: "photocard-register-v5", // 가수·앨범(categories) · 행사(packs)+카드 · 상품(products) · 배너 → artists/albums/packs/cards/products/product_packs/banners
  catalogV4: "photocard-register-v4", // 아주 옛 저장본(배너·엠블럼만 옮긴다). DB에서는 쓰지 않는다
  orders: "photocard-orders-v1", // 구매(kind=purchase)·배송 신청 → purchases/draws, shipments/shipment_items
  wallet: "photocard-wallet-v4", // 지갑·TP 잔액·교환 내역 → wallets/wallet_transactions(잔액은 원장 합)
  addresses: "photocard-addresses-v1", // 배송지 → addresses
  inquiries: "photocard-inquiries-v1", // 1:1 문의 → inquiries
  notices: "photocard-notices-v1", // 공지 → notices
  display: "photocard-display-v1", // 앱 화면 설정 → app_settings(한 행)
  stats: "photocard-stats-v1", // 상품 조회·클릭·판매 집계 → product_events
  shippingPolicy: "photocard-shipping-policy-v1", // 배송 정책 → shipping_policies
  ratesConfig: "photocard-rates-config-v1", // 환율 갱신 설정 → app_settings
  drawRule: "photocard-draw-rule-v1", // 뽑기 확률 설정(등급별 가중치, 남은 장수 반영) → draw_settings(한 행)
  franchise: "photocard-franchise-v1", // 가맹점·발주·매장 재고·기기 매출 → franchise_*
  locations: "photocard-card-locations-v1", // 카드 보관 위치(P번호 → "A박스-3칸") → card_locations(2026-12-10)
  appBuys: "photocard-app-buys-v1", // 앱 판매용 카드 매입 기록(산 한 건 = 한 줄, 카드별 금액 없음) → app_purchases(2026-12-11)
  trash: "photocard-trash-v1", // 삭제한 내역(배너·공지·가수·가맹 그룹·카드). DB에서는 각 표의 deleted_at으로 대신한다
};

const Data = (() => {
  const cache = {};

  function readLocal(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch (error) {
      console.warn(error);
      return null;
    }
  }

  // 뽑기 확률 규칙. 관리자 '뽑기 확률' 메뉴에서 고친다. 앱 뽑기와 관리자 미리보기가 같은 계산을 쓴다.
  //   카드가 뽑힐 몫 = 카드 가중치(card.weight, 기본 1) × 등급 가중치 × (남은 장수 반영이면 남은 장수, 아니면 1)
  //   확률 = 그 카드의 몫 ÷ 지금 뽑을 수 있는 카드(재고 1장 이상)의 몫 합계
  const DRAW_RULE_DEFAULT = { rarity: { NORMAL: 1, RARE: 1, SUPER_RARE: 1 }, byStock: false };
  // 판매 상품마다 따로 정할 수 있다(2026-12-10 사용자: 뽑기 확률은 메뉴가 아니라 상품 안에서).
  //   저장 모양: { rarity, byStock, byProduct: { 상품 id: { rarity, byStock } } } — 상품에 없으면 기본 규칙.
  //   서버: draw_settings(기본 1행) + draw_settings_product(product_id, rarity, by_stock).
  function cleanRule(raw) {
    const rarity = { ...DRAW_RULE_DEFAULT.rarity, ...(raw?.rarity || {}) };
    Object.keys(rarity).forEach((id) => { rarity[id] = weightOf(Number(rarity[id]), 1, true); });
    return { rarity, byStock: Boolean(raw?.byStock) };
  }
  function drawRule(productId) {
    const saved = readLocal(TABLES.drawRule) || {};
    const own = productId && saved.byProduct?.[productId];
    return cleanRule(own || saved);
  }
  function drawRuleOwn(productId) { return Boolean(productId && (readLocal(TABLES.drawRule) || {}).byProduct?.[productId]); }
  function isTracked(cards) { return cards.some((card) => card.stock !== "" && card.stock != null); }
  function cardShare(card, rule, tracked) {
    const own = Number(card.weight);
    const grade = Number(rule.rarity[card.rarity || "NORMAL"]);
    const stock = rule.byStock && tracked ? Math.max(0, Number(card.stock) || 0) : 1;
    return weightOf(own, 1, false) * weightOf(grade, 1, true) * Math.min(stock, 1e6);
  }
  // 가중치는 0(또는 0 초과)~1000 사이만 쓴다. 너무 큰 값은 합계가 넘쳐 확률이 깨지므로 잘라 낸다.
  const WEIGHT_MAX = 1000;
  function weightOf(value, fallback, allowZero) {
    if (!Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) return fallback;
    return Math.min(value, WEIGHT_MAX);
  }
  // 지금 뽑을 수 있는 카드와 각 카드의 확률. 몫이 전부 0이면(등급 가중치를 모두 0으로 둔 경우) 같은 확률로 돌아간다.
  function drawChances(cards, rule = drawRule()) {
    const tracked = isTracked(cards);
    const left = tracked ? cards.filter((card) => Number(card.stock) > 0) : cards.slice();
    let shares = left.map((card) => cardShare(card, rule, tracked));
    let total = shares.reduce((sum, value) => sum + value, 0);
    if (total <= 0) { shares = left.map(() => 1); total = left.length; }
    return left.map((card, i) => ({ card, share: shares[i], chance: total ? shares[i] / total : 0 }));
  }

  /* 덮어쓰기 막기(2026-12-10): 같은 브라우저에서 화면을 두 개(앱 + 관리자, 관리자 탭 두 개) 열면
     오래된 화면이 저장할 때 다른 화면이 그사이 바꾼 것(새 주문, 배송 상태, 재고)을 통째로 덮어쓸 수 있었다.
     그래서 저장할 때 '내가 읽어 온 값(base)'과 '지금 저장소에 있는 값(theirs)'과 '내 값(mine)'을 비교해
     내가 바꾼 것만 얹는다(3-way 병합). 목록은 id(없으면 no · artistId · loginId)로 한 줄씩 맞춘다.
     둘 다 같은 칸을 바꿨으면 지금 저장하는 쪽이 이긴다. 서버가 생기면 이 역할은 서버 API(주문 단위 저장)가 맡는다. */
  // 화면이 들고 있는 값이 어느 읽기(또는 쓰기)에서 왔는지 객체마다 표시해 둔다. 저장할 때 그 값을 기준(base)으로 병합한다.
  // 그래서 '한 번 읽고 메모리에서 고쳐 계속 저장'하는 화면도, '저장 직전에 다시 읽어 고치는' 화면도 각자 맞는 기준을 쓴다.
  const last = {}; // table → 마지막으로 읽거나 쓴 JSON(표시가 없는 값일 때 기준)
  const snaps = []; // 읽기 · 쓰기 번호 → JSON
  const origin = new WeakMap(); // 객체 → 읽기 · 쓰기 번호
  function tag(value, id, depth = 0) {
    if (!value || typeof value !== "object" || depth > 3) return;
    origin.set(value, id);
    Object.values(value).forEach((child) => tag(child, id, depth + 1));
  }
  function originOf(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 3) return -1;
    let best = origin.has(value) ? origin.get(value) : -1;
    Object.values(value).forEach((child) => { best = Math.max(best, originOf(child, depth + 1)); });
    return best;
  }
  function snap(table, raw, value) {
    snaps.push(raw);
    tag(value, snaps.length - 1);
    last[table] = raw;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const KEYS = ["id", "no", "artistId", "loginId"];
  function rowKey(list) {
    return KEYS.find((key) => list.length && list.every((item) => isObj(item) && item[key] !== undefined && item[key] !== ""));
  }
  // 내가 새로 넣은 줄의 자리: 내 목록에서 기존 줄보다 앞에 있었으면 앞에(최신을 맨 앞에 넣는 목록), 아니면 뒤에.
  function placeNew(fresh, mine, isOld, body) {
    const firstOld = mine.findIndex(isOld);
    const front = fresh.filter((item) => firstOld < 0 || mine.indexOf(item) < firstOld);
    const back = fresh.filter((item) => !front.includes(item));
    return firstOld < 0 && body.length ? [...body, ...fresh] : [...front, ...body, ...back];
  }
  function merge3(old, mine, theirs) {
    if (same(mine, old)) return theirs === undefined ? mine : theirs;
    if (theirs === undefined || same(theirs, old) || same(theirs, mine)) return mine;
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      const oldList = Array.isArray(old) ? old : [];
      const key = rowKey([...mine, ...theirs, ...oldList]);
      if (!key) {
        // 키 없는 목록(재고 기록, 아이디 목록): 저쪽 목록에서 내가 뺀 줄은 빼고, 내가 새로 넣은 줄은 더한다.
        const removed = oldList.filter((item) => !mine.some((row) => same(row, item)));
        const body = theirs.filter((item) => { const i = removed.findIndex((row) => same(row, item)); if (i < 0) return true; removed.splice(i, 1); return false; });
        const fresh = mine.filter((item) => !oldList.some((row) => same(row, item)) && !theirs.some((row) => same(row, item)));
        return placeNew(fresh, mine, (item) => oldList.some((row) => same(row, item)), body);
      }
      const byKey = (list) => new Map(list.map((item) => [String(item[key]), item]));
      const o = byKey(oldList), m = byKey(mine), t = byKey(theirs);
      const body = [];
      const clash = [];
      theirs.forEach((item) => {
        const k = String(item[key]);
        if (m.has(k)) {
          // 양쪽이 같은 번호로 서로 다른 줄을 새로 만들었으면(예: 두 화면이 같은 발주번호) 합치지 않고 둘 다 남긴다.
          if (!o.has(k) && key === "id" && !same(m.get(k), item)) { body.push(item); clash.push(m.get(k)); }
          else body.push(merge3(o.get(k), m.get(k), item));
        } else if (!o.has(k) || !same(o.get(k), item)) body.push(item); // 다른 화면이 새로 넣었거나 고친 줄
        // 내가 지운 줄(기준에 있고 내 값에 없고 저쪽은 그대로)은 뺀다
      });
      const used = new Set([...t.keys(), ...m.keys()]);
      clash.forEach((row) => { let n = 2; while (used.has(`${row.id}-${n}`)) n += 1; row.id = `${row.id}-${n}`; used.add(row.id); });
      const fresh = mine.filter((item) => clash.includes(item) || (!t.has(String(item[key])) && !o.has(String(item[key]))));
      return placeNew(fresh, mine, (item) => !fresh.includes(item), body);
    }
    if (isObj(mine) && isObj(theirs)) {
      const oldObj = isObj(old) ? old : {};
      const out = {};
      new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach((k) => {
        const inMine = k in mine, inOld = k in oldObj, inTheirs = k in theirs;
        if (!inMine) { if (inOld && inTheirs && same(oldObj[k], theirs[k])) return; out[k] = theirs[k]; return; }
        if (!inTheirs) { if (inOld && same(oldObj[k], mine[k])) return; out[k] = mine[k]; return; }
        out[k] = merge3(oldObj[k], mine[k], theirs[k]);
      });
      return out;
    }
    return mine;
  }

  function keyOf(table) {
    const key = TABLES[table];
    if (!key) throw new Error(`알 수 없는 표: ${table}`);
    return key;
  }

  return {
    TABLES,

    // 서버: 여기서 TABLES를 받아 cache를 채운다.
    ready() {
      return Promise.resolve();
    },

    // 화면 스크립트는 ready() 뒤에 순서대로 읽는다(index.html). 그래서 화면 코드는 데이터가 다 온 뒤에 돈다.
    boot(sources) {
      return this.ready().then(() => sources.reduce((chain, src) => chain.then(() => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.body.appendChild(script);
      })), Promise.resolve()));
    },

    // 저장값. 없거나 깨졌으면 fallback. 받은 값은 복사본이 아니므로 고친 뒤 put으로 저장한다.
    get(table, fallback = null) {
      if (table in cache) return cache[table] == null ? fallback : cache[table];
      const raw = localStorage.getItem(keyOf(table));
      let value = null;
      try { value = JSON.parse(raw || "null"); } catch (error) { console.warn(error); }
      snap(table, raw, value);
      return value == null ? fallback : value;
    },

    // 저장. 서버: cache[table] = value 후 API로 보낸다.
    // 이 값을 읽은 뒤 다른 화면이 저장했으면 병합해서 쓴다(위 merge3).
    put(table, value) {
      delete cache[table];
      const key = keyOf(table);
      const nowRaw = localStorage.getItem(key);
      const from = originOf(value);
      const baseRaw = from >= 0 ? snaps[from] : last[table];
      let out = JSON.stringify(value);
      if (baseRaw !== undefined && nowRaw !== null && nowRaw !== baseRaw && nowRaw !== out) {
        try {
          out = JSON.stringify(merge3(JSON.parse(baseRaw || "null"), value, JSON.parse(nowRaw)));
        } catch (error) { console.warn(error); }
      }
      localStorage.setItem(key, out);
      // 화면 메모리에는 병합 결과가 없으므로, 이 값의 기준은 '내 값'으로 둔다(저쪽에서 온 줄을 다음에 내가 지운 것으로 보지 않게).
      snap(table, JSON.stringify(value), value);
    },

    remove(table) {
      delete cache[table];
      localStorage.removeItem(keyOf(table));
    },

    // 뽑기: pool(뽑을 수 있는 카드 배열)에서 count장 고르고 재고를 줄여 카탈로그에 적는다.
    // 서버: POST /rpc/draw { productId, count } → { cards } 로 바꾸고 pool은 무시한다.
    // 반환: 고른 카드 배열(원본 카드 정보 그대로). 재고가 없으면 빈 배열.
    drawCards({ productId, count, pool }) {
      const cards = pool || [];
      const tracked = isTracked(cards);
      const picked = [];
      const rule = drawRule(productId);
      for (let i = 0; i < count; i += 1) {
        const left = drawChances(cards, rule);
        if (!left.length) break;
        let at = Math.random();
        // 소수 오차로 끝까지 못 고른 경우에도 확률이 0인 카드는 고르지 않는다.
        let card = (left.filter((entry) => entry.chance > 0).pop() || left[left.length - 1]).card;
        for (const entry of left) {
          if (!(entry.chance > 0)) continue;
          at -= entry.chance;
          if (at < 0) { card = entry.card; break; }
        }
        if (tracked) card.stock = Math.max(0, Number(card.stock) - 1);
        picked.push(card);
      }
      if (picked.length && tracked) writeStock(productId, cards);
      return picked;
    },

    // 뽑기 확률 규칙과 미리보기 계산(관리자 '뽑기 확률' 메뉴).
    drawRule,
    drawRuleOwn,
    // 기본 규칙 저장(상품별 규칙은 그대로 둔다)
    saveDrawDefault(rule) {
      const saved = readLocal(TABLES.drawRule) || {};
      this.put("drawRule", { ...cleanRule(rule), byProduct: saved.byProduct || {} });
    },
    // 상품 규칙 저장. rule이 없으면 그 상품은 기본 규칙을 따른다.
    saveDrawProduct(productId, rule) {
      const saved = readLocal(TABLES.drawRule) || {};
      const byProduct = { ...(saved.byProduct || {}) };
      if (rule) byProduct[productId] = cleanRule(rule); else delete byProduct[productId];
      this.put("drawRule", { ...cleanRule(saved), byProduct });
    },
    drawWeightMax: WEIGHT_MAX,
    drawRuleDefault: () => JSON.parse(JSON.stringify(DRAW_RULE_DEFAULT)),
    drawChances,

    // 이 기기에만 남기는 값. 서버로 옮기지 않는다.
    device: {
      get(key) {
        return localStorage.getItem(key);
      },
      set(key, value) {
        localStorage.setItem(key, value);
      },
      json(key) {
        return readLocal(key);
      },
      putJson(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
      },
      remove(key) {
        localStorage.removeItem(key);
      },
    },
  };

  // 줄어든 재고를 카탈로그에 적는다. 새 구조는 원래 행사(packs)의 같은 카드(P번호, 없으면 번호)에.
  function writeStock(productId, cards) {
    const store = readLocal(TABLES.catalog);
    if (!store) return;
    if (Array.isArray(store.products)) {
      cards.forEach((card) => {
        const source = (store.packs || []).find((entry) => entry.id === card.unitId);
        const target = (source?.cards || []).find((entry) => (card.code && entry.code === card.code) || (!card.code && entry.no === card.no));
        if (target) target.stock = card.stock;
      });
    } else {
      const pack = (store.packs || []).find((entry) => entry.id === productId);
      if (!pack) return;
      pack.cards = cards;
    }
    try {
      localStorage.setItem(TABLES.catalog, JSON.stringify(store));
    } catch (error) {
      console.warn(error);
    }
  }
})();

// 다른 화면(탭)이 주문 · 가맹 · 카드 데이터를 저장하면, 이 화면에 '새로고침' 띠를 띄운다(2026-12-10).
// 저장은 병합되므로 데이터가 사라지지는 않지만, 이 화면에 보이는 숫자는 새로고침해야 최신이 된다.
if (typeof window !== "undefined") {
  const WATCH = [Data.TABLES.orders, Data.TABLES.franchise, Data.TABLES.catalog];
  window.addEventListener("storage", (event) => {
    if (!WATCH.includes(event.key) || document.getElementById("data-stale")) return;
    const bar = document.createElement("div");
    bar.id = "data-stale";
    bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:12px;background:#1f2937;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)";
    bar.innerHTML = '<span>다른 화면에서 바뀐 내용이 있어요</span><button type="button" style="border:0;border-radius:8px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer">새로고침</button>';
    bar.querySelector("button").addEventListener("click", () => location.reload());
    document.body.appendChild(bar);
  });
}
