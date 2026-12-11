const STORAGE_KEY = REGISTER_KEY;
const LEGACY_KEY = "photocard-register-v4";
let packs = []; // 행사(가수 → 앨범 → 행사). 카드가 여기에 들어 있다.
let products = []; // 판매 상품(행사 묶음). 2026-12-01
let bundleId = ""; // 판매 상품에서 연 상품
let banners = [];
let artistEmblems = {};
let orders = [];
let orderId = "";
let currentId = "";
let query = "";
let screen = "dash";
let packView = "list";
let packTab = "info";
let statusFilter = "all";
let kindFilter = "all";
let lineFilter = "all"; // 상품 구분: all | random(일반 랜덤) | rare(레어·특전)
let packSort = "recent";
let draft = null;
let cardKey = "";
let cardView = "home";
let orderFilter = "all";
let orderView = "purchase"; // purchase(뽑기 결제) | ship(배송 주문) | cal(달력) — 2026-12-11 사용자: 뽑기 결제를 앞으로, 달력 추가
let regionFilter = "all";
let countryFilter = "";
let dateFrom = "";
let dateTo = "";
let selectedOrderIds = new Set();
let selectedTrashIds = new Set();
let shipPanel = false;
let bulkCarrier = "";
let bulkCarrierName = ""; // 일괄 발송에서 택배사가 '기타'일 때 직접 적는 이름
let bulkTracks = {};
let bulkCosts = {}; // 발송처리 패널: 주문별 실제 택배비(2026-12-10)
let uploadPreview = null;
let uploadIncludeOutside = false; // 송장 업로드: 현재 목록 밖 주문도 함께 처리할지
let noticeId = "";
let categories = [];
let categoryId = "";
let cardArtistId = "";
let cardAlbum = "";
let cardEvent = "";

const ORDERS_KEY = "photocard-orders-v1";
// 배송 주문 단계. 기획서 3.6과 고객 앱의 TRACK과 같다(발송대기 단계는 뺐다. 2026-10-27).
const ORDER_STATUS = [
  ["shipping_requested", "신규 요청"],
  ["preparing", "배송 준비"],
  ["shipped", "배송중"],
  ["delivered", "배송완료"],
];
const ORDER_BADGE_CLASS = { shipping_requested: "new", preparing: "prep", shipped: "ship", delivered: "done" };
const CARRIERS_DOMESTIC = ["CJ대한통운", "우체국", "기타"];
const CARRIERS_OVERSEAS = ["DHL", "FedEx", "UPS", "EMS", "기타"];
function load() {
  try {
    const saved = Data.get("catalog");
    if (saved && typeof saved === "object") {
      // 2026-12-01 구조(행사 packs + 판매 products)로 저장된 것은 그대로. 상품만 비었으면 시드로 채운다.
      if (Array.isArray(saved.products)) {
        if (!Array.isArray(saved.packs) || !saved.packs.length) saved.packs = structuredClone(SEED_PACKS);
        return saved;
      }
      // 예전 구조(가수별 상품 = pack)면 행사로 나누고 상품 묶음을 만든다. 가수 정보·배너 등 다른 값은 그대로.
      if (Array.isArray(saved.packs) && (saved.packs.length || saved.categories?.length || saved.banners?.length)) return migrateToEvents(saved);
    }
  } catch (error) {
    console.warn(error);
  }
  const fresh = { packs: structuredClone(SEED_PACKS), products: structuredClone(SEED_PRODUCTS), banners: [], artistEmblems: {} };
  try {
    const legacy = Data.get("catalogV4");
    if (legacy?.banners) fresh.banners = legacy.banners;
    if (legacy?.artistEmblems) fresh.artistEmblems = legacy.artistEmblems;
  } catch (error) {
    console.warn(error);
  }
  return fresh;
}

// 2026-12-01 가격표 이전 값. 옛 저장본의 상품 가격이 이 값 그대로면 새 가격으로 옮긴다.
const OLD_RANDOM_PRICES = { "cortis-random": 3500, "seventeen-random": 3900, "twice-random": 3300, "blackpink-random": 8900, "bts-random": 4000 };

// 옛 저장본 → 행사 + 상품 묶음. 카드의 재고·사진·멤버·등급 수정과 상품의 가격·판매·노출·순서·이미지 설정을 옮긴다.
function migrateToEvents(saved) {
  const oldPacks = saved.packs || [];
  const productPacks = oldPacks.filter((item) => SEED_PRODUCT_IDS.includes(item.id));
  const others = oldPacks.filter((item) => !SEED_PRODUCT_IDS.includes(item.id));
  const events = structuredClone(SEED_PACKS);
  productPacks.forEach((old) => {
    (old.cards || []).forEach((card) => {
      const target = events.find((entry) => entry.id === card.unitId);
      if (!target) return;
      const at = target.cards.findIndex((entry) => cardPCode(entry) && cardPCode(entry) === cardPCode(card));
      const merged = { ...(at >= 0 ? target.cards[at] : {}), ...card, unitId: target.id };
      if (at >= 0) target.cards[at] = merged;
      else target.cards.push(merged);
    });
    (old.units || []).forEach((unit) => {
      const target = events.find((entry) => entry.id === unit.id);
      if (!target) return;
      if (unit.badge != null) target.badge = unit.badge;
      if (unit.eventName != null) target.seller = unit.eventName;
      if (unit.name) target.unitName = unit.name;
    });
  });
  const bundles = structuredClone(SEED_PRODUCTS).map((product) => {
    const old = productPacks.find((item) => item.id === product.id);
    if (!old) return product;
    const price = OLD_RANDOM_PRICES[product.id] === Number(old.price) ? product.price : Number(old.price) || product.price;
    return {
      ...product,
      price,
      status: old.status || product.status,
      home: old.home != null ? Boolean(old.home) : product.home,
      sort: old.sort != null ? old.sort : product.sort,
      displayName: old.displayName || product.displayName,
      lowStock: old.lowStock || null,
      shelfCovers: old.shelfCovers || [],
      heroBacks: old.heroBacks || [],
    };
  });
  others.forEach((item) => {
    item.tier = item.tier || (item.line === "rare" ? "rare" : "normal");
  });
  return { ...saved, packs: [...events, ...others], products: bundles };
}

function prepare(data) {
  data.products = Array.isArray(data.products) ? data.products : [];
  data.packs.forEach((item, index) => {
    if (item.sort == null) item.sort = index;
    item.tier = ["normal", "rare", "special"].includes(item.tier) ? item.tier : item.line === "rare" ? "rare" : "normal";
    item.line = TIERS.find((tier) => tier.id === item.tier)?.line || "random";
    item.badge = item.badge || "";
    item.seller = item.seller || "";
    if (item.home == null) item.home = false;
    item.eventNameKo = item.eventNameKo != null ? item.eventNameKo : "";
    item.eventNameEn = item.eventNameEn != null ? item.eventNameEn : (item.eventName || "");
    item.artistName = artistName(item.artistId);
    item.guides = item.guides || {};
    item.facts = item.facts || {};
    item.perks = item.perks || ["", "", ""];
    item.sheetNotes = item.sheetNotes || ["", "", ""];
    item.displayName = item.displayName || "";
    item.summary = item.summary || "";
    // 예전 SPECIAL(특전) 등급은 레어로 바뀌었다(2026-12-01).
    (item.cards || []).forEach((card) => {
      if (card.rarity === "SPECIAL") card.rarity = "RARE";
      if (!card.unitId) card.unitId = item.id;
    });
  });
  data.products.forEach((product, index) => {
    product.tier = ["normal", "rare", "special"].includes(product.tier) ? product.tier : "normal";
    product.packIds = Array.isArray(product.packIds) ? product.packIds : [];
    product.shelfCovers = Array.isArray(product.shelfCovers) ? product.shelfCovers : [];
    product.heroBacks = Array.isArray(product.heroBacks) ? product.heroBacks : [];
    if (product.sort == null) product.sort = index;
    if (product.home == null) product.home = true;
    product.status = product.status || "draft";
  });
  data.banners = data.banners || [];
  data.artistEmblems = data.artistEmblems || {};
  attachCategories(data);
  resetFormerRare(data);
  syncAutoProducts(data);
  return data;
}

// 판매 상품은 가수 × (일반 / 레어) 로 자동이다(2026-12-01, 자동 등록이 기본).
//   · 구성 = 그 가수의 같은 구분 행사 전부. 입고로 행사가 늘면 저절로 들어간다.
//   · 행사는 있는데 상품이 없는 가수(새 가수)는 '등록중·숨김·가격 0'으로 상품을 만든다. 가격을 넣고 판매중으로 바꿔야 앱에 나온다.
//   · 관리자가 지운 상품은 다시 만들지 않는다.
function syncAutoProducts(data) {
  const live = data.packs.filter((item) => !item.deletedAt);
  const artists = [...new Set(live.map((item) => item.artistId).filter(Boolean))];
  artists.forEach((artistId) => {
    ["normal", "rare"].forEach((group) => {
      const ids = live.filter((item) => item.artistId === artistId && bundleGroupOf(item) === group).map((item) => item.id);
      const mine = data.products.filter((product) => product.artistId === artistId && bundleGroupOf(product) === group);
      const product = mine.find((entry) => !entry.deletedAt);
      if (product) {
        product.packIds = ids;
        return;
      }
      if (!ids.length || mine.length) return;
      let id = `${artistId}-${group === "normal" ? "random" : "rare"}`;
      while (data.products.some((entry) => entry.id === id)) id += "-2";
      data.products.push({
        id, artistId, tier: group === "normal" ? "normal" : "rare", displayName: "", price: 0, status: "draft", home: false,
        sort: Math.max(-1, ...data.products.map((entry) => Number(entry.sort) || 0)) + 1,
        packIds: ids, shelfCovers: [], heroBacks: [], lowStock: null, created: new Date().toISOString().slice(0, 10),
      });
    });
  });
}

// 11/24에 시세·팬미팅 기준으로 레어를 붙였던 일반 카드 10장을 일반으로 되돌린다(2026-12-01, 한 번만).
// 레어는 특전 카드다. 이후에 관리자가 직접 레어로 바꾸면 그대로 둔다.
const FORMER_RARE_CODES = ["P005", "P023", "P039", "P040", "P041", "P042", "P043", "P044", "P047", "P148"];
const FORMER_RARE_FLAG = "photocard-register-rare-reset-2026-12-01";
function resetFormerRare(data) {
  if (Data.device.get(FORMER_RARE_FLAG)) return;
  let changed = 0;
  data.packs.forEach((pack) => (pack.cards || []).forEach((card) => {
    if (card.rarity === "RARE" && FORMER_RARE_CODES.includes(cardPCode(card))) {
      card.rarity = "NORMAL";
      changed += 1;
    }
  }));
  if (changed && Data.get("catalog")) {
    const { packs: list, products: bundles, banners: bannerList, artistEmblems: emblems, categories: cats } = data;
    Data.put("catalog", { packs: list, products: bundles, banners: bannerList, artistEmblems: emblems, categories: cats });
  }
  Data.device.set(FORMER_RARE_FLAG, String(changed));
}

function seedCategories(packList) {
  const albums = new Map();
  (packList || []).forEach((pack) => {
    const name = String(pack.album || "").trim();
    if (!pack.artistId || !name) return;
    const list = albums.get(pack.artistId) || [];
    if (!list.includes(name)) list.push(name);
    albums.set(pack.artistId, list);
  });
  return ARTISTS.map((artist) => ({
    id: artist.id,
    name: artist.name,
    profileName: artist.name,
    profileImage: "",
    kind: artist.kind,
    members: [...(artist.members || [])],
    albums: albums.get(artist.id) || [],
    groupId: artist.groupId || "",
  }));
}

function attachCategories(data) {
  if (!Array.isArray(data.categories) || !data.categories.length) data.categories = seedCategories(data.packs);
  data.categories.forEach((category) => {
    category.members = Array.isArray(category.members) ? category.members : [];
    category.albums = normalizeAlbums(category.albums);
    category.groupId = category.groupId || "";
    const seed = artistSeed(category.id);
    if (!("nameKo" in category)) category.nameKo = seed.ko || "";
    if (!("nameEn" in category)) category.nameEn = seed.en || "";
    if (!("aliases" in category)) category.aliases = seed.aliases || "";
    category.profileName = localizedName(category.nameKo, category.nameEn, category.profileName || category.name);
    category.profileImage = category.profileImage || data.artistEmblems?.[category.id] || "";
    if (category.profileImage) data.artistEmblems[category.id] = category.profileImage;
  });
  // 카드에 적힌 멤버가 가수 멤버 목록에 없으면 목록에 더한다. 빠지면 멤버 칸이 '미확인'으로 보인다.
  data.packs.forEach((pack) => {
    const category = data.categories.find((item) => item.id === pack.artistId);
    if (!category || category.kind === "solo") return;
    (pack.cards || []).forEach((card) => {
      if (card.member === "Group") card.member = "단체";
      const name = String(card.member || "").trim();
      if (!name || name === "단체") return;
      const names = listedNames(category.members);
      if (names.includes(name)) return;
      const blank = category.members.findIndex((value) => !listedNames([value]).length);
      if (blank >= 0) category.members[blank] = name;
      else category.members.push(name);
    });
  });
  data.packs.forEach((pack) => {
    const category = data.categories.find((item) => item.id === pack.artistId);
    const name = String(pack.album || "").trim();
    if (!category || !name) return;
    let album = category.albums.find((item) => item.name === name);
    if (!album) {
      album = { name, cover: pack.cover || "" };
      category.albums.push(album);
    } else if (!album.cover && pack.cover) album.cover = pack.cover;
    if (album.cover) pack.cover = album.cover;
  });
}

function artistSeed(id) {
  return (typeof ARTIST_I18N !== "undefined" && ARTIST_I18N[id]) || {};
}

function artistName(id) {
  if (id === HOLDING_ID) return "미분류";
  const category = categories.find((item) => item.id === id);
  const seed = artistSeed(id);
  const ko = category && "nameKo" in category ? category.nameKo : seed.ko;
  const en = category && "nameEn" in category ? category.nameEn : seed.en;
  const named = localizedName(ko, en, category?.profileName || category?.name);
  if (named) return named;
  return ARTISTS.find((artist) => artist.id === id)?.name || "미분류";
}

function categoryLabel(artistId, list = categories) {
  const found = (list || []).find((item) => item.id === artistId);
  if (found?.name) return found.name;
  return artistName(artistId);
}

function managementCode(item, card, list) {
  const category = String(categoryLabel(item.artistId, list) || "미분류").replace(/\s+/g, "");
  const album = String(item.album || "NONE").replace(/\s+/g, "") || "NONE";
  const digits = String(card.no || "").replace(/\D/g, "");
  const seq = (digits || "0").padStart(4, "0");
  return `${category}-${album}-${seq}`;
}

// 재고표 제품번호(P003). 실물 카드 봉투 라벨과 같은 번호라 관리번호·주문 카드번호로 쓴다.
// 코드에 없으면 스캔 파일 이름(P003_CORTIS_..._1앞.jpg)에서 꺼낸다.
function cardPCode(card) {
  if (/^P\d+$/.test(String(card?.code || ""))) return card.code;
  return String(card?.front || "").match(/(?:^|\/)(P\d{3,})_/)?.[1] || "";
}

function assignCardCodes(packList, list = categories) {
  const used = new Set();
  packList.forEach((item) => item.cards.forEach((card) => {
    const pcode = cardPCode(card);
    if (pcode) card.code = pcode;
  }));
  packList.forEach((item) => item.cards.forEach((card) => {
    if (card.code) used.add(card.code);
  }));
  packList.forEach((item) => item.cards.forEach((card) => {
    if (card.code) return;
    let code = managementCode(item, card, list);
    let extra = 2;
    while (used.has(code)) {
      code = `${managementCode(item, card, list)}-${extra}`;
      extra += 1;
    }
    card.code = code;
    used.add(code);
  }));
}

function artistById(id) {
  return categories.find((artist) => artist.id === id) || ARTISTS.find((artist) => artist.id === id);
}

function listedNames(values) {
  return (values || []).map((value) => {
    if (value && typeof value === "object") return String(value.name || "").trim();
    return String(value || "").trim();
  }).filter(Boolean);
}

function albumRecord(value) {
  if (value && typeof value === "object") {
    const name = String(value.name || "").trim();
    const nameKo = value.nameKo != null ? String(value.nameKo) : "";
    const nameEn = value.nameEn != null ? String(value.nameEn) : name;
    return { name: name || nameEn || nameKo.trim(), nameKo, nameEn, cover: value.cover || "" };
  }
  const name = String(value || "").trim();
  return { name, nameKo: "", nameEn: name, cover: "" };
}

function normalizeAlbums(values) {
  const records = [];
  (values || []).forEach((value) => {
    const album = albumRecord(value);
    if (!album.name && !album.cover) return;
    const found = records.find((item) => item.name === album.name);
    if (found) {
      if (!found.cover) found.cover = album.cover;
      if (!found.nameKo && album.nameKo) found.nameKo = album.nameKo;
      if (!found.nameEn && album.nameEn) found.nameEn = album.nameEn;
    } else records.push(album);
  });
  return records;
}

function membersOf(artistId) {
  const artist = artistById(artistId);
  if (!artist) return [""];
  const names = listedNames(artist.members);
  if (artist.kind === "solo") return ["", ...names];
  return ["", "단체", ...names];
}

function albumText(album) {
  if (!album) return "";
  return localizedName(album.nameKo, album.nameEn, album.name);
}

const eventText = eventTitle;

function albumsOf(artistId) {
  return listedNames(artistById(artistId)?.albums);
}

function categoryChoices() {
  const named = categories.filter((item) => String(item.profileName || item.name || "").trim());
  return named.length ? named : categories;
}

function artistsOf(kind) {
  const source = categories.length ? categories : ARTISTS;
  return source.filter((artist) => artist.kind === kind && artist.name);
}

function albumSelect(item) {
  const albums = albumsOf(item.artistId);
  const missing = item.album && !albums.includes(item.album);
  const options = albums
    .map((name) => `<option value="${escapeAttr(name)}" ${name === item.album ? "selected" : ""}>${escapeAttr(name)}</option>`)
    .join("");
  const extra = missing ? `<option value="${escapeAttr(item.album)}" selected>${escapeAttr(item.album)}</option>` : "";
  const empty = !albums.length && !missing ? `<option value="">앨범 없음</option>` : "";
  return `<select data-field="album" ${albums.length || missing ? "" : "disabled"}>${empty}${options}${extra}</select>`;
}

function setListed(item, on) {
  item.home = on;
}

function setSale(item, value) {
  if (value === "on" && blockers(item).length) return;
  item.status = value;
}

function blockers(item) {
  const gaps = [];
  if (item.artistId === HOLDING_ID) gaps.push("가수명이 없다");
  if (!item.album.trim()) gaps.push("앨범명이 없다");
  if (!item.cover) gaps.push("상품 이미지가 없다");
  if (!item.cards.length) gaps.push("카드가 없다");
  if (item.cards.some((card) => card.version === "unset")) {
    gaps.push("버전이 미정인 카드가 있다. 실물에 적힌 판만 고른다");
  }
  item.cards.forEach((card) => {
    if (!card.member) gaps.push(`${card.no} 멤버가 없다`);
    if (!card.front || !card.back) gaps.push(`${card.no} 앞면 또는 뒷면이 없다`);
    if (card.stock === "") gaps.push(`${card.no} 재고가 없다`);
  });
  if (!item.cards.some((card) => Number(card.stock) > 0)) gaps.push("재고가 있는 카드가 없다");
  return gaps;
}

function searchKeys(item) {
  const artist = artistById(item.artistId);
  const keys = [item.album, item.eventName, item.eventNameKo, item.eventNameEn];
  const album = (artist?.albums || []).find((entry) => entry.name === item.album);
  if (album) keys.push(album.nameKo, album.nameEn);
  if (!artist) return keys;
  const group = artist.kind === "group" ? artist : artistById(artist.groupId);
  keys.push(artist.name, artist.nameKo, artist.nameEn, ...aliasTokens(artist.aliases), ...(ALIASES[artist.id] || []), ...artist.members);
  if (artist.kind === "group") {
    ARTISTS.filter((solo) => solo.groupId === artist.id).forEach((solo) => {
      keys.push(solo.name, ...(ALIASES[solo.id] || []));
    });
  }
  if (group && artist.kind === "solo") keys.push(group.name, ...(ALIASES[group.id] || []));
  return keys;
}

function activePacks() {
  return packs.filter((pack) => !pack.deletedAt);
}

function trashedPacks() {
  return packs
    .filter((pack) => pack.deletedAt)
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
}

function dayLabel(value) {
  return formatDate(value) || "없음";
}

function saveRegister() {
  Data.put("catalog", { packs, products, banners, artistEmblems, categories });
  savedSnapshot = catalogSnapshot();
}

// 저장 안 된 변경 표시(2026-12-01). 고친 값은 화면에 바로 반영되지만 '저장'을 눌러야 남는다.
let savedSnapshot = "";
function catalogSnapshot() {
  return JSON.stringify({ packs, products, banners, artistEmblems, categories });
}
function hasUnsaved() {
  return Boolean(savedSnapshot) && catalogSnapshot() !== savedSnapshot;
}
// 자동 저장(2026-12-04): 주문·공지처럼 가수·카드·상품·배너도 고치면 바로 저장한다. 저장 버튼 자리는 상태 표시로 쓴다.
let autosaveTimer = 0;
function paintSaveState() {
  const unsaved = hasUnsaved();
  document.querySelectorAll("#save").forEach((node) => {
    if (node.tagName === "BUTTON") {
      const mark = document.createElement("span");
      mark.id = "save";
      node.replaceWith(mark);
      node = mark;
    }
    node.className = `autosave${unsaved ? " busy" : ""}`;
    node.textContent = unsaved ? "저장 중…" : "자동 저장됨";
  });
  if (!unsaved) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    if (!hasUnsaved()) return;
    saveRegister();
    paintSaveState();
  }, 500);
}
window.addEventListener("beforeunload", (event) => {
  if (!hasUnsaved()) return;
  event.preventDefault();
  event.returnValue = "";
});

function sortedPacks() {
  return activePacks().sort((a, b) => a.sort - b.sort);
}

function sortedBanners() {
  return [...banners].sort((a, b) => a.sort - b.sort);
}

function moveItem(list, id, direction) {
  const ordered = [...list].sort((a, b) => a.sort - b.sort);
  const index = ordered.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ordered.length) return;
  const sort = ordered[index].sort;
  ordered[index].sort = ordered[target].sort;
  ordered[target].sort = sort;
}

function packLabel(item) {
  const artist = artistName(item.artistId);
  const album = item.album || "앨범 미정";
  const which = item.eventName ? `${album} ${item.eventName}` : `${artist} ${album}`;
  return `${which} - 포토 세트`;
}

function packVisible(item) {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  return searchKeys(item).some((key) => String(key || "").toLowerCase().includes(text));
}

function saleLabel(status) {
  return { draft: "등록중", on: "판매중", out: "품절", stop: "판매중지", soon: "입고예정" }[status] || status;
}

function packMatches(item) {
  if (statusFilter !== "all" && item.status !== statusFilter) return false;
  if (kindFilter !== "all" && (item.kind || "unknown") !== kindFilter) return false;
  if (lineFilter !== "all" && item.line !== lineFilter) return false;
  return true;
}

function stockSum(item) {
  const filled = item.cards.filter((card) => card.stock !== "" && card.stock != null);
  if (!filled.length) return null;
  return filled.reduce((sum, card) => sum + Number(card.stock), 0);
}

function stockLabel(item) {
  const total = stockSum(item);
  return total == null ? "미입력" : `${total}장`;
}

function productTitle(item) {
  return item.album || "앨범 미정";
}

function appNameParts(item) {
  const album = String(item.album || "").trim() || "앨범명";
  const eventName = String(item.eventName || "").trim();
  return eventName ? `${album} ${eventName}` : album;
}

function appDetailTitle(item) {
  const named = String(item.displayName || "").trim();
  return named || `${appNameParts(item)} Photocard`;
}

function appListTitle(item) {
  const named = String(item.displayName || "").trim();
  return named || `${appNameParts(item)} Random Photocard`;
}

function comparePacks(a, b) {
  if (packSort === "listed") {
    if (a.home !== b.home) return a.home ? -1 : 1;
    return a.sort - b.sort;
  }
  if (packSort === "stock") {
    const left = stockSum(a);
    const right = stockSum(b);
    if (left == null && right == null) return a.sort - b.sort;
    if (left == null) return 1;
    if (right == null) return -1;
    return left - right;
  }
  const left = a.created || "";
  const right = b.created || "";
  if (left !== right) return right.localeCompare(left);
  return a.sort - b.sort;
}

function listedPacks() {
  return activePacks().filter(packVisible).filter(packMatches).sort(comparePacks);
}

// 앱 특전 뱃지와 같은 규칙(app.js rareBadgeLabels).
function perkChip(pack) {
  if (!pack.badge) return "";
  if (pack.badge === "특전") return pack.seller && pack.seller !== "판매처 미확인" ? `${pack.seller} 특전` : "특전";
  return [pack.seller, pack.badge].filter(Boolean).join(" ");
}

function tierLabelOf(id) {
  return TIERS.find((tier) => tier.id === id)?.label || "일반";
}

// 상품 이름은 따로 짓지 않는다(2026-12-01): 가수마다 일반·레어 하나씩이라 '가수 + 구분'이면 된다.
function bundleTitle(product) {
  return `${artistName(product.artistId)} ${product.tier === "normal" ? "일반" : "레어"} 랜덤`;
}

function lineWord(item) {
  return PRODUCT_LINES.find((entry) => entry.id === item.line)?.label || "일반 랜덤";
}

function lineBadge(item) {
  return `<span class="line-badge ${item.line === "rare" ? "rare" : ""}">${lineWord(item)}</span>`;
}

function kindWord(kind) {
  if (kind === "solo") return "개인";
  if (kind === "group") return "그룹";
  return "미분류";
}

function blankPack() {
  return {
    id: crypto.randomUUID(),
    artistId: artistsOf("group")[0]?.id || HOLDING_ID,
    album: albumsOf(artistsOf("group")[0]?.id)[0] || "",
    cover: "",
    price: 25,
    status: "draft",
    eventType: "album",
    eventName: "",
    line: "random",
    kind: "group",
    home: false,
    cards: [],
    displayName: "",
    summary: "",
    perks: ["", "", ""],
    facts: {},
    guides: {},
    sheetNotes: ["", "", ""],
    created: new Date().toISOString().slice(0, 10),
    sort: packs.length,
    saved: false,
  };
}

// 카드는 어디서나 앞면·뒷면을 한 세트로 보여 준다(카드 관리 목록과 같은 모양).
function cardPair(card, label = "") {
  const face = (src, word) => src ? `<img src="${escapeAttr(src)}" alt="${word}" />` : `<span class="pair-empty">${word} 없음</span>`;
  return `<figure class="card-pair${Number(card.stock) > 0 || card.stock === "" || card.stock == null ? "" : " out"}"><span class="pair-faces">${face(card.front, "앞면")}${face(card.back, "뒷면")}</span>${label ? `<figcaption>${escapeAttr(label)}</figcaption>` : ""}</figure>`;
}

function faceThumb(src) {
  if (!src) return `<span class="thumb empty-face"></span>`;
  return `<img class="thumb" alt="" src="${src}" />`;
}

