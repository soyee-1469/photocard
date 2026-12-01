/* 손님 앱과 관리자가 같이 쓰는 상수·헬퍼. 두 app.js보다 먼저 로드한다. */
const REGISTER_KEY = "photocard-register-v5";

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDate(value) {
  const [year, month, day] = String(value || "").split("-");
  if (!year || !month || !day) return "";
  return `${year}. ${month}. ${day}.`;
}

function localizedName(ko, en, fallback) {
  const korean = (document.documentElement.lang || "ko").toLowerCase().startsWith("ko");
  const first = korean ? ko : en;
  const second = korean ? en : ko;
  return String(first || second || fallback || "").trim();
}

function aliasTokens(value) {
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function eventTitle(item) {
  return localizedName(item?.eventNameKo, item?.eventNameEn, item?.eventName);
}

const ARTIST_I18N = {
  cortis: { ko: "코르티스", en: "CORTIS", aliases: "cortis, 코르티스" },
  seventeen: { ko: "세븐틴", en: "SEVENTEEN", aliases: "세븐틴, svt" },
  twice: { ko: "트와이스", en: "TWICE", aliases: "트와이스" },
  blackpink: { ko: "블랙핑크", en: "BLACKPINK", aliases: "블랙핑크" },
  bts: { ko: "방탄소년단", en: "BTS", aliases: "방탄, BTS" },
};

// 프로필 사진. 전용 사진이 없는 그룹은 대표 앨범 커버를 쓴다(전체 아티스트·프로필 레일·관리자 공통).
const PROFILE_PHOTOS = {
  blackpink: "/assets/profiles/blackpink.jpg",
  bts: "/assets/profiles/bts.jpg",
  cortis: "/assets/covers/CORTIS/01_CORTIS_GREENGREEN_cover.jpg",
  seventeen: "/assets/covers/SEVENTEEN/02_SEVENTEEN_HAPPY_BURSTDAY_cover.jpg",
  twice: "/assets/covers/TWICE/05_TWICE_THIS_IS_FOR_cover.jpg",
};

// ── 공지 기본값(2026-12-01) ──
// 손님 앱과 관리자가 같은 공지 저장소(photocard-notices-v1)를 쓴다. 예전 공지는 한 번 지우고 이 공지로 바꾼다.
const NOTICE_STORE_KEY = "photocard-notices-v1";
const NOTICE_RESET_FLAG = "photocard-notices-reset-2026-12-01";
const DEFAULT_NOTICES = [
  {
    id: "notice-open-2026-12-01",
    rev: 2, // 2: 일반/레어 한글 이름, '앨범' 표현 뺌
    scope: "포토카드",
    category: "포토카드",
    title: "토마톡 포토카드 오픈 안내",
    start: "2026-12-01",
    end: "",
    pin: true,
    popup: false,
    packId: "",
    en: "",
    body: [
      "안녕하세요, 토마톡 포토카드입니다.",
      "실물 아이돌 포토카드를 랜덤으로 뽑고, 모으고, 집으로 받아 볼 수 있는 토마톡 포토카드가 문을 열었어요.",
      "",
      "■ 지금 만날 수 있는 랜덤",
      "· 일반 랜덤 : CORTIS, SEVENTEEN, TWICE, BLACKPINK, BTS의 포토카드를 아티스트별로 모았어요.",
      "· 레어 랜덤 : 럭키드로우, 예판 특전, 콘서트 MD 특전처럼 구하기 어려운 특전 카드만 모은 한정 수량 랜덤이에요.",
      "",
      "■ 이용 방법",
      "1. 원하는 랜덤을 고르고 1장 뽑기 또는 연속 뽑기(최대 5장)를 눌러요.",
      "2. TP로 결제해요. TOTT는 토마톡 지갑에서 TP로 바꿀 수 있어요.",
      "3. 포장을 열면 카드가 나와요. 뽑은 카드는 보유 카드에 보관돼요.",
      "4. 모은 카드는 배송 신청을 하면 실물로 받아 볼 수 있어요.",
      "",
      "■ 알아 두세요",
      "· 모든 카드는 실물 포토카드이며, 재고가 모두 나가면 품절돼요.",
      "· Rare 랜덤은 수량이 적어 빨리 마감될 수 있어요.",
      "· 상품마다 들어 있는 카드는 상세 화면의 '포토카드 구성'에서 확인할 수 있어요.",
      "",
      "■ 앞으로 추가될 내용",
      "· 새 아티스트와 앨범",
      "· 새로 입고되는 특전 카드(Rare 랜덤)",
      "· 이벤트와 혜택 소식",
      "새 소식은 이 공지에 계속 덧붙여 안내할게요.",
      "",
      "감사합니다.",
    ].join("\n"),
  },
];

// 저장된 공지를 읽는다. 2026-12-01 이전 공지는 한 번 지우고 기본 공지로 바꾼다.
function readNoticeStore() {
  try {
    if (!Data.device.get(NOTICE_RESET_FLAG)) {
      Data.put("notices", DEFAULT_NOTICES);
      Data.device.set(NOTICE_RESET_FLAG, "1");
    }
    const saved = Data.get("notices");
    if (Array.isArray(saved)) {
      // 기본 공지가 고쳐졌으면(rev) 저장된 옛 기본 공지만 새 내용으로 바꾼다. 관리자가 쓴 다른 공지는 그대로.
      let changed = false;
      DEFAULT_NOTICES.forEach((notice) => {
        const at = saved.findIndex((entry) => entry.id === notice.id);
        if (at >= 0 && (saved[at].rev || 1) < (notice.rev || 1)) {
          saved[at] = structuredClone(notice);
          changed = true;
        }
      });
      if (changed) Data.put("notices", saved);
      return saved;
    }
  } catch (error) {
    console.warn(error);
  }
  return structuredClone(DEFAULT_NOTICES);
}

// ── 상품 인기 집계(2026-12-01) ──
// 손님 개인 정보 없이 상품별 합계만 쌓는다: view(상세 조회) · buy(뽑기 버튼) · sale(결제 완료, n=장수).
// 지금은 이 브라우저에만 쌓인다. 서버가 붙으면 trackStat 안쪽만 API 호출로 바꾸면 된다.
const STATS_KEY = "photocard-stats-v1";
const STATS_MAX = 20000;
function readStats() {
  try {
    const saved = Data.get("stats");
    if (saved && Array.isArray(saved.events)) return saved;
  } catch (error) {
    console.warn(error);
  }
  return { events: [] };
}
function trackStat(type, productId, n = 1) {
  if (!productId) return;
  try {
    const store = readStats();
    store.events.push({ t: Date.now(), type, id: productId, n: Number(n) || 1 });
    if (store.events.length > STATS_MAX) store.events.splice(0, store.events.length - STATS_MAX);
    Data.put("stats", store);
  } catch (error) {
    console.warn(error);
  }
}

// 관리자에서 고친 구성 묶음(특전 종류·판매처). 상품(pack)의 units에 같은 id로 덮어쓰거나 새로 더한다.
function adminUnitOf(id) {
  if (!id) return null;
  try {
    const store = Data.get("catalog");
    // 2026-12-01 구조: 행사(pack)가 곧 묶음 단위. 특전 종류(badge)·판매처(seller)를 앱 유닛 모양으로 돌려준다.
    if (Array.isArray(store?.products)) {
      const event = (store.packs || []).find((pack) => pack.id === id);
      if (!event) return null;
      return {
        id: event.id,
        artistId: event.artistId,
        name: event.unitName || [event.album, event.eventName].filter(Boolean).join(" "),
        badge: event.badge || "",
        eventName: event.seller || "",
        eventType: event.eventType || (event.tier && event.tier !== "normal" ? "pob" : "album"),
      };
    }
    for (const pack of store?.packs || []) {
      const found = (pack.units || []).find((unit) => unit.id === id);
      if (found) return found;
    }
  } catch (error) {
    console.warn(error);
  }
  return null;
}

// ── 화면 설정(2026-12-01) ──
// 새 관리자 '화면 설정'에서 바꾸는 홈·가수 페이지 문구와 표시 여부. 손님 앱은 displaySetting()으로 읽는다.
const DISPLAY_KEY = "photocard-display-v1";
const DEFAULT_DISPLAY = {
  rareTitle: "레어 랜덤",
  rareSub: "특전 카드만 나와요",
  normalTitle: "일반 랜덤",
  normalSub: "아티스트별 포토카드 중 랜덤으로 한 장씩 나와요",
  superTitle: "스페셜 랜덤", // 등급 SUPER_RARE의 화면 이름(2026-12-01: 희귀 → 스페셜, 기능명세의 Special)
  lowStockLabel: "소량 재고",
  lowStock: 5, // 레어 '소량 재고' 기본 기준(상품별 값이 있으면 그것이 먼저)
  showRareKinds: true, // 레어 목록 '특전 N종'
  showNormalKinds: true, // 일반 목록 '포토카드 N종'
  showArtistKinds: true, // 가수 페이지 배너 'N종'
  showNormalCardSoldout: true, // 일반 상세 구성의 카드별 품절
  showRareCardSoldout: false, // 레어 상세 구성의 카드별 품절
  rareHomeMax: 10, // 홈 레어 레일에 보이는 최대 개수(나머지는 전체보기)
  normalPageSize: 5, // 홈 일반 목록을 몇 개씩 보여 줄지(더보기로 그만큼 더)
  rarePageSize: 6, // 레어 전체보기(2열)를 몇 개씩 보여 줄지. 짝수로 맞춘다
  rareAutoSlide: true, // 홈 레어 레일 자동 넘김
  rareSlideSeconds: 3, // 자동 넘김 간격(초)
  homeOrder: "rare-first", // 홈 섹션 순서: rare-first | normal-first
  artistOrder: "normal-first", // 가수 페이지 배너 순서: normal-first | rare-first
};
function displaySetting() {
  try {
    const saved = Data.get("display");
    return { ...DEFAULT_DISPLAY, ...(saved && typeof saved === "object" ? saved : {}) };
  } catch (error) {
    console.warn(error);
    return { ...DEFAULT_DISPLAY };
  }
}
