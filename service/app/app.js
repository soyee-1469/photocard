const TRACK = ["shipping_requested", "preparing", "shipped", "delivered"];
const SHIPPING = { maxCards: 50 };

function shippingPolicy() {
  const base = {
    maxCards: 50,
    cardWeight: "",
    packBands: [
      { label: "1~10장", from: 1, to: 10, weight: "" },
      { label: "11~30장", from: 11, to: 30, weight: "" },
      { label: "31~50장", from: 31, to: 50, weight: "" },
    ],
    zones: [],
  };
  try {
    const saved = Data.get("shippingPolicy");
    if (!saved) return base;
    return {
      ...base,
      ...saved,
      maxCards: Number(saved.maxCards) || base.maxCards,
      packBands: base.packBands.map((band, index) => ({
        ...band,
        ...(saved.packBands?.[index] || {}),
        label: band.label,
        from: band.from,
        to: band.to,
      })),
      zones: Array.isArray(saved.zones) ? saved.zones : [],
    };
  } catch (error) {
    console.warn(error);
    return base;
  }
}

function maxShipCards() {
  const count = Number(shippingPolicy().maxCards);
  return count > 0 ? count : SHIPPING.maxCards;
}

function feeLabel(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "미정";
  const digits = raw.replace(/[^\d.]/g, "");
  if (digits && /^[\d,.\s원]*$/.test(raw)) {
    const amount = Number(digits);
    if (Number.isFinite(amount)) return `${amount.toLocaleString("ko-KR")}원`;
  }
  return raw;
}

function shippingQuote(count, country) {
  const policy = shippingPolicy();
  const zone = (policy.zones || []).find((item) => item.country === country);
  const cardWeight = Number(String(policy.cardWeight || "").replace(/[^\d.]/g, ""));
  const band = (policy.packBands || []).find((item) => count >= Number(item.from) && count <= Number(item.to));
  const packWeight = Number(String(band?.weight || "").replace(/[^\d.]/g, ""));
  const ready = cardWeight > 0 && band && String(band.weight ?? "").trim() !== "" && Number.isFinite(packWeight);
  const grams = ready ? count * cardWeight + packWeight : null;
  const steps = zone ? [[100, zone.w100], [250, zone.w250], [500, zone.w500]] : [];
  const hit = grams == null ? null : steps.find(([max, amount]) => grams <= max && String(amount || "").trim());
  return {
    place: country || "—",
    count,
    method: String(zone?.method || "").trim() || "—",
    feeText: feeLabel(hit?.[1]),
    // 배송비를 TP로 받는다(2026-12-10, TP = 원 1:1). 숫자가 아니면(미정 · 문구) null → 본사가 정한 뒤 결제.
    feeTp: feeTpOf(hit?.[1]),
  };
}

function feeTpOf(value) {
  const raw = String(value ?? "").trim();
  if (!raw || !/^[\d,.\s원]*$/.test(raw)) return null;
  const amount = Number(raw.replace(/[^\d.]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

// 금액은 굵게, 상태는 작은 배지로 나눠 보여 준다(2026-12-10).
function shipFeeHtml(order) {
  const tp = `${tpText(Number(order.feeTp || 0))} TP`;
  const tag = (cls, text) => `<span class="fee-tag ${cls}">${text}</span>`;
  if (order.feeStatus === "paid") return `${tp}${tag("ok", "결제 완료")}`;
  if (order.feeStatus === "due") return `${tp}${tag("due", "결제 필요")}`;
  if (order.feeStatus === "quote") return tag("wait", "본사가 금액 정하는 중");
  if (order.feeStatus === "refunded") return `${tp}${tag("back", "환불됨")}`;
  return esc(order.feeText || "미정");
}
// 배송비 상태: paid 결제함 · due 본사가 금액을 정함(고객 결제 대기) · quote 본사가 금액 정하는 중 · refunded 환불함
function shipFeeText(order) {
  const tp = Number(order.feeTp || 0);
  if (order.feeStatus === "paid") return `${tpText(tp)} TP · 결제 완료`;
  if (order.feeStatus === "due") return `${tpText(tp)} TP · 결제 필요`;
  if (order.feeStatus === "quote") return "본사가 금액을 정하는 중";
  if (order.feeStatus === "refunded") return `${tpText(tp)} TP · 환불됨`;
  return order.feeText || "미정";
}

const STATUS = {
  stored: "보관 중",
  shipping_cart: "배송바구니",
  shipping_requested: "배송 요청 완료",
  preparing: "출고 준비",
  shipped: "배송 중",
  delivered: "수령",
};

const BADGE = {
  stored: "보관중",
  shipping_cart: "배송바구니",
  shipping_requested: "배송요청",
  preparing: "출고준비",
  shipped: "배송중",
  delivered: "수령완료",
};

function statusGlyph(status) {
  if (status === "stored") return icon("track");
  if (status === "shipped") return icon("ship");
  if (status === "delivered") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"></circle><path d="M8.5 12.5l2.5 2.5 4.5-5"></path></svg>`;
  }
  return "";
}

const PRODUCTS = typeof STOCK_PRODUCTS !== "undefined" ? STOCK_PRODUCTS : [];
// 레어(특전) 상품: 가수별로 특전 카드만 모은 별도 상품(2026-12-01). 홈 위쪽 '레어 특전' 섹션에 나온다.
const RARE_LIST = typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : [];

let nextId = 1;

function isoDate(daysAgo = 0) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

function own(partial) {
  const card = { id: `UC_${nextId}`, status: "stored", purchasedOn: isoDate(), ...partial };
  nextId += 1;
  return card;
}

function shipmentMock(status) {
  const mock = {
    receiver: "홍길동",
    phone: "010-0000-0000",
    place: "대한민국",
    address: "서울특별시 강남구 테헤란로 123, 101동 1001호",
  };
  if (status === "shipped" || status === "delivered") {
    mock.carrier = "CJ대한통운";
    mock.tracking = status === "shipped" ? "123456789012" : "987654321098";
  }
  mock.requestedOn = isoDate(3);
  return mock;
}

function seedShipments(owned) {
  const byStatus = new Map();
  owned.forEach((card) => {
    if (!TRACK.includes(card.status)) return;
    const list = byStatus.get(card.status) || [];
    list.push(card.id);
    byStatus.set(card.status, list);
  });
  return [...byStatus.entries()].map(([status, cardIds], index) => ({
    id: `SH_${index + 1}`,
    kind: "ship",
    status,
    cardIds,
    feeText: "",
    method: "",
    ...shipmentMock(status),
  }));
}

function seedOwned() {
  // 데모 보유카드도 스캔본만 쓴다. 옛 번호 파일(01.jpg 등)은 쓰지 않는다.
  const samples = (PRODUCTS || []).flatMap((pack) =>
    (pack.cards || []).filter((card) => card.stock > 0).slice(0, 2).map((card) => ({ pack, card })),
  ).slice(0, 6);
  if (!samples.length) return [];
  return samples.map((entry, index) => own({
    artist: entry.pack.artist,
    album: entry.card.album || entry.pack.album,
    no: entry.card.no,
    front: entry.card.front,
    member: entry.card.member || "",
    rarity: entry.card.rarity || "NORMAL",
    status: index === 0 ? "shipping_cart" : index > 3 ? "shipped" : "stored",
    purchasedOn: isoDate(14),
  }));
}

const state = {
  tab: "home",
  screen: "home",
  productId: "cortis-random",
  detailHero: "", // artist | album | rare | "" (기본 커버)
  rareIndex: 0, // 홈 레어 특전 레일의 지금 칸
  sheet: null,
  focusStatus: null,
  albumArtist: "all",
  albumSearch: false,
  albumQuery: "",
  bannerIndex: 0,
  bannerSuppress: false,
  midIndex: 0,
  midSuppress: false,
  balance: 100000,
  // 처음에는 지갑 미연결. 결제 시트의 "지갑 연결하기"를 누르면 연결된 것으로 보고(mock) 저장한다(2026-10-27).
  walletConnected: false,
  walletReturn: null,
  walletCurrency: "KRW",
  ledgerFilter: "all",
  purchaseRange: "all",
  reveal: [],
  revealIndex: 0,
  country: "",
  region: "",
  receiver: "",
  phone: "",
  email: "",
  postcode: "",
  address: "",
  addressDetail: "",
  city: "",
  province: "",
  cardId: "",
  cardFrom: "album",
  addressId: "",
  postcodeOpen: false,
  postcodeError: false,
  shipments: [],
  focusTrack: "all",
  shipmentId: "",
  searchOpen: false,
  menuOpen: false,
  menuGroups: { mypage: false, artist: false, support: false },
  query: "",
  catalogQuery: "",
  catalogSearch: false,
  catalogFilter: "all",
  catalogKind: "all",
  excludeSold: false,
  profile: "",
  profileFrom: "",
  pickMode: false,
  shipPick: false,
  picked: [],
  wished: [],
  toast: "",
  openPhase: "pack",
  openCut: "idle",
  owned: seedOwned(),
  // 포인트 교환(mock). TP와 교환 내역은 Data(wallet)에 남긴다.
  // TP는 지갑마다 따로 있다. state.tp는 지금 선택된 지갑(결제·교환에 쓰는 지갑)의 TP를 읽고 쓴다.
  get tp() { return Number(currentWallet()?.tp) || 0; },
  set tp(value) { const w = currentWallet(); if (w) w.tp = Number(value) || 0; },
  exchanges: [],
  fills: [], // 채우기(SOL → TOTT) 내역
  walletId: "",
  wallets: [],
  walletSheet: null,
  walletRename: null,
  renameText: "",
  historyWallet: "",
  historyPicker: false,
  noticeOpen: -1, // 공지사항 상세로 연 공지(보이는 목록의 순번). -1이면 목록.
  exConfirm: false, // 교환 확인 시트(되돌릴 수 없어서 한 번 더 묻는다)
  walletPick: false, // 교환·채우기·받기 화면의 사용 지갑 드롭다운
  historyOpen: null,
  exDate: "",
  exTott: "",
  exTp: "",
  exMode: "tott", // 교환 입력 기준: tott | tp
  exDone: null,
  fillSol: "",
  // 첫 진입: splash → push → marketing → consent → guide → done
  boot: "done",
  guideSeen: false,
  guidePage: 0,
};

const ORDERS_KEY = "photocard-orders-v1";
const ADDRESS_KEY = "photocard-addresses-v1";
const WALLET_KEY = "photocard-wallet-v4";
// mock 초기 TP. 저장된 지갑이 없을 때만 쓴다.
const TP_SEED = 2000000; // 데모 잔액: 5장 뽑기(최고 19,500 TP)를 100번 넘게 할 수 있게
const ONBOARD_KEY = "photocard-onboard-v1";

// 최소 교환 수량. 환율은 시세 모듈(rates)에서 온다: TP는 원화 1:1이라 1 TOTT = tottKrw TP.
const EXCHANGE_MIN = 50;

// 지갑 목록 시드(디자인 2025-08 지갑 화면). 이름·순서·대표·연결·잔액은 Data(wallet)에 남기고 NFT는 시드에서만 온다.
const WALLET_SEED = [
  { id: "phantom-1", name: "메인 지갑", full: "0x5961c3f0a8d14e7b92ab2485", balance: 123456.789123, tp: TP_SEED, sol: 3.25, main: true, connected: true, nfts: ["토마톡 링", "스테이킹"] },
  { id: "phantom-2", name: "개인 지갑", full: "0x3a8f71c0de4b9a2f5c6e921f", balance: 82340.11, tp: 35000, sol: 0.8, main: false, connected: true, nfts: [] },
  { id: "phantom-3", name: "보조 지갑", full: "0xc882b4d19e7a3f6052c7d34a", balance: 0, tp: 0, sol: 0, main: false, connected: true, nfts: [] },
];
// mock 보내기·받기. days는 며칠 전인지(이번 달 안으로 묶는다).
const WALLET_MOCK_ROWS = {
  "phantom-1": [
    // 오늘 자: TP 줄(교환·사용)과 TOTT 줄(보내기·받기)을 한 화면에서 비교해 보려는 예시
    { kind: "receive", days: 0, time: "23:10", tott: 1200, status: "검증완료" },
    { kind: "exchange", days: 0, time: "23:20", tott: -500, tp: 500, status: "완료" },
    { kind: "send", days: 0, time: "23:30", tott: -250.5, status: "성공" },
    { kind: "receive", days: 2, tott: 14.51136, status: "검증완료" },
    { kind: "send", days: 2, tott: -14.51136, status: "진행중" },
    { kind: "receive", days: 5, tott: 14.51136, status: "만료" },
    { kind: "send", days: 5, tott: -14.51136, status: "실패" },
    { kind: "send", days: 7, tott: -14.51136, status: "성공" },
  ],
  "phantom-2": [
    { kind: "receive", days: 3, tott: 3.2, status: "성공" },
  ],
};

function seedWallets() {
  return WALLET_SEED.map((item) => ({ ...item, nfts: [...item.nfts] }));
}

function loadWallet() {
  state.wallets = seedWallets();
  try {
    const saved = Data.get("wallet");
    if (saved) {
      state.exchanges = Array.isArray(saved.exchanges) ? saved.exchanges : [];
      state.fills = Array.isArray(saved.fills) ? saved.fills : [];
      state.feeLog = Array.isArray(saved.feeLog) ? saved.feeLog : [];
      if (Array.isArray(saved.wallets) && saved.wallets.length) {
        const seeded = new Map(state.wallets.map((item) => [item.id, item]));
        state.wallets = saved.wallets.map((item) => ({
          id: String(item.id),
          name: String(item.name || "계정이름"),
          full: String(item.full || seeded.get(item.id)?.full || ""),
          balance: Number(item.balance) || 0,
          // 지갑별 TP가 없던 저장본: 계정 공통이던 TP는 대표 지갑으로 옮기고 나머지는 시드 값
          tp: Number.isFinite(Number(item.tp)) ? Number(item.tp) : (item.main ? Number(saved.tp) || 0 : (seeded.get(item.id)?.tp || 0)),
          sol: Number.isFinite(Number(item.sol)) ? Number(item.sol) : (seeded.get(item.id)?.sol || 0),
          main: Boolean(item.main),
          connected: item.connected !== false,
          nfts: seeded.get(item.id)?.nfts || [],
        }));
      } else if (Number.isFinite(Number(saved.balance))) {
        // v3: 지갑 하나의 잔액만 저장하던 형식
        state.wallets[0].balance = Number(saved.balance);
        state.wallets[0].tp = Number(saved.tp) || 0;
      }
      state.walletId = typeof saved.walletId === "string" ? saved.walletId : "";
      state.walletConnected = saved.walletConnected === true;
    }
  } catch (error) {
    console.warn(error);
  }
  if (!state.wallets.some((item) => item.main)) state.wallets[0].main = true;
  syncBalance();
}

function persistWallet() {
  Data.put("wallet", {
    exchanges: state.exchanges,
    fills: state.fills,
    feeLog: state.feeLog || [],
    walletId: state.walletId,
    walletConnected: state.walletConnected,
    wallets: state.wallets.map(({ id, name, full, balance, tp, sol, main, connected }) => ({ id, name, full, balance, tp, sol, main, connected })),
  });
}

// 대표 지갑 먼저, 그 다음 연결된 지갑 순서(지갑 관리에서 끌어서 바꾼 순서)
function walletList() {
  return [...state.wallets.filter((item) => item.main), ...state.wallets.filter((item) => !item.main)];
}

function activeWallets() {
  return walletList().filter((item) => item.connected);
}

function walletById(id) {
  return state.wallets.find((item) => item.id === id);
}

function currentWallet() {
  return walletById(state.walletId) || activeWallets()[0] || walletList()[0];
}

// 선택된 지갑이 연결 해제됐으면 대표(또는 첫 연결 지갑)로 옮기고, state.balance를 그 지갑 잔액으로 맞춘다.
function syncBalance() {
  const active = activeWallets();
  if (!active.some((item) => item.id === state.walletId)) {
    state.walletId = (active.find((item) => item.main) || active[0] || walletList()[0]).id;
  }
  state.balance = currentWallet().balance;
}

function shortAddr(full) {
  const text = String(full || "");
  return text.length > 12 ? `${text.slice(0, 6)}…${text.slice(-6)}` : text;
}

function loadOnboard() {
  try {
    const saved = Data.device.json(ONBOARD_KEY);
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    console.warn(error);
    return {};
  }
}

function saveOnboard(patch) {
  Data.device.putJson(ONBOARD_KEY, { ...loadOnboard(), ...patch });
}

loadWallet();
// 첫 실행에만 온보딩이 뜬다. 주소에 ?onboarding을 붙이면 기록과 상관없이 처음부터 다시 본다.
const BOOT_QUERY = new URLSearchParams(window.location.search);
const FORCE_ONBOARDING = BOOT_QUERY.has("onboarding");
state.boot = loadOnboard().done && !FORCE_ONBOARDING ? "done" : "splash";
// ?wallet 이면 지갑 화면으로 바로 연다(미리보기용).
if (state.boot === "done" && BOOT_QUERY.has("wallet")) {
  state.menuOpen = false;
  state.tab = "home";
  state.screen = "wallet";
}

// ---- 시세·환율 ----
// TP는 원화 1:1 고정이라 상품 가격은 시세와 무관하다. 시세는 TOTT 참고 표기와 USD 보조 표기에만 쓴다.
// API가 정해지면 관리자(배송정책 화면)의 '시세 API 주소'에 넣는다. 응답 예: { "tottKrw": 60.39, "usdKrw": 1400, "at": "2026-10-23T14:05:00Z" }
const RATES_KEY = "photocard-rates-v1";
const RATES_CONFIG_KEY = "photocard-rates-config-v1";
const RATES_INTERVAL = 5 * 60 * 1000;
const RATES_DEFAULT = { tottKrw: 1, usdKrw: 1400, at: "" };

function ratesConfig() {
  try {
    const saved = Data.get("ratesConfig") || {};
    return {
      api: String(saved.api || "").trim(),
      tottKrw: Number(saved.tottKrw) > 0 ? Number(saved.tottKrw) : RATES_DEFAULT.tottKrw,
      usdKrw: Number(saved.usdKrw) > 0 ? Number(saved.usdKrw) : RATES_DEFAULT.usdKrw,
    };
  } catch (error) {
    console.warn(error);
    return { api: "", ...RATES_DEFAULT };
  }
}

function rates() {
  const config = ratesConfig();
  try {
    const saved = Data.device.json(RATES_KEY);
    if (saved && Number(saved.tottKrw) > 0 && Number(saved.usdKrw) > 0) {
      return { tottKrw: Number(saved.tottKrw), usdKrw: Number(saved.usdKrw), at: saved.at || "", fetchedAt: Number(saved.fetchedAt) || 0 };
    }
  } catch (error) {
    console.warn(error);
  }
  return { tottKrw: config.tottKrw, usdKrw: config.usdKrw, at: "", fetchedAt: 0 };
}

// 시세 API 주소가 비어 있을 때(2026-12-09): USD 환율만 무료 공개 API(ExchangeRate-API open access, 키 없음, 하루 한 번 갱신)에서 받는다.
// TOTT 시세는 공개 API가 없어 관리자 값(없으면 기본값)을 그대로 쓴다. 하루 한 번 바뀌는 값이라 1시간에 한 번만 부른다.
// 이용 조건상 출처 표시가 필요해 환경설정 아래에 적었다. 서버가 생기면 서버가 받아 GET /app/rates로 내려 준다.
const FREE_USD_API = "https://open.er-api.com/v6/latest/USD";
const FREE_USD_EVERY = 60 * 60 * 1000;

async function fetchFreeUsd() {
  const saved = Data.device.json(RATES_KEY);
  if (saved?.source === "free" && Date.now() - (Number(saved.fetchedAt) || 0) < FREE_USD_EVERY) return false;
  try {
    const response = await fetch(FREE_USD_API, { cache: "no-store" });
    if (!response.ok) return false;
    const data = await response.json();
    const usdKrw = Number(data?.rates?.KRW);
    if (data?.result !== "success" || !(usdKrw > 0)) return false;
    const at = data.time_last_update_unix ? new Date(data.time_last_update_unix * 1000).toISOString() : new Date().toISOString();
    Data.device.putJson(RATES_KEY, { tottKrw: ratesConfig().tottKrw, usdKrw, at, fetchedAt: Date.now(), source: "free" });
    paintPrices();
    return true;
  } catch (error) {
    console.warn(error);
    return false; // 실패하면 마지막으로 받은 값(없으면 관리자 값 · 기본값)을 그대로 쓴다
  }
}

async function fetchRates() {
  const url = ratesConfig().api;
  if (!url) return fetchFreeUsd();
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return false;
    const data = await response.json();
    const tottKrw = Number(data.tottKrw);
    const usdKrw = Number(data.usdKrw);
    if (!(tottKrw > 0) || !(usdKrw > 0)) return false;
    Data.device.putJson(RATES_KEY, { tottKrw, usdKrw, at: data.at || new Date().toISOString(), fetchedAt: Date.now() });
    paintPrices();
    return true;
  } catch (error) {
    console.warn(error);
    return false;
  }
}

let ratesTimer = 0;

function startRates() {
  fetchRates();
  window.clearInterval(ratesTimer);
  ratesTimer = window.setInterval(fetchRates, RATES_INTERVAL);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (Date.now() - (rates().fetchedAt || 0) >= RATES_INTERVAL) fetchRates();
  });
}

function isKorean() {
  return (document.documentElement.lang || "ko").toLowerCase().startsWith("ko");
}

function tpNumber(amount) {
  return Math.round(Number(amount) || 0).toLocaleString("ko-KR");
}

// 보조 표기: TP는 원화 1:1, USD는 환율로 나눈다. 한국어면 ₩ 먼저, 아니면 $ 먼저.
function priceSub(tp) {
  const amount = Number(tp) || 0;
  const { usdKrw } = rates();
  const won = `₩${Math.round(amount).toLocaleString("ko-KR")}`;
  const dollar = `$${(amount / usdKrw).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return isKorean() ? `≈ ${won} · ${dollar}` : `≈ ${dollar} · ${won}`;
}

// 홈 타일처럼 좁은 자리에는 환산 통화를 한 가지만 보여준다: 한국어면 ₩, 그 외는 $.
function priceSubOne(tp) {
  const amount = Number(tp) || 0;
  if (isKorean()) return `≈ ₩${Math.round(amount).toLocaleString("ko-KR")}`;
  const { usdKrw } = rates();
  return `≈ $${(amount / usdKrw).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// 결제 시트 아래 한 줄(2026-12-09 정리): 결제는 TP로만 하므로 TOTT 환율은 빼고, ≈ 금액이 무엇인지만 알려 준다.
// 시세를 아직 못 받았을 때 "기본값"이라고 쓰면 헷갈려서 시각만 빼고 보여 준다.
function rateNote() {
  const { at, usdKrw } = rates();
  const when = at ? ` (${clockText(new Date(at)).slice(11)} 기준)` : "";
  return `≈ 금액은 참고용이에요. 1 TP = ₩1 · $1 = ₩${Math.round(usdKrw).toLocaleString("ko-KR")}${when}`;
}

function paintPrices() {
  document.querySelectorAll("[data-price-sub]").forEach((node) => {
    node.textContent = node.dataset.one !== undefined ? priceSubOne(node.dataset.priceSub) : priceSub(node.dataset.priceSub);
  });
  document.querySelectorAll("[data-rate-note]").forEach((node) => {
    node.textContent = rateNote();
  });
}

function orderCards(cardIds) {
  return cardIds.map((id) => {
    const card = state.owned.find((item) => item.id === id);
    return card
      ? { id: card.id, artist: card.artist, album: card.album, no: card.no, code: card.code || "", front: card.front || "", member: card.member || "" }
      : { id, artist: "", album: "", no: "", member: "" };
  });
}

function persistOrders() {
  const purchases = readOrderStore().filter((order) => order.kind === "purchase");
  const ships = state.shipments.map((order) => ({
    id: order.id,
    kind: "ship",
    status: order.status,
    place: order.place || "",
    receiver: order.receiver || "",
    phone: order.phone || "",
    address: order.address || "",
    carrier: order.carrier || "",
    carrierName: order.carrierName || "",
    tracking: order.tracking || "",
    requestedOn: order.requestedOn || "",
    feeText: order.feeText || "",
    feeTp: order.feeTp ?? null,
    feeStatus: order.feeStatus || "",
    feePaidAt: order.feePaidAt || "",
    feeWallet: order.feeWallet || "",
    feeRefundAt: order.feeRefundAt || "",
    feeRefundDone: Boolean(order.feeRefundDone),
    method: order.method || "",
    shippedOn: order.shippedOn || "",
    deliveredOn: order.deliveredOn || "",
    memo: order.memo || "",
    problem: Boolean(order.problem),
    exception: order.exception || "",
    email: order.email || "",
    postcode: order.postcode || "",
    cardIds: order.cardIds,
    cards: order.cards?.length ? order.cards : orderCards(order.cardIds),
  }));
  Data.put("orders", { orders: [...purchases, ...ships] });
}

function readOrderStore() {
  const saved = Data.get("orders");
  return Array.isArray(saved?.orders) ? saved.orders : [];
}

function seedPurchases(owned) {
  const groups = new Map();
  owned.forEach((card) => {
    const key = `${card.artist}|${card.album}`;
    const list = groups.get(key) || [];
    list.push(card);
    groups.set(key, list);
  });
  return [...groups.values()].map((cards, index) => {
    const item = catalog().find((pack) => pack.artist === cards[0].artist && pack.album === cards[0].album);
    return {
      id: `PU_${index + 1}`,
      kind: "purchase",
      status: "paid",
      purchasedOn: cards.find((card) => card.purchasedOn)?.purchasedOn || isoDate(),
      productId: item?.id || "",
      productName: item ? productName(item) : cards[0].album,
      artist: cards[0].artist,
      album: cards[0].album,
      count: cards.length,
      price: item ? item.price * cards.length : null,
      cards: cards.map((card) => ({
        id: card.id,
        artist: card.artist,
        album: card.album,
        no: card.no,
        code: card.code || "",
        front: card.front || "",
        member: card.member || "",
      })),
    };
  });
}

function persistPurchase(record) {
  const orders = readOrderStore().filter((order) => order.id !== record.id);
  orders.unshift(record);
  Data.put("orders", { orders });
}

function loadOrders() {
  const orders = readOrderStore();
  return orders.length ? orders : null;
}

function applyStoredOrders(orders) {
  state.shipments = orders.map((order) => {
    const filled = { ...order, kind: "ship" };
    if (!filled.requestedOn) filled.requestedOn = isoDate(3);
    return filled;
  });
  orders.forEach((order) => {
    order.cardIds.forEach((id) => {
      const card = state.owned.find((item) => item.id === id);
      if (card && TRACK.includes(order.status)) card.status = order.status;
    });
  });
}

function shipStub(order) {
  return !order.receiver && !order.requestedOn && !order.tracking;
}

// 뽑은 카드는 구매 기록에만 저장되므로, 시작할 때 구매 기록에서 보유 카드를 되살린다(2026-12-07).
// 예전 저장본은 보유 번호가 겹칠 수 있어, 겹치면 새 번호를 주고 기록도 고친다.
function restoreDrawnCards() {
  const orders = readOrderStore();
  const seeded = new Set(state.owned.map((card) => card.id));
  const taken = new Set(seeded);
  const num = (id) => Number(String(id).replace("UC_", "")) || 0;
  const purchases = orders.filter((order) => order.kind === "purchase" && Array.isArray(order.cards));
  nextId = Math.max(nextId, ...purchases.flatMap((order) => order.cards.map((card) => num(card.id) + 1)));
  let changed = false;
  // 앱에서 실제로 뽑은 기록만 되살린다(결제 지갑이 적혀 있다). 관리자 예시 주문은 건너뛴다.
  [...purchases].reverse().filter((order) => order.wallet !== undefined).forEach((order) => {
    order.cards.forEach((card) => {
      if (seeded.has(card.id)) return;
      if (taken.has(card.id)) {
        card.id = `UC_${nextId}`;
        nextId += 1;
        changed = true;
      }
      taken.add(card.id);
      state.owned.push({
        id: card.id,
        status: "stored",
        purchasedOn: order.purchasedOn || isoDate(),
        productId: order.productId || "",
        artist: card.artist || order.artist,
        album: card.album || order.album,
        no: card.no,
        code: card.code || "",
        front: card.front || "",
        member: card.member || "",
        rarity: card.rarity,
      });
    });
  });
  if (changed) Data.put("orders", { orders });
}
restoreDrawnCards();

const storedOrders = loadOrders();
if (storedOrders) {
  const ships = storedOrders.filter((order) => order.kind !== "purchase");
  if (ships.length && ships.every(shipStub)) {
    state.shipments = seedShipments(state.owned);
    persistOrders();
  } else applyStoredOrders(ships);
} else {
  state.shipments = seedShipments(state.owned);
  persistOrders();
}

// 본사가 배송비를 환불하면(feeStatus refunded) 앱을 열 때 결제한 지갑에 TP를 한 번 돌려준다.
function applyFeeRefunds() {
  let changed = false;
  state.shipments.forEach((order) => {
    if (order.feeStatus !== "refunded" || order.feeRefundDone || !(Number(order.feeTp) > 0)) return;
    const wallet = walletById(order.feeWallet) || currentWallet();
    if (wallet === currentWallet()) state.tp += Number(order.feeTp);
    else wallet.tp = Number(wallet.tp || 0) + Number(order.feeTp);
    order.feeRefundDone = true;
    changed = true;
  });
  if (changed) { persistWallet(); persistOrders(); }
}
applyFeeRefunds();

// 고객이 받았어요(2026-12-10): 배송 중 → 수령 완료.
function receiveShipment(id) {
  const order = state.shipments.find((item) => item.id === id);
  if (!order || order.status !== "shipped") return;
  order.status = "delivered";
  order.deliveredOn = isoDate();
  order.cardIds.forEach((cardId) => { const card = state.owned.find((item) => item.id === cardId); if (card) card.status = "delivered"; });
  persistOrders();
  toast("수령 완료로 바꿨어요");
  render();
}
// 배송 준비 전까지 고객이 취소(2026-12-10): 카드는 보관함으로, 낸 배송비는 결제한 지갑으로 바로 돌려준다.
function cancelShipment(id) {
  const order = state.shipments.find((item) => item.id === id);
  if (!order || order.status !== "shipping_requested") return;
  const fee = order.feeStatus === "paid" ? Number(order.feeTp || 0) : 0;
  if (fee > 0) {
    const wallet = walletById(order.feeWallet) || currentWallet();
    if (wallet === currentWallet()) state.tp += fee;
    else wallet.tp = Number(wallet.tp || 0) + fee;
    state.feeLog = state.feeLog || [];
    state.feeLog.push({ wallet: wallet.id, at: order.feePaidAt || new Date().toISOString(), label: "TP 사용 · 배송비", tp: -fee });
    state.feeLog.push({ wallet: wallet.id, at: new Date().toISOString(), label: "배송비 환불 · 신청 취소", tp: fee });
  }
  order.cardIds.forEach((cardId) => { const card = state.owned.find((item) => item.id === cardId); if (card) card.status = "stored"; });
  state.shipments = state.shipments.filter((item) => item.id !== id);
  state.cancelArm = "";
  persistWallet();
  persistOrders();
  toast(fee > 0 ? `신청을 취소했어요. 배송비 ${tpText(fee)} TP를 돌려드렸어요` : "신청을 취소했어요");
  state.screen = "track";
  state.shipmentId = "";
  render();
}

function payShipFee(id) {
  const order = state.shipments.find((item) => item.id === id);
  if (!order || order.feeStatus !== "due") return;
  const fee = Number(order.feeTp || 0);
  if (state.tp < fee) { toast(`TP가 ${tpText(fee - state.tp)} 모자라요. TP를 채운 뒤 다시 눌러 주세요`); return; }
  state.tp -= fee;
  order.feeStatus = "paid";
  order.feePaidAt = new Date().toISOString();
  order.feeWallet = currentWallet().id;
  persistWallet();
  persistOrders();
  toast(`배송비 ${tpText(fee)} TP를 결제했어요`);
  render();
}
document.addEventListener("click", (event) => {
  const pay = event.target.closest("[data-ship-pay]");
  if (pay) payShipFee(pay.dataset.shipPay);
  const got = event.target.closest("[data-ship-received]");
  if (got) receiveShipment(got.dataset.shipReceived);
  const arm = event.target.closest("[data-ship-cancel-arm]");
  if (arm) { state.cancelArm = arm.dataset.shipCancelArm; render(); }
  if (event.target.closest("[data-ship-cancel-no]")) { state.cancelArm = ""; render(); }
  const cancel = event.target.closest("[data-ship-cancel]");
  if (cancel) cancelShipment(cancel.dataset.shipCancel);
});

function ensurePurchases() {
  const orders = readOrderStore();
  if (orders.some((order) => order.kind === "purchase")) return;
  const purchases = seedPurchases(state.owned);
  const ships = orders.filter((order) => order.kind !== "purchase");
  Data.put("orders", { orders: [...purchases, ...ships] });
}

const app = document.querySelector("#app");

const ARTIST_NAMES = {
  cortis: "CORTIS",
  seventeen: "SEVENTEEN",
  twice: "TWICE",
  blackpink: "BLACKPINK",
  bts: "BTS",
  holding: "미분류",
};

// 선반 묶음: 카탈로그의 SHELF_GROUPS + 관리자에서 새로 만든 일반 상품(묶인 행사의 앨범 이미지로 선반을 만든다).
function shelfGroupsAll() {
  const store = registerStore();
  const extra = [];
  (store?.products || []).forEach((entry) => {
    if (entry.deletedAt || entry.tier !== "normal" || SHELF_GROUPS.some((group) => group.id === entry.id)) return;
    const sources = (entry.packIds || []).map((id) => (store.packs || []).find((source) => source.id === id)).filter(Boolean);
    const covers = [...new Set(sources.map((source) => source.cover).filter(Boolean))];
    extra.push({
      id: entry.id,
      artistId: entry.artistId,
      artist: ARTIST_NAMES[entry.artistId] || entry.artistId,
      price: entry.price,
      kinds: sources.reduce((n, source) => n + (source.cards || []).length, 0),
      covers,
      shelfCovers: [],
      extra: [],
      groupPhoto: "",
    });
  });
  return [...SHELF_GROUPS, ...extra];
}

function shelfGroupOf(id) {
  return shelfGroupsAll().find((group) => group.id === id) || null;
}

const FACTS = {
  unit: "1장",
  size: "55 × 85 mm",
  type: "Official MD",
  state: "미사용 공식 MD",
  keep: "가능",
  ship: "국내·해외 실물 배송 가능",
};

// 배송은 Ver.02라 '배송 가능' 혜택은 뺀다.
const PERKS = ["실물 카드", "보관 가능"];

const GUIDES = {
  random: [
    "상품마다 구성된 포토카드 중 1장이 랜덤으로 제공돼요.",
    "동일한 카드가 다시 나올 수 있어요.",
    "현재 재고 기준이며 품절 카드는 뽑히지 않아요.",
  ],
  photocard: [
    "뽑은 포토카드는 보유카드에서 확인이 가능해요.",
    "배송 기능은 추후 업데이트 될 예정이에요.(국내, 해외)",
    "공식 상품의 제작 및 포장 과정에서 미세한 스크래치, 인쇄점, 재단차이가 있을 수 있어요.",
    "상품은 구매 후 교환 또는 환불이 불가능합니다.",
  ],
};

const SHEET_NOTES = [
  "뽑은 카드는 보유 카드에 보관됩니다.",
  "동일 카드가 중복으로 뽑힐 수 있습니다.",
];

function registerStore() {
  return Data.get("catalog");
}

function linesOf(value, fallback) {
  const custom = String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return custom.length ? custom : fallback;
}

function factValue(item, key) {
  const value = String(item?.facts?.[key] || "").trim();
  return value || FACTS[key];
}

function perkLabels(item) {
  const custom = (item?.perks || []).slice(0, PERKS.length).map((line) => String(line || "").trim());
  if (!custom.some(Boolean)) return PERKS;
  return PERKS.map((label, index) => custom[index] || label);
}

function summaryLine(item) {
  return String(item?.summary || "").trim() || "공식 실물 포토카드 랜덤팩";
}

// 관리자 값은 앞의 두 칸만 쓴다. 세 번째 칸(옛 배송 문구)은 더 이상 쓰지 않는다.
function sheetNotes(item) {
  const notes = (item?.sheetNotes || []).slice(0, SHEET_NOTES.length);
  return SHEET_NOTES.map((line, index) => String(notes[index] || "").trim() || line);
}

// 관리자 카드 → 앱 카드. unitId(앨범/특전 유닛)는 상세 그룹에 필요하니 같이 넘긴다.
function normCard(card) {
  return {
    no: card.no,
    code: card.code || "",
    front: card.front || "",
    back: card.back || "",
    member: card.member || "",
    rarity: card.rarity || "NORMAL",
    stock: card.stock,
    unitId: card.unitId || "",
  };
}

function packExtras(pack) {
  return {
    displayName: pack.displayName || "",
    summary: pack.summary || "",
    perks: pack.perks || null,
    facts: pack.facts || null,
    guides: pack.guides || null,
    sheetNotes: pack.sheetNotes || null,
  };
}

function packToProduct(pack) {
  return {
    id: pack.id,
    artist: shownArtist(pack, ARTIST_NAMES[pack.artistId]),
    artistId: pack.artistId,
    album: pack.album || "",
    eventType: pack.eventType || "",
    eventName: pack.eventName || "",
    eventNameKo: pack.eventNameKo || "",
    eventNameEn: pack.eventNameEn || "",
    cover: pack.cover || "",
    price: Number(pack.price) || 0,
    home: Boolean(pack.home),
    cards: (pack.cards || []).map(normCard),
    ...packExtras(pack),
  };
}

function applyPack(item) {
  const pack = registerPack(item.id);
  if (!pack) return item;
  const cards = pack.cards?.length
    ? pack.cards.map(normCard)
    : item.cards;
  return {
    ...item,
    artistId: pack.artistId || item.artistId,
    artist: shownArtist(pack, item.artist),
    album: pack.album != null ? pack.album : item.album,
    eventName: pack.eventName != null ? pack.eventName : item.eventName,
    eventNameKo: pack.eventNameKo != null ? pack.eventNameKo : (item.eventNameKo || ""),
    eventNameEn: pack.eventNameEn != null ? pack.eventNameEn : (item.eventNameEn || ""),
    eventType: pack.eventType || item.eventType,
    cover: pack.cover || item.cover,
    price: pack.price != null ? Number(pack.price) : item.price,
    cards,
    ...packExtras(pack),
  };
}

function catalog() {
  const saved = registerStore();
  const packs = (saved?.packs || []).filter((pack) => !pack.deletedAt);
  // 지운 상품: 새 구조는 products의 deletedAt, 예전 구조는 packs의 deletedAt.
  const removed = new Set((Array.isArray(saved?.products) ? saved.products : saved?.packs || []).filter((entry) => entry.deletedAt).map((entry) => entry.id));
  const base = [...PRODUCTS, ...RARE_LIST];
  const known = new Set(base.map((item) => item.id));
  const merged = base.map(applyPack).filter((item) => !removed.has(item.id));
  if (Array.isArray(saved?.products)) {
    // 관리자 '상품 묶기'에서 새로 만든 상품
    saved.products.filter((entry) => !entry.deletedAt && !known.has(entry.id) && entry.home).forEach((entry) => {
      const bundle = bundleFromStore(saved, entry);
      const first = (saved.packs || []).find((source) => entry.packIds?.includes(source.id));
      merged.push({
        ...packToProduct({ ...bundle, album: ARTIST_NAMES[entry.artistId] || entry.artistId, cover: first?.cover || "" }),
        tier: entry.tier,
        displayName: entry.displayName || "",
      });
    });
    return merged;
  }
  packs.forEach((pack) => {
    if (known.has(pack.id) || !pack.home) return;
    merged.push(packToProduct(pack));
  });
  return merged;
}

function product(id) {
  return catalog().find((item) => item.id === id) || null;
}

// 상품 이름(2026-12-01): 상품은 가수마다 일반·레어 하나씩이라 따로 이름을 짓지 않는다.
//   상세·결제 제목은 kindName(가수는 바로 위에 보인다), 가수가 안 보이는 곳(주문·공유·카드 상세)은 productName.
function kindName(item) {
  return isRare(item) ? "레어 랜덤" : "일반 랜덤";
}
function productName(item) {
  if (!item) return "";
  return `${shownArtist(item, item.artist)} ${kindName(item)}`;
}

// 구성 종수 기준으로 안내하고, 품절로 지금 뽑을 수 있는 종수가 줄었으면 그것도 같이 적는다.
// 상품용 한 줄: 레어는 종수를 숨긴다(구성 숫자 없애기). 결제 시트·배너 등 상품 단위 문구는 이걸 쓴다.
function lineupFor(item) {
  if (!item) return "";
  return isRare(item) ? "특전 카드 중 랜덤 1장" : lineup(item.cards.length);
}

function lineup(count, drawable, minKinds = MIN_DRAWABLE_KINDS) {
  const base = `${count}종 중 랜덤 1장`;
  if (drawable == null || drawable >= count) return base;
  if (drawable === 0) return `${base} · 모두 나갔어요`;
  // 남은 종류 기준으로 보여 준다: 4종 남으면 "4종 중 랜덤 1장", 1종이면 "남은 1종".
  if (drawable === 1) return `남은 1종 · 구성 ${count}종`;
  if (drawable >= minKinds) return `${drawable}종 중 랜덤 1장 · 구성 ${count}종`;
  if (drawable < minKinds) return `${base} · 뽑을 수 있는 종류가 ${drawable}종뿐이라 판매를 멈췄어요`;
  return `${base} · 지금 ${drawable}종 뽑기 가능`;
}

// 공식 라인업 대비 보유 표시. 데이터(재고표 `공식종수` 열 → officialKinds)는 받되 화면은 보류(2026-11-24).
// 미보유 자리를 어떻게 보일지(빈 칸 / 실물 사진 + 품절) 정해지면 켠다.
const SHOW_OFFICIAL_LINEUP = false;

function officialNote(unit, have) {
  if (!SHOW_OFFICIAL_LINEUP) return "";
  const official = Number(unit?.officialKinds) || 0;
  if (!official || official <= have) return "";
  return `공식 ${official}종 중 ${have}종 보유`;
}

// 공식 라인업에는 있지만 우리가 안 가진 카드 자리. 공식 이미지는 쓰지 않는다.
function missingSlots(unit, have) {
  if (!SHOW_OFFICIAL_LINEUP) return "";
  const official = Number(unit?.officialKinds) || 0;
  const missing = Math.max(0, official - have);
  return Array.from({ length: missing }, () => `
      <div class="slot pair is-missing">
        <div class="pair-imgs"><span class="face blank"></span><span class="face blank"></span></div>
        <small>미보유</small>
      </div>`).join("");
}

// 포토카드 결제 단위는 TP다. TOTT는 토마톡 지갑에서 TP로 바꿔 쓴다.
function tott(amount) {
  return `${tpNumber(amount)}<span class="tott">TP</span>`;
}

// TP 금액 + 원화·USD 보조 표기. 시세가 갱신되면 paintPrices()가 보조 줄만 바꾼다.
function priceBlock(amount) {
  return `<span class="price"><span class="price-main">${tott(amount)}</span><small class="price-sub" data-price-sub="${Number(amount) || 0}">${priceSub(amount)}</small></span>`;
}

function setTitle(item) {
  return productName(item);
}

// 홈 타일용 짧은 제목: "Random Photocard"는 옆의 "랜덤 1장"이 대신한다.
function shortTitle(item) {
  return shownArtist(item, item?.artist);
}

function photo(file) {
  if (!file) return "";
  if (file.startsWith("data:") || file.startsWith("http") || file.startsWith("blob:")) return file;
  // 한글 파일명(1앞/2뒤)은 경로 세그먼트별로 인코딩해야 폰/사파리에서 엑박이 안 난다.
  const path = file.startsWith("/") ? file : `/assets/photocards/${file}`;
  return path
    .split("/")
    .map((seg, index) => (index === 0 ? "" : encodeURIComponent(seg)))
    .join("/");
}

const FALLBACK_BANNERS = [
  { packId: "blackpink-random", image: "/assets/covers/BLACKPINK/07_BLACKPINK_DEADLINE_cover.jpg" },
  { packId: "seventeen-random", image: "/assets/covers/SEVENTEEN/02_SEVENTEEN_HAPPY_BURSTDAY_cover.jpg" },
  { packId: "twice-random", image: "/assets/covers/TWICE/05_TWICE_THIS_IS_FOR_cover.jpg" },
];

function bannerLines(packId, line1, line2) {
  const item = product(packId);
  const fallback1 = item ? productName(item) : "";
  const fallback2 = lineupFor(item);
  return {
    line1: String(line1 || "").trim() || fallback1,
    line2: String(line2 || "").trim() || fallback2,
  };
}

function liveBanners(place) {
  const saved = registerStore();
  if (!saved?.banners) return null;
  return saved.banners
    .filter((banner) => banner.on && banner.image && (banner.place || "top") === place)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
}

function eventBanners() {
  const live = liveBanners("top");
  if (live?.length) {
    return live.map((banner) => {
      const lines = bannerLines(banner.packId, banner.line1, banner.line2);
      return { packId: banner.packId, image: banner.image, ...lines };
    });
  }
  return FALLBACK_BANNERS.map((banner) => ({ ...banner, ...bannerLines(banner.packId) }));
}


// 관리자 저장본에서 상품 하나를 찾는다.
// 2026-12-01 구조: products(판매 상품) + packs(행사). 상품의 카드 = 묶인 행사의 카드 전부(unitId = 행사 id).
// 예전 구조(products 없음)는 packs에서 같은 id를 찾는다.
function bundleFromStore(store, product) {
  const cards = (product.packIds || []).flatMap((id) => {
    const source = (store.packs || []).find((entry) => entry.id === id && !entry.deletedAt);
    return (source?.cards || []).map((card) => ({ ...card, unitId: id }));
  });
  return { ...product, cards, units: [] };
}

function registerPack(id) {
  const store = registerStore();
  if (Array.isArray(store?.products)) {
    const product = store.products.find((entry) => entry.id === id);
    return product ? bundleFromStore(store, product) : null;
  }
  return (store?.packs || []).find((entry) => entry.id === id) || null;
}

function listed(item) {
  const pack = registerPack(item.id);
  if (pack?.deletedAt) return false;
  if (!pack) return Boolean(item.home);
  return Boolean(pack.home);
}

const SALE_WORD = { on: "", out: "품절", soon: "입고예정", stop: "판매중지", draft: "등록중" };

// 뽑을 수 있는 종류가 이 수보다 적으면 자동 판매중지. 2026-11-24에는 2(랜덤 성립 기준)였으나
// 2026-12-01 결정으로 일반·레어 모두 마지막 1장까지 판다. 다 나가면 품절.
const MIN_DRAWABLE_KINDS = 1;

function minDrawableKinds() {
  return MIN_DRAWABLE_KINDS;
}

function autoStopped(item) {
  const cards = packCards(item);
  if (!cards.length || !cards.some(stockTracked)) return false;
  return drawableCards(item).length < minDrawableKinds(item);
}

function saleOf(item) {
  if (!item) return "on";
  const pack = registerPack(item.id);
  // 재고가 0이 되면 관리자 상태가 판매중이어도 품절로 보인다(일반·레어 모두).
  if (packCards(item).some(stockTracked) && !drawableCards(item).length && (!pack || pack.status === "on")) return "out";
  if (pack) {
    if (SALE_WORD[pack.status] != null) return pack.status;
    if (pack.home) return "out";
  }
  if (item.sale === "soon") return "soon";
  if (item.sale === "out") return "out";
  return autoStopped(item) ? "stop" : "on";
}

function stockTracked(card) {
  return card && card.stock !== "" && card.stock != null;
}

function cardStock(card) {
  if (!stockTracked(card)) return 0;
  const value = Number(card.stock);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function isCardSoldOut(card) {
  return stockTracked(card) && cardStock(card) <= 0;
}

function packCards(item) {
  if (!item) return [];
  const pack = registerPack(item.id);
  return pack?.cards?.length ? pack.cards : item.cards || [];
}

function packStock(item) {
  return packCards(item).reduce((sum, card) => sum + cardStock(card), 0);
}

// 재고를 추적하는 상품은 품절(0) 카드를 빼고 뽑는다. 재고 필드가 없으면 데모처럼 전체 대상.
function drawableCards(item) {
  const cards = packCards(item);
  if (!cards.some(stockTracked)) return cards;
  return cards.filter((card) => cardStock(card) > 0);
}

// 재고를 하나도 정하지 않은 상품은 재고 제한 없이 연속 뽑기가 가능하다.
// 연속 뽑기 장수: 최대 5장, 남은 재고가 적으면 그 장수까지만(2026-12-01). 2장 미만이면 연속 뽑기 없음.
const MULTI_MAX = 5;
function multiCount(item) {
  if (!item) return 0;
  const cards = packCards(item);
  if (!cards.some(stockTracked)) return MULTI_MAX;
  return Math.min(MULTI_MAX, packStock(item));
}

function canDrawCount(item, count) {
  if (count <= 1) return drawableCards(item).length > 0;
  return count <= multiCount(item);
}

function saleWord(item) {
  return SALE_WORD[saleOf(item)] || "";
}

const MEMBER_ALIASES = {
  로제: ["로지", "rose", "rosé"],
};

function eventKindOf(item) {
  const pack = registerPack(item.id);
  const type = pack?.eventType || item.eventType;
  if (type === "album") return "album";
  if (type) return "event";
  return item.eventName ? "event" : "album";
}

function productHaystack(item) {
  const members = item.cards.map((card) => card.member).filter(Boolean);
  const memberAliases = members.flatMap((member) => MEMBER_ALIASES[member] || []);
  const names = artistNames(item.artistId);
  const albums = categoryOf(item.artistId)?.albums || [];
  const album = albums.find((entry) => entry && entry.name === item.album);
  return [
    item.artist,
    names.ko,
    names.en,
    ...aliasTokens(names.aliases),
    item.album,
    album?.nameKo,
    album?.nameEn,
    item.eventName,
    item.eventNameKo,
    item.eventNameEn,
    eventTitle(item),
    albumTitle(item),
    productName(item),
    ...members,
    ...memberAliases,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function searchIcon() {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>`;
}

function catalogChips(current, options) {
  return `<div class="artist-tabs">${options
    .map(([id, label]) => `<button type="button" data-catalog="${id}" class="${id === current ? "on" : ""}">${label}</button>`)
    .join("")}</div>`;
}

function catalogGrid(items) {
  if (!items.length) return `<p class="empty catalog-empty">찾는 상품이 없어요.</p>`;
  return `<div class="album-block"><div class="album-grid">${items.map(productTile).join("")}</div></div>`;
}

function resetCatalog() {
  state.catalogQuery = "";
  state.catalogSearch = false;
  state.catalogFilter = "all";
  state.catalogKind = "all";
  state.excludeSold = false;
}

function artistEmblems() {
  return registerStore()?.artistEmblems || {};
}

function categoryOf(artistId) {
  return (registerStore()?.categories || []).find((item) => item.id === artistId);
}

function artistNames(artistId) {
  const category = categoryOf(artistId);
  const seed = ARTIST_I18N[artistId] || {};
  return {
    ko: category && "nameKo" in category ? category.nameKo : (seed.ko || ""),
    en: category && "nameEn" in category ? category.nameEn : (seed.en || ""),
    aliases: category && "aliases" in category ? category.aliases : (seed.aliases || ""),
  };
}

function profileImage(artistId, options = {}) {
  const category = categoryOf(artistId);
  if (category?.profileImage) return category.profileImage;
  const emblem = artistEmblems()[artistId];
  if (emblem) return emblem;
  if (PROFILE_PHOTOS[artistId]) return PROFILE_PHOTOS[artistId];
  if (options.cover === false) return "";
  const pack = catalog().find((item) => item.artistId === artistId && item.cover);
  return pack?.cover || "";
}

function albumTitle(item) {
  const albums = categoryOf(item?.artistId)?.albums || [];
  const album = albums.find((entry) => entry && (entry.name === item.album || entry.nameEn === item.album || entry.nameKo === item.album));
  if (!album || typeof album !== "object") return item?.album || "";
  return localizedName(album.nameKo, album.nameEn, item.album);
}

function shownArtist(pack, fallback) {
  const names = artistNames(pack?.artistId);
  const named = localizedName(names.ko, names.en, "");
  if (named) return named;
  const category = categoryOf(pack?.artistId);
  return String(category?.profileName || category?.name || pack?.artistName || fallback || "").trim() || fallback || "미분류";
}

function artistImage(item) {
  return profileImage(item?.artistId);
}

function artistMark(item, options = {}) {
  const name = esc(item?.artist || "");
  const src = artistImage(item);
  const image = src ? `<img src="${src}" alt="" />` : "";
  const face = options.link && item?.artistId
    ? `<button type="button" data-profile="${esc(item.artistId)}" aria-label="${name} 상품">${image}</button>`
    : image;
  return `<span class="artist-mark">${face}<span>${name}</span></span>`;
}

function artistProfiles() {
  const seen = new Set();
  const profiles = [];
  catalog().filter((item) => listed(item)).forEach((item) => {
    if (!item.artistId || seen.has(item.artistId)) return;
    seen.add(item.artistId);
    profiles.push({
      id: item.artistId,
      name: item.artist,
      image: profileImage(item.artistId),
    });
  });
  return profiles;
}

function randomCardOverlay() {
  return `<span class="random-card" aria-hidden="true"><b>?</b><small>TOMATOK</small></span>`;
}

function productThumbnail(cover, badge) {
  return `
    <span class="tile-shot">
      <img class="album-cover" src="${cover}" alt="" />
      ${randomCardOverlay()}
      ${badge}
    </span>`;
}

function saleMark(item) {
  const sale = saleOf(item);
  const word = saleWord(item);
  if (!word) return "";
  return `<span class="sale-mark ${sale}">${esc(word)}</span>`;
}

function productTile(item, compact = false) {
  const word = saleWord(item);
  if (compact) {
    return `
    <button class="tile compact${word ? " sold" : ""}" data-open="${item.id}">
      ${productThumbnail(item.cover, saleMark(item))}
      <span class="tile-who">${artistMark(item)}</span>
      <span class="tile-name one">${esc(shortTitle(item))}</span>
      <span class="tile-row"><strong>${tott(item.price)}</strong></span>
      <small class="price-sub tile-sub" data-price-sub="${Number(item.price) || 0}" data-one>${priceSubOne(item.price)}</small>
    </button>`;
  }
  return `
    <button class="tile${word ? " sold" : ""}" data-open="${item.id}">
      ${productThumbnail(item.cover, saleMark(item))}
      <span class="tile-who">${artistMark(item)}</span>
      <span class="tile-name">${esc(setTitle(item))}</span>
      <span class="tile-price">${priceBlock(item.price)}</span>
    </button>`;
}

// 구성 앨범 목록. 특전은 랜덤 상품에 안 들어가므로 뺀다.
function albumNames(group) {
  if (!group) return [];
  const units = (typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : []).filter((unit) => unit.artistId === group.artistId);
  return units.filter((unit) => unit.eventType !== "pob").map((unit) => unit.name);
}

// 앨범을 한 줄에 하나씩. 이어 쓰면 눈에 안 띄어서 줄로 나눈다.
function albumLines(group, cls) {
  const names = albumNames(group);
  return names.length ? `<span class="${cls}">${names.map((name) => `<span>${esc(name)}</span>`).join("")}</span>` : "";
}

function shelfMeta(group) {
  const word = saleWord(product(group.id));
  // 'N종 랜덤' 구성 숫자는 목록에서 뺀다(2026-12-01). 품절·판매중지일 때만 그 말을 보여 준다.
  return word ? `<em class="shelf-stop">${esc(word)}</em>` : "";
}

// 목록 가격은 결제 단위인 TP로만 적는다(TP는 원화 1:1). 원화·달러 환산은 상세의 가격 블록에만.
// (지갑 쪽 wonText(krw)·tpText(n)와 이름이 겹치지 않게 listPrice)
function listPrice(amount) {
  return `${Number(amount || 0).toLocaleString("ko-KR")} TP`;
}

// 커버 한 장을 두께 있는 상자로. 앞면 이미지 + 좌우 옆면(회전하면 카메라를 향한 쪽만 보인다).
// 투명 정사각 커버(PNG·WebP): 같은 캔버스에 같은 축척으로 그리고 바닥을 맞춘 이미지(2026-11-30 결정).
// 앨범 크기 차이는 이미지 안에서 나므로 검은 바탕과 옆면 두께를 붙이지 않는다. 그림자는 앨범 모양을 따른다.
function isCutCover(src) {
  return /\.(png|webp)(\?|$)/i.test(String(src || ""));
}

function coverBox(src) {
  if (isCutCover(src)) return `<span class="cover3d is-cut"><img src="${src}" alt="" draggable="false" /></span>`;
  return `<span class="cover3d"><img src="${src}" alt="" draggable="false" /><i class="cover-edge l"></i><i class="cover-edge r"></i></span>`;
}

// 진열용 이미지 목록: 앨범 커버만. 카드 뒷면이나 가짜 자리표시로 채우지 않는다(2026-11-24 결정).
// 선반 캐러셀은 앨범 실물 비율을 살린 투명 PNG(shelfCovers)를 먼저 쓴다. 없으면 정사각 앨범 커버.
function displayCovers(group, max = FLOW_MAX_COVERS) {
  const custom = (registerPack(group.id)?.shelfCovers || []).filter(Boolean);
  const list = custom.length ? custom : group.shelfCovers?.length ? group.shelfCovers : group.covers;
  return (list || []).slice(0, max);
}

function shelfCopy(group) {
  return `
        <strong class="shelf-artist">${esc(group.artist)}</strong>
        <span class="shelf-meta">${shelfMeta(group)}</span>
        <span class="shelf-price">${listPrice(group.price)}</span>
        ${albumLines(group, "shelf-albums")}`;
}

function artistRandomTile(group) {
    return `
    <button type="button" class="artist-random-tile${saleWord(product(group.id)) ? " sold" : ""}" data-open="${esc(group.id)}" data-hero="artist">
      <img class="artist-random-photo" src="${esc(group.groupPhoto)}" alt="" />
      <span class="artist-random-fade" aria-hidden="true"></span>
      <span class="artist-random-copy">
        <strong>${esc(group.artist)}</strong>
        <span>${shelfMeta(group)}</span>
        <span class="artist-random-price">${listPrice(group.price)}</span>
        ${albumLines(group, "artist-random-albums")}
      </span>
      <img class="artist-random-mystery" src="${CARD_FRONT_FX}" alt="" />
    </button>`;
}

// ── 레어 특전 섹션(2026-12-01 시안 1) ──
// 가수마다 실제 특전 뒷면 3장을 부채꼴로 겹친다. 앞면은 구매 전 비공개 규칙 그대로 쓰지 않는다.
// 레어·스페셜 상품인가: 관리자 상품 구분(tier)이 먼저, 없으면 카탈로그(RARE_PRODUCTS).
function isRare(item) {
  if (!item) return false;
  const tier = registerPack(item.id)?.tier || item.tier;
  if (tier) return tier !== "normal";
  return RARE_LIST.some((rare) => rare.id === item.id);
}

// 상품 이미지 등급 띠(2026-12-01): 일반 랜덤은 NORMAL, 레어 랜덤은 RARE.
function gradeBand(rare) {
  return `<span class="grade-band ${rare ? "rare" : "normal"}" aria-label="${rare ? "레어" : "일반"} 상품">${rare ? "RARE" : "NORMAL"}</span>`;
}

function rareUnit(id) {
  return adminUnitOf(id) || (typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : []).find((unit) => unit.id === id) || {};
}

function rareBacks(item, max = 3) {
  // 관리자가 대표 이미지(뒷면)를 골라 두었으면 그것을 쓴다.
  const picked = (registerPack(item.id)?.heroBacks || []).filter(Boolean);
  if (picked.length) return picked.slice(0, max);
  const out = [];
  const units = new Set();
  (item.cards || []).forEach((card) => {
    if (card.back && !units.has(card.unitId)) {
      units.add(card.unitId);
      out.push(card.back);
    }
  });
  (item.cards || []).forEach((card) => {
    if (card.back && out.length < max && !out.includes(card.back)) out.push(card.back);
  });
  return out.slice(0, max);
}

function rareBadgeLabels(item) {
  const labels = (item.cards || []).map((card) => {
    const unit = rareUnit(card.unitId);
    if (!unit.badge) return "";
    if (unit.badge === "특전") return unit.eventName && unit.eventName !== "판매처 미확인" ? `${unit.eventName} 특전` : "특전";
    return [unit.eventName, unit.badge].filter(Boolean).join(" ");
  });
  return [...new Set(labels.filter(Boolean))];
}

function rareFan(item, extra = "") {
  // 빛은 카드마다 따로 지나간다(카드 모양·기울기를 따라가게). 사각형 하나로 덮지 않는다.
  // 띠는 카드 뒤에 둔다(.rare-card:nth-child 순서가 밀리지 않게).
  return `<span class="rare-fan">${rareBacks(item).map((back) => `<span class="rare-card" aria-hidden="true"><img src="${esc(photo(back))}" alt="" /></span>`).join("")}${gradeBand(true)}${extra}</span>`;
}

// 레어는 남은 장수를 보여 주지 않는다(구성 숫자 없애기, 2026-12-01). 이 수 이하로 남으면 '소량 재고'만.
const RARE_LOW = 5;

// 관리자에서 상품마다 '소량 재고' 기준을 바꿀 수 있다(없으면 RARE_LOW).
function lowStockOf(item) {
  const value = Number(registerPack(item?.id)?.lowStock);
  if (Number.isFinite(value) && value > 0) return value;
  const base = Number(displaySetting().lowStock);
  return Number.isFinite(base) && base > 0 ? base : RARE_LOW;
}

function rareLeft(item) {
  return (item.cards || []).reduce((sum, card) => sum + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0);
}

function rareTile(item) {
  const word = saleWord(item);
  const labels = rareBadgeLabels(item);
  // 목록 맨 아래는 구성 종류 수만(특전 묶음 수, 2026-12-01). 특전 이름은 상세 구성에서 보여 준다.
  return `
    <button type="button" class="rare-tile${word ? " sold" : ""}" data-open="${esc(item.id)}" data-hero="rare">
      ${word ? `<span class="rare-stamp">${esc(word)}</span>` : ""}
      ${rareFan(item, !word && rareLeft(item) <= lowStockOf(item) ? `<span class="rare-hot">${esc(displaySetting().lowStockLabel)}</span>` : "")}
      <strong class="rare-name">${esc(item.artist)}</strong>
      <span class="rare-row"><b>${listPrice(item.price)}</b></span>
      ${displaySetting().showRareKinds ? `<span class="rare-kinds">특전 ${new Set((item.cards || []).map((card) => card.unitId || card.code)).size || 1}종</span>` : ""}
    </button>`;
}

// 관리자에서 '미노출'로 둔 상품은 홈·목록에서 뺀다. 관리자 저장본이 없으면 노출.
// 관리자에서 정한 홈 노출 순서(pack.sort). 없으면 원래 순서.
function homeOrder(id) {
  const value = Number(registerPack(id)?.sort);
  return Number.isFinite(value) ? value : 999;
}

function shownOnHome(id) {
  const pack = registerPack(id);
  if (!pack) return true;
  return !pack.deletedAt && Boolean(pack.home);
}

function homeRareItems(query) {
  return catalog()
    .filter((item) => isRare(item))
    .filter((item) => shownOnHome(item.id) && saleOf(item) !== "draft")
    .sort((a, b) => homeOrder(a.id) - homeOrder(b.id))
    .filter((item) => !query || `${item.artist} ${item.artistId} ${rareBadgeLabels(item).join(" ")}`.toLowerCase().includes(query));
}

// 홈 레일은 관리자 화면 설정의 '홈 최대 개수'(기본 10)까지만. 나머지는 전체보기에서 본다.
function homeRareRail(query) {
  const all = homeRareItems(query);
  const max = Math.max(1, Number(displaySetting().rareHomeMax) || 10);
  const items = query ? all : all.slice(0, max);
  if (!items.length) return "";
  return `<div class="rare-rail" data-rare-rail>${items.map(rareTile).join("")}</div>`;
}

// 레어 레일 자동 넘김: 화면 설정의 간격(기본 3초)마다 한 칸, 한 방향으로 계속. 손으로 만지면 5초 쉰다.
// render가 DOM을 새로 그려도 state.rareIndex로 같은 칸에서 이어진다.
let rareTimer = 0;
let rareHoldUntil = 0;
function rareStep(rail) {
  const tile = rail.querySelector(".rare-tile");
  if (!tile) return 0;
  return tile.getBoundingClientRect().width + parseFloat(getComputedStyle(rail).columnGap || "0");
}
function startRareRail() {
  clearInterval(rareTimer);
  const rail = document.querySelector("[data-rare-rail]");
  if (!rail) return;
  const set = displaySetting();
  const hold = () => {
    rareHoldUntil = Date.now() + 5000;
  };
  rail.addEventListener("pointerdown", hold);
  rail.addEventListener("touchstart", hold, { passive: true });
  rail.addEventListener("wheel", hold, { passive: true });
  if (!set.rareAutoSlide || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const seconds = Math.max(2, Number(set.rareSlideSeconds) || 3);
  // 한 방향으로 끝없이 넘긴다: 한 칸 부드럽게 넘긴 뒤, 지나간 첫 카드를 맨 뒤로 옮기고 그만큼 스크롤을 되돌린다(눈에 안 보이게).
  // 예전에는 끝에서 처음으로 되감아 왔다 갔다 하는 것처럼 보였다.
  rareTimer = setInterval(() => {
    if (!rail.isConnected) {
      clearInterval(rareTimer);
      return;
    }
    if (Date.now() < rareHoldUntil || document.hidden) return;
    const size = rareStep(rail);
    if (!size || rail.scrollWidth <= rail.clientWidth + 4) return;
    // 넘김 애니메이션이 끝난 뒤(scrollend, 없으면 900ms 뒤) 지나간 카드를 뒤로 옮긴다.
    let done = false;
    const settle = () => {
      if (done) return;
      done = true;
      rail.removeEventListener("scrollend", settle);
      if (!rail.isConnected || Date.now() < rareHoldUntil) return;
      const snap = rail.style.scrollSnapType;
      rail.style.scrollSnapType = "none";
      while (rail.scrollLeft >= size - 2 && rail.firstElementChild) {
        rail.appendChild(rail.firstElementChild);
        rail.scrollLeft -= size;
      }
      rail.style.scrollSnapType = snap;
    };
    rail.addEventListener("scrollend", settle);
    window.setTimeout(settle, 900);
    rail.scrollTo({ left: rail.scrollLeft + size, behavior: "smooth" });
  }, seconds * 1000);
}

// 레어 전체보기는 2열이라 짝수(기본 6)개씩 보여 주고 '더보기'로 그만큼 더 연다.
function rarePageSize() {
  const value = Math.max(2, Number(displaySetting().rarePageSize) || 6);
  return value % 2 ? value + 1 : value;
}

function rareShownCount(total) {
  return Math.min(total, Math.max(rarePageSize(), state.rareShown || 0));
}

// 레어 특전 전체보기: 홈 레일과 같은 카드를 2열 목록으로 쭉 보여 준다.
function rareListPage() {
  const items = homeRareItems("");
  return `
    ${topBar(esc(displaySetting().rareTitle))}
    <div class="scroll">
      <div class="list-head">
        <b>총 ${items.length}개</b>
        ${displaySetting().rareSub ? `<span>${esc(displaySetting().rareSub)}</span>` : ""}
      </div>
      ${items.length ? `<div class="rare-grid">${items.slice(0, rareShownCount(items.length)).map(rareTile).join("")}</div>${items.length > rareShownCount(items.length) ? `<button type="button" class="more-btn rare-more" data-rare-more>더보기 <span>${Math.min(rarePageSize(), items.length - rareShownCount(items.length))}개</span></button>` : ""}` : `<p class="empty">판매 중인 레어 특전이 없어요.</p>`}
    </div>`;
}

function homeShelfGroups(query) {
  return shelfGroupsAll().filter((group) => shownOnHome(group.id) && !isRare(product(group.id))).sort((a, b) => homeOrder(a.id) - homeOrder(b.id)).filter((group) => {
    if (!query) return true;
    const hay = `${group.artist} ${group.artistId} ${group.kinds}종`.toLowerCase();
    return hay.includes(query);
  });
}

function homeArtistTiles(query) {
  return homeShelfGroups(query).map(artistRandomTile).join("");
}

// ── 커버플로우 진열(선반형과 비교용) ──
// 가로 스크롤 스냅이 드래그·관성·정지를 맡고, 스크롤 위치로 기울기·크기·밝기만 계산한다.
// 커버는 높이 고정·폭은 원본 비율. 가로로 긴 앨범도 세로로 긴 앨범도 바닥을 맞춰 선다.
const FLOW_SPACING = 92; // 한 칸 기준 거리(px). 기울기 계산 단위.
const FLOW_BASE_TILT = -8; // 가운데 앨범도 살짝 돌려 옆면(두께)이 보이게 한다.
const FLOW_MAX_COVERS = 5;

// 선반 커버플로우: 검정 널빤지·받침대 위에서 순환 캐러셀이 돈다(2026-11-24 확정 진열).
function flowStage(group) {
  const real = displayCovers(group, 3);
  // 1장이면 같은 커버 3장, 2장이면 번갈아 4장으로 채워 순환이 자연스럽게 보인다. 3장 이상은 복제하지 않는다.
  const target = real.length === 1 ? 3 : real.length === 2 ? 4 : real.length;
  const covers = [];
  while (real.length && covers.length < target) covers.push(real[covers.length % real.length]);
  const items = covers.map((src) => `<span class="flow-item">${coverBox(src)}</span>`).join("");
  return `
    <span class="flow-stage on-shelf" data-open="${esc(group.id)}" data-hero="sflow">
      ${gradeBand(false)}
      <span class="flow-scene" data-flow>${items}</span>
      <span class="shelf-ledge" aria-hidden="true"></span>
      <img class="flow-mystery" src="${CARD_FRONT_FX}" alt="" />
    </span>`;
}

function shelfFlowRow(group) {
  return `
    <div class="flow-row sflow-row${saleWord(product(group.id)) ? " sold" : ""}">
      <button type="button" class="flow-copy" data-open="${esc(group.id)}" data-hero="sflow">
        <strong class="shelf-artist">${esc(group.artist)}</strong>
        <span class="shelf-meta">${shelfMeta(group)}</span>
        <span class="shelf-price">${listPrice(group.price)}</span>
        ${displaySetting().showNormalKinds ? `<span class="shelf-kinds">포토카드 ${(product(group.id)?.cards || []).length || group.kinds}종</span>` : ""}
      </button>
      ${flowStage(group)}
    </div>`;
}

// 홈 일반 목록: 관리자 화면 설정의 개수(기본 5)씩 보여 주고 '더보기'로 그만큼 더 연다.
function normalPageSize() {
  return Math.max(1, Number(displaySetting().normalPageSize) || 5);
}

function homeNormalRows(groups) {
  const shown = Math.max(normalPageSize(), state.normalShown || 0);
  const rows = groups.slice(0, shown).map(shelfFlowRow).join("");
  const more = groups.length > shown
    ? `<button type="button" class="more-btn" data-normal-more>더보기 <span>${Math.min(normalPageSize(), groups.length - shown)}개</span></button>`
    : "";
  return `<div class="flow rows">${rows}</div>${more}`;
}

// 일반 랜덤 전체보기: 홈과 같은 선반 줄을 전부.
function normalListPage() {
  const groups = homeShelfGroups("");
  return `
    ${topBar(esc(displaySetting().normalTitle))}
    <div class="scroll">
      <div class="list-head">
        <b>총 ${groups.length}개</b>
        ${displaySetting().normalSub ? `<span>${esc(displaySetting().normalSub)}</span>` : ""}
      </div>
      <div class="shelf-wrap home-two normal-list">
        <section class="home-section album-section flow-section sflow-section">
          ${groups.length ? `<div class="flow rows">${groups.map(shelfFlowRow).join("")}</div>` : `<p class="empty">판매 중인 상품이 없어요.</p>`}
        </section>
      </div>
    </div>`;
}

function homeShelfFlowRows(query) {
  return homeShelfGroups(query).map(shelfFlowRow).join("");
}

// 순환 커버플로우. 정면 기준 칸 번호 d로 배치한다: 왼쪽 1칸(-1), 정면(0), 나머지는 오른쪽(1, 2…).
// 왼쪽으로 밀려난 앨범은 보이지 않는 구간에서 오른쪽 끝으로 돌아간다. 2장이면 왼쪽 칸은 비운다.
// 무대 안 가장 넓은 커버 폭. 이미지 로드 전엔 0이라 기본 간격을 쓴다.
function widestItem(scene, selector) {
  let width = 0;
  // offsetWidth는 3D 회전 전의 실제 폭. getBoundingClientRect는 기울어진 투영 폭이라 작게 나온다.
  scene.querySelectorAll(selector).forEach((item) => { width = Math.max(width, item.offsetWidth); });
  return width;
}

// 이미지가 다 뜨면 간격을 다시 계산해 그린다(가로형 커버가 겹치지 않게).
function repaintOnLoad(scene, paint) {
  scene.querySelectorAll("img").forEach((img) => {
    if (!img.complete) img.addEventListener("load", paint, { once: true });
  });
}

// 1·2장도 무한 순환이다. 같은 장이 동시에 두 번 보이지 않도록, 왼쪽으로 사라지는 구간과
// 오른쪽에서 나타나는 구간을 투명하게 해 교대시킨다(1장: [-0.5, 0.5), 2장: [-0.5, 1.5)).
function flowSlot(index, pos, count) {
  const lo = count >= 3 ? -1.5 : -0.5;
  const d = index - pos;
  return ((((d - lo) % count) + count) % count) + lo;
}

function flowFade(d, count) {
  if (count >= 3) {
    if (d < -1) return Math.max(0, 1 - (-d - 1) * 2);
    if (d > 2.2) return Math.max(0, 1 - (d - 2.2) * 2);
    return 1;
  }
  if (d < 0) return Math.max(0, 1 - (-d) / 0.5);          // 왼쪽으로 나가며 사라진다
  if (count === 1) return Math.max(0, 1 - d / 0.5);        // 오른쪽에서 들어오며 나타난다
  if (d > 1.2) return Math.max(0, 1 - (d - 1.2) / 0.3);    // 2장: 오른쪽 끝에서 들어온다
  return 1;
}

function paintFlow(scene, pos) {
  const items = scene.querySelectorAll(".flow-item");
  const count = items.length;
  // 칸 간격: 가장 넓은 커버의 72% 이상(기울어진 옆 앨범이 정면 앨범을 가리지 않는 선).
  const widest = widestItem(scene, ".cover3d img");
  const spacing = Math.max(FLOW_SPACING - 30, Math.round(widest * 0.72) + 8);
  items.forEach((item, index) => {
    const d = flowSlot(index, pos, count);
    const last = Number(item.dataset.d);
    // 반대편으로 순간 이동하는 프레임은 전환 없이 그린다(화면을 가로질러 날아가지 않게).
    item.style.transition = Number.isFinite(last) && Math.abs(d - last) > count / 2 ? "none" : "";
    item.dataset.d = String(d);
    const t = Math.min(1, Math.abs(d));
    const sign = d < 0 ? -1 : 1;
    const rot = FLOW_BASE_TILT - sign * t * 48;
    const x = d * spacing;
    const scale = 1 - t * 0.18;
    const fade = flowFade(d, count);
    item.style.transform = `translateX(${x}px) perspective(520px) rotateY(${rot}deg) scale(${scale})`;
    item.style.opacity = String(fade);
    item.style.setProperty("--dim", (1 - t * 0.42).toFixed(3));
    item.style.zIndex = String(10 - Math.round(Math.abs(d) * 2));
  });
}

function armCoverflows() {
  document.querySelectorAll("[data-flow]").forEach((scene) => {
    const stage = scene.parentElement;
    const count = scene.querySelectorAll(".flow-item").length;
    let pos = 0;
    let down = false;
    let startX = 0;
    let startPos = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    paintFlow(scene, pos);
    repaintOnLoad(scene, () => paintFlow(scene, pos));
    scene.addEventListener("pointerdown", (event) => {
      down = true;
      startX = lastX = event.clientX;
      lastT = performance.now();
      velocity = 0;
      startPos = pos;
      scene.classList.remove("is-snapping");
      try { scene.setPointerCapture(event.pointerId); } catch (error) { /* 합성 이벤트 */ }
    });
    scene.addEventListener("pointermove", (event) => {
      if (!down) return;
      const dx = event.clientX - startX;
      if (Math.abs(dx) > 5) stage.dataset.drag = "1";
      const now = performance.now();
      velocity = (event.clientX - lastX) / Math.max(1, now - lastT);
      lastX = event.clientX;
      lastT = now;
      pos = startPos - dx / FLOW_SPACING;
      paintFlow(scene, pos);
    });
    const release = () => {
      if (!down) return;
      down = false;
      // 빠르게 튕기면 한 칸 더 넘긴다(관성 대용).
      const fling = Math.abs(velocity) > 0.45 ? (velocity < 0 ? 1 : -1) : 0;
      pos = Math.round(pos + fling);
      pos = ((pos % count) + count) % count;
      scene.classList.add("is-snapping");
      paintFlow(scene, pos);
      setTimeout(() => { delete stage.dataset.drag; }, 160);
    };
    ["pointerup", "pointercancel"].forEach((type) => scene.addEventListener(type, release));
  });
}

function artistsPage() {
  const rows = artistProfiles().map((profile) => {
    const src = profileImage(profile.id, { cover: false });
    const face = src ? `<img src="${src}" alt="" />` : `<i class="artist-fallback" aria-hidden="true"></i>`;
    return `
      <button type="button" class="artist-row" data-profile="${esc(profile.id)}">
        ${face}
        <span>${esc(profile.name)}</span>
      </button>`;
  }).join("");
  return `
    ${topBar(`전체 아티스트`)}
    <div class="scroll">
      <div class="artist-list">${rows || `<p class="empty">등록된 아티스트가 없어요.</p>`}</div>
    </div>
  `;
}

function artistFilterBar() {
  const on = state.excludeSold;
  return `
    <div class="catalog-tools">
      ${catalogChips(state.catalogFilter, [["all", "전체"], ["album", "앨범"], ["event", "특전/이벤트"]])}
      <button type="button" class="sold-toggle${on ? " on" : ""}" data-exclude-sold aria-pressed="${on ? "true" : "false"}">
        <span>품절제외</span>
        <i aria-hidden="true"></i>
      </button>
    </div>`;
}

// 가수 페이지(2026-12-01): 가수별 상품은 일반 / 레어 / 스페셜 세 가지만 등록된다.
// 상품마다 가로 배너 한 줄: 왼쪽 글(등급 · 가격 · 종류 수), 오른쪽 이미지(일반 선반 커버 / 레어 특전 부채꼴). 순서 일반 → 레어 → 스페셜.
function tierLabel(kind) {
  const set = displaySetting();
  return { normal: set.normalTitle, rare: set.rareTitle, super: set.superTitle }[kind] || "";
}
function artistProductCard(kind, item, group) {
  const rare = kind !== "normal";
  const word = saleWord(item);
  const kinds = (item.cards || []).length;
  const image = rare
    ? rareFan(item, word ? `<span class="rare-stamp">${esc(word)}</span>` : "")
    : flowStage(group); // 홈과 같은 선반 캐러셀(배너는 폭이 넓어 그대로 쓴다)
  const low = rare && !word && rareLeft(item) <= lowStockOf(item);
  return `
      <button type="button" class="artist-banner is-${kind}${word ? " sold" : ""}" data-open="${esc(item.id)}" data-hero="${rare ? "rare" : "sflow"}">
        <span class="artist-banner-copy">
          <em class="tier">${kind === "normal" ? "NORMAL" : kind === "rare" ? "RARE" : "SPECIAL"}</em>
          <b>${esc(tierLabel(kind))}</b>
          <span class="price">${listPrice(item.price)}</span>
          <small>${[displaySetting().showArtistKinds ? `${rare ? "특전 포토카드" : "포토카드"} ${kinds}종` : "", low ? `<i class="low">${esc(displaySetting().lowStockLabel)}</i>` : "", word ? esc(word) : ""].filter(Boolean).join(" · ")}</small>
        </span>
        <span class="artist-banner-art">${image}</span>
      </button>`;
}

function artistPage() {
  const profile = artistProfiles().find((entry) => entry.id === state.profile);
  if (!profile) return home();
  const rare = homeRareItems("").filter((item) => item.artistId === profile.id);
  const groups = homeShelfGroups("").filter((group) => group.artistId === profile.id);
  // 순서: 일반 → 레어 → 스페셜(스페셜 상품이 생기면 kind "super"로 붙인다).
  const normalCards = groups.map((group) => artistProductCard("normal", product(group.id), group));
  const rareCards = rare.map((item) => artistProductCard("rare", item));
  const cards = displaySetting().artistOrder === "rare-first" ? [...rareCards, ...normalCards] : [...normalCards, ...rareCards];
  return `
    <header class="bar">
      <button data-back="${state.profileFrom === "artists" ? "artists" : "home"}" aria-label="뒤로">←</button>
      <h1>${esc(profile.name)}</h1>
      ${menuButton()}
    </header>
    <div class="scroll">
      <div class="catalog-head">
        <img src="${profile.image}" alt="" />
        <div>
          <strong>${esc(profile.name)}</strong>
          <span>${cards.length ? `랜덤 상품 ${cards.length}개` : "준비 중인 상품이에요"}</span>
        </div>
      </div>
      <div class="artist-banners">${cards.join("")}</div>
      ${cards.length ? "" : `<p class="empty catalog-empty">아직 판매 중인 상품이 없어요.</p>`}
    </div>
  `;
}

// 홈 섹션 순서(관리자 화면 설정): 기본은 레어 위, 일반 아래.
function homeSectionsInOrder(rareSection, normalSection) {
  return displaySetting().homeOrder === "normal-first" ? normalSection + rareSection : rareSection + normalSection;
}

function home() {
  const query = state.query.trim().toLowerCase();
  // 상단 이벤트 배너는 뺐다(2026-11-24). 중간 배너(midBanner)만 남긴다.
  // 홈은 5그룹 두 섹션만. 데모 PRODUCTS는 데이터로 남기고 목록에서 뺀다.
  // 2026-12-01: 위 섹션은 레어 특전(가로 자동 넘김), 아래 선반 캐러셀은 일반 랜덤.
  const groups = homeShelfGroups(query);
  const rareRail = homeRareRail(query);
  const albumRows = groups.length
    ? `<div class="flow rows">${homeShelfFlowRows(query)}</div>`
    : "";
  const sections = state.searchOpen
    ? `<div class="home-sections">${rareRail}${albumRows}${rareRail || albumRows ? "" : `<p class="empty">찾는 상품이 없어요.</p>`}</div>`
    : homeSectionsInOrder(rareRail ? `
      <section class="home-section rare-section">
        <div class="rare-head">
          <h2>${esc(displaySetting().rareTitle)}</h2>
          <button type="button" class="rare-all" data-nav="rare-list">전체보기 <span aria-hidden="true">›</span></button>
        </div>
        ${displaySetting().rareSub ? `<p class="rare-sub">${esc(displaySetting().rareSub)}</p>` : ""}
        ${rareRail}
      </section>` : "", `
      <section class="home-section album-section flow-section sflow-section">
        <div class="rare-head">
          <h2>${esc(displaySetting().normalTitle)}</h2>
          <button type="button" class="rare-all" data-nav="normal-list">전체보기 <span aria-hidden="true">›</span></button>
        </div>
        ${displaySetting().normalSub ? `<p class="rare-sub normal-sub">${esc(displaySetting().normalSub)}</p>` : ""}
        ${groups.length ? homeNormalRows(groups) : `<p class="empty">찾는 상품이 없어요.</p>`}
      </section>`);
  const header = state.searchOpen
    ? `
    <header class="bar">
      <input class="search-input" data-field="query" value="${esc(state.query)}" placeholder="가수, 앨범, 이벤트" />
      <button type="button" data-search-close>취소</button>
    </header>`
    : `
    <header class="bar home-bar">
      <span class="bar-tools bar-left"><button type="button" class="icon-btn home-btn" data-nav="home" aria-label="홈">${TAB_ICONS.home}</button>${searchButton()}</span>
      <h1>포토카드</h1>
      <span class="bar-tools">${menuButton()}</span>
    </header>`;
  const shelfArtists = new Set(SHELF_GROUPS.map((group) => group.artistId));
  const profiles = artistProfiles()
    .filter((profile) => shelfArtists.has(profile.id))
    .map((profile) => `
    <button type="button" class="profile" data-profile="${esc(profile.id)}">
      <img src="${profile.image}" alt="" />
      <span>${esc(profile.name)}</span>
    </button>`).join("");
  const allArtists = `
    <button type="button" class="profile" data-profile="all">
      <i class="profile-all" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg></i>
      <span>전체</span>
    </button>`;
  // 전체 버튼은 레일 맨 앞(왼쪽)에 둔다. 홈 5그룹만 레일에 둔다.
  const rail = state.searchOpen ? "" : `<div class="profiles">${allArtists}${profiles}</div>`;
  const below = state.searchOpen ? "" : `${guideBanner()}${midBanner()}`;

  return `
    ${header}
    <div class="scroll">
      ${rail}
      <div class="shelf-wrap home-two">${sections}</div>
      ${below}
    </div>
  `;
}

function guideBanner() {
  return `
    <section class="guide-banner-wrap">
      <button type="button" class="guide-banner" data-nav="guide">
        <img src="pack_closed.webp?v=1" alt="" />
        <span class="guide-banner-copy">
          <small>이용 방법 안내</small>
          <strong>포토카드, 이렇게 뽑아요</strong>
          <span>상품 선택부터 개봉, 보유 카드까지 한눈에</span>
        </span>
        <i class="guide-banner-arrow" aria-hidden="true">›</i>
      </button>
    </section>`;
}

function groupCards(list) {
  const groups = new Map();
  list.forEach((card) => {
    const key = [card.artist, card.album, card.no, card.status, card.rarity].join("|");
    const found = groups.get(key);
    if (found) found.count += 1;
    else groups.set(key, { ...card, count: 1 });
  });
  return [...groups.values()];
}

function sameDesign(left, right) {
  return left.artist === right.artist && left.album === right.album && left.no === right.no && left.rarity === right.rarity;
}

function storedCopies(card) {
  return state.owned.filter((item) => item.status === "stored" && sameDesign(item, card));
}

function cardShot(card) {
  return `<img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id || "TOMATOK")}" alt="" draggable="false" decoding="async" loading="lazy" />`;
}

function sameText(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function artistIdForName(name) {
  const target = String(name || "").trim().toLowerCase();
  if (!target) return "";
  const ids = new Set([
    ...Object.keys(ARTIST_I18N),
    ...Object.keys(ARTIST_NAMES),
    ...catalog().map((item) => item.artistId).filter(Boolean),
  ]);
  for (const id of ids) {
    const names = artistNames(id);
    const aliases = [names.ko, names.en, ...aliasTokens(names.aliases), ARTIST_NAMES[id], id];
    if (aliases.some((item) => sameText(item, target))) return id;
  }
  return "";
}

function productForCard(card) {
  const list = catalog();
  const named = list.find((product) => sameText(product.artist, card.artist) && sameText(product.album, card.album))
    || list.find((product) => sameText(product.artist, card.artist));
  if (named) return named;
  const artistId = artistIdForName(card.artist);
  if (!artistId) return null;
  const mine = list.filter((product) => product.artistId === artistId);
  const albumHit = mine.find((product) => sameText(product.album, card.album))
    || mine.find((product) => {
      const albums = categoryOf(artistId)?.albums || [];
      return albums.some((entry) => [entry?.name, entry?.nameKo, entry?.nameEn].some((label) => sameText(label, card.album)));
    });
  return albumHit || mine[0] || { artist: card.artist, artistId };
}

function cardMark(card) {
  const item = productForCard(card);
  if (!item) return `<span class="artist-mark"><span>${esc(card.artist)}</span></span>`;
  return artistMark(item);
}

function statusBadge(status) {
  if (status === "shipping_cart") return "";
  const label = status === "stored" ? "배송바구니에 담을 수 있어요" : (BADGE[status] || STATUS[status] || "");
  const glyph = statusGlyph(status);
  if (!glyph) return `<span class="status-badge ${esc(status)}">${esc(label)}</span>`;
  return `<span class="status-badge icon ${esc(status)}" role="img" aria-label="${esc(label)}">${glyph}</span>`;
}

function sourceEvent(card) {
  const events = [...new Set(catalog()
    .filter((item) => item.artist === card.artist && item.album === card.album)
    .map((item) => item.eventName)
    .filter(Boolean))];
  return events.length === 1 ? events[0] : "";
}

// 출처의 가수 사진: 홈 프로필 레일과 같은 이미지. 상품을 못 찾는 카드(데모)는 가수 이름으로 찾는다.
function sourceFace(card, pack) {
  const item = pack || catalog().find((entry) => entry.artist === card.artist);
  const src = artistImage(item);
  return src ? `<img class="source-face" src="${esc(src)}" alt="" />` : "";
}

function cardSourceLine(card) {
  const event = sourceEvent(card);
  const extra = event ? ` · ${esc(event)}` : (card.no ? ` · <small>${esc(card.no)}</small>` : "");
  return `<p class="card-source">${esc(card.album || "")}${extra}</p>`;
}

// 배송 상태 표시(statusBadge)는 Ver.02라 보유 카드 격자에서 뺀다.
// 카드 그림 공통 틀. 겉 클래스·속성·사진 위 오버레이만 다르다.
// 보유 카드는 앞면(보호 처리)과 뒷면을 나란히 보여준다. 뒷면 파일이 없는 카드(데모)는 앞면만.
function figureShell(card, { cls = "", attrs = `data-card="${esc(card.id)}"`, overlay = "", qty = true } = {}) {
  const badge = qty && Number(card.count) > 0 ? `<span class="qty-badge">${card.count}장</span>` : "";
  const back = ownedBackSrc(card);
  const faces = back
    ? `<span class="face front">${cardShot(card)}</span><span class="face back"><img src="${esc(back)}" alt="" draggable="false" /></span>`
    : cardShot(card);
  return `
    <figure${cls ? ` class="${cls}"` : ""} ${attrs}>
      <div class="shot${back ? " pair" : ""}">
        ${faces}
        ${overlay}
        ${badge}
      </div>
      ${cardMark(card)}
      ${cardSourceLine(card)}
    </figure>
  `;
}

function cardFigure(card) {
  return figureShell(card);
}

function pickFigure(card, forShip = false) {
  const selectable = card.status === "stored";
  const on = selectable && state.picked.includes(card.id);
  const mark = selectable ? `<span class="pick-mark">${on ? "✓" : ""}</span>` : statusBadge(card.status);
  const shipBadge = forShip && selectable ? `<span class="box-badge add">${on ? "선택됨" : "담을 수 있음"}</span>` : "";
  return figureShell(card, {
    cls: `pick-card${on ? " on" : ""}${selectable ? "" : " locked"}${forShip ? " ship-pick" : ""}`,
    attrs: selectable ? `data-pick-card="${esc(card.id)}"` : "",
    overlay: `${mark}${shipBadge}`,
    qty: false,
  });
}

function boxedFigure(card) {
  return figureShell(card, { cls: "box-card", overlay: `<span class="box-badge in">담김</span>` });
}

// 보유 카드(슬라이드 22·23). 배송 상태 드롭다운과 배송바구니 링크는 Ver.02라 숨긴다.
// 보유 카드 내 검색(슬라이드 21): 가수·앨범·멤버·카드 번호와 상품 검색어(별명 포함)로 찾는다.
function cardHaystack(card) {
  const item = productForCard(card);
  return [card.artist, card.album, card.member, card.no, item ? productHaystack(item) : ""]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function album() {
  const source = state.owned;
  const artists = [...new Set(source.map((card) => card.artist))];
  const selected = artists.includes(state.albumArtist) ? state.albumArtist : "all";
  const query = state.albumQuery.trim().toLowerCase();
  const byArtist = selected === "all" ? source : source.filter((card) => card.artist === selected);
  const shown = query ? byArtist.filter((card) => cardHaystack(card).includes(query)) : byArtist;
  const cards = groupCards(shown.map((card) => ({ ...card, status: "stored" })));
  const chips = ["all", ...artists]
    .map((artist) => {
      const label = artist === "all" ? "전체" : artist;
      const on = artist === selected ? "on" : "";
      return `<button class="${on}" data-artist="${esc(artist)}">${esc(label)}</button>`;
    })
    .join("");
  const figures = cards.map(cardFigure);
  const body = figures.length
    ? `<div class="owned gallery">${figures.join("")}</div>`
    : (query
      ? `<p class="empty album-empty">찾는 카드가 없어요.</p>`
      : `<div class="empty album-empty">
          <span class="album-empty-mark" aria-hidden="true">${TAB_ICONS.album}</span>
          <p>보유 카드가 없습니다.<br>포토카드를 구매해보세요.</p>
          <button type="button" class="primary album-empty-go" data-nav="home">상품 보러 가기</button>
        </div>`);
  const header = state.albumSearch
    ? `
    <header class="bar">
      <input class="search-input" data-field="albumQuery" value="${esc(state.albumQuery)}" placeholder="가수, 앨범, 멤버, 카드 번호" />
      <button type="button" data-album-search-close>취소</button>
    </header>`
    : `
    <header class="bar">
      <button data-back="home" aria-label="홈">←</button>
      <h1>보유 카드</h1>
      <span class="bar-tools"><button type="button" class="icon-btn" data-album-search aria-label="보유 카드 검색">${searchIcon()}</button>${menuButton()}</span>
    </header>`;
  return `
    ${header}
    <div class="album-filters">
      <div class="artist-tabs snap">${chips}</div>
    </div>
    <div class="scroll">${body}</div>
  `;
}

const SHIP_BADGE = {
  shipping_requested: "배송 요청",
  preparing: "준비중",
  shipped: "배송 중",
  delivered: "수령 완료",
};

const STEP_LABEL = {
  shipping_requested: "요청 완료",
  preparing: "배송 준비",
  shipped: "배송 중",
  delivered: "수령 완료",
};

function orderFacts(order) {
  return `
    <div class="ship-facts">
      <div><span>배송 요청일</span><strong>${esc(formatDate(order.requestedOn) || "—")}</strong></div>
      <div><span>포토카드 수</span><strong>${shipmentCards(order).length}장</strong></div>
      <div><span>배송비</span><strong class="ship-fee">${shipFeeHtml(order)}</strong></div>
    </div>
    ${order.feeStatus === "due" ? `<button class="primary wide ship-fee-pay" type="button" data-ship-pay="${esc(order.id)}">배송비 ${tpText(order.feeTp)} TP 결제하기</button>` : ""}`;
}

function shipmentCards(order) {
  return order.cardIds
    .map((id) => state.owned.find((card) => card.id === id))
    .filter(Boolean);
}

function stepList(order) {
  const current = TRACK.indexOf(order.status);
  return TRACK.map((status, index) => {
    const cls = index === current ? "current" : index < current ? "on" : "";
    const raw = status === "shipping_requested" ? order.requestedOn : status === "shipped" ? order.shippedOn : "";
    const when = raw ? formatDate(raw) : index === current ? "현재" : "";
    return `<li class="${cls}"><b>${STEP_LABEL[status]}</b>${when ? `<small>${esc(when)}</small>` : ""}</li>`;
  }).join("");
}

function tracking() {
  const selected = TRACK.includes(state.focusTrack) ? state.focusTrack : "all";
  const filters = [
    ["all", "전체"],
    ["shipping_requested", "배송 요청"],
    ["preparing", "준비중"],
    ["shipped", "배송중"],
    ["delivered", "완료"],
  ];
  const chips = filters
    .map(([id, label]) => `<button class="${id === selected ? "on" : ""}" data-track-status="${id}">${label}</button>`)
    .join("");
  const orders = state.shipments.filter((order) => selected === "all" || order.status === selected);
  const body = orders.length
    ? orders.map((order) => {
        const cards = shipmentCards(order);
        const preview = cards.slice(0, 4);
        const extra = cards.length - preview.length;
        const thumbs = preview
          .map((card) => `<img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id)}" alt="" draggable="false" />`)
          .join("");
        const more = extra > 0 ? `<span class="ship-more">+${extra}</span>` : "";
        const moving = order.status === "shipped" && (order.carrier || order.tracking);
        const parcel = moving
          ? `<p class="meta">${esc([order.carrier, order.tracking].filter(Boolean).join(" · "))}</p>`
          : "";
        const lookup = moving && order.tracking
          ? `<button type="button" class="shipment-more" data-track-copy="${esc(order.tracking)}">배송조회</button>`
          : "";
        return `
          <article class="shipment">
            <p class="ship-when">${esc(formatDate(order.requestedOn) || "—")}</p>
            <header>
              <strong>배송 주문 ${esc(order.id)}</strong>
              <span>${esc(SHIP_BADGE[order.status] || STATUS[order.status])}</span>
            </header>
            <p class="meta">포토카드 ${cards.length}장</p>
            <div class="shipment-cards">${thumbs}${more}</div>
            ${parcel}
            <div class="ship-actions${lookup ? "" : " is-single"}">
              ${lookup}
              <button type="button" class="shipment-more" data-shipment="${esc(order.id)}">상세보기</button>
            </div>
          </article>`;
      }).join("")
    : `<p class="empty">이 단계 배송이 없어요.</p>`;
  return `
    ${topBar(`배송내역`)}
    <div class="artist-tabs">${chips}</div>
    <div class="scroll">${body}</div>
  `;
}

function shipmentDetail() {
  const order = state.shipments.find((item) => item.id === state.shipmentId);
  if (!order) return tracking();
  const cards = shipmentCards(order);
  const rows = cards
    .map((card) => {
      const member = card.member ? ` · ${esc(card.member)}` : "";
      return `
        <button class="ship-line" data-card="${esc(card.id)}">
          <img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id)}" alt="" draggable="false" />
          <span>
            <strong>${esc(card.album)} ${esc(card.no)}</strong>
            <em>${esc(card.artist)}${member}</em>
            ${card.purchasedOn ? `<small class="ship-line-date">뽑은 날 ${esc(formatDate(card.purchasedOn))}</small>` : ""}
          </span>
        </button>`;
    })
    .join("");
  const address = [order.receiver, order.phone, order.address, order.place].filter(Boolean);
  const moving = order.status === "shipped" && (order.carrier || order.tracking);
  const lookup = moving && order.tracking
    ? `<button type="button" class="shipment-more" data-track-copy="${esc(order.tracking)}">배송조회</button>`
    : "";
  return `
    <div class="detail-top">
      <button data-back="track-list" aria-label="뒤로">←</button>
      <strong>${esc(order.id)}</strong>
      ${menuButton()}
    </div>
    <div class="scroll">
      <section class="shipment open">
        <p class="lead">${esc(SHIP_BADGE[order.status] || STATUS[order.status])}</p>
        ${moving ? `<p>${esc(order.carrier || "")}</p><p>${esc(order.tracking || "")}</p>${lookup}` : ""}
        <section class="ship-block">
          <h3>배송 진행</h3>
          <ol class="steps">${stepList(order)}</ol>
        </section>
        <section class="ship-block">
          <h3>배송 정보</h3>
          ${orderFacts(order)}
        </section>
        <section class="ship-block">
          <h3>배송지</h3>
          ${address.map((line) => `<p>${esc(line)}</p>`).join("")}
        </section>
        <section class="ship-block">
          <h3>담긴 카드</h3>
          <div class="ship-lines">${rows}</div>
        </section>
        ${order.status === "shipped" ? `<button type="button" class="primary wide ship-act" data-ship-received="${esc(order.id)}">받았어요</button>` : ""}
        ${order.status === "shipping_requested" ? (state.cancelArm === order.id
          ? `<div class="ship-cancel-confirm"><p>신청을 취소하면 카드는 보관함으로 돌아가고${Number(order.feeTp) > 0 && order.feeStatus === "paid" ? ` 배송비 ${tpText(order.feeTp)} TP는 바로 돌려드려요` : ""}.</p>
              <button type="button" class="ghost" data-ship-cancel-no>그만두기</button><button type="button" class="danger" data-ship-cancel="${esc(order.id)}">신청 취소</button></div>`
          : `<button type="button" class="ghost wide ship-act" data-ship-cancel-arm="${esc(order.id)}">배송 신청 취소</button><p class="ship-act-note">본사가 배송 준비를 시작하기 전까지 취소할 수 있어요.</p>`) : ""}
      </section>
    </div>
  `;
}

function ownedCard() {
  return state.owned.find((card) => card.id === state.cardId);
}

function ownedBackSrc(card) {
  if (card.back) return photo(card.back);
  const packs = catalog().filter((item) => item.artist === card.artist);
  const exact = packs.flatMap((item) => item.cards).find((entry) => entry.no === card.no && entry.album === card.album && entry.back);
  const loose = exact || packs.flatMap((item) => item.cards).find((entry) => entry.no === card.no && entry.back);
  return loose ? photo(loose.back) : "";
}


function ownedDetail() {
  const card = ownedCard();
  if (!card) return album();
  // 같은 가수에 일반·레어 상품이 따로 있으니, 이 카드가 실제로 들어 있는 상품을 먼저 찾는다(2026-12-07).
  const sameAlbum = catalog().filter((item) => item.artist === card.artist && item.album === card.album);
  const holds = (item) => packCards(item).some((one) => (card.code && one.code === card.code) || (card.front && one.front === card.front));
  const pack = sameAlbum.find((item) => item.id === card.productId) || sameAlbum.find(holds) || sameAlbum[0];
  // 배송바구니 담기·배송받기는 Ver.02라 카드 상세에서 뺀다.
  const copies = state.owned.filter((item) => sameDesign(item, card));
  const action = "";
  const member = card.member ? `<tr><th>멤버</th><td>${esc(card.member)}</td></tr>` : "";
  const back = ownedBackSrc(card);
  const backFace = back
    ? `<figure><img class="guard" src="${back}" alt="뒷면" draggable="false" /><figcaption>뒷면</figcaption></figure>`
    : "";
  return `
    ${topBar(`보유 카드`, { back: `${state.cardFrom}`, label: "뒤로" })}
    <div class="scroll">
      <div class="owned-detail">
        <div class="owned-faces${back ? "" : " is-single"}">
          <figure>
            <img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id)}" alt="앞면" draggable="false" />
            <figcaption>앞면</figcaption>
          </figure>
          ${backFace}
        </div>
        ${cardMark(card)}
        <h2>${esc(card.album)} ${esc(card.no)}</h2>
        <div class="facts-box">
          <table class="facts">
            <tr><th>상품</th><td>${pack ? esc(productName(pack)) : esc(card.album)}</td></tr>
            ${member}
            <tr><th>번호</th><td>${esc(card.no)}</td></tr>
            ${SHOW_RARITY ? `<tr><th>등급</th><td>${rarityBadge(card)}</td></tr>` : ""}
            <tr><th>보유 수량</th><td>${copies.length}장</td></tr>
            <tr><th>보유 번호</th><td>${esc(card.id)}</td></tr>
          </table>
        </div>
        <section class="card-origin">
          <h3>출처</h3>
          <div class="source-row">
            ${sourceFace(card, pack)}
            <div>
              <strong>${esc(card.album)}${sourceEvent(card) ? ` · ${esc(sourceEvent(card))}` : ""}</strong>
              <span>${esc(card.artist)}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
    ${action ? `<div class="buy">${action}</div>` : ""}
  `;
}

function feeNote(cart, place, abroad) {
  const quote = shippingQuote(cart.length, place);
  const customs = abroad
    ? `<p class="notice">관세 및 현지 세금은 배송비에 포함되지 않으며, 발생 시 수취인이 부담할 수 있습니다.</p>`
    : "";
  return `
    <div class="ship-facts">
      <div><span>배송지</span><strong>${esc(quote.place)}</strong></div>
      <div><span>포토카드</span><strong>${quote.count}장</strong></div>
      <div><span>배송방법</span><strong>${esc(quote.method)}</strong></div>
      <div><span>배송비</span><strong>${quote.feeTp != null ? `${tpText(quote.feeTp)} TP` : "—"}</strong></div>
      ${quote.feeTp != null ? `<div><span>보유 TP</span><strong class="${state.tp < quote.feeTp ? "short" : ""}">${tpText(state.tp)} TP</strong></div>` : ""}
    </div>
    ${quote.feeTp == null && quote.place !== "—" ? `<p class="notice">지금은 이 배송지로 보낼 수 없어요. 배송비가 정해지면 신청할 수 있어요.</p>` : ""}
    ${customs}`;
}

function loadAddresses() {
  try {
    const saved = Data.get("addresses");
    return Array.isArray(saved) ? saved.filter((item) => item && item.id && item.region) : [];
  } catch (error) {
    console.warn(error);
    return [];
  }
}

let addresses = loadAddresses();

function persistAddresses() {
  Data.put("addresses", addresses);
}

function addressesFor(region) {
  return addresses.filter((item) => item.region === region);
}

function blankAddressFields() {
  state.addressId = "";
  state.receiver = "";
  state.phone = "";
  state.email = "";
  state.postcode = "";
  state.address = "";
  state.addressDetail = "";
  state.city = "";
  state.province = "";
  state.country = state.region === "domestic" ? "대한민국" : "";
}

function fillAddress(item) {
  state.addressId = item.id;
  state.receiver = item.receiver || "";
  state.phone = item.phone || "";
  state.email = item.email || "";
  state.postcode = item.postcode || "";
  state.address = item.address || "";
  state.addressDetail = item.addressDetail || "";
  state.city = item.city || "";
  state.province = item.province || "";
  state.country = item.country || (item.region === "domestic" ? "대한민국" : "");
}

function applyDefaultAddress() {
  const list = addressesFor(state.region);
  const picked = list.find((item) => item.isDefault) || list[0];
  if (picked) fillAddress(picked);
  else blankAddressFields();
}

function addressSummary(item) {
  if (item.region === "domestic") return [item.address, item.addressDetail].filter(Boolean).join(" ");
  return [item.address, item.city, item.country].filter(Boolean).join(", ");
}

function currentAddressPayload() {
  return {
    region: state.region,
    receiver: state.receiver.trim(),
    phone: state.phone.trim(),
    email: state.email.trim(),
    postcode: state.postcode.trim(),
    address: state.address.trim(),
    addressDetail: state.addressDetail.trim(),
    city: state.city.trim(),
    province: state.province.trim(),
    country: state.country,
  };
}

function saveCurrentAddress() {
  if (!shipReady()) return false;
  const payload = currentAddressPayload();
  const found = addresses.find((item) => item.id === state.addressId);
  if (found) {
    Object.assign(found, payload);
  } else {
    const id = `AD_${Date.now()}`;
    const isDefault = !addresses.some((item) => item.region === state.region && item.isDefault);
    addresses.push({ id, isDefault, ...payload });
    state.addressId = id;
  }
  persistAddresses();
  return true;
}

function setDefaultAddress(id) {
  const found = addresses.find((item) => item.id === id);
  if (!found) return;
  addresses.forEach((item) => {
    if (item.region === found.region) item.isDefault = item.id === id;
  });
  persistAddresses();
  fillAddress(found);
}

function addressBook() {
  const list = addressesFor(state.region);
  const rows = list.length
    ? list.map((item) => `
      <div class="addr-item${item.id === state.addressId ? " on" : ""}">
        <button type="button" data-address="${esc(item.id)}">
          <strong>${esc(item.receiver)}${item.isDefault ? `<em>기본</em>` : ""}</strong>
          <span>${esc(addressSummary(item))}</span>
        </button>
        ${item.isDefault ? "" : `<button type="button" data-address-default="${esc(item.id)}">기본으로</button>`}
      </div>`).join("")
    : `<p class="meta">저장된 배송지가 없어요. 주소를 입력하고 저장해 주세요.</p>`;
  const add = list.length ? `<button type="button" data-address-new>신규 배송지</button>` : "";
  return `
    <div class="addr-book">
      <div class="addr-book-head">
        <strong>배송지</strong>
        ${add}
      </div>
      ${rows}
    </div>
  `;
}

function addressSaveButton() {
  return `<button type="button" class="ghost" data-address-save ${shipReady() ? "" : "disabled"}>이 배송지 저장</button>`;
}

function shipReady() {
  const cart = state.owned.some((card) => card.status === "shipping_cart");
  if (!cart || !state.receiver.trim() || !state.phone.trim()) return false;
  const place = state.region === "domestic" ? "대한민국" : state.country;
  if (shippingQuote(state.owned.filter((card) => card.status === "shipping_cart").length, place).feeTp == null) return false;
  if (state.region === "domestic") return Boolean(state.postcode && state.address && state.addressDetail.trim());
  if (state.region === "abroad") {
    return Boolean(state.country && state.email.trim() && state.address.trim() && state.city.trim() && state.postcode.trim());
  }
  return false;
}

function domesticForm(cart) {
  return `
    <form class="ship-form">
      ${addressBook()}
      <label>받는 사람
        <input data-field="receiver" value="${esc(state.receiver)}" />
      </label>
      <label>연락처
        <input data-field="phone" value="${esc(state.phone)}" inputmode="tel" />
      </label>
      <label>우편번호
        <span class="postcode-row">
          <input value="${esc(state.postcode)}" readonly placeholder="검색해 주세요" />
          <button type="button" data-postcode>우편번호 검색</button>
        </span>
      </label>
      <label>주소
        <input value="${esc(state.address)}" readonly />
      </label>
      <label>상세 주소
        <input data-field="addressDetail" value="${esc(state.addressDetail)}" placeholder="동, 호수" />
      </label>
      ${addressSaveButton()}
      ${feeNote(cart, "대한민국", false)}
    </form>
  `;
}

function abroadForm(cart) {
  // 배송비가 정해진 나라만 고를 수 있다(2026-12-10 사용자: 신청할 때 결제까지 한 번에).
  const countries = shippingPolicy().zones.map((item) => String(item.country || "").trim()).filter(Boolean)
    .filter((name) => shippingQuote(Math.max(1, cart.length), name).feeTp != null);
  const options = countries.length
    ? countries.map((name) => `<option ${name === state.country ? "selected" : ""}>${esc(name)}</option>`).join("")
    : "";
  return `
    <form class="ship-form">
      ${addressBook()}
      <label>이름
        <input data-field="receiver" value="${esc(state.receiver)}" placeholder="영문 이름" autocomplete="name" />
      </label>
      <label>주소
        <input data-field="address" value="${esc(state.address)}" placeholder="도로명, 번지" autocomplete="address-line1" />
      </label>
      <label>상세 주소
        <input data-field="addressDetail" value="${esc(state.addressDetail)}" placeholder="아파트, 동호. 없으면 비워요" autocomplete="address-line2" />
      </label>
      <div class="addr-split">
        <label>City
          <input data-field="city" value="${esc(state.city)}" placeholder="City" autocomplete="address-level2" />
        </label>
        <label>State
          <input data-field="province" value="${esc(state.province)}" placeholder="Optional" autocomplete="address-level1" />
        </label>
      </div>
      <div class="addr-split">
        <label>Postal code
          <input data-field="postcode" value="${esc(state.postcode)}" placeholder="Postal code" autocomplete="postal-code" />
        </label>
        <label>국가
          <select data-country autocomplete="country-name">
            <option value="" ${state.country ? "" : "selected"} disabled>국가</option>
            ${options}
          </select>
        </label>
      </div>
      <label>연락처
        <input data-field="phone" value="${esc(state.phone)}" inputmode="tel" placeholder="국가번호 포함" autocomplete="tel" />
      </label>
      <label>이메일
        <input data-field="email" value="${esc(state.email)}" inputmode="email" autocomplete="email" />
      </label>
      ${addressSaveButton()}
      ${feeNote(cart, state.country, true)}
    </form>
  `;
}

function postcodeLayer() {
  const failed = state.postcodeError ? `<p class="notice">우편번호 검색을 불러오지 못했어요.</p>` : "";
  return `
    <div class="postcode-layer">
      <div class="postcode-bar">
        <button type="button" data-postcode-close>닫기</button>
        <strong>우편번호 검색</strong>
      </div>
      <div id="postcode-box"></div>
      ${failed}
    </div>
  `;
}

function shipBasket() {
  const cart = state.owned.filter((card) => card.status === "shipping_cart");
  const stored = state.owned.filter((card) => card.status === "stored");
  const figures = groupCards(cart).map(boxedFigure).join("");
  const addLabel = state.shipPick ? "닫기" : "카드 추가";
  const picker = state.shipPick
    ? `
      <section class="ship-section is-add">
        <div class="ship-section-head"><h2>더 담을 수 있는 카드</h2><span>${stored.length}장</span></div>
        ${stored.length
          ? `<div class="owned picker">${stored.map((card) => pickFigure(card, true)).join("")}</div>
             <button type="button" class="ship-confirm" data-ship-add-confirm ${state.picked.length ? "" : "disabled"}>${icon("track")}<span>${state.picked.length ? `${state.picked.length}장 담기` : "담을 카드 선택"}</span></button>`
          : `<p class="empty">담을 수 있는 카드가 없어요.</p>`}
      </section>`
    : "";
  return `
    <section class="ship-section is-in">
      <div class="ship-section-head"><h2>배송박스에 담긴 카드</h2><span>${cart.length}장</span></div>
      <div class="owned">${figures}<button type="button" class="ship-add" data-ship-add>${addLabel}</button></div>
    </section>
    ${picker}`;
}

function ship() {
  const cart = state.owned.filter((card) => card.status === "shipping_cart");
  const cards = shipBasket();
  const count = `<p class="ship-count">${cart.length} / ${maxShipCards()}장</p>`;
  if (!cart.length || !state.region) {
    return `
      ${topBar(`배송바구니`, { right: `<span class="bar-tools">${menuButton()}</span>` })}
      <div class="scroll">
        ${count}
        ${cards}
        ${cart.length && !state.shipPick ? `
          <div class="region-pick">
            <p class="lead">어디로 받을까요?</p>
            <button class="primary" data-region="domestic">국내</button>
            <button class="ghost" data-region="abroad">해외</button>
          </div>` : ""}
      </div>
    `;
  }
  const title = state.region === "domestic" ? "국내 배송" : "해외 배송";
  const form = state.region === "domestic" ? domesticForm(cart) : abroadForm(cart);
  return `
    <header class="bar">
      <button data-region="" aria-label="국내 해외 다시 고르기">←</button>
      <h1>${title}</h1>
      <span class="bar-tools">${menuButton()}</span>
    </header>
    <div class="scroll">${count}${cards}${form}</div>
    <button class="primary pay-bar" data-request ${shipReady() ? "" : "disabled"}>${(() => {
      const fee = shippingQuote(state.owned.filter((card) => card.status === "shipping_cart").length, state.region === "domestic" ? "대한민국" : state.country).feeTp;
      return fee != null ? `배송비 ${tpText(fee)} TP 결제하고 신청` : "배송 신청";
    })()}</button>
    ${state.postcodeOpen ? postcodeLayer() : ""}
  `;
}

const ICON_PATH = {
  home: "M217.9,110.1l-80-80a14,14,0,0,0-19.8,0l-80,80A13.92,13.92,0,0,0,34,120v96a6,6,0,0,0,6,6h64a6,6,0,0,0,6-6V158h36v58a6,6,0,0,0,6,6h64a6,6,0,0,0,6-6V120A13.92,13.92,0,0,0,217.9,110.1ZM210,210H158V152a6,6,0,0,0-6-6H104a6,6,0,0,0-6,6v58H46V120a2,2,0,0,1,.58-1.42l80-80a2,2,0,0,1,2.84,0l80,80A2,2,0,0,1,210,120Z",
  album: "M216,42H72A14,14,0,0,0,58,56V74H40A14,14,0,0,0,26,88V200a14,14,0,0,0,14,14H184a14,14,0,0,0,14-14V182h18a14,14,0,0,0,14-14V56A14,14,0,0,0,216,42ZM70,56a2,2,0,0,1,2-2H216a2,2,0,0,1,2,2v67.57L204.53,110.1a14,14,0,0,0-19.8,0l-21.42,21.41L117.9,86.1a14,14,0,0,0-19.8,0L70,114.2ZM186,200a2,2,0,0,1-2,2H40a2,2,0,0,1-2-2V88a2,2,0,0,1,2-2H58v82a14,14,0,0,0,14,14H186Zm30-30H72a2,2,0,0,1-2-2V131.17l36.58-36.58a2,2,0,0,1,2.83,0l49.66,49.66a6,6,0,0,0,8.49,0l25.65-25.66a2,2,0,0,1,2.83,0l22,22V168A2,2,0,0,1,216,170ZM162,84a10,10,0,1,1,10,10A10,10,0,0,1,162,84Z",
  mypage: "M229.19,213c-15.81-27.32-40.63-46.49-69.47-54.62a70,70,0,1,0-63.44,0C67.44,166.5,42.62,185.67,26.81,213a6,6,0,1,0,10.38,6C56.4,185.81,90.34,166,128,166s71.6,19.81,90.81,53a6,6,0,1,0,10.38-6ZM70,96a58,58,0,1,1,58,58A58.07,58.07,0,0,1,70,96Z",
  ship: "M253.57,117.78l-14-35a13.93,13.93,0,0,0-13-8.8H190V64a6,6,0,0,0-6-6H32A14,14,0,0,0,18,72V184a14,14,0,0,0,14,14H50.6a30,30,0,0,0,58.8,0h53.2a30,30,0,0,0,58.8,0H240a14,14,0,0,0,14-14V120A6,6,0,0,0,253.57,117.78ZM190,86h36.58a2,2,0,0,1,1.86,1.26L239.14,114H190ZM30,72a2,2,0,0,1,2-2H178v68H30ZM80,210a18,18,0,1,1,18-18A18,18,0,0,1,80,210Zm82.6-24H109.4a30,30,0,0,0-58.8,0H32a2,2,0,0,1-2-2V150H178v15.48A30.1,30.1,0,0,0,162.6,186ZM192,210a18,18,0,1,1,18-18A18,18,0,0,1,192,210Zm50-26a2,2,0,0,1-2,2H221.4A30.05,30.05,0,0,0,192,162c-.67,0-1.34,0-2,.07V126h52Z",
  cart: "M134,120v56a6,6,0,0,1-12,0V120a6,6,0,0,1,12,0Zm40.83-.6-5.6,56A6,6,0,0,0,174.6,182l.61,0a6,6,0,0,0,6-5.4l5.6-56a6,6,0,0,0-11.94-1.2Zm-93.66,0a6,6,0,0,0-11.94,1.2l5.6,56a6,6,0,0,0,6,5.4l.61,0a6,6,0,0,0,5.37-6.57ZM238,88.79,222.87,201.85A14,14,0,0,1,209,214H47a14,14,0,0,1-13.87-12.15L18.05,88.79A6,6,0,0,1,24,82H69.28l54.2-61.95a6,6,0,0,1,9,0l54.2,62H232A6,6,0,0,1,238,88.79ZM85.22,82h85.56L128,33.11ZM225.15,94H30.85L45,200.26A2,2,0,0,0,47,202H209a2,2,0,0,0,2-1.74Z",
  heart: "M178,42c-21,0-39.26,9.47-50,25.34C117.26,51.47,99,42,78,42a60.07,60.07,0,0,0-60,60c0,29.2,18.2,59.59,54.1,90.31a334.68,334.68,0,0,0,53.06,37,6,6,0,0,0,5.68,0,334.68,334.68,0,0,0,53.06-37C219.8,161.59,238,131.2,238,102A60.07,60.07,0,0,0,178,42ZM128,217.11C111.59,207.64,30,157.72,30,102A48.05,48.05,0,0,1,78,54c20.28,0,37.31,10.83,44.45,28.27a6,6,0,0,0,11.1,0C140.69,64.83,157.72,54,178,54a48.05,48.05,0,0,1,48,48C226,157.72,144.41,207.64,128,217.11Z",
  heartFill: "M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40Z",
  track: "M222.72,67.91l-88-48.18a13.9,13.9,0,0,0-13.44,0l-88,48.18A14,14,0,0,0,26,80.18v95.64a14,14,0,0,0,7.28,12.27l88,48.18a13.92,13.92,0,0,0,13.44,0l88-48.18A14,14,0,0,0,230,175.82V80.18A14,14,0,0,0,222.72,67.91ZM127,30.25a2,2,0,0,1,1.92,0L212.51,76,178.57,94.57,94.05,48.31ZM122,223,39,177.57a2,2,0,0,1-1-1.75V86.66l84,46ZM43.49,76,81.56,55.15l84.51,46.26L128,122.24ZM218,175.82a2,2,0,0,1-1,1.75h0L134,223V132.64l36-19.71V152a6,6,0,0,0,12,0V106.37l36-19.71Z",
  share: "M176,162a37.91,37.91,0,0,0-28.3,12.67L98.8,143.24a37.89,37.89,0,0,0,0-30.48l48.9-31.43a38,38,0,1,0-6.5-10.09L92.3,102.67a38,38,0,1,0,0,50.66l48.9,31.43A38,38,0,1,0,176,162Zm0-132a26,26,0,1,1-26,26A26,26,0,0,1,176,30ZM64,154a26,26,0,1,1,26-26A26,26,0,0,1,64,154Zm112,72a26,26,0,1,1,26-26A26,26,0,0,1,176,226Z",
  plus: "M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z",
  minus: "M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128Z",
  caret: "M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,48,88H208a8,8,0,0,1,5.66,13.66Z",
  // Phosphor regular (phosphoricons.com)
  copy: "M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z",
  qr: "M104,40H56A16,16,0,0,0,40,56v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,104,40Zm0,64H56V56h48v48Zm0,32H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm0,64H56V152h48v48ZM200,40H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm0,64H152V56h48v48Zm-64,72V144a8,8,0,0,1,16,0v32a8,8,0,0,1-16,0Zm80-16a8,8,0,0,1-8,8H184v40a8,8,0,0,1-8,8H144a8,8,0,0,1,0-16h24V144a8,8,0,0,1,16,0v8h24A8,8,0,0,1,216,160Zm0,32v16a8,8,0,0,1-16,0V192a8,8,0,0,1,16,0Z",
  external: "M224,104a8,8,0,0,1-16,0V59.32l-66.33,66.34a8,8,0,0,1-11.32-11.32L196.68,48H152a8,8,0,0,1,0-16h64a8,8,0,0,1,8,8Zm-40,24a8,8,0,0,0-8,8v72H48V80h72a8,8,0,0,0,0-16H48A16,16,0,0,0,32,80V208a16,16,0,0,0,16,16H176a16,16,0,0,0,16-16V136A8,8,0,0,0,184,128Z",
  arrowUp: "M205.66,117.66a8,8,0,0,1-11.32,0L136,59.31V216a8,8,0,0,1-16,0V59.31L61.66,117.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0l72,72A8,8,0,0,1,205.66,117.66Z",
  arrowDown: "M205.66,149.66l-72,72a8,8,0,0,1-11.32,0l-72-72a8,8,0,0,1,11.32-11.32L120,196.69V40a8,8,0,0,1,16,0V196.69l58.34-58.35a8,8,0,0,1,11.32,11.32Z",
  coins: "M184,89.57V84c0-25.08-37.83-44-88-44S8,58.92,8,84v40c0,20.89,26.25,37.49,64,42.46V172c0,25.08,37.83,44,88,44s88-18.92,88-44V132C248,111.3,222.58,94.68,184,89.57ZM232,132c0,13.22-30.79,28-72,28-3.73,0-7.43-.13-11.08-.37C170.49,151.77,184,139,184,124V105.74C213.87,110.19,232,122.27,232,132ZM72,150.25V126.46A183.74,183.74,0,0,0,96,128a183.74,183.74,0,0,0,24-1.54v23.79A163,163,0,0,1,96,152,163,163,0,0,1,72,150.25Zm96-40.32V124c0,8.39-12.41,17.4-32,22.87V123.5C148.91,120.37,159.84,115.71,168,109.93ZM96,56c41.21,0,72,14.78,72,28s-30.79,28-72,28S24,97.22,24,84,54.79,56,96,56ZM24,124V109.93c8.16,5.78,19.09,10.44,32,13.57v23.37C36.41,141.4,24,132.39,24,124Zm64,48v-4.17c2.63.1,5.29.17,8,.17,3.88,0,7.67-.13,11.39-.35A121.92,121.92,0,0,0,120,171.41v23.46C100.41,189.4,88,180.39,88,172Zm48,26.25V174.4a179.48,179.48,0,0,0,24,1.6,183.74,183.74,0,0,0,24-1.54v23.79a165.45,165.45,0,0,1-48,0Zm64-3.38V171.5c12.91-3.13,23.84-7.79,32-13.57V172C232,180.39,219.59,189.4,200,194.87Z",
  receipt: "M72,104a8,8,0,0,1,8-8h96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,104Zm8,40h96a8,8,0,0,0,0-16H80a8,8,0,0,0,0,16ZM232,56V208a8,8,0,0,1-11.58,7.15L192,200.94l-28.42,14.21a8,8,0,0,1-7.16,0L128,200.94,99.58,215.15a8,8,0,0,1-7.16,0L64,200.94,35.58,215.15A8,8,0,0,1,24,208V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Zm-16,0H40V195.06l20.42-10.22a8,8,0,0,1,7.16,0L96,199.06l28.42-14.22a8,8,0,0,1,7.16,0L160,199.06l28.42-14.22a8,8,0,0,1,7.16,0L216,195.06Z",
  info: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm16-40a8,8,0,0,1-8,8,16,16,0,0,1-16-16V128a8,8,0,0,1,0-16,16,16,0,0,1,16,16v40A8,8,0,0,1,144,176ZM112,84a12,12,0,1,1,12,12A12,12,0,0,1,112,84Z",
  swap: "M117.66,170.34a8,8,0,0,1,0,11.32l-32,32a8,8,0,0,1-11.32,0l-32-32a8,8,0,0,1,11.32-11.32L72,188.69V48a8,8,0,0,1,16,0V188.69l18.34-18.35A8,8,0,0,1,117.66,170.34Zm96-96-32-32a8,8,0,0,0-11.32,0l-32,32a8,8,0,0,0,11.32,11.32L168,67.31V208a8,8,0,0,0,16,0V67.31l18.34,18.35a8,8,0,0,0,11.32-11.32Z",
  caretRight: "M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z",
  refresh: "M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h28.69L182.06,73.37a79.56,79.56,0,0,0-56.13-23.43h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27a96,96,0,0,1,135,.79L208,76.69V48a8,8,0,0,1,16,0ZM186.41,183.29a80,80,0,0,1-112.47-.66L59.31,168H88a8,8,0,0,0,0-16H40a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V179.31l14.63,14.63A95.43,95.43,0,0,0,130,222.06h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z",
  bell: "M221.8,175.94C216.25,166.38,208,139.33,208,104a80,80,0,1,0-160,0c0,35.34-8.26,62.38-13.81,71.94A16,16,0,0,0,48,200H88.81a40,40,0,0,0,78.38,0H208a16,16,0,0,0,13.8-24.06ZM128,216a24,24,0,0,1-22.62-16h45.24A24,24,0,0,1,128,216ZM48,184c7.7-13.24,16-43.92,16-80a64,64,0,1,1,128,0c0,36.05,8.28,66.73,16,80Z",
  megaphone: "M248,120a48.05,48.05,0,0,0-48-48H160.2c-2.91-.17-53.62-3.74-101.91-44.24A16,16,0,0,0,32,40V200a16,16,0,0,0,26.29,12.25c37.77-31.68,77-40.76,93.71-43.3v31.72A16,16,0,0,0,159.12,214l11,7.33A16,16,0,0,0,194.5,212l11.77-44.36A48.07,48.07,0,0,0,248,120ZM48,199.93V40h0c42.81,35.91,86.63,45,104,47.24v65.48C134.65,155,90.84,164.07,48,199.93Zm131,8,0,.11-11-7.33V168h21.6ZM200,152H168V88h32a32,32,0,1,1,0,64Z",
  checkCircle: "M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z",
  check: "M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z",
  x: "M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z",
};

function icon(name) {
  return `<svg class="ico" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="${ICON_PATH[name]}"/></svg>`;
}

function searchButton() {
  return `<button type="button" class="icon-btn" data-search aria-label="검색">${searchIcon()}</button>`;
}

// 상단 바. 뒤로 버튼 + 제목 + 오른쪽 도구(기본은 메뉴 버튼).
function topBar(title, { back = "home", label = "홈", right = menuButton(), cls = "" } = {}) {
  return `
    <header class="bar${cls ? ` ${cls}` : ""}">
      <button data-back="${back}" aria-label="${label}">←</button>
      <h1>${title}</h1>
      ${right}
    </header>`;
}

function menuButton() {
  return `${soundButton()}<button type="button" class="icon-btn" data-drawer aria-label="메뉴"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>`;
}

const TAB_ICONS = {
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"></path><path d="M5.5 10v10h13V10"></path><path d="M10 20v-6h4v6"></path></svg>`,
  products: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L21 7H6.3"></path><circle cx="9.5" cy="19" r="1.4"></circle><circle cx="17" cy="19" r="1.4"></circle></svg>`,
  album: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="11" height="15" rx="1.6"></rect><path d="M5 7.5v11A1.5 1.5 0 0 0 6.5 20H15"></path></svg>`,
  mypage: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"></path></svg>`,
};

// 햄버거 드로어 = 마이페이지(슬라이드 19): 보유 카드 · 구매 내역 · 찜 목록 · 고객센터(드롭다운: 공지사항 · 이용자 가이드 · FAQ · 이용약관) · 이벤트.
// 맨 위 홈과 맨 아래 환경설정은 기획 메뉴 밖이지만 진입점이 필요해 둔다. 지갑은 상품 상세·결제 시트에서 들어가므로 메뉴에 두지 않는다. SNS는 기획서에 "고민"으로만 있어 뺐다.
// 묶음(라벨·구분선 없이 간격으로만): 홈·보유 카드·구매 내역·찜 목록 / 고객센터·이벤트 / 환경설정(맨 아래).
function isWalletScreen(name = state.screen) {
  return ["wallet", "wallet-manage", "exchange-form", "exchange-done", "exchange-history", "fill", "receive"].includes(name);
}

function drawer() {
  // 지갑 계열 화면에는 포토카드 마이페이지 드로어를 띄우지 않는다.
  if (!state.menuOpen || isWalletScreen()) return "";
  const item = (name, label) => `<button type="button" class="nav-item" data-nav="${name}">${label}</button>`;
  const open = Boolean(state.menuGroups.support);
  return `
    <div class="nav-bg">
      <aside class="nav-panel">
        <div class="nav-head">
          <strong>마이페이지</strong>
          <button type="button" data-drawer-close aria-label="닫기">닫기</button>
        </div>
        <div class="nav-sec">
          ${item("home", "홈")}
          ${item("album", "보유 카드")}
          ${item("purchases", "구매 내역")}
          ${item("wished", "찜 목록")}
        </div>
        <div class="nav-sec">
          <button type="button" class="nav-group" data-menu-group="support" aria-expanded="${open}">고객센터<i class="nav-chevron" aria-hidden="true"></i></button>
          ${open ? `
          <div class="nav-sub">
            ${item("notice", "공지사항")}
            ${item("guide", "이용자 가이드")}
            ${item("faq", "FAQ")}
            ${item("terms", "이용약관")}
          </div>` : ""}
          ${item("events", "이벤트")}
        </div>
        <div class="nav-sec nav-foot">
          ${item("settings", "환경설정")}
        </div>
      </aside>
      <button type="button" class="nav-dim" data-drawer-close aria-label="메뉴 닫기"></button>
    </div>
  `;
}

function noticeItems() {
  return readNoticeStore();
}

// 앱에 보이는 공지: 노출 기간(시작~종료) 안의 것만, 상단 고정 먼저, 그다음 최신순.
function visibleNotices() {
  const today = new Date().toISOString().slice(0, 10);
  return noticeItems()
    .filter((item) => (!item.start || String(item.start).slice(0, 10) <= today) && (!item.end || String(item.end).slice(0, 10) >= today))
    .sort((a, b) => Number(Boolean(b.pin)) - Number(Boolean(a.pin)) || String(b.start || "").localeCompare(String(a.start || "")));
}

function noticeDate(item) {
  const date = String(item.start || "").slice(0, 10);
  return date ? `<time datetime="${esc(date)}">${esc(date.replaceAll("-", "."))}</time>` : "";
}

// 공지사항: 목록은 제목·날짜만, 누르면 상세(본문)가 따로 열린다.
function notices() {
  const list = visibleNotices();
  const open = list[state.noticeOpen];
  if (open) {
    return `
    ${topBar("공지사항", { back: "notice-list", label: "목록" })}
    <div class="scroll">
      <article class="notice-detail">
        ${open.category ? `<span class="notice-cat">${esc(open.category)}</span>` : ""}
        <h2>${esc(open.title || "공지")}</h2>
        ${noticeDate(open)}
        <p>${esc(open.body || "").replaceAll("\n", "<br>")}</p>
      </article>
    </div>`;
  }
  const rows = list.map((item, index) => `
      <button type="button" class="notice-row" data-notice-open="${index}">
        <span class="notice-row-main">
          ${item.pin ? `<span class="notice-pin">고정</span>` : ""}${item.category ? `<span class="notice-cat">${esc(item.category)}</span>` : ""}
          <strong>${esc(item.title || "공지")}</strong>
          ${noticeDate(item)}
        </span>
        <span class="notice-chev" aria-hidden="true">›</span>
      </button>`).join("");
  return `
    ${topBar("공지사항")}
    <div class="scroll">${rows || `<p class="empty">등록된 공지가 없어요.</p>`}</div>
  `;
}

// 고객센터 하위 화면(슬라이드 25~27). FAQ·이용약관·이벤트는 기획서에도 내용이 비어 있어 빈 상태로 둔다.
const SUPPORT_PAGES = {
  faq: { title: "FAQ", heading: "FAQ 목록", empty: "등록된 FAQ가 아직 없어요." },
  terms: { title: "이용약관", heading: "이용약관", empty: "이용약관 내용이 준비되면 여기에 보여요." },
  events: { title: "이벤트", heading: "진행 중인 이벤트", empty: "진행 중인 이벤트가 없어요." },
};

// FAQ(기본 문항). 관리자 입력 기능이 생기기 전까지 쓰는 기본 내용이다.
const FAQ_ITEMS = [
  { cat: "뽑기", q: "랜덤 포토카드는 어떻게 뽑나요?", a: "홈 목록에서 앨범을 고르고 1장 뽑기 또는 5장 연속 뽑기를 누르면 TP로 결제돼요. 결제 뒤 포장을 손가락으로 밀어 열면 카드가 나와요." },
  { cat: "뽑기", q: "같은 카드가 또 나올 수 있나요?", a: "네. 뽑기는 매번 무작위라 같은 카드가 중복으로 나올 수 있어요. 같은 카드는 보유 카드에서 장수로 함께 표시돼요." },
  { cat: "뽑기", q: "5장 연속 뽑기는 1장 뽑기와 뭐가 다른가요?", a: "한 번 결제로 다섯 장을 이어서 뽑아요. 포장을 하나씩 골라 열거나, 바로 오픈하기로 다섯 장을 한꺼번에 열 수 있어요. 결제 금액은 1장 가격의 5배예요." },
  { cat: "뽑기", q: "포장을 열다가 앱을 닫으면 카드는 어떻게 되나요?", a: "결제가 끝난 순간 카드는 이미 보유 카드에 들어가 있어요. 연출을 보지 못해도 카드는 사라지지 않아요." },
  { cat: "결제·TP", q: "결제는 어떻게 하나요?", a: "포토카드는 TP로만 결제해요. 1 TP는 1원 기준이고, 결제 시트에서 현재 가격과 보유 TP, 차감 후 잔액을 확인한 뒤 결제하기를 누르면 돼요." },
  { cat: "결제·TP", q: "TP는 어디서 충전하나요?", a: "토마톡 지갑에서 TOTT를 TP로 교환해요. 결제 시트에서 TP가 모자라면 TP 교환하기 버튼으로 바로 지갑 교환 화면에 갈 수 있고, 교환이 끝나면 결제 시트로 돌아와요." },
  { cat: "결제·TP", q: "지갑 연결이 꼭 필요한가요?", a: "네. TP 결제는 토마톡 지갑이 연결돼 있어야 해요. 지갑이 연결되어 있지 않으면 결제 시트에서 먼저 연결을 안내해요." },
  { cat: "결제·TP", q: "교환한 TP를 다시 TOTT로 바꿀 수 있나요?", a: "아니요. 한번 교환된 TP는 다시 TOTT로 바꿀 수 없어요. 또 지갑에 있는 TP는 다른 지갑으로 옮길 수 없으니 교환 전에 지갑과 수량을 확인해 주세요." },
  { cat: "결제·TP", q: "뽑기를 취소하거나 환불받을 수 있나요?", a: "랜덤 상품 특성상 결제가 끝나고 카드가 확정된 뒤에는 취소·교환·환불이 되지 않아요. 결제 전에 상품과 장수를 꼭 확인해 주세요." },
  { cat: "보유 카드", q: "뽑은 카드는 어디서 보나요?", a: "메뉴의 보유 카드에서 언제든 볼 수 있어요. 전체 또는 가수별로 모아 보고, 카드를 누르면 앞뒤를 크게 볼 수 있어요." },
  { cat: "보유 카드", q: "카드 이미지를 저장할 수 있나요?", a: "보유 카드 이미지에는 TOMATOK 워터마크와 보유 카드 ID가 들어가고, 저장·캡처는 막혀 있어요. 실물 카드는 배송으로 받아요." },
  { cat: "배송", q: "실물 카드는 언제 받을 수 있나요?", a: "배송 기능은 준비 중이에요. 열리면 보유 카드에서 여러 장을 골라 한 번에 배송 신청할 수 있고, 국내·해외 배송을 지원할 예정이에요." },
  { cat: "배송", q: "실물 카드에 흠집이 있으면 어떻게 하나요?", a: "공식 상품의 제작·포장 과정에서 미세한 스크래치, 인쇄점, 재단 차이가 있을 수 있어요. 이런 경우는 불량으로 보지 않아요. 파손이나 오배송은 토마톡 앱 고객센터로 알려 주세요." },
  { cat: "계정", q: "다른 기기에서도 보유 카드를 볼 수 있나요?", a: "같은 토마톡 계정으로 로그인하면 어느 기기에서든 보유 카드를 볼 수 있어요. TP와 TOTT는 연결한 지갑마다 따로 있어서, 결제에는 선택한 지갑의 TP를 써요." },
];
const FAQ_CATS = ["전체", "뽑기", "결제·TP", "보유 카드", "배송", "계정"];

function faqPage() {
  const cat = state.faqCat || "전체";
  const items = FAQ_ITEMS.filter((item) => cat === "전체" || item.cat === cat);
  const chips = FAQ_CATS.map((name) => `<button type="button" class="${name === cat ? "on" : ""}" data-faq-cat="${esc(name)}">${esc(name)}</button>`).join("");
  const list = items.map((item, index) => `
    <details class="faq-item"${index === 0 && cat !== "전체" ? " open" : ""}>
      <summary><span class="faq-q"><b>Q</b>${esc(item.q)}</span><span class="guide-icon" aria-hidden="true"><span class="plus">${icon("plus")}</span><span class="minus">${icon("minus")}</span></span></summary>
      <div class="faq-a"><b>A</b><p>${esc(item.a)}</p></div>
    </details>`).join("");
  return `
    ${topBar(`FAQ`)}
    <div class="scroll">
      <section class="support-page faq">
        <p class="support-lead">자주 묻는 질문을 모았어요.</p>
        <div class="faq-cats" role="tablist">${chips}</div>
        <div class="faq-list">${list}</div>
      </section>
    </div>
  `;
}

// 이용약관(기본 틀). 법무 검토 전 초안이며, 회사명·시행일은 확정 뒤 바꾼다.
const TERMS_META = { version: "1.1", effective: "2026.12.01" }; // 1.1: 제4조에 일반/레어 구분·일부 카드 소진·품절·연속 뽑기 장수 추가
const TERMS_SECTIONS = [
  { title: "제1조 (목적)", body: ["이 약관은 토마톡(이하 \"회사\")이 제공하는 포토카드 서비스(이하 \"서비스\")의 이용과 관련하여 회사와 이용자의 권리, 의무 및 책임 사항을 정하는 것을 목적으로 합니다."] },
  { title: "제2조 (용어의 정의)", list: ["\"서비스\"란 회사가 운영하는 랜덤 포토카드 뽑기, 보유 카드 보관, 실물 배송 등 포토카드와 관련된 일체의 서비스를 말합니다.", "\"이용자\"란 이 약관에 따라 회사가 제공하는 서비스를 이용하는 회원을 말합니다.", "\"TP\"란 서비스 안에서 포토카드 결제에 쓰는 포인트로, 1 TP는 1원을 기준으로 합니다.", "\"TOTT\"란 토마톡 지갑에 보유한 토큰으로, 이용자는 이를 TP로 교환할 수 있습니다.", "\"보유 카드\"란 이용자가 뽑기를 통해 확보한 포토카드와 그 디지털 이미지를 말합니다."] },
  { title: "제3조 (약관의 효력과 변경)", list: ["이 약관은 서비스 화면에 게시하거나 그 밖의 방법으로 이용자에게 공지함으로써 효력이 생깁니다.", "회사는 관련 법령을 위배하지 않는 범위에서 이 약관을 변경할 수 있으며, 변경 시 적용일자와 변경 사유를 명시하여 적용일 7일 전부터 공지합니다. 이용자에게 불리한 변경은 30일 전부터 공지합니다.", "이용자가 변경된 약관의 적용일 이후에도 서비스를 계속 이용하면 변경된 약관에 동의한 것으로 봅니다."] },
  { title: "제4조 (서비스의 내용)", list: ["회사는 아티스트별로 구성된 포토카드 묶음에서 무작위로 카드를 뽑는 랜덤 뽑기 서비스를 제공합니다. 상품은 앨범·투어·팬미팅 등의 포토카드로 구성된 \"일반 랜덤\"과 럭키드로우·예판 특전 등 특전 카드로 구성된 \"레어 랜덤\"으로 나뉩니다.", "뽑기 결과는 판매 시점에 남아 있는 카드 중에서 무작위로 정해지며, 같은 카드가 중복으로 나올 수 있습니다. 각 상품에 들어 있는 카드의 구성은 상품 상세에 표시합니다.", "각 카드는 수량이 한정되어 있어 판매 상황에 따라 상품 상세에 표시된 카드 중 일부가 이미 소진되었을 수 있으며, 소진된 카드는 뽑기 결과로 나오지 않습니다. 상품의 모든 카드가 소진되면 해당 상품은 품절로 표시되고 판매가 종료됩니다.", "연속 뽑기는 한 번에 최대 5장까지 할 수 있으며, 남은 카드가 5장보다 적으면 남은 장수까지만 할 수 있습니다.", "회사는 운영상·기술상 필요에 따라 서비스의 전부 또는 일부를 변경하거나 중단할 수 있으며, 이 경우 사전에 공지합니다."] },
  { title: "제5조 (결제와 TP)", list: ["포토카드 결제는 TP로만 할 수 있습니다. TP는 토마톡 지갑에 연결된 TOTT를 교환하여 충전합니다.", "TOTT와 TP의 교환 비율은 교환 시점의 환율을 따르며, 교환 화면에 표시된 비율이 적용됩니다. 실시간 가격 변동으로 실제 지급되는 TP가 예상과 다를 수 있습니다.", "한번 교환된 TP는 다시 TOTT로 바꿀 수 없으며, 지갑에 보유한 TP는 다른 지갑이나 계정으로 옮길 수 없습니다.", "회사는 최소 교환 수량을 정할 수 있으며, 이에 미달하는 교환 요청은 처리되지 않습니다."] },
  { title: "제6조 (청약 철회와 환불)", list: ["랜덤 뽑기 상품은 결제와 동시에 카드가 확정되어 제공되는 디지털 콘텐츠로, 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항에 따라 결제 완료 후에는 청약 철회가 제한됩니다.", "이용자는 결제 전 결제 시트에서 상품명, 장수, 가격, 보유 TP, 차감 후 잔액을 확인해야 하며, 회사는 결제 전 이를 명확히 표시합니다.", "회사의 귀책으로 결제가 중복되거나 카드가 제공되지 않은 경우에는 해당 TP를 복구하거나 카드를 다시 제공합니다."] },
  { title: "제7조 (보유 카드와 실물 배송)", list: ["뽑은 카드는 보유 카드에 보관되며, 이용자는 보유 카드에서 언제든 카드 이미지를 확인할 수 있습니다.", "보유 카드 이미지에는 워터마크와 보유 카드 ID가 표시되며, 원본 이미지 파일은 제공하지 않습니다.", "실물 카드 배송은 회사가 정한 절차와 기간에 따르며, 국내·해외 배송 조건과 비용은 배송 신청 화면에 표시합니다.", "공식 상품의 제작·포장 과정에서 생길 수 있는 미세한 스크래치, 인쇄점, 재단 차이는 불량으로 보지 않습니다."] },
  { title: "제8조 (이용자의 의무)", list: ["이용자는 타인의 계정이나 지갑을 이용하거나, 부정한 방법으로 TP를 취득하거나, 뽑기 결과를 조작하려는 행위를 해서는 안 됩니다.", "이용자는 서비스에서 제공하는 카드 이미지를 무단으로 복제, 배포, 판매하거나 상업적으로 이용할 수 없습니다.", "회사는 이용자가 이 조를 위반한 경우 서비스 이용을 제한하거나 계정을 정지할 수 있습니다."] },
  { title: "제9조 (지식재산권)", list: ["서비스에 포함된 포토카드 이미지, 아티스트 콘텐츠, 디자인, 상표 등은 회사 또는 권리자에게 귀속됩니다.", "이용자는 보유 카드를 개인적인 감상 목적으로만 이용할 수 있으며, 권리자의 허락 없이 2차적 저작물을 만들거나 외부에 게시할 수 없습니다."] },
  { title: "제10조 (책임의 제한)", list: ["회사는 천재지변, 통신 장애, 블록체인 네트워크 지연 등 회사가 통제할 수 없는 사유로 서비스를 제공하지 못한 경우 책임을 지지 않습니다.", "회사는 이용자의 귀책으로 생긴 손해, 이용자가 서비스를 통해 기대하는 수익을 얻지 못한 것에 대해 책임을 지지 않습니다.", "TOTT의 시세 변동으로 생기는 손실은 이용자가 부담합니다."] },
  { title: "제11조 (분쟁 해결)", list: ["회사와 이용자 사이에 분쟁이 생기면 토마톡 고객센터를 통해 먼저 해결하도록 노력합니다.", "이 약관과 서비스 이용에 관한 소송은 대한민국 법을 준거법으로 하며, 민사소송법에 따른 관할 법원에 제기합니다."] },
  { title: "부칙", body: [`이 약관은 ${TERMS_META.effective}부터 시행합니다.`] },
];

function termsPage() {
  const sections = TERMS_SECTIONS.map((section) => `
    <section class="terms-sec">
      <h3>${esc(section.title)}</h3>
      ${section.body ? section.body.map((line) => `<p>${esc(line)}</p>`).join("") : ""}
      ${section.list ? `<ol>${section.list.map((line) => `<li>${esc(line)}</li>`).join("")}</ol>` : ""}
    </section>`).join("");
  return `
    ${topBar(`이용약관`)}
    <div class="scroll">
      <section class="support-page terms">
        <div class="terms-head">
          <h2>포토카드 서비스 이용약관</h2>
          <p>버전 ${esc(TERMS_META.version)} · 시행일 ${esc(TERMS_META.effective)}</p>
        </div>
        ${sections}
      </section>
    </div>
  `;
}

// 1:1 문의 게시판(기기 저장). 관리자 답변·서버 저장이 없어 드로어 메뉴에서는 뺐다(2026-10-27). 붙을 때 메뉴만 다시 켠다.
const INQUIRY_KEY = "photocard-inquiries-v1";
const INQUIRY_CATS = ["주문·결제", "뽑기·개봉", "지갑·TP", "배송", "기타"];

function loadInquiries() {
  try {
    const saved = Data.get("inquiries", []);
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    return [];
  }
}

function saveInquiries(list) {
  Data.put("inquiries", list);
}

function inquiryWhen(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return `${at.getFullYear()}.${pad2(at.getMonth() + 1)}.${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
}

function inquiryStatus(item) {
  return item.answer
    ? `<span class="inq-status done">답변 완료</span>`
    : `<span class="inq-status">답변 대기</span>`;
}

function inquiryPage() {
  const view = state.inqView || "list";
  if (view === "write") return inquiryWrite();
  if (view !== "list") {
    const found = loadInquiries().find((item) => item.id === view);
    if (found) return inquiryDetail(found);
  }
  const list = loadInquiries();
  const rows = list.map((item) => `
    <button type="button" class="inq-row" data-inq-open="${esc(item.id)}">
      <span class="inq-row-top"><em>${esc(item.cat)}</em>${inquiryStatus(item)}</span>
      <strong>${esc(item.title)}</strong>
      <small>${esc(inquiryWhen(item.at))}</small>
    </button>`).join("");
  return `
    ${topBar(`1:1 문의`)}
    <div class="scroll">
      <section class="support-page inq">
        <p class="support-lead">궁금한 점이나 문제가 있으면 남겨 주세요. 답변은 보통 1~2일 안에 드리고, 답변이 달리면 앱 알림으로 알려 드려요.</p>
        <button class="primary inq-new" type="button" data-inq-write>문의하기</button>
        <h2 class="inq-head">내 문의 <span>${list.length}</span></h2>
        ${rows || `<p class="empty inq-empty">아직 남긴 문의가 없어요.<br>FAQ에서 답을 먼저 찾아보셔도 좋아요.</p>`}
      </section>
    </div>
  `;
}

function inquiryWrite() {
  const cat = state.inqCat || INQUIRY_CATS[0];
  const ready = String(state.inqTitle || "").trim() && String(state.inqBody || "").trim();
  const chips = INQUIRY_CATS.map((name) => `<button type="button" class="${name === cat ? "on" : ""}" data-inq-cat="${esc(name)}">${esc(name)}</button>`).join("");
  return `
    <header class="bar">
      <button type="button" data-inq-back aria-label="문의 목록">←</button>
      <h1>문의하기</h1>
      ${menuButton()}
    </header>
    <div class="scroll">
      <form class="ship-form inq-form" data-inq-form>
        <label>문의 유형
          <span class="faq-cats inq-cats">${chips}</span>
        </label>
        <label>제목
          <input data-field="inqTitle" value="${esc(state.inqTitle || "")}" maxlength="60" placeholder="무엇이 궁금한가요?" />
        </label>
        <label>내용
          <textarea data-field="inqBody" rows="7" maxlength="1000" placeholder="상황을 자세히 적어 주시면 더 빨리 도와드릴 수 있어요. 주문 번호나 카드 번호가 있으면 함께 적어 주세요.">${esc(state.inqBody || "")}</textarea>
        </label>
        <p class="inq-note">${icon("info")}<span>결제·지갑 문의는 토마톡 계정과 연결 지갑 주소를 기준으로 확인해요. 비밀번호나 지갑 복구 문구는 절대 적지 마세요.</span></p>
        <button class="primary inq-submit" type="button" data-inq-submit ${ready ? "" : "disabled"}>문의 등록</button>
      </form>
    </div>
  `;
}

function inquiryDetail(item) {
  const answer = item.answer
    ? `
      <section class="inq-answer">
        <h3>답변 <small>${esc(inquiryWhen(item.answeredAt || ""))}</small></h3>
        <p>${esc(item.answer).replaceAll("\n", "<br>")}</p>
      </section>`
    : `
      <section class="inq-answer waiting">
        <h3>답변 대기</h3>
        <p>답변을 준비하고 있어요. 보통 1~2일 안에 답변드리고, 답변이 달리면 앱 알림으로 알려 드려요.</p>
      </section>`;
  return `
    <header class="bar">
      <button type="button" data-inq-back aria-label="문의 목록">←</button>
      <h1>문의 내역</h1>
      ${menuButton()}
    </header>
    <div class="scroll">
      <section class="support-page inq-detail">
        <span class="inq-row-top"><em>${esc(item.cat)}</em>${inquiryStatus(item)}</span>
        <h2>${esc(item.title)}</h2>
        <small>${esc(inquiryWhen(item.at))}</small>
        <p class="inq-body">${esc(item.body).replaceAll("\n", "<br>")}</p>
        ${answer}
        <button class="ghost inq-delete" type="button" data-inq-delete="${esc(item.id)}">문의 삭제</button>
      </section>
    </div>
  `;
}

function supportPage(kind) {
  if (kind === "faq") return faqPage();
  if (kind === "terms") return termsPage();
  const page = SUPPORT_PAGES[kind];
  return `
    ${topBar(`${esc(page.title)}`)}
    <div class="scroll">
      <section class="support-page">
        <h2>${esc(page.heading)}</h2>
        <p class="empty">${esc(page.empty)}</p>
      </section>
    </div>
  `;
}

// 환경설정(기획 2장 Ver.01 항목). 6장 안내 문구의 '내 기본정보 설정'이 여기다: 첫 진입 팝업에서 고른 PUSH·마케팅 동의를 바꾼다.
function soundRow(key, label, note) {
  const on = soundPref()[key];
  return `
    <div class="set-row">
      <span><b>${label}</b><small>${note}</small></span>
      <button type="button" class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" data-sound="${key}" aria-label="${label}"><i></i></button>
    </div>`;
}

function settings() {
  const saved = loadOnboard();
  const row = (key, label, note, on) => `
    <div class="set-row">
      <span><b>${label}</b><small>${note}</small></span>
      <button type="button" class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" data-consent="${key}" aria-label="${label}"><i></i></button>
    </div>`;
  const when = saved.decidedAt ? consentWhen(saved.decidedAt) : "—";
  return `
    ${topBar(`환경설정`)}
    <div class="scroll">
      <section class="set-box">
        <h2>내 기본정보 설정</h2>
        ${row("push", "PUSH 알림", "새 상품과 뽑기 소식을 받아요.", Boolean(saved.push))}
        ${row("marketing", "마케팅 수신 동의", "이벤트와 혜택 안내를 받아요.", Boolean(saved.marketing))}
        <p class="set-note">전송자 TOMATOK · 처리 일시 ${esc(when)}</p>
      </section>
      <section class="set-box">
        <h2>소리</h2>
        ${soundRow("bgm", "배경음악", "뽑기 연출 중에 나오는 음악이에요.")}
        ${soundRow("sfx", "효과음", "카드 섞기·찢기·오픈 소리예요.")}
        <p class="set-note">이 기기에만 저장돼요.</p>
      </section>
      <p class="set-note">≈ $ 금액의 환율 출처: <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a></p>
    </div>
  `;
}

function purchaseDate(value) {
  const text = String(value || "");
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return formatDate(text.slice(0, 10));
  return formatDate(text);
}

// 구매 내역(Q22 기본값): 결제 기록을 단순 목록으로 보여 준다.
const PURCHASE_RANGES = [["7d", "1주일"], ["1m", "1개월"], ["6m", "6개월"], ["1y", "1년"], ["all", "전체"]];

function purchaseCutoff(range) {
  const d = new Date();
  if (range === "7d") d.setDate(d.getDate() - 7);
  else if (range === "1m") d.setMonth(d.getMonth() - 1);
  else if (range === "6m") d.setMonth(d.getMonth() - 6);
  else if (range === "1y") d.setFullYear(d.getFullYear() - 1);
  else return "";
  return d.toISOString().slice(0, 10);
}

function purchases() {
  const range = state.purchaseRange || "all";
  const cutoff = purchaseCutoff(range);
  const chips = PURCHASE_RANGES.map(([id, label]) => `<button type="button" class="${id === range ? "on" : ""}" data-purchase-range="${id}">${label}</button>`).join("");
  const orders = readOrderStore()
    .filter((order) => order.kind === "purchase")
    .filter((order) => !cutoff || String(order.purchasedOn || "").slice(0, 10) >= cutoff)
    .sort((a, b) => String(b.purchasedOn || "").localeCompare(String(a.purchasedOn || "")));
  const rows = orders.length
    ? orders.map((order) => {
      // 썸네일은 상품 커버가 아니라 "받은 카드". 1장이면 그 카드, 여러 장이면 3장을 겹치고 +N.
      // 주문에 적힌 카드가 우선. 예전 주문(파일명 없음)만 보유 카드에서 같은 가수·번호를 찾아 보충한다(id는 재사용될 수 있음).
      const ownedById = new Map(state.owned.map((card) => [card.id, card]));
      const got = (order.cards || []).map((card) => {
        if (card.front) return card;
        const owned = ownedById.get(card.id);
        if (owned && owned.artist === card.artist && owned.no === card.no) return owned;
        // 파일명이 없는 예전 주문은 카탈로그에서 같은 가수·번호를 찾는다.
        const found = catalog().filter((item) => item.artist === card.artist).flatMap((item) => item.cards).find((entry) => entry.no === card.no);
        return found ? { ...card, front: found.front, back: found.back } : card;
      });
      const shots = got.filter((card) => card.front).slice(0, 3);
      const item = product(order.productId);
      const cover = item?.cover ? `<img src="${esc(item.cover)}" alt="" />` : `<span class="thumb-blank"></span>`;
      // 첫 카드의 앞면 위에 뒷면을 겹쳐 놓는다. 여러 장이면 뒷면 자리에 +N.
      const first = shots[0];
      const back = first ? ownedBackSrc(first) : "";
      const thumb = first
        ? `<span class="thumb cards">
            <i class="c0">${cardShot(first)}</i>
            ${back ? `<i class="c1"><img src="${esc(back)}" alt="" draggable="false" /></i>` : ""}
            ${got.length > 1 ? `<b>+${got.length - 1}</b>` : ""}
          </span>`
        : `<span class="thumb">${cover}</span>`;
      const members = got.map((card) => card.member).filter(Boolean).join(", ");
      const count = Number(order.count) || got.length;
      const price = Number.isFinite(Number(order.price)) && order.price != null ? priceBlock(order.price) : "—";
      const target = got.length === 1 && got[0].id ? `data-card="${esc(got[0].id)}"` : `data-purchase-album="${esc(order.artist || "")}"`;
      return `
        <button type="button" class="purchase" ${target}>
          ${thumb}
          <span>
            <p class="purchase-when">${esc(purchaseDate(order.purchasedOn) || "—")}</p>
            <p class="name">${esc(order.productName || order.album || "")}</p>
            <p class="meta">${count}장${members ? ` · ${esc(members)}` : ""}</p>
          </span>
          <strong>${price}</strong>
        </button>`;
    }).join("")
    : `<p class="empty">${cutoff ? "이 기간에는 구매 내역이 없어요." : "구매 내역이 없어요."}</p>`;
  return `
    ${topBar(`구매 내역`)}
    <div class="album-filters">
      <div class="artist-tabs snap">${chips}</div>
    </div>
    <div class="scroll"><div class="list">${rows}</div></div>
  `;
}

// 찜 목록: 레어는 홈·전체보기와 같은 카드 3장 썸네일(2열), 일반은 홈과 같은 선반 캐러셀 줄.
// 선반 정보가 없는 상품(등록 전 데모)은 예전 줄로.
function wished() {
  const items = state.wished.map((id) => product(id)).filter(Boolean);
  const rareItems = items.filter((item) => isRare(item));
  const normalItems = items.filter((item) => !isRare(item));
  const normalRows = normalItems.map((item) => {
    const group = shelfGroupOf(item.id);
    if (group) return shelfFlowRow(group);
    const word = saleWord(item);
    return `
      <button class="row${word ? " sold" : ""}" data-open="${item.id}">
        <span class="thumb">
          <img src="${item.cover}" alt="" />
          ${word ? `<em>${word}</em>` : ""}
        </span>
        <span>
          ${artistMark(item)}
          <p class="name">${esc(productName(item))}</p>
        </span>
      </button>`;
  }).join("");
  const set = displaySetting();
  const body = items.length
    ? `${rareItems.length ? `
      <section class="wish-block">
        <h2>${esc(set.rareTitle)}</h2>
        <div class="rare-grid">${rareItems.map(rareTile).join("")}</div>
      </section>` : ""}
      ${normalRows ? `
      <section class="wish-block">
        ${rareItems.length ? `<h2>${esc(set.normalTitle)}</h2>` : ""}
        <div class="list flow rows">${normalRows}</div>
      </section>` : ""}`
    : `<p class="empty">찜한 상품이 없어요.</p>`;
  return `
    ${topBar(`찜 목록`)}
    <div class="scroll">${body}</div>
  `;
}

function albumUnitOf(id) {
  if (!id) return null;
  const custom = adminUnitOf(id);
  if (custom) return custom;
  return (typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : []).find((unit) => unit.id === id) || null;
}

// 카드를 앨범/특전 유닛별로 묶는다. unitId가 없는 카드(데모)는 한 묶음.
function cardGroups(cards) {
  const groups = [];
  const byKey = new Map();
  cards.forEach((card) => {
    const key = card.unitId || "";
    if (!byKey.has(key)) {
      const group = { key, unit: albumUnitOf(key), cards: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).cards.push(card);
  });
  return groups;
}

// 상세 구성의 카드별 품절 표시(2026-12-01): 일반 랜덤은 보이고, 레어는 숨긴다.
// 레어는 마지막 한 장까지 팔리면 상품 전체가 품절로 보인다. 관리자 '화면 설정'에서 일반·레어 각각 켜고 끈다.
// rare: 레어 상품의 카드면 true(번호·카드별 품절을 숨긴다).
function cardSlot(card, rare = false) {
  const hideNo = rare;
  const set = displaySetting();
  const sold = (rare ? set.showRareCardSoldout : set.showNormalCardSoldout) && isCardSoldOut(card);
  const imgs = [
    card.front ? `<span class="face front"><img src="${photo(card.front)}" alt="" /></span>` : "",
    card.back ? `<span class="face"><img src="${photo(card.back)}" alt="" /></span>` : "",
  ].join("");
  const who = [card.member, sold ? "품절" : ""].filter(Boolean).join(" · ");
  return `
      <div class="slot pair${sold ? " is-soldout" : ""}">
        <div class="pair-imgs">${imgs}</div>
        <small>${hideNo ? esc(who) : `${esc(card.no)}${who ? ` · ${esc(who)}` : ""}`} ${rarityBadge(card)}</small>
      </div>`;
}

// 상세 구성: 유닛(앨범/특전)별 섹션. 헤더에 앨범명·특전 표기·종수.
// rare: 레어 상품은 종수·카드 번호를 숨긴다(구성 숫자 없애기). 어떤 특전·멤버인지는 그대로 보여 준다.
function unitGroupHtml(group, rare = false) {
  const unit = group.unit;
  const slots = group.cards.map((card) => cardSlot(card, rare)).join("");
  if (!unit) return `<div class="slots">${slots}</div>`;
  const badge = unit.badge ? `<em class="unit-badge">${esc(unit.badge)}</em>` : "";
  const have = group.cards.length;
  const sub = rare ? unit.eventName || "" : [unit.eventName, officialNote(unit, have) || `${have}종`].filter(Boolean).join(" · ");
  return `
      <div class="unit-group">
        <header class="unit-head">
          <div class="unit-copy">
            <strong>${esc(unit.name)}${badge}</strong>
            <small>${esc(sub)}</small>
          </div>
        </header>
        <div class="slots">${slots}${missingSlots(unit, have)}</div>
      </div>`;
}

function detail(item) {
  const rare = isRare(item);
  const composition = cardGroups(item.cards).map((group) => unitGroupHtml(group, rare)).join("");
  // TP가 모자라도 버튼은 열어 둔다. 결제 시트가 부족분과 [TP 교환하기]를 보여 준다.
  // 품절만 남은 상품은 뽑기 버튼을 막는다(행 전체 품절 표시는 하지 않음).
  const canOne = drawableCards(item).length > 0;
  const multi = multiCount(item);
  const word = saleWord(item);
  const buy = word
    ? `<button class="primary" type="button" disabled>${word}</button>`
    : `
      <div class="actions">
        <button class="primary" data-buy="1" ${canOne ? "" : "disabled"}>1장 뽑기</button>
        ${multi >= 2 ? `<button class="ghost" data-buy="${multi}">${multi}장 연속 뽑기</button>` : ""}
      </div>`;
  const group = shelfGroupOf(item.id);
  let hero = `<img class="cover" src="${item.cover}" alt="" />`;
  if (state.detailHero === "artist" && group?.groupPhoto) {
        hero = `
      <div class="detail-hero artist-hero">
        <img class="artist-random-photo" src="${esc(group.groupPhoto)}" alt="" />
        <span class="artist-random-fade" aria-hidden="true"></span>
      </div>`;
  } else if (state.detailHero === "sflow" && group) {
    hero = `<div class="detail-hero flow-hero sflow-hero">${flowStage(group)}</div>`;
  } else if (rare) {
    // 상세에서도 홈 카드와 같은 규칙으로 '소량 재고'(RARE 띠 아래) 또는 '품절'을 보여 준다.
    const word = saleWord(item);
    const extra = word ? `<span class="rare-stamp">${esc(word)}</span>` : (rareLeft(item) <= lowStockOf(item) ? `<span class="rare-hot">${esc(displaySetting().lowStockLabel)}</span>` : "");
    hero = `<div class="detail-hero rare-hero${word ? " sold" : ""}">${rareFan(item, extra)}</div>`;
  }
  return `
    <header class="bar">
      <button data-back="${["artist", "artists", "rare-list", "normal-list", "wished"].includes(state.productFrom) ? state.productFrom : ""}" aria-label="뒤로">←</button>
      <h1>${esc(item.artist)}</h1>
      ${menuButton()}
    </header>
    <div class="scroll">
      ${hero}
      <div class="detail">
        <div class="artist-row">
          <button type="button" class="artist" data-profile="${esc(item.artistId)}" aria-label="${esc(item.artist)} 상품">${artistMark(item)}</button>
          <span class="detail-tools">
            <button type="button" data-wish="${item.id}" class="${state.wished.includes(item.id) ? "on" : ""}" aria-label="${state.wished.includes(item.id) ? "찜함" : "찜"}">${icon(state.wished.includes(item.id) ? "heartFill" : "heart")}</button>
            <button type="button" data-share="${item.id}" aria-label="공유하기">${icon("share")}</button>
          </span>
        </div>
        <h2>${esc(kindName(item))}</h2>
        ${albumNames(group).length ? `<p class="compose-line">${albumNames(group).map((name) => `<span>${esc(name)}</span>`).join("")}</p>` : ""}
        <p class="kind">${esc(summaryLine(item))}</p>
        <div class="detail-offer">
          <p class="lead">${rare ? (drawableCards(item).length ? "특전 카드 중 랜덤 1장" : "모두 나갔어요") : lineup(item.cards.length, drawableCards(item).length, minDrawableKinds(item))}</p>
          <p class="lead">${priceBlock(item.price)}</p>
        </div>
        <p class="pay-note">TP로 결제해요 · TOTT는 토마톡 지갑에서 TP로 바꿔요</p>
        <div class="perks">
          <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="1.5"></rect></svg>${esc(perkLabels(item)[0])}</span>
          <span>${icon("track")}${esc(perkLabels(item)[1])}</span>
        </div>
        <section class="section">
          <h3>${rare ? "포토카드 구성" : `포토카드 구성 ${item.cards.length}종`}</h3>
          ${composition}
        </section>
        <section class="section">
          <div class="facts-box">
          <h3>상품 정보</h3>
          <table class="facts">
            <tr><th>사이즈</th><td>${esc(factValue(item, "size"))}</td></tr>
            <tr><th>상품 유형</th><td>${esc(factValue(item, "type"))}</td></tr>
            <tr><th>상품 상태</th><td>${esc(factValue(item, "state"))}</td></tr>
          </table>
          </div>
        </section>
        <div class="guides">
          ${guideSection("랜덤 상품 안내", item, "random")}
          ${guideSection("포토카드 안내", item, "photocard")}
        </div>
      </div>
    </div>
    <div class="buy">
      ${buy}
    </div>
  `;
}

const OPEN_CUT = {
  minDistance: 72,
  duration: 1200,
  haptic: true,
  particles: 6,
  trail: [0, 200],
  cut: [150, 450],
  flap: [400, 700],
  rise: [600, 1100],
};

// 1은 통이미지로 포장 위쪽을 찢고, 2는 자른 찢어짐을 손가락 높이에 붙인다.
const TEAR_METHOD = 2;
// false면 결제 뒤 바로 포장 개봉으로 간다. 덱 연출만 뺄 때 이 값만 바꾸면 된다.
const CARD_DECK = true;
const DECK_FAN = [
  { x: -105, y: 16, r: -18 },
  { x: -55, y: 5, r: -9 },
  { x: 0, y: 0, r: 0 },
  { x: 55, y: 5, r: 9 },
  { x: 105, y: 16, r: 18 },
];
// 5장 바로 오픈하기(슬라이드 16): 다섯 장을 2-1-2로 펼친다.
const SPREAD_POP_AT = 500; // ms, 2-1-2 자리에서 포장이 터져 사라지는 데 걸리는 시간
const SPREAD_FLIP_AT = 800; // ms, 포장이 사라진 뒤 다섯 장이 한꺼번에 뒤집히기 시작
const SPREAD_GRID = [
  { x: -82, y: -158 },
  { x: 82, y: -158 },
  { x: 0, y: 0 },
  { x: -82, y: 158 },
  { x: 82, y: 158 },
];
// 재고가 적어 2~4장만 뽑을 때의 펼침 자리. 5장은 2-1-2 그대로.
const SPREAD_SMALL = {
  1: [{ x: 0, y: 0 }],
  2: [{ x: -82, y: 0 }, { x: 82, y: 0 }],
  3: [{ x: -82, y: -92 }, { x: 82, y: -92 }, { x: 0, y: 92 }],
  4: [{ x: -82, y: -92 }, { x: 82, y: -92 }, { x: -82, y: 92 }, { x: 82, y: 92 }],
};
function spreadSpots(count) {
  return SPREAD_SMALL[count] || SPREAD_GRID;
}
const OPEN_BASE = "tears/base.jpg?v=4";
const DECK_PACK = "tears/base.png?v=1";
const DECK_BACK = "tears/back.png?v=1";
const DECK_HIT = { x0: 0.111, y0: 0.057, x1: 0.885, y1: 0.971 };
const OPEN_OVERS = [1, 2, 3, 4].map((index) => (
  TEAR_METHOD === 1 ? `tears/method-1/over-${index}.png?v=1` : `tears/over-${index}.png?v=5`
));

function showOpenFrame(stage, index) {
  const overs = [...stage.querySelectorAll(".open-over")];
  const next = Math.max(0, Math.min(overs.length, index));
  overs.forEach((img, item) => img.classList.toggle("is-on", item + 1 === next));
  return next;
}

function dragSpan(dx, dy) {
  return Math.hypot(dx, dy);
}

function dragFrame(stage, distance) {
  const stack = stage.querySelector(".open-stack");
  const width = stack?.getBoundingClientRect().width || 1;
  const progress = Math.max(0, Math.min(1, Math.abs(distance) / width));
  const count = stage.querySelectorAll(".open-over").length;
  if (progress <= 0 || !count) return 0;
  return Math.min(count, Math.ceil(progress * count));
}

const TEAR_INK = [
  { x0: 0.044, y0: 0.1, x1: 0.463, y1: 0.703 },
  { x0: 0.077, y0: 0.062, x1: 0.682, y1: 0.591 },
  { x0: 0.037, y0: 0, x1: 0.727, y1: 0.668 },
  { x0: 0.02, y0: 0.015, x1: 0.978, y1: 1 },
];

function tearInk(stage, frame) {
  if (TEAR_METHOD !== 2) return { x0: 0, x1: 1, y0: 0, y1: 1 };
  const stack = stage.querySelector(".open-stack");
  if (!stack) return null;
  const box = stack.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const ink = TEAR_INK[Math.max(0, Math.min(TEAR_INK.length, frame) - 1)];
  const mid = stage.classList.contains("is-mid");
  const span = (parseFloat(stack.style.getPropertyValue("--tear-span")) || 0);
  if (stage.classList.contains("is-diag")) {
    const originX = (parseFloat(stack.style.getPropertyValue("--tear-origin-x")) || 0) / box.width;
    const originY = (parseFloat(stack.style.getPropertyValue("--tear-origin-y")) || 0) / box.height;
    const thick = (parseFloat(stack.style.getPropertyValue("--tear-thick")) || 0);
    const rad = ((Number(stage.dataset.tearAngle) || 0) * Math.PI) / 180;
    const shown = Math.min(ink.x1, span / box.width);
    if (shown <= ink.x0) return null;
    const padX = (thick * 0.5) / box.width;
    const padY = (thick * 0.5) / box.height;
    const ax = originX + (ink.x0 * box.width * Math.cos(rad)) / box.width;
    const ay = originY + (ink.x0 * box.width * Math.sin(rad)) / box.height;
    const bx = originX + (shown * box.width * Math.cos(rad)) / box.width;
    const by = originY + (shown * box.width * Math.sin(rad)) / box.height;
    return {
      x0: Math.min(ax, bx) - padX,
      x1: Math.max(ax, bx) + padX,
      y0: Math.min(ay, by) - padY,
      y1: Math.max(ay, by) + padY,
    };
  }
  if (stage.classList.contains("is-vert")) {
    const thick = (parseFloat(stack.style.getPropertyValue("--tear-thick")) || 0) / box.width;
    const left = (parseFloat(stack.style.getPropertyValue("--tear-left")) || 0) / box.width;
    const anchor = 85 / 259;
    const up = stage.classList.contains("is-up");
    const across = (iy) => left + (up ? 1 : -1) * (iy - anchor) * thick;
    const x0 = Math.min(across(ink.y0), across(ink.y1));
    const x1 = Math.max(across(ink.y0), across(ink.y1));
    if (!mid) {
      return {
        x0,
        x1,
        y0: up ? 1 - ink.x1 : ink.x0,
        y1: up ? 1 - ink.x0 : ink.x1,
      };
    }
    const originY = (parseFloat(stack.style.getPropertyValue("--tear-origin-y")) || 0) / box.height;
    const shown = Math.min(ink.x1, span / box.height);
    if (shown <= ink.x0) return null;
    const y0 = up ? originY - shown : originY + ink.x0;
    const y1 = up ? originY - ink.x0 : originY + shown;
    return { x0, x1, y0: Math.min(y0, y1), y1: Math.max(y0, y1) };
  }
  const top = (parseFloat(stack.style.getPropertyValue("--tear-top")) || 0) / box.height;
  const height = (box.width * (259 / 985)) / box.height;
  const fromRight = stage.classList.contains("is-rtl");
  if (!mid) {
    return {
      x0: fromRight ? 1 - ink.x1 : ink.x0,
      x1: fromRight ? 1 - ink.x0 : ink.x1,
      y0: top + ink.y0 * height,
      y1: top + ink.y1 * height,
    };
  }
  const originX = (parseFloat(stack.style.getPropertyValue("--tear-origin-x")) || 0) / box.width;
  const shown = Math.min(ink.x1, span / box.width);
  if (shown <= ink.x0) return null;
  return {
    x0: fromRight ? originX - shown : originX + ink.x0,
    x1: fromRight ? originX - ink.x0 : originX + shown,
    y0: top + ink.y0 * height,
    y1: top + ink.y1 * height,
  };
}

function fingerOnTear(stage, frame) {
  const ink = tearInk(stage, frame);
  const x = Number(stage.dataset.fingerX);
  const y = Number(stage.dataset.fingerY);
  if (!ink || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < ink.x0 || x > ink.x1 || y < ink.y0 || y > ink.y1) return null;
  return { x, y, ink };
}

function tearSparks(stage, frame, hit) {
  if (!frame || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const stack = stage.querySelector(".open-stack");
  const ink = hit?.ink || tearInk(stage, frame);
  // 스파크 DOM이 너무 많으면 저사양·해외망에서 끊김이 커져서 상한을 낮춘다.
  if (!stack || !ink || stack.querySelectorAll(".tear-spark").length > 36) return;
  const fromRight = stage.classList.contains("is-rtl");
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const addSpark = (x, top, hot, reach) => {
    const spark = document.createElement("i");
    const tooth = Math.random() < 0.5 ? -1 : 1;
    let angle = hot ? tooth * (18 + Math.random() * 120) : tooth * (42 + Math.random() * 58);
    spark.className = hot ? "tear-spark is-hot" : "tear-spark";
    spark.style.left = `${clamp(x, ink.x0, ink.x1) * 100}%`;
    spark.style.top = `${clamp(top, ink.y0, ink.y1) * 100}%`;
    if (stage.classList.contains("is-diag")) angle += Number(stage.dataset.tearAngle) || 0;
    else if (stage.classList.contains("is-vert")) angle += stage.classList.contains("is-up") ? -90 : 90;
    else if (fromRight) angle = 180 - angle;
    spark.style.setProperty("--rot", `${angle}deg`);
    spark.style.setProperty("--dist", reach);
    spark.style.setProperty("--len", `${8 + Math.random() * 14}px`);
    spark.style.animationDuration = `${0.14 + Math.random() * 0.15}s`;
    spark.addEventListener("animationend", () => spark.remove(), { once: true });
    stack.appendChild(spark);
  };
  for (let index = 0; index < 3; index += 1) {
    addSpark(
      ink.x0 + Math.random() * (ink.x1 - ink.x0),
      ink.y0 + Math.random() * (ink.y1 - ink.y0),
      false,
      `${46 + Math.random() * 94}px`
    );
  }
  for (let index = 0; index < 3; index += 1) {
    addSpark(
      ink.x0 + Math.random() * (ink.x1 - ink.x0),
      ink.y0 + Math.random() * (ink.y1 - ink.y0),
      true,
      `${18 + Math.random() * 40}px`
    );
  }
  if (!hit) return;
  for (let index = 0; index < 4; index += 1) {
    addSpark(
      hit.x + (Math.random() - 0.5) * 0.04,
      hit.y + (Math.random() - 0.5) * 0.02,
      true,
      `${14 + Math.random() * 48}px`
    );
  }
}

function visibleTear(stage) {
  const overs = [...stage.querySelectorAll(".open-over")];
  const index = overs.findIndex((img) => img.classList.contains("is-on"));
  return index < 0 ? 0 : index + 1;
}

function keepTearSparks(stage) {
  if (stage.dataset.sparking) return;
  stage.dataset.sparking = "1";
  const tick = () => {
    if (!stage.isConnected || stage.dataset.sparkStop) return;
    const frame = visibleTear(stage);
    if (!frame) {
      window.setTimeout(tick, 110);
      return;
    }
    const hit = stage.classList.contains("is-touching") ? fingerOnTear(stage, frame) : null;
    tearSparks(stage, frame, hit);
    window.setTimeout(tick, 110);
  };
  tick();
}

function revealBackSrc(card) {
  const item = product(state.productId);
  const found = item?.cards.find((entry) => entry.no === card.no && entry.back);
  return found ? photo(found.back) : "";
}

function openEase(elapsed, start, end) {
  if (elapsed <= start) return 0;
  if (elapsed >= end) return 1;
  const progress = (elapsed - start) / (end - start);
  return 1 - (1 - progress) ** 3;
}

function openHaptic(kind) {
  if (!OPEN_CUT.haptic || typeof navigator.vibrate !== "function") return;
  navigator.vibrate(kind === "medium" ? 18 : 8);
}

// 포장 찢는 소리. 찢기 시작할 때 소리 앞머리가 나오고, 손가락이 움직이는 동안만 이어지다가,
// 손을 떼면 소리 끝부분이 나와 찢김이 끝나는 순간과 같이 끝난다.
// 2026-12-09: 사용자가 준 06_tear_b.mp3(2.5초)로 바꿨다. 0.15초까지 무음, 1.35~1.85초에 큰 찢김이 한 번 더 있어 그 부분을 떼는 순간에 쓴다.
const TEAR_SOUND = {
  src: "fx/tear.mp3?v=1",
  volume: 0.9,
  start: 0.15, // 초, 파일 앞의 조용한 구간은 건너뛰고 찢는 소리 본체부터 튼다
  hold: 1.3, // 초, 드래그 중에는 여기까지만 쓴다(뒤는 떼는 순간을 위해 남긴다)
  loop: [0.4, 1.3], // 끝까지 가도 손가락이 계속 움직이면 이 구간을 돈다
  bodyEnd: 1.85, // 찢는 소리 본체가 끝나는 곳. 그 뒤는 잔향
  tailFull: 0.5, // 끝까지 끌고 뗐을 때 남겨 트는 길이(마지막 큰 찢김)
  idle: 120, // ms, 손가락이 멈춘 뒤 소리가 잦아들기까지
};
const tearAudio = { ctx: null, buffer: null, voice: null, pos: 0.2, idle: 0 };

function tearSoundContext() {
  if (tearAudio.ctx) return tearAudio.ctx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try { tearAudio.ctx = new Ctx(); } catch (error) { return null; }
  return tearAudio.ctx;
}

const sfxCache = {};

// 소리 켜고 끄기(2026-12-09). 이 기기에만 저장한다. 효과음과 배경음악을 따로 끈다.
const SOUND_KEY = "photocard-sound-v1";
function soundPref() { return { sfx: true, bgm: true, ...(Data.device.json(SOUND_KEY) || {}) }; }
function setSoundPref(next) {
  const pref = { ...soundPref(), ...next };
  Data.device.putJson(SOUND_KEY, pref);
  const ctx = tearAudio.ctx;
  if (ctx && soundBus.sfx) soundBus.sfx.gain.setValueAtTime(pref.sfx ? 1 : 0, ctx.currentTime);
  if (ctx && soundBus.bgm) soundBus.bgm.gain.setValueAtTime(pref.bgm ? 1 : 0, ctx.currentTime);
  return pref;
}
// 모든 소리는 이 두 통로를 지나간다. 끄면 통로 음량만 0으로 내려 재생 중인 소리도 바로 멈춘다.
const soundBus = { sfx: null, bgm: null };
function soundOut(kind, ctx) {
  if (!soundBus[kind]) {
    soundBus[kind] = ctx.createGain();
    soundBus[kind].gain.value = soundPref()[kind] ? 1 : 0;
    soundBus[kind].connect(ctx.destination);
  }
  return soundBus[kind];
}

function sfxLoad(src) {
  const ctx = tearSoundContext();
  if (!ctx) return Promise.resolve(null);
  if (!sfxCache[src]) {
    sfxCache[src] = fetch(src)
      .then((response) => response.arrayBuffer())
      .then((data) => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)))
      .catch(() => {
        delete sfxCache[src];
        return null;
      });
  }
  return sfxCache[src];
}

// 한 번 울리고 끝나는 효과음. 아직 소리가 허락되지 않았으면 조용히 넘어간다.
function sfxPlay(src, volume = 1, offset = 0, rate = 1) {
  const ctx = tearSoundContext();
  if (!ctx) return;
  sfxLoad(src).then((buffer) => {
    if (!buffer || ctx.state !== "running") return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.playbackRate.value = rate;
    source.connect(gain);
    gain.connect(soundOut("sfx", ctx));
    source.start(0, offset);
  });
}

// 포장 덱이 부채꼴로 펼쳐질 때 나는 소리. 소리의 정점이 펼쳐지는 도중에 오도록 lead(ms)만큼 먼저 튼다.
const DECK_FAN_SOUND = { src: "fx/deck-fan.m4a?v=1", volume: 0.9, lead: 200 };
// 카드(포장) 선택 완료 소리. 고른 포장이 가운데로 올라올 때 난다(2026-12-09 사용자가 준 05_select_a.mp3).
const PACK_SPIN_SOUND = { src: "fx/select.mp3?v=1", volume: 0.9 };
// 카드가 돌 때 나는 휙 소리. 찢고 나온 카드는 빠르게 돌다 느려지므로 [ms, 음량]으로 점점 작게 여러 번 튼다.
const CARD_SPIN_SOUND = {
  src: "fx/card-spin.mp3?v=1",
  volume: 0.85,
  hang: [[0, 0.85], [420, 0.6], [950, 0.35]],
  after: 140, // ms, 펑 소리가 먼저 나고 그 뒤에 돌기 시작하는 휙 소리가 이어진다
};
// 카드가 올라와 돌기 직전에 나는 펑 소리.
// 폭발음(mixkit explosion-hit, 원본 8.4초)의 앞 6.5초를 쓴다. 뒤쪽은 거의 무음이라 잘랐고 마지막 1초는 줄였다.
// rate 1: 원본 속도 그대로 튼다.
// 2026-12-09: 오픈 때 웅장하고 기대감 있는 소리로 사용자가 준 07_open_d.mp3(3.7초)로 바꿨다.
const CARD_POP_SOUND = { src: "fx/open.mp3?v=1", volume: 0.85, rate: 1 };

function cardPop() {
  bgmDuck();
  sfxPlay(CARD_POP_SOUND.src, CARD_POP_SOUND.volume, 0, CARD_POP_SOUND.rate);
}

// 배경음악(2026-12-09 사용자): 포토카드 앱 시작부터 작게 반복해 튼다. 브라우저는 처음 한 번 누르기 전에는 소리를 막으므로 첫 터치 때 시작한다.
// 카드 오픈 순간에는 오픈 소리가 잘 들리게 잠깐 줄였다가 다시 올린다. 앱을 내려 두면 끈다.
// 2026-12-10: 사용자가 준 02_bgm_j.mp3(30초, 반복)로 바꿨다.
const DRAW_BGM = { src: "fx/bgm.mp3?v=1", volume: 0.25, duck: 0.05, fadeIn: 1.5, fadeOut: 0.7, duckFor: 2600 };
const bgm = { voice: null, gain: null, want: false };

function bgmStart() {
  if (bgm.want) return;
  bgm.want = true;
  const ctx = tearSoundContext();
  if (!ctx) return;
  sfxLoad(DRAW_BGM.src).then((buffer) => {
    if (!buffer || !bgm.want || bgm.voice) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(DRAW_BGM.volume, ctx.currentTime + DRAW_BGM.fadeIn);
    source.connect(gain);
    gain.connect(soundOut("bgm", ctx));
    source.start();
    bgm.voice = source;
    bgm.gain = gain;
  });
}

function bgmStop() {
  bgm.want = false;
  const { voice, gain } = bgm;
  bgm.voice = null;
  bgm.gain = null;
  if (!voice || !tearAudio.ctx) return;
  const now = tearAudio.ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + DRAW_BGM.fadeOut);
  voice.stop(now + DRAW_BGM.fadeOut + 0.05);
}

function bgmSync() {
  if (document.hidden || !soundPref().bgm) { bgmStop(); return; }
  bgmStart();
}

// 오픈 소리 동안 배경음악을 잠깐 줄였다가 다시 올린다.
function bgmDuck() {
  const { gain } = bgm;
  const ctx = tearAudio.ctx;
  if (!gain || !ctx) return;
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(DRAW_BGM.duck, now + 0.25);
  gain.gain.setValueAtTime(DRAW_BGM.duck, now + DRAW_BGM.duckFor / 1000);
  gain.gain.linearRampToValueAtTime(DRAW_BGM.volume, now + DRAW_BGM.duckFor / 1000 + 1.5);
}
// 앱을 내려 두면 끈다(다시 오면 연출 중일 때만 다시 튼다).
document.addEventListener("visibilitychange", () => { if (document.hidden) { bgmStop(); } else bgmSync(); });

// 포장을 섞는 동안 나는 카드 섞는 소리(2026-12-09 사용자가 준 03_shuffle_b.mp3). 소리가 1.2초쯤이고 섞기도 1.2초쯤이라 한 번만 튼다.
const DECK_SHUFFLE_SOUND = { src: "fx/shuffle.mp3?v=1", volume: 0.85, start: 0.03, at: [210] };

// 포장이 터지며 카드가 나올 때 나는 소리(과자 봉지 뜯는 소리를 2배 속도로).
// at(ms)은 찢기가 끝난 뒤 조각이 떨다가 흩어지는 순간(piece-fly 40%), spreadAt은 2-1-2 펼침에서 포장이 밝아지며 터지는 순간이다.
const PACK_POP_SOUND = { src: "fx/pack-rip.mp3?v=1", volume: 0.9, rate: 2, at: 560, spreadAt: 120 };

function tearSoundLoad() {
  sfxLoad(TEAR_SOUND.src).then((buffer) => {
    if (buffer) tearAudio.buffer = buffer;
  });
}

// 브라우저는 사용자가 한 번 누른 뒤에야 소리를 허락한다. 어느 화면에서든 누를 때마다 깨워 둔다.
["pointerup", "touchend", "click", "keydown"].forEach((type) => {
  document.addEventListener(type, () => {
    const ctx = tearSoundContext();
    if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
  }, { capture: true, passive: true });
});

function tearVoice(offset, loop) {
  const { ctx, buffer } = tearAudio;
  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  if (loop) {
    source.loop = true;
    [source.loopStart, source.loopEnd] = TEAR_SOUND.loop;
  }
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(TEAR_SOUND.volume, now + 0.02);
  source.connect(gain);
  gain.connect(soundOut("sfx", ctx));
  source.start(0, offset);
  return { source, gain, offset, at: now, rate: 1 };
}

function tearVoicePos(voice) {
  const raw = voice.offset + (tearAudio.ctx.currentTime - voice.at) * voice.rate;
  const [from, to] = TEAR_SOUND.loop;
  return raw <= to ? raw : from + ((raw - to) % (to - from));
}

function tearVoiceFade(voice, seconds) {
  const now = tearAudio.ctx.currentTime;
  voice.gain.gain.cancelScheduledValues(now);
  voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
  voice.gain.gain.linearRampToValueAtTime(0, now + seconds);
  try { voice.source.stop(now + seconds + 0.02); } catch (error) { /* 이미 멈춤 */ }
}

function tearSoundPause(seconds = 0.06) {
  window.clearTimeout(tearAudio.idle);
  const voice = tearAudio.voice;
  if (!voice) return;
  tearAudio.pos = tearVoicePos(voice);
  tearAudio.voice = null;
  tearVoiceFade(voice, seconds);
}

function tearSoundReset() {
  tearSoundPause(0.04);
  tearAudio.pos = TEAR_SOUND.start;
}

// 드래그 중: progress(0~1)는 포장 폭 대비 손가락이 간 거리. 소리 위치가 그 진행을 따라간다.
function tearSoundDrag(progress) {
  const { ctx, buffer } = tearAudio;
  if (!ctx || !buffer || ctx.state !== "running") return;
  if (!tearAudio.voice) tearAudio.voice = tearVoice(Math.min(tearAudio.pos, TEAR_SOUND.hold - 0.05), true);
  const voice = tearAudio.voice;
  const pos = tearVoicePos(voice);
  const target = TEAR_SOUND.start + Math.max(0, Math.min(1, progress)) * (TEAR_SOUND.hold - TEAR_SOUND.start);
  const rate = Math.max(0.75, Math.min(1.6, 1 + (target - pos) * 4));
  voice.offset = pos;
  voice.at = ctx.currentTime;
  voice.rate = rate;
  voice.source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.03);
  window.clearTimeout(tearAudio.idle);
  tearAudio.idle = window.setTimeout(() => tearSoundPause(), TEAR_SOUND.idle);
}

// 손을 뗀 순간: 남은 찢김이 끝나는 때에 맞춰 소리의 끝부분을 튼다.
function tearSoundEnd(full) {
  const { ctx, buffer } = tearAudio;
  tearSoundPause(0.04);
  tearAudio.pos = TEAR_SOUND.start;
  if (!ctx || !buffer) return;
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  const length = full ? TEAR_SOUND.tailFull : OPEN_CUT.cut[1] / 1000;
  tearVoice(Math.max(0, TEAR_SOUND.bodyEnd - length), false);
}

function sealedPack() {
  const card = state.reveal[state.revealIndex];
  const count = state.reveal.length;
  const back = card ? revealBackSrc(card) : "";
  const cardLayer = back
    ? `<img class="open-card" src="${back}" alt="" draggable="false" />`
    : `<div class="open-card open-card-blank"></div>`;
  const overs = OPEN_OVERS.map((src) => `<img class="open-over" src="${src}" alt="" draggable="false" />`).join("");
  const frontFace = card?.front
    ? `<img class="fly-face front guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id || "TOMATOK")}" alt="" draggable="false" />`
    : `<span class="fly-face front fly-blank"></span>`;
  const backFace = back
    ? `<img class="fly-face back" src="${back}" alt="" draggable="false" />`
    : `<span class="fly-face back fly-blank"></span>`;
  return `
    ${openBar(count > 1 ? `${count}장 뽑기` : "")}
    <div class="open-stage tear-${TEAR_METHOD}" data-open-stage>
      <video class="open-fire-src" data-fireworks data-src="fx/fireworks.mp4?v=5" muted loop playsinline preload="none"></video>
      <div class="open-stack">
        <div class="env-back"></div>
        ${cardLayer}
        <div class="open-frames">
          <img class="open-base" src="${OPEN_BASE}" alt="" draggable="false" />
          ${overs}
          <img class="open-shell" src="tears/over-5.png?v=3" alt="" draggable="false" />
        </div>
        <img class="pack-piece p-top" src="tears/pieces/top.png?v=1" alt="" draggable="false" />
        <img class="pack-piece p-ul" src="tears/pieces/ul.png?v=1" alt="" draggable="false" />
        <img class="pack-piece p-ur" src="tears/pieces/ur.png?v=1" alt="" draggable="false" />
        <img class="pack-piece p-ll" src="tears/pieces/ll.png?v=1" alt="" draggable="false" />
        <img class="pack-piece p-lr" src="tears/pieces/lr.png?v=1" alt="" draggable="false" />
        <div class="tear-hint" aria-hidden="true">
          <div class="tear-hint-arm">
            <i class="tear-hint-line"></i>
            <span class="tear-hint-finger">${fingerIcon()}</span>
          </div>
        </div>
      </div>
      <div class="fly-card">
        <div class="fly-spin">${frontFace}<span class="prism" aria-hidden="true"></span>${backFace}</div>
      </div>
      <video class="open-burst" data-open-burst data-src="fx/splash.mp4?v=2" muted playsinline preload="none"></video>
      <p class="open-guide">손가락으로 밀어 열어보세요.</p>
      <p class="open-turn"><span class="open-turn-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="12" rx="1.4"></rect><path d="M4 19h16"></path><path d="M7 16.5 4 19l3 2.5"></path><path d="M17 16.5 20 19l-3 2.5"></path></svg></span>드래그하여 앞뒤로 돌려보세요.</p>
      <button class="primary open-ok" type="button" data-open-ok>OK</button>
    </div>
  `;
}

// 소리 버튼(2026-12-09): 모든 화면 머리의 스피커 아이콘을 누르면 작은 창이 열리고, 배경음악·효과음을 따로 끄고 켠다.
// 뽑기 연출 중에 화면을 다시 그리면 애니메이션이 처음부터 돌므로, 창과 스위치는 그 자리에서만 바꾼다(render 안 함).
function soundIcon(on) {
  // 음표 아이콘(2026-12-09 사용자): 다른 머리 아이콘과 같은 22px · 선 두께 2. 꺼지면 사선을 긋는다.
  const slash = on ? "" : `<path d="M3 3l18 18"></path>`;
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>${slash}</svg>`;
}
function soundButton() {
  const pref = soundPref();
  const on = pref.sfx || pref.bgm;
  return `<span class="sound-wrap"><button type="button" class="icon-btn sound-btn${on ? "" : " is-off"}" data-sound-pop aria-haspopup="true" aria-label="소리 설정">${soundIcon(on)}</button></span>`;
}
function soundPopHtml() {
  const pref = soundPref();
  const row = (key, label) => `
    <button type="button" class="sound-row" data-sound-pick="${key}" role="switch" aria-checked="${pref[key]}">
      <span>${label}</span><i class="switch${pref[key] ? " on" : ""}"><i></i></i>
    </button>`;
  return `<div class="sound-pop" role="menu">${row("bgm", "배경음악")}${row("sfx", "효과음")}</div>`;
}
function closeSoundPop() { document.querySelectorAll(".sound-pop").forEach((node) => node.remove()); }
document.addEventListener("click", (event) => {
  const pick = event.target.closest?.("[data-sound-pick]");
  const pop = event.target.closest?.("[data-sound-pop]");
  if (!pick && !pop) { if (!event.target.closest?.(".sound-pop")) closeSoundPop(); return; }
  event.stopPropagation();
  event.preventDefault();
  if (pop) {
    const wrap = pop.parentElement;
    const open = wrap.querySelector(".sound-pop");
    closeSoundPop();
    if (!open) wrap.insertAdjacentHTML("beforeend", soundPopHtml());
    return;
  }
  const key = pick.dataset.soundPick;
  const next = !soundPref()[key];
  const pref = setSoundPref({ [key]: next });
  if (key === "bgm") bgmSync();
  pick.setAttribute("aria-checked", String(next));
  pick.querySelector(".switch").classList.toggle("on", next);
  document.querySelectorAll("[data-sound-pop]").forEach((button) => {
    const on = pref.sfx || pref.bgm;
    button.classList.toggle("is-off", !on);
    button.innerHTML = soundIcon(on);
  });
}, true);

// 개봉 흐름 공통 헤더(슬라이드 11~17): ←는 결과 화면으로 건너뛴다(Q13 기본값).
function openBar(note) {
  return `
    <header class="bar open-bar">
      <button type="button" data-open-skip aria-label="결과로 건너뛰기">←</button>
      <h1>Photocard Open</h1>
      ${note ? `<span class="result-progress">${esc(note)}</span>` : ""}
      ${soundButton()}
    </header>`;
}

// 등급 뱃지. 등급 NORMAL 일반 / RARE 레어(특전) / SUPER_RARE 스페셜은 데이터에 남기되 손님에게는 아직 보여주지 않는다(2026-11-24 결정).
// 기준이 공식 한정·공개 규칙으로 정해지면 SHOW_RARITY를 켠다.
const SHOW_RARITY = false;
function rarityBadge(card) {
  if (!SHOW_RARITY) return "";
  const grade = String(card.rarity || "NORMAL").toUpperCase();
  return `<em class="rarity r-${grade.toLowerCase()}">${esc(grade)}</em>`;
}

function cardWho(card) {
  return [card.member, card.rarity].filter(Boolean).join(" · ");
}

function cardWhoHtml(card) {
  const badge = rarityBadge(card);
  return `${esc(card.member || "")}${badge ? ` · ${badge}` : ""}`;
}

// 결과 제목: 일반은 "앨범 번호", 레어는 번호 없이 "가수 특전"(구성 숫자 없애기).
function resultTitle(item, card) {
  return isRare(item) ? `${item.album} 특전` : `${item.album} ${card.no}`;
}

function revealSlide(card, index) {
  const back = revealBackSrc(card);
  const backFace = back
    ? `<img class="reveal-face back" src="${back}" alt="" draggable="false" />`
    : `<span class="reveal-face back reveal-back-blank"></span>`;
  return `
    <div class="result-slide" data-result-slide="${index}">
      <div class="reveal-flip">
        <div class="reveal-spin">
          <img class="reveal-face front guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id || "TOMATOK")}" alt="" draggable="false" />
          ${backFace}
        </div>
      </div>
    </div>`;
}

// 결과 화면(슬라이드 14·17). 5장 뽑기는 좌우 스와이프 캐러셀로 다섯 장을 모두 보여 준다.
function result() {
  const item = product(state.productId);
  const count = state.reveal.length;
  const index = Math.max(0, Math.min(count - 1, state.revealIndex));
  const card = state.reveal[index];
  const many = count > 1;
  const progress = many ? `${index + 1} / ${count}` : "";
  const dots = many
    ? `<div class="result-dots" data-result-dots>${state.reveal.map((_, i) => `<i class="${i === index ? "on" : ""}"></i>`).join("")}</div>`
    : "";
  // 남은 재고에 맞춘 장수로 다시 뽑게 한다(연속 뽑기는 최대 5장, 재고가 적으면 그만큼).
  const left = multiCount(item);
  const againCount = many ? Math.min(count, left) : 1;
  const otherCount = many ? 1 : left;
  const otherLabel = many ? "1장 뽑기 구매" : `${otherCount}장 연속 뽑기 구매`;
  return `
    <header class="bar open-bar">
      <button type="button" data-result-close aria-label="닫기">←</button>
      <h1>Photocard Open</h1>
      <button type="button" class="result-album" data-nav="album" aria-label="보유 카드">${TAB_ICONS.album}<span>보유 카드</span></button>
    </header>
    <div class="scroll">
      <div class="result">
        <div class="result-cards${many ? " is-many" : ""}" data-result-cards>
          ${state.reveal.map(revealSlide).join("")}
        </div>
        ${dots}
        ${progress ? `<p class="result-count" data-result-progress>${progress}</p>` : ""}
        ${artistMark(item)}
        <h2 data-result-name>${esc(resultTitle(item, card))}</h2>
        <p class="result-grade" data-result-grade>${cardWhoHtml(card)}</p>
        <p class="result-status">보유 카드에서 확인 가능해요</p>
        <div class="result-actions">
          <button class="primary${left > 0 ? "" : " is-soldout"}" data-again="${againCount >= 2 ? againCount : 1}" ${left > 0 ? "" : "disabled"}>${left > 0 ? (againCount >= 2 ? `${againCount}장 한 번 더 뽑기` : "한 번 더 뽑기") : "모두 나갔어요"}</button>
          <div class="result-split">
            ${left > 0 && (many || otherCount >= 2) ? `<button class="ghost" data-again="${otherCount}">${otherLabel}</button>` : ""}
            <button class="ghost" type="button" data-nav="home">다른 상품 보기</button>
          </div>
          <button class="result-close" type="button" data-result-close>닫기</button>
        </div>
      </div>
    </div>
  `;
}

// 5장 결과 캐러셀: 스와이프하면 이름·등급·n / 5 표시를 바꾼다.
function armResultCarousel() {
  const rail = document.querySelector("[data-result-cards]");
  if (!rail || rail.dataset.bound || state.reveal.length < 2) return;
  rail.dataset.bound = "1";
  const item = product(state.productId);
  const name = document.querySelector("[data-result-name]");
  const grade = document.querySelector("[data-result-grade]");
  const progress = document.querySelector("[data-result-progress]");
  const dots = [...document.querySelectorAll("[data-result-dots] i")];
  const width = () => rail.clientWidth || 1;
  if (state.revealIndex > 0) rail.scrollLeft = width() * state.revealIndex;
  let timer = 0;
  rail.addEventListener("scroll", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const index = Math.max(0, Math.min(state.reveal.length - 1, Math.round(rail.scrollLeft / width())));
      if (index === state.revealIndex) return;
      state.revealIndex = index;
      const card = state.reveal[index];
      if (name) name.textContent = resultTitle(item, card);
      if (grade) grade.innerHTML = cardWhoHtml(card);
      if (progress) progress.textContent = `${index + 1} / ${state.reveal.length}`;
      dots.forEach((dot, i) => dot.classList.toggle("on", i === index));
    }, 60);
  }, { passive: true });
}

function sheet() {
  if (!state.sheet) return "";
  const item = product(state.productId);
  const count = state.sheet;
  const cost = item.price * count;
  const short = state.tp < cost;
  // TP는 지갑마다 따로라 어느 지갑 TP로 낼지 시트에서 고른다. 고르면 보유·부족·잔액 줄이 그 지갑 기준으로 바뀐다.
  const payWallet = currentWallet();
  const payList = activeWallets();
  const payOpen = Boolean(state.walletPick) && payList.length > 1;
  const payRow = (w) => `<span class="wallet-logo" aria-hidden="true">${WALLET_SVG.ghost}</span><span class="pay-wallet-name"><b>${esc(w.name)}</b><small>${esc(shortAddr(w.full))}</small></span>`;
  const payPicker = `
    <div class="pay-wallet${payOpen ? " open" : ""}">
      <button type="button" class="pay-wallet-btn" ${payList.length > 1 ? `data-wallet-pick aria-expanded="${payOpen ? "true" : "false"}"` : "disabled"}>
        <span class="pay-wallet-label">결제 지갑</span>${payRow(payWallet)}${payList.length > 1 ? WALLET_SVG.down : ""}
      </button>
      ${payOpen
        ? `<div class="pay-wallet-list">${payList.map((w) => `<button type="button" class="pay-wallet-item${w.id === payWallet.id ? " on" : ""}" data-wallet-pick-item="${esc(w.id)}">${payRow(w)}<span class="pay-wallet-tp${(Number(w.tp) || 0) < cost ? " short" : ""}">${tpText(w.tp)} TP</span></button>`).join("")}</div>`
        : ""}
    </div>`;
  const rows = count === 1
    ? [
        ["현재가격", priceBlock(cost)],
        ["보유", priceBlock(state.tp)],
        short ? ["부족한 TP", `<span class="price short"><span class="price-main">${tott(cost - state.tp)}</span><small class="price-sub" data-price-sub="${cost - state.tp}">${priceSub(cost - state.tp)}</small></span>`] : ["차감 후 남은 잔액", priceBlock(state.tp - cost)],
      ]
    : [
        [`${count}장 뽑기`, priceBlock(cost)],
        ["보유", priceBlock(state.tp)],
        short ? ["부족한 TP", `<span class="price short"><span class="price-main">${tott(cost - state.tp)}</span><small class="price-sub" data-price-sub="${cost - state.tp}">${priceSub(cost - state.tp)}</small></span>`] : ["결제 후", priceBlock(state.tp - cost)],
      ];
  if (!state.walletConnected) {
    return `
      <div class="sheet-bg">
        <div class="sheet">
          <span class="sheet-grab"></span>
          <h2 class="sheet-need">지갑 연결이 필요해요</h2>
          <p class="sheet-copy">포토카드는 TP로 결제해요.<br>지갑을 연결하면 바로 결제를 계속할 수 있어요.</p>
          <p class="sheet-copy sub">연결 후 현재 결제 화면으로 돌아옵니다.</p>
          <button class="primary" type="button" data-wallet-connect>지갑 연결하기</button>
          <button class="ghost" type="button" data-sheet-close>닫기</button>
        </div>
      </div>
    `;
  }
  return `
    <div class="sheet-bg">
      <div class="sheet">
        <span class="sheet-grab"></span>
        <div class="sheet-who">${artistMark(item)}</div>
        <h2>${esc(kindName(item))}</h2>
        <p class="sheet-lineup">${esc(lineupFor(item))}</p>
        ${payPicker}
        <div class="sheet-box">
          ${rows
            .map(
              ([label, value]) => `<div class="sheet-line"><span>${label}</span><strong>${value}</strong></div>`,
            )
            .join("")}
        </div>
        <p class="rate-note" data-rate-note>${esc(rateNote())}</p>
        ${state.tp < cost
          ? `<p class="sheet-short">TP가 부족해요. TOTT를 TP로 교환한 뒤 결제해 주세요.</p>
               <button class="primary" type="button" data-go-exchange>TP 교환하기</button>
               <button class="ghost" type="button" disabled>결제하기</button>`
          : `<div class="sheet-note">
               ${sheetNotes(item).map((line) => `<p>${esc(line)}</p>`).join("")}
             </div>
             <button class="primary" data-pay="${count}">결제하기</button>`}
      </div>
    </div>
  `;
}

function moveOne(id, status) {
  const card = state.owned.find((item) => item.id === id);
  if (!card) return false;
  if (status === "shipping_cart") {
    const count = state.owned.filter((item) => item.status === "shipping_cart").length;
    if (count >= maxShipCards()) return false;
  }
  card.status = status;
  return true;
}

function moveStored(ids) {
  const targets = [...new Set(ids)]
    .map((id) => state.owned.find((item) => item.id === id))
    .filter((card) => card && card.status === "stored");
  const room = maxShipCards() - state.owned.filter((item) => item.status === "shipping_cart").length;
  if (!targets.length || targets.length > room) return false;
  targets.forEach((card) => {
    card.status = "shipping_cart";
  });
  return true;
}

// 관리자 저장본(registerStore)에 있는 상품은 뽑을 때마다 그 재고를 줄여 다시 저장한다.
// 예전에는 매번 새로 읽은 사본만 줄여서 재고가 안 줄고 같은 카드가 연속으로 나올 수 있었다.
function draw(item, count) {
  const picked = [];
  // 추첨·재고 차감은 데이터 창구(shared/data.js)가 한다. 서버가 붙으면 그쪽 트랜잭션으로 바뀐다.
  const drawn = Data.drawCards({ productId: item.id, count, pool: packCards(item) });
  drawn.forEach((card) => {
    const owned = own({
      productId: item.id,
      artist: item.artist,
      album: item.album,
      no: card.no,
      code: card.code || "",
      front: card.front,
      member: card.member,
      rarity: card.rarity,
      status: "stored",
    });
    picked.push(owned);
    state.owned.push(owned);
  });
  if (!picked.length) return;
  trackStat("sale", item.id, picked.length);
  persistPurchase({
    id: `PU_${Date.now()}`,
    kind: "purchase",
    status: "paid",
    purchasedOn: isoDate(),
    productId: item.id,
    productName: productName(item),
    artist: item.artist,
    album: item.album,
    count,
    price: item.price * count,
    wallet: currentWallet().id,
    cards: picked.map((card) => ({
      id: card.id,
      artist: card.artist,
      album: card.album,
      no: card.no,
      code: card.code || "",
      member: card.member || "",
      front: card.front || "",
      back: card.back || "",
      rarity: card.rarity || "",
    })),
  });
  state.tp -= item.price * count;
  persistWallet();
  state.reveal = picked;
  state.revealIndex = 0;
  state.deckTaken = []; // 몇 번째 포장 자리에서 열었는지(5장 뽑기: 연 카드가 그 자리에 남는다)
  beginOpen();
}

function beginOpen() {
  if (!CARD_DECK) {
    showPack();
    return;
  }
  state.sheet = null;
  state.openPhase = "deck";
  state.openCut = "idle";
  state.screen = "open";
  state.tab = "home";
  render();
}

// 셔플 화면(슬라이드 11·15·16): SKIP, [한 번 더 섞기 | 바로 오픈하기], 선택 뒤 중간 연출.
// 셔플에 펼치는 포장 수: 상품의 포토카드 종류("N종 중 랜덤 1장")가 5종 이하면 부채꼴 5개, 6종 이상이면 원형 10개.
// 매 뽑기가 독립이라 몇 번째든 같은 수에서 고른다.
const DECK_RING_COUNT = 10;
const DECK_RING_RADIUS = 118;

// 포장 개수: 구성 6종 이상은 원형 10개, 그 밖은 부채꼴 5개.
// 단, 뽑기 전 남은 재고가 5장보다 적으면 남은 장수만큼만 부채꼴로 보여 준다(2026-12-01).
// 이 화면은 결제·뽑기 뒤라 재고가 이미 줄었으므로, 이번에 뽑은 장수를 더해 뽑기 전 재고로 본다.
function deckCount() {
  const item = product(state.productId);
  const kinds = item?.cards?.length || 0;
  const base = kinds > DECK_FAN.length ? DECK_RING_COUNT : DECK_FAN.length;
  if (!item || !packCards(item).some(stockTracked)) return base;
  const before = packStock(item) + (state.reveal?.length || 0);
  return before < DECK_FAN.length ? Math.max(1, before) : base;
}

function fanSpots(n) {
  if (n === DECK_FAN.length) return DECK_FAN;
  // 5개보다 적으면 가운데를 기준으로 같은 간격·기울기로 펼친다(1개면 가운데 하나).
  if (n < DECK_FAN.length) {
    return Array.from({ length: n }, (_, i) => {
      const offset = i - (n - 1) / 2;
      return { x: Math.round(offset * 52.5), y: Math.round(offset * offset * 4), r: Math.round(offset * 9) };
    });
  }
  return Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * 360;
    const rad = (angle * Math.PI) / 180;
    return { x: Math.round(Math.sin(rad) * DECK_RING_RADIUS), y: Math.round(-Math.cos(rad) * DECK_RING_RADIUS), r: Math.round(angle) };
  });
}

// 5장 뽑기: 1장과 같은 선택 → 연출 → 찢기 흐름을 포장마다 되풀이한다. 연 카드는 위에 쌓인다.
// 포장은 5개(또는 원형 10개)로 펼치되, 남은 재고가 5장보다 적으면 그 장수만큼만 펼친다.
// 5장 뽑기 안내 둘째 줄: "5장 중 첫 번째 카드입니다." (숫자 1 / 5 대신 순서말)
const DECK_ORDINALS = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
function deckOrderNote(index, count) {
  const word = DECK_ORDINALS[index] || `${index + 1}`;
  return `${count}장 중 ${word} 번째 카드입니다.`;
}

function cardDeck() {
  const count = state.reveal.length;
  const done = count > 1 ? Math.min(state.revealIndex, count) : 0;
  const remain = deckCount();
  // 이미 연 카드는 그 포장이 있던 자리에 앞면으로 남는다(위에 따로 줄을 만들지 않는다).
  const taken = (state.deckTaken || []).slice(0, done);
  const packs = fanSpots(remain).map((spot, index) => {
    const order = taken.indexOf(index);
    if (order >= 0 && state.reveal[order]) {
      const card = state.reveal[order];
      return `
    <div class="deck-card is-taken" style="--i:${index};--fan-x:${spot.x}px;--fan-y:${spot.y}px;--fan-r:${spot.r}deg" aria-label="연 카드 ${order + 1}">
      <img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id || "TOMATOK")}" alt="" draggable="false" />
    </div>`;
    }
    return `
    <button type="button" class="deck-card" data-deck-pick="${index}" style="--i:${index};--fan-x:${spot.x}px;--fan-y:${spot.y}px;--fan-r:${spot.r}deg" aria-label="포장 ${index + 1}">
      <span class="deck-spin">
        <img class="deck-face" src="${DECK_PACK}" alt="" draggable="false" />
        <span class="prism" aria-hidden="true"></span>
        <img class="deck-face back" src="${DECK_BACK}" alt="" draggable="false" />
      </span>
    </button>`;
  }).join("");
  return `
    ${openBar(count > 1 ? `${count}장 뽑기` : "")}
    <div class="deck-stage" data-deck>
      <div class="deck-top">
        <p class="deck-hint" data-deck-hint>${count > 1 ? "포장을 골라 열어보세요" : "한 장을 선택하세요"}</p>
      </div>
      ${count > 1 ? `<p class="deck-note">${deckOrderNote(Math.min(done, count - 1), count)}</p>` : ""}
      <div class="deck${remain > DECK_FAN.length ? " is-ring" : ""}" data-deck-cards>${packs}</div>
      <span class="deck-ring" aria-hidden="true"></span>
      <span class="deck-flash" aria-hidden="true"></span>
      <div class="deck-actions">
        <button class="ghost deck-again" type="button" data-deck-again aria-label="한 번 더 섞기"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"></path></svg>섞기</button>
        <button class="primary deck-direct" type="button" data-deck-direct>${count > 1 ? (done > 0 ? `남은 ${count - done}장 바로 오픈하기` : `${count}장 바로 오픈하기`) : "바로 오픈하기"}</button>
      </div>
      <img class="deck-cover" src="${DECK_PACK}" alt="" draggable="false" />
    </div>
  `;
}

function deckCardAt(deck, clientX, clientY) {
  const cards = [...deck.querySelectorAll(".deck-card:not(.is-taken)")].sort((a, b) => {
    const za = Number(getComputedStyle(a).zIndex) || 0;
    const zb = Number(getComputedStyle(b).zIndex) || 0;
    return zb - za;
  });
  return cards.find((card) => {
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const parent = card.offsetParent;
    if (!width || !height || !parent) return false;
    const parentBox = parent.getBoundingClientRect();
    const origin = getComputedStyle(card).transformOrigin.split(" ");
    const originX = parseFloat(origin[0]) || width / 2;
    const originY = parseFloat(origin[1]) || height / 2;
    const matrix = new DOMMatrix(getComputedStyle(card).transform);
    const inverse = matrix.inverse();
    if (!inverse) return false;
    const local = inverse.transformPoint(new DOMPoint(
      clientX - (parentBox.left + card.offsetLeft + originX),
      clientY - (parentBox.top + card.offsetTop + originY),
    ));
    const x = local.x + originX;
    const y = local.y + originY;
    return x >= width * DECK_HIT.x0 && x <= width * DECK_HIT.x1
      && y >= height * DECK_HIT.y0 && y <= height * DECK_HIT.y1;
  }) || null;
}

function armDeck() {
  const stage = document.querySelector("[data-deck]");
  if (!stage || stage.dataset.bound) return;
  stage.dataset.bound = "1";
  const deck = stage.querySelector("[data-deck-cards]");
  const hint = stage.querySelector("[data-deck-hint]");
  const cards = [...deck.querySelectorAll(".deck-card:not(.is-taken)")];
  const takenCards = [...deck.querySelectorAll(".deck-card.is-taken")];
  const count = state.reveal.length;
  const multi = count > 1;
  const pickHint = multi ? "포장을 골라 열어보세요" : "한 장을 선택하세요";
  // 셔플 줄 간격: 포장 수에 맞춰 가운데 정렬
  const row = cards.map((_, index) => (index - (cards.length - 1) / 2) * (cards.length > 5 ? 32 : 60));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stops = [];
  let seats = cards.map((_, index) => index);
  const later = (fn, ms) => {
    stops.push(window.setTimeout(fn, ms));
  };
  const clearInline = () => {
    cards.forEach((card) => {
      card.style.removeProperty("--x");
      card.style.removeProperty("--y");
      card.style.zIndex = "";
    });
  };
  const layout = (lifted) => {
    cards.forEach((card, index) => {
      const moving = lifted?.has(index);
      card.style.setProperty("--x", `${row[seats[index]]}px`);
      card.style.setProperty("--y", moving ? "-30px" : "0px");
      card.style.zIndex = moving ? "8" : String(seats[index] + 1);
    });
  };
  const swap = () => {
    let first = Math.floor(Math.random() * cards.length);
    let second = Math.floor(Math.random() * (cards.length - 1));
    if (second >= first) second += 1;
    const seat = seats[first];
    seats[first] = seats[second];
    seats[second] = seat;
    layout(new Set([first, second]));
    cards[first].style.zIndex = "9";
    cards[second].style.zIndex = "7";
    later(() => layout(null), 170);
  };
  const gather = () => {
    cards.forEach((card, index) => {
      card.style.setProperty("--x", `${(index - 2) * 4}px`);
      card.style.setProperty("--y", `${(2 - index) * 3}px`);
      card.style.zIndex = String(index + 1);
    });
  };
  sfxLoad(DECK_FAN_SOUND.src);
  sfxLoad(PACK_SPIN_SOUND.src);
  sfxLoad(DECK_SHUFFLE_SOUND.src);
  sfxLoad(PACK_POP_SOUND.src);
  sfxLoad(CARD_SPIN_SOUND.src);
  const playShuffle = () => {
    stops.forEach((id) => window.clearTimeout(id));
    stops = [];
    deck.classList.remove("is-fan", "is-shuffle", "is-picked");
    stage.classList.remove("is-cover");
    seats = cards.map((_, index) => index);
    clearInline();
    if (hint) hint.textContent = pickHint;
    if (reduced || cards.length < 2) {
      deck.classList.add("is-fan");
      return;
    }
    cards.forEach((card, index) => {
      card.style.setProperty("--x", `${row[index]}px`);
      card.style.setProperty("--y", "0px");
    });
    void deck.offsetWidth;
    deck.classList.add("is-shuffle");
    // 섞기는 2배속(2026-11-24): 자리 바꿈 4번 → 모으기 → 펼치기
    [210, 470, 730, 990].forEach((ms) => later(swap, ms));
    // 화면이 다시 그려져 이 덱이 사라졌으면 소리를 내지 않는다(겹쳐 나는 것 방지)
    DECK_SHUFFLE_SOUND.at.forEach((ms) => later(() => {
      if (stage.isConnected) sfxPlay(DECK_SHUFFLE_SOUND.src, DECK_SHUFFLE_SOUND.volume, DECK_SHUFFLE_SOUND.start);
    }, ms));
    later(gather, 1230);
    later(() => {
      if (stage.isConnected) sfxPlay(DECK_FAN_SOUND.src, DECK_FAN_SOUND.volume);
    }, 1460 - DECK_FAN_SOUND.lead);
    later(() => {
      if (!stage.isConnected) return;
      clearInline();
      deck.classList.remove("is-shuffle");
      deck.classList.add("is-fan");
    }, 1460);
  };
  if (multi && state.revealIndex > 0) {
    // 두 번째 포장부터는 다시 섞지 않고 남은 포장을 바로 펼친다.
    seats = cards.map((_, index) => index);
    deck.classList.add("is-fan");
    sfxPlay(DECK_FAN_SOUND.src, DECK_FAN_SOUND.volume);
  } else {
    playShuffle();
  }
  // 중간 연출(슬라이드 16): 나머지 넉 장이 X자 네 방향으로 퍼지고, 고른 포장이 가운데서 커지며 돈다.
  const corners = [[-104, -176], [104, -176], [-104, 176], [104, 176]];
  const choose = (pick, direct = false) => {
    if (!deck.classList.contains("is-fan") || deck.classList.contains("is-picked")) return;
    deck.classList.add("is-picked");
    pick.classList.add("is-choice");
    if (!Array.isArray(state.deckTaken)) state.deckTaken = [];
    state.deckTaken[state.revealIndex] = Number(pick.dataset.deckPick);
    let seat = 0;
    [...cards, ...takenCards].forEach((card) => {
      if (card === pick) return;
      if (cards.length + takenCards.length > 5) {
        // 원형 배치: 각자 바깥쪽으로 밀려난다
        const fx = parseFloat(card.style.getPropertyValue("--fan-x")) || 0;
        const fy = parseFloat(card.style.getPropertyValue("--fan-y")) || 0;
        card.style.setProperty("--sx", `${Math.round(fx * 2.4)}px`);
        card.style.setProperty("--sy", `${Math.round(fy * 2.4)}px`);
        return;
      }
      const [x, y] = corners[seat % corners.length];
      seat += 1;
      card.style.setProperty("--sx", `${x}px`);
      card.style.setProperty("--sy", `${y}px`);
    });
    if (hint) hint.textContent = "선택 완료";
    if (!reduced) sfxPlay(PACK_SPIN_SOUND.src, PACK_SPIN_SOUND.volume);
    // 고른 포장은 가운데로 올라오며 한 바퀴 돈다(링·플래시 연출은 뺐다).
    later(() => {
      if (!stage.isConnected) return;
      if (direct) showSpread();
      else showPack();
    }, reduced ? 240 : 1100);
  };
  // 바로 오픈하기(5장): 한 장을 고르지 않고 부채꼴 포장 다섯 개가 각자 2-1-2 자리로 간다.
  // 자리에 서면 펼침 화면(cardSpread)이 같은 자리에서 포장을 터뜨리고 카드를 뒤집는다.
  const spreadFromDeck = () => {
    deck.classList.add("is-picked", "is-spread");
    // 이미 연 카드는 2-1-2의 앞자리로, 남은 장수만큼의 포장은 그 뒤 자리로 간다.
    // 10개 원형 배치면 필요한 수만 무작위로 고르고 나머지 포장은 사라진다. 찢기 연출은 거치지 않는다.
    const done = Math.min(state.revealIndex, count);
    const grid = spreadSpots(count);
    takenCards.forEach((card, index) => {
      const spot = grid[Math.min(index, done - 1)] || grid[0];
      card.style.setProperty("--sx", `${spot.x}px`);
      card.style.setProperty("--sy", `${spot.y}px`);
    });
    const need = Math.max(0, Math.min(count - done, grid.length - done));
    const picked = cards.slice().sort(() => Math.random() - 0.5).slice(0, need);
    cards.forEach((card) => {
      const order = picked.indexOf(card);
      if (order < 0) {
        card.classList.add("is-gone");
        return;
      }
      const spot = grid[done + order];
      card.style.setProperty("--sx", `${spot.x}px`);
      card.style.setProperty("--sy", `${spot.y}px`);
    });
    if (hint) hint.textContent = "포장을 열어요";
    later(() => {
      if (stage.isConnected) showSpread();
    }, reduced ? 240 : 650);
  };
  stage.addEventListener("click", (event) => {
    const again = event.target.closest("[data-deck-again]");
    if (again) {
      event.stopPropagation();
      if (!deck.classList.contains("is-fan") || deck.classList.contains("is-picked")) return;
      playShuffle();
      return;
    }
    // 바로 오픈하기: 무작위 한 장을 고른 뒤 찢기 없이 바로 공개한다.
    // 1장이면 결과로, 5장이면 2-1-2 펼침 화면(슬라이드 16)으로 간다.
    const direct = event.target.closest("[data-deck-direct]");
    if (direct) {
      event.stopPropagation();
      if (!deck.classList.contains("is-fan") || deck.classList.contains("is-picked")) return;
      if (multi) {
        spreadFromDeck();
        return;
      }
      choose(cards[Math.floor(Math.random() * cards.length)], true);
      return;
    }
    if (event.target.closest("[data-open-skip]")) return;
    const pick = deckCardAt(deck, event.clientX, event.clientY);
    if (!pick || !deck.classList.contains("is-fan") || deck.classList.contains("is-picked")) return;
    event.stopPropagation();
    choose(pick);
  });
}

// 찢기 없이 공개: 1장은 결과, 여러 장은 2-1-2 펼침 화면.
function showSpread() {
  state.sheet = null;
  // 이미 찢어서 연 카드 수. 펼침 화면에서 그 카드들은 포장 없이 앞면으로 바로 선다.
  state.spreadDone = Math.min(state.revealIndex, state.reveal.length);
  state.revealIndex = 0;
  if (state.reveal.length < 2) {
    finishOpen();
    return;
  }
  state.openPhase = "spread";
  state.openCut = "idle";
  state.screen = "open";
  state.tab = "home";
  render();
}

function cardSpread() {
  const count = state.reveal.length;
  const done = state.spreadDone || 0;
  const grid = spreadSpots(count);
  const cards = state.reveal.slice(0, grid.length).map((card, index) => {
    const spot = grid[index];
    const back = revealBackSrc(card);
    const opened = index < done;
    const backFace = back
      ? `<span class="spread-face back"><img src="${back}" alt="" draggable="false" /></span>`
      : `<span class="spread-face back spread-back-blank"></span>`;
    return `
      <div class="spread-card${opened ? " is-open" : ""}" style="--i:${index};--sx:${spot.x}px;--sy:${spot.y}px">
        ${opened ? "" : `<img class="spread-pack" src="${DECK_PACK}" alt="" draggable="false" />`}
        <div class="spread-spin">
          ${backFace}
          <span class="spread-face front"><img class="guard" data-protect="${photo(card.front)}" data-mark="${esc(card.id || "TOMATOK")}" alt="" draggable="false" /><span class="prism" aria-hidden="true"></span></span>
        </div>
        <small>${esc(isRare(product(state.productId)) ? card.member || "" : card.no)}</small>
      </div>`;
  }).join("");
  return `
    ${openBar(`${count}장 뽑기`)}
    <div class="spread-stage" data-spread>
      <p class="deck-hint">뽑은 카드 ${count}장</p>
      <div class="spread">${cards}</div>
      <button class="primary open-ok spread-ok" type="button" data-open-ok>OK</button>
    </div>
  `;
}

function armSpread() {
  const stage = document.querySelector("[data-spread]");
  if (!stage || stage.dataset.bound) return;
  stage.dataset.bound = "1";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    stage.classList.add("is-done");
    return;
  }
  // 2-1-2 자리의 포장이 터져 사라지고(0.5초) 뒷면이 남은 뒤 다섯 장이 한꺼번에 앞면으로 뒤집힌다
  requestAnimationFrame(() => stage.classList.add("is-live"));
  sfxLoad(CARD_SPIN_SOUND.src);
  window.setTimeout(() => {
    if (stage.isConnected && stage.querySelector(".spread-pack")) sfxPlay(PACK_POP_SOUND.src, PACK_POP_SOUND.volume, 0, PACK_POP_SOUND.rate);
  }, PACK_POP_SOUND.spreadAt);
  window.setTimeout(() => {
    if (stage.isConnected) sfxPlay(CARD_SPIN_SOUND.src, CARD_SPIN_SOUND.volume);
  }, SPREAD_POP_AT + SPREAD_FLIP_AT);
  window.setTimeout(() => {
    if (stage.isConnected) stage.classList.add("is-done");
  }, SPREAD_POP_AT + SPREAD_FLIP_AT + 700 + 400);
}

function showPack() {
  const go = () => {
    state.sheet = null;
    state.openPhase = "pack";
    state.openCut = "idle";
    state.screen = "open";
    state.tab = "home";
    render();
  };
  const pack = new Image();
  pack.src = new URL(OPEN_BASE, document.baseURI).href;
  if (pack.complete && pack.naturalWidth) {
    go();
    return;
  }
  const ready = typeof pack.decode === "function" ? pack.decode() : new Promise((resolve, reject) => {
    pack.onload = resolve;
    pack.onerror = reject;
  });
  ready.then(go, go);
}

const blurCache = new Map();
const protectCache = new Map();

function scheduleIdle(fn) {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(fn, { timeout: 400 });
    return;
  }
  window.setTimeout(fn, 0);
}

function blurFronts() {
  const jobs = [...document.querySelectorAll("[data-front]")];
  if (!jobs.length) return;
  let index = 0;
  const step = () => {
    const end = Math.min(index + 2, jobs.length);
    for (; index < end; index += 1) {
      const img = jobs[index];
      if (!img.isConnected) continue;
      const sourceUrl = img.dataset.front;
      if (!sourceUrl) continue;
      img.removeAttribute("data-front");
      const cached = blurCache.get(sourceUrl);
      if (cached) {
        img.src = cached;
        continue;
      }
      const source = new Image();
      source.decoding = "async";
      source.onload = () => {
        if (!img.isConnected) return;
        const width = 180;
        const height = Math.round((width * 85) / 55);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        const pad = 16;
        ctx.filter = "blur(8px)";
        ctx.drawImage(source, -pad, -pad, width + pad * 2, height + pad * 2);
        ctx.filter = "none";
        ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
        ctx.fillRect(0, 0, width, height);
        const data = canvas.toDataURL("image/jpeg", 0.78);
        blurCache.set(sourceUrl, data);
        img.src = data;
      };
      source.src = sourceUrl;
    }
    if (index < jobs.length) scheduleIdle(step);
  };
  scheduleIdle(step);
}

function protectFronts() {
  const jobs = [...document.querySelectorAll("[data-protect]")];
  if (!jobs.length) return;
  let index = 0;
  const step = () => {
    const end = Math.min(index + 2, jobs.length);
    for (; index < end; index += 1) {
      const img = jobs[index];
      if (!img.isConnected) continue;
      const sourceUrl = img.dataset.protect;
      const mark = img.dataset.mark || "TOMATOK";
      if (!sourceUrl) continue;
      img.removeAttribute("data-protect");
      // 목록 썸네일은 작게, 상세·개봉만 더 선명하게
      const wide = img.classList.contains("reveal-face")
        || img.classList.contains("fly-face")
        || img.classList.contains("spread-face")
        || img.closest(".owned-detail, .reveal-flip, .fly-card, .spread-card");
      // 확대 보기(zoom-face)는 줄이지 않고 올라간 파일 크기 그대로 그린다
      const zoom = img.classList.contains("zoom-face");
      const wantWidth = zoom ? 0 : wide ? 420 : 240;
      const key = `${sourceUrl}|${mark}|${wantWidth}`;
      const cached = protectCache.get(key);
      if (cached) {
        img.src = cached;
        continue;
      }
      const source = new Image();
      source.decoding = "async";
      source.onload = () => {
        if (!img.isConnected) return;
        const width = wantWidth || Math.min(1400, source.naturalWidth || 420);
        const height = Math.max(1, Math.round(width * (source.naturalHeight / source.naturalWidth)));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(source, 0, 0, width, height);
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-0.45);
        ctx.textAlign = "center";
        const big = Math.max(14, Math.round(width * 0.052));
        const small = Math.max(10, Math.round(width * 0.03));
        ctx.font = `600 ${big}px sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.34)";
        const gapY = Math.round(width * 0.22);
        const gapX = Math.round(width * 0.4);
        for (let y = -height; y <= height; y += gapY) {
          for (let x = -width; x <= width; x += gapX) {
            ctx.fillText("TOMATOK", x, y);
            ctx.font = `500 ${small}px sans-serif`;
            ctx.fillText(mark, x, y + Math.round(big * 0.85));
            ctx.font = `600 ${big}px sans-serif`;
          }
        }
        ctx.restore();
        const data = canvas.toDataURL("image/jpeg", zoom ? 0.9 : 0.78);
        protectCache.set(key, data);
        // 확대 창에서 그리는 사이 다른 면으로 넘겼으면 덮어쓰지 않는다
        if (zoom && img.dataset.zoomSrc !== sourceUrl) return;
        img.src = data;
      };
      source.src = sourceUrl;
    }
    if (index < jobs.length) scheduleIdle(step);
  };
  scheduleIdle(step);
}

function armOpenMedia(stage) {
  if (!stage) return;
  // 작은 불꽃 영상만 미리 받고, 2.7MB splash는 터질 때 받는다.
  const fire = stage.querySelector("[data-fireworks][data-src]");
  if (fire && !fire.getAttribute("src")) {
    fire.preload = "metadata";
    fire.src = fire.dataset.src;
  }
}

function ensureVideoSrc(video) {
  if (!video) return false;
  if (!video.getAttribute("src") && video.dataset.src) {
    video.preload = "auto";
    video.src = video.dataset.src;
  }
  return Boolean(video.getAttribute("src"));
}

function shieldFronts(hidden) {
  document.querySelectorAll(".guard").forEach((img) => {
    img.style.visibility = hidden ? "hidden" : "";
  });
}

// 카드 확대 보기: 보유 카드 상세와 뽑기 결과에서 카드를 누르면 화면 가득 띄운다.
// 두 손가락으로 벌려 확대, 끌어서 이동, 두 번 누르면 확대/원래대로. 앞면은 워터마크를 입힌 채 올라간 파일 크기 그대로 그린다.
const ZOOM_MAX = 4;
const ZOOM_TAP = 2.5; // 두 번 눌렀을 때 배율

function openCardZoom({ front, mark, back, face }) {
  if (!front || app.querySelector(".zoom-view")) return;
  const view = document.createElement("div");
  view.className = "zoom-view";
  view.setAttribute("role", "dialog");
  view.setAttribute("aria-label", "카드 확대 보기");
  view.innerHTML = `
    <div class="zoom-pan" data-zoom-pan><img class="zoom-face guard" alt="" draggable="false" /></div>
    <button type="button" class="zoom-close" data-zoom-close aria-label="닫기">✕</button>
    <div class="zoom-foot">
      <p class="zoom-tip">두 손가락으로 벌리거나 두 번 눌러 확대</p>
      ${back ? `<button type="button" class="zoom-turn" data-zoom-turn></button>` : ""}
    </div>`;
  const pan = view.querySelector("[data-zoom-pan]");
  const img = view.querySelector(".zoom-face");
  const turn = view.querySelector("[data-zoom-turn]");
  const life = new AbortController();
  let side = face === "back" && back ? "back" : "front";
  let scale = 1;
  let x = 0;
  let y = 0;
  const limit = (value, low, high) => Math.max(low, Math.min(high, value));
  const apply = () => {
    const overX = Math.max(0, (img.offsetWidth * scale - pan.clientWidth) / 2);
    const overY = Math.max(0, (img.offsetHeight * scale - pan.clientHeight) / 2);
    x = limit(x, -overX, overX);
    y = limit(y, -overY, overY);
    img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    view.classList.toggle("is-zoomed", scale > 1.01);
  };
  // 화면의 한 점(point)을 붙잡은 채로 배율을 바꾼다
  const zoomTo = (next, point) => {
    const box = pan.getBoundingClientRect();
    const cx = point.x - (box.left + box.width / 2);
    const cy = point.y - (box.top + box.height / 2);
    const to = limit(next, 1, ZOOM_MAX);
    x = cx - (cx - x) * (to / scale);
    y = cy - (cy - y) * (to / scale);
    scale = to;
    if (scale <= 1.01) {
      x = 0;
      y = 0;
    }
    apply();
  };
  const show = () => {
    scale = 1;
    x = 0;
    y = 0;
    apply();
    if (side === "back") {
      img.dataset.zoomSrc = back;
      img.removeAttribute("data-protect");
      img.src = back;
    } else {
      img.dataset.zoomSrc = front;
      img.removeAttribute("src");
      img.dataset.protect = front;
      img.dataset.mark = mark || "TOMATOK";
      protectFronts();
    }
    if (turn) turn.textContent = side === "back" ? "앞면 보기" : "뒷면 보기";
  };
  const close = () => {
    life.abort();
    view.remove();
  };
  const onCard = (event) => {
    const box = img.getBoundingClientRect();
    return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  };
  const points = new Map();
  let grip = null;
  let moved = false;
  let lastTap = 0;
  const hold = () => {
    const list = [...points.values()];
    if (list.length >= 2) {
      const [a, b] = list;
      grip = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        scale,
        x,
        y,
      };
    } else if (list.length === 1) {
      grip = { px: list[0].x, py: list[0].y, x, y };
    } else {
      grip = null;
    }
  };
  pan.addEventListener("pointerdown", (event) => {
    try { pan.setPointerCapture(event.pointerId); } catch (error) { /* 합성 이벤트 */ }
    if (!points.size) moved = false;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size > 1) moved = true;
    hold();
  });
  pan.addEventListener("pointermove", (event) => {
    if (!points.has(event.pointerId) || !grip) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = [...points.values()];
    if (list.length >= 2 && grip.dist) {
      const [a, b] = list;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const box = pan.getBoundingClientRect();
      const to = limit(grip.scale * (Math.hypot(a.x - b.x, a.y - b.y) / grip.dist), 1, ZOOM_MAX);
      const fromX = grip.mid.x - (box.left + box.width / 2);
      const fromY = grip.mid.y - (box.top + box.height / 2);
      x = mid.x - (box.left + box.width / 2) - (fromX - grip.x) * (to / grip.scale);
      y = mid.y - (box.top + box.height / 2) - (fromY - grip.y) * (to / grip.scale);
      scale = to;
      apply();
      return;
    }
    const dx = event.clientX - grip.px;
    const dy = event.clientY - grip.py;
    if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
    if (scale <= 1.01) return;
    x = grip.x + dx;
    y = grip.y + dy;
    apply();
  });
  const lift = (event) => {
    if (!points.has(event.pointerId)) return;
    points.delete(event.pointerId);
    hold();
    if (points.size) return;
    if (scale <= 1.01) zoomTo(1, { x: event.clientX, y: event.clientY });
    if (moved || event.type === "pointercancel") return;
    if (!onCard(event)) return;
    const now = performance.now();
    if (now - lastTap < 320) {
      lastTap = 0;
      img.classList.add("is-ease");
      zoomTo(scale > 1.01 ? 1 : ZOOM_TAP, { x: event.clientX, y: event.clientY });
      window.setTimeout(() => img.classList.remove("is-ease"), 220);
      return;
    }
    lastTap = now;
  };
  pan.addEventListener("pointerup", lift);
  pan.addEventListener("pointercancel", lift);
  pan.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoomTo(scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15), { x: event.clientX, y: event.clientY });
  }, { passive: false });
  view.addEventListener("click", (event) => {
    event.stopPropagation(); // 확대 창 안의 클릭이 아래 화면으로 새지 않게
    if (event.target.closest("[data-zoom-close]")) close();
    else if (event.target.closest("[data-zoom-turn]")) {
      side = side === "back" ? "front" : "back";
      show();
    } else if (!moved && scale <= 1.01 && !onCard(event)) {
      close(); // 확대하지 않은 상태에서 카드 바깥을 누르면 닫는다
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  }, { signal: life.signal });
  app.appendChild(view);
  show();
}

app.addEventListener("click", (event) => {
  const figure = event.target.closest(".owned-faces figure");
  if (figure && state.screen === "card") {
    const card = ownedCard();
    if (!card) return;
    openCardZoom({
      front: photo(card.front),
      mark: card.id,
      back: ownedBackSrc(card),
      face: figure.previousElementSibling ? "back" : "front",
    });
    return;
  }
  const slide = event.target.closest(".result-slide .reveal-flip");
  if (slide) {
    const card = state.reveal[Number(slide.closest("[data-result-slide]").dataset.resultSlide)];
    if (!card?.front) return;
    openCardZoom({ front: photo(card.front), mark: card.id || "TOMATOK", back: revealBackSrc(card) });
  }
});

function loadPostcode(done) {
  if (window.daum && window.daum.Postcode) {
    done();
    return;
  }
  const existing = document.querySelector("script[data-daum-postcode]");
  if (existing) {
    existing.addEventListener("load", done, { once: true });
    return;
  }
  const script = document.createElement("script");
  script.src = "https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
  script.dataset.daumPostcode = "1";
  script.onload = done;
  script.onerror = () => {
    state.postcodeError = true;
    const box = document.querySelector("#postcode-box");
    if (box) box.insertAdjacentHTML("afterend", `<p class="notice">우편번호 검색을 불러오지 못했어요.</p>`);
  };
  document.head.appendChild(script);
}

function mountPostcode() {
  const box = document.querySelector("#postcode-box");
  if (!box || !state.postcodeOpen) return;
  loadPostcode(() => {
    if (!state.postcodeOpen || !window.daum || !window.daum.Postcode) return;
    const current = document.querySelector("#postcode-box");
    if (!current) return;
    current.innerHTML = "";
    new window.daum.Postcode({
      oncomplete(data) {
        state.postcode = data.zonecode;
        state.address = data.roadAddress || data.autoRoadAddress || data.jibunAddress;
        state.postcodeOpen = false;
        render();
      },
      width: "100%",
      height: "100%",
    }).embed(current);
  });
}

function playFireworks(stage) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const video = stage.querySelector("[data-fireworks]");
  if (!video || stage.dataset.fire) return;
  if (!ensureVideoSrc(video)) return;
  stage.dataset.fire = "1";
  stage.classList.add("is-fire");
  video.loop = true;
  video.muted = true;
  const started = video.play();
  if (started && typeof started.catch === "function") started.catch(() => {});
}

function finishOpen() {
  state.openCut = "completed";
  state.openPhase = "card";
  state.screen = "result";
  render();
}

function playBurst(stage, done) {
  const video = stage.querySelector("[data-open-burst]");
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    video?.pause();
    done();
  };
  if (!video || !stage.isConnected) {
    window.setTimeout(finish, 1000);
    return;
  }
  if (!ensureVideoSrc(video)) {
    window.setTimeout(finish, 1000);
    return;
  }
  video.playbackRate = 2;
  video.classList.add("is-on");
  const trimEnd = () => {
    if (settled || !stage.isConnected) return;
    if (video.currentTime >= 4) {
      finish();
      return;
    }
    requestAnimationFrame(trimEnd);
  };
  video.addEventListener("ended", finish, { once: true });
  video.addEventListener("error", () => window.setTimeout(finish, 1000), { once: true });
  window.setTimeout(finish, 5000);
  const started = video.play();
  const arm = () => {
    video.playbackRate = 2;
    requestAnimationFrame(trimEnd);
  };
  if (started && typeof started.then === "function") started.then(arm).catch(() => window.setTimeout(finish, 1000));
  else arm();
}

function crackSparks(stage, burst) {
  const stack = stage.querySelector(".open-stack");
  if (!stack) return;
  const seams = [
    (t) => [0.514, 0.24 + t * 0.66],
    (t) => [0.16 + t * 0.7, 0.24],
    (t) => [0.1 + t * 0.82, 0.62],
  ];
  const count = burst ? 14 : 8;
  for (let index = 0; index < count; index += 1) {
    const [x, y] = seams[index % seams.length](Math.random());
    const spark = document.createElement("i");
    const angle = burst ? Math.random() * 360 : (Math.random() < 0.5 ? -1 : 1) * (68 + Math.random() * 36);
    spark.className = "tear-spark is-hot";
    spark.style.left = `${x * 100}%`;
    spark.style.top = `${y * 100}%`;
    spark.style.setProperty("--rot", `${angle}deg`);
    spark.style.setProperty("--dist", burst ? `${48 + Math.random() * 120}px` : `${5 + Math.random() * 14}px`);
    spark.style.setProperty("--len", `${8 + Math.random() * 14}px`);
    spark.style.animationDuration = burst ? `${0.16 + Math.random() * 0.18}s` : `${0.07 + Math.random() * 0.08}s`;
    spark.addEventListener("animationend", () => spark.remove(), { once: true });
    stack.appendChild(spark);
  }
}

function rumblePieces(stage) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let ticks = 0;
  const timer = window.setInterval(() => {
    if (!stage.isConnected) {
      window.clearInterval(timer);
      return;
    }
    crackSparks(stage, false);
    ticks += 1;
    if (ticks < 11) return;
    window.clearInterval(timer);
    crackSparks(stage, true);
    window.setTimeout(() => {
      if (stage.isConnected) crackSparks(stage, true);
    }, 80);
  }, 50);
}

function armFloatCard(fly) {
  if (!fly || fly.dataset.float) return;
  fly.dataset.float = "1";
  let originX = 0;
  let originYaw = 22;
  let span = 196;
  let lastShine = 22;
  const shine = () => {
    const prism = fly.querySelector(".prism");
    if (!prism) return;
    prism.classList.remove("is-shine");
    void prism.offsetWidth;
    prism.classList.add("is-shine");
  };
  const turn = (clientX) => {
    const yaw = originYaw + ((clientX - originX) / span) * 360;
    fly.style.setProperty("--spin-y", `${yaw}deg`);
    if (Math.abs(yaw - lastShine) > 40) {
      shine();
      lastShine = yaw;
    }
  };
  fly.addEventListener("pointerdown", (event) => {
    if (!fly.classList.contains("is-front")) return;
    try { fly.setPointerCapture(event.pointerId); } catch (error) { /* 합성 이벤트 */ }
    const current = parseFloat(fly.style.getPropertyValue("--spin-y"));
    originYaw = Number.isFinite(current) ? current : 22;
    originX = event.clientX;
    span = fly.getBoundingClientRect().width || fly.offsetWidth || 196;
    fly.classList.add("is-float", "is-nudge", "is-spun");
    lastShine = originYaw;
    shine();
  });
  fly.addEventListener("pointermove", (event) => {
    if (!fly.classList.contains("is-nudge")) return;
    turn(event.clientX);
  });
  const release = () => fly.classList.remove("is-nudge");
  fly.addEventListener("pointerup", release);
  fly.addEventListener("pointercancel", release);
}

function launchCard(stage) {
  const stack = stage.querySelector(".open-stack");
  const fly = stage.querySelector(".fly-card");
  stack?.classList.add(TEAR_METHOD === 1 ? "is-shell" : "is-scatter");
  if (TEAR_METHOD !== 1) {
    stage.dataset.sparkStop = "1";
    stage.querySelectorAll(".tear-spark").forEach((spark) => spark.remove());
    rumblePieces(stage);
  }
  const scatter = Boolean(stack?.classList.contains("is-scatter"));
  if (scatter && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.setTimeout(() => {
      if (stage.isConnected) sfxPlay(PACK_POP_SOUND.src, PACK_POP_SOUND.volume, 0, PACK_POP_SOUND.rate);
    }, PACK_POP_SOUND.at);
  }
  let started = false;
  const beginVideo = () => {
    if (started) return;
    started = true;
    playBurst(stage, () => {
      if (!stage.isConnected) return;
      finishOpen();
    });
  };
  if (scatter) playFireworks(stage);
  else {
    window.setTimeout(() => {
      if (!started && stage.isConnected) beginVideo();
    }, 4200);
  }
  if (!fly || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    fly?.classList.add("is-front");
    if (scatter) {
      stage.classList.add("is-ready");
      if (fly) armFloatCard(fly);
    } else {
      window.setTimeout(() => {
        if (!stage.isConnected) return;
        finishOpen();
      }, 1000);
    }
    return;
  }
  fly.addEventListener("animationend", (event) => {
    if (event.animationName === "card-hang") fly.classList.add("is-float");
    if (event.animationName !== "card-rise" && event.animationName !== "card-from-pack") return;
    fly.classList.remove("is-rise");
    fly.classList.add("is-front");
    if (scatter) cardPop();
    (scatter ? CARD_SPIN_SOUND.hang : [[550, CARD_SPIN_SOUND.volume]]).forEach(([ms, volume]) => {
      window.setTimeout(() => {
        if (stage.isConnected) sfxPlay(CARD_SPIN_SOUND.src, volume);
      }, ms + (scatter ? CARD_SPIN_SOUND.after : 0));
    });
    if (scatter) {
      armFloatCard(fly);
      stage.classList.add("is-ready");
    }
    else {
      window.setTimeout(() => {
        if (stage.isConnected) beginVideo();
      }, 1000);
    }
  });
  if (stack?.classList.contains("is-scatter")) {
    const stageBox = stage.getBoundingClientRect();
    const stackBox = stack.getBoundingClientRect();
    const cardH = fly.offsetHeight;
    const top = stackBox.top - stageBox.top + stackBox.height / 2 - cardH / 2;
    fly.style.setProperty("--back-top", `${top}px`);
  }
  fly.classList.add("is-rise");
}

function runOpenCut(stage, startFrame) {
  const last = stage.querySelectorAll(".open-over").length;
  const from = Math.max(0, Math.min(last, startFrame));
  if (from >= last) {
    keepTearSparks(stage);
    launchCard(stage);
    return;
  }
  const started = performance.now();
  let shown = from;
  keepTearSparks(stage);
  const frame = (now) => {
    if (!stage.isConnected) return;
    const cut = openEase(now - started, OPEN_CUT.cut[0], OPEN_CUT.cut[1]);
    const next = from + Math.round((last - from) * cut);
    showOpenFrame(stage, next);
    if (next > shown) {
      tearSparks(stage, next);
      shown = next;
    }
    if (cut < 1) {
      requestAnimationFrame(frame);
      return;
    }
    launchCard(stage);
  };
  requestAnimationFrame(frame);
}

const PACK_FACE = { left: 77 / 659, top: 63 / 1024, right: 579 / 659, bottom: 992 / 1024 };
const PACK_REACH = 0.5;
const TEAR_EDGE = 0.05;

function packBox(stage) {
  const stack = stage.querySelector(".open-stack");
  if (!stack) return null;
  const box = stack.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  return box;
}

function inPack(box, clientX, clientY, reach) {
  const x = (clientX - box.left) / box.width;
  const y = (clientY - box.top) / box.height;
  const padX = (PACK_FACE.right - PACK_FACE.left) * reach;
  const padY = (PACK_FACE.bottom - PACK_FACE.top) * reach;
  return x >= PACK_FACE.left - padX && x <= PACK_FACE.right + padX
    && y >= PACK_FACE.top - padY && y <= PACK_FACE.bottom + padY;
}

function tearBand() {
  const span = PACK_FACE.bottom - PACK_FACE.top;
  return {
    top: PACK_FACE.top + span * TEAR_EDGE,
    bottom: PACK_FACE.bottom - span * TEAR_EDGE,
  };
}

function inTearBand(box, clientY) {
  const y = (clientY - box.top) / box.height;
  const band = tearBand();
  return y >= band.top && y <= band.bottom;
}

function tearFromEdge(box, clientX, clientY, vertical) {
  const reach = 0.28;
  if (vertical) {
    const band = tearBand();
    const y = (clientY - box.top) / box.height;
    const edge = (band.bottom - band.top) * reach;
    return y <= band.top + edge || y >= band.bottom - edge;
  }
  const x = (clientX - box.left) / box.width;
  const face = PACK_FACE.right - PACK_FACE.left;
  const edge = face * reach;
  return x <= PACK_FACE.left + edge || x >= PACK_FACE.right - edge;
}

// 대각선 판정: 가로·세로 축에서 22.5° 넘게 벗어난 드래그
const TEAR_DIAG_MIN = 22.5;
function tearIsDiagonal(angle) {
  const off = Math.abs(angle) % 90;
  return Math.min(off, 90 - off) >= TEAR_DIAG_MIN;
}

// 손끝(origin)에서 각도 방향으로 포장 앞면 경계까지의 거리(px). 띠가 포장 밖으로 자라지 않게 한다.
function tearRayLimit(box, originX, originY, angle) {
  const rad = (angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  let limit = Infinity;
  if (Math.abs(ux) > 1e-6) {
    const edge = ux > 0 ? box.width * PACK_FACE.right : box.width * PACK_FACE.left;
    limit = Math.min(limit, (edge - originX) / ux);
  }
  if (Math.abs(uy) > 1e-6) {
    const edge = uy > 0 ? box.height * PACK_FACE.bottom : box.height * PACK_FACE.top;
    limit = Math.min(limit, (edge - originY) / uy);
  }
  return Number.isFinite(limit) ? Math.max(0, limit) : 0;
}

function placeTear(stage, clientX, clientY) {
  const stack = stage.querySelector(".open-stack");
  if (!stack) return;
  const box = stack.getBoundingClientRect();
  const anchor = 85 / 259;
  const band = tearBand();
  const mid = stage.classList.contains("is-mid");
  if (stage.classList.contains("is-diag")) {
    // 띠 길이는 가로 찢기와 같게(box.width) 두어 질감 배율을 맞추고, 길이는 --tear-span으로만 드러낸다.
    const angle = Number(stage.dataset.tearAngle) || 0;
    const originX = Math.max(box.width * PACK_FACE.left, Math.min(box.width * PACK_FACE.right, clientX - box.left));
    const originY = Math.max(box.height * band.top, Math.min(box.height * band.bottom, clientY - box.top));
    const thick = box.width * (259 / 985);
    stack.style.setProperty("--tear-origin-x", `${originX}px`);
    stack.style.setProperty("--tear-origin-y", `${originY}px`);
    stack.style.setProperty("--tear-top", `${originY - anchor * thick}px`);
    stack.style.setProperty("--tear-long", `${box.width}px`);
    stack.style.setProperty("--tear-thick", `${thick}px`);
    stack.style.setProperty("--tear-angle", `${angle}deg`);
    // 왼쪽으로 찢을 때는 띠를 세로로 뒤집어 질감의 위쪽이 계속 위를 보게 한다(가로의 scaleX(-1)에 해당)
    stack.style.setProperty("--tear-flip", Math.abs(angle) > 90 ? "-1" : "1");
    stack.style.setProperty("--tear-span", "0px");
    stage.dataset.tearY = String(originY / box.height);
    return;
  }
  if (stage.classList.contains("is-vert")) {
    const span = PACK_FACE.right - PACK_FACE.left;
    const minX = box.width * (PACK_FACE.left + span * TEAR_EDGE);
    const maxX = box.width * (PACK_FACE.right - span * TEAR_EDGE);
    const x = Math.max(minX, Math.min(maxX, clientX - box.left));
    const long = box.height;
    const thick = long * (259 / 985);
    stack.style.setProperty("--tear-left", `${x}px`);
    stack.style.setProperty("--tear-long", `${long}px`);
    stack.style.setProperty("--tear-thick", `${thick}px`);
    if (!mid) {
      const top = stage.classList.contains("is-up") ? box.height - anchor * thick : -anchor * thick;
      stack.style.setProperty("--tear-top", `${top}px`);
      stage.dataset.tearY = String((clientY - box.top) / box.height);
      return;
    }
    const minY = box.height * band.top;
    const maxY = box.height * band.bottom;
    const originY = Math.max(minY, Math.min(maxY, clientY - box.top));
    stack.style.setProperty("--tear-top", `${originY - anchor * thick}px`);
    stack.style.setProperty("--tear-origin-y", `${originY}px`);
    stack.style.setProperty("--tear-span", "0px");
    stage.dataset.tearY = String(originY / box.height);
    return;
  }
  const stripH = box.width * (259 / 985);
  const minY = box.height * band.top;
  const maxY = box.height * band.bottom;
  const local = Math.max(minY, Math.min(maxY, clientY - box.top));
  stack.style.setProperty("--tear-top", `${local - stripH * anchor}px`);
  stage.dataset.tearY = String(local / box.height);
  if (!mid) return;
  const originX = Math.max(box.width * PACK_FACE.left, Math.min(box.width * PACK_FACE.right, clientX - box.left));
  stack.style.setProperty("--tear-origin-x", `${originX}px`);
  stack.style.setProperty("--tear-span", "0px");
}

function growTear(stage, clientX, clientY) {
  const stack = stage.querySelector(".open-stack");
  if (!stack) return;
  const box = stack.getBoundingClientRect();
  if (!box.width || !box.height) return;
  let span = parseFloat(stack.style.getPropertyValue("--tear-span")) || 0;
  if (stage.classList.contains("is-diag")) {
    const originX = parseFloat(stack.style.getPropertyValue("--tear-origin-x")) || 0;
    const originY = parseFloat(stack.style.getPropertyValue("--tear-origin-y")) || 0;
    const angle = Number(stage.dataset.tearAngle) || 0;
    const rad = (angle * Math.PI) / 180;
    const travel = (clientX - box.left - originX) * Math.cos(rad) + (clientY - box.top - originY) * Math.sin(rad);
    const limit = tearRayLimit(box, originX, originY, angle);
    span = Math.max(span, Math.min(limit, Math.max(0, travel)));
    stack.style.setProperty("--tear-span", `${span}px`);
    return;
  }
  if (stage.classList.contains("is-vert")) {
    const originY = parseFloat(stack.style.getPropertyValue("--tear-origin-y")) || 0;
    const y = clientY - box.top;
    const up = stage.classList.contains("is-up");
    const band = tearBand();
    const travel = up ? originY - y : y - originY;
    const limit = up ? originY - box.height * band.top : box.height * band.bottom - originY;
    span = Math.max(span, Math.min(Math.max(0, limit), Math.max(0, travel)));
  } else {
    const originX = parseFloat(stack.style.getPropertyValue("--tear-origin-x")) || 0;
    const x = clientX - box.left;
    const faceMin = box.width * PACK_FACE.left;
    const faceMax = box.width * PACK_FACE.right;
    const rtl = stage.classList.contains("is-rtl");
    const travel = rtl ? originX - x : x - originX;
    const limit = rtl ? originX - faceMin : faceMax - originX;
    span = Math.max(span, Math.min(Math.max(0, limit), Math.max(0, travel)));
  }
  stack.style.setProperty("--tear-span", `${span}px`);
}

let openCutListen = null;

function armOpenCut() {
  const stage = document.querySelector("[data-open-stage]");
  if (!stage || stage.dataset.bound) return;
  stage.dataset.bound = "1";
  armOpenMedia(stage);
  tearSoundLoad();
  sfxLoad(CARD_SPIN_SOUND.src);
  sfxLoad(PACK_POP_SOUND.src);
  sfxLoad(CARD_POP_SOUND.src);
  openCutListen?.abort();
  openCutListen = new AbortController();
  const signal = openCutListen.signal;
  let startX = 0;
  let startY = 0;
  let tracking = false;
  let pending = false;
  const beginTear = (event, box) => {
    pending = false;
    tracking = true;
    tearSoundReset();
    startX = event.clientX;
    startY = event.clientY;
    if (TEAR_METHOD === 2) {
      stage.classList.remove("is-rtl", "is-vert", "is-up", "is-mid", "is-diag");
      delete stage.dataset.tearAxis;
      placeTear(stage, event.clientX, event.clientY);
    } else {
      stage.classList.toggle("is-rtl", event.clientX >= box.left + box.width / 2);
      delete stage.dataset.tearY;
    }
    const origin = packBox(stage);
    if (origin) {
      stage.dataset.fingerX = String((event.clientX - origin.left) / origin.width);
      stage.dataset.fingerY = String((event.clientY - origin.top) / origin.height);
    }
    stage.classList.add("is-touching");
    keepTearSparks(stage);
  };
  const listen = (type, handler) => document.addEventListener(type, handler, { signal });
  listen("pointerdown", (event) => {
    if (!stage.isConnected || state.openCut !== "idle") return;
    // 헤더(←)처럼 무대 밖에서 시작한 터치는 잡지 않는다. 포인터를 잡으면 버튼 클릭이 사라진다.
    if (!stage.contains(event.target)) return;
    const box = packBox(stage);
    if (!box) return;
    if (TEAR_METHOD === 1) {
      beginTear(event, box);
      return;
    }
    try { stage.setPointerCapture(event.pointerId); } catch (error) { /* 합성 이벤트 */ }
    if (inPack(box, event.clientX, event.clientY, PACK_REACH) && inTearBand(box, event.clientY)) {
      beginTear(event, box);
      return;
    }
    pending = true;
  });
  listen("pointermove", (event) => {
    if (pending && !tracking && state.openCut === "idle") {
      const box = packBox(stage);
      if (box && inPack(box, event.clientX, event.clientY, 0) && inTearBand(box, event.clientY)) beginTear(event, box);
    }
    if (!tracking || state.openCut !== "idle") return;
    const box = packBox(stage);
    if (box) {
      stage.dataset.fingerX = String((event.clientX - box.left) / box.width);
      stage.dataset.fingerY = String((event.clientY - box.top) / box.height);
    }
    if (TEAR_METHOD === 2) {
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!stage.dataset.tearAxis && dragSpan(dx, dy) >= 10) {
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const diagonal = tearIsDiagonal(angle);
        const vertical = !diagonal && Math.abs(dy) > Math.abs(dx);
        const fromEdge = !diagonal && box ? tearFromEdge(box, startX, startY, vertical) : false;
        stage.dataset.tearAxis = diagonal ? "d" : vertical ? "v" : "h";
        stage.dataset.tearAngle = String(angle);
        stage.classList.toggle("is-diag", diagonal);
        stage.classList.toggle("is-vert", vertical);
        stage.classList.toggle("is-up", vertical && dy < 0);
        // 대각선은 항상 손끝에서 시작해 드래그 방향으로 자란다
        stage.classList.toggle("is-mid", diagonal || !fromEdge);
        stage.classList.toggle("is-rtl", !diagonal && !vertical && (fromEdge ? startX >= box.left + box.width / 2 : dx < 0));
        placeTear(stage, startX, startY);
      }
      if (stage.dataset.tearAxis && stage.classList.contains("is-mid")) growTear(stage, event.clientX, event.clientY);
    }
    const frame = TEAR_METHOD === 2 && !stage.dataset.tearAxis
      ? 0
      : dragFrame(stage, dragSpan(event.clientX - startX, event.clientY - startY));
    showOpenFrame(stage, frame);
    if (frame > 0) {
      const width = stage.querySelector(".open-stack")?.getBoundingClientRect().width || 1;
      tearSoundDrag(dragSpan(event.clientX - startX, event.clientY - startY) / width);
    }
  });
  listen("pointerup", (event) => {
    if (pending && !tracking) pending = false;
    if (!tracking || state.openCut !== "idle") return;
    tracking = false;
    stage.classList.remove("is-touching");
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const span = dragSpan(dx, dy);
    if (span < OPEN_CUT.minDistance) {
      tearSoundReset();
      showOpenFrame(stage, 0);
      stage.classList.remove("is-rtl", "is-vert", "is-up", "is-mid", "is-diag");
      delete stage.dataset.tearAxis;
      stage.querySelectorAll(".tear-spark").forEach((spark) => spark.remove());
      return;
    }
    const shown = dragFrame(stage, span);
    state.openCut = "cutting";
    stage.classList.add("is-opening");
    openHaptic("light");
    tearSoundEnd(shown >= stage.querySelectorAll(".open-over").length);
    runOpenCut(stage, shown);
  });
  listen("pointercancel", () => {
    pending = false;
    tracking = false;
    tearSoundReset();
    stage.classList.remove("is-touching");
    if (state.openCut === "idle") {
      showOpenFrame(stage, 0);
      stage.classList.remove("is-rtl", "is-vert", "is-up", "is-mid", "is-diag");
      delete stage.dataset.tearAxis;
    }
  });
}

function guideSection(title, item, key) {
  const lines = linesOf(item.guides?.[key], GUIDES[key]);
  return `
        <details class="guide">
          <summary>${title}<span class="guide-icon" aria-hidden="true"><span class="plus">${icon("plus")}</span><span class="minus">${icon("minus")}</span></span></summary>
          <ul>${lines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
        </details>`;
}

function midBanners() {
  const mid = liveBanners("mid");
  if (mid?.length) {
    return mid.map((banner) => {
      const lines = bannerLines(banner.packId, banner.line1, banner.line2);
      return { open: banner.packId, image: banner.image, alt: lines.line1, ...lines };
    });
  }
  // 기본 중간 배너는 홈의 이용 방법 안내 배너(guideBanner)가 대신한다.
  return [];
}

function midSlide(banner) {
  const action = banner.nav ? `data-nav="${banner.nav}"` : `data-open="${esc(banner.open)}"`;
  const copy = banner.line1
    ? `<span class="mid-copy"><strong>${esc(banner.line1)}</strong><span>${esc(banner.line2)}</span></span>`
    : "";
  const photo = banner.line1 ? " is-photo" : "";
  return `<button type="button" class="mid-slide${photo}" ${action} aria-label="${esc(banner.alt)}"><img src="${banner.image}" alt="${esc(banner.alt)}" />${copy}</button>`;
}

function midTransform(index) {
  return `translateX(calc(44px - ${index} * (100cqi - 80px)))`;
}

function midBanner() {
  const banners = midBanners();
  if (!banners.length) return "";
  const loop = banners.length > 1;
  const slides = banners.map(midSlide).join("");
  const track = loop ? `${midSlide(banners.at(-1))}${slides}${midSlide(banners[0])}` : slides;
  const index = loop ? state.midIndex + 1 : 0;
  return `
    <div class="mid-banner">
      <div class="mid-viewport${loop ? "" : " is-single"}">
        <div class="mid-track" style="transform:${midTransform(index)}">${track}</div>
      </div>
    </div>`;
}

function bannerTransform(index) {
  return `translateX(calc(28px - ${index} * (100cqi - 48px)))`;
}

// 배너·중간배너 공용 캐러셀. 트랙 선택자·변환식·개수·상태 키만 다르다.
function carousel({ track, transform, count, key, suppress, onMove }) {
  let timer = 0;
  let drag = 0;
  const el = () => document.querySelector(track);
  function place(index, animate) {
    const node = el();
    if (!node) return;
    if (!animate) node.style.transition = "none";
    node.style.transform = transform(index);
    if (!animate) {
      node.offsetHeight;
      node.style.transition = "";
    }
  }
  function move(index) {
    const total = count();
    if (total < 2) {
      state[key] = 0;
      place(0, true);
      onMove?.();
      return;
    }
    const next = (index + total) % total;
    const forwardWrap = state[key] === total - 1 && next === 0 && index > state[key];
    const backWrap = state[key] === 0 && next === total - 1 && index < state[key];
    state[key] = next;
    onMove?.();
    if (forwardWrap || backWrap) {
      place(forwardWrap ? total + 1 : 0, true);
      el()?.addEventListener("transitionend", () => place(forwardWrap ? 1 : total, false), { once: true });
      return;
    }
    place(next + 1, true);
  }
  function start() {
    clearInterval(timer);
    const node = el();
    if (!node || count() < 2) return;
    const viewport = node.parentElement;
    viewport.onpointerdown = (event) => {
      drag = event.clientX;
    };
    viewport.onpointerup = (event) => {
      const delta = event.clientX - drag;
      if (Math.abs(delta) < 36) return;
      event.preventDefault();
      state[suppress] = true;
      move(state[key] + (delta < 0 ? 1 : -1));
    };
    timer = setInterval(() => move(state[key] + 1), 3500);
  }
  return { place, move, start };
}

function paintBannerDots() {
  document.querySelectorAll("[data-dot]").forEach((dot) => {
    dot.classList.toggle("on", Number(dot.dataset.dot) === state.bannerIndex);
  });
}

const bannerCarousel = carousel({
  track: ".banner-track", transform: bannerTransform, count: () => eventBanners().length,
  key: "bannerIndex", suppress: "bannerSuppress", onMove: paintBannerDots,
});
const midCarousel = carousel({
  track: ".mid-track", transform: midTransform, count: () => midBanners().length,
  key: "midIndex", suppress: "midSuppress",
});
const moveBanner = (index) => bannerCarousel.move(index);
const startBanner = () => bannerCarousel.start();
const startMidBanner = () => midCarousel.start();

let toastTimer = 0;

function toast(message) {
  state.toast = message;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = "";
    render();
  }, 1600);
}

// ---- 지갑 공통(시각·환율 보조) ----
// TOTT→TP 교환 화면은 포토카드 앱에서 제거. 채우기·받기·거래내역만 둔다.

function pad2(value) {
  return String(value).padStart(2, "0");
}

function clockText(date = new Date()) {
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function exchangeWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getFullYear()).slice(2)}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function tottText(amount) {
  const value = Number(amount) || 0;
  return Number.isInteger(value) ? value.toLocaleString("ko-KR") : value.toLocaleString("ko-KR", { maximumFractionDigits: 6 });
}

function tpText(amount) {
  return Math.round(Number(amount) || 0).toLocaleString("ko-KR");
}

// 1 TOTT = tottKrw 원 = tottKrw TP (TP는 원화 1:1)
function tpPerTott() {
  const value = Number(rates().tottKrw);
  return value > 0 ? value : 1;
}

function tottToTp(tott) {
  return Math.round((Number(tott) || 0) * tpPerTott());
}

function tpToTott(tp) {
  return (Number(tp) || 0) / tpPerTott();
}


function usdText(krw) {
  const { usdKrw } = rates();
  return `$${((Number(krw) || 0) / usdKrw).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function wonText(krw) {
  return `₩${Math.round(Number(krw) || 0).toLocaleString("ko-KR")}`;
}

// ---- 토마톡 지갑 mock 화면 (디자인 2025-08: 지갑 · 지갑 관리 · 거래 내역) ----

const WALLET_SVG = {
  ghost: `<svg viewBox="0 0 21 21" fill="none" aria-hidden="true"><path d="M9.17939e-07 10.5C4.10975e-07 16.299 4.70101 21 10.5 21C16.299 21 21 16.299 21 10.5C21 4.70101 16.299 1.4249e-06 10.5 9.1794e-07C4.70101 4.10976e-07 1.4249e-06 4.70101 9.17939e-07 10.5Z" fill="#9083D8"/><path d="M17.6883 7.03317C17.6883 7.03317 16.7724 2.9647 11.2812 4.89812C11.2812 4.89812 5.89179 6.52626 3.44958 13.1368C3.13111 13.9999 2.83902 16.1877 4.26365 16.5947C5.68827 17.0018 7.86855 15.9314 8.91252 13.8736C8.91252 13.8736 8.63551 15.7825 9.95837 15.8843C11.2812 15.9861 12.5909 15.0175 13.2071 13.8736C13.2071 13.8736 13.111 15.4773 14.6374 14.9685C16.1638 14.4597 18.5023 11.7141 17.6883 7.03505V7.03317ZM12.6022 9.67701C12.0972 9.67701 11.6864 9.22098 11.6864 8.65943C11.6864 8.09787 12.0953 7.64184 12.6022 7.64184C13.1091 7.64184 13.518 8.09787 13.518 8.65943C13.518 9.22098 13.1091 9.67701 12.6022 9.67701ZM15.1443 9.67701C14.6393 9.67701 14.2285 9.22098 14.2285 8.65943C14.2285 8.09787 14.6374 7.64184 15.1443 7.64184C15.6512 7.64184 16.0601 8.09787 16.0601 8.65943C16.0601 9.22098 15.6512 9.67701 15.1443 9.67701Z" fill="white"/></svg>`,
  // 지갑 카드 하단 4개 액션 아이콘: 디자인 프레임(Frame 2087324830.svg)에서 아이콘 부분만 잘라 썼다.
  actSend: `<svg class="ico" viewBox="14.5 3 28 28" fill="currentColor" aria-hidden="true"><path d="M28.9783 8.65021C28.6528 8.31608 28.0659 8.31608 27.7404 8.65021L25.1156 11.2352C24.774 11.5716 24.774 12.1179 25.1156 12.4543C25.4571 12.7907 26.0119 12.7907 26.3535 12.4543L27.4837 11.339L27.4837 18.7372C27.4837 19.2136 27.8757 19.5996 28.3594 19.5996C28.8431 19.5996 29.2351 19.2136 29.2351 18.7372L29.2351 11.339L30.3653 12.4543C30.7068 12.7907 31.2616 12.7907 31.6032 12.4543C31.9448 12.1179 31.9448 11.5716 31.6032 11.2352L28.9783 8.65021Z"/><path d="M39.6772 14C40.1521 14 40.5403 14.3863 40.5067 14.8601C40.0642 21.0988 34.8465 26.04 28.4971 26.04C21.9623 26.04 16.6262 20.8062 16.4609 14.3105C16.4588 14.1397 16.5967 14 16.7676 14H17.3224C17.7943 14 18.1731 14.3838 18.2119 14.8541C18.6484 20.1469 23.0933 24.3183 28.4971 24.3184C33.899 24.3184 38.3428 20.1497 38.7818 14.8595C38.821 14.3862 39.2023 14 39.6772 14Z"/></svg>`,
  actReceive: `<svg class="ico" viewBox="85 3 28 28" fill="currentColor" aria-hidden="true"><path d="M98.4064 19.3498C98.7189 19.6839 99.2823 19.6839 99.5948 19.3498L102.115 16.7648C102.443 16.4284 102.443 15.8821 102.115 15.5457C101.787 15.2093 101.254 15.2093 100.926 15.5457L99.8413 16.661V9.2628C99.8413 8.78644 99.465 8.40039 99.0006 8.40039C98.5363 8.40039 98.1599 8.78644 98.1599 9.2628V16.661L97.075 15.5457C96.7471 15.2093 96.2145 15.2093 95.8866 15.5457C95.5586 15.8821 95.5586 16.4284 95.8866 16.7648L98.4064 19.3498Z"/><path d="M110.219 13.5C110.694 13.5 111.082 13.8863 111.049 14.3601C110.606 20.5984 105.388 25.539 99.0391 25.5391C92.69 25.5391 87.4725 20.5984 87.0295 14.3601C86.9959 13.8863 87.3841 13.5 87.8591 13.5C88.3339 13.5 88.7151 13.8862 88.7544 14.3594C89.1939 19.6492 93.6374 23.8174 99.0391 23.8174C104.441 23.8173 108.884 19.6492 109.324 14.3594C109.363 13.8862 109.744 13.5 110.219 13.5Z"/></svg>`,
  actFill: `<svg class="ico" viewBox="154 0 28 28" fill="currentColor" aria-hidden="true"><path d="M178.68 17.9364C178.647 17.605 178.555 17.2808 178.409 16.9728C178.27 16.6815 178.081 16.4031 177.847 16.1452C177.41 15.6642 176.823 15.2577 176.104 14.937C174.919 14.4085 173.457 14.1527 171.917 14.1964C171.904 14.1387 171.89 14.0809 171.874 14.023C171.854 13.9525 171.832 13.8821 171.808 13.8116C173.231 13.4459 174.506 12.8363 175.468 12.0509C176.078 11.5539 176.536 11.0087 176.83 10.4306C176.988 10.1207 177.097 9.80272 177.154 9.48552C177.214 9.15005 176.728 5.91013 176.672 5.58163C176.617 5.25312 176.505 4.93562 176.338 4.63791C176.18 4.35635 175.973 4.09084 175.722 3.84885C175.254 3.39749 174.642 3.03021 173.903 2.75713C172.46 2.2241 170.655 2.09831 168.821 2.40309C166.986 2.70787 165.321 3.41031 164.131 4.38098C163.521 4.87798 163.063 5.42313 162.769 6.00119C162.647 6.23995 162.555 6.48355 162.493 6.72786C162.466 6.82366 162.444 6.91967 162.427 7.01558C162.367 7.35105 162.364 7.68763 162.42 8.01613C162.445 8.16706 162.483 8.31566 162.532 8.46104C162.539 8.49698 162.546 8.53433 162.553 8.57289C162.227 8.58339 161.909 8.61257 161.602 8.66093C160.824 8.78379 160.151 9.02396 159.602 9.37477C159.376 9.51974 159.172 9.68339 158.994 9.86309C158.923 9.93234 158.855 10.0041 158.791 10.0783C158.568 10.3376 158.395 10.6268 158.275 10.9379C158.221 11.0809 158.178 11.228 158.146 11.3782C157.795 12.3435 157.085 14.3492 157.079 14.6202C157.072 14.9424 157.115 15.2754 157.209 15.6102C157.382 16.2346 157.723 16.8588 158.222 17.4654C159.196 18.6501 160.689 19.6651 162.427 20.3234C163.118 20.5852 163.818 20.7792 164.506 20.903C164.637 21.9167 164.802 23.0809 164.887 23.2591C165.026 23.5503 165.215 23.8288 165.449 24.0867C165.886 24.5676 166.472 24.9742 167.192 25.2948C168.596 25.9211 170.389 26.1645 172.24 25.9802C174.091 25.7959 175.799 25.2038 177.051 24.3129C177.692 23.8568 178.185 23.3428 178.517 22.7852C178.695 22.4863 178.825 22.176 178.903 21.8632C178.985 21.5324 178.714 18.2676 178.68 17.9363L178.68 17.9364ZM175.662 8.55048C175.642 9.45311 175.384 10.3584 174.566 10.9587C173.654 11.6274 172.477 12.2069 171.13 12.5186C171.046 12.4011 170.956 12.2842 170.86 12.1679C170.596 11.8457 170.292 11.5362 169.956 11.2429C170.061 11.2283 170.166 11.2123 170.271 11.1949C172.106 10.8901 173.771 10.1877 174.961 9.21698C175.223 9.00336 175.457 8.78076 175.662 8.55058V8.55048ZM163.868 7.0811C164.061 6.41399 164.629 5.85763 165.015 5.54256C166.016 4.72634 167.444 4.13112 169.037 3.86652C170.63 3.60192 172.176 3.70297 173.389 4.15131C174.014 4.38229 175.088 4.91462 175.251 5.88429C175.414 6.85405 174.574 7.70429 174.058 8.12476C173.058 8.94097 171.629 9.5362 170.037 9.8008C169.358 9.91356 168.688 9.9597 168.049 9.94102C167.607 9.7055 167.141 9.4937 166.655 9.30976C165.874 9.01396 165.082 8.80458 164.308 8.68546C164.118 8.49051 163.962 8.26246 163.876 7.99766C163.866 7.89155 163.855 7.79615 163.841 7.71367C163.805 7.49551 163.819 7.28351 163.868 7.081V7.0811ZM164.455 18.1537C164.422 18.2476 164.394 18.342 164.37 18.4366C164.291 18.7577 164.265 19.0835 164.294 19.4055C163.844 19.3076 163.388 19.175 162.934 19.003C161.425 18.4314 160.14 17.5705 159.324 16.5718C158.612 15.6992 158.512 14.7832 158.657 13.9502C158.816 14.2245 159.006 14.4968 159.227 14.7657C160.2 15.9504 161.694 16.9654 163.432 17.6237C163.792 17.7603 164.155 17.8784 164.518 17.9779C164.495 18.0363 164.474 18.0951 164.455 18.1539L164.455 18.1537ZM165.323 16.723C164.864 16.6181 164.4 16.4777 163.939 16.3029C162.43 15.7313 161.148 14.868 160.329 13.8718C159.939 13.3977 159.351 12.51 159.541 11.6534C159.587 11.557 159.626 11.4692 159.656 11.391C159.735 11.1844 159.856 11.0086 160.001 10.8588C160.507 10.3798 161.281 10.1853 161.774 10.1074C162.113 10.054 162.469 10.0291 162.838 10.0318C163.864 10.0394 164.988 10.2606 166.097 10.681C166.587 10.8667 167.053 11.0831 167.487 11.3248C168.231 11.7391 168.881 12.2278 169.396 12.7635C169.506 12.8777 169.61 12.994 169.707 13.1122C169.905 13.3528 170.153 13.6998 170.326 14.0954C170.36 14.1727 170.39 14.2519 170.417 14.3324C168.814 14.5777 167.351 15.1317 166.245 15.919C165.892 16.1703 165.584 16.4391 165.323 16.7231L165.323 16.723ZM165.751 19.5112C165.749 19.4047 165.744 19.3087 165.736 19.2256C165.713 19.0055 165.742 18.7949 165.805 18.596C165.845 18.4844 165.896 18.3768 165.955 18.2736C166.242 17.7726 166.714 17.3755 167.051 17.1357C167.14 17.0727 167.231 17.0114 167.326 16.952C168.136 16.4406 169.15 16.0635 170.266 15.8554C170.563 15.8002 170.866 15.7568 171.175 15.726C171.423 15.7013 171.669 15.6853 171.913 15.6776C173.247 15.636 174.5 15.8491 175.499 16.2944C176.107 16.5657 177.143 17.1669 177.242 18.1453C177.341 19.1236 176.446 19.9171 175.903 20.303C174.851 21.0521 173.386 21.5528 171.779 21.7128C170.173 21.8728 168.637 21.6709 167.456 21.1443C167.372 21.1068 167.279 21.0629 167.183 21.0127C166.658 20.7404 165.999 20.279 165.78 19.6089C165.769 19.5768 165.76 19.5443 165.751 19.5112H165.751ZM176.222 23.1641C175.132 23.8581 173.705 24.4138 172.098 24.5738C170.491 24.7338 168.954 24.5357 167.774 24.0053C166.744 23.5421 166.242 22.767 165.996 21.9577C166.262 22.1325 166.554 22.2915 166.873 22.4337C168.278 23.06 170.07 23.3034 171.921 23.1191C173.772 22.9347 175.48 22.3426 176.732 21.4518C177.007 21.2557 177.256 21.0489 177.475 20.8325C177.395 21.7318 177.078 22.6184 176.222 23.164L176.222 23.1641Z"/></svg>`,
  actHistory: `<svg class="ico" viewBox="231.5 -1 28 28" fill="currentColor" aria-hidden="true"><path d="M240.416 9.81625C240.917 9.81625 241.324 9.40967 241.324 8.90812C241.324 8.40658 240.917 8 240.416 8C239.914 8 239.508 8.40658 239.508 8.90812C239.508 9.40967 239.914 9.81625 240.416 9.81625Z"/><path d="M240.416 13.8162C240.917 13.8162 241.324 13.4097 241.324 12.9081C241.324 12.4066 240.917 12 240.416 12C239.914 12 239.508 12.4066 239.508 12.9081C239.508 13.4097 239.914 13.8162 240.416 13.8162Z"/><path d="M240.416 17.8162C240.917 17.8162 241.324 17.4097 241.324 16.9081C241.324 16.4066 240.917 16 240.416 16C239.914 16 239.508 16.4066 239.508 16.9081C239.508 17.4097 239.914 17.8162 240.416 17.8162Z"/><path d="M251.018 8H243.332C242.872 8 242.5 8.38035 242.5 8.84954V8.85046C242.5 9.31965 242.872 9.7 243.332 9.7H251.018C251.478 9.7 251.85 9.31965 251.85 8.85046V8.84954C251.85 8.38035 251.478 8 251.018 8Z"/><path d="M251.018 12H243.332C242.872 12 242.5 12.3804 242.5 12.8495V12.8505C242.5 13.3196 242.872 13.7 243.332 13.7H251.018C251.478 13.7 251.85 13.3196 251.85 12.8505V12.8495C251.85 12.3804 251.478 12 251.018 12Z"/><path d="M251.018 16H243.332C242.872 16 242.5 16.3804 242.5 16.8495V16.8505C242.5 17.3196 242.872 17.7 243.332 17.7H251.018C251.478 17.7 251.85 17.3196 251.85 16.8505V16.8495C251.85 16.3804 251.478 16 251.018 16Z"/><path d="M253.5 5.44629C253.5 4.37482 252.626 3.5 251.54 3.5H238.96C237.874 3.5 237 4.37482 237 5.44629V21.7197L240.728 20.5166L243.861 21.8691L245.343 20.5186L247.757 21.8613L250.203 20.0967L253.5 21.5869V5.44629ZM255 23.9121L250.377 21.8213L248.249 23.3584L247.861 23.6377L245.556 22.3535L244.157 23.6309L243.713 23.4385L240.651 22.1172L235.5 23.7803V5.44629C235.5 3.53937 237.053 2 238.96 2H251.54C253.447 2 255 3.53937 255 5.44629V23.9121Z"/></svg>`,
  starFill: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.8l-5.9 3.1 1.2-6.6L2.5 9.7l6.6-.9z" fill="#f5b400"/></svg>`,
  // 지갑 설정 시트 아이콘: Phosphor Icons Regular(star · pencil-simple · link-break · arrows-clockwise)
  star: `<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M239.18,97.26A16.38,16.38,0,0,0,224.92,86l-59-4.76L143.14,26.15a16.36,16.36,0,0,0-30.27,0L90.11,81.23,31.08,86a16.46,16.46,0,0,0-9.37,28.86l45,38.83L53,211.75a16.38,16.38,0,0,0,24.5,17.82L128,198.49l50.53,31.08A16.4,16.4,0,0,0,203,211.75l-13.76-58.07,45-38.83A16.43,16.43,0,0,0,239.18,97.26Zm-15.34,5.47-48.7,42a8,8,0,0,0-2.56,7.91l14.88,62.8a.37.37,0,0,1-.17.48c-.18.14-.23.11-.38,0l-54.72-33.65a8,8,0,0,0-8.38,0L69.09,215.94c-.15.09-.19.12-.38,0a.37.37,0,0,1-.17-.48l14.88-62.8a8,8,0,0,0-2.56-7.91l-48.7-42c-.12-.1-.23-.19-.13-.5s.18-.27.33-.29l63.92-5.16A8,8,0,0,0,103,91.86l24.62-59.61c.08-.17.11-.25.35-.25s.27.08.35.25L153,91.86a8,8,0,0,0,6.75,4.92l63.92,5.16c.15,0,.24,0,.33.29S224,102.63,223.84,102.73Z"/></svg>`,
  pencil: `<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69A15.86,15.86,0,0,0,104,219.31L227.31,96a16,16,0,0,0,0-22.63ZM92.69,208H48V163.31l88-88L180.69,120ZM192,108.68,147.31,64l24-24L216,84.68Z"/></svg>`,
  link: `<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h28.69L182.06,73.37a79.56,79.56,0,0,0-56.13-23.43h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27a96,96,0,0,1,135,.79L208,76.69V48a8,8,0,0,1,16,0ZM186.41,183.29a80,80,0,0,1-112.47-.66L59.31,168H88a8,8,0,0,0,0-16H40a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V179.31l14.63,14.63A95.43,95.43,0,0,0,130,222.06h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z"/></svg>`,
  unlink: `<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M198.63,57.37a32,32,0,0,0-45.19-.06L141.79,69.52a8,8,0,0,1-11.58-11l11.72-12.29a1.59,1.59,0,0,1,.13-.13,48,48,0,0,1,67.88,67.88,1.59,1.59,0,0,1-.13.13l-12.29,11.72a8,8,0,0,1-11-11.58l12.21-11.65A32,32,0,0,0,198.63,57.37ZM114.21,186.48l-11.65,12.21a32,32,0,0,1-45.25-45.25l12.21-11.65a8,8,0,0,0-11-11.58L46.19,141.93a1.59,1.59,0,0,0-.13.13,48,48,0,0,0,67.88,67.88,1.59,1.59,0,0,0,.13-.13l11.72-12.29a8,8,0,1,0-11.58-11ZM216,152H192a8,8,0,0,0,0,16h24a8,8,0,0,0,0-16ZM40,104H64a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16Zm120,80a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V192A8,8,0,0,0,160,184ZM96,72a8,8,0,0,0,8-8V40a8,8,0,0,0-16,0V64A8,8,0,0,0,96,72Z"/></svg>`,
  more: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="18.5" r="1.7"/></svg>`,
  drag: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>`,
  down: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
  avatar: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#8b7cf6"/><ellipse cx="12" cy="9" rx="6.5" ry="2.4" fill="#fff"/><path d="M5.5 9v3.2c0 1.3 2.9 2.4 6.5 2.4s6.5-1.1 6.5-2.4V9" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M5.5 12.2v3.2c0 1.3 2.9 2.4 6.5 2.4s6.5-1.1 6.5-2.4v-3.2" fill="none" stroke="#fff" stroke-width="1.6"/><circle cx="19" cy="5" r="3.2" fill="#2fb36a" stroke="#fff" stroke-width="1.2"/></svg>`,
  tott: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8.5" fill="#e3243b"/><path d="M12 4.5c-1 0-2.2.8-2.6 1.8M12 4.5c1.2-1 2.6-1.3 3.6-.9" fill="none" stroke="#2fb36a" stroke-width="1.6" stroke-linecap="round"/><text x="12" y="16.5" text-anchor="middle" font-size="8" font-weight="800" fill="#fff" font-family="inherit">TOTT</text></svg>`,
  sol: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#9945ff"/><path d="M7 8.5h8.5l1.8-1.8H8.8zM7 12.9h8.5l1.8-1.8H8.8zM7 17.3h8.5l1.8-1.8H8.8z" fill="#fff"/></svg>`,
};

const LEDGER_BADGE = { 검증완료: "verified", 진행중: "pending", 만료: "expired", 실패: "failed", 성공: "ok", 완료: "done" };

// 지갑별 거래 내역: 교환, 채우기, 포토카드 결제(TP 사용·결제한 지갑), mock 보내기·받기
function walletLedger(walletId = currentWallet().id) {
  const w = walletById(walletId);
  if (!w) return [];
  const rows = [];
  state.exchanges
    .filter((entry) => entry.wallet === walletId)
    .forEach((entry) => rows.push({ kind: "exchange", at: entry.at, label: "TP 교환", tott: -entry.tott, tp: entry.tp, status: "완료" }));
  state.fills
    .filter((entry) => entry.wallet === walletId)
    .forEach((entry) => rows.push({ kind: "fill", at: entry.at, label: "채우기", sol: -entry.sol, tott: entry.tott, status: "완료" }));
  {
    // 결제한 지갑에 남긴다. 지갑 기록이 없는 예전 구매는 대표 지갑 것으로 본다.
    readOrderStore().filter((order) => order.kind === "purchase" && (order.wallet ? order.wallet === walletId : w.main)).forEach((order) => {
      const price = Number(order.price);
      if (!Number.isFinite(price)) return;
      const at = /^\d{4}-\d{2}-\d{2}T/.test(String(order.purchasedOn)) ? order.purchasedOn : `${String(order.purchasedOn || "").slice(0, 10)}T12:00:00`;
      rows.push({ kind: "use", at, label: "TP 사용 · 포토카드 구매", tp: -price, status: "완료" });
    });
  }
  // 취소한 배송의 배송비 결제 · 환불 기록(배송 주문은 지워져서 여기에 남긴다)
  (state.feeLog || []).filter((entry) => entry.wallet === walletId).forEach((entry) => rows.push({ kind: "use", at: entry.at, label: entry.label, tp: entry.tp, status: "완료" }));
  // 배송비(2026-12-10): 결제한 지갑에 'TP 사용 · 배송비', 환불되면 '+ 배송비 환불'.
  state.shipments.filter((order) => order.feeWallet === walletId && Number(order.feeTp) > 0 && ["paid", "refunded"].includes(order.feeStatus)).forEach((order) => {
    rows.push({ kind: "use", at: order.feePaidAt || `${order.requestedOn}T12:00:00`, label: "TP 사용 · 배송비", tp: -Number(order.feeTp), status: "완료" });
    if (order.feeStatus === "refunded") rows.push({ kind: "use", at: order.feeRefundAt || new Date().toISOString(), label: "배송비 환불", tp: Number(order.feeTp), status: "완료" });
  });
  const today = new Date().getDate();
  (WALLET_MOCK_ROWS[walletId] || []).forEach((mock) => {
    rows.push({
      kind: mock.kind,
      at: `${isoDate(Math.min(mock.days, today - 1))}T${mock.time || "14:00"}:00`,
      label: mock.kind === "exchange" ? "TP 교환" : mock.kind === "receive" ? "TOTT 받기" : "TOTT 보내기",
      tott: mock.tott,
      ...(mock.tp ? { tp: mock.tp } : {}),
      status: mock.status,
    });
  });
  return rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

function ledgerRow(row) {
  const glyph = row.kind === "exchange" ? "swap" : row.kind === "use" || row.kind === "fill" ? "coins" : row.kind === "receive" ? "arrowDown" : "arrowUp";
  // 채우기처럼 한 건에 두 통화가 걸리면 오른쪽에는 받은 쪽만 크게 쓰고, 쓴 쪽은 왼쪽 날짜 옆에 작게 적는다(세 줄 방지)
  const amount = (value, unitHtml, text) => `<strong class="${value < 0 ? "minus" : "plus"}">${value < 0 ? "- " : "+ "}${text(Math.abs(value))} ${unitHtml}</strong>`;
  const units = {
    sol: [`<small>SOL</small>`, solText, "SOL"],
    tott: [`<small>TOTT</small>`, tottText, "TOTT"],
    tp: [`<small>TP</small>`, tpText, "TP"],
  };
  const moves = ["sol", "tott", "tp"].filter((key) => row[key]);
  const gained = moves.filter((key) => row[key] > 0);
  const spent = moves.filter((key) => row[key] < 0);
  const main = gained.length && spent.length ? gained : moves;
  const amounts = main.map((key) => amount(row[key], units[key][0], units[key][1]));
  const spentNote = gained.length && spent.length
    ? ` · ${spent.map((key) => `${units[key][1](Math.abs(row[key]))} ${units[key][2]} 사용`).join(", ")}`
    : "";
  return `
    <article class="ledger-row">
      ${row.kind === "receive" || row.kind === "send"
        ? `<img class="ledger-icon-img" src="wallet-tx-${row.kind}.svg" width="40" height="40" alt="" />`
        : `<span class="ledger-icon" aria-hidden="true">${icon(glyph)}</span>`}
      <span class="ledger-body">
        <strong>${esc(row.label)}</strong>
        <small>${esc(exchangeWhen(row.at))}${esc(spentNote)}</small>
      </span>
      <span class="ledger-amount">
        ${amounts.join("")}
        <em class="ledger-badge ${LEDGER_BADGE[row.status] || "done"}">${esc(row.status)}</em>
      </span>
    </article>`;
}

function walletBack() {
  return state.walletReturn ? "wallet-return" : "home";
}

function currencyToggle(dark = false) {
  const usd = state.walletCurrency === "USD";
  return `
    <span class="wallet-toggle${dark ? " dark" : ""}" role="group" aria-label="통화">
      <button type="button" data-wallet-currency="USD" class="${usd ? "on" : ""}">USD</button>
      <button type="button" data-wallet-currency="KRW" class="${usd ? "" : "on"}">KRW</button>
    </span>`;
}

function approxText(tott) {
  const krw = (Number(tott) || 0) * tpPerTott();
  return state.walletCurrency === "USD" ? usdText(krw) : wonText(krw);
}

// 지갑 카드 한 장(주소 · TOTT · 그 지갑의 TP와 교환 · 액션).
function walletCard(w) {
  return `
    <article class="wallet-card">
      <div class="wallet-addr">
        ${w.main ? `<span class="wallet-star" aria-label="대표 지갑">${WALLET_SVG.starFill}</span>` : ""}
        <span class="wallet-logo" aria-hidden="true">${WALLET_SVG.ghost}</span>
        <span class="wallet-short"><b>${esc(w.name)}</b><small>${esc(shortAddr(w.full))}</small></span>
        <button type="button" data-wallet-copy="${esc(w.full)}" aria-label="주소 복사">${icon("copy")}</button>
        <button type="button" data-soon="QR" aria-label="QR">${icon("qr")}</button>
        <button type="button" data-soon="익스플로러" aria-label="익스플로러에서 보기">${icon("external")}</button>
      </div>
      <div class="wallet-sum">
        <p class="wallet-coin">토마톡(TOTT)</p>
        <strong class="wallet-amount">${tottText(w.balance)}</strong>
        <div class="wallet-approx">
          <span>≈ ${approxText(w.balance)} ${icon("info")}</span>
          ${currencyToggle()}
        </div>
      </div>
      <div class="wallet-tp">
        <span class="wallet-tp-body" aria-label="TP ${tpText(w.tp)}"><span class="coin-mark tp" aria-hidden="true">TP</span><strong>${tpText(w.tp)}</strong></span>
        <button type="button" class="wallet-exchange" data-nav="exchange-form" aria-label="TOTT를 TP로 교환하기">교환 ${icon("caretRight")}</button>
      </div>
      <div class="wallet-actions">
        <button type="button" data-soon="보내기">${WALLET_SVG.actSend}<span>보내기</span></button>
        <button type="button" data-nav="receive">${WALLET_SVG.actReceive}<span>받기</span></button>
        <button type="button" data-nav="fill">${WALLET_SVG.actFill}<span>채우기</span></button>
        <button type="button" data-nav="exchange-history">${WALLET_SVG.actHistory}<span>거래보기</span></button>
      </div>
    </article>`;
}

// 지갑 한 장 분량: 주소 카드부터 보유 NFT · 최근 거래내역까지. 옆으로 넘기면 이 묶음이 통째로 바뀐다.
function walletPage(w) {
  const ledger = walletLedger(w.id).slice(0, 5);
  return `
    <div class="wallet-page" data-wallet-page="${esc(w.id)}">
      ${walletCard(w)}
      <section class="wallet-section">
        <div class="wallet-head"><h2>보유 NFT <small>${w.nfts.length}개</small></h2><button type="button" data-soon="NFT 전체보기">전체보기 ${WALLET_SVG.next}</button></div>
        ${w.nfts.length
          ? `<div class="nft-row">${w.nfts.map((name) => `<span class="nft-box"><b>${esc(name)}</b></span>`).join("")}</div>`
          : `<div class="wallet-empty"><strong>아직 보유한 NFT가 없습니다</strong><span>이 지갑으로 받은 NFT가 여기에 모여요</span></div>`}
      </section>
      <section class="wallet-section">
        <div class="wallet-head"><h2>최근 거래내역</h2><button type="button" data-nav="exchange-history">전체보기 ${WALLET_SVG.next}</button></div>
        ${ledger.length ? `<div class="ledger">${ledger.map(ledgerRow).join("")}</div>` : `<div class="wallet-empty"><span>거래 내역이 없습니다.</span></div>`}
      </section>
    </div>`;
}

// 토마톡 지갑 mock. 디자인의 지갑 화면 구성에 TP 줄과 [교환하기]를 더했다.
// 지갑마다 한 장(주소 ~ 최근 거래내역)이고, 토큰 정보만 지갑과 무관해 슬라이드 밖에 둔다.
function wallet() {
  const list = activeWallets();
  const w = currentWallet();
  const index = Math.max(0, list.findIndex((item) => item.id === w.id));
  const price = rates();
  const tottUsdt = (price.tottKrw / price.usdKrw).toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 6 });
  const link = state.walletReturn
    ? `<div class="buy light-buy"><button class="primary" type="button" data-wallet-link>이 지갑 연결하고 결제로 돌아가기</button></div>`
    : "";
  const dots = list.length > 1
    ? `<div class="wallet-dots">${list.map((_, i) => `<button type="button" data-wallet-dot="${i}" class="${i === index ? "on" : ""}" aria-label="지갑 ${i + 1}"></button>`).join("")}</div>`
    : "";
  return `
    ${topBar(`지갑`, { back: `${walletBack()}`, label: "뒤로", right: `<button type="button" class="wallet-manage-btn" data-nav="wallet-manage">지갑 관리 <span class="wallet-avatar" aria-hidden="true">${WALLET_SVG.avatar}</span></button>`, cls: "light-bar" })}
    <div class="scroll light">
      <section class="wallet-hero">
        <div class="wallet-top">
          <time data-clock>${clockText()}</time>
          <button type="button" data-ex-refresh aria-label="새로고침">${icon("refresh")}</button>
        </div>
        <div class="wallet-rail${list.length > 1 ? " many" : ""}" data-wallet-rail data-index="${index}">${list.map(walletPage).join("")}</div>
        ${dots}
      </section>
      <section class="wallet-section">
        <div class="wallet-head"><h2>토큰 정보</h2></div>
        <div class="token-row">
          <div class="token-card">
            <p><span class="token-mark" aria-hidden="true">${WALLET_SVG.tott}</span><b>TOTT</b> <small>USDT</small></p>
            <div><span>현재가</span><strong>${tottUsdt}</strong></div>
            <div class="up"><span>전일 대비</span><strong>0.567890<br>+ 5.67%</strong></div>
          </div>
          <div class="token-card">
            <p><span class="token-mark" aria-hidden="true">${WALLET_SVG.sol}</span><b>Solana</b> <small>USDT</small></p>
            <div><span>현재가</span><strong>${SOL_USDT}</strong></div>
            <div class="down"><span>전일 대비</span><strong>- 0.98<br>- 0.49%</strong></div>
          </div>
        </div>
      </section>
    </div>
    ${link}
  `;
}

// 지갑 슬라이드(Figma '지갑 여러개'): 카드는 화면보다 좁아 다음 지갑 카드가 오른쪽에 걸쳐 보인다.
// 주소 카드부터 최근 거래내역까지가 한 장이라 넘기면 같이 넘어가는데, 지금 장이 아닌 쪽의 NFT·거래내역은 투명하게 둬서
// 멈춰 있을 때는 옆 카드만 보인다. 장마다 높이가 달라 레일 높이는 지금 장에 맞추고, 넘기는 중에는 걸친 두 장 중 큰 쪽.
// 넘긴 뒤 다시 그리지 않는다(세로 스크롤 위치가 날아간다): 선택 지갑과 점만 바꾼다.
function armWalletRail() {
  const rail = document.querySelector("[data-wallet-rail]");
  if (!rail || rail.dataset.bound) return;
  rail.dataset.bound = "1";
  const pages = [...rail.querySelectorAll("[data-wallet-page]")];
  if (!pages.length) return;
  const hero = rail.closest(".wallet-hero");
  const card = pages[0].querySelector(".wallet-card");
  if (hero && card) {
    // 빨간 배경은 카드 아래쪽 68px 위에서 끝나고, 점은 카드 바로 아래에 고정한다
    hero.style.setProperty("--wallet-red", `${rail.offsetTop + card.offsetHeight - 68}px`);
    hero.style.setProperty("--wallet-dots-top", `${rail.offsetTop + card.offsetHeight + 10}px`);
  }
  const stride = () => (pages[1] ? pages[1].offsetLeft - pages[0].offsetLeft : rail.clientWidth) || 1;
  const clamp = (value) => Math.max(0, Math.min(pages.length - 1, value));
  const fit = (index) => { rail.style.height = `${pages[clamp(index)].offsetHeight}px`; };
  const mark = (index) => pages.forEach((page, i) => page.classList.toggle("on", i === index));
  const index = clamp(Number(rail.dataset.index) || 0);
  if (index > 0) rail.scrollLeft = stride() * index;
  mark(index);
  fit(index);
  if (pages.length < 2) return;
  // 마우스로도 넘긴다: 36px 이상 끌면 한 장씩. 끌고 난 뒤의 click은 장 안 버튼이 눌리지 않게 막는다.
  let dragX = null;
  let dragged = false;
  rail.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    dragX = event.clientX;
    dragged = false;
  });
  rail.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "mouse" || dragX === null) return;
    const delta = event.clientX - dragX;
    dragX = null;
    if (Math.abs(delta) < 36) return;
    dragged = true;
    const current = Math.round(rail.scrollLeft / stride());
    scrollWalletRail(current + (delta < 0 ? 1 : -1));
  });
  rail.addEventListener("click", (event) => {
    if (!dragged) return;
    dragged = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  let timer = 0;
  rail.addEventListener("scroll", () => {
    const at = rail.scrollLeft / stride();
    const from = clamp(Math.floor(at));
    const to = clamp(Math.ceil(at));
    rail.style.height = `${Math.max(pages[from].offsetHeight, pages[to].offsetHeight)}px`;
    const near = clamp(Math.round(at));
    mark(near);
    document.querySelectorAll("[data-wallet-dot]").forEach((dot, i) => dot.classList.toggle("on", i === near));
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const next = clamp(Math.round(rail.scrollLeft / stride()));
      fit(next);
      rail.dataset.index = String(next);
      const id = pages[next].dataset.walletPage;
      if (id === state.walletId) return;
      state.walletId = id;
      syncBalance();
      persistWallet();
    }, 120);
  }, { passive: true });
}

function scrollWalletRail(index) {
  const rail = document.querySelector("[data-wallet-rail]");
  const pages = rail ? [...rail.querySelectorAll("[data-wallet-page]")] : [];
  if (!rail || pages.length < 2) return;
  const stride = pages[1].offsetLeft - pages[0].offsetLeft || rail.clientWidth;
  rail.scrollTo({ left: stride * Math.max(0, Math.min(pages.length - 1, index)), behavior: "smooth" });
}

// ---- 지갑 관리 ----

function manageRow(w, isMain) {
  const balance = (Number(w.balance) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `
    <article class="manage-row${isMain ? " main" : ""}${w.connected ? "" : " off"}" data-wallet-row="${esc(w.id)}">
      ${isMain
        ? `<span class="wallet-star" aria-label="대표 지갑">${WALLET_SVG.starFill}</span>`
        : `<span class="drag-handle" data-drag aria-label="순서 바꾸기">${WALLET_SVG.drag}</span>`}
      <span class="wallet-logo big" aria-hidden="true">${WALLET_SVG.ghost}</span>
      <span class="manage-body"><strong>${esc(w.name)}</strong><small>${esc(shortAddr(w.full))}</small></span>
      <span class="manage-amount">${w.connected
        ? `<strong>${balance}</strong><small>≈ ${approxText(w.balance)}</small>`
        : `<small class="off-tag">연결 해제됨</small>`}</span>
      <button type="button" class="manage-more" data-wallet-menu="${esc(w.id)}" aria-label="지갑 메뉴">${WALLET_SVG.more}</button>
    </article>`;
}

function walletManage() {
  const list = walletList();
  const main = list.find((item) => item.main);
  const rest = list.filter((item) => !item.main);
  return `
    ${topBar(`지갑 관리`, { back: `wallet`, label: "뒤로", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar center-bar" })}
    <div class="scroll light manage">
      <div class="manage-top">
        <span class="manage-clock"><time data-clock>${clockText()}</time><button type="button" data-ex-refresh aria-label="새로고침">${icon("refresh")}</button></span>
        ${currencyToggle(true)}
      </div>
      <h2 class="manage-h">대표 지갑</h2>
      ${main ? manageRow(main, true) : `<p class="empty">대표 지갑이 없어요.</p>`}
      <h2 class="manage-h">연결된 지갑</h2>
      <p class="manage-hint">카드를 위아래로 밀어 노출 순서를 바꿀 수 있어요</p>
      <div class="manage-list" data-wallet-list>
        ${rest.length ? rest.map((item) => manageRow(item, false)).join("") : `<p class="empty">연결된 지갑이 없어요.</p>`}
      </div>
    </div>
    <div class="buy light-buy"><button class="primary" type="button" data-wallet-add>지갑 추가</button></div>
  `;
}

// 연결된 지갑 행을 핸들로 끌어 순서를 바꾼다. 끄는 동안은 DOM만 옮기고, 놓을 때 state에 반영한다.
function armWalletDrag() {
  const list = document.querySelector("[data-wallet-list]");
  if (!list || list.dataset.bound) return;
  list.dataset.bound = "1";
  list.addEventListener("pointerdown", (event) => {
    const row = event.target.closest("[data-drag]") && event.target.closest("[data-wallet-row]");
    if (!row) return;
    event.preventDefault();
    row.classList.add("dragging");
    const move = (e) => {
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-wallet-row]");
      if (!over || over === row || over.parentNode !== list) return;
      const rect = over.getBoundingClientRect();
      list.insertBefore(row, e.clientY > rect.top + rect.height / 2 ? over.nextSibling : over);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      row.classList.remove("dragging");
      const order = [...list.querySelectorAll("[data-wallet-row]")].map((node) => node.dataset.walletRow);
      const rest = order.map(walletById).filter(Boolean);
      state.wallets = [
        ...state.wallets.filter((item) => item.main),
        ...rest,
        ...state.wallets.filter((item) => !item.main && !order.includes(item.id)),
      ];
      persistWallet();
      render();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  });
}

// ⋮ → 지갑 설정 시트. 대표 지갑은 이름 변경만, 연결 지갑은 대표 설정·이름 변경·연결 해제·재연결.
function walletSheet() {
  const w = state.walletSheet ? walletById(state.walletSheet) : null;
  if (!w) return "";
  const item = (attr, svg, label, cls = "") => `<button type="button" class="wsheet-item${cls ? ` ${cls}` : ""}" ${attr}="${esc(w.id)}">${svg}<span>${label}</span></button>`;
  return `
    <div class="sheet-bg">
      <div class="sheet light-sheet">
        <span class="sheet-grab"></span>
        <h2>지갑 설정</h2>
        ${w.main ? "" : item("data-wallet-main", WALLET_SVG.star, "대표 지갑으로 설정")}
        ${item("data-wallet-rename", WALLET_SVG.pencil, "이름 변경")}
        ${w.main ? "" : item("data-wallet-unlink", WALLET_SVG.unlink, "연결 해제", "danger")}
        ${w.main ? "" : item("data-wallet-relink", WALLET_SVG.link, "재연결")}
      </div>
    </div>`;
}

function walletRenameModal() {
  const w = state.walletRename ? walletById(state.walletRename) : null;
  if (!w) return "";
  return `
    <div class="modal-bg">
      <div class="modal light-modal">
        <h2>이름 변경</h2>
        <input class="rename-input" type="text" data-field="renameText" value="${esc(state.renameText)}" maxlength="20" placeholder="지갑 이름" autocomplete="off" />
        <button type="button" class="primary" data-rename-save>저장</button>
        <button type="button" class="ghost" data-rename-cancel>취소</button>
      </div>
    </div>`;
}

function setMainWallet(id) {
  const next = walletById(id);
  if (!next) return;
  state.wallets.forEach((item) => { item.main = item.id === id; });
  state.wallets = [next, ...state.wallets.filter((item) => item.id !== id)];
  syncBalance();
  persistWallet();
}

function addMockWallet() {
  const hex = "0123456789abcdef";
  const full = `0x${Array.from({ length: 24 }, () => hex[Math.floor(Math.random() * 16)]).join("")}`;
  state.wallets.push({ id: `phantom-${Date.now()}`, name: `계정${state.wallets.length + 1}`, full, balance: 0, tp: 0, sol: 0, main: false, connected: true, nfts: [] });
  persistWallet();
}

// ---- 거래 내역: 지갑 선택 · 종류 필터 · 이번 달 날짜별 아코디언 ----

function historyMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = pad2(now.getMonth() + 1);
  const last = new Date(year, now.getMonth() + 1, 0).getDate();
  return { key: `${year}-${month}`, title: `${year}.${month}.01~${year}.${month}.${pad2(last)}` };
}

function historyWallet() {
  return walletById(state.historyWallet) || currentWallet();
}

function historyGroups() {
  const kind = state.ledgerFilter;
  const { key } = historyMonth();
  const groups = [];
  walletLedger(historyWallet().id)
    .filter((row) => kind === "all" || (kind === "move" ? row.kind === "send" || row.kind === "receive" : row.kind === kind))
    .filter((row) => (state.exDate ? String(row.at).slice(0, 10) === state.exDate : String(row.at).slice(0, 7) === key))
    .forEach((row) => {
      const day = String(row.at).slice(0, 10);
      let group = groups.find((item) => item.day === day);
      if (!group) groups.push((group = { day, rows: [] }));
      group.rows.push(row);
    });
  return groups;
}

// 펼친 날짜 목록. 처음에는 가장 최근 날짜만 펼친다.
function historyOpenDays(groups) {
  return state.historyOpen || (groups[0] ? [groups[0].day] : []);
}

function pickerRow(w) {
  return `<span class="wallet-logo big" aria-hidden="true">${WALLET_SVG.ghost}</span><span class="manage-body"><strong>${esc(w.name)}</strong><small>${esc(shortAddr(w.full))}</small></span>`;
}

function exchangeHistory() {
  const w = historyWallet();
  const list = activeWallets();
  const groups = historyGroups();
  const open = historyOpenDays(groups);
  const chips = [["all", "전체"], ["exchange", "TP 교환"], ["use", "TP 사용"], ["fill", "채우기"], ["move", "보내기·받기"]]
    .map(([id, label]) => `<button type="button" class="${id === state.ledgerFilter ? "on" : ""}" data-ledger-filter="${id}">${label}</button>`).join("");
  const picker = `
    <div class="hist-pick${state.historyPicker ? " open" : ""}">
      <button type="button" class="hist-pick-btn" data-history-picker aria-expanded="${state.historyPicker ? "true" : "false"}">${pickerRow(w)}${WALLET_SVG.down}</button>
      ${state.historyPicker
        ? `<div class="hist-pick-list">${list.map((item) => `<button type="button" class="hist-pick-item${item.id === w.id ? " on" : ""}" data-history-wallet="${esc(item.id)}">${pickerRow(item)}</button>`).join("")}</div>`
        : ""}
    </div>`;
  const body = groups.length
    ? groups.map((group) => {
        const isOpen = open.includes(group.day);
        return `
          <section class="hist-day${isOpen ? " open" : ""}">
            <button type="button" class="hist-day-btn" data-history-day="${group.day}" aria-expanded="${isOpen ? "true" : "false"}"><span>${group.day.replace(/-/g, ".")}</span>${WALLET_SVG.down}</button>
            ${isOpen ? `<div class="ledger">${group.rows.map(ledgerRow).join("")}</div>` : ""}
          </section>`;
      }).join("")
    : `<div class="wallet-empty tall"><strong>${state.exDate ? "이 날짜의 거래 내역이 없어요." : "거래 내역이 없어요."}</strong></div>`;
  return `
    ${topBar(`거래 내역`, { back: `wallet`, label: "지갑", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar center-bar" })}
    <div class="scroll light hist">
      ${picker}
      <div class="artist-tabs light-tabs hist-tabs">${chips}</div>
      <div class="hist-date">
        <label>지정된 날짜만 보기<input type="date" data-field="exDate" value="${esc(state.exDate)}" /></label>
        <button type="button" data-ex-date-clear ${state.exDate ? "" : "disabled"}>전체</button>
      </div>
      <h2 class="hist-period">${state.exDate ? state.exDate.replace(/-/g, ".") : historyMonth().title}</h2>
      ${body}
    </div>
  `;
}

function exchangeAmounts() {
  const tott = Number(String(state.exTott).replace(/,/g, ""));
  const safe = Number.isFinite(tott) ? Math.max(0, tott) : 0;
  return { tott: safe, tp: tottToTp(safe) };
}

function exchangeReady() {
  const { tott } = exchangeAmounts();
  return tott >= EXCHANGE_MIN && tott <= state.balance;
}

// 입력칸에 적는 금액 문자열: 숫자와 소수점만 남기고(TP는 정수, TOTT는 소수 6자리까지) 정수부에 쉼표를 넣는다.
function amountInputText(text, decimals) {
  const clean = String(text || "").replace(/[^0-9.]/g, "");
  const [head, ...rest] = clean.split(".");
  const whole = head.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (!decimals || !clean.includes(".")) return whole;
  return `${whole || "0"}.${rest.join("").slice(0, decimals)}`;
}

function exchangeHint() {
  const { tott } = exchangeAmounts();
  // TP 기준으로 적는 중이면 최소 수량도 TP로 알려 준다
  const min = state.exMode === "tp"
    ? `최소 ${tpText(tottToTp(EXCHANGE_MIN))} TP(${EXCHANGE_MIN} TOTT)부터 교환할 수 있어요.`
    : `최소 ${EXCHANGE_MIN} TOTT부터 교환할 수 있어요.`;
  if (!tott) return min;
  if (tott < EXCHANGE_MIN) return min;
  if (tott > state.balance) return "보유한 TOTT보다 많아요. 채우기에서 SOL을 TOTT로 바꿔요.";
  return "";
}

function exchangeRateLine() {
  const { at } = rates();
  const when = at ? ` · ${clockText(new Date(at)).slice(11)} 기준` : "";
  return `1 TOTT ≈ ${tpText(tpPerTott())} TP${when}`;
}

// ---- 채우기: 솔라나(SOL) → TOTT 교환 ----
// 실제 토마톡 지갑에서 "채우기"를 누르면 SOL을 TOTT로 바꾸는 화면이 열린다. 그 흐름을 TP 교환 페이지와 같은 틀로 목업한다.
const SOL_USDT = 200.96;
const FILL_MIN_SOL = 0.01;

function solText(amount) {
  return (Number(amount) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}

// 1 SOL이 몇 TOTT인지: SOL 달러 시세 ÷ TOTT 달러 시세
function tottPerSol() {
  const price = rates();
  const tottUsdt = price.tottKrw / price.usdKrw;
  return tottUsdt > 0 ? SOL_USDT / tottUsdt : 0;
}

function fillAmounts() {
  const sol = Number(String(state.fillSol).replace(/,/g, ""));
  const safe = Number.isFinite(sol) ? Math.max(0, sol) : 0;
  return { sol: safe, tott: Number((safe * tottPerSol()).toFixed(6)) };
}

function fillReady() {
  const { sol } = fillAmounts();
  return sol >= FILL_MIN_SOL && sol <= currentWallet().sol;
}

function fillHint() {
  const { sol } = fillAmounts();
  if (!sol || sol < FILL_MIN_SOL) return `최소 ${FILL_MIN_SOL} SOL부터 바꿀 수 있어요.`;
  if (sol > currentWallet().sol) return "보유한 SOL보다 많아요.";
  return "";
}

function fillRateLine() {
  const { at } = rates();
  const when = at ? ` · ${clockText(new Date(at)).slice(11)} 기준` : "";
  return `1 SOL ≈ ${tottText(tottPerSol())} TOTT${when}`;
}

function setFillSol(amount) {
  const value = Math.max(0, Math.min(currentWallet().sol, Number(amount) || 0));
  state.fillSol = value ? String(Number(value.toFixed(4))) : "";
}

// 받기: TOTT를 지갑 주소로 바로 받는다(거래소·다른 지갑에서 송금). TOTT가 0일 때의 기본 경로.
function receivePage() {
  const w = currentWallet();
  const action = state.walletReturn
    ? `<button class="primary ex-confirm" type="button" data-ex-return>결제로 돌아가기</button>`
    : `<button class="primary ex-confirm" type="button" data-nav="wallet">지갑으로 가기</button>`;
  return `
    ${topBar(`TOTT 받기`, { back: `wallet`, label: "지갑", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar" })}
    <div class="scroll light ex-form rcv">
      <p class="ex-intro">거래소나 다른 지갑에서 아래 주소로 TOTT를 보내면 이 지갑에 들어와요.</p>
      ${walletPicker()}
      <section class="ex-card rcv-card">
        <div class="rcv-qr" aria-hidden="true">${icon("qr")}</div>
        <p class="rcv-label">${esc(w.name || "지갑")} 주소 · Solana</p>
        <p class="rcv-addr">${esc(w.full)}</p>
        <button type="button" class="rcv-copy" data-wallet-copy="${esc(w.full)}">${icon("copy")} 주소 복사</button>
      </section>
      <ul class="rcv-notes">
        <li>Solana 네트워크의 TOTT만 받을 수 있어요. 다른 네트워크로 보내면 돌려받을 수 없어요.</li>
        <li>입금은 보통 몇 분 안에 반영되고, 거래 내역에서 확인할 수 있어요.</li>
        <li>받은 TOTT는 교환하기에서 TP로 바꿔 결제에 써요.</li>
      </ul>
      ${action}
      <button class="rcv-alt" type="button" data-nav="fill">SOL이 있다면 TOTT로 채우기 ›</button>
    </div>
  `;
}

function fillForm() {
  const w = currentWallet();
  const { sol, tott } = fillAmounts();
  const ready = fillReady();
  return `
    ${topBar(`채우기`, { back: `wallet`, label: "지갑", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar" })}
    <div class="scroll light ex-form">
      <p class="ex-intro">지갑에 있는 솔라나(SOL)를 TOTT로 바꿔 채워요.</p>
      ${walletPicker()}
      <section class="ex-card">
        <div class="ex-line"><span>보유 SOL</span><strong class="ex-inline">${solText(w.sol)} <small>SOL</small></strong></div>
        <div class="ex-line"><span>보유 TOTT</span><strong class="ex-inline">${tottText(state.balance)} <small>TOTT</small></strong></div>
      </section>
      <div class="ex-head-row"><h2>사용할 SOL</h2></div>
      <section class="ex-card ex-box">
        <div class="ex-field">
          <span class="ex-field-head"><label for="fill-sol">보유 ${solText(w.sol)} SOL</label><button type="button" class="ex-max" data-fill-pct="100">최대</button></span>
          <span class="ex-input">
            <input id="fill-sol" data-field="fillSol" inputmode="decimal" placeholder="0" value="${esc(state.fillSol)}" aria-label="사용할 SOL" />
            <b>SOL</b>
          </span>
        </div>
        <div class="ex-big"><span>받을 TOTT</span><strong class="green" data-fill-get>+ ${tottText(tott)} TOTT</strong></div>
        <p class="ex-rate"><span class="ex-rate-label">현재 환율</span><span class="ex-rate-value" data-fill-rate>${esc(fillRateLine())} <button type="button" data-ex-refresh aria-label="환율 새로고침">${icon("refresh")}</button></span></p>
        <p class="ex-hint${sol > 0 && !ready ? " warn" : ""}${fillHint() ? "" : " is-empty"}" data-fill-hint>${icon("info")}<span>${esc(fillHint())}</span></p>
      </section>
      <section class="ex-card ex-preview">
        <div class="ex-line"><span>교환 후 TOTT</span><strong class="ex-inline" data-fill-after-tott>${tottText(state.balance + tott)} <small>TOTT</small></strong></div>
        <div class="ex-line"><span>교환 후 남은 SOL</span><strong class="ex-inline" data-fill-after-sol>${solText(Math.max(0, w.sol - sol))} <small>SOL</small></strong></div>
      </section>
      <button class="primary ex-confirm" type="button" data-fill-confirm ${ready ? "" : "disabled"}>TOTT로 바꾸기</button>
      <section class="ex-notice">
        <h3>${icon("info")} 채우기 안내 사항</h3>
        <ol>
          <li>솔라나 네트워크 수수료가 따로 들 수 있어요.</li>
          <li>SOL·TOTT 시세 변동으로 실제 받는 TOTT 수량이 달라질 수 있어요.</li>
          <li>바꾼 TOTT는 다시 SOL로 되돌릴 수 없어요.</li>
        </ol>
      </section>
    </div>
  `;
}

// 입력 중에는 전체 render 없이 미리보기·버튼만 갱신한다(포커스 유지).
function syncFillForm() {
  const { sol, tott } = fillAmounts();
  const w = currentWallet();
  const button = app.querySelector("[data-fill-confirm]");
  if (button) button.disabled = !fillReady();
  const hint = app.querySelector("[data-fill-hint]");
  if (hint) {
    const text = fillHint();
    hint.lastElementChild.textContent = text;
    hint.classList.toggle("warn", sol > 0 && !fillReady());
    hint.classList.toggle("is-empty", !text);
  }
  const get = app.querySelector("[data-fill-get]");
  if (get) get.textContent = `+ ${tottText(tott)} TOTT`;
  const afterTott = app.querySelector("[data-fill-after-tott]");
  if (afterTott) afterTott.firstChild.textContent = `${tottText(state.balance + tott)} `;
  const afterSol = app.querySelector("[data-fill-after-sol]");
  if (afterSol) afterSol.firstChild.textContent = `${solText(Math.max(0, w.sol - sol))} `;
}

function runFill() {
  if (!fillReady()) return false;
  const { sol, tott } = fillAmounts();
  const w = currentWallet();
  w.sol = Number((w.sol - sol).toFixed(6));
  state.balance = Number((state.balance + tott).toFixed(6));
  w.balance = state.balance;
  state.fills.unshift({ id: `FILL_${Date.now()}`, at: new Date().toISOString(), wallet: w.id, sol, tott });
  persistWallet();
  state.fillSol = "";
  return true;
}

// 사용 지갑(교환·채우기 공통): 지갑 종류는 Phantom으로 고정(줄 앞 로고가 그 표시), 연결된 Phantom 주소 중 하나만 고른다.
// 드롭다운은 거래 내역 화면의 지갑 선택(hist-pick)을 그대로 쓴다.
function walletPicker() {
  const w = currentWallet();
  const list = activeWallets();
  const open = Boolean(state.walletPick);
  return `
    <div class="hist-pick use-wallet${open ? " open" : ""}">
      <button type="button" class="hist-pick-btn" data-wallet-pick aria-expanded="${open ? "true" : "false"}">${pickerRow(w)}${WALLET_SVG.down}</button>
      ${open
        ? `<div class="hist-pick-list">${list.map((item) => `<button type="button" class="hist-pick-item${item.id === w.id ? " on" : ""}" data-wallet-pick-item="${esc(item.id)}">${pickerRow(item)}</button>`).join("")}</div>`
        : ""}
    </div>`;
}

// 사용 지갑을 바꾸면: 선택 지갑·TOTT/SOL 잔액 갱신, 입력값과 예상값 초기화. TP도 지갑마다 따로라 그 지갑 것으로 바뀐다.
function pickWallet(id) {
  if (!walletById(id)) return;
  state.walletId = id;
  syncBalance();
  persistWallet();
  state.exTott = "";
  state.exTp = "";
  state.fillSol = "";
  state.walletPick = false;
}

function exchangeForm() {
  const { tott, tp } = exchangeAmounts();
  const ready = exchangeReady();
  const tpMode = state.exMode === "tp";
  const amount = tpMode ? amountInputText(state.exTp, 0) : amountInputText(state.exTott, 6);
  const over = tott > state.balance;
  return `
    ${topBar(`TOTT · TP 교환`, { back: `wallet`, label: "지갑", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar" })}
    <div class="scroll light ex-form">
      <p class="ex-intro">토마톡 앱에 연동되어 있는 팬텀 지갑을 통해 TOTT를 TP로 교환할 수 있습니다.</p>
      ${walletPicker()}
      <section class="ex-card">
        <div class="ex-line"><span>보유 TOTT</span><strong class="ex-inline">${tottText(state.balance)} <small>TOTT</small></strong></div>
        <div class="ex-line"><span>보유 TP</span><strong class="ex-inline">${tpText(state.tp)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
      </section>
      ${state.balance > 0 ? "" : `
      <section class="ex-card ex-none">
        <h2>TOTT가 없어요</h2>
        <p>지갑 주소로 TOTT를 받은 뒤<br>TP로 교환할 수 있어요.</p>
        <button class="primary" type="button" data-go-receive>TOTT 받기</button>
      </section>`}
      <div class="ex-head-row"><h2>교환할 수량</h2>
        <div class="ex-mode" role="tablist">
          <button type="button" role="tab" class="${tpMode ? "" : "on"}" aria-selected="${!tpMode}" data-ex-mode="tott">TOTT 기준</button>
          <button type="button" role="tab" class="${tpMode ? "on" : ""}" aria-selected="${tpMode}" data-ex-mode="tp">TP 기준</button>
        </div>
      </div>
      <section class="ex-card ex-box${state.balance > 0 ? "" : " is-off"}">
        <div class="ex-field">
          <span class="ex-field-head"><label for="ex-amount">${tpMode ? "받고 싶은 TP" : "사용할 TOTT"} <small>1 TP = ₩1</small></label><button type="button" class="ex-max" data-ex-pct="100">최대</button></span>
          <span class="ex-input">
            <input id="ex-amount" data-field="exAmount" inputmode="${tpMode ? "numeric" : "decimal"}" placeholder="0" value="${esc(amount)}" />
            <b>${tpMode ? "TP" : "TOTT"}</b>
          </span>
        </div>
        <p class="ex-rate"><span class="ex-rate-label">현재 환율</span><span class="ex-rate-value" data-ex-rate>${esc(exchangeRateLine())} <button type="button" data-ex-refresh aria-label="환율 새로고침">${icon("refresh")}</button></span></p>
        <p class="ex-hint${tott > 0 && !ready ? " warn" : ""}${exchangeHint() ? "" : " is-empty"}" data-ex-hint>${icon("info")}<span>${esc(exchangeHint())}</span></p>
      </section>
      <div class="ex-head-row"><h2>교환 예상</h2></div>
      <section class="ex-card ex-preview">
        <div class="ex-line"><span>받을 TP</span><strong class="green ex-inline" data-ex-get>+ ${tpText(tp)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
        <div class="ex-line"><span>교환 후 TP</span><strong class="ex-inline" data-ex-after-tp>${tpText(state.tp + tp)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
        <div class="ex-line ex-group"><span>사용할 TOTT</span><strong class="ex-inline" data-ex-use>- ${tottText(tott)} <small>TOTT</small></strong></div>
        <div class="ex-line"><span>교환 후 TOTT</span><strong class="ex-inline" data-ex-after-tott>${over ? "—" : tottText(Number((state.balance - tott).toFixed(6)))} <small>TOTT</small></strong></div>
      </section>
      <section class="ex-notice">
        <h3>${icon("info")} 교환 안내 사항</h3>
        <ol>
          <li>최소 변경 가능한 금액은 ${EXCHANGE_MIN} TOTT에요.</li>
          <li>최소 변경 수량보다 적을 경우 교환이 되지 않아요.</li>
          <li>실시간 TOTT 가격 변동으로 인해 실제 지급 TP 수량이 달라질 수 있어요.</li>
          <li>TP 교환 비율은 KRW와 1:1로 맞춰져 있어요.</li>
          <li>한번 교환된 TP는 다시 TOTT로 변경할 수 없어요.</li>
          <li>지갑별 TOTT 수량과 TP 수량이 다르므로 확인을 잘해주세요.</li>
          <li>지갑에 보유한 TP는 다른 지갑으로 이동이 불가능해요.</li>
        </ol>
      </section>
    </div>
    <div class="buy light-buy ex-buy"><button class="primary" type="button" data-ex-confirm ${ready ? "" : "disabled"}>교환하기</button></div>
  `;
}

// 교환 확인 시트: 교환은 되돌릴 수 없어서 [교환하기]를 누르면 수량·지갑을 한 번 더 보여 주고 묻는다.
function exchangeConfirmSheet() {
  if (!state.exConfirm || state.screen !== "exchange-form" || !exchangeReady()) return "";
  const { tott, tp } = exchangeAmounts();
  const w = currentWallet();
  return `
    <div class="sheet-bg">
      <div class="sheet light-sheet ex-sheet">
        <span class="sheet-grab"></span>
        <h2>이대로 교환할까요?</h2>
        <section class="ex-card ex-preview">
          <div class="ex-line"><span>사용할 TOTT</span><strong class="ex-inline">- ${tottText(tott)} <small>TOTT</small></strong></div>
          <div class="ex-line"><span>받을 TP</span><strong class="green ex-inline">+ ${tpText(tp)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
          <div class="ex-line ex-group"><span>지갑</span><strong class="ex-wallet">${esc(w.name)}<small>${esc(shortAddr(w.full))}</small></strong></div>
        </section>
        <p class="ex-sheet-note">${icon("info")}<span>교환된 TP는 다시 TOTT로 바꿀 수 없고, 다른 지갑으로 옮길 수 없어요.</span></p>
        <button class="primary" type="button" data-ex-run>교환하기</button>
        <button class="ghost" type="button" data-sheet-close>취소</button>
      </div>
    </div>`;
}

// 입력 중에는 전체 render 없이 반대쪽 값·예상·버튼만 갱신한다(포커스 유지).

function syncExchangeForm() {
  if (state.exMode === "tp") {
    const tp = Number(String(state.exTp).replace(/,/g, ""));
    const safe = Number.isFinite(tp) && tp > 0 ? tp : 0;
    let tott = safe ? tpToTott(safe) : 0;
    if (tott > state.balance && safe <= Math.floor(state.balance * tpPerTott())) tott = state.balance;
    state.exTott = tott ? String(Number(tott.toFixed(6))) : "";
  } else {
    const { tp } = exchangeAmounts();
    state.exTp = tp ? tpText(tp) : "";
  }
  const { tott, tp } = exchangeAmounts();
  const set = (selector, text) => {
    const node = app.querySelector(selector);
    if (node) node.firstChild.textContent = text;
  };
  const button = app.querySelector("[data-ex-confirm]");
  if (button) button.disabled = !exchangeReady();
  const hint = app.querySelector("[data-ex-hint]");
  if (hint) {
    const text = exchangeHint();
    hint.lastElementChild.textContent = text;
    hint.classList.toggle("warn", tott > 0 && !exchangeReady());
    hint.classList.toggle("is-empty", !text);
  }
  set("[data-ex-get]", `+ ${tpText(tp)} `);
  set("[data-ex-after-tp]", `${tpText(state.tp + tp)} `);
  set("[data-ex-use]", `- ${tottText(tott)} `);
  set("[data-ex-after-tott]", `${tott > state.balance ? "—" : tottText(Number((state.balance - tott).toFixed(6)))} `);
}

function setExchangeTott(amount) {
  const value = Math.max(0, Math.min(state.balance, Number(amount) || 0));
  state.exTott = value ? String(Number(value.toFixed(6))) : "";
  // TP 표기는 내림: 반올림해 올리면 보유 TOTT보다 많은 TP가 적혀 "최대"가 보유량을 넘는 것처럼 보인다
  state.exTp = value ? tpText(Math.floor(value * tpPerTott())) : "";
}

function runExchange() {
  if (!exchangeReady()) return false;
  const { tott, tp } = exchangeAmounts();
  state.balance = Number((state.balance - tott).toFixed(6));
  currentWallet().balance = state.balance;
  state.tp += tp;
  state.exchanges.unshift({
    id: `EX_${Date.now()}`,
    at: new Date().toISOString(),
    wallet: currentWallet().id,
    tott,
    tp,
    tpAfter: state.tp,
  });
  persistWallet();
  state.exTott = "";
  state.exTp = "";
  return true;
}

// 교환 완료 화면: 결제 시트로 바로 돌아가지 않고 받은 TP·남은 TOTT·환율을 먼저 보여 준다.

function exchangeDone() {
  const done = state.exDone;
  if (!done) return exchangeForm();
  const wallet = walletById(done.wallet) || currentWallet();
  const at = new Date(done.at);
  const when = `${at.getFullYear()}.${pad2(at.getMonth() + 1)}.${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const action = state.walletReturn
    ? `<button class="primary ex-confirm" type="button" data-ex-return>결제로 돌아가기</button>`
    : `<button class="primary ex-confirm" type="button" data-nav="wallet">지갑으로 가기</button>`;
  return `
    ${topBar(`교환 완료`, { back: `wallet`, label: "지갑", right: `<span class="bar-spacer" aria-hidden="true"></span>`, cls: "light-bar" })}
    <div class="scroll light ex-form ex-done">
      <div class="ex-done-head">
        <span class="ex-done-mark" aria-hidden="true">${icon("check")}</span>
        <h2>교환이 완료됐어요</h2>
        <p>${tottText(done.tott)} TOTT를 ${tpText(done.tp)} TP로 바꿨어요.</p>
      </div>
      <section class="ex-card ex-preview">
        <div class="ex-line"><span>받은 TP</span><strong class="green ex-inline">+ ${tpText(done.tp)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
        <div class="ex-line"><span>보유 TP</span><strong class="ex-inline">${tpText(done.tpAfter)} <span class="coin-mark tp" aria-hidden="true">TP</span></strong></div>
        <div class="ex-line ex-group"><span>사용한 TOTT</span><strong class="ex-inline">${tottText(done.tott)} <small>TOTT</small></strong></div>
        <div class="ex-line"><span>남은 TOTT</span><strong class="ex-inline">${tottText(done.balanceAfter)} <small>TOTT</small></strong></div>
      </section>
      <section class="ex-card ex-done-meta">
        <div class="ex-line"><span>적용 환율</span><strong>${esc(done.rate)}</strong></div>
        <div class="ex-line"><span>지갑</span><strong class="ex-wallet">${esc(wallet.name || "")}<small>${esc(shortAddr(wallet.full))}</small></strong></div>
        <div class="ex-line"><span>교환 시각</span><strong>${when}</strong></div>
      </section>
      <p class="ex-done-note">${icon("info")}<span>교환된 TP는 다시 TOTT로 바꿀 수 없어요.</span></p>
      ${action}
      <button class="ex-done-more" type="button" data-nav="exchange-history">거래 내역 보기</button>
    </div>
  `;
}

// 지갑·교환에서 결제 시트로 돌아간다(슬라이드 18 "연결 후 현재 결제 화면으로 돌아옵니다").

function returnToSheet() {
  const back = state.walletReturn;
  state.walletReturn = null;
  if (!back) {
    state.screen = "wallet";
    return;
  }
  state.productId = back.productId;
  state.sheet = back.sheet;
  state.screen = "detail";
  state.tab = "home";
}

let clockTimer = 0;

function armClock() {
  window.clearInterval(clockTimer);
  if (!document.querySelector("[data-clock]")) return;
  clockTimer = window.setInterval(() => {
    const node = document.querySelector("[data-clock]");
    if (!node) {
      window.clearInterval(clockTimer);
      return;
    }
    node.textContent = clockText();
  }, 1000);
}

// ---- 이용 가이드 (슬라이드 25) ----

// 이용 가이드 4장. 그림 대신 실제 화면 요소(타일·결제 시트·포장·보유 카드 격자)를 CSS로 움직인다.
// 가이드 시청 보상(슬라이드 24 "필수! 시청 이후 보상"). 기획서에 금액이 없어 임시로 1,000 TP. 첫 완주 한 번만 준다.
const GUIDE_REWARD_TP = 1000;

const GUIDE_PAGES = [
  {
    demo: "pick",
    title: "앨범을 고르고 뽑기",
    body: "목록에서 앨범을 고르고 수량을 선택한 뒤\n마음에 드는 카드를 한 개 골라 주세요.",
  },
  {
    demo: "pay",
    title: "TP로 결제하기",
    body: "지갑이 연결되어 있지 않다면 먼저 연결해 주세요.\n지갑에서 TOTT를 TP로 바꾼 뒤 결제해요.",
  },
  {
    demo: "open",
    title: "포장을 밀어 열기",
    body: "포장을 손가락으로 밀어 열어 주세요.\n나온 카드는 드래그해 앞뒤를 볼 수 있어요.",
  },
  {
    demo: "album",
    title: "보유카드함에 보관",
    body: "뽑은 카드는 보유카드함에서 언제든 볼 수 있어요.\n같은 카드는 장수로 함께 표시돼요.",
  },
];

function fingerIcon() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8h8.5a1.5 1.5 0 0 1 0 3h-7.5"></path><path d="M13.5 11h2a1.5 1.5 0 0 1 0 3h-2.5"></path><path d="M14.5 14a1.5 1.5 0 0 1 0 3h-1.5"></path><path d="M13.5 17a1.5 1.5 0 1 1 0 3h-4.5a6 6 0 0 1 -6 -6v-2v.208a6 6 0 0 1 2.7 -5.012l.3 -.196q .718 -.468 5.728 -3.286a1.5 1.5 0 0 1 2.022 .536c.44 .734 .325 1.674 -.28 2.28l-1.47 1.47"></path></svg>`;
}

function demoScene(kind) {
  const finger = `<span class="demo-finger" aria-hidden="true">${fingerIcon()}</span>`;
  const demoPacks = (PRODUCTS || []).slice(0, 2);
  const demoCover = (demoPacks[0] && demoPacks[0].cover) || CARD_FRONT_FX;
  const demoFronts = (PRODUCTS || [])
    .flatMap((pack) => (pack.cards || []).slice(0, 2).map((card) => card.front))
    .filter(Boolean)
    .slice(0, 6);
  if (kind === "pick") {
    // 목록에서 앨범을 누르면 포장 5개가 부채꼴로 펼쳐지고, 그중 하나를 고른다.
    // 홈의 일반(선반 캐러셀) 두 줄을 축소해서 보여준다.
    const rows = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).slice(0, 2).map(shelfFlowRow).join("");
    return `
      <div class="demo demo-pick" aria-hidden="true">
        <div class="demo-screen demo-list">
          <span class="demo-list-head">일반 랜덤</span>
          <div class="demo-rows">${rows}</div>
        </div>
        <div class="demo-screen demo-deck">
          <span class="demo-deck-hint">한 장을 선택하세요</span>
          ${[0, 1, 2, 3, 4].map((index) => `<img class="demo-deck-card d${index}" src="${DECK_PACK}" alt="" />`).join("")}
        </div>
        ${finger}
      </div>`;
  }
  if (kind === "pay") {
    // 지갑 연결이 먼저다. 연결 시트 → 연결 뒤 결제 시트 순으로 보여 준다.
    return `
      <div class="demo demo-pay" aria-hidden="true">
        <img class="demo-bg" src="${demoCover}" alt="" />
        <div class="demo-sheet demo-sheet-wallet">
          <i class="demo-grab"></i>
          <b class="demo-need">지갑 연결이 필요해요</b>
          <small>포토카드는 TP로 결제해요.<br>지갑을 연결하면 결제를 계속할 수 있어요.</small>
          <span class="demo-btn">지갑 연결하기</span>
        </div>
        <div class="demo-sheet demo-sheet-pay">
          <i class="demo-grab"></i>
          <span class="demo-linked"><i>✓</i>지갑 연결됨 · TOTT → TP 교환 가능</span>
          <div><span>현재가격</span><b>8,000 TP</b></div>
          <div><span>보유</span><b>50,000 TP</b></div>
          <div><span>차감 후 남은 잔액</span><b>42,000 TP</b></div>
          <span class="demo-btn">결제하기</span>
        </div>
        ${finger}
      </div>`;
  }
  if (kind === "open") {
    const overs = [1, 2, 3, 4].map((index) => `<img class="demo-over o${index}" src="tears/method-1/over-${index}.png?v=1" alt="" />`).join("");
    const openFront = demoFronts[0] || "";
    return `
      <div class="demo demo-open" aria-hidden="true">
        <div class="demo-pack">
          <img class="demo-base" src="tears/base.png?v=1" alt="" />
          ${overs}
          <img class="demo-shell" src="tears/over-5.png?v=3" alt="" />
        </div>
        <span class="demo-card"><img src="${photo(openFront)}" alt="" /><span class="prism"></span></span>
        ${finger}
      </div>`;
  }
  return `
    <div class="demo demo-album" aria-hidden="true">
      <div class="demo-chips"><b>전체</b><span>CORTIS</span><span>BLACKPINK</span></div>
      <div class="demo-grid">
        ${demoFronts.map((file, index) => `<span style="--d:${index * 0.3}s"><img src="${photo(file)}" alt="" />${index === 0 ? `<i>2장</i>` : ""}</span>`).join("")}
      </div>
    </div>`;
}

function guidePages() {
  return `
    <div class="guide-rail" data-guide-rail>
      ${GUIDE_PAGES.map((page, index) => `
        <section class="guide-page" data-guide-page="${index}">
          <span class="guide-step">${index + 1} / ${GUIDE_PAGES.length}</span>
          ${demoScene(page.demo)}
          <h2>${esc(page.title)}</h2>
          <p>${esc(page.body)}</p>
        </section>`).join("")}
    </div>
    <div class="guide-dots" data-guide-dots>${GUIDE_PAGES.map((_, index) => `<i class="${index === state.guidePage ? "on" : ""}"></i>`).join("")}</div>`;
}

// 첫 진입에서는 마지막 장까지 봐야 '시작하기'가 켜지고 건너뛸 수 없다. 다시 볼 때는 언제든 닫는다.
function guide(firstRun) {
  const last = state.guidePage >= GUIDE_PAGES.length - 1;
  const action = firstRun
    ? (state.guideSeen
      ? `<button class="primary" type="button" data-guide-start>시작하기</button>`
      : `<button class="primary" type="button" data-guide-next>다음</button>`)
    : (last
      ? `<button class="primary" type="button" data-guide-close>확인</button>`
      : `<button class="primary" type="button" data-guide-next>다음</button>`);
  const rewardLeft = !loadOnboard().guideRewardAt;
  const note = firstRun
    ? (state.guideSeen
      ? (rewardLeft ? `<p class="guide-note">시청 완료! 시작하기를 누르면 ${tpText(GUIDE_REWARD_TP)} TP 보상을 받아요.</p>` : "")
      : `<p class="guide-note">${rewardLeft ? `이용 가이드 끝까지 확인하고 ${tpText(GUIDE_REWARD_TP)} TP 받으세요.` : "가이드를 끝까지 확인해야 서비스를 이용할 수 있어요."}</p>`)
    : "";
  const header = firstRun
    ? `<header class="bar"><h1>포토카드 이용 가이드</h1></header>`
    : `
      ${topBar(`포토카드 이용 가이드`)}`;
  return `
    ${header}
    <div class="guide-body">
      ${guidePages()}
    </div>
    <div class="buy guide-foot">
      ${note}
      ${action}
    </div>
  `;
}

function armGuide() {
  const rail = document.querySelector("[data-guide-rail]");
  if (!rail || rail.dataset.bound) return;
  rail.dataset.bound = "1";
  const width = () => rail.clientWidth || 1;
  if (state.guidePage > 0) rail.scrollLeft = width() * state.guidePage;
  let timer = 0;
  rail.addEventListener("scroll", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const index = Math.max(0, Math.min(GUIDE_PAGES.length - 1, Math.round(rail.scrollLeft / width())));
      const reachedEnd = index === GUIDE_PAGES.length - 1;
      const changed = index !== state.guidePage || (reachedEnd && !state.guideSeen);
      state.guidePage = index;
      if (reachedEnd) state.guideSeen = true;
      if (changed) render();
    }, 60);
  }, { passive: true });
}

function nextGuidePage() {
  const rail = document.querySelector("[data-guide-rail]");
  const next = Math.min(GUIDE_PAGES.length - 1, state.guidePage + 1);
  if (!rail) {
    state.guidePage = next;
    if (next === GUIDE_PAGES.length - 1) state.guideSeen = true;
    render();
    return;
  }
  rail.scrollTo({ left: rail.clientWidth * next, behavior: "smooth" });
}

// ---- 첫 진입 (슬라이드 3~6) ----

// 스플래시: 검은 우주 배경 위에 무지개 궤도, 골드 엠블럼, 미스터리 포장, 떠다니는 포토카드(2026-10-23 시안).
function splash() {
  // 떠다니는 카드: 실물 포토카드 한 장과 유리 느낌의 "?" 카드들
  // 실루엣 카드: 사진 대신 여자·남자 가수 실루엣만 보여준다
  const silhouette = (cls, who) => who === "f"
    ? `<span class="mys-card sil ${cls}"><svg viewBox="0 0 60 92" aria-hidden="true"><path d="M30 10C20 10 15 19 15 31c0 8-2 16-5 25l4 2c4-8 5-15 5-19 2 4 6 7 11 7s9-3 11-7c0 4 1 11 5 19l4-2c-3-9-5-17-5-25 0-12-5-21-15-21z"/><path d="M24 45v11C14 59 6 68 6 92h48c0-24-8-33-18-36V45z"/></svg><small>TOMATOK</small></span>`
    : `<span class="mys-card sil ${cls}"><svg viewBox="0 0 60 92" aria-hidden="true"><circle cx="30" cy="27" r="12.5"/><path d="M24 36v14C12 53 4 64 4 92h52c0-28-8-39-20-42V36z"/></svg><small>TOMATOK</small></span>`;
  const mystery = (cls) => `<span class="mys-card back ${cls}"><b>?</b><i class="mys-q-star"></i><small>TOMATOK</small></span>`;
  const sparks = [1, 2, 3, 4, 5, 6].map((index) => `<i class="mys-spark s${index}"></i>`).join("");
  return `
    <div class="splash splash-mystery">
      <div class="mys-stage" aria-hidden="true">
        <div class="mys-stars a"></div>
        <div class="mys-stars b"></div>
        <div class="mys-stars c"></div>
        <img class="mys-orbit" src="/assets/splash/orbit.png?v=2" alt="" draggable="false" decoding="async" fetchpriority="low" />
        ${mystery("c3 far")}
        ${mystery("c4 far")}
        ${silhouette("c1", "f")}
        ${mystery("c2")}
        ${silhouette("c5", "m")}
        <div class="mys-pack"><div class="mys-pack-float"><img class="mys-pack-front" src="${DECK_PACK}" alt="" draggable="false" decoding="async" /><img class="mys-pack-back" src="${DECK_BACK}" alt="" draggable="false" decoding="async" fetchpriority="low" /><img class="mys-tear t1" src="tears/method-1/over-1.png?v=1" alt="" draggable="false" decoding="async" fetchpriority="low" /><img class="mys-tear t2" src="tears/method-1/over-2.png?v=1" alt="" draggable="false" decoding="async" fetchpriority="low" /><i class="mys-gloss"></i></div></div>
        ${sparks}
        <img class="mys-emblem" src="/assets/splash/emblem-chrome.png?v=2" alt="TOMATOK PHOTOCARD" draggable="false" decoding="async" />
        <i class="mys-emblem-shine"></i>
      </div>
      <button class="primary splash-go" type="button" data-boot-next="push">시작하기</button>
      <p class="splash-foot">ⓒ Copyright, ${new Date().getFullYear()} <b>NEEDSPERSAND</b></p>
    </div>`;
}

function consentWhen(iso) {
  const date = iso ? new Date(iso) : new Date();
  return `${date.getFullYear()}년 ${pad2(date.getMonth() + 1)}월 ${pad2(date.getDate())}일 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

// 첫 진입 팝업(슬라이드 4~6)은 토마톡 기본 모달과 같은 바텀시트로 띄운다.
function bootSheet({ kicker, iconName, badge, title, body, primary, secondary, extra = "" }) {
  const mark = badge
    ? `<span class="boot-badge ${badge === "x" ? "no" : "ok"}" aria-hidden="true">${icon(badge)}</span>`
    : "";
  return `
    <div class="sheet-bg boot-bg">
      <div class="sheet boot-sheet">
        <span class="sheet-grab"></span>
        <p class="boot-kicker">${esc(kicker)}</p>
        <span class="boot-icon" aria-hidden="true">${icon(iconName)}${mark}</span>
        <h2 class="boot-title">${title}</h2>
        ${body ? `<p class="boot-copy">${body}</p>` : ""}
        ${extra}
        ${primary}
        ${secondary}
      </div>
    </div>`;
}

function bootModal() {
  const saved = loadOnboard();
  if (state.boot === "push") {
    return bootSheet({
      kicker: "PUSH 알림",
      iconName: "bell",
      title: "‘토마톡’에서<br>PUSH 알림을 보내고자 합니다.",
      body: "새 상품과 뽑기 소식을 알려드려요.",
      primary: `<button type="button" class="primary" data-push="yes">허용</button>`,
      secondary: `<button type="button" class="boot-link" data-push="no">허용 안 함</button>`,
    });
  }
  if (state.boot === "marketing") {
    return bootSheet({
      kicker: "마케팅 수신 동의",
      iconName: "megaphone",
      title: "‘TOMATOK’ 마케팅 수신<br>동의를 하시겠습니까?",
      body: "이벤트와 혜택 안내를 받아요.",
      primary: `<button type="button" class="primary" data-marketing="yes">허용</button>`,
      secondary: `<button type="button" class="boot-link" data-marketing="no">허용 안 함</button>`,
    });
  }
  if (state.boot === "reward") {
    return bootSheet({
      kicker: "이용자 가이드 보상",
      iconName: "coins",
      badge: "check",
      title: `가이드 시청 완료!<br>${tpText(GUIDE_REWARD_TP)} TP를 드렸어요.`,
      body: "지급된 TP는 지갑에서 확인하고<br>포토카드 뽑기에 바로 쓸 수 있어요.",
      extra: `
        <dl class="boot-facts boot-consent">
          <div><dt>보상</dt><dd>+ ${tpText(GUIDE_REWARD_TP)} TP</dd></div>
          <div><dt>보유 TP</dt><dd>${tpText(state.tp)} TP</dd></div>
        </dl>`,
      primary: `<button type="button" class="primary" data-boot-next="done">확인</button>`,
      secondary: "",
    });
  }
  if (state.boot === "consent") {
    const agreed = Boolean(saved.marketing);
    return bootSheet({
      kicker: "마케팅 Push 알림 동의 안내",
      iconName: "bell",
      badge: agreed ? "check" : "x",
      title: agreed ? "마케팅 Push 수신이 완료됐어요." : "마케팅 Push 거부 처리가 완료됐어요.",
      body: "Push 알림 동의 상태는 우측 상단 메뉴<br>마이 페이지 &gt; 환경설정 &gt; 내 기본정보 설정에서<br>변경 하실 수 있습니다.",
      extra: `
        <dl class="boot-facts boot-consent">
          <div><dt>전송자</dt><dd>TOMATOK</dd></div>
          <div><dt>처리 일시</dt><dd>${esc(consentWhen(saved.decidedAt))}</dd></div>
          <div><dt>처리 내용</dt><dd>${agreed ? "수신 완료" : "거부 처리 완료"}</dd></div>
        </dl>`,
      primary: `<button type="button" class="primary" data-boot-next="guide">확인</button>`,
      secondary: "",
    });
  }
  return "";
}

function bootView() {
  if (state.boot === "guide") return guide(true);
  if (state.boot === "reward") return home() + bootModal();
  return splash() + bootModal();
}

function render() {
  const item = product(state.productId);
  let view = home();
  if (state.boot !== "done") view = bootView();
  else if (state.screen === "detail" && item) view = detail(item);
  else if (state.screen === "card") view = ownedDetail();
  else if (state.screen === "open" && state.openPhase === "deck") view = cardDeck();
  else if (state.screen === "open" && state.openPhase === "pack") view = sealedPack();
  else if (state.screen === "open" && state.openPhase === "spread") view = cardSpread();
  else if (state.screen === "result" || state.screen === "open") view = result();
  else if (state.screen === "wished") view = wished();
  else if (state.screen === "purchases") view = purchases();
  else if (state.screen === "guide") view = guide(false);
  else if (state.screen === "wallet") view = wallet();
  else if (state.screen === "wallet-manage") view = walletManage();
  else if (state.screen === "exchange-history") view = exchangeHistory();
  else if (state.screen === "exchange-done") view = exchangeDone();
  else if (state.screen === "exchange-form") view = exchangeForm();
  else if (state.screen === "fill") view = fillForm();
  else if (state.screen === "receive") view = receivePage();
  else if (state.tab === "track" || state.screen === "track") view = state.shipmentId ? shipmentDetail() : tracking();
  else if (state.tab === "album") view = album();
  else if (state.tab === "ship" || state.screen === "ship") view = ship();
  else if (state.screen === "artists") view = artistsPage();
  else if (state.screen === "rare-list") view = rareListPage();
  else if (state.screen === "normal-list") view = normalListPage();
  else if (state.screen === "artist") view = artistPage();
  else if (state.screen === "notice") view = notices();
  else if (state.screen === "settings") view = settings();
  else if (SUPPORT_PAGES[state.screen]) view = supportPage(state.screen);
  else if (state.screen === "inquiry") view = inquiryPage();
  app.innerHTML = view + drawer() + sheet() + walletSheet() + exchangeConfirmSheet() + walletRenameModal() + (state.toast ? `<p class="toast">${esc(state.toast)}</p>` : "");
  blurFronts();
  protectFronts();
  startBanner();
  startMidBanner();
  startRareRail();
  armCoverflows();
  mountPostcode();
  armDeck();
  armOpenCut();
  armSpread();
  bgmSync();
  armResultCarousel();
  armWalletRail();
  armWalletDrag();
  armClock();
  armGuide();
}

app.addEventListener("click", (event) => {
  const open = event.target.closest("[data-open]");
  if (open && (open.dataset.drag === "1" || open.querySelector("[data-flow]")?.dataset.drag === "1")) return;
  const back = event.target.closest("[data-back]");
  if (event.target.closest("[data-rare-more]")) {
    state.rareShown = Math.max(rarePageSize(), state.rareShown || 0) + rarePageSize();
    render();
    return;
  }
  if (event.target.closest("[data-normal-more]")) {
    state.normalShown = Math.max(normalPageSize(), state.normalShown || 0) + normalPageSize();
    render();
    return;
  }
  const noticeOpen = event.target.closest("[data-notice-open]");
  if (noticeOpen) {
    state.noticeOpen = Number(noticeOpen.dataset.noticeOpen);
    render();
    document.querySelector(".scroll")?.scrollTo(0, 0);
    return;
  }
  const buy = event.target.closest("[data-buy]");
  const pay = event.target.closest("[data-pay]");
  const again = event.target.closest("[data-again]");
  const openOk = event.target.closest("[data-open-ok]");
  const request = event.target.closest("[data-request]");
  const artist = event.target.closest("[data-artist]");
  const dot = event.target.closest("[data-dot]");
  const addressNew = event.target.closest("[data-address-new]");
  const addressDefault = event.target.closest("[data-address-default]");
  const addressSave = event.target.closest("[data-address-save]");
  const addressPick = event.target.closest("[data-address]");
  const region = event.target.closest("[data-region]");
  const postcodeClose = event.target.closest("[data-postcode-close]");
  const postcode = event.target.closest("[data-postcode]");
  const cardHit = event.target.closest("[data-card]");
  const purchaseAlbum = event.target.closest("[data-purchase-album]");
  const purchaseRange = event.target.closest("[data-purchase-range]");
  const walletConnect = event.target.closest("[data-wallet-connect]");
  const sheetClose = event.target.closest("[data-sheet-close]");
  const walletBackdrop = event.target.classList.contains("modal-bg");
  const profile = event.target.closest("[data-profile]");
  const catalogSearch = event.target.closest("[data-catalog-search]");
  const catalogSearchClose = event.target.closest("[data-catalog-search-close]");
  const catalogChip = event.target.closest("[data-catalog]");
  const excludeSold = event.target.closest("[data-exclude-sold]");
  const drawerOpen = event.target.closest("[data-drawer]");
  const drawerClose = event.target.closest("[data-drawer-close]");
  const menuGroupHit = event.target.closest("[data-menu-group]");
  const nav = event.target.closest("[data-nav]");
  const searchOpenBtn = event.target.closest("[data-search]");
  const searchClose = event.target.closest("[data-search-close]");
  const albumSearchOpen = event.target.closest("[data-album-search]");
  const albumSearchClose = event.target.closest("[data-album-search-close]");
  const consentHit = event.target.closest("[data-consent]");
  const wish = event.target.closest("[data-wish]");
  const share = event.target.closest("[data-share]");
  const shipmentHit = event.target.closest("[data-shipment]");
  const trackCopy = event.target.closest("[data-track-copy]");
  const trackStatus = event.target.closest("[data-track-status]");
  const openSkip = event.target.closest("[data-open-skip]");
  const resultClose = event.target.closest("[data-result-close]");
  const soon = event.target.closest("[data-soon]");
  const bootNext = event.target.closest("[data-boot-next]");
  const pushPick = event.target.closest("[data-push]");
  const marketingPick = event.target.closest("[data-marketing]");
  const guideNext = event.target.closest("[data-guide-next]");
  const guideStart = event.target.closest("[data-guide-start]");
  const guideClose = event.target.closest("[data-guide-close]");
  const walletPickBtn = event.target.closest("[data-wallet-pick]");
  const walletPickItem = event.target.closest("[data-wallet-pick-item]");
  const fillPct = event.target.closest("[data-fill-pct]");
  const fillConfirm = event.target.closest("[data-fill-confirm]");
  const exReturn = event.target.closest("[data-ex-return]");
  const faqCat = event.target.closest("[data-faq-cat]");
  const inqWrite = event.target.closest("[data-inq-write]");
  const inqOpen = event.target.closest("[data-inq-open]");
  const inqCat = event.target.closest("[data-inq-cat]");
  const inqSubmit = event.target.closest("[data-inq-submit]");
  const inqBack = event.target.closest("[data-inq-back]");
  const inqDelete = event.target.closest("[data-inq-delete]");
  const exRefresh = event.target.closest("[data-ex-refresh]");
  const exDateClear = event.target.closest("[data-ex-date-clear]");
  const exPct = event.target.closest("[data-ex-pct]");
  const exMode = event.target.closest("[data-ex-mode]");
  const exConfirm = event.target.closest("[data-ex-confirm]");
  const exRun = event.target.closest("[data-ex-run]");
  const goExchange = event.target.closest("[data-go-exchange]");
  const goReceive = event.target.closest("[data-go-receive]");
  const walletLink = event.target.closest("[data-wallet-link]");
  const walletCopy = event.target.closest("[data-wallet-copy]");
  const walletCurrency = event.target.closest("[data-wallet-currency]");
  const ledgerFilter = event.target.closest("[data-ledger-filter]");
  const walletDot = event.target.closest("[data-wallet-dot]");
  const walletMenu = event.target.closest("[data-wallet-menu]");
  const walletMain = event.target.closest("[data-wallet-main]");
  const walletRename = event.target.closest("[data-wallet-rename]");
  const walletUnlink = event.target.closest("[data-wallet-unlink]");
  const walletRelink = event.target.closest("[data-wallet-relink]");
  const renameSave = event.target.closest("[data-rename-save]");
  const renameCancel = event.target.closest("[data-rename-cancel]");
  const walletAdd = event.target.closest("[data-wallet-add]");
  const historyPicker = event.target.closest("[data-history-picker]");
  const historyWalletPick = event.target.closest("[data-history-wallet]");
  const historyDay = event.target.closest("[data-history-day]");
  if (openOk) {
    if (state.openPhase !== "spread" && state.reveal.length > 1 && state.revealIndex < state.reveal.length - 1) {
      // 5장: 다음 포장을 고르러 돌아간다(연 카드는 위에 쌓인다)
      state.revealIndex += 1;
      beginOpen();
      return;
    }
    finishOpen();
  } else if (openSkip) {
    // SKIP과 개봉 화면의 ←: 남은 연출을 모두 건너뛰고 결과로 간다(Q12·Q13 기본값).
    if (state.screen !== "open") return;
    state.revealIndex = 0;
    finishOpen();
  } else if (resultClose) {
    // 닫기: 그 상품의 구매 화면(상세)으로 돌아간다(Q15 기본값).
    state.sheet = null;
    state.screen = "detail";
    state.tab = "home";
  } else if (walletDot) {
    scrollWalletRail(Number(walletDot.dataset.walletDot));
    return;
  } else if (walletMenu) {
    state.walletSheet = walletMenu.dataset.walletMenu;
  } else if (walletMain) {
    setMainWallet(walletMain.dataset.walletMain);
    state.walletSheet = null;
    toast("대표 지갑으로 설정했어요.");
  } else if (walletRename) {
    state.renameText = walletById(walletRename.dataset.walletRename)?.name || "";
    state.walletRename = walletRename.dataset.walletRename;
    state.walletSheet = null;
  } else if (walletUnlink) {
    const target = walletById(walletUnlink.dataset.walletUnlink);
    if (target) target.connected = false;
    syncBalance();
    persistWallet();
    state.walletSheet = null;
    toast("지갑 연결을 해제했어요.");
  } else if (walletRelink) {
    const target = walletById(walletRelink.dataset.walletRelink);
    if (target) target.connected = true;
    persistWallet();
    state.walletSheet = null;
    toast("지갑을 다시 연결했어요.");
  } else if (renameSave) {
    const name = String(state.renameText || "").trim();
    const target = walletById(state.walletRename);
    if (!name) {
      toast("지갑 이름을 입력해 주세요.");
    } else {
      if (target) target.name = name;
      persistWallet();
      state.walletRename = null;
      toast("이름을 바꿨어요.");
    }
  } else if (renameCancel || (state.walletRename && walletBackdrop)) {
    state.walletRename = null;
  } else if (walletAdd) {
    addMockWallet();
    toast("지갑을 추가했어요. (mock)");
  } else if (historyPicker) {
    state.historyPicker = !state.historyPicker;
  } else if (historyWalletPick) {
    state.historyWallet = historyWalletPick.dataset.historyWallet;
    state.historyPicker = false;
    state.historyOpen = null;
  } else if (historyDay) {
    const day = historyDay.dataset.historyDay;
    const open = historyOpenDays(historyGroups());
    state.historyOpen = open.includes(day) ? open.filter((item) => item !== day) : [...open, day];
  } else if (soon) {
    state.menuOpen = false;
    toast(`${soon.dataset.soon} 기능은 준비 중이에요.`);
  } else if (bootNext) {
    state.boot = bootNext.dataset.bootNext;
    if (state.boot === "guide") {
      state.guidePage = 0;
      state.guideSeen = false;
    }
  } else if (pushPick) {
    saveOnboard({ push: pushPick.dataset.push === "yes", decidedAt: new Date().toISOString() });
    state.boot = "marketing";
  } else if (marketingPick) {
    saveOnboard({ marketing: marketingPick.dataset.marketing === "yes", decidedAt: new Date().toISOString() });
    state.boot = "consent";
  } else if (guideNext) {
    nextGuidePage();
    return;
  } else if (guideStart) {
    if (!state.guideSeen) return;
    const now = new Date().toISOString();
    const reward = !loadOnboard().guideRewardAt;
    saveOnboard(reward ? { done: true, guideSeenAt: now, guideRewardAt: now } : { done: true, guideSeenAt: now });
    if (reward) {
      state.tp += GUIDE_REWARD_TP;
      persistWallet();
    }
    state.boot = reward ? "reward" : "done";
    state.screen = "home";
    state.tab = "home";
  } else if (guideClose) {
    state.screen = "home";
    state.tab = "home";
  } else if (goExchange) {
    // 결제 시트 → 지갑 교환 페이지 → 교환 뒤 시트로 복귀
    state.walletReturn = { productId: state.productId, sheet: state.sheet };
    state.sheet = null;
    state.exTott = "";
    state.exTp = "";
    state.exMode = "tott";
    state.screen = "exchange-form";
  } else if (goReceive) {
    // TOTT가 없을 때: 받기 화면(주소·복사). 결제에서 왔다면 돌아갈 시트를 기억한다.
    if (state.sheet) state.walletReturn = { productId: state.productId, sheet: state.sheet };
    state.sheet = null;
    state.screen = "receive";
  } else if (walletLink) {
    state.walletConnected = true;
    persistWallet();
    returnToSheet();
  } else if (walletCopy) {
    if (navigator.clipboard) navigator.clipboard.writeText(walletCopy.dataset.walletCopy).catch(() => {});
    toast("지갑 주소를 복사했어요.");
  } else if (walletCurrency) {
    state.walletCurrency = walletCurrency.dataset.walletCurrency;
  } else if (ledgerFilter) {
    state.ledgerFilter = ledgerFilter.dataset.ledgerFilter;
    state.historyOpen = null;
  } else if (walletPickBtn) {
    state.walletPick = !state.walletPick;
  } else if (walletPickItem) {
    pickWallet(walletPickItem.dataset.walletPickItem);
  } else if (fillPct) {
    setFillSol(currentWallet().sol * (Number(fillPct.dataset.fillPct) / 100));
  } else if (fillConfirm) {
    if (fillConfirm.disabled) return;
    const { tott } = fillAmounts();
    if (!runFill()) return;
    toast(`${tottText(tott)} TOTT를 채웠어요.`);
    state.screen = "wallet";
  } else if (exPct) {
    setExchangeTott(state.balance * (Number(exPct.dataset.exPct) / 100));
  } else if (exMode) {
    state.exMode = exMode.dataset.exMode === "tp" ? "tp" : "tott";
  } else if (exConfirm) {
    if (exConfirm.disabled || !exchangeReady()) return;
    state.exConfirm = true;
  } else if (exRun) {
    state.exConfirm = false;
    if (!runExchange()) return;
    state.exDone = { ...state.exchanges[0], balanceAfter: state.balance, rate: exchangeRateLine() };
    state.screen = "exchange-done";
  } else if (exReturn) {
    returnToSheet();
  } else if (faqCat) {
    state.faqCat = faqCat.dataset.faqCat;
  } else if (inqWrite) {
    state.inqView = "write";
    state.inqCat = INQUIRY_CATS[0];
    state.inqTitle = "";
    state.inqBody = "";
  } else if (inqOpen) {
    state.inqView = inqOpen.dataset.inqOpen;
  } else if (inqCat) {
    state.inqCat = inqCat.dataset.inqCat;
  } else if (inqBack) {
    state.inqView = "list";
  } else if (inqDelete) {
    saveInquiries(loadInquiries().filter((item) => item.id !== inqDelete.dataset.inqDelete));
    state.inqView = "list";
    toast("문의를 삭제했어요.");
  } else if (inqSubmit) {
    const title = String(state.inqTitle || "").trim();
    const body = String(state.inqBody || "").trim();
    if (!title || !body) return;
    const list = loadInquiries();
    list.unshift({ id: `INQ_${Date.now()}`, cat: state.inqCat || INQUIRY_CATS[0], title, body, at: new Date().toISOString(), answer: null, answeredAt: null });
    saveInquiries(list);
    state.inqView = "list";
    state.inqTitle = "";
    state.inqBody = "";
    toast("문의가 등록됐어요.");
  } else if (exRefresh) {
    fetchRates().then((ok) => {
      if (!ok) return;
      const line = app.querySelector("[data-ex-rate]");
      if (line) line.firstChild.textContent = `${exchangeRateLine()} `;
      const fillLine = app.querySelector("[data-fill-rate]");
      if (fillLine) fillLine.firstChild.textContent = `${fillRateLine()} `;
      if (state.screen === "exchange-form") syncExchangeForm();
      if (state.screen === "fill") syncFillForm();
    });
    toast("시세를 새로 불러왔어요.");
  } else if (exDateClear) {
    state.exDate = "";
    state.historyOpen = null;
  } else if (drawerOpen) {
    state.menuOpen = true;
  } else if (drawerClose) {
    state.menuOpen = false;
    state.menuGroups = { mypage: false, artist: false, support: false };
  } else if (menuGroupHit) {
    const id = menuGroupHit.dataset.menuGroup;
    state.menuGroups[id] = !state.menuGroups[id];
  } else if (nav) {
    if (state.midSuppress && nav.closest(".mid-slide")) {
      state.midSuppress = false;
      return;
    }
    const name = nav.dataset.nav;
    state.menuOpen = false;
    state.menuGroups = { mypage: false, artist: false, support: false };
    state.sheet = null;
    state.shipmentId = "";
    state.pickMode = false;
    state.picked = [];
    state.albumArtist = "all";
    state.albumSearch = false;
    state.albumQuery = "";
    if (name === "home") {
      state.tab = "home";
      state.screen = "home";
      state.profile = "";
      state.searchOpen = false;
      state.query = "";
    } else if (name === "products" || name === "artists") {
      // 탭바 '상품'과 결과의 '다른 상품 보기'는 전체 아티스트로 간다(Q1 기본값).
      resetCatalog();
      state.profile = "";
      state.tab = "home";
      state.screen = "artists";
      state.searchOpen = false;
      state.query = "";
    } else if (name === "wallet" || name === "wallet-manage" || name === "exchange-form" || name === "exchange-done" || name === "exchange-history" || name === "fill" || name === "receive") {
      // 지갑·교환 흐름은 토마톡 지갑 영역 — 포토카드 햄버거(마이페이지) 메뉴를 닫고 안 쓴다.
      state.menuOpen = false;
      state.tab = "home";
      state.screen = name;
      if (name === "fill") state.fillSol = "";
      if (name === "wallet") state.walletReturn = null;
      if (name === "exchange-form") {
        state.exConfirm = false;
        state.exTott = "";
        state.exTp = "";
        state.exMode = "tott";
      }
      state.walletPick = false;
      if (name === "exchange-history") {
        state.exDate = "";
        state.ledgerFilter = "all";
        state.historyWallet = currentWallet().id;
        state.historyPicker = false;
        state.historyOpen = null;
      }
    } else if (name === "guide") {
      state.guidePage = 0;
      state.guideSeen = false;
      state.tab = "home";
      state.screen = "guide";
    } else if (name === "purchases") {
      state.tab = "mypage";
      state.screen = "purchases";
    } else if (name === "album") {
      state.tab = "album";
      state.screen = "album";
      state.focusStatus = null;
    } else if (name === "wished") {
      state.tab = "mypage";
      state.screen = "wished";
    } else if (name === "ship") {
      state.tab = "mypage";
      state.screen = "ship";
      state.region = "";
      state.postcodeOpen = false;
    } else if (name === "track") {
      state.tab = "mypage";
      state.screen = "track";
      state.focusTrack = "all";
    } else if (name === "notice") {
      state.tab = "home";
      state.screen = "notice";
      state.noticeOpen = -1;
    } else if (name === "rare-list") {
      state.tab = "home";
      state.screen = "rare-list";
    } else if (name === "normal-list") {
      state.tab = "home";
      state.screen = "normal-list";
    } else if (name === "inquiry") {
      state.tab = "home";
      state.screen = "inquiry";
      state.inqView = "list";
    } else if (name === "settings" || SUPPORT_PAGES[name]) {
      state.tab = "home";
      state.screen = name;
    }
  } else if (open) {
    if (state.bannerSuppress || (state.midSuppress && open.closest(".mid-slide"))) {
      state.bannerSuppress = false;
      state.midSuppress = false;
      return;
    }
    state.productId = open.dataset.open;
    trackStat("view", state.productId);
    state.productFrom = state.screen;
    state.detailHero = ["artist", "sflow", "rare"].includes(open.dataset.hero) ? open.dataset.hero : "";
    state.screen = "detail";
    state.tab = "home";
    state.sheet = null;
  } else if (back) {
    const to = back.dataset.back;
    state.sheet = null;
    state.postcodeOpen = false;
    if (to === "notice-list") {
      state.noticeOpen = -1;
      state.screen = "notice";
    } else if (to === "rare-list") {
      state.screen = "rare-list";
      state.tab = "home";
    } else if (to === "normal-list") {
      state.screen = "normal-list";
      state.tab = "home";
    } else if (to === "wished") {
      state.screen = "wished";
      state.tab = "mypage";
    } else if (to === "exit") {
      history.back();
      return;
    } else if (to === "track-list") {
      state.shipmentId = "";
      state.screen = "track";
      state.tab = "mypage";
    } else if (to === "artists") {
      state.screen = "artists";
      state.tab = "home";
      state.profile = "";
    } else if (to === "artist" && state.profile) {
      state.screen = "artist";
      state.tab = "home";
    } else if (to === "album" || to === "ship" || to === "track") {
      state.screen = to;
      state.tab = to === "album" ? "album" : "mypage";
    } else if (to === "wallet") {
      state.screen = "wallet";
      state.tab = "home";
    } else if (to === "wallet-return") {
      returnToSheet();
    } else {
      state.screen = "home";
      state.tab = "home";
    }
  } else if (buy) {
    const buying = product(state.productId);
    const count = Number(buy.dataset.buy);
    if (saleWord(buying)) return;
    if (!drawableCards(buying).length) return;
    if (!canDrawCount(buying, count)) return;
    trackStat("buy", buying.id, count);
    state.sheet = count;
    state.walletPick = false;
  } else if (pay) {
    const buying = product(state.productId);
    const count = Number(pay.dataset.pay);
    if (saleWord(buying)) return;
    if (!drawableCards(buying).length) return;
    if (!canDrawCount(buying, count)) return;
    if (!state.walletConnected) return;
    if (state.tp < buying.price * count) {
      toast("TP가 부족해요. TOTT를 TP로 교환해 주세요.");
      render();
      return;
    }
    draw(buying, count);
  } else if (again) {
    state.sheet = Number(again.dataset.again);
    state.screen = "detail";
  } else if (event.target.closest("[data-ship-add]")) {
    state.shipPick = !state.shipPick;
    state.picked = [];
  } else if (event.target.closest("[data-ship-add-confirm]")) {
    if (!state.picked.length) return;
    if (!moveStored(state.picked)) {
      toast(`배송바구니는 ${maxShipCards()}장까지예요.`);
    } else {
      state.picked = [];
      state.shipPick = false;
    }
  } else if (event.target.closest("[data-pick-card]")) {
    const id = event.target.closest("[data-pick-card]").dataset.pickCard;
    state.picked = state.picked.includes(id) ? state.picked.filter((item) => item !== id) : [...state.picked, id];
  } else if (addressNew) {
    blankAddressFields();
  } else if (addressDefault) {
    setDefaultAddress(addressDefault.dataset.addressDefault);
  } else if (addressSave) {
    if (!addressSave.disabled && saveCurrentAddress()) {
      toast("배송지를 저장했어요.");
    }
  } else if (addressPick) {
    const found = addresses.find((item) => item.id === addressPick.dataset.address);
    if (found) fillAddress(found);
  } else if (region) {
    state.region = region.dataset.region;
    state.postcodeOpen = false;
    state.postcodeError = false;
    if (state.region) applyDefaultAddress();
  } else if (postcodeClose) {
    state.postcodeOpen = false;
  } else if (postcode) {
    state.postcodeOpen = true;
    state.postcodeError = false;
  } else if (purchaseRange) {
    state.purchaseRange = purchaseRange.dataset.purchaseRange;
  } else if (purchaseAlbum) {
    // 여러 장 산 내역은 보유 카드 화면을 그 가수로 걸러서 연다.
    state.albumArtist = purchaseAlbum.dataset.purchaseAlbum || "all";
    state.picked = [];
    state.tab = "album";
    state.screen = "album";
    state.focusStatus = null;
  } else if (cardHit) {
    if (state.screen !== "card") {
      state.cardFrom = state.screen === "ship" ? "ship" : state.screen === "track" ? "track" : "album";
    }
    state.cardId = cardHit.dataset.card;
    state.screen = "card";
    state.tab = state.cardFrom === "album" ? "album" : "mypage";
  } else if (trackCopy) {
    const number = trackCopy.dataset.trackCopy;
    if (navigator.clipboard && number) {
      navigator.clipboard.writeText(number).then(() => {
        toast("송장번호를 복사했어요");
        render();
      });
    }
    return;
  } else if (shipmentHit) {
    state.shipmentId = shipmentHit.dataset.shipment;
    state.tab = "mypage";
    state.screen = "track";
  } else if (trackStatus) {
    state.focusTrack = trackStatus.dataset.trackStatus;
    state.shipmentId = "";
    state.tab = "mypage";
    state.screen = "track";
  } else if (dot) {
    moveBanner(Number(dot.dataset.dot));
  } else if (artist) {
    state.albumArtist = artist.dataset.artist;
    state.picked = [];
  } else if (request && !request.disabled) {
    const feePlace = state.region === "domestic" ? "대한민국" : state.country;
    const feeQuote = shippingQuote(state.owned.filter((card) => card.status === "shipping_cart").length, feePlace);
    if (feeQuote.feeTp == null) { toast("지금은 이 배송지로 보낼 수 없어요"); return; }
    if (state.tp < feeQuote.feeTp) {
      toast(`TP가 ${tpText(feeQuote.feeTp - state.tp)} 모자라요. TP를 채운 뒤 다시 눌러 주세요`);
      return;
    }
    saveCurrentAddress();
    const cardIds = [];
    state.owned.forEach((card) => {
      if (card.status !== "shipping_cart") return;
      card.status = "shipping_requested";
      cardIds.push(card.id);
    });
    const place = state.region === "domestic" ? "대한민국" : state.country;
    const quote = shippingQuote(cardIds.length, place);
    const address = state.region === "domestic"
      ? [state.postcode, state.address, state.addressDetail].filter(Boolean).join(" ")
      : [state.address, state.addressDetail, [state.city, state.province].filter(Boolean).join(" "), state.postcode].filter(Boolean).join(", ");
    state.shipments.unshift({
      id: `SH_${state.shipments.length + 1}`,
      status: "shipping_requested",
      place,
      feeText: quote.feeText,
      feeTp: quote.feeTp,
      feeStatus: quote.feeTp != null ? "paid" : "quote",
      feePaidAt: quote.feeTp != null ? new Date().toISOString() : "",
      feeWallet: quote.feeTp != null ? currentWallet().id : "",
      method: quote.method,
      receiver: state.receiver,
      phone: state.phone.trim(),
      email: state.email.trim(),
      postcode: state.postcode.trim(),
      address,
      tracking: "",
      requestedOn: isoDate(),
      cardIds,
      cards: orderCards(cardIds),
    });
    if (quote.feeTp != null) {
      state.tp -= quote.feeTp;
      persistWallet();
    }
    persistOrders();
    if (quote.feeTp != null) toast(`배송비 ${tpText(quote.feeTp)} TP를 결제했어요`);
    else toast("배송 요청했어요. 본사가 배송비를 정하면 여기서 결제해요");
    state.focusTrack = "shipping_requested";
    state.shipmentId = state.shipments[0].id;
    state.tab = "mypage";
    state.screen = "track";
  } else if (catalogSearchClose) {
    state.catalogSearch = false;
    state.catalogQuery = "";
  } else if (catalogSearch) {
    state.catalogSearch = true;
  } else if (excludeSold) {
    state.excludeSold = !state.excludeSold;
  } else if (catalogChip) {
    if (state.screen === "artist") state.catalogFilter = catalogChip.dataset.catalog;
    else state.catalogKind = catalogChip.dataset.catalog;
  } else if (profile) {
    const fromArtists = state.screen === "artists";
    state.tab = "home";
    state.searchOpen = false;
    state.query = "";
    resetCatalog();
    if (profile.dataset.profile === "all") {
      state.profile = "";
      state.profileFrom = "";
      state.screen = "artists";
    } else {
      // 가수 프로필은 그 가수의 레어·일반 상품을 모은 가수 페이지로 간다(2026-12-01).
      state.profileFrom = fromArtists ? "artists" : "";
      state.profile = profile.dataset.profile;
      state.screen = "artist";
      state.sheet = null;
    }
  } else if (searchOpenBtn) {
    state.searchOpen = true;
    state.tab = "home";
    state.screen = "home";
  } else if (searchClose) {
    state.searchOpen = false;
    state.query = "";
  } else if (albumSearchOpen) {
    state.albumSearch = true;
  } else if (albumSearchClose) {
    state.albumSearch = false;
    state.albumQuery = "";
  } else if (event.target.closest("[data-sound]")) {
    const key = event.target.closest("[data-sound]").dataset.sound;
    const was = soundPref()[key];
    setSoundPref({ [key]: !was });
    if (key === "bgm" && was) bgmStop();
    toast(`${key === "bgm" ? "배경음악" : "효과음"}을 ${was ? "껐어요" : "켰어요"}.`);
  } else if (consentHit) {
    // 환경설정 > 내 기본정보 설정: PUSH·마케팅 동의를 켜고 끈다.
    const key = consentHit.dataset.consent;
    const next = !loadOnboard()[key];
    saveOnboard({ [key]: next, decidedAt: new Date().toISOString() });
    toast(key === "push" ? (next ? "PUSH 알림을 받아요." : "PUSH 알림을 받지 않아요.") : (next ? "마케팅 수신에 동의했어요." : "마케팅 수신을 거부했어요."));
  } else if (wish) {
    const id = wish.dataset.wish;
    state.wished = state.wished.includes(id) ? state.wished.filter((item) => item !== id) : [...state.wished, id];
  } else if (share) {
    const item = product(share.dataset.share);
    const text = `${item.artist} ${productName(item)}`;
    if (navigator.share) {
      navigator.share({ title: productName(item), text, url: location.href }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(`${text} ${location.href}`).then(() => {
        toast("링크를 복사했어요");
        render();
      });
    }
    return;
  } else if (walletConnect) {
    // 지갑 연결(mock): 연결된 것으로 저장하고, 열려 있던 결제 시트가 결제 상태로 다시 그려진다.
    state.walletConnected = true;
    persistWallet();
    toast("토마톡 지갑을 연결했어요.");
  } else if (sheetClose || event.target.classList.contains("sheet-bg")) {
    // 교환 확인 시트만 떠 있으면 그것만 닫는다(결제 시트 상태는 그대로)
    if (state.exConfirm) state.exConfirm = false;
    else state.sheet = null;
    state.walletSheet = null;
  } else {
    return;
  }
  const focusSearch = Boolean(searchOpenBtn);
  const focusCatalog = Boolean(catalogSearch);
  render();
  if (cardHit) app.querySelector(".scroll")?.scrollTo(0, 0);
  if (focusSearch) app.querySelector("[data-field=query]")?.focus();
  if (focusCatalog) app.querySelector("[data-field=catalogQuery]")?.focus();
  if (walletRename) app.querySelector(".rename-input")?.focus();
});

app.addEventListener("change", (event) => {
  if (event.target.matches("[data-country]")) {
    state.country = event.target.value;
    render();
    return;
  }
  if (event.target.matches("[data-field=exDate]")) {
    state.exDate = event.target.value;
    state.historyOpen = null;
    render();
    return;
  }
  if (event.target.matches("select[data-album-status]")) {
    const next = event.target.value;
    state.focusStatus = next === "all" ? null : next;
    state.picked = [];
    render();
  }
});

app.addEventListener("input", (event) => {
  const field = event.target.dataset.field;
  if (!field) return;
  state[field] = event.target.value;
  if (field === "exAmount") {
    // 숫자 외 문자를 걸러 내고 쉼표를 넣어 다시 적는다(금액은 끝에서 이어 적으므로 커서는 끝으로)
    const text = amountInputText(event.target.value, state.exMode === "tp" ? 0 : 6);
    if (text !== event.target.value) event.target.value = text;
    state.exAmount = text;
    if (state.exMode === "tp") state.exTp = text;
    else state.exTott = text;
    syncExchangeForm();
    return;
  }
  if (field === "inqTitle" || field === "inqBody") {
    const button = app.querySelector("[data-inq-submit]");
    if (button) button.disabled = !(String(state.inqTitle || "").trim() && String(state.inqBody || "").trim());
    return;
  }
  if (field === "fillSol") {
    syncFillForm();
    return;
  }
  if (field === "exDate") return; // change 이벤트에서 다시 그린다.
  if (field === "query" || field === "catalogQuery" || field === "albumQuery") {
    const caret = event.target.selectionStart;
    render();
    const input = app.querySelector(`[data-field=${field}]`);
    if (input) {
      input.focus();
      input.setSelectionRange(caret, caret);
    }
    return;
  }
  const ready = shipReady();
  const button = app.querySelector("[data-request]");
  const save = app.querySelector("[data-address-save]");
  if (button) button.disabled = !ready;
  if (save) save.disabled = !ready;
});

document.addEventListener("contextmenu", (event) => {
  if (event.target.closest("#app") && !event.target.closest("input, textarea")) event.preventDefault();
});

document.addEventListener("dragstart", (event) => {
  if (event.target.closest("#app img, #app video, #app .fly-card")) event.preventDefault();
});

document.addEventListener("visibilitychange", () => {
  shieldFronts(document.hidden);
});

document.addEventListener("keyup", (event) => {
  if (event.key !== "PrintScreen") return;
  shieldFronts(true);
  setTimeout(() => shieldFronts(false), 1200);
});

ensurePurchases();
render();
startRates();