function packRows() {
  const rows = listedPacks();
  if (!rows.length) return `<tr><td class="empty" colspan="14">찾는 상품이 없어요.</td></tr>`;
  return rows
    .map((item) => {
      const image = item.cover ? `<img class="mini-cover" alt="" src="${item.cover}" />` : `<span class="mini-cover"></span>`;
      return `<tr data-open-pack="${item.id}">
        <td>${image}</td>
        <td>${escapeAttr(productTitle(item))}</td>
        <td>${lineBadge(item)}</td>
        <td>${escapeAttr(artistName(item.artistId))}</td>
        <td>${kindWord(item.kind)}</td>
        <td>${escapeAttr(item.album || "—")}</td>
        <td>${escapeAttr(item.eventName || "—")}</td>
        <td>${item.cards.length}종</td>
        <td>${stockLabel(item)}</td>
        <td>${item.price} TP</td>
        <td>${saleLabel(item.status)}</td>
        <td>${item.home ? "ON" : "OFF"}</td>
        <td>${escapeAttr(item.created || "—")}</td>
        <td><button class="text-btn" type="button" data-trash-pack="${escapeAttr(item.id)}">삭제</button></td>
      </tr>`;
    })
    .join("");
}

function paintPackRows() {
  const body = document.getElementById("pack-rows");
  if (body) body.innerHTML = packRows();
}

function renderPackList() {
  const statusFilters = [
    ["all", "전체"],
    ["on", "판매중"],
    ["out", "품절"],
    ["draft", "등록중"],
    ["stop", "판매중지"],
  ];
  const lineFilters = [["all", "전체"], ...PRODUCT_LINES.map((entry) => [entry.id, entry.label])];
  const kindFilters = [
    ["all", "전체"],
    ["group", "그룹"],
    ["solo", "개인"],
  ];
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>상품목록</h2>
      <div class="actions">
        <button class="text-btn" id="open-trash" type="button">삭제목록 ${trashedPacks().length}</button>
        ${DEV_TOOLS ? `<button class="text-btn" id="reset" type="button">처음 목록</button>` : ""}
        <button class="save" id="save" type="button">저장</button>
        <button class="save" id="add-pack" type="button">+ 새 상품 등록</button>
      </div>
    </div>
    <div class="list-tools">
      <label class="search">검색
        <input id="pack-query" type="search" placeholder="가수명, 앨범명, 행사명" value="${escapeAttr(query)}" />
      </label>
      <div class="tool">판매 상태
        <div class="filters">${statusFilters
        .map(([id, label]) => `<button type="button" data-status-filter="${id}" class="${id === statusFilter ? "on" : ""}">${label}</button>`)
        .join("")}</div>
      </div>
      <div class="tool">상품 구분
        <div class="filters">${lineFilters
        .map(([id, label]) => `<button type="button" data-line-filter="${id}" class="${id === lineFilter ? "on" : ""}">${label}</button>`)
        .join("")}</div>
      </div>
      <div class="tool">활동
        <div class="filters">${kindFilters
        .map(([id, label]) => `<button type="button" data-kind-filter="${id}" class="${id === kindFilter ? "on" : ""}">${label}</button>`)
        .join("")}</div>
      </div>
      <label>정렬
        <select id="pack-sort">
          <option value="recent" ${packSort === "recent" ? "selected" : ""}>최근 등록순</option>
          <option value="listed" ${packSort === "listed" ? "selected" : ""}>노출순</option>
          <option value="stock" ${packSort === "stock" ? "selected" : ""}>재고 적은순</option>
        </select>
      </label>
    </div>
    <div class="table-wrap">
      <table class="product-table">
        <thead>
          <tr>
            <th>이미지</th><th>상품명</th><th>구분</th><th>가수</th><th>활동</th><th>앨범명</th><th>행사명</th><th>카드</th><th>재고</th><th>가격</th><th>상태</th><th>노출</th><th>등록일</th><th></th>
          </tr>
        </thead>
        <tbody id="pack-rows">${packRows()}</tbody>
      </table>
    </div>`;
}

function renderSidebar() {
  const search = document.querySelector(".search");
  const list = document.getElementById("pack-list");
  if (!search || !list) return;
  const showSearch = screen === "notice" || screen === "category" || (screen === "cards" && cardView === "edit");
  search.hidden = !showSearch;
  if (screen === "category") renderCategorySidebar();
  else if (screen === "cards" && cardView === "edit") renderCardSidebar();
  else if (screen === "orders") renderOrderSidebar();
  else if (screen === "notice") renderNoticeSidebar();
  else list.innerHTML = "";
}

function memberOptions(artistId, selected) {
  return membersOf(artistId)
    .map((member) => {
      const label = member || "미확인";
      return `<option value="${member}" ${member === selected ? "selected" : ""}>${label}</option>`;
    })
    .join("");
}

function activePack() {
  if (packView === "create" && draft) return draft;
  return packs.find((pack) => pack.id === currentId);
}

function packTabs(item) {
  const tabs = [
    ["info", "기본정보"],
    ["cards", "포토카드 구성"],
    ["copy", "안내 문구"],
    ["sale", "판매/노출 설정"],
  ];
  return `
    <button class="text-btn" id="back-list" type="button">← 상품목록</button>
    <div class="form-head">
      <div>
        <p class="kicker">${escapeAttr(artistName(item.artistId))}</p>
        <h2>${escapeAttr(productTitle(item))}</h2>
      </div>
      <div class="actions">
        <button class="text-btn" type="button" data-trash-pack="${escapeAttr(item.id)}">삭제</button>
        <button class="save" id="save" type="button">저장</button>
      </div>
    </div>
    <div class="pack-tabs">
      ${tabs.map(([id, label]) => `<button type="button" data-pack-tab="${id}" class="${packTab === id ? "on" : ""}">${label}</button>`).join("")}
    </div>`;
}

function renderPackInfo(item) {
  const coverStyle = item.cover ? ` style="background-image:url('${item.cover}')"` : "";
  const category = categories.find((entry) => entry.id === item.artistId);
  const emblem = profileSrc(item.artistId, category?.profileImage || "");
  const choices = categoryChoices();
  return `
    ${packTabs(item)}
    <p class="hint">가수의 사진, 이름, 앨범 목록은 카테고리에 있어요. 여기서는 그 상품만 적어요.</p>
    <section class="app-sheet" aria-label="앱 상품 화면">
      <div class="app-cover">
        <div class="app-shot${item.cover ? " has" : ""}"${coverStyle}>${item.cover ? "" : "앨범 자켓"}</div>
        <div class="app-tools">
          <span class="app-where">이 사진이 상품 썸네일이에요</span>
          <label class="upload">앨범 자켓 올리기
            <input id="cover-file" type="file" accept="image/*" />
          </label>
          <button class="text-btn" id="clear-cover" type="button" ${item.cover ? "" : "disabled"}>이미지 빼기</button>
        </div>
      </div>
      <div class="app-body">
        <div class="app-artist">
          ${profileFace(emblem, artistName(item.artistId))}
          <label>카테고리
            <select data-field="artistId">
              ${choices.map((artist) => `<option value="${artist.id}" ${artist.id === item.artistId ? "selected" : ""}>${escapeAttr(artist.profileName || artist.name)}</option>`).join("")}
            </select>
            <span class="app-where">프로필은 카테고리 것을 그대로 써요</span>
          </label>
        </div>
        <label class="app-title">상품명
          <input data-field="displayName" value="${escapeAttr(item.displayName || "")}" placeholder="비우면 앨범명으로 나와요" />
        </label>
        <p class="app-map">상세 제목 · ${escapeAttr(appDetailTitle(item))}</p>
        <p class="app-map">목록 제목 · ${escapeAttr(appListTitle(item))}</p>
        <label class="app-summary">한줄 설명
          <input data-field="summary" value="${escapeAttr(item.summary || "")}" placeholder="공식 실물 포토카드 랜덤팩" />
          <span class="app-where">상세 제목 아래</span>
        </label>
        <div class="app-offer">
          <p class="app-lineup">${item.cards.length}종 중 랜덤 1장<span>포토카드 구성 수</span></p>
          <label>가격
            <span class="app-price"><input data-field="price" type="number" min="1" value="${item.price}" /><em>TP</em></span>
            <span class="app-where">상세 오른쪽, 목록 가격</span>
          </label>
        </div>
        <div class="app-source">
          <p class="app-where">상품명을 비우면 앨범명과 행사명이 위 제목에 들어가요. 행사명은 검색에도 써요.</p>
          <label>앨범명
            ${albumSelect(item)}
            <span class="app-where">카테고리에 등록된 앨범만 나와요</span>
          </label>
          <div class="app-event">
            <label>행사 종류
              <select data-field="eventType">
                ${EVENT_TYPES.map((event) => `<option value="${event.id}" ${event.id === item.eventType ? "selected" : ""}>${event.label}</option>`).join("")}
              </select>
            </label>
            <label>행사명
              <input data-field="eventName" value="${escapeAttr(item.eventName)}" placeholder="없으면 비움" />
            </label>
          </div>
        </div>
      </div>
    </section>`;
}

// 상품 구성 표 행. 상품 화면과 카드 화면이 같은 표를 쓴다.
function composeRows(pack) {
  return pack.cards.map((card, index) => `<tr>
        <td class="open-cell" data-edit-card="${pack.id}:${index}" title="상세 편집"><b class="code-link">${escapeAttr(card.code || card.no)}</b></td>
        <td class="faces open-cell" data-edit-card="${pack.id}:${index}" title="상세 편집">${faceThumb(card.front)}${faceThumb(card.back)}</td>
        <td><select data-card="${index}" data-card-field="member">${memberOptions(pack.artistId, card.member)}</select></td>
        <td><select data-card="${index}" data-card-field="rarity">${RARITIES.map((rarity) => `<option value="${rarity}" ${rarity === card.rarity ? "selected" : ""}>${RARITY_LABEL[rarity]}</option>`).join("")}</select></td>
        <td><input data-card="${index}" data-card-field="stock" type="number" min="0" value="${escapeAttr(String(card.stock))}" placeholder="남은 장수" /></td>
        <td class="row-actions"><button class="text-btn" type="button" data-remove-card="${index}">빼기</button></td>
      </tr>`).join("");
}

function renderPackCards(item) {
  const rows = composeRows(item);
  return `
    ${packTabs(item)}
    <div class="card-head">
      <h3>포토카드 구성 ${item.cards.length}종</h3>
      <button class="save" id="add-card" type="button">+ 카드 등록</button>
    </div>
    <p class="hint">재고 0이면 추첨에서 빠져요. 비워 두면 수량 미입력이에요.</p>
    <table class="compose-table">
      <thead>
        <tr><th>관리번호</th><th>면</th><th>멤버</th><th>등급</th><th title="입고량이 아니라 지금 남은 장수예요">현재 재고</th><th></th></tr>
      </thead>
      <tbody>${rows || `<tr><td class="empty" colspan="6">등록된 카드가 없어요.</td></tr>`}</tbody>
    </table>`;
}

function copyLines(lines) {
  return lines.join("\n");
}

function renderPackCopy(item) {
  item.facts = item.facts || {};
  item.guides = item.guides || {};
  item.perks = item.perks || ["", "", ""];
  item.sheetNotes = item.sheetNotes || ["", "", ""];
  const fact = (key, label, placeholder) => `
    <label>${label}
      <input data-fact="${key}" value="${escapeAttr(item.facts[key] || "")}" placeholder="${escapeAttr(placeholder)}" />
    </label>`;
  const guide = (key, label, lines) => `
    <label>${label}
      <textarea data-guide="${key}" placeholder="${escapeAttr(copyLines(lines))}">${escapeAttr(item.guides[key] || "")}</textarea>
    </label>`;
  return `
    ${packTabs(item)}
    <p class="hint">비워 두면 앱 기본 문구가 나와요.</p>
    <div class="grid cols-3">
      ${fact("size", "사이즈", "55 × 85 mm")}
      ${fact("type", "상품 유형", "Official MD")}
      ${fact("state", "상품 상태", "미사용 공식 MD")}
    </div>
    <div class="grid cols-3">
      ${["실물 카드", "보관 가능"].map((placeholder, index) => `
        <label>혜택 ${index + 1}
          <input data-perk="${index}" value="${escapeAttr(item.perks[index] || "")}" placeholder="${escapeAttr(placeholder)}" />
        </label>`).join("")}
    </div>
    ${guide("random", "랜덤 상품 안내", ["상품마다 구성된 포토카드 중 1장이 랜덤으로 제공돼요.", "동일한 카드가 다시 나올 수 있어요."])}
    ${guide("photocard", "포토카드 안내", ["뽑은 포토카드는 보유카드에서 확인이 가능해요.", "배송 기능은 추후 업데이트 될 예정이에요.(국내, 해외)", "한 줄에 하나씩 적어요."])}
    <div class="grid cols-3">
      ${["뽑은 카드는 보유 카드에 보관됩니다.", "동일 카드가 중복으로 뽑힐 수 있습니다."].map((placeholder, index) => `
        <label>결제 안내 ${index + 1}
          <input data-sheet-note="${index}" value="${escapeAttr(item.sheetNotes[index] || "")}" placeholder="${escapeAttr(placeholder)}" />
        </label>`).join("")}
    </div>`;
}

function renderPackSale(item) {
  const gaps = blockers(item);
  const sellable = gaps.length === 0;
  return `
    ${packTabs(item)}
    <div class="grid">
      <label>노출 상태
        <select data-field="listed">
          <option value="1" ${item.home ? "selected" : ""}>노출</option>
          <option value="0" ${item.home ? "" : "selected"}>미노출</option>
        </select>
        <span class="field-help">노출이면 홈과 가수 상품에 나와요.</span>
      </label>
      <label>판매 상태
        <select data-field="selling">
          <option value="draft" ${item.status === "draft" ? "selected" : ""}>등록중</option>
          <option value="on" ${item.status === "on" ? "selected" : ""} ${sellable || item.status === "on" ? "" : "disabled"}>판매중</option>
          <option value="out" ${item.status === "out" ? "selected" : ""}>품절</option>
          <option value="stop" ${item.status === "stop" ? "selected" : ""}>판매중지</option>
          ${item.status === "soon" ? `<option value="soon" selected>입고예정</option>` : ""}
        </select>
        <span class="field-help">판매중은 상품 정보, 카드, 재고가 있을 때만 바꿀 수 있어요.</span>
      </label>
    </div>
    <p class="hint">노출로 두고 품절이면 앱에 품절, 입고예정이면 입고예정으로 나와요. 미노출이면 목록에서 빠져요.</p>
    <div class="home-row">
      <span class="hint">노출 순서 ${sortedPacks().findIndex((pack) => pack.id === item.id) + 1}</span>
      <button class="text-btn" data-move="pack" data-dir="-1" type="button">위로</button>
      <button class="text-btn" data-move="pack" data-dir="1" type="button">아래로</button>
    </div>
    <div class="blockers ${sellable ? "ok" : ""}">
      <h3>${sellable ? "판매로 올릴 수 있다" : "판매로 올리기 전에 채울 것"}</h3>
      <ul>${(sellable ? ["고정 항목이 다 찼다"] : gaps).map((gap) => `<li>${gap}</li>`).join("")}</ul>
    </div>`;
}

function erasePacks(ids) {
  const list = packs.filter((pack) => ids.includes(pack.id) && pack.deletedAt);
  if (!list.length) return;
  const ask = list.length === 1
    ? `${productTitle(list[0])} 상품을 완전히 삭제할까요? 되돌릴 수 없어요.`
    : `${list.length}개 상품을 완전히 삭제할까요? 되돌릴 수 없어요.`;
  if (!window.confirm(ask)) return;
  const gone = new Set(list.map((pack) => pack.id));
  packs = packs.filter((pack) => !gone.has(pack.id));
  banners.forEach((banner) => {
    if (gone.has(banner.packId)) banner.packId = "";
  });
  gone.forEach((id) => selectedTrashIds.delete(id));
  if (gone.has(currentId)) currentId = activePacks()[0]?.id || "";
  saveRegister();
  toast(list.length === 1 ? "상품을 삭제했다" : `${list.length}개 상품을 삭제했다`);
  render();
}

function renderPackTrash() {
  const rows = trashedPacks();
  const visible = new Set(rows.map((item) => item.id));
  selectedTrashIds.forEach((id) => {
    if (!visible.has(id)) selectedTrashIds.delete(id);
  });
  const picked = rows.filter((item) => selectedTrashIds.has(item.id));
  const allOn = rows.length > 0 && picked.length === rows.length;
  const body = rows.length
    ? rows.map((item) => {
        const image = item.cover ? `<img class="mini-cover" alt="" src="${item.cover}" />` : `<span class="mini-cover"></span>`;
        const on = selectedTrashIds.has(item.id);
        return `<tr class="${on ? "is-selected" : ""}">
          <td><input type="checkbox" data-trash-check="${escapeAttr(item.id)}" ${on ? "checked" : ""} /></td>
          <td>${image}</td>
          <td>${escapeAttr(productTitle(item))}</td>
          <td>${escapeAttr(artistName(item.artistId))}</td>
          <td>${escapeAttr(item.album || "—")}</td>
          <td>${escapeAttr(item.eventName || "—")}</td>
          <td>${escapeAttr(dayLabel(item.deletedAt))}</td>
          <td><button class="text-btn" type="button" data-erase-pack="${escapeAttr(item.id)}">삭제</button></td>
        </tr>`;
      }).join("")
    : `<tr><td class="empty" colspan="8">삭제목록이 비어 있어요.</td></tr>`;
  document.getElementById("main").innerHTML = `
    <button class="text-btn" id="back-list" type="button">← 상품목록</button>
    <div class="form-head">
      <h2>삭제목록</h2>
      <div class="actions">
        <button class="save" id="erase-selected" type="button" ${picked.length ? "" : "disabled"}>선택 ${picked.length}건 삭제</button>
      </div>
    </div>
    <p class="hint">상품관리에서 삭제한 상품이 여기 쌓여요. 여러 개를 고른 뒤 한 번에 지우거나, 한 줄에서 바로 지울 수 있어요. 여기서 삭제하면 상품이 사라져요.</p>
    <div class="table-wrap">
      <table class="product-table trash-table">
        <thead>
          <tr>
            <th><input id="trash-all" type="checkbox" ${allOn ? "checked" : ""} ${rows.length ? "" : "disabled"} /></th>
            <th>이미지</th><th>상품명</th><th>가수</th><th>앨범명</th><th>행사명</th><th>삭제한 날</th><th></th>
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
  const all = document.getElementById("trash-all");
  if (all) all.indeterminate = picked.length > 0 && !allOn;
}

function renderPackDetail() {
  const item = activePacks().find((pack) => pack.id === currentId) || activePacks()[0];
  if (!item) {
    document.getElementById("main").innerHTML = `<p class="empty">등록된 상품이 없어요.</p>`;
    return;
  }
  currentId = item.id;
  const body = packTab === "cards"
    ? renderPackCards(item)
    : packTab === "sale"
      ? renderPackSale(item)
      : packTab === "copy"
        ? renderPackCopy(item)
        : renderPackInfo(item);
  document.getElementById("main").innerHTML = body;
}

function renderPackCreate() {
  const item = draft || blankPack();
  draft = item;
  const choices = categoryChoices();
  const coverStyle = item.cover ? ` style="background-image:url('${item.cover}')"` : "";
  const next = item.saved
    ? `<button class="save" id="go-cards" type="button">포토카드 등록하기</button>`
    : `<button class="save" id="save-new" type="button">저장</button>`;
  document.getElementById("main").innerHTML = `
    <button class="text-btn" id="back-list" type="button">← 상품목록</button>
    <div class="form-head">
      <div>
        <p class="kicker">새 상품</p>
        <h2>상품 등록</h2>
      </div>
    </div>
    <p class="hint">카테고리에서 가수를 고르고, 앨범 자켓과 가격을 저장한 다음 포토카드를 등록해요.</p>
    <div class="grid">
      <label>1. 카테고리
        <select data-field="artistId">
          ${choices.map((artist) => `<option value="${artist.id}" ${artist.id === item.artistId ? "selected" : ""}>${escapeAttr(artist.profileName || artist.name)} · ${kindWord(artist.kind)}</option>`).join("")}
        </select>
        <span class="field-help">이름, 그룹/개인, 앨범 목록은 카테고리에 있어요.</span>
      </label>
      <label>2. 앨범명
        ${albumSelect(item)}
        <span class="field-help">카테고리에 적어 둔 앨범만 고를 수 있어요.</span>
      </label>
      <label>3. 행사명
        <select data-field="eventType">
          ${EVENT_TYPES.map((event) => `<option value="${event.id}" ${event.id === item.eventType ? "selected" : ""}>${event.label}</option>`).join("")}
        </select>
        <input data-field="eventName" value="${escapeAttr(item.eventName)}" placeholder="없으면 비움" />
        <span class="field-help">같은 앨범이라도 행사가 다르면 상품을 나눠요.</span>
      </label>
    </div>
    <h3 class="field-title">4. 앨범 자켓</h3>
    <div class="cover">
      <div class="cover-slot${item.cover ? " has" : ""}"${coverStyle}>${item.cover ? "" : "자켓 없음"}</div>
      <div class="cover-copy">
        <p class="hint">앨범 자켓을 올리면 그 사진이 상품 썸네일이 돼요. 목록과 상세에 이 사진이 나와요.</p>
        ${profileFace(profileSrc(item.artistId), artistName(item.artistId))}
        <label class="upload">앨범 자켓 올리기
          <input id="cover-file" type="file" accept="image/*" />
        </label>
        <button class="text-btn" id="clear-cover" type="button" ${item.cover ? "" : "disabled"}>이미지 빼기</button>
      </div>
    </div>
    <div class="price-save">
      <label>5. 가격
        <span class="app-price"><input data-field="price" type="number" min="1" value="${item.price}" /><em>TP</em></span>
      </label>
      <div class="actions">${next}</div>
    </div>`;
}

function renderMain() {
  if (packView === "create") renderPackCreate();
  else if (packView === "detail") renderPackDetail();
  else if (packView === "trash") renderPackTrash();
  else renderPackList();
}


