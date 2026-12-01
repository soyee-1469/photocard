/* 새 관리자 저장소. 손님 앱·기존 관리자와 같은 키(REGISTER_KEY)를 쓴다.
   서버가 붙으면 loadStore/saveStore/loadStats 세 함수만 API 호출로 바꾸면 된다. */

// 특전 종류(구성 묶음의 badge). '앨범 수록'은 특전이 아닌 일반 앨범 카드.
const PERK_TYPES = [
  { id: "", label: "앨범 수록 (특전 아님)", eventType: "album" },
  { id: "럭키드로우", label: "럭키드로우", eventType: "pob" },
  { id: "예판특전", label: "예판특전", eventType: "pob" },
  { id: "특전", label: "특전 (일반)", eventType: "pob" },
  { id: "MD 특전", label: "MD 특전", eventType: "pob" },
  { id: "공용 특전", label: "공용 특전", eventType: "pob" },
  { id: "팬사인", label: "팬사인 / 영상통화", eventType: "fansign" },
  { id: "기타", label: "기타", eventType: "unknown" },
];

const SALE_STATES = [
  ["on", "판매중"],
  ["out", "품절"],
  ["stop", "판매중지"],
  ["draft", "등록중"],
];

const DEFAULT_LOW_STOCK = 5;

function loadStore() {
  let store = null;
  try {
    store = JSON.parse(localStorage.getItem(REGISTER_KEY) || "null");
  } catch (error) {
    console.warn(error);
  }
  // 상품만 비어 있으면 가수 정보·배너 등 다른 저장값은 살리고 상품만 기본값으로 채운다.
  if (!store || typeof store !== "object") store = { banners: [], artistEmblems: {} };
  if (!Array.isArray(store.packs) || !store.packs.length) store.packs = structuredClone(SEED);
  // 예전 저장본에 빠진 레어 상품은 시드에서 채운다(기존 관리자와 같은 규칙).
  SEED.forEach((seed, index) => {
    if (!store.packs.some((pack) => pack.id === seed.id)) store.packs.push(structuredClone(seed));
  });
  store.packs.forEach((pack, index) => {
    pack.line = pack.line === "rare" ? "rare" : "random";
    if (pack.sort == null) pack.sort = index;
    pack.units = Array.isArray(pack.units) ? pack.units : [];
    pack.shelfCovers = Array.isArray(pack.shelfCovers) ? pack.shelfCovers : [];
    pack.heroBacks = Array.isArray(pack.heroBacks) ? pack.heroBacks : [];
    pack.cards = Array.isArray(pack.cards) ? pack.cards : [];
    pack.cards.forEach((card) => {
      if (card.rarity === "SPECIAL") card.rarity = "RARE";
    });
  });
  return store;
}

function saveStore(store) {
  localStorage.setItem(REGISTER_KEY, JSON.stringify(store));
}

function loadStats() {
  return readStats().events;
}

// 상품의 구성 묶음 목록: 관리자에서 고친 묶음(pack.units)이 먼저, 없으면 재고표에서 온 ALBUM_UNITS.
function unitsOf(pack) {
  const ids = [...new Set(pack.cards.map((card) => card.unitId).filter(Boolean))];
  const list = ids.map((id) => pack.units.find((unit) => unit.id === id)
    || (typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : []).find((unit) => unit.id === id)
    || { id, name: id, badge: "", eventName: "", eventType: "album" });
  pack.units.forEach((unit) => {
    if (!list.some((entry) => entry.id === unit.id)) list.push(unit);
  });
  return list;
}

// 묶음을 고치면 pack.units에 같은 id로 덮어쓴다(재고표 원본은 그대로).
function upsertUnit(pack, unit) {
  const index = pack.units.findIndex((entry) => entry.id === unit.id);
  if (index >= 0) pack.units[index] = unit;
  else pack.units.push(unit);
}
