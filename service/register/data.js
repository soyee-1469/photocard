const ARTISTS = [
  { id: "cortis", name: "CORTIS", kind: "group", members: [] },
  { id: "seventeen", name: "SEVENTEEN", kind: "group", members: [] },
  { id: "twice", name: "TWICE", kind: "group", members: [] },
  { id: "blackpink", name: "BLACKPINK", kind: "group", members: [] },
  { id: "bts", name: "BTS", kind: "group", members: [] },
];

const HOLDING_ID = "holding";

const ALIASES = {
  cortis: ["코르티스"],
  seventeen: ["세븐틴", "svt"],
  twice: ["트와이스"],
  blackpink: ["블랙핑크"],
  bts: ["방탄", "BTS", "방탄소년단"],
};

const EVENT_TYPES = [
  { id: "album", label: "앨범 수록" },
  { id: "pob", label: "사전예약 특전" },
  { id: "fansign", label: "팬사인 / 영상통화" },
  { id: "japan", label: "일본반 특전" },
  { id: "unknown", label: "기타" },
];

const VERSIONS = [
  { id: "unset", label: "미정" },
  { id: "standard", label: "일반" },
  { id: "compact", label: "컴팩트" },
  { id: "weverse", label: "위버스" },
  { id: "japan", label: "일본반" },
  { id: "pob", label: "특전" },
];

// 등급(2026-12-01): 일반=앨범 등 일반 카드, 레어=특전(예전 저장값 SPECIAL은 레어로 바뀜), 스페셜=따로 올릴 최상위 등급(아직 입고 없음).
// 스페셜의 내부 값은 SUPER_RARE다. 예전 특전 저장값 SPECIAL과 섞이지 않게 이름을 다르게 둔다.
const RARITIES = ["NORMAL", "RARE", "SUPER_RARE"];
const RARITY_LABEL = { NORMAL: "일반 (Normal)", RARE: "레어 (Rare)", SUPER_RARE: "스페셜 (Special)" };

function pack(partial) {
  return {
    cover: "",
    price: 2500,
    status: "draft",
    eventName: "",
    kind: "group",
    home: false,
    ...partial,
  };
}

// 상품 구분(2026-12-01): random = 일반 랜덤, rare = 레어(특전). 스페셜(special)은 아직 상품이 없다.
const PRODUCT_LINES = [
  { id: "random", label: "일반 랜덤" },
  { id: "rare", label: "레어 (특전)" },
];
// 행사·상품 등급(tier). 기능명세의 일반 / 희귀(Rare) / 스페셜(Special)과 같다.
const TIERS = [
  { id: "normal", label: "일반", line: "random" },
  { id: "rare", label: "레어 (특전)", line: "rare" },
  { id: "special", label: "스페셜", line: "special" },
];
// 특전 종류(행사의 badge). '앨범 수록'은 빈 값.
const PERK_TYPES = ["", "럭키드로우", "예판특전", "특전", "MD 특전", "공용 특전", "팬사인", "팬미팅", "콜라보", "기타"];

function seedCard(entry) {
  return {
    no: entry.no,
    code: entry.code || "", // 재고표 제품번호(P003). 실물 봉투 라벨과 같다.
    member: entry.member === "Group" ? "단체" : entry.member || "",
    front: entry.front?.startsWith("/") ? entry.front : `/assets/photocards/${entry.front}`,
    back: entry.back?.startsWith("/") ? entry.back : `/assets/photocards/${entry.back}`,
    version: "unset",
    unitId: entry.unitId || "",
    rarity: entry.rarity || "NORMAL",
    stock: entry.stock,
    weight: 1,
  };
}

// 2026-12-01 구조: 관리자는 가수 → 앨범 → 행사(pack) → 카드로 등록하고, 판매는 '상품 묶기'(products)로 행사를 묶는다.
// SEED_PACKS = 행사(재고표 유닛), SEED_PRODUCTS = 지금 앱의 가수별 일반·레어 랜덤.
const SOURCE_PRODUCTS = [
  ...(typeof STOCK_PRODUCTS !== "undefined" ? STOCK_PRODUCTS : []),
  ...(typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : []),
];
const SEED_PRODUCT_IDS = SOURCE_PRODUCTS.map((item) => item.id);
const RARE_SEED_IDS = (typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : []).map((item) => item.id);

function seedPackFromUnit(unit, cards, product) {
  return pack({
    id: unit.id,
    artistId: unit.artistId,
    album: unit.album || unit.name || "",
    eventName: unit.event || "",
    eventNameKo: unit.event || "",
    eventNameEn: "",
    eventType: unit.eventType || "album",
    tier: unit.eventType === "pob" ? "rare" : "normal",
    line: unit.eventType === "pob" ? "rare" : "random",
    badge: unit.badge || "",
    seller: unit.eventName || "",
    unitName: unit.name || "",
    cover: (unit.covers || [])[0] || product?.cover || "",
    home: true,
    status: "on",
    price: product?.price || 0,
    cards,
  });
}

const SEED_PACKS = [];
SOURCE_PRODUCTS.forEach((product) => {
  (product.cards || []).forEach((entry) => {
    const unitId = entry.unitId || `${product.id}-misc`;
    let target = SEED_PACKS.find((item) => item.id === unitId);
    if (!target) {
      const unit = (typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : []).find((u) => u.id === unitId) || { id: unitId, artistId: product.artistId, name: product.album, album: product.album };
      target = seedPackFromUnit(unit, [], product);
      SEED_PACKS.push(target);
    }
    target.cards.push(seedCard({ ...entry, unitId }));
  });
});

const SHELF_BY_ID = Object.fromEntries((typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).map((group) => [group.id, group]));
const SEED_PRODUCTS = SOURCE_PRODUCTS.map((product, index) => ({
  id: product.id,
  artistId: product.artistId,
  tier: product.line === "rare" ? "rare" : "normal",
  displayName: product.displayName || "",
  price: product.price,
  status: "on",
  home: true,
  sort: index,
  packIds: [...new Set((product.cards || []).map((card) => card.unitId).filter(Boolean))],
  shelfCovers: [],
  heroBacks: [],
  lowStock: null,
  created: "2026-12-01",
}));

// 예전 코드 호환: SEED는 행사 목록.
const SEED = SEED_PACKS;

// 멤버 목록은 스캔 카드에 적힌 멤버 이름(영문)으로 채운다. 이름이 다르면 카드관리 멤버 칸이 '미확인'으로 보인다.
SEED.forEach((item) => {
  const artist = ARTISTS.find((entry) => entry.id === item.artistId);
  if (!artist) return;
  item.cards.forEach((card) => {
    if (card.member && card.member !== "단체" && !artist.members.includes(card.member)) artist.members.push(card.member);
  });
});