function bannerCard(banner) {
  const mid = banner.place === "mid";
  const shot = banner.image
    ? `<img src="${escapeAttr(banner.image)}" alt="" />`
    : `<span class="banner-empty">이미지 없음</span>`;
  return `<div class="banner-row">
    <div class="banner-shot${mid ? " is-mid" : " is-top"}${banner.image ? " has" : ""}">
      ${shot}
      <span class="banner-copy">
        <strong>${escapeAttr(banner.line1 || "문구 1")}</strong>
        <span>${escapeAttr(banner.line2 || "문구 2")}</span>
      </span>
    </div>
    <div class="stack">
      <label class="upload">배너 이미지 올리기
        <input data-banner-file="${banner.id}" type="file" accept="image/*" />
      </label>
      <label>배너 문구 1
        <input data-banner-line1="${banner.id}" value="${escapeAttr(banner.line1 || "")}" placeholder="큰 글자" />
      </label>
      <label>배너 문구 2
        <input data-banner-line2="${banner.id}" value="${escapeAttr(banner.line2 || "")}" placeholder="작은 글자" />
      </label>
      <label>누르면 열리는 상품
        <select data-banner-pack="${banner.id}">
          ${sortedPacks()
            .map((item) => `<option value="${item.id}" ${item.id === banner.packId ? "selected" : ""}>${packLabel(item)}</option>`)
            .join("")}
        </select>
      </label>
      <label class="check">배너 노출
        <input data-banner-on="${banner.id}" type="checkbox" ${banner.on ? "checked" : ""} />
      </label>
      <label>링크
        <select data-banner-link="${banner.id}">
          ${[["product", "상품 상세"], ["artist", "가수 페이지"], ["all", "전체 상품"], ["album", "마이앨범"], ["notice", "공지사항"], ["url", "외부 링크"], ["none", "없음"]].map(([id, label]) => `<option value="${id}" ${(banner.link || "product") === id ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </label>
      <div class="date-row">
        <label>노출 시작<input data-banner-start="${banner.id}" type="date" value="${escapeAttr(banner.start || "")}" /></label>
        <label>노출 종료<input data-banner-end="${banner.id}" type="date" value="${escapeAttr(banner.end || "")}" /></label>
      </div>
      <div class="actions">
        <button class="text-btn" data-banner-move="${banner.id}" data-dir="-1" type="button">위로</button>
        <button class="text-btn" data-banner-move="${banner.id}" data-dir="1" type="button">아래로</button>
        <button class="text-btn" data-banner-delete="${banner.id}" data-ask-delete type="button">삭제</button>
      </div>
    </div>
  </div>`;
}

// 상단 배너 자리는 앱 홈에서 뺐다(2026-11-24). 관리자도 배너 한 종류(place=mid)만 다룬다(2026-12-07). 예전 상단 배너 데이터는 지우지 않고 둔다.
function renderDisplay() {
  const top = sortedBanners().filter((banner) => banner.place !== "mid");
  const mid = sortedBanners().filter((banner) => banner.place === "mid");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>배너</h2>
      <div class="actions">
        ${DEV_TOOLS ? `<button class="text-btn" id="reset" type="button">처음 목록</button>` : ""}
        <button class="save" id="save" type="button">저장</button>
      </div>
    </div>
    <section class="banner-block">
      <div class="form-head">
        <h3>배너 <small class="dim">${mid.filter((banner) => banner.on && banner.image).length}개 노출 중</small></h3>
        <button class="text-btn" id="add-mid-banner" type="button">배너 추가</button>
      </div>
      <p class="hint">앱 홈 아래쪽 가로 띠예요(비율 1024:191). 이미지를 올리고 <b>배너 노출</b>을 켜야 보여요.</p>
      ${mid.map(bannerCard).join("") || `<p class="empty">배너가 없어요.</p>`}
      ${top.length ? `<p class="hint">예전 상단 배너 ${top.length}개는 앱에 자리가 없어서 보이지 않아요(2026-11-24에 홈 상단 배너를 뺐어요). 여기에도 표시하지 않아요.</p>` : ""}
    </section>`;
}

function profileSrc(artistId, uploaded = "") {
  if (uploaded) return uploaded;
  if (artistEmblems[artistId]) return artistEmblems[artistId];
  if (PROFILE_PHOTOS[artistId]) return PROFILE_PHOTOS[artistId];
  return activePacks().find((pack) => pack.artistId === artistId && pack.cover)?.cover || "";
}

function profileFace(src, name) {
  const face = src
    ? `<img class="profile-face" alt="" src="${escapeAttr(src)}" />`
    : `<span class="profile-face"></span>`;
  return `<span class="profile-chip">${face}<strong>${escapeAttr(name || "프로필명 없음")}</strong></span>`;
}

function applyProfileName(category) {
  const name = artistName(category.id) || "미분류";
  category.profileName = name;
  packs.forEach((pack) => {
    if (pack.artistId === category.id) pack.artistName = name;
  });
  if (draft?.artistId === category.id) draft.artistName = name;
}

const escapeAttr = esc;

function orderStatusLabel(status) {
  return ORDER_STATUS.find(([id]) => id === status)?.[1] || status;
}

function purchaseDetail(order) {
  const lines = orderLines(order);
  const cards = lines.map((card) => `
    <tr>
      <td>${escapeAttr(card.ids.join(", "))}</td>
      <td>${cardPCode(card) ? `<b class="mono">${escapeAttr(cardPCode(card))}</b> ` : ""}${escapeAttr(card.artist)} ${escapeAttr(card.album)}${cardPCode(card) ? "" : ` ${escapeAttr(card.no)}`}</td>
      <td>${escapeAttr(card.member || "없음")}</td>
      <td>${card.count}</td>
    </tr>`).join("");
  const amount = Number.isFinite(order.price) ? `${order.price}TP` : "—";
  return `
    <section class="sale-detail">
      <h3>${escapeAttr(order.id)} · ${escapeAttr(order.productName || order.album || "상품")}</h3>
      <p>랜덤팩 구매</p>
      <dl>
        <div><dt>구매일</dt><dd>${escapeAttr(order.purchasedOn || "없음")}</dd></div>
        <div><dt>장수</dt><dd>${order.count || lines.reduce((sum, card) => sum + card.count, 0)}장</dd></div>
        <div><dt>금액</dt><dd>${amount}</dd></div>
      </dl>
      <table>
        <thead><tr><th>보유 번호</th><th>디자인</th><th>멤버</th><th>수량</th></tr></thead>
        <tbody>${cards}</tbody>
      </table>
    </section>
  `;
}

function orderLines(order) {
  const groups = new Map();
  (order.cards || []).forEach((card) => {
    const key = [card.artist, card.album, cardPCode(card) || card.no, card.member].join("|");
    const found = groups.get(key);
    if (found) {
      found.count += 1;
      found.ids.push(card.id);
    } else groups.set(key, { ...card, count: 1, ids: [card.id] });
  });
  return [...groups.values()];
}

function saveOrders() {
  Data.put("orders", { orders });
}

function loadOrderStore() {
  try {
    const saved = Data.get("orders");
    if (Array.isArray(saved?.orders)) return saved.orders;
  } catch (error) {
    console.warn(error);
  }
  return [];
}

function orderAmount(order) {
  if (order.kind === "purchase") return Number.isFinite(order.price) ? `${order.price} TP` : "—";
  return shipFeeLabel(order);
}

// 고객 택배비(TP, 2026-12-10). paid 결제함 · due 금액 정함(고객 결제 대기) · quote 금액 정해야 함 · refunded 환불함.
function shipFeeLabel(order) {
  const tp = Number(order.feeTp || 0).toLocaleString("ko-KR");
  if (order.feeStatus === "paid") return `${tp} TP · 결제됨`;
  if (order.feeStatus === "due") return `${tp} TP · 고객 결제 대기`;
  if (order.feeStatus === "quote") return "금액 정해야 함";
  if (order.feeStatus === "refunded") return `${tp} TP · 환불함`;
  return order.feeText || "미정";
}
// 금액과 상태를 나눠서: 금액은 굵게, 상태는 색 배지(2026-12-10 사용자: 글자만 이어 붙여 나열 같았다).
function shipFeeHtml(order) {
  const tp = `<b class="fee-tp">${Number(order.feeTp || 0).toLocaleString("ko-KR")}<small> TP</small></b>`;
  const badge = (cls, text) => UI.chip(text, cls);
  if (order.feeStatus === "paid") return `${tp} ${badge("done", "결제됨")}`;
  if (order.feeStatus === "due") return `${tp} ${badge("prep", "고객 결제 대기")}`;
  if (order.feeStatus === "quote") return badge("new", "금액 정해야 함");
  if (order.feeStatus === "refunded") return `${tp} ${badge("warn", "환불함")}`;
  return escapeAttr(order.feeText || "미정");
}
// 배송 준비를 시작해도 되는지: 예전 주문(상태 없음)은 막지 않는다.
function shipFeeReady(order) {
  return !order.feeStatus || order.feeStatus === "paid";
}

const SHIP_STATUSES = ["shipping_requested", "preparing"];
// 단계 탭 라벨. 배지·스테퍼에는 ORDER_STATUS의 이름을 쓴다.
const STEP_LABEL = { shipping_requested: "신규 요청", preparing: "배송 준비", shipped: "배송중", delivered: "배송완료" };
// 단계마다 관리자가 할 일. 단계 표 아래 안내줄과 상세의 '다음 할 일'에 쓴다.
const STEP_TODO = {
  shipping_requested: "주문 내용을 확인하고 배송 준비를 시작해요.",
  preparing: "카드를 확인해 포장하고, 택배사와 송장번호를 적어 발송처리해요.",
  shipped: "발송 정보를 확인하고, 지연이나 반송이 생기면 표시해요.",
  delivered: "끝난 주문이에요. 기록만 봐요.",
  all: "모든 단계를 한 번에 봐요. 처리할 주문은 단계 탭에서 고르는 게 안전해요.",
  exception: "보류·지연·반송 주문이에요. 보류 주문은 풀어야 준비·발송할 수 있어요.",
};

function orderScope(order) {
  return orderView === "purchase" ? order.kind === "purchase" : order.kind !== "purchase";
}

// 배송 보류. 보류 중에는 준비·발송·송장 업로드가 모두 막힌다. 단순 주의는 관리자 메모에 적는다.
function isHeld(order) {
  return order.kind !== "purchase" && Boolean(order.problem);
}

function hasException(order) {
  return order.kind !== "purchase" && (isHeld(order) || order.exception === "delay" || order.exception === "return");
}

function orderMatchesFilter(order, id) {
  if (orderView === "purchase" || id === "all") return true;
  if (id === "exception") return hasException(order);
  if (id === "outbound") return SHIP_STATUSES.includes(order.status);
  return order.status === id;
}

// 단계 탭을 뺀 조회 조건(검색·국내외·국가·기간). 단계별 건수도 이 조건으로 센다.
function orderInQuery(order) {
  if (!orderScope(order)) return false;
  const text = query.trim().toLowerCase();
  if (text) {
    const hay = [order.id, order.receiver, order.phone, order.email, order.tracking, order.place, order.productName].join(" ").toLowerCase();
    if (!hay.includes(text)) return false;
  }
  if (order.kind !== "purchase") {
    const overseas = Boolean(order.place) && order.place !== "대한민국";
    if (regionFilter === "domestic" && overseas) return false;
    if (regionFilter === "overseas" && !overseas) return false;
    if (countryFilter && order.place !== countryFilter) return false;
  }
  const day = order.kind === "purchase" ? order.purchasedOn : order.requestedOn;
  if (dateFrom && (!day || day < dateFrom)) return false;
  if (dateTo && (!day || day > dateTo)) return false;
  return true;
}

function orderVisible(order) {
  return orderInQuery(order) && orderMatchesFilter(order, orderFilter);
}

function visibleShipOrders() {
  return orders.filter((order) => isShipOrder(order) && orderVisible(order));
}

// 선택은 '지금 보이는 목록' 안에서만 유효하다. 필터·탭이 바뀌어 목록에서 빠진 주문은 선택에서도 빠진다.
function pickedOrders() {
  const visible = visibleShipOrders();
  const ids = new Set(visible.map((order) => order.id));
  [...selectedOrderIds].forEach((id) => {
    if (!ids.has(id)) selectedOrderIds.delete(id);
  });
  return visible.filter((order) => selectedOrderIds.has(order.id));
}

function clearOrderSelection() {
  selectedOrderIds = new Set();
  shipPanel = false;
}

// 송장 양식에 들어갈 주문: 체크한 주문이 있으면 그 안에서만(신규·준비, 보류 제외) 고른다.
// 체크한 주문 중 처리 가능한 게 없으면 목록으로 넘어가지 않고 비운다. 아무것도 안 체크했을 때만 보이는 목록 전체.
function trackingTargets() {
  const ready = (order) => SHIP_STATUSES.includes(order.status) && !isHeld(order);
  const picked = pickedOrders();
  if (picked.length) return { list: picked.filter(ready), fromPick: true };
  return { list: visibleShipOrders().filter(ready), fromPick: false };
}

// 송장 업로드 결과를 지금 보이는 목록 안/밖으로 나눈다. 밖의 주문은 체크해야 같이 처리된다.
function uploadGroups() {
  const ok = uploadPreview?.ok || [];
  const inside = [];
  const outside = [];
  ok.forEach((row) => {
    const order = orders.find((item) => item.id === row.id);
    (order && orderVisible(order) ? inside : outside).push(row);
  });
  return { inside, outside, bad: uploadPreview?.bad || [] };
}

function renderOrderSidebar() {
  const list = document.getElementById("pack-list");
  if (list) list.innerHTML = "";
}

function isShipOrder(order) {
  return order.kind !== "purchase";
}

function cardCount(order) {
  return (order.cards || order.cardIds || []).length;
}

function orderBadge(order) {
  if (order.kind === "purchase") return "랜덤팩 구매";
  if (order.exception === "delay") return "배송지연";
  if (order.exception === "return") return "반송";
  if (order.problem) return "배송 보류";
  return orderStatusLabel(order.status);
}

// 상태 배지(색 포함). 예외가 걸린 주문은 상태 뒤에 예외 배지를 하나 더 붙인다.
function orderBadgeHtml(order) {
  if (order.kind === "purchase") return UI.chip("결제 완료", "done");
  const main = UI.chip(orderStatusLabel(order.status), ORDER_BADGE_CLASS[order.status] || "");
  const extras = [];
  if (order.exception === "delay") extras.push(UI.chip("배송지연", "warn"));
  if (order.exception === "return") extras.push(UI.chip("반송", "warn"));
  if (order.problem) extras.push(UI.chip("보류", "hold"));
  return main + extras.join("");
}

function carrierText(order) {
  return order.carrier === "기타" ? (order.carrierName || "기타") : (order.carrier || "");
}

function shortDay(value) {
  const text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.slice(2).replaceAll("-", ".") : (text || "—");
}

function captureBulkDraft() {
  const carrier = document.getElementById("bulk-carrier");
  if (carrier) bulkCarrier = carrier.value;
  const carrierName = document.getElementById("bulk-carrier-name");
  if (carrierName) bulkCarrierName = carrierName.value;
  document.querySelectorAll("[data-bulk-track]").forEach((input) => {
    bulkTracks[input.dataset.bulkTrack] = input.value;
  });
  document.querySelectorAll("[data-bulk-cost]").forEach((input) => {
    bulkCosts[input.dataset.bulkCost] = input.value;
  });
}

function xmlCell(value) {
  return `<Cell><Data ss:Type="String">${escapeAttr(value ?? "")}</Data></Cell>`;
}

function xmlRow(values) {
  return `<Row>${values.map(xmlCell).join("")}</Row>`;
}

function cardEventName(card) {
  const pack = packs.find((item) => artistName(item.artistId) === card.artist && item.album === card.album);
  return pack?.eventName || "";
}

function excelWorkbook(list) {
  const ordersSheet = [
    ["주문번호", "날짜", "회원ID", "받는사람", "전화번호", "이메일", "국가", "우편번호", "주소", "상세주소", "카드수", "배송비", "상태", "택배사", "송장번호", "실제 택배비"],
    ...list.map((order) => [
      order.id,
      order.kind === "purchase" ? (order.purchasedOn || "") : (order.requestedOn || ""),
      "",
      order.kind === "purchase" ? "" : (order.receiver || ""),
      order.kind === "purchase" ? "" : (order.phone || ""),
      order.kind === "purchase" ? "" : (order.email || ""),
      order.kind === "purchase" ? "" : (order.place || ""),
      order.kind === "purchase" ? "" : (order.postcode || ""),
      order.kind === "purchase" ? "" : (order.address || ""),
      order.kind === "purchase" ? "" : (order.addressDetail || ""),
      String(order.kind === "purchase" ? (order.count || cardCount(order)) : cardCount(order)),
      orderAmount(order),
      orderBadge(order),
      order.carrier === "기타" ? (order.carrierName || "기타") : (order.carrier || ""),
      order.tracking || "",
      order.handDelivered ? "0 (직접 전달)" : (order.shipCost ?? ""),
    ]),
  ];
  const cardSheet = [["주문번호", "userCardId", "아티스트", "앨범", "행사", "카드번호(P)", "멤버", "수량", "획득일"]];
  list.forEach((order) => {
    (order.cards || []).forEach((card) => {
      cardSheet.push([
        order.id,
        card.id || "",
        card.artist || "",
        card.album || "",
        cardEventName(card),
        cardPCode(card) || card.no || "",
        card.member || "",
        "1",
        card.purchasedOn || "",
      ]);
    });
  });
  const sheet = (name, rows) => `<Worksheet ss:Name="${escapeAttr(name)}"><Table>${rows.map(xmlRow).join("")}</Table></Worksheet>`;
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${sheet("주문목록", ordersSheet)}
${sheet("카드상세", cardSheet)}
</Workbook>`;
}

function downloadText(filename, mime, text) {
  const blob = new Blob([text], { type: mime });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function downloadOrdersExcel(list) {
  if (!list.length) {
    toast("다운로드할 배송 주문이 없어요");
    return;
  }
  downloadText("photocard-orders.xls", "application/vnd.ms-excel", excelWorkbook(list));
}

function trackingCsv(list) {
  const lines = ["주문번호,택배사,송장번호,택배비"];
  list.forEach((order) => {
    const carrier = order.carrier === "기타" ? (order.carrierName || "") : (order.carrier || "");
    lines.push([order.id, carrier, order.tracking || "", order.shipCost ?? ""].map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","));
  });
  return `\uFEFF${lines.join("\n")}`;
}

function parseTrackingText(text) {
  const raw = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("<?xml"));
  const split = (line) => {
    const cells = [];
    let current = "";
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') {
        quoted = !quoted;
        continue;
      }
      if (!quoted && (ch === "," || ch === "\t")) {
        cells.push(current.trim());
        current = "";
        continue;
      }
      current += ch;
    }
    cells.push(current.trim());
    return cells;
  };
  const rows = lines.map(split);
  const head = rows[0].map((cell) => cell.replace(/\s/g, ""));
  const column = (name) => head.findIndex((cell) => cell.includes(name));
  const idCol = column("주문번호");
  if (idCol < 0) {
    return rows.filter((row) => row.some(Boolean)).map((row) => ({ id: row[0] || "", carrier: row[1] || "", tracking: row[2] || "" }));
  }
  return rows.slice(1).filter((row) => row.some(Boolean)).map((row) => ({
    id: row[idCol] || "",
    carrier: row[column("택배")] || "",
    tracking: row[column("송장")] || "",
    cost: column("택배비") >= 0 ? row[column("택배비")] || "" : "",
  }));
}

function reviewTracking(rows) {
  const seen = new Set();
  const ok = [];
  const bad = [];
  rows.forEach((row) => {
    const order = orders.find((item) => item.id === row.id && isShipOrder(item));
    let reason = "";
    if (!row.id || !order) reason = "존재하지 않는 주문번호";
    else if (seen.has(row.id)) reason = "중복 주문번호";
    else if (!row.tracking) reason = "송장번호 없음";
    else if (!row.carrier) reason = "택배사 없음";
    else if (order.status === "shipped" || order.status === "delivered") reason = "이미 발송된 주문";
    else if (order.problem) reason = "배송 보류 중";
    else if (!SHIP_STATUSES.includes(order.status)) reason = "발송할 수 없는 단계";
    seen.add(row.id);
    if (reason) bad.push({ ...row, reason });
    else ok.push(row);
  });
  return { ok, bad };
}

// 검토 패널을 띄운 뒤 주문이 보류되거나 먼저 발송됐을 수 있으니, 적용 직전에 같은 검사를 한 번 더 한다.
function applyTrackingRows(rows) {
  const { ok, bad } = reviewTracking(rows);
  ok.forEach((row) => {
    const order = orders.find((item) => item.id === row.id);
    if (!order) return;
    order.carrier = row.carrier;
    order.carrierName = "";
    order.tracking = row.tracking;
    if (String(row.cost ?? "").trim() !== "") order.shipCost = Math.max(0, Math.floor(Number(String(row.cost).replace(/[^\d]/g, "")) || 0));
    order.status = "shipped";
    order.shippedOn = new Date().toISOString().slice(0, 10);
  });
  saveOrders();
  return { applied: ok.length, skipped: bad };
}

function orderFilterBar() {
  const places = [...new Set(orders.filter(isShipOrder).map((order) => order.place).filter(Boolean))];
  const dirty = regionFilter !== "all" || countryFilter || dateFrom || dateTo || query.trim();
  const shipTools = orderView === "ship" ? `
    <label>국내/해외
      <select id="region-filter">
        <option value="all" ${regionFilter === "all" ? "selected" : ""}>전체</option>
        <option value="domestic" ${regionFilter === "domestic" ? "selected" : ""}>국내</option>
        <option value="overseas" ${regionFilter === "overseas" ? "selected" : ""}>해외</option>
      </select>
    </label>
    <label>국가
      <select id="country-filter">
        <option value="">전체</option>
        ${places.map((place) => `<option value="${escapeAttr(place)}" ${place === countryFilter ? "selected" : ""}>${escapeAttr(place)}</option>`).join("")}
      </select>
    </label>` : "";
  return `
    <div class="ofilters">
      <label class="ofilter-q">검색
        <input id="order-query" type="search" value="${escapeAttr(query)}" placeholder="${orderView === "ship" ? "주문번호, 받는 사람, 전화, 송장" : "주문번호, 상품"}" />
      </label>
      ${shipTools}
      <label class="ofilter-d">${orderView === "ship" ? "요청일" : "구매일"}
        <span class="date-pair"><input id="date-from" type="date" value="${escapeAttr(dateFrom)}" /><input id="date-to" type="date" value="${escapeAttr(dateTo)}" /></span>
      </label>
      ${dirty ? `<button class="text-btn" id="order-reset" type="button">조건 지우기</button>` : ""}
    </div>`;
}

function orderSegment() {
  const shipCount = orders.filter(isShipOrder).length;
  const purchaseCount = orders.filter((order) => order.kind === "purchase").length;
  return `
    <div class="oseg" role="tablist">
      <button type="button" role="tab" class="${orderView === "purchase" ? "on" : ""}" data-order-view="purchase">뽑기 결제 <b>${purchaseCount}</b></button>
      <button type="button" role="tab" class="${orderView === "ship" ? "on" : ""}" data-order-view="ship">배송 주문 <b>${shipCount}</b></button>
      <button type="button" role="tab" class="${orderView === "cal" ? "on" : ""}" data-order-view="cal">달력</button>
    </div>`;
}

// 뽑기에서 나온 카드(2026-12-11 사용자: 상품에서 나온 아이돌 카드 명 노출) — 사진 + P번호 + 멤버. 3장 넘으면 '외 N장'.
// 배송 주문 목록의 카드 칸(2026-12-11 사용자: 여러 장을 한 번에 배송할 수 있어 사진을 늘어놓으면 안 된다)
// → 총 장수 + 그룹별 장수만 한 줄로(예: 12장 · 트와이스 7 · 방탄소년단 5). 카드 하나하나는 오른쪽 상세에서 본다.
function shipCardsCell(order) {
  const total = cardCount(order);
  const by = new Map();
  (order.cards || []).forEach((card) => { const key = card.artist || "기타"; by.set(key, (by.get(key) || 0) + 1); });
  const groups = [...by.entries()].sort((a, b) => b[1] - a[1]);
  const text = groups.slice(0, 2).map(([name, n]) => `${escapeAttr(name)} ${n}`).join(" · ") + (groups.length > 2 ? ` 외 ${groups.length - 2}그룹` : "");
  return `<b>${total}장</b>${text ? `<small class="dim">${text}</small>` : ""}`;
}
function purchaseCardsCell(order) {
  const cards = order.cards || [];
  if (!cards.length) return `<span class="dim">—</span>`;
  const one = (card) => `<span class="pu-card">${card.front ? `<img src="${escapeAttr(cardImgSrc(card.front))}" alt="" loading="lazy" />` : ""}<span>${card.code ? `<b class="mono">${escapeAttr(card.code)}</b> ` : ""}${escapeAttr(card.member || card.artist || "")}</span></span>`;
  return `${cards.slice(0, 3).map(one).join("")}${cards.length > 3 ? `<small class="dim">외 ${cards.length - 3}장</small>` : ""}`;
}
// 앱 주문 관리 › 달력(2026-12-11 사용자): 날짜마다 앱 뽑기 장수 · TP와 배송 신청 건수. 날짜를 누르면 그날 뽑기 결제가 아래에 나온다.
let orderCalMonth = "";
let orderCalDay = "";
function renderOrderCalendar() {
  const today = new Date().toISOString().slice(0, 10);
  if (!orderCalMonth) orderCalMonth = today.slice(0, 7);
  const purchases = orders.filter((order) => order.kind === "purchase");
  const ships = orders.filter(isShipOrder);
  const dayOf = (order) => String(order.purchasedOn || order.requestedOn || order.createdAt || "").slice(0, 10);
  const shipDay = (order) => String(order.requestedOn || order.createdAt || "").slice(0, 10);
  const [y, m] = orderCalMonth.split("-").map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i += 1) cells.push(`<div class="ocal-cell is-blank"></div>`);
  let monthQty = 0, monthTp = 0, monthShip = 0;
  for (let d = 1; d <= days; d += 1) {
    const day = `${orderCalMonth}-${String(d).padStart(2, "0")}`;
    const list = purchases.filter((order) => dayOf(order) === day);
    const qty = list.reduce((sum, order) => sum + Number(order.count || (order.cards || []).length || 0), 0);
    const tp = list.reduce((sum, order) => sum + (Number.isFinite(order.price) ? order.price : 0), 0);
    const ship = ships.filter((order) => shipDay(order) === day).length;
    monthQty += qty; monthTp += tp; monthShip += ship;
    cells.push(`<button type="button" class="ocal-cell${day === orderCalDay ? " on" : ""}${day === today ? " is-today" : ""}" data-ocal-day="${day}">
      <span class="ocal-d">${d}</span>
      ${qty ? `<span class="ocal-l">뽑기 <b>${qty}장</b></span><span class="ocal-l dim">${tp.toLocaleString("ko-KR")}TP</span>` : ""}
      ${ship ? `<span class="ocal-l is-ship">배송 ${ship}건</span>` : ""}
    </button>`);
  }
  const pick = orderCalDay.startsWith(orderCalMonth) ? purchases.filter((order) => dayOf(order) === orderCalDay) : [];
  const pickShip = orderCalDay.startsWith(orderCalMonth) ? ships.filter((order) => shipDay(order) === orderCalDay) : [];
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${orderSegment()}</div>
    <div class="ocal-top">
      <button type="button" class="text-btn" data-ocal-move="-1" aria-label="이전 달">‹</button>
      <b>${y}년 ${m}월</b>
      <button type="button" class="text-btn" data-ocal-move="1" aria-label="다음 달">›</button>
      <span class="dim">이번 달 뽑기 <b>${monthQty}장</b> · ${monthTp.toLocaleString("ko-KR")}TP · 배송 신청 ${monthShip}건</span>
    </div>
    <div class="ocal-week">${["일", "월", "화", "수", "목", "금", "토"].map((w) => `<span>${w}</span>`).join("")}</div>
    <div class="ocal-grid">${cells.join("")}</div>
    ${orderCalDay ? `<h3 class="ocal-h">${Number(orderCalDay.slice(5, 7))}월 ${Number(orderCalDay.slice(8))}일 <small class="dim">뽑기 ${pick.length}건 · 배송 신청 ${pickShip.length}건</small></h3>
    <div class="table-wrap"><table class="order-table is-purchase">
      <thead><tr>${["번호", "구매일", "상품", "나온 카드", "장수", "금액"].map((label) => `<th>${label}</th>`).join("")}</tr></thead>
      <tbody>${pick.map((order) => `<tr><td class="id">${escapeAttr(order.id)}</td><td>${shortDay(order.purchasedOn)}</td><td>${escapeAttr(order.productName || order.album || "상품")}</td><td class="pu-cards">${purchaseCardsCell(order)}</td><td class="num">${order.count || (order.cards || []).length}장</td><td class="num">${Number.isFinite(order.price) ? `${order.price.toLocaleString("ko-KR")}TP` : "—"}</td></tr>`).join("") || `<tr><td class="empty" colspan="6">이날 뽑기 결제가 없어요.</td></tr>`}</tbody>
    </table></div>` : `<p class="hint">날짜를 누르면 그날 뽑기 결제가 아래에 나와요.</p>`}`;
  document.getElementById("detail").innerHTML = "";
}
document.addEventListener("click", (event) => {
  if (screen !== "orders" || orderView !== "cal") return;
  const day = event.target.closest("[data-ocal-day]");
  if (day) { orderCalDay = orderCalDay === day.dataset.ocalDay ? "" : day.dataset.ocalDay; render(); return; }
  const move = event.target.closest("[data-ocal-move]");
  if (move) {
    const [y, m] = orderCalMonth.split("-").map(Number);
    const next = new Date(y, m - 1 + Number(move.dataset.ocalMove), 1);
    orderCalMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
    orderCalDay = "";
    render();
  }
});
function renderPurchaseOrders(rows) {
  const body = rows.map((order) => `<tr class="${order.id === orderId ? "on" : ""}" data-order="${escapeAttr(order.id)}"><td class="id">${escapeAttr(order.id)}</td><td>${shortDay(order.purchasedOn)}</td><td>${escapeAttr(order.productName || order.album || "상품")}</td><td class="pu-cards">${purchaseCardsCell(order)}</td><td class="num">${order.count || cardCount(order)}장</td><td class="num">${escapeAttr(orderAmount(order))}</td></tr>`).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${orderSegment()}</div>
    <p class="otodo"><b>뽑기 결제</b> TP 결제 기록이에요. 처리할 일은 없고 확인용이에요. 배송 처리는 배송 주문 탭에서 해요.</p>
    ${orderFilterBar()}
    <div class="table-wrap">
      <table class="order-table is-purchase">
        <thead><tr>${["번호", "구매일", "상품", "나온 카드", "장수", "금액"].map((label) => `<th>${label}</th>`).join("")}</tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="6">이 조건의 결제 기록이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const selected = rows.find((order) => order.id === orderId);
  document.getElementById("detail").innerHTML = selected ? purchaseDetail(selected) : `<p class="empty">결제를 고르면 상세가 나와요.</p>`;
}

function renderOrders() {
  captureBulkDraft();
  const rows = orders.filter(orderVisible);
  if (!rows.some((order) => order.id === orderId)) orderId = rows[0]?.id || "";
  if (orderView === "cal") { renderOrderCalendar(); return; }
  if (orderView === "purchase") {
    renderPurchaseOrders(rows);
    return;
  }
  // 단계별 건수는 검색·국내외·국가·기간을 적용한 같은 조건으로 센다.
  const queried = orders.filter((order) => isShipOrder(order) && orderInQuery(order));
  const countOf = (id) => queried.filter((order) => orderMatchesFilter(order, id)).length;
  const stepButton = (id, label, extra = "") => `<button type="button" class="ostep${id === orderFilter ? " on" : ""}${extra}" data-order-filter="${id}"><span>${label}</span><b>${countOf(id)}</b></button>`;
  const steps = ORDER_STATUS.map(([id]) => stepButton(id, STEP_LABEL[id])).join(`<i class="ostep-arrow" aria-hidden="true"></i>`);
  const views = `${stepButton("all", "전체", " is-view")}${stepButton("exception", "문제 주문", " is-view is-exc")}`;
  const todoLabel = orderFilter === "all" ? "전체" : orderFilter === "exception" ? "문제 주문" : (STEP_LABEL[orderFilter] || "");
  const todo = STEP_TODO[orderFilter] ? `<p class="otodo"><b>${todoLabel}</b> ${STEP_TODO[orderFilter]}</p>` : "";

  const picked = pickedOrders();
  const held = picked.filter(isHeld).length;
  const pickedNew = picked.filter((order) => order.status === "shipping_requested" && !isHeld(order)).length;
  const pickedPrep = picked.filter((order) => order.status === "preparing" && !isHeld(order)).length;
  const tracks = trackingTargets();
  const tools = `
    <button class="text-btn" id="excel-visible" type="button" ${rows.length ? "" : "disabled"}>목록 엑셀 <b>${rows.length}</b></button>
    <button class="text-btn" id="tracking-download" type="button" ${tracks.list.length ? "" : "disabled"} title="${tracks.fromPick ? "체크한 주문 중 신규·준비 상태" : "지금 보이는 목록의 신규·준비 상태"}">송장 양식 <b>${tracks.list.length}</b>${tracks.fromPick ? "<small>선택</small>" : ""}</button>
    <label class="text-btn upload-btn">송장 업로드<input id="tracking-upload" type="file" accept=".csv,.tsv,.txt,text/csv" title="송장 양식(CSV)에 송장번호를 채워 CSV로 올려요" /></label>`;
  const selection = picked.length ? `
    <div class="osel">
      <strong>현재 목록에서 ${picked.length}건 선택</strong>
      ${held ? `<small>보류 ${held}건은 일괄 처리에서 빠져요</small>` : ""}
      <span class="osel-gap"></span>
      <button class="text-btn" id="bulk-prepare" type="button" ${pickedNew ? "" : "disabled"}>배송 준비 시작${pickedNew ? ` (${pickedNew})` : ""}</button>
      <button class="save" id="open-ship-panel" type="button" ${pickedPrep ? "" : "disabled"}>발송처리${pickedPrep ? ` (${pickedPrep})` : ""}</button>
      <button class="text-btn" id="excel-selected" type="button">선택 엑셀 (${picked.length})</button>
      <button class="text-btn" id="clear-pick" type="button">선택 해제</button>
    </div>` : "";
  const allOn = rows.length > 0 && rows.every((order) => selectedOrderIds.has(order.id));
  const head = [`<input type="checkbox" id="pick-all" ${allOn ? "checked" : ""} ${rows.length ? "" : "disabled"} aria-label="목록 전체 선택" />`, "주문번호", "받는 사람", "카드", "요청일", "고객 택배비", "송장", "상태"];
  const body = rows.map((order) => {
    const check = `<input type="checkbox" data-pick-order="${escapeAttr(order.id)}" ${selectedOrderIds.has(order.id) ? "checked" : ""} aria-label="${escapeAttr(order.id)} 선택" />`;
    const ship = order.tracking ? `${escapeAttr(carrierText(order))} <small>${escapeAttr(order.tracking)}</small>` : `<span class="dim">—</span>`;
    return `<tr class="${order.id === orderId ? "on" : ""}${hasException(order) ? " is-exc" : ""}" data-order="${escapeAttr(order.id)}">
      <td>${check}</td>
      <td class="id">${escapeAttr(order.id)}</td>
      <td class="who">${escapeAttr(order.receiver || "—")}<small>${escapeAttr(order.place || "—")}</small></td>
      <td class="ship-cards">${shipCardsCell(order)}</td>
      <td>${shortDay(order.requestedOn)}</td>
      <td class="fee-td"><span class="fee-cell">${shipFeeHtml(order)}</span></td>
      <td class="ship">${ship}</td>
      <td>${orderBadgeHtml(order)}</td>
    </tr>`;
  }).join("");
  const emptyText = orderFilter === "all"
    ? (queried.length || !orders.some(isShipOrder) ? "배송 주문이 없어요. 고객이 보유 카드에서 배송을 신청하면 여기에 쌓여요." : "이 조건에 맞는 주문이 없어요.")
    : "이 단계의 주문이 없어요.";
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">
      ${orderSegment()}
      <div class="actions">${tools}</div>
    </div>
    ${orderFilterBar()}
    <div class="osteps-row">
      <div class="osteps">${steps}</div>
      <div class="oviews">${views}</div>
    </div>
    ${todo}
    ${selection}
    <div class="table-wrap">
      <table class="order-table is-ship">
        <thead><tr>${head.map((label) => `<th>${label}</th>`).join("")}</tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="${head.length}">${emptyText}</td></tr>`}</tbody>
      </table>
    </div>`;
  const selected = rows.find((order) => order.id === orderId);
  const detail = document.getElementById("detail");
  if (shipPanel) detail.innerHTML = bulkShipPanel(picked.filter((order) => order.status === "preparing" && !isHeld(order)));
  else if (uploadPreview) detail.innerHTML = uploadReviewPanel();
  else detail.innerHTML = selected ? orderDetail(selected) : `<p class="empty">주문을 고르면 상세가 나와요.</p>`;
}

// 오른쪽 패널: 선택 주문 일괄 발송처리(목록은 그대로 두고 상세 자리에 띄운다)
function bulkShipPanel(list) {
  return `
    <section class="sale-detail opanel">
      <div class="opanel-head"><h3>발송처리 ${list.length}건</h3><button class="text-btn" id="close-ship-panel" type="button">닫기</button></div>
      <p class="hint">지금 목록에서 체크한 배송 준비 주문이에요. 배송회사 하나를 고르고 주문마다 송장번호와 실제로 낸 택배비를 적어요. 택배비는 나중에 적어도 돼요.</p>
      <label>배송회사
        <select id="bulk-carrier">
          <option value="">선택</option>
          ${["CJ대한통운", "우체국", "DHL", "FedEx", "UPS", "EMS", "기타"].map((name) => `<option ${bulkCarrier === name ? "selected" : ""}>${name}</option>`).join("")}
        </select>
      </label>
      <label class="carrier-name${bulkCarrier === "기타" ? "" : " is-hidden"}">배송회사명
        <input id="bulk-carrier-name" value="${escapeAttr(bulkCarrierName)}" placeholder="기타일 때 직접 입력" />
      </label>
      <div class="otracks">
        ${list.map((order) => `
          <label class="otrack">
            <span><b>${escapeAttr(order.id)}</b><small>${escapeAttr(order.receiver || "—")} · ${escapeAttr(order.place || "—")} · ${cardCount(order)}장</small></span>
            <input data-bulk-track="${escapeAttr(order.id)}" value="${escapeAttr(bulkTracks[order.id] ?? order.tracking ?? "")}" placeholder="송장번호" />
            <input class="otrack-cost" data-bulk-cost="${escapeAttr(order.id)}" type="number" min="0" value="${escapeAttr(bulkCosts[order.id] ?? order.shipCost ?? "")}" placeholder="택배비 (원)" />
          </label>`).join("") || `<p class="hint">배송 준비 상태로 체크된 주문이 없어요.</p>`}
      </div>
      <button class="save wide" id="apply-ship" type="button" ${list.length ? "" : "disabled"}>${list.length}건 발송처리</button>
    </section>`;
}

function uploadReviewPanel() {
  const { inside, outside, bad } = uploadGroups();
  const total = inside.length + (uploadIncludeOutside ? outside.length : 0);
  const line = (row) => `<li><b>${escapeAttr(row.id)}</b> ${escapeAttr(row.carrier)} ${escapeAttr(row.tracking)}</li>`;
  return `
    <section class="sale-detail opanel">
      <div class="opanel-head"><h3>송장 업로드 확인</h3><button class="text-btn" id="close-upload" type="button">닫기</button></div>
      <p class="hint">파일에 적힌 주문번호대로 발송처리해요. 지금 보이는 목록 밖의 주문은 체크해야 같이 처리돼요.</p>
      <h4>현재 목록 <small>${inside.length}건</small></h4>
      ${inside.length ? `<ul class="upload-ok">${inside.map(line).join("")}</ul>` : `<p class="hint">현재 목록에 해당하는 주문이 없어요.</p>`}
      ${outside.length ? `
        <h4>현재 목록 밖 <small>${outside.length}건</small></h4>
        <label class="check"><input id="upload-include-outside" type="checkbox" ${uploadIncludeOutside ? "checked" : ""} /> 목록 밖 ${outside.length}건도 함께 발송처리</label>
        <ul class="upload-ok${uploadIncludeOutside ? "" : " is-off"}">${outside.map(line).join("")}</ul>` : ""}
      ${bad.length ? `
        <h4>처리 안 됨 <small>${bad.length}건</small></h4>
        <ul class="upload-errors">${bad.map((row) => `<li><b>${escapeAttr(row.id || "번호 없음")}</b> ${escapeAttr(row.reason)}</li>`).join("")}</ul>` : ""}
      <button class="save wide" id="apply-upload" type="button" ${total ? "" : "disabled"}>${total}건 발송처리</button>
    </section>`;
}

// 상세의 '다음 할 일' 블록. 단계마다 하나의 행동만 크게 보여 준다. 보류 중이면 버튼을 막는다.
function orderActionBlock(order) {
  const held = isHeld(order);
  const overseas = Boolean(order.place) && order.place !== "대한민국";
  const carriers = overseas ? CARRIERS_OVERSEAS : CARRIERS_DOMESTIC;
  const dis = held ? "disabled" : "";
  const holdNote = held ? `<p class="oaction-hold">배송 보류 중이라 처리할 수 없어요. 아래 관리에서 보류를 풀면 다시 처리할 수 있어요.</p>` : "";
  if (order.status === "shipping_requested") {
    // 배송비가 미정인 나라: 본사가 금액(TP)을 정하면 고객 앱에 '배송비 결제하기'가 나온다. 결제 전에는 배송 준비를 막는다.
    if (order.feeStatus === "quote") {
      return `${UI.box(`
        <p>이 나라는 배송비가 정해져 있지 않아요. 무게와 배송 방법을 보고 <b>고객 택배비(TP)</b>를 정해 주세요. 정하면 고객 앱에 결제 버튼이 나와요.</p>
        <label>고객 택배비 (TP)<input id="order-fee-tp" type="number" min="1" placeholder="예: 18000" /></label>
        <button class="save wide" type="button" data-order-fee-set>택배비 정하기</button>
      `)}`;
    }
    if (order.feeStatus === "due") {
      return `${UI.box(`
        <p>고객이 택배비 <b>${Number(order.feeTp || 0).toLocaleString("ko-KR")} TP</b>를 결제하면 배송 준비를 시작할 수 있어요.</p>
        <button class="save wide" type="button" disabled>고객 결제 기다리는 중</button>
        <button class="text-btn" type="button" data-order-fee-reset>금액 다시 정하기</button>
      `)}`;
    }
    return `${UI.box(`
      <p>주문 내용을 확인했으면 배송 준비를 시작해요. 이 카드들은 다른 배송에 다시 담을 수 없게 돼요.</p>
      ${holdNote}
      <button class="save wide" type="button" data-order-status="preparing" ${dis || (shipFeeReady(order) ? "" : "disabled")}>배송 준비 시작</button>
    `, `${held ? " is-held" : ""}`)}`;
  }
  if (order.status === "preparing") {
    return `${UI.box(`
      <p>위의 카드 ${cardCount(order)}장을 확인해 포장하고, 택배사에 넘기면 송장을 적고 발송처리해요. 고객 화면은 바로 배송중으로 바뀌어요.</p>
      ${holdNote}
      ${UI.fields([
        { label: "배송회사", html: `<select id="carrier-input" ${dis}><option value="">선택</option>${carriers.map((name) => `<option ${order.carrier === name ? "selected" : ""}>${name}</option>`).join("")}</select>` },
        { label: "송장번호", html: `<input id="tracking-input" value="${escapeAttr(order.tracking || "")}" placeholder="택배사가 준 번호" ${dis} />` },
        { label: "배송회사명", cls: `carrier-name${order.carrier === "기타" ? "" : " is-hidden"}`, wide: true, html: `<input id="carrier-name" value="${escapeAttr(order.carrierName || "")}" placeholder="기타일 때 직접 입력" ${dis} />` },
        { label: "실제 택배비 (원)", hint: "우리가 낸 돈 · 나중에 적어도 돼요", wide: true, html: `<input id="shipcost-input" type="number" min="0" value="${escapeAttr(order.shipCost ?? "")}" placeholder="예: 4000" ${dis} />` },
      ], 2)}
      <label class="check ohand"><input id="hand-input" type="checkbox" ${dis} /> 직접 전달 <small class="dim">택배 없이 현지 방문 때 들고 감 · 택배비 0원</small></label>
      <button class="save wide" type="button" data-order-status="shipped" ${dis}>발송처리</button>
    `, `${held ? " is-held" : ""}`)}`;
  }
  if (order.status === "shipped") {
    return `${UI.box(`
      <p>고객이 받았으면 배송완료로 바꿔요. 지연이나 반송이 생기면 여기서 표시해요.</p>
      <div class="ochips">
        <button class="text-btn${order.exception === "delay" ? " on" : ""}" type="button" data-order-exception="${order.exception === "delay" ? "" : "delay"}">배송지연</button>
        <button class="text-btn${order.exception === "return" ? " on" : ""}" type="button" data-order-exception="${order.exception === "return" ? "" : "return"}">반송</button>
      </div>
      <button class="save wide" type="button" data-order-status="delivered">배송완료</button>
    `)}`;
  }
  return `${UI.box(`<p>배송이 끝난 주문이에요. 기록만 봐요. 이 카드들은 다시 배송바구니에 담을 수 없어요.</p>`, ` done`)}`;
}

// 카드 보관 위치(2026-12-10 사용자: 보유 번호는 실물에 없어서 못 찾는다). P번호마다 "A박스-3칸"처럼 적어 둔다.
// 카드 사진 경로(2026-12-10): 주문에 담긴 카드는 파일 이름만 갖고 있어(P086_..._1앞.jpg) 사진이 깨졌다 → 카드 사진 폴더를 붙인다.
function cardImgSrc(src) {
  const value = String(src || "");
  if (!value || /^(data:|blob:|https?:|\/|\.)/.test(value)) return value;
  return `/assets/photocards/${value}`;
}
function cardLocations() { return Data.get("locations") || {}; }
function cardLocation(card) { return cardLocations()[cardPCode(card)] || ""; }
// 보낼 카드: 사진 · P번호로 찾는다. P번호 순서(2026-12-10 사용자: 보관 위치는 필요 없음 → 화면에서 뺐다. 저장 함수는 남겨 둠).
function pickLines(order) {
  return orderLines(order).sort((a, b) => (cardPCode(a) || "~").localeCompare(cardPCode(b) || "~", "ko", { numeric: true }));
}
function pickListHtml(order) {
  return pickLines(order).map((card) => {
    const code = cardPCode(card);
    return `<div class="pick-line">
      ${card.front ? `<img class="pick-face" alt="" src="${escapeAttr(cardImgSrc(card.front))}" />` : `<span class="pick-face"></span>`}
      <span class="pick-main"><b class="mono">${escapeAttr(code || "P번호 없음")}</b><small>${escapeAttr(card.artist)} · ${escapeAttr(card.album)}${card.member ? ` · ${escapeAttr(card.member)}` : ""}</small></span>
      <span class="pick-count">${card.count}장</span>
    </div>`;
  }).join("");
}
function printPickList(order) {
  const rows = pickLines(order).map((card) => `<tr><td><b>${escapeAttr(cardPCode(card) || "")}</b></td><td>${escapeAttr(card.artist)} ${escapeAttr(card.album)} ${escapeAttr(card.member || "")}</td><td>${card.count}장</td><td>□</td></tr>`).join("");
  const win = window.open("", "_blank");
  if (!win) { toast("팝업이 막혀 있어요. 브라우저에서 팝업을 허용해 주세요"); return; }
  win.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${escapeAttr(order.id)} 꺼낼 카드</title>
    <style>body{font-family:sans-serif;padding:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:8px;text-align:left}th{background:#eee}</style></head>
    <body><h2>${escapeAttr(order.id)} · ${escapeAttr(order.receiver || "")} · ${cardCount(order)}장</h2>
    <table><thead><tr><th>P번호</th><th>카드</th><th>수량</th><th>확인</th></tr></thead><tbody>${rows}</tbody></table>
    <script>print()<\/script></body></html>`);
  win.document.close();
}

function orderDetail(order) {
  if (order.kind === "purchase") return purchaseDetail(order);
  const overseas = Boolean(order.place) && order.place !== "대한민국";
  const held = isHeld(order);
  const stepIndex = Math.max(0, ORDER_STATUS.findIndex(([id]) => id === order.status));
  const stepper = `<ol class="ostepper">${ORDER_STATUS.map(([id], index) => `<li class="${index < stepIndex ? "past" : index === stepIndex ? "now" : ""}"><i></i><span>${STEP_LABEL[id]}</span></li>`).join("")}</ol>`;
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "";
  const addressText = [order.postcode ? `(${escapeAttr(order.postcode)})` : "", escapeAttr(order.address || ""), escapeAttr(order.addressDetail || "")].filter(Boolean).join(" ");
  const contact = [escapeAttr(order.phone || ""), escapeAttr(order.email || "")].filter(Boolean).join("<br>");
  const shipInfo = order.tracking ? `
    <h4>발송 정보</h4>
    <dl>
      ${row("택배사", escapeAttr(carrierText(order)))}
      ${row("송장번호", `<span class="mono">${escapeAttr(order.tracking)}</span>`)}
      ${row("발송일", escapeAttr(order.shippedOn || ""))}
    </dl>` : "";
  return `
    <section class="sale-detail odetail">
      <div class="odetail-head">
        <h3>${escapeAttr(order.id)}</h3>
        <span class="odetail-badges">${orderBadgeHtml(order)}</span>
      </div>
      ${stepper}
      ${held ? `<p class="ohold">배송 보류 중 · 준비·발송·송장 업로드가 막혀 있어요.</p>` : ""}
      <h4>배송지 <small>${overseas ? "해외" : "국내"}</small></h4>
      <dl>
        ${row("받는 사람", escapeAttr(order.receiver || ""))}
        ${row("연락처", contact)}
        ${row("국가", escapeAttr(order.place || ""))}
        ${row("주소", addressText)}
        ${row("고객 택배비", `<span class="fee-cell">${shipFeeHtml(order)}</span>`)}
        ${row("요청일", escapeAttr(order.requestedOn || ""))}
      </dl>
      <div class="pick-head"><h4>보낼 카드 <small>${cardCount(order)}장 · P번호 순서</small></h4><button class="text-btn" type="button" data-pick-print>인쇄</button></div>
      <div class="pick-list">${pickListHtml(order)}</div>
      ${shipInfo}
      <h4>다음 할 일 <small>${STEP_LABEL[order.status] || ""}</small></h4>
      ${orderActionBlock(order)}
      <h4>관리</h4>
      <label>관리자 메모
        <input id="order-memo" value="${escapeAttr(order.memo || "")}" placeholder="고객에게는 보이지 않아요. 주의만 남길 때는 여기에 적어요." />
      </label>
      <div class="ochips">
        <button class="text-btn${held ? " on" : ""}" type="button" data-order-problem="${held ? "0" : "1"}">${held ? "보류 해제" : "배송 보류"}</button>
        ${order.exception ? `<button class="text-btn" type="button" data-order-exception="">${order.exception === "delay" ? "지연 해제" : "반송 해제"}</button>` : ""}
      </div>
      <p class="hint">배송 보류는 준비·발송·송장 업로드를 모두 막아요. 단순 주의는 메모에만 적어요.</p>
    </section>
  `;
}

const POLICY_KEY = "photocard-shipping-policy-v1";
// 앱의 시세·환율 설정. API가 정해지기 전에는 기본값으로 보조 표기를 만든다.
const RATES_CONFIG_KEY = "photocard-rates-config-v1";

function loadRatesConfig() {
  try {
    const saved = Data.get("ratesConfig") || {};
    return { api: saved.api || "", tottKrw: saved.tottKrw || "", usdKrw: saved.usdKrw || "" };
  } catch (error) {
    return { api: "", tottKrw: "", usdKrw: "" };
  }
}

function saveRatesConfig() {
  const config = {
    api: String(document.getElementById("rates-api")?.value || "").trim(),
    tottKrw: String(document.getElementById("rates-tott")?.value || "").trim(),
    usdKrw: String(document.getElementById("rates-usd")?.value || "").trim(),
  };
  Data.put("ratesConfig", config);
}
const NOTICE_KEY = "photocard-notices-v1";
let policy = loadPolicy();
let notices = loadNotices();

function blankZone(partial = {}) {
  return { country: "", zone: "", method: "", track: false, w100: "", w250: "", w500: "", days: "", ...partial };
}

function defaultPolicy() {
  return {
    maxCards: 50,
    cardWeight: "",
    packBands: [
      { label: "1~10장", from: 1, to: 10, weight: "" },
      { label: "11~30장", from: 11, to: 30, weight: "" },
      { label: "31~50장", from: 31, to: 50, weight: "" },
    ],
    keepDays: "",
    zones: [
      blankZone({ country: "대한민국" }),
      blankZone({ country: "일본", zone: "A" }),
      blankZone({ country: "미국", zone: "B" }),
    ],
  };
}

function loadPolicy() {
  const base = defaultPolicy();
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
        weight: saved.packBands?.[index]?.weight ?? "",
      })),
      zones: (Array.isArray(saved.zones) && saved.zones.length ? saved.zones : base.zones).map((zone) => blankZone(zone)),
    };
  } catch (error) {
    console.warn(error);
    return base;
  }
}

function loadNotices() {
  return readNoticeStore(); // shared/common.js: 예전 공지는 한 번 지우고 오픈 안내 공지로 바꾼다
}

function savePolicy() {
  Data.put("shippingPolicy", policy);
}

function saveNotices() {
  Data.put("notices", notices);
}

function stockShortCount() {
  return activePacks().reduce((sum, item) => sum + item.cards.filter((card) => card.stock !== "" && Number(card.stock) === 0).length, 0);
}

function categoryById(id) {
  return categories.find((item) => item.id === id);
}

function renderCategorySidebar() {
  const text = query.trim().toLowerCase();
  const rows = categories.filter((item) => {
    if (!text) return true;
    return [item.name, item.nameKo, item.nameEn, item.aliases, item.profileName, ...listedNames(item.members), ...listedNames(item.albums), ...(item.albums || []).flatMap((album) => [album.nameKo, album.nameEn])].join(" ").toLowerCase().includes(text);
  });
  if (!categoryId || !categories.some((item) => item.id === categoryId)) categoryId = rows[0]?.id || "";
  document.getElementById("pack-list").innerHTML = `
    <button class="text-btn" id="add-category" type="button">카테고리 추가</button>
    ${rows.map((item) => `
      <button class="pack-btn profile-side ${item.id === categoryId ? "on" : ""}" type="button" data-category="${item.id}">
        ${profileSrc(item.id, item.profileImage) ? `<img class="profile-face" alt="" src="${escapeAttr(profileSrc(item.id, item.profileImage))}" />` : `<span class="profile-face"></span>`}
        <strong>${escapeAttr(item.profileName || item.nameKo || item.nameEn || item.name || "이름 없음")}</strong>
        <span class="badge">${kindWord(item.kind)}</span>
      </button>`).join("")
      || `<p class="empty">카테고리가 없어요.</p>`}`;
}

function lineRows(values, field) {
  return values.map((name, index) => `
    <div class="line-row">
      <input data-${field}-name="${index}" value="${escapeAttr(name)}" placeholder="${field === "member" ? "가수명" : "앨범명"}" />
      <button class="text-btn" type="button" data-${field}-remove="${index}">빼기</button>
    </div>`).join("");
}

function renderCategory() {
  const item = categoryById(categoryId) || categories[0];
  if (!item) {
    document.getElementById("main").innerHTML = `<p class="empty">왼쪽에서 카테고리를 추가해요.</p>`;
    return;
  }
  categoryId = item.id;
  const productCount = packs.filter((pack) => pack.artistId === item.id).length;
  const members = item.kind === "group"
    ? `<section class="policy-block kind-width">
        <h3>그룹 멤버</h3>
        <p class="hint">이 그룹 안에 있는 가수를 적어요. 카드의 멤버는 여기 있는 이름만 고를 수 있어요.</p>
        <div class="line-list">${lineRows(item.members.length ? item.members : [""], "member")}</div>
        <button class="text-btn" id="add-member" type="button">멤버 추가</button>
      </section>`
    : `<p class="hint">개인 카테고리는 가수명이 멤버예요. 카드를 등록할 때 이 이름만 나와요.</p>`;
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div>
        <p class="kicker">${kindWord(item.kind)}</p>
        <h2>${escapeAttr(item.name || "새 카테고리")}</h2>
      </div>
      <div class="actions">
        <button class="text-btn" id="delete-category" type="button">삭제</button>
        <button class="save" id="save" type="button">저장</button>
      </div>
    </div>
    <p class="hint">가수를 등록할 때 앨범 이름과 자켓도 같이 올려요. 이 가수 상품 ${productCount}개.</p>
    <section class="policy-block">
      <h3>프로필</h3>
      <div class="profile-edit">
        <div class="profile-pick">
          <label aria-label="프로필 사진 바꾸기">
            ${profileSrc(item.id, item.profileImage) ? `<img class="profile-face" alt="" src="${escapeAttr(profileSrc(item.id, item.profileImage))}" />` : `<span class="profile-face"></span>`}
            ${cameraMark()}
            <input id="category-profile" type="file" accept="image/*" />
          </label>
          ${item.profileImage ? `<button class="profile-clear" id="clear-profile" type="button" aria-label="사진 빼기">×</button>` : ""}
        </div>
        <div class="artist-names">
          <label class="kind-field">활동
            <select data-category-field="kind">
              <option value="group" ${item.kind === "group" ? "selected" : ""}>그룹</option>
              <option value="solo" ${item.kind === "solo" ? "selected" : ""}>개인</option>
            </select>
            <span class="field-help">그룹이면 멤버를 적고, 개인이면 가수명이 멤버예요.</span>
          </label>
          <span></span>
          <label>아티스트명 KO
            <input data-category-field="nameKo" value="${escapeAttr(item.nameKo || "")}" placeholder="블랙핑크" />
            <span class="field-help">한국어 화면에서 이 이름을 써요.</span>
          </label>
          <label>아티스트명 EN
            <input data-category-field="nameEn" value="${escapeAttr(item.nameEn || "")}" placeholder="BLACKPINK" />
            <span class="field-help">그 외 언어에서는 이 이름을 써요.</span>
          </label>
          <label class="span-2">검색 별칭
            <input data-category-field="aliases" value="${escapeAttr(item.aliases || "")}" placeholder="로제, rose, rosé" />
            <span class="field-help">쉼표로 구분해 적어요. 검색에만 써요.</span>
          </label>
        </div>
      </div>
    </section>
    ${members}
    <section class="policy-block kind-width">
      <p class="hint">이 가수의 앨범 이름과 자켓이에요. 카드는 이 앨범을 고른 뒤에 행사명을 적어요.</p>
      ${albumRows(item)}
      <button class="text-btn" id="add-album" type="button">앨범 추가</button>
    </section>`;
}

function cameraMark() {
  return `<span class="profile-cam" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h3.2l1.6-2h6.4l1.6 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"></path><circle cx="12" cy="13" r="3"></circle></svg></span>`;
}

function albumRows(artist) {
  const albums = artist.albums || [];
  if (!albums.length) return `<p class="empty">등록된 앨범이 없어요.</p>`;
  return albums.map((album, index) => {
    const cover = album.cover ? ` style="background-image:url('${album.cover}')"` : "";
    return `<div class="album-row">
      <label class="jacket-pick" aria-label="자켓 바꾸기">
        <div class="cover-slot${album.cover ? " has" : ""}"${cover}>${album.cover ? "" : "자켓"}</div>
        ${cameraMark()}
        <input data-album-file="${index}" type="file" accept="image/*" />
      </label>
      <label>앨범명 KO
        <input data-album-ko="${index}" value="${escapeAttr(album.nameKo || "")}" placeholder="없으면 영문명을 써요" />
      </label>
      <label>앨범명 EN
        <input data-album-en="${index}" value="${escapeAttr(album.nameEn || album.name || "")}" placeholder="JUMP" />
      </label>
      <button class="text-btn" type="button" data-album-remove="${index}" data-ask-delete>빼기</button>
    </div>`;
  }).join("");
}

function renameCategoryValue(category, listName, index, next, apply) {
  const prev = String(category[listName][index] || "");
  category[listName][index] = next;
  const before = prev.trim();
  const after = String(next || "").trim();
  if (!before || before === after) return;
  apply(before, after);
}

// 대시보드(2026-12-09): 들어오자마자 볼 순서대로 ① 지금 할 일 ② 어제·오늘·이번 달 ③ 본사 재고 경고 ④ 최근 7일 잘 팔린 것 ⑤ 월별 매출(접힘).
let dashMonthsOpen = false;
document.addEventListener("toggle", (event) => {
  if (event.target.matches?.("[data-dash-months]")) dashMonthsOpen = event.target.open;
}, true);
function renderDash() {
  const ordersOf = (status) => orders.filter((order) => order.status === status).length;
  const todo = (n, label, sub, attrs, warn, always = false) => ({ n, label, sub, attrs, warn, always });
  // 매일 확인할 항목은 0건이어도 늘 보여 준다(2026-12-10 사용자). 앱 배송은 새 요청 + 준비 중을 한 칸으로.
  const newShip = ordersOf("shipping_requested"), prepShip = ordersOf("preparing");
  const todos = [
    todo(newShip + prepShip, "앱 배송 대기", newShip + prepShip ? `새 요청 ${newShip} · 준비 중 ${prepShip} · 확인하고 송장을 넣어 발송해요` : "", `data-menu="orders" data-filter="${newShip ? "shipping_requested" : "preparing"}"`, false, true),
    todo(orders.filter(hasException).length, "문제 주문", "보류·지연·반송된 주문이에요", 'data-menu="orders" data-filter="exception"', true),
    ...frDashTodos(),
  ].filter((item) => item.n || item.always).filter((item) => { const menu = /data-menu="([^"]+)"/.exec(item.attrs || "")?.[1]; return !menu || typeof hqCanMenu !== "function" || hqCanMenu(menu); }); // 권한 없는 메뉴로 가는 할 일은 빼요(본사 직원)
  const busy = todos.filter((item) => item.n).length;
  // 본사(앱) 재고 경고(2026-12-09 사용자): 판매중 상품(가수별 일반·레어)의 재고가 0장일 때만.
  // 카드는 한 장짜리가 많아 카드 하나가 0장이 되는 건 흔하므로 경고하지 않는다. 앱의 '소량 재고' 표시 기준과는 따로다.
  const hqWarn = activeBundles().filter((product) => product.status === "on" && bundleStock(product) <= 0)
    .map((product) => todo("0장", bundleTitle(product), "재고가 다 떨어져 뽑을 수 없어요. 입고해요", `data-open-bundle="${escapeAttr(product.id)}"`, true));
  const todoButtons = (list) => `<div class="todo-list">${list.map((item) => `
          <button type="button" class="todo${item.warn ? " warn" : ""}" ${item.attrs}><b>${esc(String(item.n))}</b><span>${esc(item.label)}<small>${esc(item.sub)}</small></span><i>›</i></button>`).join("")}</div>`;
  // 처리 대기 업무 카드(2026-12-10 리디자인): 업무명 · 건수 · 설명 · 이동. 숫자만 있으면 '건'을 붙인다. 위험한 것만 빨강.
  // 처리 대기 업무 카드는 UI.task(ui.js) 한 곳에서 만든다(2026-12-10 컴포넌트화). 숫자만 있으면 '건'을 붙이고 위험한 것만 빨강.
  const taskCards = (list) => UI.tasks(list.map((item) => ({ label: item.label, n: item.n, sub: item.sub, attrs: item.attrs, warn: item.warn })));
  document.getElementById("main").innerHTML = `
    <div class="dash-grid">
      <section class="dash-col dash-todo">
        <div class="dash-h"><h3>처리 대기 업무 <span class="count-pill">${busy}</span></h3><small class="dim">${esc(frDay())} 기준</small></div>
        ${todos.length ? taskCards(todos) : `<p class="todo-none">${navIcon("check")} 지금 처리할 업무가 없어요.</p>`}
      </section>
      <section class="dash-col">
        <div class="dash-h"><h3>판매 · 발주 현황</h3><button class="text-btn" type="button" data-menu="sales-cal">달력으로 보기 ›</button></div>
        ${frDashSales()}
      </section>
      <div class="dash-pair">
        <section class="dash-col dash-stock${hqWarn.length ? " is-danger" : ""}">
          <h3>본사 재고</h3>
          ${(() => { const t = hqStockSplit().totals; const n = (v) => v.toLocaleString("ko-KR"); return `<div class="stock-split">
            <div class="is-sell"><span>판매 가능${stockHelp("sellable")}</span><b>${n(t.sellable)}<small>장</small></b></div>
            <div><span>고객 보관${stockHelp("held")}</span><b>${n(t.held)}<small>장</small></b></div>
            <div><span>출고 대기${stockHelp("waiting")}</span><b>${n(t.waiting)}<small>장</small></b></div>
            <div class="is-total"><span>본사 실물${stockHelp("total")}</span><b>${n(t.sellable + t.held + t.waiting)}<small>장</small></b></div>
          </div>`; })()}
          ${hqWarn.length ? todoButtons(hqWarn) : `<p class="todo-none">${navIcon("check")} 판매 중인 상품 중 품절이 없어요.</p>`}
        </section>
        <section class="dash-col">${frDashDeposit()}</section>
        <section class="dash-col dash-side">${frDashShipFee()}</section>
      </div>
      <section class="dash-col">
        <h3>판매 순위 <small class="dim">최근 7일 · 장수 기준</small></h3>
        ${frDashTop()}
      </section>
      <details class="dash-col dash-months" data-dash-months ${dashMonthsOpen ? "open" : ""}>
        <summary><h3>월별 판매 · 발주</h3><small class="dim">지난 6개월 · 엑셀 내려받기</small></summary>
        ${frDashMonthly()}
      </details>
    </div>`;
}

function allCards() {
  return activePacks().flatMap((item) => item.cards.map((card, index) => ({ item, card, index, key: `${item.id}:${index}` })));
}

function renderCardSidebar() {
  const item = packs.find((pack) => pack.id === currentId);
  const rows = item ? item.cards.map((card, index) => ({ item, card, index, key: `${item.id}:${index}` })) : [];
  if (item && !rows.some((entry) => entry.key === cardKey)) cardKey = rows[0]?.key || "";
  document.getElementById("pack-list").innerHTML = `
    <button class="text-btn" id="back-card-list" type="button">← 카드</button>
    ${rows.length
      ? rows.map((entry) => `
      <button class="pack-btn card-side ${entry.key === cardKey ? "on" : ""}" type="button" data-card-key="${entry.key}">
        ${entry.card.front ? `<img class="mini-face" alt="" src="${escapeAttr(cardImgSrc(entry.card.front))}" />` : `<span class="mini-face"></span>`}
        <strong>${escapeAttr(entry.card.code || entry.card.no)}</strong>
        <span class="badge">${escapeAttr(entry.card.member || "멤버 없음")} · ${escapeAttr(String(entry.card.stock === "" ? "재고 없음" : entry.card.stock))}</span>
      </button>`).join("")
      : `<p class="empty">카드가 없어요.</p>`}`;
}

function ensureCardPick() {
  if (!categories.some((item) => item.id === cardArtistId)) cardArtistId = categories[0]?.id || "";
  const names = albumsOf(cardArtistId);
  if (!names.includes(cardAlbum)) cardAlbum = names[0] || "";
}

function eventPacks() {
  return activePacks().filter((pack) => pack.artistId === cardArtistId && pack.album === cardAlbum);
}

function albumCoverOf(artistId, name) {
  const album = (categoryById(artistId)?.albums || []).find((item) => item.name === name);
  return album?.cover || "";
}

// 새 행사는 늘 빈 상품으로 만든다. 지금 고른 행사의 이름을 바꾸는 건 renameEventPack이 따로 한다.
function openEventPack() {
  ensureCardPick();
  if (!cardAlbum) {
    toast("앨범을 먼저 등록해 주세요.");
    return;
  }
  const ko = document.getElementById("new-event-ko")?.value.trim() || "";
  const en = document.getElementById("new-event-en")?.value.trim() || "";
  const key = en || ko;
  if (!key) {
    toast("새 행사 이름을 적어 주세요.");
    return;
  }
  const same = eventPacks().find((item) => [item.eventName, item.eventNameKo, item.eventNameEn].filter(Boolean).includes(key) || (ko && item.eventNameKo === ko));
  if (same) {
    cardEvent = same.eventName || "";
    toast("같은 이름의 행사가 있어서 그 행사를 열었어요.");
    render();
    return;
  }
  const pack = blankPack();
  pack.artistId = cardArtistId;
  pack.album = cardAlbum;
  pack.eventName = key;
  pack.eventNameKo = ko;
  pack.eventNameEn = en;
  pack.eventType = "pob";
  pack.cover = albumCoverOf(cardArtistId, cardAlbum);
  pack.kind = categoryById(cardArtistId)?.kind || pack.kind;
  pack.saved = true;
  pack.cards = [];
  packs.push(pack);
  currentId = pack.id;
  cardEvent = pack.eventName;
  cardView = "list";
  newEventOpen = false;
  toast("새 행사를 만들었어요. 이 행사 카드를 등록해 주세요.");
  render();
}

// 고른 행사의 이름만 바꾼다. 앨범 기본 판매(album)는 이름을 비워 '행사 없음'으로 되돌릴 수 있다.
function renameEventPack() {
  const pack = eventPacks().find((item) => (item.eventName || "") === cardEvent);
  if (!pack) return;
  const ko = document.getElementById("card-event-ko")?.value.trim() || "";
  const en = document.getElementById("card-event-en")?.value.trim() || "";
  const key = en || ko;
  if (!key && pack.eventType !== "album") {
    toast("행사 이름을 적어 주세요.");
    return;
  }
  if (eventPacks().some((item) => item !== pack && (item.eventName || "") === key)) {
    toast(key ? "같은 이름의 행사가 이미 있어요." : "이 앨범에 '행사 없음'이 이미 있어요.");
    return;
  }
  pack.eventNameKo = ko;
  pack.eventNameEn = en;
  pack.eventName = key;
  cardEvent = key;
  toast("행사 이름을 고쳤어요.");
  render();
}

let newEventOpen = false; // 행사 화면의 '+ 새 행사' 입력 칸을 펼쳤는지
// '+ 새 행사 등록'(2026-12-09 사용자): 첫 가수가 미리 골라져 있으면 엉뚱한 가수에 행사를 만들기 쉽다. 가수부터 고르게 한다.
let newEventPick = false;
function renderCardList() {
  if (newEventPick && !cardArtistId) {
    document.getElementById("main").innerHTML = `
      <div class="form-head">
        <div><button type="button" class="text-btn" data-card-home>← 전체 행사</button></div>
      </div>
      <h3>새 행사 등록</h3>
      <p class="hint">어느 가수의 행사인지 먼저 골라요. 그다음 앨범을 고르고 행사 이름을 적어요.</p>
      <div class="grid fields">
        <label>가수
          <select id="card-artist" class="need-pick">
            <option value="" selected disabled>가수를 골라요</option>
            ${categories.map((item) => `<option value="${item.id}">${escapeAttr(item.profileName || item.name || "이름 없음")}</option>`).join("")}
          </select>
        </label>
        <label>앨범
          <select disabled><option>가수를 먼저 골라요</option></select>
        </label>
      </div>`;
    return;
  }
  newEventPick = false;
  ensureCardPick();
  const names = albumsOf(cardArtistId);
  const cover = albumCoverOf(cardArtistId, cardAlbum);
  const events = eventPacks();
  if (!events.some((pack) => (pack.eventName || "") === cardEvent)) cardEvent = events[0] ? (events[0].eventName || "") : cardEvent;
  const pack = events.find((item) => (item.eventName || "") === cardEvent) || null;
  if (pack) currentId = pack.id;
  const coverStyle = cover ? ` style="background-image:url('${cover}')"` : "";
  const eventButtons = events.map((item) => {
    const label = eventText(item) || "행사 없음";
    const on = pack && item.id === pack.id ? "on" : "";
    const rare = item.tier && item.tier !== "normal" ? ` <span class="line-badge rare">${item.tier === "special" ? "스페셜" : "레어"}</span>` : "";
    return `<button type="button" class="${on}" data-pick-event="${escapeAttr(item.eventName || "")}">${escapeAttr(label)}${rare}</button>`;
  }).join("");
  const cards = pack ? composeRows(pack) : "";
  // 행사 정보(2026-12-01): 구분·특전 종류·판매처. 가격·판매·노출은 '판매 상품'에서 상품 단위로 정한다.
  const inProducts = pack ? products.filter((product) => product.packIds.includes(pack.id)) : [];
  const sale = pack ? `
    <div class="grid fields">
      <label>들어갈 상품
        <select data-field="tier">
          ${TIERS.map((tier) => `<option value="${tier.id}" ${tier.id === pack.tier ? "selected" : ""}>${tier.label}</option>`).join("")}
        </select>
        <span class="field-help">일반은 '일반 랜덤', 레어·스페셜은 '레어 랜덤' 상품으로 팔려요.</span>
      </label>
      <label>특전 종류
        <select data-field="badge">
          ${PERK_TYPES.map((type) => `<option value="${escapeAttr(type)}" ${type === (pack.badge || "") ? "selected" : ""}>${type || "없음 (앨범 수록)"}</option>`).join("")}
        </select>
      </label>
      <label>판매처
        <input data-field="seller" value="${escapeAttr(pack.seller || "")}" placeholder="예: 에버라인, YES24, 위드뮤" />
        <span class="field-help">앱 뱃지: ${escapeAttr(perkChip(pack) || "없음")}</span>
      </label>
    </div>
    <p class="hint">이 행사가 들어간 상품: ${inProducts.length ? inProducts.map((product) => `<button type="button" class="text-btn" data-open-bundle="${escapeAttr(product.id)}">${escapeAttr(bundleTitle(product))}</button>`).join(" · ") : "아직 없어요. '판매 상품'에서 상품에 넣어야 손님에게 팔려요."}</p>` : "";
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div><button type="button" class="text-btn" data-card-artist-page="${escapeAttr(cardArtistId)}">← ${escapeAttr(artistName(cardArtistId))}</button></div>
      <div class="actions">
        <button class="save" id="save" type="button">저장</button>
      </div>
    </div>
    <div class="grid fields">
      <label>가수
        <select id="card-artist">
          ${categories.map((item) => `<option value="${item.id}" ${item.id === cardArtistId ? "selected" : ""}>${escapeAttr(item.profileName || item.name || "이름 없음")}</option>`).join("")}
        </select>
      </label>
      <label>앨범
        <select id="card-album" ${names.length ? "" : "disabled"}>
          ${names.map((name) => `<option value="${escapeAttr(name)}" ${name === cardAlbum ? "selected" : ""}>${escapeAttr(albumText((artistById(cardArtistId)?.albums || []).find((album) => album.name === name)) || name)}</option>`).join("") || `<option value="">앨범 없음</option>`}
        </select>
      </label>
    </div>
    <section class="policy-block">
      <h3>행사</h3>
      <div class="filters">${eventButtons}<button type="button" class="${newEventOpen ? "on" : ""}" data-new-event-toggle>+ 새 행사</button></div>
      ${newEventOpen ? `
      <div class="new-event-form">
        <p class="hint">${escapeAttr(cardAlbum || "이 앨범")}에 새 행사를 만들어요. 만든 뒤 카드를 등록해요.</p>
        <div class="album-row">
          <label>행사명 KO
            <input id="new-event-ko" value="" placeholder="예: 메이크스타 특전" />
          </label>
          <label>행사명 EN
            <input id="new-event-en" value="" placeholder="MAKESTAR" />
          </label>
          <button class="save" id="open-event" type="button">만들기</button>
        </div>
      </div>` : ""}
      ${pack && !newEventOpen ? `
      <p class="hint">고른 행사: <b>${escapeAttr(eventText(pack) || "행사 없음")}</b> · 카드 ${pack.cards.length}종${pack.eventType === "album" ? " · 앨범 기본 판매라 이름을 비우면 '행사 없음'으로 돌아가요." : ""}</p>
      <div class="album-row">
        <label>행사명 KO
          <input id="card-event-ko" value="${escapeAttr(pack.eventNameKo || "")}" placeholder="없으면 비움" />
        </label>
        <label>행사명 EN
          <input id="card-event-en" value="${escapeAttr(pack.eventNameEn || pack.eventName || "")}" placeholder="MAKESTAR" />
        </label>
      </div>
      ${sale}` : ""}
    </section>
    ${pack ? `
      <div class="card-head">
        <h3>포토카드 ${pack.cards.length}종</h3>
        <button class="save" id="add-card" type="button">+ 카드 등록</button>
      </div>
      <p class="hint">재고는 지금 남은 장수예요. 관리번호나 사진을 누르면 사진과 자세한 값을 고칠 수 있어요.</p>
      <table class="compose-table">
        <thead><tr><th>관리번호</th><th>면</th><th>멤버</th><th>등급</th><th title="입고량이 아니라 지금 남은 장수예요">현재 재고</th><th></th></tr></thead>
        <tbody>${cards || `<tr><td class="empty" colspan="6">등록된 카드가 없어요.</td></tr>`}</tbody>
      </table>` : `<p class="empty">행사를 열면 카드를 등록할 수 있어요.</p>`}`;
}

// 카드 관리 첫 화면(2026-12-01): 가수 → 앨범 → 행사 전체를 한눈에. 줄을 누르면 그 행사의 카드 화면으로.
// 그룹이 많아져도 되게: 가수는 접힌 한 줄씩(요약), 누르면 펼쳐진다. 위 검색으로 가수·앨범·행사·멤버를 바로 찾는다.
let cardHomeOpen = new Set();
let cardHomeQuery = "";
function cardHomeHay(...parts) {
  return parts.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, "");
}
// 카드 관리 맨 위 '가수별 재고(오늘)'(2026-12-09).
// 어제까지 재고 + 오늘 입고 − 오늘 판매 = 지금 재고. 지금 재고는 카드 재고 합계이고, 어제까지 재고는 거꾸로 계산한다.
// 오늘 입고 = 본사 재고 입고 기록(그룹 이름), 오늘 판매 = 앱 뽑기 결제(가수 이름). 이름으로 가수를 찾는다.
// 서버가 붙으면 재고 변동 기록(입고·판매·수정)을 날짜별로 남겨 그날 마감 재고를 바로 읽는다.
function artistIdByName(name) {
  const key = String(name || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!key) return "";
  // 한글 · 영문 이름, 별칭, 기본 이름표(ARTIST_I18N)까지 본다(2026-12-11: CORTIS / 코르티스처럼 표기가 달라 '가수 등록 안 됨'으로 빠졌다).
  const norm = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  return categories.find((artist) => {
    const seed = artistSeed(artist.id);
    const names = [artist.id, artist.name, artist.profileName, artist.nameEn, artist.nameKo, seed.ko, seed.en, ...String(artist.aliases || "").split(",")];
    return names.some((value) => norm(value) && norm(value) === key);
  })?.id || "";
}
// 손님 카드의 가수(2026-12-11): 이름 글자보다 확실한 순서로 찾는다 — 카드의 가수 id → 결제한 상품 → P번호가 든 행사 → 이름.
function cardArtistIdOf(card, order) {
  if (card?.artistId && categories.some((artist) => artist.id === card.artistId)) return card.artistId;
  const product = order?.productId ? products.find((item) => item.id === order.productId) : null;
  if (product?.artistId) return product.artistId;
  const code = card ? cardPCode(card) : "";
  if (code) { const pack = packs.find((item) => item.cards.some((c) => cardPCode(c) === code)); if (pack?.artistId) return pack.artistId; }
  return artistIdByName(card?.artist || order?.artist);
}
// 본사 실물 재고 나누기(2026-12-10 사용자: 고객이 뽑은 카드는 본사에 있어도 팔면 안 된다 → 따로 빼 둔다).
// 판매 가능 = 카드 재고(card.stock, 뽑으면 바로 줄어든다) · 고객 보관 = 뽑았지만 아직 배송 신청 안 한 카드
// 출고 대기 = 배송 신청 · 배송 준비 중인 카드 · 본사 실물 = 셋의 합(발송한 카드는 본사에 없다).
// 본사 재고 항목 설명(2026-12-10 사용자: 항목 옆 '!'를 누르면 무슨 뜻인지)
const STOCK_HELP = {
  sellable: "앱에서 지금 뽑을 수 있는 카드예요. 카드 관리에 적힌 재고 합계라, 손님이 뽑으면 바로 줄어요.",
  held: "손님이 뽑았지만 아직 배송 신청을 안 한 카드예요. 본사 창고에 있어도 손님 것이라 다시 팔면 안 돼요.",
  waiting: "손님이 배송 신청을 했고 아직 보내지 않은 카드예요(신규 요청 · 배송 준비). 발송처리하면 빠져요.",
  total: "지금 본사 창고에 실제로 있어야 하는 장수예요. 판매 가능 + 고객 보관 + 출고 대기. 창고에서 센 숫자와 맞는지 볼 때 써요.",
};
function stockHelp(key) { return `<span class="help-dot is-bang" role="button" tabindex="0" aria-label="설명 보기" data-help-text="${escapeAttr(STOCK_HELP[key])}">!</span>`; }
function hqStockSplit() {
  const shipped = new Set();
  const waiting = new Map();
  const held = new Map();
  const add = (map, card, order) => { const id = cardArtistIdOf(card, order) || `?${card.artist || order?.artist || "가수 없음"}`; map.set(id, (map.get(id) || 0) + 1); };
  orders.filter((order) => order.kind === "ship").forEach((order) => {
    (order.cards || []).forEach((card) => {
      shipped.add(card.id);
      if (["shipping_requested", "preparing"].includes(order.status)) add(waiting, card, order);
    });
  });
  orders.filter((order) => order.kind === "purchase").forEach((order) => {
    (order.cards || []).forEach((card) => { if (!shipped.has(card.id)) add(held, { ...card, artist: card.artist || order.artist }, order); });
  });
  const sellable = new Map();
  activePacks().forEach((item) => {
    const n = item.cards.reduce((sum, card) => sum + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0);
    sellable.set(item.artistId, (sellable.get(item.artistId) || 0) + n);
  });
  const total = (map) => [...map.values()].reduce((a, b) => a + b, 0);
  return { sellable, held, waiting, totals: { sellable: total(sellable), held: total(held), waiting: total(waiting) } };
}

function cardStockSummary() {
  // 2026-12-09 사용자: 가수별 재고를 더 자세히 + 프로필 사진(글자보다 사진으로 구분). 줄을 누르면 그 가수의 카드 관리 페이지로.
  const today = frDay();
  const rows = new Map();
  const row = (id) => { if (!rows.has(id)) rows.set(id, { id, now: 0, inToday: 0, soldToday: 0, albums: new Set(), events: 0, kinds: 0, empty: 0, loose: 0 }); return rows.get(id); };
  activePacks().forEach((item) => {
    const r = row(item.artistId);
    r.now += item.cards.reduce((n, card) => n + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0);
    r.albums.add(item.album || "앨범 없음");
    r.events += 1;
    r.kinds += item.cards.length;
    r.empty += item.cards.filter((card) => !(Number(card.stock) > 0)).length;
    if (!products.some((product) => !product.deletedAt && product.packIds.includes(item.id))) r.loose += 1;
  });
  intakeHistory().filter((entry) => String(entry.at || "").slice(0, 10) === today && entry.server)
    .forEach((entry) => Object.entries(entry.byGroup || {}).forEach(([group, qty]) => { row(artistIdByName(group) || `?${group}`).inToday += Number(qty || 0); }));
  frAppPurchases(today).forEach((order) => { row(cardArtistIdOf(order.cards?.[0], order) || `?${order.artist}`).soldToday += Number(order.count || 0); });
  const split = hqStockSplit();
  [...split.held.keys(), ...split.waiting.keys()].forEach((id) => row(id));
  const list = [...rows.values()].map((r) => {
    const held = split.held.get(r.id) || 0, waiting = split.waiting.get(r.id) || 0;
    return { ...r, before: r.now - r.inToday + r.soldToday, held, waiting, physical: r.now + held + waiting };
  });
  if (!list.length) return "";
  const keys = ["before", "inToday", "soldToday", "now", "events", "kinds", "empty", "loose", "held", "waiting", "physical"];
  const sum = list.reduce((t, r) => { keys.forEach((k) => { t[k] += r[k]; }); t.albums += r.albums.size; return t; }, Object.fromEntries([...keys, "albums"].map((k) => [k, 0])));
  const num = (v, sign = "") => (v ? `${sign}${v.toLocaleString("ko-KR")}` : `<span class="dim">0</span>`);
  const face = (id) => {
    const artist = id.startsWith("?") ? null : artistById(id);
    const src = artist ? profileSrc(id, artist.profileImage) : "";
    const label = id.startsWith("?") ? id.slice(1) : artistName(id);
    return src ? `<img class="ch-avatar cs-avatar" alt="" src="${escapeAttr(src)}" />` : `<span class="ch-avatar cs-avatar empty">${escapeAttr(String(label).slice(0, 1))}</span>`;
  };
  const name = (id) => (id.startsWith("?") ? `${id.slice(1)} <small class="dim">가수 등록 안 됨</small>` : escapeAttr(artistName(id)));
  return `
    <section class="cs-sum">
      <h3>가수별 재고 <small class="dim">오늘 ${today.slice(5).replace("-", "/")} · 가수를 누르면 그 가수의 앨범·행사·카드를 관리해요</small></h3>
      <div class="table-wrap"><table class="order-table cs-table">
        <thead><tr><th class="cs-pic"></th><th class="cs-name">가수</th><th class="num">앨범</th><th class="num">행사</th><th class="num">카드 종류</th><th class="num" title="재고가 0장인 카드 종류 수">품절 카드</th><th class="num">어제까지 재고</th><th class="num">오늘 입고</th><th class="num">오늘 판매</th><th class="num cs-sell">판매 가능${stockHelp("sellable")}</th><th class="num">고객 보관${stockHelp("held")}</th><th class="num">출고 대기${stockHelp("waiting")}</th><th class="num">본사 실물${stockHelp("total")}</th><th>확인할 것</th><th></th></tr></thead>
        <tbody>${list.map((r) => `<tr ${r.id.startsWith("?") ? "" : `class="cs-row" data-card-artist-page="${escapeAttr(r.id)}"`}>
          <td class="cs-pic">${face(r.id)}</td><td class="cs-name"><b>${name(r.id)}</b></td>
          <td class="num">${num(r.albums.size)}</td><td class="num">${num(r.events)}</td><td class="num">${num(r.kinds)}</td>
          <td class="num">${num(r.empty)}</td>
          <td class="num">${num(r.before)}</td><td class="num cs-in">${num(r.inToday, "+")}</td><td class="num cs-out">${num(r.soldToday, "−")}</td>
          <td class="num cs-sell"><b>${r.now.toLocaleString("ko-KR")}</b></td>
          <td class="num">${num(r.held)}</td><td class="num">${num(r.waiting)}</td><td class="num">${num(r.physical)}</td>
          <td>${r.loose ? `<em class="ch-warn">상품에 안 들어간 행사 ${r.loose}</em>` : `<span class="dim">—</span>`}</td>
          <td class="cs-go">${r.id.startsWith("?") ? "" : "›"}</td></tr>`).join("")}</tbody>
        <tfoot><tr><td class="cs-pic"></td><td class="cs-name">합계</td><td class="num">${num(sum.albums)}</td><td class="num">${num(sum.events)}</td><td class="num">${num(sum.kinds)}</td><td class="num">${num(sum.empty)}</td><td class="num">${num(sum.before)}</td><td class="num cs-in">${num(sum.inToday, "+")}</td><td class="num cs-out">${num(sum.soldToday, "−")}</td><td class="num cs-sell"><b>${sum.now.toLocaleString("ko-KR")}</b></td><td class="num">${num(sum.held)}</td><td class="num">${num(sum.waiting)}</td><td class="num">${num(sum.physical)}</td><td></td><td></td></tr></tfoot>
      </table></div>
      <p class="hint">재고 단위는 장. 판매 = 앱에서 뽑힌 장수. <b>판매 가능</b>만 다시 팔 수 있어요. <b>고객 보관 · 출고 대기</b>는 손님 카드라 본사에 있어도 따로 빼 두세요. 본사 실물 = 세 가지 합(발송한 카드는 빠져요).</p>
    </section>`;
}

function cardEventTile(item, artistHay) {
  const stock = item.cards.reduce((n, card) => n + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0);
  const album = item.album || "앨범 없음";
  const inProducts = products.filter((product) => !product.deletedAt && product.packIds.includes(item.id));
  const faces = item.cards.filter((card) => card.front).slice(0, 3);
  const hay = cardHomeHay(artistHay, album, item.eventName, item.eventNameKo, item.eventNameEn, item.seller, item.badge, ...item.cards.map((card) => `${card.member} ${card.code}`));
  return `
          <button type="button" class="ch-tile" data-card-open-event="${escapeAttr(item.id)}" data-hay="${escapeAttr(hay)}">
            <span class="ch-stack">${faces.map((card, index) => `<img class="s${index}" src="${escapeAttr(cardImgSrc(card.front))}" alt="" />`).join("") || `<span class="ch-noimg">카드 없음</span>`}</span>
            <span class="ch-tags"><span class="line-badge ${item.tier !== "normal" ? "rare" : ""}">${escapeAttr(tierLabelOf(item.tier).replace(" (특전)", ""))}</span>${perkChip(item) && perkChip(item) !== item.eventName ? `<em class="be-chip inline">${escapeAttr(perkChip(item))}</em>` : ""}</span>
            <small class="ch-album-name">${escapeAttr(album)}</small>
            <b class="ch-title">${escapeAttr(item.eventName || "행사 없음")}</b>
            <span class="ch-meta">카드 ${item.cards.length}종 · 재고 ${stock}장${stock ? "" : ` · <em class="ch-warn">재고 없음</em>`}</span>
            <span class="ch-products">${inProducts.length ? escapeAttr(inProducts.map((product) => bundleTitle(product)).join(", ")) : `<em class="ch-warn">상품에 안 들어감</em>`}</span>
          </button>`;
}
function artistHayOf(artist) { return cardHomeHay(artist.profileName, artist.name, artist.nameEn, artist.id); }

// 카드 관리 첫 화면(2026-12-09 사용자): 가수별 재고 표만 둔다(접고 펼치는 가수 목록은 뺐다). 가수를 누르면 그 가수 페이지로.
// 검색 칸에 적으면 표 아래에 맞는 행사만 모아 보여 준다.
function renderCardHome() {
  const artists = categories.filter((artist) => activePacks().some((item) => item.artistId === artist.id));
  const results = artists.flatMap((artist) => activePacks().filter((item) => item.artistId === artist.id).map((item) => cardEventTile(item, artistHayOf(artist)))).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>카드 관리</h2>
      <div class="actions">
        <button class="save" type="button" data-card-new-event>+ 새 행사 등록</button>
      </div>
    </div>
    <input class="ch-search" id="card-home-q" value="${escapeAttr(cardHomeQuery)}" placeholder="가수, 앨범, 행사, 멤버, 관리번호(P003)로 찾기" />
    <div id="ch-results" hidden><div class="ch-grid">${results}</div></div>
    <p class="empty" id="ch-none" hidden>찾는 결과가 없어요.</p>
    <div id="ch-home-body">${cardStockSummary() || `<p class="empty">등록된 행사가 없어요.</p>`}</div>`;
  applyCardHomeQuery();
}

// 가수 페이지: 그 가수의 앨범별 행사 카드. 행사를 누르면 그 행사의 카드 화면으로.
function renderCardArtist() {
  const artist = artistById(cardArtistId);
  if (!artist) { cardView = "home"; renderCardHome(); return; }
  const mine = activePacks().filter((item) => item.artistId === artist.id);
  const albums = [...new Set(mine.map((item) => item.album || "앨범 없음"))];
  const stock = mine.reduce((n, item) => n + item.cards.reduce((m, card) => m + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0), 0);
  const src = profileSrc(artist.id, artist.profileImage);
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div><button type="button" class="text-btn" data-card-home>← 카드 관리</button></div>
      <div class="actions"><button class="save" type="button" data-card-new-event-for="${escapeAttr(artist.id)}">+ 이 가수에 새 행사</button></div>
    </div>
    <div class="ca-head">
      ${src ? `<img class="ch-avatar ca-avatar" alt="" src="${escapeAttr(src)}" />` : `<span class="ch-avatar ca-avatar empty">${escapeAttr((artist.profileName || artist.name || "?").slice(0, 1))}</span>`}
      <div><h2>${escapeAttr(artist.profileName || artist.name)}</h2>
      <p class="dim">앨범 ${albums.length} · 행사 ${mine.length} · 카드 ${mine.reduce((n, item) => n + item.cards.length, 0)}종 · 재고 ${stock.toLocaleString("ko-KR")}장</p></div>
    </div>
    ${albums.map((album) => `
      <section class="ch-album">
        <h4>${escapeAttr(album)}</h4>
        <div class="ch-grid">${mine.filter((item) => (item.album || "앨범 없음") === album).map((item) => cardEventTile(item, artistHayOf(artist))).join("")}</div>
      </section>`).join("") || `<p class="empty">등록된 행사가 없어요.</p>`}
    <p class="hint">행사를 누르면 그 행사의 카드를 고쳐요.</p>`;
}

// 검색은 다시 그리지 않고 보이기만 바꾼다(입력 칸 포커스 유지).
function applyCardHomeQuery() {
  const q = cardHomeHay(cardHomeQuery);
  const results = document.getElementById("ch-results");
  const body = document.getElementById("ch-home-body");
  const none = document.getElementById("ch-none");
  if (!results) return;
  let any = false;
  results.querySelectorAll(".ch-tile").forEach((tile) => {
    const hit = Boolean(q) && tile.dataset.hay.includes(q);
    tile.hidden = !hit;
    if (hit) any = true;
  });
  results.hidden = !q || !any;
  if (body) body.hidden = Boolean(q);
  if (none) none.hidden = !q || any;
}

function renderCards() {
  if (cardView === "home") {
    renderCardHome();
    return;
  }
  if (cardView === "list") {
    renderCardList();
    return;
  }
  if (cardView === "artist") {
    renderCardArtist();
    return;
  }
  const entry = allCards().find((item) => item.key === cardKey) || allCards().find((item) => item.item.id === currentId);
  if (!entry) {
    document.getElementById("main").innerHTML = `<p class="empty">등록된 카드가 없어요.</p>`;
    return;
  }
  cardKey = entry.key;
  currentId = entry.item.id;
  const card = entry.card;
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div>
        <p class="kicker">구성 카드</p>
        <h2>${escapeAttr(card.code || card.no)}</h2>
      </div>
    </div>
    <p class="hint">카드는 따로 팔지 않아요. 랜덤 상품 안의 구성이에요. 재고는 수량만 적고, 뽑힐 때 보유 카드가 생겨요.</p>
    <div class="grid">
      <label class="span-2">들어 있는 행사 <small class="dim">잘못 들어갔으면 여기서 다른 행사로 옮겨요</small>
        <select data-card-move="${entry.index}">
          ${activePacks().map((item) => `<option value="${item.id}" ${item.id === entry.item.id ? "selected" : ""}>${escapeAttr(artistName(item.artistId))} ${escapeAttr(item.album)} ${escapeAttr(item.eventName || "")}</option>`).join("")}
        </select>
      </label>
      <label>카테고리
        <input value="${escapeAttr(categoryLabel(entry.item.artistId))}" readonly />
      </label>
      <label>관리번호
        <input data-card="${entry.index}" data-card-field="code" value="${escapeAttr(card.code || "")}" />
        <span class="field-help">카테고리와 앨범이 붙은 고유 번호예요. 앱에 보이는 짧은 카드 번호와는 달라요.</span>
      </label>
      <label>카드 번호
        <input data-card="${entry.index}" data-card-field="no" value="${escapeAttr(card.no)}" />
        <span class="field-help">앱 앨범에 나오는 짧은 번호예요.</span>
      </label>
      <label>멤버
        <select data-card="${entry.index}" data-card-field="member">${memberOptions(entry.item.artistId, card.member)}</select>
        <span class="field-help">그룹 상품은 그 그룹 멤버, 개인 상품은 그 가수를 골라요.</span>
      </label>
      <label>버전
        <select data-card="${entry.index}" data-card-field="version">${VERSIONS.map((version) => `<option value="${version.id}" ${version.id === card.version ? "selected" : ""}>${version.label}</option>`).join("")}</select>
      </label>
      <label>카드 등급
        <select data-card="${entry.index}" data-card-field="rarity">${RARITIES.map((rarity) => `<option value="${rarity}" ${rarity === card.rarity ? "selected" : ""}>${RARITY_LABEL[rarity]}</option>`).join("")}</select>
        <span class="field-help">실물 마감이 아니라 서비스 안 분류예요.</span>
      </label>
      <label>재고
        <input data-card="${entry.index}" data-card-field="stock" type="number" min="0" value="${escapeAttr(String(card.stock))}" />
        <span class="field-help">0이면 추첨에서 빠져요. 남은 장수를 확률에 쓸지는 '뽑기 확률' 메뉴에서 정해요.</span>
      </label>
      <label>가중치
        <input data-card="${entry.index}" data-card-field="weight" type="number" min="1" max="1000" value="${card.weight}" />
        <span class="field-help">이 카드만 따로 조정해요. 2면 두 배로 잘 나와요. 등급 전체는 '뽑기 확률' 메뉴에서 정해요.</span>
      </label>
    </div>
    <div class="cover">
      <img class="thumb" alt="" src="${escapeAttr(cardImgSrc(card.front))}" />
      <div class="cover-copy">
        <p class="hint">앞면은 구매 전에 목록에 나오지 않아요. 결과, 마이 앨범, 주문 상세에서만 써요.</p>
        <label class="upload">앞면 올리기
          <input data-face="front" data-face-index="${entry.index}" type="file" accept="image/*" />
        </label>
      </div>
    </div>
    <div class="cover">
      <img class="thumb" alt="" src="${card.back || ""}" />
      <div class="cover-copy">
        <p class="hint">뒷면은 상품 상세 구성에 쓸 수 있어요.</p>
        <label class="upload">뒷면 올리기
          <input data-face="back" data-face-index="${entry.index}" type="file" accept="image/*" />
        </label>
      </div>
    </div>`;
}

function renderPolicy() {
  const ratesConfig = loadRatesConfig();
  const zones = policy.zones.map((zone, index) => `
    <tr>
      <td><input data-zone="${index}" data-zone-field="country" value="${escapeAttr(zone.country)}" placeholder="국가" /></td>
      <td><input data-zone="${index}" data-zone-field="zone" value="${escapeAttr(zone.zone)}" placeholder="Zone" /></td>
      <td><input data-zone="${index}" data-zone-field="method" value="${escapeAttr(zone.method || "")}" placeholder="Tracking" /></td>
      <td><input data-zone-track="${index}" type="checkbox" ${zone.track ? "checked" : ""} aria-label="추적 가능" /></td>
      <td><input data-zone="${index}" data-zone-field="w100" value="${escapeAttr(zone.w100)}" placeholder="원" /></td>
      <td><input data-zone="${index}" data-zone-field="w250" value="${escapeAttr(zone.w250)}" placeholder="원" /></td>
      <td><input data-zone="${index}" data-zone-field="w500" value="${escapeAttr(zone.w500)}" placeholder="원" /></td>
      <td><input data-zone="${index}" data-zone-field="days" value="${escapeAttr(zone.days)}" placeholder="기간" /></td>
      <td><button class="text-btn" type="button" data-zone-remove="${index}" data-ask-delete>빼기</button></td>
    </tr>`).join("");
  document.getElementById("main").innerHTML = `
    <p class="hint">국가와 무게구간별 배송비를 적어요. 비우면 앱에 미정으로 나와요. 관세는 포함하지 않아요.</p>
    <div class="grid cols-3">
      <label>최대 합배송 카드 수
        <input id="policy-max" type="number" min="1" value="${policy.maxCards}" />
      </label>
      <label>포토카드 1장 무게
        <input id="policy-weight" value="${escapeAttr(policy.cardWeight)}" placeholder="g" />
      </label>
      <label>보관 기간
        <input id="policy-keep" value="${escapeAttr(policy.keepDays)}" placeholder="정해지면 입력" />
      </label>
    </div>
    <section class="policy-block">
      <h3>포장 무게</h3>
      <p class="hint">장수 구간에 포장재 무게만 적어요. 카드 무게와 더해서 배송비를 찾아요.</p>
      <div class="grid cols-3">
        ${policy.packBands.map((band, index) => `<label>${band.label}<input data-band-weight="${index}" value="${escapeAttr(band.weight || "")}" placeholder="g" /></label>`).join("")}
      </div>
    </section>
    <section class="policy-block">
      <h3>국가별 무게구간 배송비</h3>
      <p class="hint">100g, 250g, 500g 이하 요금을 적어요. 배송방법과 추적 가능 여부도 나라마다 바꿔요.</p>
      <table class="zone-table">
        <thead><tr><th>국가</th><th>Zone</th><th>배송방법</th><th>추적</th><th>100g 이하</th><th>250g 이하</th><th>500g 이하</th><th>예상 배송일</th><th></th></tr></thead>
        <tbody>${zones}</tbody>
      </table>
      <button class="text-btn" id="add-zone" type="button">국가 추가</button>
    </section>
    <button class="save" id="save-policy" type="button">저장</button>
    <section class="policy-block">
      <h3>시세·환율</h3>
      <p class="hint">상품 가격은 TP(원화 1:1)로 고정이에요. 여기 값은 앱의 "≈ ₩ · $" 보조 표기와 TOTT 참고 환율에만 써요. API 주소를 넣으면 앱이 5분마다 받아오고, 비어 있으면 아래 기본값을 써요. 응답 형식: {"tottKrw": 60.39, "usdKrw": 1400, "at": "ISO 시각"}</p>
      <div class="grid cols-3">
        <label>시세 API 주소
          <input id="rates-api" value="${escapeAttr(ratesConfig.api)}" placeholder="https://…/rates" />
        </label>
        <label>1 TOTT = 원 (기본값)
          <input id="rates-tott" type="number" min="0" step="any" value="${escapeAttr(ratesConfig.tottKrw)}" placeholder="1" />
        </label>
        <label>1 USD = 원 (기본값)
          <input id="rates-usd" type="number" min="0" step="any" value="${escapeAttr(ratesConfig.usdKrw)}" placeholder="1400" />
        </label>
      </div>
      <button class="save" id="save-rates" type="button">시세 설정 저장</button>
    </section>`;
}

function noticeCategories() {
  return ["전체", "TomaTok", "포토카드", "배송", "입고", "점검", "결제", "기타"];
}

function renderNoticeSidebar() {
  const rows = notices.filter((item) => {
    const text = query.trim().toLowerCase();
    if (!text) return true;
    return `${item.title} ${item.body}`.toLowerCase().includes(text);
  });
  document.getElementById("pack-list").innerHTML = `
    <button class="text-btn" id="add-notice" type="button">공지 추가</button>
    ${rows.map((item) => `<button class="pack-btn ${item.id === noticeId ? "on" : ""}" type="button" data-notice="${item.id}"><strong>${escapeAttr(item.title || "제목 없음")}</strong><span class="badge">${escapeAttr(item.category || "포토카드")}</span></button>`).join("")
      || `<p class="empty">등록된 공지가 없어요.</p>`}`;
}

let noticeDirty = false;
function paintNoticeDirty(dirty) {
  noticeDirty = dirty;
  const state = document.querySelector("[data-notice-state]");
  if (state) state.textContent = dirty ? "저장 안 한 내용이 있어요" : "저장됨";
  const button = document.getElementById("notice-save");
  if (button) button.disabled = !dirty;
}
function renderNotice() {
  const item = notices.find((notice) => notice.id === noticeId);
  if (!item) {
    document.getElementById("main").innerHTML = `<p class="empty">왼쪽에서 공지를 추가해요. 포토카드 공지는 별도 시스템을 만들지 않고 이 목록에 둬요.</p>`;
    return;
  }
  // 저장 버튼(2026-12-10 사용자: 공지를 썼는데 저장 버튼이 없다). 고친 내용은 '저장'을 눌러야 앱에 나가요.
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>${escapeAttr(item.title || "새 공지")}</h2>
      <div class="actions">
        <span class="hint" data-notice-state>${noticeDirty ? "저장 안 한 내용이 있어요" : "저장됨"}</span>
        <button class="save" id="notice-save" type="button" ${noticeDirty ? "" : "disabled"}>저장</button>
      </div>
    </div>
    <div class="grid">
      <label>공지 범위
        <select data-notice-field="scope">
          ${["포토카드", "TomaTok"].map((scope) => `<option ${item.scope === scope ? "selected" : ""}>${scope}</option>`).join("")}
        </select>
      </label>
      <label>카테고리
        <select data-notice-field="category">
          ${noticeCategories().map((category) => `<option ${item.category === category ? "selected" : ""}>${category}</option>`).join("")}
        </select>
      </label>
      <label>제목<input data-notice-field="title" value="${escapeAttr(item.title)}" /></label>
      <label>연결 상품
        <select data-notice-field="packId">
          <option value="">없음</option>
          ${packs.map((pack) => `<option value="${pack.id}" ${pack.id === item.packId ? "selected" : ""}>${escapeAttr(pack.album)} ${escapeAttr(pack.eventName || "")}</option>`).join("")}
        </select>
      </label>
      <div class="date-row">
        <label>노출 시작<input data-notice-field="start" type="date" value="${escapeAttr(item.start || "")}" /></label>
        <label>노출 종료<input data-notice-field="end" type="date" value="${escapeAttr(item.end || "")}" /></label>
      </div>
    </div>
    <label>내용<textarea data-notice-field="body">${escapeAttr(item.body || "")}</textarea></label>
    <label>영어<textarea data-notice-field="en">${escapeAttr(item.en || "")}</textarea></label>
    <div class="checks">
      <label class="check">상단 고정<input data-notice-flag="pin" type="checkbox" ${item.pin ? "checked" : ""} /></label>
      <label class="check">팝업<input data-notice-flag="popup" type="checkbox" ${item.popup ? "checked" : ""} /></label>
    </div>
    <button class="text-btn" id="delete-notice" data-ask-delete type="button">삭제</button>`;
}

function paintHeader() {
  const title = document.querySelector("#page-title");
  const example = document.querySelector("#reg-example");
  const names = {
    dash: "대시보드",
    intake: "앱 재고 관리",
    category: "가수",
    cards: "카드 관리",
    bundles: "판매 상품",
    popular: "인기 상품",
    "draw-rule": "뽑기 확률",
    "app-display": "앱 화면 설정",
    banner: "배너 관리",
    orders: "앱 주문 관리",
    policy: "배송 정책",
    notice: "공지 관리",
    trash: "삭제한 내역",
  };
  if (title) title.textContent = names[screen] || frTitle(screen) || "포토카드 관리자";
  const showExample = screen === "pack" && (packView === "create" || (packView === "detail" && packTab === "info"));
  if (example) example.hidden = !showExample;
}

// 접힌 메뉴 묶음. 지금 화면이 든 묶음은 늘 펼친다. 펼친 묶음은 이 기기에 기억한다.
const NAV_OPEN_KEY = "photocard-admin-nav-open";
let navOpen = new Set();
try { navOpen = new Set(JSON.parse(localStorage.getItem(NAV_OPEN_KEY) || "[]")); } catch (error) { navOpen = new Set(); }
document.addEventListener("click", (event) => {
  const head = event.target.closest("[data-nav-group]");
  if (!head) return;
  const id = head.dataset.navGroup;
  const sub = document.querySelector(`[data-nav-sub="${id}"]`);
  const holdsCurrent = Boolean(sub?.querySelector(`[data-menu="${screen}"]`));
  if (navOpen.has(id) || (holdsCurrent && !navOpen.has(`-${id}`))) { navOpen.delete(id); if (holdsCurrent) navOpen.add(`-${id}`); }
  else { navOpen.delete(`-${id}`); navOpen.add(id); }
  try { localStorage.setItem(NAV_OPEN_KEY, JSON.stringify([...navOpen].filter((key) => !key.startsWith("-")))); } catch (error) { /* 기억 못 해도 동작은 한다 */ }
  paintNavGroups();
});
function paintNavGroups() {
  document.querySelectorAll("[data-nav-sub]").forEach((sub) => {
    const id = sub.dataset.navSub;
    const holdsCurrent = Boolean(sub.querySelector(`[data-menu="${screen}"]`));
    const open = navOpen.has(id) || (holdsCurrent && !navOpen.has(`-${id}`));
    sub.classList.toggle("is-closed", !open);
    document.querySelector(`[data-nav-group="${id}"]`)?.classList.toggle("open", open);
  });
}

// 라인 아이콘(2026-12-10 리디자인, Lucide 모양을 직접 그린 SVG. 패키지는 쓰지 않는다).
const NAV_ICON_PATHS = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
  truck: '<path d="M14 18V6a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h2"/><path d="M15 18h-6"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.6a1 1 0 0 0-.2-.6l-3.5-4.4A1 1 0 0 0 17.5 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M9 20v-6h6v6"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 2-2v-.5a2 2 0 0 1 2-2h1.5A4.5 4.5 0 0 0 22 13 10 10 0 0 0 12 2z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6.5 6.5 0 0 1 3.5 6"/>',
};
function navIcon(name) {
  return `<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON_PATHS[name] || ""}</svg>`;
}
const NAV_ICON_OF = { dash: "dash", intake: "box", orders: "truck", "fr-orders": "store", "fr-stores": "users", goods: "tag", fr: "store", look: "palette", setting: "settings" };
// 메뉴 옆 처리 대기 건수(2026-12-10 리디자인: '!' 대신). 0건이면 안 보인다.
function navPending() {
  const shipWait = orders.filter((order) => order.kind === "ship" && ["shipping_requested", "preparing"].includes(order.status)).length;
  const frWait = typeof fr === "object" && fr?.orders ? fr.orders.filter((order) => ["requested", "confirmed", "received"].includes(order.status)).length : 0;
  return { orders: shipWait, "fr-orders": frWait };
}
function paintNavExtras() {
  const nav = document.getElementById("admin-nav");
  if (!nav) return;
  Object.entries(NAV_ICON_OF).forEach(([key, name]) => {
    const button = nav.querySelector(`[data-menu="${key}"]:not([data-role="store"]), [data-nav-group="${key}"]`);
    if (button && !button.querySelector(".ico")) button.insertAdjacentHTML("afterbegin", navIcon(name));
  });
  // 가맹점 메뉴에도 아이콘(2026-12-10 사용자: 본사 스타일을 가맹점에도)
  Object.entries({ "my-all": "store", "my-dash": "dash", "my-order": "truck", "my-machines": "box", "my-sales": "check" }).forEach(([key, name]) => {
    nav.querySelectorAll(`[data-menu="${key}"]`).forEach((button) => { if (!button.querySelector(".ico")) button.insertAdjacentHTML("afterbegin", navIcon(name)); });
  });
  const pending = navPending();
  Object.entries(pending).forEach(([menu, n]) => {
    const button = nav.querySelector(`[data-menu="${menu}"]`);
    if (!button) return;
    let badge = button.querySelector(".nav-count");
    if (!n) { badge?.remove(); return; }
    if (!badge) { badge = document.createElement("span"); badge.className = "nav-count"; button.append(badge); }
    badge.textContent = n > 99 ? "99+" : String(n);
    badge.setAttribute("aria-label", `처리 대기 ${n}건`);
  });
}
let navScreen = "";
function paintNav() {
  paintNavExtras();
  document.querySelectorAll("[data-menu]").forEach((button) => {
    // 매출 달력은 메뉴에서 뺐다(2026-12-10): 대시보드 '달력으로 보기'로 들어가고, 그동안 대시보드 메뉴가 켜져 있다.
    // 메뉴를 줄이며(2026-12-10) 합친 화면은 묶인 메뉴를 켠다.
    const parent = { "draw-rule": "bundles", "sales-cal": "dash", "my-ship": "my-order", "my-stores": "my-all", "fr-stock": "fr-stores", "fr-sales": "fr-stores", "fr-supply": "fr-orders", "fr-notice": "fr-stores", "my-notice": "my-all" }[screen] || screen;
    button.classList.toggle("on", button.dataset.menu === parent);
  });
  // 다른 화면으로 옮기면 '지금 묶음을 일부러 접음' 표시는 지운다.
  if (navScreen !== screen) { navScreen = screen; [...navOpen].filter((key) => key.startsWith("-")).forEach((key) => navOpen.delete(key)); }
  paintNavGroups();
  const layout = document.getElementById("layout");
  // 가맹 화면(franchise.js) 중 오른쪽 상세가 있는 화면은 주문관리와 같은 배치를 쓴다.
  const orderScreen = (screen === "orders" && orderView !== "cal") || frHasPanel(screen);
  layout.classList.toggle("is-wide", (screen === "orders" && orderView === "cal") || screen === "dash" || screen === "policy" || screen === "banner" || screen === "pack" || screen === "bundles" || screen === "intake" || screen === "popular" || screen === "trash" || screen === "draw-rule" || screen === "app-display" || (screen === "cards" && (cardView === "list" || cardView === "home" || cardView === "artist")) || (frOwns(screen) && !frHasPanel(screen)));
  layout.classList.toggle("is-orders", orderScreen);
  const detail = document.getElementById("detail");
  detail.hidden = !orderScreen;
  if (!orderScreen) detail.innerHTML = "";
  frPaintRole();
}

// ── 판매 상품(2026-12-01) ──
// 손님이 사는 랜덤 상품 = 행사 여러 개의 묶음. 일반 상품은 묶인 앨범의 이미지로 선반 캐러셀,
// 레어·스페셜 상품은 묶인 행사의 카드 뒷면으로 부채꼴이 손님 앱에 자동으로 만들어진다.
const SALE_OPTIONS = [["on", "판매중"], ["out", "품절"], ["stop", "판매중지"], ["draft", "등록중"]];

const BUNDLE_GROUPS = [["normal", "일반"], ["rare", "레어(특전)"]];
function bundleGroupOf(product) {
  return product.tier === "normal" ? "normal" : "rare";
}

function activeBundles() {
  return products.filter((product) => !product.deletedAt).sort((a, b) => a.sort - b.sort);
}

function bundlePacks(product) {
  return product.packIds.map((id) => packs.find((item) => item.id === id && !item.deletedAt)).filter(Boolean);
}

function bundleStock(product) {
  return bundlePacks(product).reduce((sum, item) => sum + item.cards.reduce((n, card) => n + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0), 0);
}

function renderBundles() {
  const product = products.find((entry) => entry.id === bundleId && !entry.deletedAt);
  if (product) {
    renderBundleEditor(product);
    return;
  }
  // 일반과 레어(특전)는 섞이지 않게 묶음별로 보여 주고, 순서는 묶음 안에서만 바꾼다.
  const rowOf = (entry, index, list) => `
      <tr data-open-bundle="${escapeAttr(entry.id)}" data-bundle-group="${bundleGroupOf(entry)}" data-bundle-id="${escapeAttr(entry.id)}">
        <td class="move-cell">${q ? `<span class="bundle-grip off" title="검색 중에는 순서를 바꿀 수 없어요">⠿</span>` : `<span class="bundle-grip" data-bundle-grip title="잡고 위아래로 끌어 순서를 바꿔요" aria-label="끌어서 순서 바꾸기">⠿</span>`}</td>
        <td class="cs-pic">${(() => { const src = profileSrc(entry.artistId, artistById(entry.artistId)?.profileImage); return src ? `<img class="ch-avatar cs-avatar" alt="" src="${escapeAttr(src)}" />` : `<span class="ch-avatar cs-avatar empty">${escapeAttr(String(artistName(entry.artistId)).slice(0, 1))}</span>`; })()}</td>
        <td class="cs-name"><b>${escapeAttr(artistName(entry.artistId))}</b></td>
        <td><span class="line-badge ${entry.tier !== "normal" ? "rare" : ""}">${escapeAttr(tierLabelOf(entry.tier))}</span></td>
        <td class="num">${Number(entry.price || 0).toLocaleString("ko-KR")} TP</td>
        <td>${escapeAttr(SALE_OPTIONS.find((option) => option[0] === entry.status)?.[1] || entry.status)}</td>
        <td>${entry.home ? "노출" : "미노출"}</td>
        <td class="num">${bundlePacks(entry).length}개</td>
        <td class="num${bundleStock(entry) <= 0 ? " stock-low" : ""}"${bundleStock(entry) <= 0 ? ' title="재고 0장"' : ""}>${bundleStock(entry)}장</td>
      </tr>`;
  const q = bundleQuery.trim().toLowerCase();
  const hit = (entry) => !q || [artistName(entry.artistId), entry.artistId, bundleTitle(entry)].some((text) => String(text || "").toLowerCase().includes(q));
  const rows = BUNDLE_GROUPS.map(([key, label]) => {
    // 순서는 묶음 전체 기준이라, 검색 중에는 걸러진 줄만 보여 주고 끌어 옮기기는 막는다.
    const list = activeBundles().filter((entry) => bundleGroupOf(entry) === key);
    if (!list.filter(hit).length) return "";
    return `<tr class="bundle-group-row"><th colspan="9">${label} <small>${list.length}개</small></th></tr>${list.map((entry, index) => (hit(entry) ? rowOf(entry, index, list) : "")).join("")}`;
  }).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <h2>판매 상품</h2>
      <div class="actions">
        <button class="save" id="save" type="button">저장</button>
      </div>
    </div>
    <p class="hint">가수마다 일반·레어 상품이 자동으로 생겨요. 줄을 누르면 가격·판매·노출을 고치고, 왼쪽 ⠿를 잡고 끌어서 순서를 바꿔요.</p>
    <div class="bundle-tools"><input id="bundle-q" type="search" placeholder="가수 이름으로 찾기" value="${escapeAttr(bundleQuery)}" /><button type="button" class="text-btn" data-menu="draw-rule">⚙ 뽑기 기본 규칙</button></div>
    <div class="table-wrap">
      <table class="product-table bundle-table">
        <thead><tr><th>순서</th><th class="cs-pic"></th><th class="cs-name">가수</th><th>구분</th><th class="num">가격</th><th>판매</th><th>노출</th><th class="num">행사</th><th class="num">재고</th></tr></thead>
        <tbody>${rows || `<tr><td class="empty" colspan="8">상품이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
}

// 상품 편집(2026-12-01): 손님 앱 상품 상세와 같은 순서로 보여 주고 그 자리에서 고친다.
// 위: 판매·노출·가수·구분 한 줄 / 왼쪽: 앱 모습(대표 이미지 → 이름·가격 → 구성) / 오른쪽: 누른 항목의 고르기 패널.
let bundleSheet = "";
let bundleQuery = ""; // 상품 목록 가수 검색

// 글자 수에 맞춘 입력칸 너비(한글은 두 칸쯤).
function textWidth(text) {
  const wide = [...String(text)].reduce((n, ch) => n + (/[\u3131-\uD79D]/.test(ch) ? 1.75 : 1.05), 0);
  return Math.max(4, Math.ceil(wide) + 1);
}

// 관리자는 카드를 구분해야 하니 앞면으로 보여 준다(손님 앱은 구매 전 뒷면).
function bundleCardsHtml(item) {
  const cards = item.cards.filter((card) => card.front || card.back);
  const shown = cards.slice(0, 4);
  return `<div class="be-slots">${shown.map((card) => cardPair(card, card.member || card.code || "")).join("")}${cards.length > shown.length ? `<span class="be-more">+${cards.length - shown.length}</span>` : ""}</div>`;
}

function bundlePreviewImage(product) {
  const rare = product.tier !== "normal";
  if (rare) {
    const picked = product.heroBacks.length ? product.heroBacks : autoHeroBacks(product);
    const backs = picked.slice(0, 3);
    return `<div class="be-fan">${backs.map((src, index) => `<img class="f${index}" src="${escapeAttr(src)}" alt="" />`).join("") || `<span class="be-empty">행사를 넣으면 카드 뒷면으로 만들어져요</span>`}</div>`;
  }
  const group = (typeof SHELF_GROUPS !== "undefined" ? SHELF_GROUPS : []).find((entry) => entry.id === product.id);
  const auto = [...new Set(bundlePacks(product).map((item) => item.cover).filter(Boolean))];
  const covers = (product.shelfCovers.length ? product.shelfCovers : group?.shelfCovers?.length ? group.shelfCovers : auto).slice(0, 4);
  return `<div class="be-shelf">${covers.map((src) => `<img src="${escapeAttr(src)}" alt="" />`).join("") || `<span class="be-empty">행사를 넣으면 앨범 이미지로 만들어져요</span>`}</div>`;
}

function bundlePackPicker(product) {
  const artistPacks = packs.filter((item) => !item.deletedAt && item.artistId === product.artistId);
  const albums = [...new Set(artistPacks.map((item) => item.album || "앨범 없음"))];
  return albums.map((album) => `
      <div class="bundle-album">
        <h4>${escapeAttr(album)}</h4>
        ${artistPacks.filter((item) => (item.album || "앨범 없음") === album).map((item) => `
        <label class="bundle-pack">
          <input type="checkbox" data-bundle-pack="${escapeAttr(item.id)}" ${product.packIds.includes(item.id) ? "checked" : ""} />
          <span><b>${escapeAttr(item.eventName || "행사 없음")}</b> <span class="line-badge ${item.tier !== "normal" ? "rare" : ""}">${escapeAttr(tierLabelOf(item.tier))}</span></span>
          <small>${item.cards.length}종 · ${item.cards.reduce((n, card) => n + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0)}장</small>
        </label>`).join("")}
      </div>`).join("") || `<p class="empty">이 가수의 행사가 없어요. 카드 관리에서 먼저 등록해 주세요.</p>`;
}

function renderBundleEditor(product) {
  const rare = product.tier !== "normal";
  const included = bundlePacks(product);
  const mixed = included.some((item) => item.tier !== product.tier);
  const artist = categories.find((item) => item.id === product.artistId);
  const groups = included.map((item) => `
      <div class="be-group">
        <header>
          <div><strong>${escapeAttr(item.eventName || item.unitName || "행사 없음")}</strong>${perkChip(item) && perkChip(item) !== item.eventName ? `<em class="be-chip">${escapeAttr(perkChip(item))}</em>` : ""}
            <small>${escapeAttr(item.album || "")} · ${item.cards.length}종 · 재고 ${item.cards.reduce((n, card) => n + (Number(card.stock) > 0 ? Number(card.stock) : 0), 0)}장</small></div>
          <span class="be-group-actions"><button type="button" class="be-link" data-goto-event="${escapeAttr(item.id)}">카드 관리 ›</button></span>
        </header>
        ${bundleCardsHtml(item)}
      </div>`).join("");
  const sheet = bundleSheet === "draw" ? productDrawSheet(product) : bundleSheet === "packs"
    ? `<h3>묶을 행사 고르기</h3><p class="hint">${escapeAttr(artistName(product.artistId))}의 행사예요. 체크하면 왼쪽 구성에 바로 들어가요.</p>${bundlePackPicker(product)}`
    : bundleSheet === "image"
      ? (rare ? bundleHeroSection(product) : bundleShelfSection(product))
      : `<div class="be-guide"><b>여기서 정하는 것</b><p>· 판매 상태·앱 노출은 맨 위 줄에서 바꿔요.<br />· 가격은 왼쪽 숫자를 눌러 고쳐요.<br />· 대표 이미지는 자동이에요. 바꾸고 싶을 때만 대표 이미지를 눌러요.</p>
          <b>자동으로 되는 것</b><p>· 가수·구분은 상품마다 정해져 있어요(가수마다 일반·레어 상품이 하나씩). 상품 이름은 따로 없고 앱에는 '일반 랜덤'·'레어 랜덤'으로 나와요.<br />· 구성은 이 가수의 ${rare ? "특전" : "일반"} 행사 전부예요. 입고로 행사가 늘면 저절로 들어가요.<br />· 카드를 고치려면 행사 옆 <b>카드 관리 ›</b>로 가요.</p></div>`;
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <div><button type="button" class="text-btn" data-bundle-back>← 상품 목록</button></div>
      <div class="actions">
        <button class="save" id="save" type="button">저장하기</button>
      </div>
    </div>
    <div class="be-bar">
      <select data-bundle-field="status" class="be-status ${product.status}">${SALE_OPTIONS.map(([id, label]) => `<option value="${id}" ${id === product.status ? "selected" : ""}>${label}</option>`).join("")}</select>
      <button type="button" class="be-toggle ${product.home ? "on" : ""}" data-bundle-home>${product.home ? "앱에 노출" : "숨김"}</button>
      <span class="be-fixed"><b>${escapeAttr(artist?.profileName || artist?.name || artistName(product.artistId))}</b><span class="line-badge ${rare ? "rare" : ""}">${rare ? "레어(특전)" : "일반"}</span></span>
    </div>
    <div class="be-wrap">
      <div class="be-phone">
        <div class="be-hero">
          ${rare ? `<span class="be-band">${product.tier === "special" ? "SPECIAL" : "RARE"}</span>` : `<span class="be-band normal">NORMAL</span>`}
          ${bundlePreviewImage(product)}
          <button type="button" class="be-link" data-bundle-sheet="image">${rare ? (product.heroBacks.length ? "대표 이미지 · 직접 고름" : "대표 이미지 · 자동") : "선반 이미지"} ›</button>
        </div>
        <p class="be-artist-name">${escapeAttr(artist?.profileName || artist?.name || artistName(product.artistId))}</p>
        <p class="be-title">${rare ? "레어 랜덤" : "일반 랜덤"}</p>
        <label class="be-ed price"><input data-bundle-field="price" type="number" min="0" step="100" style="width:${String(Number(product.price || 0)).length + 1.5}ch" value="${Number(product.price || 0)}" /><span>TP</span><i>✎</i></label>
        ${rare ? `<p class="be-low">재고가 <label class="be-ed mini"><input data-bundle-field="lowStock" type="number" min="1" value="${Number(product.lowStock) || ""}" placeholder="${Number(displaySetting().lowStock) || 5}" /></label>장 이하면 '${escapeAttr(displaySetting().lowStockLabel)}' 표시</p>` : ""}
        <div class="be-comp-head"><b>구성</b><small>${included.length}개 행사 · ${included.reduce((n, item) => n + item.cards.length, 0)}종 · 재고 ${bundleStock(product)}장</small><span class="be-auto">자동</span></div>
        <button type="button" class="be-link be-draw-link" data-bundle-sheet="draw">뽑기 확률 · ${Data.drawRuleOwn(product.id) ? "이 상품만 따로" : "기본 규칙"} ›</button>
        ${mixed ? `<p class="hint warn">상품 구분(${escapeAttr(tierLabelOf(product.tier))})과 다른 구분의 행사가 섞여 있어요.</p>` : ""}
        ${groups || `<p class="be-empty block">아직 이 가수의 ${rare ? "특전" : "일반"} 행사가 없어요. 입고하면 자동으로 들어와요.</p>`}
      </div>
      <div class="be-sheet ${bundleSheet ? "open" : ""}">
        ${bundleSheet ? `<button type="button" class="be-close" data-bundle-sheet="">닫기 ✕</button>` : ""}
        ${sheet}
      </div>
    </div>`;
}

function render() {
  trashPurgeOld();
  frGuardScreen();
  assignCardCodes(packs, categories);
  paintHeader();
  paintNav();
  renderSidebar();
  if (screen === "dash") renderDash();
  else if (screen === "banner") renderDisplay();
  else if (screen === "orders") renderOrders();
  else if (screen === "category") renderCategory();
  else if (screen === "cards") renderCards();
  else if (screen === "bundles") renderBundles();
  else if (screen === "intake") renderIntake();
  else if (screen === "popular") renderPopularScreen();
  else if (screen === "trash") renderTrash();
  else if (screen === "draw-rule") renderDrawRule();
  else if (screen === "app-display") renderAppDisplay();
  else if (screen === "policy") renderPolicy();
  else if (screen === "notice") renderNotice();
  else if (frOwns(screen)) frRender();
  else renderMain();
  paintSaveState();
}

function toast(message) {
  const node = document.createElement("p");
  node.className = "toast";
  node.textContent = message;
  document.body.append(node);
  setTimeout(() => node.remove(), 2200);
}

document.body.addEventListener("input", (event) => {
  if (event.target.id === "bundle-q") {
    bundleQuery = event.target.value;
    renderBundles();
    const input = document.getElementById("bundle-q");
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    return;
  }
  if (event.target.id === "card-home-q") {
    cardHomeQuery = event.target.value;
    applyCardHomeQuery();
    return;
  }
  if (event.target.id === "query") {
    query = event.target.value;
    renderSidebar();
    return;
  }
  if (event.target.id === "order-query") {
    // 목록 위 검색. 다시 그린 뒤 입력칸에 포커스를 돌려놓는다.
    query = event.target.value;
    clearOrderSelection();
    renderOrders();
    const input = document.getElementById("order-query");
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    return;
  }
  if (event.target.id === "pack-query") {
    query = event.target.value;
    paintPackRows();
  }
});

document.addEventListener("contextmenu", (event) => {
  if (!event.target.closest("input, textarea")) event.preventDefault();
});
document.addEventListener("dragstart", (event) => {
  if (event.target.closest("img, video")) event.preventDefault();
});

// 메뉴 이름 → 화면. 클릭·URL ?menu=·미리보기 postMessage가 같은 표를 쓴다.
// 배송(ship)·송장(track)은 주문 화면의 필터고, 팩(pack)은 카드 화면의 목록 보기다.
function menuScreen(name) {
  if (name === "album") return "category";
  if (name === "pack") return "cards";
  if (name === "ship" || name === "track") return "orders";
  return name;
}

function menuFilter(name) {
  return name === "ship" ? "outbound" : name === "track" ? "shipped" : "";
}

function openMenu(name) {
  screen = menuScreen(name);
  if (screen === "cards") cardView = "home";
  if (screen === "orders") orderFilter = menuFilter(name) || "all";
}

document.body.addEventListener("click", (event) => {
  // 카드 관리 첫 화면
  // 가수별 재고 줄 → 그 가수 페이지
  const artistPage = event.target.closest("[data-card-artist-page]");
  if (artistPage) {
    cardView = "artist";
    cardArtistId = artistPage.dataset.cardArtistPage;
    newEventOpen = false;
    newEventPick = false;
    render();
    window.scrollTo(0, 0);
    return;
  }
  // 가수 페이지의 '+ 이 가수에 새 행사': 가수는 이미 정해져 있다.
  const newFor = event.target.closest("[data-card-new-event-for]");
  if (newFor) {
    cardView = "list";
    cardArtistId = newFor.dataset.cardNewEventFor;
    cardAlbum = "";
    cardEvent = "";
    newEventOpen = true;
    newEventPick = false;
    render();
    document.getElementById("new-event-ko")?.focus();
    return;
  }
  const openEvent = event.target.closest("[data-card-open-event]");
  if (openEvent) {
    const pack = packs.find((item) => item.id === openEvent.dataset.cardOpenEvent);
    if (!pack) return;
    cardView = "list";
    cardArtistId = pack.artistId;
    cardAlbum = pack.album;
    cardEvent = pack.eventName || "";
    cardHomeOpen.add(pack.artistId);
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (event.target.closest("[data-card-home]")) {
    cardView = "home";
    newEventOpen = false;
    newEventPick = false;
    render();
    return;
  }
  if (event.target.closest("[data-new-event-toggle]")) {
    newEventOpen = !newEventOpen;
    render();
    document.getElementById("new-event-ko")?.focus();
    return;
  }
  if (event.target.closest("[data-card-new-event]")) {
    cardView = "list";
    newEventOpen = true;
    newEventPick = true;
    cardArtistId = "";
    cardAlbum = "";
    cardEvent = "";
    render();
    document.getElementById("card-artist")?.focus();
    return;
  }
  // 판매 상품 → 그 행사의 카드 관리로
  const gotoEvent = event.target.closest("[data-goto-event]");
  if (gotoEvent) {
    event.preventDefault();
    const pack = packs.find((item) => item.id === gotoEvent.dataset.gotoEvent);
    if (!pack) return;
    screen = "cards";
    cardView = "list";
    cardArtistId = pack.artistId;
    cardAlbum = pack.album;
    cardEvent = pack.eventName || "";
    render();
    window.scrollTo(0, 0);
    return;
  }
  // 판매 상품
  const sheetButton = event.target.closest("[data-bundle-sheet]");
  if (sheetButton) {
    bundleSheet = bundleSheet === sheetButton.dataset.bundleSheet ? "" : sheetButton.dataset.bundleSheet;
    render();
    return;
  }
  const removePack = event.target.closest("[data-bundle-remove-pack]");
  if (removePack) {
    const product = products.find((entry) => entry.id === bundleId);
    if (product) product.packIds = product.packIds.filter((id) => id !== removePack.dataset.bundleRemovePack);
    render();
    return;
  }
  const tierButton = event.target.closest("[data-bundle-tier]");
  if (tierButton) {
    const product = products.find((entry) => entry.id === bundleId);
    if (product) product.tier = tierButton.dataset.bundleTier;
    render();
    return;
  }
  if (event.target.closest("[data-bundle-home]")) {
    const product = products.find((entry) => entry.id === bundleId);
    if (product) product.home = !product.home;
    render();
    return;
  }
  const openBundle = event.target.closest("[data-open-bundle]");
  if (openBundle) {
    screen = "bundles";
    bundleId = openBundle.dataset.openBundle;
    bundleSheet = "";
    render();
    return;
  }
  if (event.target.closest("[data-bundle-back]")) {
    bundleId = "";
    render();
    return;
  }
  if (event.target.closest("[data-new-bundle]")) {
    const artistId = categories[0]?.id || "";
    const product = { id: `product-${Date.now().toString(36)}`, artistId, tier: "normal", displayName: "", price: 8000, status: "draft", home: false, sort: products.length, packIds: [], shelfCovers: [], heroBacks: [], lowStock: null, created: new Date().toISOString().slice(0, 10) };
    products.push(product);
    bundleId = product.id;
    toast("새 상품을 만들었어요. 행사를 골라 묶고 판매 상태를 바꿔 주세요.");
    render();
    return;
  }
  const bundleDelete = event.target.closest("[data-bundle-delete]");
  if (bundleDelete) {
    const product = products.find((entry) => entry.id === bundleDelete.dataset.bundleDelete);
    if (product) product.deletedAt = new Date().toISOString();
    bundleId = "";
    toast("상품을 지웠어요. 행사와 카드는 그대로 남아요.");
    render();
    return;
  }
  const menu = event.target.closest("[data-menu]");
  if (menu) {
    const asked = menu.dataset.menu;
    screen = menuScreen(asked);
    if (screen === "bundles") bundleId = "";
    if (screen === "app-display") appDisplayDraft = null;
    if (screen === "cards") cardView = "home";
    if (screen === "orders") {
      orderView = "ship";
      orderFilter = menu.dataset.filter || menuFilter(asked) || "all";
      // 메뉴·대시보드로 들어오면 이전 조회 조건을 지워 대시보드 숫자와 목록 건수를 맞춘다.
      regionFilter = "all";
      countryFilter = "";
      dateFrom = "";
      dateTo = "";
      shipPanel = false;
      uploadPreview = null;
      selectedOrderIds = new Set();
    }
    query = "";
    const input = document.getElementById("query");
    if (input) input.value = "";
    render();
    return;
  }
  const statusButton = event.target.closest("[data-status-filter]");
  if (statusButton) {
    statusFilter = statusButton.dataset.statusFilter;
    render();
    return;
  }
  const lineButton = event.target.closest("[data-line-filter]");
  if (lineButton) {
    lineFilter = lineButton.dataset.lineFilter;
    render();
    return;
  }
  const kindButton = event.target.closest("[data-kind-filter]");
  if (kindButton) {
    kindFilter = kindButton.dataset.kindFilter;
    render();
    return;
  }
  const packTabButton = event.target.closest("[data-pack-tab]");
  if (packTabButton) {
    packTab = packTabButton.dataset.packTab;
    packView = "detail";
    render();
    return;
  }
  const openPack = event.target.closest("[data-open-pack]");
  if (openPack && !event.target.closest("button, a, input, select")) {
    currentId = openPack.dataset.openPack;
    packView = "detail";
    packTab = "info";
    render();
    return;
  }
  if (event.target.id === "add-pack") {
    draft = blankPack();
    packView = "create";
    render();
    return;
  }
  if (event.target.id === "back-list") {
    packView = "list";
    draft = null;
    render();
    return;
  }
  if (event.target.id === "open-trash") {
    packView = "trash";
    draft = null;
    render();
    return;
  }
  const trashPack = event.target.closest("[data-trash-pack]");
  if (trashPack) {
    const item = packs.find((pack) => pack.id === trashPack.dataset.trashPack);
    if (!item || item.deletedAt) return;
    item.deletedAt = new Date().toISOString().slice(0, 10);
    item.home = false;
    if (currentId === item.id) packView = "list";
    saveRegister();
    toast("삭제목록으로 옮겼다");
    render();
    return;
  }
  if (event.target.id === "erase-selected") {
    erasePacks([...selectedTrashIds]);
    return;
  }
  const erasePack = event.target.closest("[data-erase-pack]");
  if (erasePack) {
    erasePacks([erasePack.dataset.erasePack]);
    return;
  }
  if (event.target.id === "save-new") {
    if (!draft) return;
    draft.saved = true;
    if (!packs.some((pack) => pack.id === draft.id)) packs.push(draft);
    currentId = draft.id;
    render();
    return;
  }
  if (event.target.id === "go-cards") {
    currentId = draft?.id || currentId;
    packView = "detail";
    packTab = "cards";
    draft = null;
    render();
    return;
  }
  if (event.target.id === "open-event") {
    openEventPack();
    return;
  }
  if (event.target.id === "rename-event") {
    renameEventPack();
    return;
  }
  const pickEvent = event.target.closest("[data-pick-event]");
  if (pickEvent) {
    cardEvent = pickEvent.dataset.pickEvent || "";
    render();
    return;
  }
  if (event.target.id === "add-card") {
    const item = packs.find((pack) => pack.id === currentId);
    if (!item) return;
    item.cards.push({
      no: String(item.cards.length + 1).padStart(2, "0"),
      member: "",
      front: "",
      back: "",
      version: "unset",
      rarity: "NORMAL",
      stock: "",
      weight: 1,
    });
    packTab = "cards";
    if (screen === "cards") {
      // 새 카드는 앞·뒷면을 올려야 하므로 바로 상세 편집을 연다.
      cardKey = `${item.id}:${item.cards.length - 1}`;
      cardView = "edit";
      toast("새 카드를 만들었어요. 앞·뒷면 사진을 올려 주세요.");
    }
    render();
    return;
  }
  const editCard = event.target.closest("[data-edit-card]");
  if (editCard) {
    cardKey = editCard.dataset.editCard;
    currentId = cardKey.split(":")[0];
    cardView = "edit";
    render();
    return;
  }
  const removeCard = event.target.closest("[data-remove-card]");
  if (removeCard) {
    const item = packs.find((pack) => pack.id === currentId);
    const cardIndex = Number(removeCard.dataset.removeCard);
    const gone = item?.cards.splice(cardIndex, 1)[0];
    if (gone) trashAdd("card", `${productTitle(item)} · ${gone.code || gone.member || "카드"}`, { packId: item.id, index: cardIndex, card: gone });
    render();
    return;
  }
  const orderFilterButton = event.target.closest("[data-order-filter]");
  if (orderFilterButton) {
    orderFilter = orderFilterButton.dataset.orderFilter;
    clearOrderSelection();
    render();
    return;
  }
  const orderViewButton = event.target.closest("[data-order-view]");
  if (orderViewButton) {
    orderView = orderViewButton.dataset.orderView;
    orderFilter = "all";
    clearOrderSelection();
    render();
    return;
  }
  if (event.target.id === "clear-pick") {
    selectedOrderIds = new Set();
    shipPanel = false;
    render();
    return;
  }
  if (event.target.id === "close-ship-panel") {
    shipPanel = false;
    render();
    return;
  }
  if (event.target.id === "order-reset") {
    regionFilter = "all";
    countryFilter = "";
    dateFrom = "";
    dateTo = "";
    query = "";
    clearOrderSelection();
    render();
    return;
  }
  const openCards = event.target.closest("[data-open-cards]");
  if (openCards) {
    currentId = openCards.dataset.openCards;
    const item = packs.find((pack) => pack.id === currentId);
    cardKey = item?.cards.length ? `${item.id}:0` : "";
    cardView = "edit";
    render();
    return;
  }
  if (event.target.id === "back-card-list") {
    cardView = "list";
    render();
    return;
  }
  const cardButton = event.target.closest("[data-card-key]");
  if (cardButton) {
    cardKey = cardButton.dataset.cardKey;
    render();
    return;
  }
  const noticeButton = event.target.closest("[data-notice]");
  if (noticeButton) {
    noticeId = noticeButton.dataset.notice;
    render();
    return;
  }
  if (event.target.id === "notice-save") {
    saveNotices();
    paintNoticeDirty(false);
    toast("공지를 저장했어요");
    return;
  }
  if (event.target.id === "add-notice") {
    const item = { id: crypto.randomUUID(), scope: "포토카드", category: "포토카드", title: "", body: "", en: "", start: "", end: "", pin: false, popup: false, packId: "" };
    notices.unshift(item);
    noticeId = item.id;
    saveNotices();
    render();
    return;
  }
  if (event.target.id === "delete-notice") {
    notices = notices.filter((item) => item.id !== noticeId);
    noticeId = notices[0]?.id || "";
    saveNotices();
    render();
    return;
  }
  if (event.target.id === "add-zone") {
    policy.zones.push(blankZone());
    render();
    return;
  }
  const removeZone = event.target.closest("[data-zone-remove]");
  if (removeZone) {
    policy.zones.splice(Number(removeZone.dataset.zoneRemove), 1);
    render();
    return;
  }
  if (event.target.id === "save-policy") {
    savePolicy();
    toast("배송 정책을 저장했어요");
    return;
  }
  if (event.target.id === "save-rates") {
    saveRatesConfig();
    toast("시세 설정을 저장했어요");
    return;
  }
  if (event.target.closest("[data-pick-print]")) {
    const order = orders.find((item) => item.id === orderId);
    if (order) printPickList(order);
    return;
  }
  if (event.target.closest("[data-order-fee-set]")) {
    const order = orders.find((item) => item.id === orderId);
    const tp = Math.round(Number(document.getElementById("order-fee-tp")?.value || 0));
    if (!order || !(tp > 0)) { toast("택배비(TP)를 적어 주세요"); return; }
    order.feeTp = tp;
    order.feeStatus = "due";
    order.feeText = `${tp.toLocaleString("ko-KR")}원`;
    saveOrders();
    toast("택배비를 정했어요. 고객이 앱에서 결제하면 배송 준비를 시작할 수 있어요");
    render();
    return;
  }
  if (event.target.closest("[data-order-fee-reset]")) {
    const order = orders.find((item) => item.id === orderId);
    if (order && order.feeStatus === "due") { order.feeStatus = "quote"; saveOrders(); render(); }
    return;
  }
  const problem = event.target.closest("[data-order-problem]");
  if (problem) {
    const order = orders.find((item) => item.id === orderId);
    if (order) order.problem = problem.dataset.orderProblem === "1";
    saveOrders();
    toast(problem.dataset.orderProblem === "1" ? "배송 보류했어요. 준비·발송이 막혀요" : "보류를 풀었어요");
    render();
    return;
  }
  const orderButton = event.target.closest("[data-order]");
  if (orderButton && screen === "orders" && !event.target.closest("input, button, a, label")) {
    orderId = orderButton.dataset.order;
    render();
    return;
  }
  if (event.target.id === "excel-selected") {
    downloadOrdersExcel(pickedOrders());
    return;
  }
  if (event.target.id === "excel-visible") {
    downloadOrdersExcel(visibleShipOrders());
    return;
  }
  if (event.target.id === "pick-all") {
    const visible = visibleShipOrders();
    const allOn = visible.length > 0 && visible.every((order) => selectedOrderIds.has(order.id));
    visible.forEach((order) => {
      if (allOn) selectedOrderIds.delete(order.id);
      else selectedOrderIds.add(order.id);
    });
    render();
    return;
  }
  if (event.target.id === "bulk-prepare") {
    const ready = pickedOrders().filter((order) => order.status === "shipping_requested" && !isHeld(order));
    ready.forEach((order) => {
      order.status = "preparing";
    });
    saveOrders();
    toast(ready.length ? `${ready.length}건을 배송 준비로 바꿨어요` : "신규 요청 상태인 주문만 배송 준비로 바꿔요");
    render();
    return;
  }
  if (event.target.id === "open-ship-panel") {
    shipPanel = true;
    render();
    return;
  }
  if (event.target.id === "tracking-download") {
    const { list, fromPick } = trackingTargets();
    if (!list.length) {
      toast(fromPick ? "체크한 주문 중 발송할 수 있는 주문이 없어요" : "송장을 넣을 주문이 없어요");
      return;
    }
    downloadText("photocard-tracking.csv", "text/csv", trackingCsv(list));
    return;
  }
  if (event.target.id === "apply-ship") {
    captureBulkDraft();
    if (!bulkCarrier) {
      toast("배송회사를 고른 뒤에 발송처리해요");
      return;
    }
    if (bulkCarrier === "기타" && !bulkCarrierName.trim()) {
      toast("기타를 골랐으면 배송회사명을 적어요");
      return;
    }
    const picked = pickedOrders().filter((order) => order.status === "preparing" && !isHeld(order));
    const missing = picked.filter((order) => !(bulkTracks[order.id] || "").trim());
    if (!picked.length || missing.length) {
      toast(picked.length ? "송장번호가 비어 있는 주문이 있어요" : "배송 준비 상태인 주문을 골라요");
      return;
    }
    picked.forEach((order) => {
      order.carrier = bulkCarrier;
      order.carrierName = bulkCarrier === "기타" ? bulkCarrierName.trim() : "";
      order.tracking = bulkTracks[order.id].trim();
      if (String(bulkCosts[order.id] ?? "").trim() !== "") order.shipCost = Math.max(0, Math.floor(Number(bulkCosts[order.id]) || 0));
      order.handDelivered = false;
      order.status = "shipped";
      order.shippedOn = new Date().toISOString().slice(0, 10);
    });
    saveOrders();
    shipPanel = false;
    picked.forEach((order) => selectedOrderIds.delete(order.id));
    toast(`${picked.length}건을 발송처리했어요`);
    render();
    return;
  }
  if (event.target.id === "apply-upload") {
    const { inside, outside } = uploadGroups();
    const rows = uploadIncludeOutside ? [...inside, ...outside] : inside;
    const { applied, skipped } = applyTrackingRows(rows);
    uploadPreview = null;
    uploadIncludeOutside = false;
    toast(skipped.length
      ? `${applied}건을 발송처리했어요. ${skipped.length}건은 검토 뒤 상태가 바뀌어 뺐어요 (${skipped.map((row) => `${row.id} ${row.reason}`).join(", ")})`
      : `${applied}건을 발송처리했어요`);
    render();
    return;
  }
  if (event.target.id === "close-upload") {
    uploadPreview = null;
    uploadIncludeOutside = false;
    render();
    return;
  }
  const exception = event.target.closest("[data-order-exception]");
  if (exception) {
    const order = orders.find((item) => item.id === orderId);
    if (order) order.exception = exception.dataset.orderException;
    saveOrders();
    render();
    return;
  }
  if (event.target.dataset.orderStatus) {
    const order = orders.find((item) => item.id === orderId);
    const next = event.target.dataset.orderStatus;
    if (order && isHeld(order) && next !== "delivered") {
      toast("배송 보류 중이에요. 보류를 풀고 처리해요");
      return;
    }
    if (order && next === "shipped") {
      const tracking = document.getElementById("tracking-input")?.value.trim() || "";
      const carrier = document.getElementById("carrier-input")?.value || "";
      const carrierName = document.getElementById("carrier-name")?.value.trim() || "";
      const hand = Boolean(document.getElementById("hand-input")?.checked);
      const cost = document.getElementById("shipcost-input")?.value.trim() || "";
      if (!hand && (!carrier || (carrier === "기타" && !carrierName) || !tracking)) {
        toast("배송회사와 송장번호를 적은 뒤에 발송처리해요");
        return;
      }
      // 직접 전달(2026-12-10 사용자: 현지 방문 때 들고 갈 수도 있다) — 송장 없이, 택배비 0원.
      order.handDelivered = hand;
      order.carrier = hand ? "직접 전달" : carrier;
      order.carrierName = hand ? "" : carrierName;
      order.tracking = hand ? "" : tracking;
      if (hand) order.shipCost = 0;
      else if (cost !== "") order.shipCost = Math.max(0, Math.floor(Number(cost) || 0));
      order.shippedOn = new Date().toISOString().slice(0, 10);
    }
    if (order) order.status = next;
    saveOrders();
    render();
    return;
  }
  const move = event.target.closest("[data-move]");
  if (move) {
    const id = move.dataset.target || currentId;
    const item = packs.find((pack) => pack.id === id);
    const pool = item.home ? activePacks().filter((pack) => pack.home) : activePacks();
    moveItem(pool, id, Number(move.dataset.dir));
    render();
    return;
  }
  const bannerMove = event.target.closest("[data-banner-move]");
  if (bannerMove) {
    const banner = banners.find((item) => item.id === bannerMove.dataset.bannerMove);
    const same = banners.filter((item) => (item.place === "mid") === (banner?.place === "mid"));
    moveItem(same, bannerMove.dataset.bannerMove, Number(bannerMove.dataset.dir));
    render();
    return;
  }
  if (event.target.dataset.bannerDelete) {
    banners = banners.filter((banner) => banner.id !== event.target.dataset.bannerDelete);
    render();
    return;
  }
  if (event.target.id === "add-banner" || event.target.id === "add-mid-banner") {
    banners.push({
      id: crypto.randomUUID(),
      image: "",
      line1: "",
      line2: "",
      packId: packs[0].id,
      on: false,
      sort: banners.length,
      link: "product",
      place: event.target.id === "add-mid-banner" ? "mid" : "top",
      start: "",
      end: "",
    });
    render();
    return;
  }
  if (event.target.id === "add-category") {
    const item = { id: crypto.randomUUID(), name: "", nameKo: "", nameEn: "", aliases: "", profileName: "", profileImage: "", kind: "group", members: [""], albums: [], groupId: "" };
    categories.push(item);
    categoryId = item.id;
    render();
    return;
  }
  if (event.target.id === "add-member") {
    const category = categoryById(categoryId);
    if (!category) return;
    category.members.push("");
    render();
    return;
  }
  if (event.target.id === "add-album") {
    const category = categoryById(categoryId);
    if (!category) return;
    category.albums.push({ name: "", cover: "" });
    render();
    return;
  }
  if (event.target.dataset.memberRemove != null) {
    const category = categoryById(categoryId);
    if (!category) return;
    const index = Number(event.target.dataset.memberRemove);
    const name = String(category.members[index] || "").trim();
    const used = packs.some((pack) => pack.artistId === category.id && pack.cards.some((card) => card.member === name));
    if (name && used) {
      toast("이 멤버를 쓰는 카드가 있어요");
      return;
    }
    category.members.splice(index, 1);
    if (!category.members.length) category.members.push("");
    render();
    return;
  }
  if (event.target.dataset.albumRemove != null) {
    const category = categoryById(categoryId);
    if (!category) return;
    const index = Number(event.target.dataset.albumRemove);
    const name = category.albums[index]?.name || "";
    if (name && packs.some((pack) => pack.artistId === category.id && pack.album === name)) {
      toast("이 앨범의 행사를 삭제한 뒤에 다시 와 주세요.");
      return;
    }
    category.albums.splice(index, 1);
    render();
    return;
  }
  if (event.target.id === "delete-category") {
    const category = categoryById(categoryId);
    if (!category) return;
    if (packs.some((pack) => pack.artistId === category.id)) {
      toast("하위 상품을 삭제한 뒤에 다시 와 주세요.");
      return;
    }
    if (listedNames(category.albums).length) {
      toast("앨범을 삭제한 뒤에 다시 와 주세요.");
      return;
    }
    trashAdd("category", category.name || category.ko || category.id, category);
    categories = categories.filter((item) => item.id !== category.id);
    categoryId = categories[0]?.id || "";
    render();
    return;
  }
  const categoryButton = event.target.closest("[data-category]");
  if (categoryButton) {
    categoryId = categoryButton.dataset.category;
    render();
    return;
  }
  if (event.target.id === "save") {
    saveRegister();
    paintSaveState();
    toast("저장했어요.");
  }
  if (event.target.id === "reset") {
    Data.remove("catalog");
    const fresh = prepare(load());
    packs = fresh.packs;
    products = fresh.products;
    banners = fresh.banners;
    artistEmblems = fresh.artistEmblems || {};
    categories = fresh.categories;
    categoryId = categories[0]?.id || "";
    currentId = packs[0].id;
    screen = "cards";
    packView = "list";
    draft = null;
    savedSnapshot = catalogSnapshot();
    render();
  }
  if (event.target.id === "clear-profile") {
    const category = categoryById(categoryId);
    if (category) {
      category.profileImage = "";
      delete artistEmblems[category.id];
    }
    render();
    return;
  }
  if (event.target.id === "clear-cover") {
    const item = activePack();
    if (!item) return;
    item.cover = "";
    render();
  }
});

function readCover(file, max = 640) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("cover"));
    };
    image.src = url;
  });
}

document.body.addEventListener("change", (event) => {
  const target = event.target;
  // 행사 이름은 칸을 벗어나면 바로 바뀐다(다른 칸과 같다).
  if (target.id === "card-event-ko" || target.id === "card-event-en") {
    renameEventPack();
    return;
  }
  if (target.dataset.bundleField || target.dataset.bundlePack) {
    const product = products.find((entry) => entry.id === bundleId);
    if (!product) return;
    if (target.dataset.bundlePack) {
      const id = target.dataset.bundlePack;
      product.packIds = target.checked ? [...new Set([...product.packIds, id])] : product.packIds.filter((entry) => entry !== id);
    } else {
      const field = target.dataset.bundleField;
      if (field === "price" || field === "lowStock") product[field] = Number(target.value) || (field === "lowStock" ? null : 0);
      else if (field === "home") product.home = target.value === "1";
      else product[field] = target.value;
      if (field === "artistId") product.packIds = [];
    }
    render();
    return;
  }
  if (target.dataset.pickOrder) {
    if (target.checked) selectedOrderIds.add(target.dataset.pickOrder);
    else selectedOrderIds.delete(target.dataset.pickOrder);
    render();
    return;
  }
  if (target.id === "trash-all") {
    trashedPacks().forEach((item) => {
      if (target.checked) selectedTrashIds.add(item.id);
      else selectedTrashIds.delete(item.id);
    });
    render();
    return;
  }
  if (target.dataset.trashCheck) {
    if (target.checked) selectedTrashIds.add(target.dataset.trashCheck);
    else selectedTrashIds.delete(target.dataset.trashCheck);
    render();
    return;
  }
  if (target.id === "carrier-input") {
    document.querySelector(".carrier-name")?.classList.toggle("is-hidden", target.value !== "기타");
    return;
  }
  if (target.id === "bulk-carrier") {
    captureBulkDraft();
    render();
    return;
  }
  if (target.id === "upload-include-outside") {
    uploadIncludeOutside = target.checked;
    render();
    return;
  }
  if (target.id === "region-filter") {
    regionFilter = target.value;
    clearOrderSelection();
    render();
    return;
  }
  if (target.id === "country-filter") {
    countryFilter = target.value;
    clearOrderSelection();
    render();
    return;
  }
  if (target.id === "date-from" || target.id === "date-to") {
    if (target.id === "date-from") dateFrom = target.value;
    else dateTo = target.value;
    clearOrderSelection();
    render();
    return;
  }
  if (target.id === "tracking-upload" && target.files?.[0]) {
    const file = target.files[0];
    target.value = "";
    if (/\.(xlsx?|xlsm)$/i.test(file.name)) {
      toast("엑셀 파일은 읽을 수 없어요. 엑셀에서 'CSV UTF-8'로 저장해서 올려 주세요.");
      return;
    }
    file.text().then((text) => {
      if (text.includes("\u0000") || text.startsWith("PK")) {
        toast("읽을 수 없는 파일이에요. 송장 양식(CSV)에 채워서 올려 주세요.");
        return;
      }
      const rows = parseTrackingText(text);
      if (!rows.length) {
        toast("파일에 송장 줄이 없어요. 송장 양식을 받아 채워 주세요.");
        return;
      }
      uploadPreview = reviewTracking(rows);
      uploadIncludeOutside = false;
      shipPanel = false;
      render();
    });
    return;
  }
  if (target.id === "pack-sort") {
    packSort = target.value;
    render();
    return;
  }
  const item = activePack();
  if (target.id === "category-profile" && target.files[0]) {
    const category = categoryById(categoryId);
    if (!category) return;
    readCover(target.files[0], 480).then((image) => {
      category.profileImage = image;
      artistEmblems[category.id] = image;
      render();
    });
    return;
  }
  if (target.id === "card-artist") {
    if (!target.value) return;
    cardArtistId = target.value;
    cardAlbum = "";
    cardEvent = "";
    render();
    if (newEventOpen) document.getElementById("new-event-ko")?.focus();
    return;
  }
  if (target.id === "card-album") {
    cardAlbum = target.value;
    cardEvent = "";
    render();
    return;
  }
  if (target.dataset.albumFile && target.files[0]) {
    const category = categoryById(categoryId);
    const album = category?.albums[Number(target.dataset.albumFile)];
    if (!album) return;
    readCover(target.files[0]).then((cover) => {
      album.cover = cover;
      packs.forEach((pack) => {
        if (pack.artistId === category.id && pack.album === album.name) pack.cover = cover;
      });
      render();
    });
    return;
  }
  if (target.id === "cover-file" && target.files[0]) {
    const pack = activePack();
    if (!pack) return;
    readCover(target.files[0]).then((cover) => {
      pack.cover = cover;
      render();
    });
    return;
  }
  if (target.dataset.bannerFile && target.files[0]) {
    const banner = banners.find((entry) => entry.id === target.dataset.bannerFile);
    readCover(target.files[0], 1200).then((image) => {
      banner.image = image;
      render();
    });
    return;
  }
  if (target.dataset.bannerLine1 || target.dataset.bannerLine2) {
    const id = target.dataset.bannerLine1 || target.dataset.bannerLine2;
    const banner = banners.find((entry) => entry.id === id);
    if (target.dataset.bannerLine1) banner.line1 = target.value;
    else banner.line2 = target.value;
    render();
    return;
  }
  if (target.dataset.bannerPack) {
    banners.find((entry) => entry.id === target.dataset.bannerPack).packId = target.value;
    render();
    return;
  }
  if (target.dataset.bannerOn) {
    banners.find((entry) => entry.id === target.dataset.bannerOn).on = target.checked;
    render();
    return;
  }
  if (target.dataset.bannerLink || target.dataset.bannerPlace || target.dataset.bannerStart || target.dataset.bannerEnd) {
    const id = target.dataset.bannerLink || target.dataset.bannerPlace || target.dataset.bannerStart || target.dataset.bannerEnd;
    const banner = banners.find((entry) => entry.id === id);
    if (target.dataset.bannerLink) banner.link = target.value;
    if (target.dataset.bannerPlace) banner.place = target.value;
    if (target.dataset.bannerStart) banner.start = target.value;
    if (target.dataset.bannerEnd) banner.end = target.value;
    render();
    return;
  }
  if (target.dataset.cardMove) {
    const from = packs.find((pack) => pack.id === currentId);
    const index = Number(target.dataset.cardMove);
    const dest = packs.find((pack) => pack.id === target.value);
    const moving = from?.cards[index];
    if (from && dest && moving && from.id !== dest.id) {
      from.cards.splice(index, 1);
      dest.cards.push(moving);
      cardKey = `${dest.id}:${dest.cards.length - 1}`;
      currentId = dest.id;
    }
    render();
    return;
  }
  if (target.dataset.face && target.files?.[0]) {
    const pack = packs.find((entry) => entry.id === currentId);
    const card = pack?.cards[Number(target.dataset.faceIndex)];
    if (!card) return;
    readCover(target.files[0]).then((image) => {
      card[target.dataset.face] = image;
      render();
    });
    return;
  }
  if (target.id === "order-memo") {
    const order = orders.find((item) => item.id === orderId);
    if (order) {
      order.memo = target.value;
      saveOrders();
    }
    return;
  }
  if (target.id === "policy-max") policy.maxCards = Number(target.value) || policy.maxCards;
  if (target.id === "policy-weight") policy.cardWeight = target.value;
  if (target.id === "policy-keep") policy.keepDays = target.value;
  if (target.dataset.bandWeight != null) policy.packBands[Number(target.dataset.bandWeight)].weight = target.value;
  if (target.dataset.zoneTrack != null) policy.zones[Number(target.dataset.zoneTrack)].track = target.checked;
  if (target.dataset.zoneField) {
    policy.zones[Number(target.dataset.zone)][target.dataset.zoneField] = target.value;
    return;
  }
  if (target.dataset.noticeField || target.dataset.noticeFlag) {
    const notice = notices.find((item) => item.id === noticeId);
    if (!notice) return;
    if (target.dataset.noticeFlag) notice[target.dataset.noticeFlag] = target.checked;
    else notice[target.dataset.noticeField] = target.value;
    paintNoticeDirty(true);
    if (target.dataset.noticeField === "title" || target.dataset.noticeField === "category") renderSidebar();
    return;
  }
  if (target.dataset.albumKo != null || target.dataset.albumEn != null) {
    const category = categoryById(categoryId);
    const index = Number(target.dataset.albumKo != null ? target.dataset.albumKo : target.dataset.albumEn);
    const album = category?.albums[index];
    if (!album) return;
    if (target.dataset.albumKo != null) album.nameKo = target.value;
    else album.nameEn = target.value;
    render();
    return;
  }
  if (target.dataset.categoryField || target.dataset.memberName != null) {
    const category = categoryById(categoryId);
    if (!category) return;
    if (target.dataset.categoryField === "nameKo" || target.dataset.categoryField === "nameEn" || target.dataset.categoryField === "aliases") {
      category[target.dataset.categoryField] = target.value;
      category.profileName = localizedName(category.nameKo, category.nameEn, category.name);
      if (category.kind === "solo" && target.dataset.categoryField !== "aliases") {
        category.members = [category.profileName].filter(Boolean);
      }
      applyProfileName(category);
    }
    if (target.dataset.categoryField === "kind") {
      category.kind = target.value;
      const shown = localizedName(category.nameKo, category.nameEn, category.name);
      if (category.kind === "solo") category.members = [shown].filter(Boolean);
      else if (!category.members.length) category.members = [""];
      packs.forEach((pack) => {
        if (pack.artistId === category.id) pack.kind = category.kind;
      });
    }
    if (target.dataset.memberName != null) {
      renameCategoryValue(category, "members", Number(target.dataset.memberName), target.value, (before, after) => {
        packs.forEach((pack) => {
          if (pack.artistId !== category.id) return;
          pack.cards.forEach((card) => {
            if (card.member === before) card.member = after;
          });
        });
      });
    }
    render();
    return;
  }
  if (target.dataset.field) {
    if (!item) return;
    const field = target.dataset.field;
    if (field === "listed") setListed(item, target.value === "1");
    else if (field === "selling") setSale(item, target.value);
    else item[field] = field === "price" ? Number(target.value) : target.value;
    if (field === "tier") item.line = TIERS.find((tier) => tier.id === item.tier)?.line || "random";
    if (field === "artistId") {
      const category = categories.find((entry) => entry.id === item.artistId);
      if (category?.kind) item.kind = category.kind;
    }
    item.artistName = artistName(item.artistId);
    if (field === "artistId") {
      const albums = albumsOf(item.artistId);
      if (item.album && !albums.includes(item.album)) item.album = albums[0] || "";
      if (!item.album && albums[0]) item.album = albums[0];
      const allowed = new Set(membersOf(item.artistId));
      item.cards.forEach((card) => {
        if (!allowed.has(card.member)) card.member = "";
      });
    }
    render();
    return;
  }
  if (target.dataset.guide) {
    if (!item) return;
    item.guides = item.guides || {};
    item.guides[target.dataset.guide] = target.value;
    return;
  }
  if (target.dataset.fact) {
    if (!item) return;
    item.facts = item.facts || {};
    item.facts[target.dataset.fact] = target.value;
    return;
  }
  if (target.dataset.perk) {
    if (!item) return;
    item.perks = item.perks || ["", "", ""];
    item.perks[Number(target.dataset.perk)] = target.value;
    return;
  }
  if (target.dataset.sheetNote) {
    if (!item) return;
    item.sheetNotes = item.sheetNotes || ["", "", ""];
    item.sheetNotes[Number(target.dataset.sheetNote)] = target.value;
    return;
  }
  if (target.dataset.cardField) {
    if (!item) return;
    const card = item.cards[Number(target.dataset.card)];
    const field = target.dataset.cardField;
    card[field] = field === "weight" ? Math.min(1000, Math.max(1, Number(target.value) || 1)) : target.value;
    if (field === "stock") card.stock = target.value === "" ? "" : Math.max(0, Math.floor(Number(target.value) || 0));
    render();
  }
});

const stored = prepare(load());
packs = stored.packs;
products = stored.products;
banners = stored.banners;
artistEmblems = stored.artistEmblems || {};
categories = stored.categories;
packs.forEach((pack) => {
  pack.artistName = artistName(pack.artistId);
});
categoryId = categories[0]?.id || "";
orders = loadOrderStore();
// 옛 "발송대기(ready)" 단계는 준비중으로 합쳤다
if (orders.some((order) => order.status === "ready")) {
  orders.forEach((order) => { if (order.status === "ready") order.status = "preparing"; });
  saveOrders();
}
currentId = packs[0].id;

const adminMenus = ["dash", "intake", "category", "pack", "cards", "bundles", "popular", "draw-rule", "app-display", "banner", "orders", "ship", "track", "policy", "notice", "trash", ...FR_HQ_SCREENS, ...FR_MY_SCREENS];
const askedMenu = new URLSearchParams(location.search).get("menu");
if (adminMenus.includes(askedMenu)) openMenu(askedMenu);
window.addEventListener("message", (event) => {
  const asked = event.data && event.data.source === "photocard-preview" ? event.data.screen : "";
  if (!adminMenus.includes(asked) || menuScreen(asked) === screen) return;
  openMenu(asked);
  packView = "list";
  draft = null;
  query = "";
  render();
});

render();
savedSnapshot = catalogSnapshot();
paintSaveState();
// 칸을 고치거나 눌러서 값이 바뀌면(다시 그리지 않는 칸 포함) 저장 버튼 상태를 맞춘다.
["change", "click"].forEach((type) => document.addEventListener(type, () => setTimeout(paintSaveState)));

// 판매 상품 순서: ⠿를 잡고 끌어서 옮긴다(2026-12-09, ▲▼ 대신). 마우스·손가락 모두 포인터 이벤트로 받는다.
// 일반과 레어(특전)는 섞이지 않게 같은 묶음 안에서만 움직인다. 놓으면 그 묶음의 순서값을 새 줄 순서대로 다시 나눈다.
let bundleDrag = null;
document.addEventListener("pointerdown", (event) => {
  const grip = event.target.closest("[data-bundle-grip]");
  if (!grip || event.button !== 0) return;
  event.preventDefault();
  const row = grip.closest("tr");
  try { grip.setPointerCapture(event.pointerId); } catch (error) { /* 잡기 실패해도 문서 이벤트로 따라간다 */ }
  row.classList.add("is-dragging");
  document.body.classList.add("is-row-dragging");
  bundleDrag = { row, group: row.dataset.bundleGroup, moved: false };
});
document.addEventListener("pointermove", (event) => {
  if (!bundleDrag) return;
  const { row, group } = bundleDrag;
  const target = [...row.parentElement.querySelectorAll(`tr[data-bundle-group="${group}"]`)].find((other) => {
    if (other === row) return false;
    const box = other.getBoundingClientRect();
    return event.clientY >= box.top && event.clientY <= box.bottom;
  });
  if (!target) return;
  const box = target.getBoundingClientRect();
  if (event.clientY > box.top + box.height / 2) target.after(row); else target.before(row);
  bundleDrag.moved = true;
});
function endBundleDrag() {
  if (!bundleDrag) return;
  const { row, group, moved } = bundleDrag;
  bundleDrag = null;
  document.body.classList.remove("is-row-dragging");
  if (moved) {
    const order = [...row.parentElement.querySelectorAll(`tr[data-bundle-group="${group}"]`)].map((tr) => tr.dataset.bundleId);
    const list = activeBundles().filter((entry) => bundleGroupOf(entry) === group);
    const slots = list.map((entry) => entry.sort).sort((a, b) => a - b);
    order.forEach((id, i) => { const entry = list.find((item) => item.id === id); if (entry) entry.sort = slots[i]; });
  }
  render();
}
document.addEventListener("pointerup", endBundleDrag);
document.addEventListener("pointercancel", endBundleDrag);
// ⠿를 누른 건 줄 열기가 아니다.
window.addEventListener("click", (event) => {
  if (event.target.closest?.(".bundle-grip")) event.stopPropagation();
}, true);

// 보관 위치 저장(2026-12-10): 칸에서 나가면 P번호별로 저장한다.
document.addEventListener("change", (event) => {
  const input = event.target.closest?.("[data-loc-code]");
  if (!input || !input.dataset.locCode) return;
  const map = { ...(Data.get("locations") || {}) };
  const value = input.value.trim();
  if (value) map[input.dataset.locCode] = value;
  else delete map[input.dataset.locCode];
  Data.put("locations", map);
  toast(value ? `${input.dataset.locCode} 보관 위치를 ${value}(으)로 적었어요` : `${input.dataset.locCode} 보관 위치를 지웠어요`);
});

// 공지: 글자를 치는 동안에도 '저장 안 한 내용'으로 표시하고 값을 담아 둔다(저장 버튼이 바로 켜지게).
document.addEventListener("input", (event) => {
  const target = event.target;
  if (screen !== "notice" || !target.dataset?.noticeField) return;
  const notice = notices.find((item) => item.id === noticeId);
  if (!notice) return;
  notice[target.dataset.noticeField] = target.value;
  paintNoticeDirty(true);
});
