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

// 등급(2026-12-01): 일반=지금 올린 앨범 카드, 레어=특전(예전 SPECIAL), 희귀=따로 올릴 예정(아직 입고 없음).
const RARITIES = ["NORMAL", "RARE", "SUPER_RARE"];
const RARITY_LABEL = { NORMAL: "일반 (Normal)", RARE: "레어 (Rare)", SUPER_RARE: "희귀 (Super Rare)" };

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

// 상품 구분(2026-12-01): random = 일반 랜덤(앨범 카드), rare = 레어(특전) 상품. 둘은 따로 등록·판매한다.
const PRODUCT_LINES = [
  { id: "random", label: "일반 랜덤" },
  { id: "rare", label: "레어 (특전)" },
];

// 스캔 재고 카탈로그를 관리자 시드로 쓴다. 일반 랜덤은 STOCK_PRODUCTS, 레어(특전)는 RARE_PRODUCTS.
// 레어 상품은 손님 앱에 아직 연결하지 않아 등록중·미노출로 시작한다.
const RARE_SEED_IDS = (typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : []).map((item) => item.id);
const SEED = [
  ...(typeof STOCK_PRODUCTS !== "undefined" ? STOCK_PRODUCTS : []),
  ...(typeof RARE_PRODUCTS !== "undefined" ? RARE_PRODUCTS : []),
].map((item) =>
  pack({
    id: item.id,
    line: item.line || "random",
    artistId: item.artistId,
    album: item.album || item.artist,
    cover: item.cover || "",
    eventType: item.eventType || "album",
    eventName: item.eventName || "",
    home: item.line !== "rare",
    status: item.line === "rare" ? "draft" : "on",
    price: item.price,
    cards: (item.cards || []).map((entry) => ({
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
    })),
  }),
);

// 멤버 목록은 스캔 카드에 적힌 멤버 이름(영문)으로 채운다. 이름이 다르면 카드관리 멤버 칸이 '미확인'으로 보인다.
SEED.forEach((item) => {
  const artist = ARTISTS.find((entry) => entry.id === item.artistId);
  if (!artist) return;
  item.cards.forEach((card) => {
    if (card.member && card.member !== "단체" && !artist.members.includes(card.member)) artist.members.push(card.member);
  });
});
