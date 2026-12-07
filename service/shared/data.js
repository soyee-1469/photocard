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
  function drawRule() {
    const saved = readLocal(TABLES.drawRule) || {};
    const rarity = { ...DRAW_RULE_DEFAULT.rarity, ...(saved.rarity || {}) };
    Object.keys(rarity).forEach((id) => { rarity[id] = weightOf(Number(rarity[id]), 1, true); });
    return { rarity, byStock: Boolean(saved.byStock) };
  }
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
      const value = table in cache ? cache[table] : readLocal(keyOf(table));
      return value == null ? fallback : value;
    },

    // 저장. 서버: cache[table] = value 후 API로 보낸다.
    put(table, value) {
      delete cache[table];
      localStorage.setItem(keyOf(table), JSON.stringify(value));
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
      const rule = drawRule();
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
