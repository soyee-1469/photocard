/* 가맹(베트남 매장) 관리 목업. app.js보다 먼저 로드하고, app.js의 함수·상태(categories, allCards, toast, downloadText, xmlRow, render)는 실행 시점에만 쓴다.
   기준: plans/photocard-admin-spec-gap-2026-11-30.md 3장
   - 가맹점은 그룹별 장수만 발주한다(2026-12-10 사용자: 디자인·등급을 본사가 정한다는 문구는 오해를 사서 화면에 쓰지 않는다).
   - 본사 확인 → 포카 유선 주문 → 본사 도착·검수(그룹별 장수·불량만) → 송장 적고 출고 → 가맹점 수령. 디자인별 기록은 하지 않는다(2026-12-07).
   - 매장 기기 판매는 가맹점이 매일 그룹별 수량만 입력한다(2026-12-07: 매출 금액 VND는 받지 않는다).
   - 매장 재고는 그룹별 수량이고 앱 재고와 별개다. 수정은 본사 관리자만. 20장 미만이면 부족.
   - 앱 주문 배송은 전부 본사(A안)라 가맹점 배송 관리는 자기 발주만 본다. */

const FR_KEY = "photocard-franchise-v1";
const FR_LOW = 30; // 매장 재고 부족 기준: 30장 미만(기획 명세, 2026-12-09 사용자 확정)
// 화면에 보이는 단계는 4개다(기획 명세 2026-12-03). 발주 대기 안의 본사 진행
// (confirmed 입금·주문 전 → supplier 카드 오는 중 → received 출고 준비)은 본사만 본다.
const FR_STATUS = [
  ["requested", "발주 신청"],
  ["waiting", "발주 대기"],
  ["shipped", "배송중"],
  ["done", "매장 수령 완료"],
];
// 발주 마감 요일 이름. fr.orderDay: 0 = 들어올 때마다, 1(월)~7(일) = 주 1회 그 요일 마감
const FR_WD = {
  ko: ["월", "화", "수", "목", "금", "토", "일"],
};
const FR_PREP = ["confirmed", "supplier", "received"];
// 목록 단계. 취소는 반려와 같은 '반려·취소' 보기에 모은다.
function frStage(status) { return FR_PREP.includes(status) ? "waiting" : status === "canceled" ? "rejected" : status; }
function frClosed(order) { return order.status === "rejected" || order.status === "canceled"; }
// 취소는 배송 전(발주 신청·발주 대기)까지만. 배송중부터는 취소할 수 없다.
function frCanCancel(order) { return order.status === "requested" || FR_PREP.includes(order.status); }
// 나눠 보내기(부분 배송): 한 발주를 먼저 보낼 것과 나중에 보낼 것으로 나눈 묶음. 같은 묶음은 splitRoot가 같다.
function frFamily(order) { return order.splitRoot ? fr.orders.filter((item) => item.splitRoot === order.splitRoot) : [order]; }
function frSiblings(order) { return frFamily(order).filter((item) => item !== order); }
const FR_STATUS_LABEL = { requested: "발주 신청", waiting: "발주 대기", confirmed: "발주 대기", supplier: "발주 대기", received: "발주 대기", shipped: "배송중", done: "매장 수령 완료", rejected: "반려", canceled: "취소" };
// 본사 화면의 상태 칸은 '지금 할 일'로 적는다(2026-12-07). 대시보드 '지금 할 일'과 같은 말을 쓴다.
// 가맹점 화면과 단계 탭·엑셀은 FR_STATUS_LABEL(4단계 이름)을 그대로 쓴다.
// 본사 단계(2026-12-10 사용자: 위 단계 탭과 줄의 할 일 이름이 달라 헷갈렸다 → 같은 이름, '카드 기다리는 중' → '본사 입고 대기').
// 본사 목록은 이 6단계로 나눠 본다. 가맹점 화면은 여전히 4단계(FR_STATUS).
const FR_HQ_STEPS = [["requested", "발주 확인"], ["confirmed", "포카 주문 대기"], ["supplier", "본사 입고 대기"], ["received", "송장 입력 대기"], ["shipped", "배송중"], ["done", "수령 완료"]];
function frHqStage(status) { return status === "canceled" ? "rejected" : status; }
const FR_TASK_LABEL = { requested: "발주 확인", confirmed: "포카 주문 대기", supplier: "본사 입고 대기", received: "송장 입력 대기", shipped: "배송중", done: "매장 수령 완료", rejected: "반려", canceled: "취소" };
const FR_BADGE = { requested: "new", confirmed: "pokai", supplier: "inbound", received: "invoice", shipped: "ship", done: "done", rejected: "warn", canceled: "warn" };
const FR_TODO = {
  requested: "포카에 물건이 있는지 확인한 뒤 확인 또는 반려해요. 일부만 되면 수량을 고쳐요. 금액은 수량 × 그룹별 단가로 정해져요.",
  waiting: "포카 주문 → 카드 도착 → 보낼 장수 · 송장 입력 후 발송처리 순서예요. 입금은 시스템 밖에서 받고, 발주 금액과 맞는지 확인한 날만 여기에 적어요. 입금 확인이 돼야 배송중으로 바꿀 수 있어요.",
  shipped: "가맹점이 받으면 가맹점 화면에서 수령 처리해요.",
  done: "끝난 발주예요. 기록만 봐요.",
  rejected: "반려했거나 배송 전에 취소한 발주예요.",
  all: "모든 단계를 한 번에 봐요.",
  confirmed: "확인한 발주를 포카에 주문해요. '포카 주문' 탭에서 그룹별로 합쳐 한 번에 주문해요.",
  supplier: "포카에 주문한 카드가 본사에 오기를 기다려요. 도착하면 검수하고 보낼 장수를 적어요.",
  received: "검수한 카드를 포장하고 송장을 적어 보내요. 입금 확인이 돼야 보낼 수 있어요.",
};
const FR_HQ_SCREENS = ["sales-cal", "fr-stores", "fr-orders", "fr-stock", "fr-sales", "fr-supply", "fr-notice", "hq-users"];
const FR_MY_SCREENS = ["my-all", "my-stores", "my-notice", "my-machines", "my-dash", "my-order", "my-ship", "my-stock", "my-sales"];
const FR_TITLES = {
  "sales-cal": "매출 달력",
  "fr-stores": "가맹점 관리",
  "fr-orders": "가맹점 발주 관리",
  "fr-stock": "매장 재고",
  "fr-sales": "기기 판매",
  "fr-supply": "발주 설정",
  "fr-notice": "매장 공지",
  "hq-users": "본사 계정",
  "my-all": "내 매장 전체",
  "my-stores": "매장 관리",
  "my-notice": "매장 공지",
  "my-machines": "기기 관리",
  "my-dash": "대시보드",
  "my-order": "발주하기",
  "my-ship": "배송 관리",
  "my-stock": "재고 현황",
  "my-sales": "판매 입력",
};

/* ---------- 가맹점 화면 문구 ----------
   가맹점 화면도 한국어 하나다(2026-12-07, 가맹점주가 모두 한국인). 영어·베트남어와 언어 선택은 뺐다. */
const FR_I18N = {
  ko: {
    // 2026-12-11 가맹 화면 개선(요청서): 새 문구
    m_sold_today: "오늘 판매 장수", m_sold_range: "{from}~{to} 판매 장수", m_counter: "오늘 팔린 장수를 적어요", m_days_sum: "{since} 마감 뒤로 {n}일 동안 팔린 장수를 한 번에 적어요", m_zero: "판매 없음 (0장)",
    m_not: "미입력", m_entered: "{n}장 입력", m_closed: "{at} 마감 완료", m_close: "{date} 마감", m_resave: "고친 내용 저장",
    o_line_sum: "{n}장 × {price} = {sum}", o_total_qty: "총 발주 수량", o_total_target: "발주 대상", o_total_amount: "총 발주 금액", o_total_note: "본사가 재고를 확인하면 입금해 주세요", o_store_fixed: "발주 매장",
    nav_dash: "대시보드", nav_g_order: "발주", nav_order: "발주", nav_ship: "배송 관리", nav_g_store: "매장", nav_stock: "재고 현황", nav_sales: "판매 입력",
    who: "가맹점", n: "{n}장", count: "{n}건", groups: "{n}개",
    st_requested: "발주 신청", st_waiting: "발주 대기", st_confirmed: "발주 대기", st_supplier: "발주 대기", st_received: "발주 대기", st_shipped: "배송중", st_done: "수령 완료", st_rejected: "반려",
    d_missing: "{date} 기기 판매 수량이 아직 입력되지 않았어요.", d_enter_y: "어제 판매 입력", d_total: "매장 보유 카드", d_low: "재고 부족 그룹 ({n}장 미만)", d_active: "진행 중 발주", d_shipping: "배송중 (수령 대기)", d_today: "오늘 판매 입력", d_done: "완료", d_notyet: "아직 안 함", d_order: "발주하기", d_order_sub: "그룹·수량 선택", d_by_group: "그룹별 보유",
    g_store: "가맹점", g_groups: "그룹 수", g_total: "총 보유", g_updated: "마지막 수정",
    m_none: "아직 기록이 없어요. 수령·판매·조정이 생기면 여기에 쌓여요.", m_at: "일시", m_group: "그룹", m_change: "변동", m_reason: "사유",
    r_in: "발주 수령", r_sale: "기기 판매", r_sale_fix: "기기 판매 수정", r_hq_in: "본사 수정 (+)", r_hq_sale: "판매 수정", r_fix: "본사 조정",
    o_ship: "배송지", o_ship_default: "가입 주소", o_ship_changed: "이번 발주만 변경", o_ship_edit: "변경", o_ship_done: "이 주소로 받기", o_ship_reset: "가입 주소로 되돌리기", o_ship_hint: "해외 주소는 영문으로 적어 주세요. 국제 택배 송장에 그대로 찍혀요. 연락처는 국가번호(+84 등)부터 적어요.", o_ship_receiver: "받는 사람", o_ship_phone: "연락처 (국가번호 포함)", o_ship_country: "국가", o_ship_province: "주 / 도 / 성", o_ship_city: "시 / 군 / 구", o_ship_postcode: "우편번호 (없으면 비움)", o_ship_address: "주소 (번지, 도로명)", o_ship_detail: "상세 주소 (건물, 층, 호수)", o_ship_need: "받는 사람, 연락처, 국가, 시, 주소를 넣어 주세요.", o_cycle: "발주는 매주 {day}요일까지 들어온 것을 모아서 처리해요.", o_hint: "필요한 그룹만 장수를 넣어요.", o_group: "아이돌", o_have: "매장 보유", o_qty: "발주 수량", o_low: "부족", o_none: "지금 발주할 수 있는 그룹이 없어요.", o_off: "지금 공급이 안 되는 그룹: {list}",
    o_sum: "합계", o_est: "금액", o_price_note: "(본사 확인 후 입금)", o_per: "공급가 {price} (1장당)", o_have_n: "보유 {n}장", o_place: "발주하기", o_recent: "최근 발주", o_no: "발주번호", o_lines: "그룹 수", o_lines_detail: "그룹별 수량", o_more: "외 {n}팀", o_date: "요청일", o_status: "상태", o_empty: "발주가 없어요.", o_placed: "{id} 발주를 넣었어요. 본사가 재고를 확인하면 입금해 주세요.",
    s_hint: "본사에 넣은 발주의 진행과 배송을 봐요. 카드가 도착하면 수령 처리를 눌러요.", s_cards: "장수", s_track: "송장", s_pick: "발주를 고르면 상세가 나와요.", s_amount: "금액", s_price: "단가", s_price_tbd: "본사 확인 때 확정", s_shipped_on: "출고일", s_done_on: "수령일", s_ordered: "주문", s_sent: "보냄",
    s_next: "다음 할 일", s_receive_hint: "카드가 도착했으면 수령 처리해요. 보낸 수량만큼 매장 재고가 늘어나요.", s_receive: "수령 처리 ({n}장)",
    s_todo_requested: "본사가 확인하고 있어요.", s_todo_confirmed: "본사가 발주를 확인했어요. 금액을 입금해 주세요. 입금이 확인돼야 카드를 보내요.", s_todo_paid: "입금이 확인됐어요. 본사가 카드를 준비하고 있어요.", st_canceled: "취소", s_todo_canceled: "취소한 발주예요.", s_cancel: "발주 취소", s_cancel_hint: "배송 전까지만 취소할 수 있어요. 배송중이 되면 취소할 수 없어요.", s_cancel_ask: "이 발주를 취소할까요? 되돌릴 수 없어요.", s_cancel_yes: "취소하기", s_cancel_no: "돌아가기", s_cancel_paid: "입금한 금액은 본사가 확인한 뒤 돌려드려요.", s_cancel_done: "발주를 취소했어요.", s_canceled_on: "취소", s_refund: "환불", s_refund_wait: "본사 처리 중", s_refund_done: "{date} 환불", s_split: "나눠 보냄", s_split_hint: "본사가 이 발주를 나눠서 보내요. 따로 도착하니 각각 수령 처리해 주세요.", s_pay: "입금", s_unpaid: "본사 확인 전", s_paid: "{date} 확인", s_short: "보낸 장수가 주문보다 적어요. 차액은 {amount}이에요.", s_todo_supplier: "본사가 카드를 준비하고 있어요.", s_todo_received: "본사가 검수를 마치고 보낼 준비를 하고 있어요.", s_todo_done: "수령이 끝났어요.", s_todo_rejected: "본사가 반려했어요.", s_received_toast: "수령 처리했어요. 매장 재고가 늘었어요.",
    k_hint: "발주 수령과 판매 입력으로 자동으로 바뀌어요. 직접 수정은 본사 관리자만 할 수 있어요. 차이가 있으면 본사에 알려 주세요.", k_history: "히스토리",
    a_hint: "매일 기기에서 팔린 장수를 그룹별로 입력해요. 저장하면 판매 장수만큼 매장 재고가 줄어요. 고쳐서 다시 저장하면 차이만큼만 바뀌어요. 재고를 맞추는 본사 참고용으로만 쓰고, 정산이나 청구에는 쓰지 않아요.", a_date: "날짜", a_entered: "입력 {at}", a_not: "미입력",
    a_qty: "판매 수량", a_now: "지금 보유", a_blank: "판매가 없던 그룹은 비워 두면 0으로 저장돼요.", a_save: "저장", a_resave: "고쳐서 저장", a_recent: "최근 10일", a_qty_col: "판매 수량", a_input_col: "입력", a_today: "오늘", a_missing: "미입력",
    a_saved: "{date} 판매 수량을 저장했어요", a_future: "오늘 이후 날짜는 입력할 수 없어요", a_over: "{group}: 재고보다 많이 팔 수 없어요",
    s_got: "받은 장수", s_receive_btn: "수령 처리", s_receive_hint2: "도착한 카드를 그룹별로 세서 받은 장수를 적어요. 보낸 장수와 다르면 고쳐 적으면 본사에 차이가 표시돼요.", s_diff: "차이 {n}장", s_diff_toast: "수령 처리했어요. 보낸 장수와 {n}장 차이가 있어 본사에 표시했어요.",
    soldout: "품절", d_soldout: "품절 그룹", d_soldout_title: "품절 그룹 {n}개", d_soldout_sub: "매장에 남은 카드가 없어요. 기기에 채우려면 발주해 주세요.", d_missing_title: "어제 판매 미입력",
    c_blank: "모든 그룹의 장수를 적어요", r_count: "월 실사 반영",
  },
};
// 재고 기록의 사유는 한국어로 저장돼 있다. 화면에서는 키로 바꿔 지금 쓰는 이름으로 보여 준다(예전 기록의 '발주 입고'도 '발주 수령'으로 보인다).
const FR_REASON_KEY = { "발주 입고": "r_in", "본사 입고 수정": "r_hq_in", "본사 수정 (+)": "r_hq_in", "발주 수령": "r_in", "기기 판매": "r_sale", "기기 판매 수정": "r_sale_fix", "판매 수정": "r_hq_sale", "실사 조정": "r_fix", "본사 조정": "r_fix", "월 실사 반영": "r_count" };
function frLang() { return "ko"; }
function ft(key, vars = {}) {
  let text = FR_I18N.ko[key] ?? key;
  Object.entries(vars).forEach(([name, value]) => { text = text.replaceAll(`{${name}}`, String(value)); });
  return text;
}
function frStatusText(status) { return frIsStore() ? ft(`st_${status}`) : (FR_TASK_LABEL[status] || FR_STATUS_LABEL[status] || status); }

function frDay(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function frNow() {
  const date = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${frDay()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function frNum(value) { return Number(value || 0).toLocaleString("ko-KR"); }
function frKrw(value) { return `${frNum(Math.round(value))}원`; }
// 매출 숫자의 단위(장 · TP · 원)는 얇고 흐리게(2026-12-10 사용자). 숫자가 먼저 눈에 들어오게 한다.
function frU(value, unit) { return `${value}<span class="num-u">${unit}</span>`; }
function frWonU(value) { return frU(frNum(Math.round(value)), "원"); }

function frSeed() {
  const PRICE = { bts: 9000, blackpink: 8000, cortis: 12000, twice: 8000, seventeen: 8000 }; // 2026-11-30 확정 단가
  const lines = (pairs) => pairs.map(([artistId, qty]) => ({ artistId, qty, unitPrice: PRICE[artistId] }));
  const order = (partial) => ({
    lines: [], unitPrice: 3000, total: 0, requestedOn: frDay(), confirmedOn: "", paidOn: "", paidMemo: "", supplierOn: "", supplierMemo: "",
    receivedOn: "", receipt: {}, shippedOn: "", carrier: "", tracking: "", shipCost: "", doneOn: "",
    rejectReason: "", memo: "", ...partial,
  });
  const full = (pairs) => Object.fromEntries(pairs.map(([id, qty]) => [id, { got: qty, defect: 0 }]));
  const sales = {};
  const daily = (storeId, skip, base) => {
    sales[storeId] = {};
    for (let back = 1; back <= 16; back += 1) {
      if (skip.includes(back)) continue;
      const date = frDay(-back);
      const groups = storeId === "hanoi" ? ["bts", "blackpink", "cortis", "twice", "seventeen"] : ["bts", "blackpink", "twice"];
      const entry = {};
      groups.forEach((id, i) => {
        const qty = (base + ((back * 7 + i * 5) % 9)) - i;
        entry[id] = { qty };
      });
      sales[storeId][date] = { lines: entry, at: `${date} 22:${String(10 + (back % 40)).padStart(2, "0")}` };
    }
  };
  daily("hanoi", [3, 6], 6);
  daily("hcm", [1], 3);
  const data = {
    unitPrice: 8000, // 새 그룹을 추가할 때 넣어 주는 기본 단가
    // 가맹 전용 발주 그룹. 앱 '가수' 등록과 따로 관리하고, 앱 가수와는 선택으로만 연결한다.
    groups: [
      { id: "bts", ko: "방탄소년단", orderable: true, checkedOn: frDay(-2), unitPrice: 9000, appArtistId: "bts" },
      { id: "blackpink", ko: "블랙핑크", orderable: true, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "blackpink" },
      { id: "cortis", ko: "코르티스", orderable: true, checkedOn: frDay(-2), unitPrice: 12000, appArtistId: "cortis" },
      { id: "twice", ko: "트와이스", orderable: true, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "twice" },
      { id: "seventeen", ko: "세븐틴", orderable: false, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "seventeen" },
    ],
    franchises: [
      { id: "hanoi", name: "하노이점", loginId: "hanoi01", owner: "김민수", phone: "+84 90 123 4567", email: "", country: "VN", province: "", city: "Ha Noi", address: "12 Hang Bai, Hoan Kiem", addressDetail: "", postcode: "100000", devices: 3, groups: ["bts", "blackpink", "cortis", "twice", "seventeen"], status: "active", createdOn: frDay(-60), lastLogin: `${frDay()} 09:12` },
      { id: "hcm", name: "호찌민 1호점", loginId: "hcm01", owner: "박지훈", phone: "+84 90 765 4321", email: "", country: "VN", province: "", city: "Ho Chi Minh", address: "45 Le Loi, District 1", addressDetail: "2F", postcode: "700000", devices: 2, groups: ["bts", "blackpink", "twice"], status: "active", createdOn: frDay(-30), lastLogin: `${frDay(-1)} 21:40` },
    ],
    stock: {
      hanoi: { bts: 160, blackpink: 150, cortis: 140, twice: 18, seventeen: 0 },
      hcm: { bts: 45, blackpink: 12, twice: 60 },
    },
    stockUpdated: { hanoi: `${frDay(-1)} 22:30`, hcm: `${frDay(-2)} 22:05` },
    moves: [],
    sales,
    settlements: {},
    orders: [
      order({ id: `PO-${frDay(-24).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "done", lines: lines([["bts", 50], ["blackpink", 40]]), total: 270000, requestedOn: frDay(-24), confirmedOn: frDay(-24), supplierOn: frDay(-23), receivedOn: frDay(-20), receipt: full([["bts", 50], ["blackpink", 40]]), shippedOn: frDay(-19), carrier: "EMS", tracking: "EE123456789KR", shipCost: "48000", doneOn: frDay(-14), storeGot: { bts: 50, blackpink: 38 } }),
      order({ id: `PO-${frDay(-9).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "shipped", lines: lines([["twice", 30], ["cortis", 20]]), total: 150000, requestedOn: frDay(-9), confirmedOn: frDay(-9), supplierOn: frDay(-8), receivedOn: frDay(-5), receipt: full([["twice", 30], ["cortis", 20]]), shippedOn: frDay(-3), carrier: "DHL", tracking: "1234567890", shipCost: "62000" }),
      order({ id: `PO-${frDay(-5).slice(2).replaceAll("-", "")}-02`, franchiseId: "hcm", status: "received", lines: lines([["bts", 30]]), total: 90000, requestedOn: frDay(-5), confirmedOn: frDay(-5), supplierOn: frDay(-4), receivedOn: frDay(-1), receipt: { bts: { got: 30, defect: 1 } } }),
      order({ id: `PO-${frDay(-2).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "supplier", lines: lines([["seventeen", 30]]), total: 90000, requestedOn: frDay(-2), confirmedOn: frDay(-2), supplierOn: frDay(-1), supplierMemo: "포카 김 과장, 금요일 도착 예정" }),
      order({ id: `PO-${frDay(-1).slice(2).replaceAll("-", "")}-01`, franchiseId: "hcm", status: "confirmed", lines: lines([["blackpink", 40]]), total: 120000, requestedOn: frDay(-1), confirmedOn: frDay() }),
      order({ id: `PO-${frDay().slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "requested", lines: lines([["twice", 40], ["bts", 20]]), requestedOn: frDay() }),
    ],
  };
  // 금액은 발주할 때 주문 장수 × 그룹 단가로 정해진다(선결제). 입금 확인 전인 예시 1건만 남긴다.
  data.orders.forEach((order) => {
    order.total = order.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
    if (["received", "shipped", "done"].includes(order.status)) order.paidOn = order.confirmedOn;
    order.billing = "prepay";
    order.shipTo = frShipDefault(data.franchises.find((store) => store.id === order.franchiseId) || {});
  });
  return data;
}

function frLoad() {
  try {
    const stored = Data.get("franchise");
    if (stored && Array.isArray(stored.franchises)) {
      if (!Array.isArray(stored.groups)) {
        stored.groups = Object.entries(stored.supply || {}).map(([id, item]) => ({ id, ko: ARTIST_I18N?.[id]?.ko || id, en: ARTIST_I18N?.[id]?.en || id, orderable: Boolean(item.orderable), checkedOn: item.checkedOn || "", appArtistId: id }));
        delete stored.supply;
      }
      stored.groups.forEach((group) => { if (!group.unitPrice) group.unitPrice = stored.unitPrice || 3000; });
      stored.orders.forEach((order) => order.lines.forEach((line) => { if (!line.unitPrice) line.unitPrice = order.unitPrice || stored.unitPrice || 3000; }));
      delete stored.counts; // 월 실사는 뺐다(2026-12-07)
      // 주소를 해외 형식(국가·주/도·시·주소 1·2·우편번호)으로 나눴다(2026-12-04). 예시 매장 2곳만 채워 준다.
      const addrFix = { hanoi: { city: "Ha Noi", address: "12 Hang Bai, Hoan Kiem", postcode: "100000" }, hcm: { city: "Ho Chi Minh", address: "45 Le Loi, District 1", addressDetail: "2F", postcode: "700000" } };
      stored.franchises.forEach((store) => {
        if (store.country === "베트남") store.country = "VN";
        if (store.city === undefined) Object.assign(store, { province: "", city: "", addressDetail: "", postcode: "" }, addrFix[store.id] || {});
      });
      // 선결제 전환(2026-12-04). 전환 전에 이미 보낸 발주(billing "shipped")는 그때 방식 그대로 둔다:
      // 금액 = 실제 보낸 수량 기준 청구액, 입금일은 기록이 없으므로 채우지 않는다(월 정산으로 처리됐다).
      // 새 방식(billing "prepay")만 금액 = 주문 장수 × 단가, 입금일 = 본사가 확인한 날.
      let migrated = false;
      stored.orders.forEach((order) => {
        if (!order.billing) {
          migrated = true;
          const sent = ["shipped", "done"].includes(order.status);
          const fresh = order.paidOn === undefined; // 선결제 전환을 아직 안 거친 기록
          // 앞선 전환이 입금일을 발주 확인일로 채우고 금액을 주문 장수로 바꿔 놓은 기록도 되돌린다.
          const autoFilled = !fresh && sent && !order.paidMemo && order.paidOn === (order.confirmedOn || order.requestedOn);
          if (sent && (fresh || autoFilled)) {
            order.billing = "shipped";
            order.paidOn = "";
            order.paidMemo = "";
            order.total = frLinesTotal(order, true);
          } else {
            order.billing = "prepay";
            if (fresh) {
              order.paidOn = "";
              order.paidMemo = "";
              if (order.status !== "rejected") order.total = order.lines.reduce((sum, line) => sum + Number(line.unitPrice || 0) * Number(line.qty || 0), 0);
            }
          }
        }
        // 배송지 기록이 없는 발주는 지금 가입 주소를 한 번 복사해 고정한다. 이후 가맹점 주소를 바꿔도 따라 바뀌지 않는다.
        if (!order.shipTo) {
          const store = stored.franchises.find((item) => item.id === order.franchiseId);
          order.shipTo = { ...frShipDefault(store || {}), assumed: true };
          migrated = true;
        }
      });
      if (frMigrateOwners(stored)) migrated = true;
      if (frDemoAccounts(stored)) migrated = true;
      if (frDemoPending(stored)) migrated = true;
      if (frDemoIdsV3(stored)) migrated = true;
      if (frDemoOrders(stored)) migrated = true;
      if (frDemoMachines(stored)) migrated = true;
      if (frDemoPw1234(stored)) migrated = true;
      if (frDemoRoles(stored)) migrated = true;
      // 고정한 값은 바로 저장한다. 저장하지 않으면 다음에 열 때 바뀐 가입 주소로 다시 채워진다.
      if (migrated) Data.put("franchise", stored);
      return stored;
    }
  } catch (error) { /* 새로 만든다 */ }
  const seed = frSeed();
  frMigrateOwners(seed);
  frDemoAccounts(seed);
  frDemoPending(seed);
  seed.demoAccounts = 3;
  frDemoOrders(seed);
  frDemoMachines(seed);
  frDemoPw1234(seed);
  frDemoRoles(seed);
  return seed;
}
// 목업 비밀번호(2026-12-10 사용자: 모든 비번 1234). 지금 있는 대표 · 매장 계정을 모두 '사용 중' + 비밀번호 1234로 한 번 맞춘다.
// 사용을 멈춘 계정은 그대로 둔다. 이후 새로 만드는 계정은 초대 링크로 각자 정한다. 실제 서비스에서는 쓰지 않는다.
/* 예시 계정 4종(2026-12-11 사용자): 본사 관리자(admin) / 본사 일반 관리자(staff01) / 매장 없는 가맹 대표(aowner) / 매장 3곳 가맹 대표(bowner → bstore1·2·3).
   하노이점은 예시 목록에 안 나오는 다른 대표(hanoiowner)로 옮겨 aowner를 '대표 아이디만 있는 곳'으로 만든다. 비밀번호는 모두 1234. 한 번만. */
function frDemoRoles(data) {
  if (data.demoRoles >= 1) return false;
  const ownerA = (data.owners || []).find((item) => item.loginId === "aowner");
  if (ownerA) {
    const stores = data.franchises.filter((store) => store.ownerId === ownerA.id);
    if (stores.length) {
      const moved = { ...ownerA, id: `${ownerA.id}-2`, loginId: "hanoiowner", pwHash: frPwHash("hanoiowner", "1234"), tempPw: "", lastLogin: "" };
      delete moved.invite; delete moved.contract;
      data.owners.push(moved);
      stores.forEach((store) => { store.ownerId = moved.id; if (store.loginId === "astore1") { store.loginId = "hanoi01"; store.pwHash = frPwHash("hanoi01", "1234"); } });
    }
    Object.assign(ownerA, { name: "이수진", lastLogin: "" });
  }
  data.hqUsers = data.hqUsers || [];
  if (!data.hqUsers.some((user) => user.loginId === "staff01")) data.hqUsers.push({ id: "hq-staff01", loginId: "staff01", name: "본사 직원", status: "active", perms: ["app_stock", "app_orders", "franchise"], tempPw: "", pwHash: frPwHash("staff01", "1234"), createdOn: frDay(), lastLogin: "" });
  data.demoRoles = 1;
  return true;
}
function frDemoPw1234(data) {
  if (data.demoPw >= 1) return false;
  const set = (account, statusKey) => {
    if (!account?.loginId || account[statusKey] === "inactive") return;
    Object.assign(account, { [statusKey]: "active", tempPw: "", pwHash: frPwHash(account.loginId, "1234") });
    delete account.invite;
  };
  (data.owners || []).forEach((owner) => set(owner, "status"));
  (data.franchises || []).forEach((store) => set(store, "accountStatus"));
  data.demoPw = 1;
  return true;
}
// 모든 매장을 기기별 방식으로(2026-12-10 사용자: 판매 입력 메뉴 · 그룹별 방식 정리). 예시 매장 중 기기에 가수가 하나도 없는 곳만
// 기기마다 가수 · 판매가 · 최대 장수를 채우고, 어제 30장씩 넣고 마감한 기록을 한 번 넣는다. 사용자가 정한 기기는 건드리지 않는다.
function frDemoMachines(data) {
  if (data.demoMachines >= 1) return false;
  const pool = ["bts", "blackpink", "twice", "cortis", "seventeen"].filter((id) => (data.groups || []).some((group) => group.id === id));
  const yesterday = frDay(-1);
  ["hcm", "hcm2", "hcm3", "hanoi"].forEach((id, si) => {
    const store = data.franchises.find((item) => item.id === id);
    if (!store || !pool.length) return;
    const n = Number(store.devices || 0);
    if (!Array.isArray(store.machines)) store.machines = [];
    if (store.machines.some((machine) => machine.groupId)) return;
    const own = (store.groups || []).filter((g) => pool.includes(g));
    const list = own.length ? own : pool;
    store.machines = Array.from({ length: n }, (_, i) => ({ no: i + 1, name: "", groupId: list[(i + si) % list.length], price: 50000, cap: 40 }));
    if (!data.machineDays) data.machineDays = {};
    const days = data.machineDays[id] || (data.machineDays[id] = {});
    days[yesterday] = { at: `${yesterday} 21:00`, m: Object.fromEntries(store.machines.map((machine) => [machine.no, { groupId: machine.groupId, price: machine.price, fill: 30, sold: 0 }])) };
  });
  data.demoMachines = 1;
  return true;
}
// 예시 발주(2026-12-10 사용자): 그룹 5개를 5장씩 신청한 발주를 상태마다 하나씩 넣는다(b가맹 매장 3곳에 돌려 가며). 한 번만.
function frDemoOrders(data) {
  if (data.demoOrders >= 1) return false;
  const ids = ["bts", "blackpink", "cortis", "twice", "seventeen"].filter((id) => (data.groups || []).some((group) => group.id === id));
  const stores = ["hcm", "hcm2", "hcm3"].filter((id) => data.franchises.some((store) => store.id === id));
  if (ids.length && stores.length) {
    const lines = ids.map((artistId) => ({ artistId, qty: 5, unitPrice: Number(data.groups.find((group) => group.id === artistId)?.unitPrice || data.unitPrice || 0) }));
    const total = lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
    const got = Object.fromEntries(ids.map((id) => [id, { got: 5, defect: 0 }]));
    const steps = [
      ["requested", 0, {}],
      ["confirmed", 1, { confirmedOn: frDay(-1), paidOn: frDay(-1) }],
      ["supplier", 2, { confirmedOn: frDay(-2), paidOn: frDay(-2), supplierOn: frDay(-1), supplierMemo: "포카 유선 발주" }],
      ["received", 4, { confirmedOn: frDay(-4), paidOn: frDay(-4), supplierOn: frDay(-3), receivedOn: frDay(-1), receipt: got }],
      ["shipped", 6, { confirmedOn: frDay(-6), paidOn: frDay(-6), supplierOn: frDay(-5), receivedOn: frDay(-3), receipt: got, shippedOn: frDay(-2), carrier: "EMS", tracking: "EE5555500055KR", shipCost: "30000" }],
      ["done", 10, { confirmedOn: frDay(-10), paidOn: frDay(-10), supplierOn: frDay(-9), receivedOn: frDay(-7), receipt: got, shippedOn: frDay(-6), carrier: "DHL", tracking: "5555500055", shipCost: "30000", doneOn: frDay(-3), storeGot: Object.fromEntries(ids.map((id) => [id, 5])) }],
    ];
    steps.forEach(([status, back, extra], i) => {
      const storeId = stores[i % stores.length];
      const store = data.franchises.find((item) => item.id === storeId);
      data.orders.push({
        id: `PO-${frDay(-back).slice(2).replaceAll("-", "")}-5${i + 1}`, franchiseId: storeId, status,
        lines: lines.map((line) => ({ ...line })), unitPrice: 0, total, requestedOn: frDay(-back), confirmedOn: "", paidOn: "", paidMemo: "", supplierOn: "", supplierMemo: "",
        receivedOn: "", receipt: {}, shippedOn: "", carrier: "", tracking: "", shipCost: "", doneOn: "", rejectReason: "", memo: "그룹 5개 × 5장 예시",
        billing: "prepay", shipTo: frShipDefault(store || {}), ...extra,
      });
    });
  }
  data.demoOrders = 1;
  return true;
}
// 목업 아이디는 처음 로그인부터 볼 수 있게 '첫 로그인 대기' + 초기 비밀번호 1234로 둔다(2026-12-10, 한 번만).
// 영문 소문자 + 숫자 규칙에 맞춘 예시 아이디(2026-12-10). a = 하노이 대표, b = 호찌민 대표.
const FR_DEMO_IDS = ["aowner", "bowner", "bstore1", "bstore2", "bstore3"];
const FR_DEMO_OLD_IDS = { "a가맹대표": "aowner", "a가맹-매장1": "astore1", "b가맹대표": "bowner", "b가맹-매장1": "bstore1", "b가맹-매장2": "bstore2", "b가맹-매장3": "bstore3" };
// 예전 한글 아이디를 새 아이디로 바꾸고 다시 첫 로그인 대기(1234)로 둔다(비밀번호는 아이디와 묶여 있어서). 한 번만.
function frDemoIdsV3(data) {
  if (data.demoAccounts >= 3) return false;
  [...(data.owners || []), ...data.franchises].forEach((item) => {
    const next = FR_DEMO_OLD_IDS[item.loginId];
    if (!next) return;
    item.loginId = next;
    if ("accountStatus" in item && data.franchises.includes(item)) Object.assign(item, { accountStatus: "pending", tempPw: "1234", pwHash: "" });
    else Object.assign(item, { status: "pending", tempPw: "1234", pwHash: "" });
  });
  data.demoAccounts = 3;
  return true;
}
function frDemoPending(data) {
  if (data.demoAccounts >= 2) return false;
  (data.owners || []).filter((item) => FR_DEMO_IDS.includes(item.loginId)).forEach((item) => Object.assign(item, { status: "pending", tempPw: "1234", pwHash: "" }));
  data.franchises.filter((item) => FR_DEMO_IDS.includes(item.loginId)).forEach((item) => Object.assign(item, { accountStatus: "pending", tempPw: "1234", pwHash: "" }));
  data.demoAccounts = 2;
  return true;
}
// 목업 아이디(2026-12-10 사용자): admin(본사) / aowner → astore1 / bowner → bstore1·2·3.
// a가맹 = 하노이점 대표, b가맹 = 호찌민 대표(매장 3곳). 한 번만 바꾼다(demoAccounts).
function frDemoAccounts(data) {
  if (data.demoAccounts >= 1) return false;
  const ownerA = (data.owners || []).find((item) => item.id === "own-hanoi");
  const ownerB = (data.owners || []).find((item) => item.id === "own-hcm");
  const hanoi = data.franchises.find((item) => item.id === "hanoi");
  const hcm = data.franchises.find((item) => item.id === "hcm");
  if (!ownerA || !ownerB || !hanoi || !hcm) { data.demoAccounts = 1; return true; }
  Object.assign(ownerA, { loginId: "aowner", status: "active" });
  Object.assign(ownerB, { loginId: "bowner", status: "active" });
  Object.assign(hanoi, { loginId: "astore1", accountStatus: "active", ownerId: ownerA.id });
  Object.assign(hcm, { loginId: "bstore1", accountStatus: "active", ownerId: ownerB.id });
  [["hcm2", "호찌민 2호점", "bstore2", "88 Nguyen Hue, District 1"], ["hcm3", "호찌민 3호점", "bstore3", "21 Vo Van Tan, District 3"]].forEach(([id, name, loginId, address]) => {
    const old = data.franchises.find((item) => item.id === id);
    if (old) { Object.assign(old, { loginId, accountStatus: "active", ownerId: ownerB.id }); return; }
    data.franchises.push({ ...hcm, id, name, loginId, address, addressDetail: "", machines: [], accountStatus: "active", createdOn: data.franchises[0] ? hcm.createdOn : "", lastLogin: "" });
    if (data.stock) data.stock[id] = {};
  });
  data.demoAccounts = 1;
  return true;
}

// 계정 구조(2026-12-09 사용자 결정, 넷플릭스 PIN 방식을 바꿈):
// 본사가 계약하면 '가맹 대표' 아이디를 만들고 초대 링크를 보낸다(2026-12-10: 초기 비밀번호를 글로 보내지 않음). 대표는 처음 로그인할 때 새 비밀번호와 본인 정보를 넣는다.
// 매장은 대표가 직접 만들고, 매장마다 초대 링크를 매장에 보낸다. 매장 계정은 자기 매장만 보고, 처음 로그인할 때 새 비밀번호를 정한다.
// 발주는 매장 계정이 직접 하거나, 대표가 매장을 골라 대신 한다. 계약 기기 수는 본사가 정한다(4대 단위).
function frMigrateOwners(data) {
  let changed = false;
  if (!Array.isArray(data.owners)) {
    data.owners = [];
    [...data.franchises, ...(data.removed || [])].forEach((store) => {
      const owner = { id: `own-${store.id}`, name: store.owner || "", loginId: store.loginId || "", phone: store.phone || "", email: store.email || "", status: store.status === "pending" ? "pending" : "active", createdOn: store.createdOn || "", lastLogin: store.lastLogin || "" };
      data.owners.push(owner);
      store.ownerId = owner.id;
      store.loginId = "";
      store.lastLogin = "";
      if (store.status === "pending") store.status = "active";
    });
    changed = true;
  }
  data.franchises.forEach((store) => {
    const devices = Number(store.devices || 0);
    if (devices % 4) { store.devices = Math.ceil(devices / 4) * 4; changed = true; }
  });
  if ("groupPack" in data) { delete data.groupPack; changed = true; }
  // PIN(넷플릭스 방식)은 없앴다. 매장 계정은 loginId · accountStatus(pending/active/inactive) · lastLogin으로 둔다.
  [...(data.owners || []), ...data.franchises, ...(data.removed || [])].forEach((item) => {
    ["pin", "pinFails", "pinLocked"].forEach((key) => { if (key in item) { delete item[key]; changed = true; } });
  });
  [...data.franchises, ...(data.removed || [])].forEach((store) => {
    if (store.loginId === undefined) { store.loginId = ""; changed = true; }
    if (!store.accountStatus) { store.accountStatus = store.loginId ? "active" : ""; changed = true; }
  });
  return changed;
}

let fr = frLoad();
setTimeout(() => { if (typeof frSyncGroups === "function") frSyncGroups(); }, 0);
// 초대 링크로 들어온 경우(?invite=): 함수가 다 정의된 뒤 한 번 처리하고 화면을 다시 그린다.
setTimeout(() => {
  if (!new URLSearchParams(location.search).get("invite")) return;
  frInviteError = frTakeInvite();
  if (!frInviteError) frApplySession();
  if (typeof render === "function") render();
  const err = document.querySelector("[data-login-error]");
  if (err && frInviteError) err.textContent = frInviteError;
}, 0);
// 로그인(목업, 2026-12-09): 세션은 이 기기에만 남긴다. 비밀번호는 확인하지 않는다(서버가 생기면 POST /auth/login).
// { kind: "hq" } · { kind: "owner", id: 대표 id, storeId: 고른 매장, byHq?: 본사가 미리 보는 중, setup?: 첫 로그인 } · { kind: "store", storeId, setup? }
const FR_SESSION_KEY = "photocard-admin-session-v1";
let frSession = Data.device.json(FR_SESSION_KEY) || null;
let frInviteError = "";
let frRole = "hq"; // "hq" 또는 지금 보고 있는 매장 id
const frUi = {
  storeId: "", orderId: "", orderTab: "list", orderStep: "all", orderStore: "", stockStore: "",
  salesMonth: frDay().slice(0, 7), salesStore: "", salesKey: "", settleMonth: frDay().slice(0, 7), dashMonth: frDay().slice(0, 7), calMonth: frDay().slice(0, 7), calDay: frDay(),
  pick: null, myOrderId: "", salesDate: frDay(), draftOrder: {}, draftShip: null, pwLink: {},
};
(() => {
  const as = new URLSearchParams(location.search).get("as");
  const asStore = as && fr.franchises.find((item) => item.id === as);
  if (asStore) frSession = { kind: "owner", id: asStore.ownerId, storeId: asStore.id, byHq: true };
  if (frSession && !["hq", "owner", "store"].includes(frSession.kind)) frSession = null;
  if (frSession && "profile" in frSession) frSession = null; // 예전 PIN 방식 세션은 다시 로그인
  frApplySession();
})();
// 계약자 이메일(2026-12-09): 링크 · 초기 비밀번호를 이메일로도 보낼 수 있다.
function frEmailOk(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim()); }
function frOwner(id) { return (fr.owners || []).find((item) => item.id === id); }
function frOwnerStores() {
  if (frSession?.kind === "owner") return fr.franchises.filter((store) => store.ownerId === frSession.id);
  if (frSession?.kind === "store") return fr.franchises.filter((store) => store.id === frSession.storeId);
  return [];
}
function frAccountStores() { return frOwnerStores(); }
function frIsOwnerProfile() { return frSession?.kind === "owner"; }
function frMulti() { return frIsOwnerProfile() && frAccountStores().length > 1; }
function frPicking() { return Boolean(frSession?.setup); }
function frApplySession() {
  frRole = "hq";
  if (!frSession || frSession.kind === "hq") return;
  const stores = frAccountStores();
  if (!stores.length) {
    if (frSession.kind === "owner") { frRole = "__none"; return; } // 아직 매장이 없는 대표: '매장 관리'에서 매장을 만든다
    frSession = null;
    return;
  }
  frRole = stores.some((store) => store.id === frSession.storeId) ? frSession.storeId : stores[0].id;
}
function frKeepSession() { Data.device.putJson(FR_SESSION_KEY, frSession); }
// 아이디 규칙(2026-12-10 사용자): 영문 소문자 + 숫자만. 대문자 · 한글 · 기호(- _ .) 안 됨. 4~20자.
const FR_ID_RULE = /^[a-z0-9]{4,20}$/;
const FR_ID_RULE_TEXT = "아이디는 영문 소문자와 숫자만, 4~20자로 써요 (대문자 · 한글 · 기호 안 됨)";
function frLoginTaken(loginId, self) {
  const id = String(loginId || "").trim().toLowerCase();
  if (!id) return false;
  if (id === "admin" || id === "본사") return true;
  return [...(fr.owners || []), ...fr.franchises, ...(fr.hqUsers || [])].some((item) => item !== self && (item.loginId || "").toLowerCase() === id);
}
// 초기 비밀번호(목업): 본사·대표가 상대에게 알려 줄 임시 비밀번호. 서버에서는 해시로만 두고, 첫 로그인 때 새 비밀번호로 바꾸게 한다.
function frTempPw() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}
function frLoginLink() { return `${location.origin}${location.pathname}`; }
// 초대 링크(2026-12-10 사용자: 아이디 · 초기 비밀번호를 글로 보내지 않는다).
// 계정을 만들거나 비밀번호를 초기화하면 한 번만 쓰는 링크를 만든다. 받은 사람은 링크를 누르고 새 비밀번호만 정하면 들어간다.
// 7일 뒤 만료, 다시 만들면 이전 링크는 못 쓴다. 초기 비밀번호는 아무도 모르는 값으로 막아 둔다(링크로만 들어옴).
// 목업은 링크 확인을 이 브라우저 데이터로만 흉내 낸다. 실제로는 서버가 토큰을 만들고 확인한다.
const FR_INVITE_DAYS = 7;
function frMakeInvite(account) {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const token = Array.from({ length: 20 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  account.invite = { token, until: frDay(FR_INVITE_DAYS) };
  account.tempPw = frTempPw();
  return account.invite;
}
function frInviteOk(account) { return Boolean(account?.invite?.token) && account.invite.until >= frDay(); }
function frInviteLink(account) { return `${frLoginLink()}?invite=${account.invite.token}`; }
function frInviteBox(account, who) {
  if (!frInviteOk(account)) return "";
  const link = frInviteLink(account);
  const text = `[포토카드] ${who} 계정 초대 링크예요. 누르고 새 비밀번호를 정하면 바로 들어가요. (${account.invite.until.slice(5).replace("-", "/")}까지)\n${link}`;
  return `<div class="fr-invite">
    <p><b>초대 링크</b> <span class="dim">· 아이디 ${esc(account.loginId || "")} · ${esc(account.invite.until.slice(5).replace("-", "/"))}까지 · 한 번만 써요</span></p>
    <code class="fr-invite-link">${esc(link)}</code>
    <div class="ochips"><button class="save" type="button" data-fr-share="${esc(text)}">초대 링크 보내기</button></div>
    <small class="dim">휴대폰에서는 Zalo · 카톡 · 문자 앱이 바로 떠요. PC에서는 복사돼서 붙여 넣으면 돼요.</small>
  </div>`;
}
async function frShare(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (error) { if (error?.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); }
  catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
  }
  toast("초대 링크를 복사했어요. 카톡 · Zalo · 문자에 붙여 넣어 보내 주세요");
}
// 주소창의 ?invite= 를 읽어 그 계정의 첫 로그인(새 비밀번호) 화면으로 바로 보낸다.
function frTakeInvite() {
  const token = new URLSearchParams(location.search).get("invite");
  if (!token) return "";
  history.replaceState(null, "", location.pathname);
  const owner = (fr.owners || []).find((item) => item.invite?.token === token);
  const store = !owner && fr.franchises.find((item) => item.invite?.token === token);
  const hqUser = !owner && !store && (fr.hqUsers || []).find((item) => item.invite?.token === token);
  if (hqUser) {
    if (!frInviteOk(hqUser)) return "초대 링크가 만료됐거나 이미 썼어요. 새 링크를 받아 주세요.";
    if (hqUser.status === "inactive") return "사용이 멈춘 본사 계정이에요. 본사 관리자에게 문의해 주세요.";
    frSession = { kind: "hq", userId: hqUser.id, setup: true, invite: true };
    frKeepSession();
    return "";
  }
  const account = owner || store;
  if (!account || !frInviteOk(account)) return "초대 링크가 만료됐거나 이미 썼어요. 새 링크를 받아 주세요.";
  if (owner && owner.status === "inactive") return "사용이 멈춘 계정이에요. 본사에 문의해 주세요.";
  if (store && (store.accountStatus === "inactive" || frOwner(store.ownerId)?.status === "inactive")) return "사용이 멈춘 매장 계정이에요. 가맹 대표에게 문의해 주세요.";
  frSession = owner ? { kind: "owner", id: owner.id, setup: true, invite: true } : { kind: "store", storeId: store.id, setup: true, invite: true };
  frKeepSession();
  return "";
}
// 비밀번호 확인(목업, 2026-12-10 사용자): 초기 비밀번호로 들어오면 새 비밀번호 정하는 화면이 나온다.
// 정한 비밀번호는 아이디를 섞은 간단한 해시로만 남긴다(서버가 생기면 서버가 bcrypt 등으로 확인한다).
function frPwHash(loginId, pw) {
  let h = 2166136261;
  for (const ch of `${String(loginId).toLowerCase()}:${pw}`) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16);
}
function frPwCheck(account, pending, pw) {
  if (pending) return !account.tempPw || pw === account.tempPw ? "" : "초기 비밀번호가 달라요. 받은 초기 비밀번호를 넣어 주세요.";
  if (!account.pwHash) return ""; // 비밀번호를 아직 안 정한 예전 계정
  return frPwHash(account.loginId, pw) === account.pwHash ? "" : "비밀번호가 달라요.";
}
function frLogin(loginId, password = "") {
  const id = String(loginId || "").trim().toLowerCase();
  if (!id) return "아이디를 넣어 주세요.";
  const hqUser = (fr.hqUsers || []).find((item) => (item.loginId || "").toLowerCase() === id);
  if (id === "admin" || id === "본사") frSession = { kind: "hq" };
  else if (hqUser) {
    if (hqUser.status === "inactive") return "사용이 멈춘 본사 계정이에요. 본사 관리자에게 문의해 주세요.";
    const bad = frPwCheck(hqUser, hqUser.status === "pending", password);
    if (bad) return bad;
    frSession = { kind: "hq", userId: hqUser.id, setup: hqUser.status === "pending" };
    hqUser.lastLogin = frNow();
    frSave();
  } else {
    const owner = (fr.owners || []).find((item) => (item.loginId || "").toLowerCase() === id);
    const store = !owner && fr.franchises.find((item) => (item.loginId || "").toLowerCase() === id);
    if (owner) {
      if (owner.status === "inactive") return "사용이 멈춘 계정이에요. 본사에 문의해 주세요.";
      const bad = frPwCheck(owner, owner.status === "pending", password);
      if (bad) return bad;
      frSession = { kind: "owner", id: owner.id, setup: owner.status === "pending" };
      owner.lastLogin = frNow();
    } else if (store) {
      if (store.accountStatus === "inactive" || store.status === "inactive") return "사용이 멈춘 매장 계정이에요. 가맹 대표에게 문의해 주세요.";
      if (frOwner(store.ownerId)?.status === "inactive") return "가맹 계정이 멈춰 있어요. 본사에 문의해 주세요.";
      const bad = frPwCheck(store, store.accountStatus === "pending", password);
      if (bad) return bad;
      frSession = { kind: "store", storeId: store.id, setup: store.accountStatus === "pending" };
      store.lastLogin = frNow();
    } else return "없는 아이디예요.";
    frSave();
  }
  frKeepSession();
  frApplySession();
  screen = !frIsStore() ? (frSession.kind === "owner" ? "my-stores" : "dash") : frMulti() ? "my-all" : "my-dash";
  return "";
}
// 첫 로그인: 새 비밀번호(+ 대표는 본인 정보)를 넣어야 들어간다. 목업이라 비밀번호는 저장하지 않는다.
function frFinishSetup(form) {
  const pw = form.elements.pw.value;
  if (pw.length < 8) return "새 비밀번호는 8자 이상으로 정해 주세요.";
  if (pw !== form.elements.pw2.value) return "두 번 넣은 비밀번호가 달라요.";
  const account = frSession.kind === "owner" ? frOwner(frSession.id) : frSession.kind === "hq" ? frHqUser() : frStore(frSession.storeId);
  if (account?.tempPw && pw === account.tempPw) return "초기 비밀번호와 다른 비밀번호로 정해 주세요.";
  if (account) { account.pwHash = frPwHash(account.loginId, pw); delete account.invite; }
  if (frSession.kind === "hq") {
    Object.assign(account, { status: "active", tempPw: "" });
  } else if (frSession.kind === "owner") {
    const owner = frOwner(frSession.id);
    const name = form.elements.name.value.trim();
    const phone = form.elements.phone.value.trim();
    const email = form.elements.email.value.trim();
    if (!name || !phone) return "이름과 연락처를 넣어 주세요.";
    if (!frEmailOk(email)) return "이메일을 확인해 주세요.";
    Object.assign(owner, { name, phone, email, status: "active", tempPw: "" });
  } else {
    const store = frStore(frSession.storeId);
    Object.assign(store, { accountStatus: "active", tempPw: "" });
  }
  frSession.setup = false;
  frSave();
  frKeepSession();
  frApplySession();
  return "";
}
function frLogout() {
  frSession = null;
  localStorage.removeItem(FR_SESSION_KEY);
  frApplySession();
}

// 가맹점의 그룹 목록은 본사가 체크하지 않는다(2026-12-07). 재고 기록이 있는 그룹 + 진행 중이거나 끝난 발주에 담긴 그룹으로 자동으로 정해진다.
// 그래서 가맹점이 새 그룹을 발주하면 그 그룹이 재고 현황에 "아직 없음"으로 바로 생기고, 반려·취소되면(받은 적이 없으면) 다시 사라진다.
function frSyncGroups() {
  const order = frGroups();
  fr.franchises.forEach((store) => {
    const ids = new Set(Object.keys(fr.stock?.[store.id] || {}));
    fr.orders.filter((item) => item.franchiseId === store.id && !frClosed(item)).forEach((item) => item.lines.forEach((line) => ids.add(line.artistId)));
    store.groups = [...ids].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  });
}
function frSave() { frSyncGroups(); Data.put("franchise", fr); }
function frIsStore() { return frRole !== "hq"; }
function frMe() { return fr.franchises.find((item) => item.id === frRole); }
// 삭제한 가맹점은 fr.removed로 옮긴다(2026-12-07). 목록·재고·판매·보기 전환에서는 빠지지만, 지난 발주가 이름을 보여 줄 수 있게 기록은 남긴다.
function frStore(id) { return fr.franchises.find((item) => item.id === id) || (fr.removed || []).find((item) => item.id === id); }
function frStoreOpenOrders(storeId) { return fr.orders.filter((order) => order.franchiseId === storeId && !frClosed(order) && order.status !== "done"); }
function frStoreName(id) { const store = frStore(id); return store ? `${store.name}${store.deletedAt ? " (삭제됨)" : ""}` : id; }

function frGroup(id) { return (fr.groups || []).find((item) => item.id === id); }
function frGroupName(id) {
  const group = frGroup(id);
  if (!group) return id;
  return group.ko || group.en || id;
}
function frGroups() { return (fr.groups || []).map((item) => item.id); }
function frOrderable(id) { return Boolean(frGroup(id)?.orderable); }
function frPrice(id) { return Number(frGroup(id)?.unitPrice || fr.unitPrice || 0); }
function frGroupImage(id) {
  const group = frGroup(id);
  if (group?.image) return group.image;
  if (group?.appArtistId && typeof profileSrc === "function") return profileSrc(group.appArtistId, "") || "";
  return "";
}
function frFace(id, cls = "fr-face") {
  const src = frGroupImage(id);
  const name = frGroupName(id);
  return src ? `<span class="${cls}" style="background-image:url('${esc(src)}')"></span>` : `<span class="${cls} is-empty">${esc(String(name).slice(0, 2))}</span>`;
}
function frLinesTotal(order, shipped) {
  return order.lines.reduce((sum, line) => sum + Number(line.unitPrice || frPrice(line.artistId)) * (shipped ? frShipQtyOf(order, line.artistId) : Number(line.qty || 0)), 0);
}
// 주소는 해외 입력을 기본으로 한다(국내일 수도 있다). 국가 + 주/도 + 시 + 주소 1·2 + 우편번호로 나눠 받는다.
// 국제 택배 송장에 그대로 찍히므로 영문 입력을 안내한다. 우편번호가 없는 나라도 있어 필수가 아니다.
const FR_COUNTRIES = [
  ["VN", "베트남"], ["KR", "대한민국"], ["JP", "일본"],
  ["US", "미국"], ["TH", "태국"], ["ID", "인도네시아"],
  ["PH", "필리핀"], ["MY", "말레이시아"], ["SG", "싱가포르"],
  ["TW", "대만"], ["HK", "홍콩"], ["CN", "중국"],
];
// 매장 판매가 통화(2026-12-11): 매장 정보의 국가를 따른다. 환율 변환 없이 매장이 넣은 판매가에 그 나라 단위만 붙인다.
const FR_CURRENCY = { VN: ["₫", "VND"], KR: ["원", "KRW"], JP: ["¥", "JPY"], US: ["$", "USD"], TH: ["฿", "THB"], ID: ["Rp", "IDR"], PH: ["₱", "PHP"], MY: ["RM", "MYR"], SG: ["S$", "SGD"], TW: ["NT$", "TWD"], HK: ["HK$", "HKD"], CN: ["¥", "CNY"] };
function frCountryName(code) {
  const row = FR_COUNTRIES.find((item) => item[0] === code);
  return row ? row[1] : (code || "");
}
function frCountryOptions(selected) {
  return FR_COUNTRIES.map(([code]) => `<option value="${code}" ${code === selected ? "selected" : ""}>${esc(frCountryName(code))}</option>`).join("");
}
const FR_ADDR_KEYS = ["receiver", "phone", "country", "province", "city", "address", "detail", "postcode"];
// 가입 주소. 발주 배송지의 기본값이다.
function frShipDefault(store) {
  return { receiver: store.owner || "", phone: store.phone || "", country: store.country || "", province: store.province || "", city: store.city || "", address: store.address || "", detail: store.addressDetail || "", postcode: store.postcode || "" };
}
// 발주에는 발주할 때의 배송지를 복사해 둔다(order.shipTo). 가맹점 주소를 나중에 바꿔도 지난 발주는 그대로다.
function frShipMissing(to) { return ["receiver", "phone", "country", "city", "address"].some((key) => !(to[key] || "").trim()); }
function frShipTo(order) { return order.shipTo || frShipDefault(frStore(order.franchiseId) || {}); }
function frAddrLine(to) { return [to.address, to.detail, to.city, to.province, to.postcode, frCountryName(to.country)].filter(Boolean).join(", "); }
function frShipText(to) { return [to.receiver, to.phone, frAddrLine(to)].filter(Boolean).map(esc).join(" · "); }
// 재고는 0 밑으로 내려가지 않는다(2026-12-10 사용자: "-는 있을 수가 없다"). 예전에 음수로 저장된 값도 0으로 본다.
// 기기가 있는 매장은 재고 = 그 그룹 기기들의 지금 장수 합계(2026-12-10: 창고 없음, 재고 현황과 기기 숫자가 달라 헷갈렸다).
// 기기가 없는 매장(예전 방식)만 fr.stock 숫자를 쓴다.
function frStockOf(storeId, groupId) {
  const store = frStore(storeId);
  if (store && frMachineMode(store)) return frMachines(store).filter((machine) => machine.groupId === groupId).reduce((sum, machine) => sum + Math.max(0, frMachineNow(storeId, machine.no)), 0);
  return Math.max(0, Number(fr.stock?.[storeId]?.[groupId] || 0));
}
function frStockTotal(storeId) { return (frStore(storeId)?.groups || []).reduce((sum, id) => sum + frStockOf(storeId, id), 0); }
function frQty(order) { return order.lines.reduce((sum, line) => sum + Number(line.qty || 0), 0); }
function frShipQtyOf(order, groupId) {
  const receipt = order.receipt?.[groupId];
  // 특전 교환(2026-12-07): 본사에 남긴 특전(keep)은 빼고, 대신 넣은 본사 앱 재고 카드(sub)는 더한다.
  if (receipt) return Math.max(0, Number(receipt.got || 0) - Number(receipt.defect || 0) - Number(receipt.keep || 0) + Number(receipt.sub || 0));
  return Number(order.lines.find((line) => line.artistId === groupId)?.qty || 0);
}
function frShipQty(order) { return order.lines.reduce((sum, line) => sum + frShipQtyOf(order, line.artistId), 0); }
// 가수 이름 옆에 동그란 사진(2026-12-10 사용자: 이름만 나열하면 구분이 안 된다).
function frWho(id) { return `<span class="fr-who-line">${frFace(id, "fr-face sm")}${esc(frGroupName(id))}</span>`; }
function frLinesFaces(order) { return `<span class="fr-chips">${order.lines.map((line) => `<span class="fr-chip" title="${esc(frGroupName(line.artistId))}">${frFace(line.artistId, "fr-face sm")}<b>${line.qty}</b></span>`).join("")}</span>`; }
// 연락처: 국가 번호를 고르고 번호만 적는다(2026-12-10 사용자, 기본 한국 +82). 저장 값은 "+82 10-1234-5678" 한 줄.
const FR_DIAL = [["+82", "한국"], ["+84", "베트남"], ["+1", "미국 · 캐나다"], ["+81", "일본"], ["+86", "중국"], ["+886", "대만"], ["+852", "홍콩"], ["+66", "태국"], ["+63", "필리핀"], ["+62", "인도네시아"], ["+60", "말레이시아"], ["+65", "싱가포르"]];
function frPhoneSplit(value) {
  const text = String(value || "").trim();
  const hit = FR_DIAL.map(([cc]) => cc).sort((a, b) => b.length - a.length).find((cc) => text.startsWith(`${cc} `) || text === cc || (text.startsWith(cc) && !/\d/.test(text[cc.length] || "")));
  return hit ? { cc: hit, num: text.slice(hit.length).trim() } : { cc: "+82", num: text };
}
function frPhone(label, attrs, value, extra = "") {
  const { cc, num } = frPhoneSplit(value);
  return `<label class="fr-phone-field"><span>${label}</span><span class="fr-phone">
    <select data-phone-cc aria-label="국가 번호">${FR_DIAL.map(([code, name]) => `<option value="${code}" ${code === cc ? "selected" : ""}>${esc(name)} ${code}</option>`).join("")}</select>
    <input data-phone-num inputmode="tel" autocomplete="tel-national" value="${esc(num)}" placeholder="${cc === "+82" ? "10-1234-5678" : "번호"}" ${extra} />
    <input type="hidden" ${attrs} value="${esc(value || "")}" />
  </span></label>`;
}
document.addEventListener("input", frPhoneSync, true);
document.addEventListener("change", frPhoneSync, true);
function frPhoneSync(event) {
  const part = event.target.closest?.("[data-phone-cc], [data-phone-num]");
  if (!part) return;
  const box = part.closest(".fr-phone");
  const num = box.querySelector("[data-phone-num]").value.trim();
  const hidden = box.querySelector("input[type=hidden]");
  hidden.value = num ? `${box.querySelector("[data-phone-cc]").value} ${num}` : "";
  if (part.matches("[data-phone-cc]") || event.type === "change") hidden.dispatchEvent(new Event("change", { bubbles: true }));
  else hidden.dispatchEvent(new Event("input", { bubbles: true }));
}
document.addEventListener("input", (event) => {
  const row = event.target.closest?.("[data-fr-rcv-row]");
  if (!row) return;
  const qty = Number(row.dataset.orderQty || 0);
  const send = row.querySelector("[data-fr-got]");
  if (event.target.matches("[data-fr-arrived]")) send.value = Math.min(Math.max(0, Number(event.target.value || 0)), qty);
  const n = Number(send.value || 0);
  row.querySelector("[data-fr-rcv-note]").innerHTML = n < qty ? `<span class="fr-low">${qty - n}장 모자람</span>` : n > qty ? `<span class="dim">주문보다 ${n - qty}장 많음</span>` : "";
});
function frLinesText(order) { return order.lines.map((line) => `${frGroupName(line.artistId)} ${line.qty}`).join(" · "); }
// 목록 칸: 그룹 수만 보인다(2026-12-04). 그룹별 수량은 마우스를 올리거나 줄을 눌러 상세에서 본다.
function frLinesCell(order) {
  return `<td class="num" title="${esc(frLinesText(order))}">${order.lines.length}</td>`;
}
// 발주 목록의 입금 칸(2026-12-07, 할 일 칸과 나눔). 발주 확인 전·반려는 금액이 아직 없어서 비운다.
function frPayCell(order) {
  if (order.status === "requested" || order.status === "rejected" || order.billing === "shipped") return `<span class="dim">—</span>`;
  if (order.status === "canceled") return order.paidOn ? (order.refundedOn ? `<span class="fr-paid">환불 완료</span>` : `<span class="fr-low">환불 필요</span>`) : `<span class="dim">—</span>`;
  return order.paidOn ? `<span class="fr-paid">확인 ${esc(order.paidOn.slice(5))}</span>` : `<span class="fr-low">확인 필요</span>`;
}
function frBadge(status) { return UI.chip(frStatusText(status), FR_BADGE[status] || ""); }

function frMove(storeId, groupId, delta, reason, memo, by) {
  if (!fr.stock[storeId]) fr.stock[storeId] = {};
  const store = frStore(storeId);
  // 기기 매장: 기기 기록을 먼저 바꾼 뒤 부른다. 여기서는 기록(히스토리)만 남긴다.
  if (store && frMachineMode(store)) {
    fr.stockUpdated[storeId] = frNow();
    fr.moves.unshift({ at: frNow(), storeId, groupId, delta, after: frStockOf(storeId, groupId), reason, memo: memo || "", by });
    return;
  }
  const before = frStockOf(storeId, groupId);
  const after = Math.max(0, before + delta);
  // 가진 것보다 많이 빠지면(입고 기록이 빠졌을 때 등) 0에서 멈추고 메모로 남긴다.
  const note = before + delta < 0 ? `재고 ${before}장보다 ${-(before + delta)}장 더 빠져 0으로 맞춤` : "";
  fr.stock[storeId][groupId] = after;
  fr.stockUpdated[storeId] = frNow();
  fr.moves.unshift({ at: frNow(), storeId, groupId, delta: after - before, after, reason, memo: [memo, note].filter(Boolean).join(" · "), by });
}

// 매장이 수령 때 적은 받은 장수. 안 적었으면 보낸 장수와 같다고 본다.
function frGotOf(order, groupId) {
  const got = order.storeGot?.[groupId];
  return got === undefined ? frShipQtyOf(order, groupId) : Number(got);
}
// 수령 차이(매장이 받은 장수 ≠ 보낸 장수)는 더 이상 본사가 처리하지 않는다(2026-12-10 사용자: 이 항목 없애).
// 매장 재고는 매장이 실제로 넣은 장수로 늘고, 본사 화면 · 할 일 · 가맹점 안내에서 차이를 띄우지 않는다.
const FR_RECEIVE_DIFF_ON = false;
function frReceiveDiff(order) {
  if (!FR_RECEIVE_DIFF_ON) return 0;
  if (order.status !== "done" || !order.storeGot) return 0;
  return order.lines.reduce((sum, line) => sum + Math.abs(frGotOf(order, line.artistId) - frShipQtyOf(order, line.artistId)), 0);
}
function frMonth() { return frDay().slice(0, 7); }

function frNextOrderId() {
  const prefix = `PO-${frDay().slice(2).replaceAll("-", "")}-`;
  const used = fr.orders.filter((order) => order.id.startsWith(prefix) && (!order.splitRoot || order.splitRoot === order.id)).length;
  return `${prefix}${String(used + 1).padStart(2, "0")}`;
}

/* ---------- 포카 결제(매입, 2026-12-10 사용자) ----------
   본사가 포카에 낸 돈. 발주 하나만 따로 결제할 수도, 여러 가맹점 발주를 한 번에 결제할 수도 있어서
   '결제 한 건'을 따로 두고 묶은 발주 번호를 단다. fr.supplierPays = [{ id, on, amount, memo, orderIds, at }]
   발주 하나의 매입 몫 = 결제 금액 × (그 발주 금액 ÷ 묶은 발주 금액 합). 그룹마다 단가가 달라 장수가 아니라 금액 비율로 나눈다.
   발주 이익 = 발주 금액 − 매입 몫 − 배송비(본사 부담). */
function frSupplierPays() { return fr.supplierPays || (fr.supplierPays = []); }
function frPaysOfOrder(order) { return frSupplierPays().filter((pay) => pay.orderIds.includes(order.id)); }
function frPayShare(pay, order) {
  const orders = pay.orderIds.map((id) => fr.orders.find((item) => item.id === id)).filter(Boolean);
  const sum = orders.reduce((total, item) => total + Number(item.total || 0), 0);
  if (!sum) return Math.round(Number(pay.amount || 0) / Math.max(1, orders.length));
  return Math.round(Number(pay.amount || 0) * Number(order.total || 0) / sum);
}
function frOrderCost(order) {
  const pays = frPaysOfOrder(order);
  return pays.length ? pays.reduce((total, pay) => total + frPayShare(pay, order), 0) : null;
}
function frOrderProfit(order) {
  const cost = frOrderCost(order);
  return cost === null ? null : Number(order.total || 0) - cost - Number(order.shipCost || 0);
}
function frNextPayId(on) {
  const prefix = `SP-${on.slice(2).replaceAll("-", "")}-`;
  // 지운 번호를 다시 쓰지 않게 '가장 큰 번호 + 1'
  const top = frSupplierPays().filter((pay) => pay.id.startsWith(prefix)).reduce((max, pay) => Math.max(max, Number(pay.id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(top + 1).padStart(2, "0")}`;
}
function frAddSupplierPay({ on, amount, memo, orderIds }) {
  const pay = { id: frNextPayId(on), on, amount, memo, orderIds, at: frNow() };
  frSupplierPays().push(pay);
  return pay;
}
// 포카에 낼 수 있는(주문 확인 뒤 · 반려·취소 아님) 발주
function frPayableOrders() { return fr.orders.filter((order) => !frClosed(order) && order.status !== "requested"); }
// 입력 중인 결제. 목록에 더 이상 없는 발주(반려 · 취소 등)는 체크에서 뺀다.
function frPokaiDraft() {
  const draft = frUi.pokaiDraft || (frUi.pokaiDraft = { on: frDay(), amount: "", memo: "", ids: [], advance: true });
  const ok = new Set(frPayableOrders().map((order) => order.id));
  draft.ids = draft.ids.filter((id) => ok.has(id));
  return draft;
}
function frPokaiHint() {
  const draft = frPokaiDraft();
  const checked = fr.orders.filter((order) => draft.ids.includes(order.id)).reduce((total, order) => total + Number(order.total || 0), 0);
  const amount = Number(draft.amount || 0);
  if (!draft.ids.length) return "고르면 발주마다 얼마 남았는지 발주 상세에 나와요.";
  return `고른 발주 ${draft.ids.length}건 · 받을 돈 <b>${frKrw(checked)}</b>${amount ? ` − 포카 결제 ${frKrw(amount)} = <b>${frKrw(checked - amount)}</b> (택배비 빼기 전)` : ""}`;
}
/* 포카 주문(2026-12-10 사용자: 가맹점마다 발주가 따로 와도 본사는 그룹별로 합쳐 한 번에 주문한다).
   '포카 주문 대기'(confirmed) 발주를 그룹별 합계로 보여 주고, 고른 발주를 한 번에 '본사 입고 대기'로 넘긴다.
   결제 금액을 적으면 포카 결제 1건으로 같이 묶인다. */
function frPocaPick() {
  const list = fr.orders.filter((order) => order.status === "confirmed");
  const ids = new Set(list.map((order) => order.id));
  if (!frUi.pocaPick) frUi.pocaPick = [...ids];
  frUi.pocaPick = frUi.pocaPick.filter((id) => ids.has(id));
  // 새로 들어온 발주는 기본으로 고른다
  (frUi.pocaSeen || []).length !== ids.size && list.forEach((order) => { if (!(frUi.pocaSeen || []).includes(order.id) && !frUi.pocaPick.includes(order.id)) frUi.pocaPick.push(order.id); });
  frUi.pocaSeen = [...ids];
  return { list, picked: list.filter((order) => frUi.pocaPick.includes(order.id)) };
}
function frPocaTotals(orders) {
  const byGroup = new Map();
  orders.forEach((order) => order.lines.forEach((line) => {
    const row = byGroup.get(line.artistId) || { id: line.artistId, qty: 0, stores: new Map() };
    row.qty += Number(line.qty || 0);
    row.stores.set(order.franchiseId, (row.stores.get(order.franchiseId) || 0) + Number(line.qty || 0));
    byGroup.set(line.artistId, row);
  }));
  return [...byGroup.values()].sort((a, b) => b.qty - a.qty);
}
function frRenderPoca(seg) {
  const { list, picked } = frPocaPick();
  const rows = frPocaTotals(picked);
  const total = rows.reduce((sum, row) => sum + row.qty, 0);
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${seg}
      <div class="actions"><button class="text-btn" type="button" data-fr="supplier-excel" ${list.length ? "" : "disabled"}>엑셀</button></div>
    </div>
    <p class="hint">가맹점 발주를 <b>그룹별로 합친 장수</b>예요. 이 장수대로 포카에 한 번에 주문해요.</p>
    <div class="table-wrap"><table class="order-table fr-table fr-poca-table">
      <thead><tr><th>그룹</th><th class="num">포카에 주문할 장수</th><th>가맹점별</th></tr></thead>
      <tbody>${rows.map((row) => `<tr><td><b>${esc(frGroupName(row.id))}</b></td><td class="num"><b>${frNum(row.qty)}장</b></td>
        <td class="dim">${[...row.stores].map(([storeId, qty]) => `${esc(frStoreName(storeId))} ${frNum(qty)}`).join(" · ")}</td></tr>`).join("")
        || `<tr><td class="empty" colspan="3">${list.length ? "주문할 발주를 오른쪽에서 골라요." : "포카에 주문할 발주가 없어요. 발주를 확인하면 여기로 와요."}</td></tr>`}</tbody>
      ${rows.length ? `<tfoot><tr><td>합계 ${rows.length}그룹</td><td class="num"><b>${frNum(total)}장</b></td><td class="dim">발주 ${picked.length}건 · 가맹점 ${new Set(picked.map((order) => order.franchiseId)).size}곳</td></tr></tfoot>` : ""}
    </table></div>`;
  document.getElementById("detail").innerHTML = `
    ${UI.box(`
      <h3>포카에 주문하기</h3>
      <p class="hint">빼고 싶은 발주는 체크를 풀어요.</p>
      <div class="fr-pokai-list">${list.map((order) => `<label class="fr-pokai-item"><input type="checkbox" data-fr-poca-id="${esc(order.id)}" ${frUi.pocaPick.includes(order.id) ? "checked" : ""} />
        <span class="fr-pokai-item-main"><b>${esc(frStoreName(order.franchiseId))}</b><small>${esc(order.id)} · ${order.lines.map((line) => `${esc(frGroupName(line.artistId))} ${frNum(line.qty)}`).join(", ")}</small></span>
        <span class="fr-pokai-item-side"><b>${frQty(order)}장</b></span></label>`).join("") || `<p class="empty">없어요.</p>`}</div>
      <div class="fr-form">
        <label>주문일<input id="fr-poca-on" type="date" value="${frDay()}" max="${frDay()}" /></label>
        <label>포카 결제 금액 (선택)<input id="fr-poca-cost" type="number" min="0" inputmode="numeric" placeholder="원 · 나중에 적어도 돼요" /></label>
        <label class="span-2">메모<input id="fr-poca-memo" placeholder="담당자, 도착 예정일" /></label>
      </div>
      <button class="save wide" type="button" data-fr="poca-order" ${picked.length ? "" : "disabled"}>포카에 ${frNum(total)}장 주문했어요</button>
      <small class="dim">누르면 고른 발주 ${picked.length}건이 '본사 입고 대기'로 넘어가요.</small>
    `, ` fr-poca-side`)}`;
}

function frRenderPokai(seg) {
  const month = frUi.pokaiMonth || frDay().slice(0, 7);
  const pays = frSupplierPays().filter((pay) => pay.on.startsWith(month)).sort((a, b) => b.on.localeCompare(a.on) || b.id.localeCompare(a.id));
  // 한 달 단위로 단순하게(2026-12-10 사용자): 그달 가맹 발주 금액(발주일 · 확인한 발주) − 그달 포카 결제(결제일) − 그달 배송비(출고일).
  // 결제한 달과 발주한 달이 어긋날 수 있다. 발주별 정확한 이익은 결제에 발주를 묶었을 때 발주 상세에서 본다.
  const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);
  const payTotal = sum(pays, (pay) => Number(pay.amount || 0));
  const monthOrders = frPayRows(month);
  const sales = sum(monthOrders, (order) => Number(order.total || 0));
  const ship = sum(fr.orders.filter((order) => (order.shippedOn || "").startsWith(month)), (order) => Number(order.shipCost || 0));
  // 처음엔 아무것도 체크하지 않는다(체크된 채로 저장하면 다른 발주까지 주문 완료로 넘어가던 문제, 코드 리뷰 2026-12-10).
  const draft = frPokaiDraft();
  const candidates = frPayableOrders().sort((a, b) => (a.status === "confirmed" ? 0 : 1) - (b.status === "confirmed" ? 0 : 1) || b.requestedOn.localeCompare(a.requestedOn));
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${seg}</div>
    <div class="ofilters"><label>결제 월<input type="month" data-fr-pokai-month value="${esc(month)}" /></label></div>
    <p class="otodo"><b>포카 결제</b> 본사가 포카에 돈을 낼 때마다 한 줄씩 적어요. 그러면 이번 달에 가맹점에서 받은 돈에서 얼마가 남았는지 아래에 나와요.</p>
    <div class="stats mini fr-pokai-stats">
      <div class="stat"><span>가맹 발주 금액</span><b>${frKrw(sales)}</b><small class="dim">가맹점에서 받을 돈 · ${monthOrders.length}건</small></div>
      <div class="stat"><span>− 포카 결제</span><b>${frKrw(payTotal)}</b><small class="dim">포카 결제건 · ${pays.length}건</small></div>
      <div class="stat"><span>− 본사>가맹점 택배비</span><b>${frKrw(ship)}</b><small class="dim">본사가 낸 택배비 · 출고일 기준</small></div>
      <div class="stat"><span>= 이번 달 남은 돈</span><b class="${sales - payTotal - ship < 0 ? "fr-bad" : ""}">${frKrw(sales - payTotal - ship)}</b><small class="dim">받을 돈 − 포카 결제 − 택배비</small></div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>결제번호</th><th>결제일</th><th class="num">금액</th><th>어느 발주 결제인지</th><th>메모</th><th></th></tr></thead>
        <tbody>${pays.map((pay) => `<tr><td class="id">${esc(pay.id)}</td><td>${esc(pay.on)}</td><td class="num"><b>${frKrw(pay.amount)}</b></td>
          <td class="fr-pokai-linked">${(() => {
            // 표에는 발주 수만 짧게(2026-12-10 사용자: 가맹점을 다 늘어놓아 표가 옆으로 길어졌다). 누르면 펼쳐서 본다.
            if (!pay.orderIds.length) return `<span class="dim">—</span>`;
            const items = pay.orderIds.map((id) => { const order = fr.orders.find((item) => item.id === id); return `<li><a href="#" data-fr-open-order="${esc(id)}">${esc(id)}</a>${order ? `<small>${esc(frStoreName(order.franchiseId))} · ${frKrw(frPayShare(pay, order))}</small>` : ""}</li>`; }).join("");
            return `<details><summary>발주 ${pay.orderIds.length}건</summary><ul>${items}</ul></details>`;
          })()}</td>
          <td>${pay.memo ? esc(pay.memo) : `<span class="dim">—</span>`}</td><td>${frUi.pokaiDelArm === pay.id ? `<button class="text-btn fr-bad" type="button" data-fr="pokai-del" data-id="${esc(pay.id)}">정말 삭제</button> <button class="text-btn" type="button" data-fr="pokai-del-cancel">그만두기</button>` : `<button class="text-btn" type="button" data-fr="pokai-del-arm" data-id="${esc(pay.id)}">삭제</button>`}</td></tr>`).join("") || `<tr><td class="empty" colspan="6">이 달에 적은 포카 결제가 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  document.getElementById("detail").innerHTML = `
    ${UI.box(`
      <h3>포카 결제 적기</h3>
      <div class="fr-form">
        <label>결제일<input type="date" data-fr-pokai="on" value="${esc(draft.on)}" max="${frDay()}" /></label>
        <label>결제 금액 (원)<input type="number" min="0" data-fr-pokai="amount" value="${esc(draft.amount)}" placeholder="포카에 낸 돈" /></label>
        <label class="span-2">메모<input data-fr-pokai="memo" value="${esc(draft.memo)}" placeholder="입금 방법, 담당자" /></label>
      </div>
      <h4 class="fr-pokai-sub">어느 발주 결제인지 <small>골라도 되고 안 골라도 돼요</small></h4>
      <p class="hint" data-fr-pokai-hint>${frPokaiHint()}</p>
      <div class="fr-pokai-list">${candidates.map((order) => {
        const has = frPaysOfOrder(order).length;
        return `<label class="fr-pokai-item"><input type="checkbox" data-fr-pokai-id="${esc(order.id)}" ${draft.ids.includes(order.id) ? "checked" : ""} />
          <span class="fr-pokai-item-main"><b>${esc(order.id)}</b><small>${esc(frStoreName(order.franchiseId))} · ${frQty(order)}장 · ${frKrw(order.total)}</small></span>
          <span class="fr-pokai-item-side">${frBadge(order.status)}${has ? `<small class="dim">이미 결제 적음</small>` : ""}</span></label>`;
      }).join("") || `<p class="empty">묶을 발주가 없어요.</p>`}</div>
      <label class="fr-check fr-pokai-advance"><input type="checkbox" data-fr-pokai="advance" ${draft.advance ? "checked" : ""} /><span><span>고른 발주 중 '포카 주문 대기'인 건 <b>주문 완료</b>로 같이 넘기기</span><small>주문일은 결제일로 적혀요</small></span></label>
      <button class="save wide" type="button" data-fr="pokai-save">결제 저장</button>
    `, ` fr-pokai-new`)}`;
}

function frSheet(filename, sheets) {
  const body = sheets.map(({ name, rows }) => `<Worksheet ss:Name="${esc(name)}"><Table>${rows.map((row) => xmlRow(row.map(String))).join("")}</Table></Worksheet>`).join("");
  downloadText(filename, "application/vnd.ms-excel", `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${body}
</Workbook>`);
}

/* ---------- app.js가 부르는 연결점 ---------- */

/* ---------- 본사 직원 권한(2026-12-11 사용자: 본사 아이디 권한 따로) ----------
   admin(최고 관리자)은 전부. 본사 직원(fr.hqUsers)은 고른 영역만 메뉴가 보이고 들어갈 수 있다. 대시보드는 모두.
   money(금액 보기) = 앱 매입 기록 · 포카 결제 · 대시보드 앱 매입 금액. 본사 계정 관리는 admin만.
   fr.hqUsers = [{ id, loginId, name, status: pending|active|inactive, perms: [영역], tempPw, pwHash, invite, createdOn, lastLogin }] */
const HQ_AREAS = [
  { id: "app_stock", label: "앱 재고 관리", menus: ["intake"] },
  { id: "app_orders", label: "앱 주문 관리", menus: ["orders", "ship", "track"] },
  { id: "franchise", label: "가맹점 (발주 · 매장 · 공지 · 계약)", menus: ["fr-orders", "fr-supply", "fr-stores", "fr-stock", "fr-sales", "fr-notice", "sales-cal"] },
  { id: "goods", label: "상품 (가수 · 카드 · 판매 상품 · 인기)", menus: ["category", "cards", "bundles", "popular", "pack", "draw-rule"] },
  { id: "look", label: "앱 꾸미기 (화면 · 배너 · 공지)", menus: ["app-display", "banner", "notice"] },
  { id: "setting", label: "설정 (배송 정책 · 삭제한 내역)", menus: ["policy", "trash"] },
  { id: "money", label: "금액 보기 (앱 매입 · 포카 결제)", menus: [] },
];
function frHqUser() { return frSession?.kind === "hq" && frSession.userId ? (fr.hqUsers || []).find((user) => user.id === frSession.userId) || null : null; }
function hqMaster() { return frSession?.kind === "hq" && !frSession.userId; }
function hqCan(area) { if (frIsStore()) return false; const user = frHqUser(); return !user || (user.perms || []).includes(area); }
function hqCanMenu(menu) {
  if (menu === "hq-users") return hqMaster();
  const area = HQ_AREAS.find((item) => item.menus.includes(menu));
  return !area || hqCan(area.id);
}
function frGuardScreen() {
  if (!frIsStore() && !hqCanMenu(screen)) screen = "dash";
  if (frIsStore() && !FR_MY_SCREENS.includes(screen)) screen = "my-dash";
  if (!frIsStore() && FR_MY_SCREENS.includes(screen)) screen = "dash";
  if (screen === "my-all" && !frMulti()) screen = frIsOwnerProfile() ? "my-stores" : "my-dash";
  // 기기에 가수를 정한 매장은 판매 입력도 기기 관리 카드에서 한다(2026-12-10).
  // 판매 입력은 모든 매장이 기기 관리 카드에서 한다(2026-12-10 사용자: 그룹별 판매 입력 메뉴 정리).
  if (screen === "my-sales" && frIsStore()) { screen = "my-machines"; frUi.mDate = frUi.salesDate || frDay(); }
  if (screen === "my-stores" && !frIsOwnerProfile()) screen = "my-dash";
  if (screen === "my-notice" && !frIsOwnerProfile()) screen = "my-dash";
  if (frRole === "__none") screen = "my-stores";
}
function frOwns(name) { return FR_HQ_SCREENS.includes(name) || FR_MY_SCREENS.includes(name); }
function frTitle(name) {
  const keys = { "my-dash": "nav_dash", "my-order": "nav_order", "my-ship": "nav_ship", "my-stock": "nav_stock", "my-sales": "nav_sales" };
  return keys[name] ? ft(keys[name]) : FR_TITLES[name];
}
function frHasPanel(name) {
  if (name === "fr-orders") return frUi.orderTab === "list" || frUi.orderTab === "pokai" || frUi.orderTab === "poca";
  return ["fr-stock", "fr-sales", "my-ship"].includes(name);
}
function frPaintRole() {
  setTimeout(frPaintBell, 0); // 종(공지)도 계정 · 매장이 바뀔 때 같이 다시 그린다
  const store = frMe();
  const multi = frMulti();
  document.querySelectorAll("[data-role]").forEach((node) => {
    // 매장이 아직 없는 대표는 '내 매장'(→ 매장 · 계정 관리)만. 메뉴를 줄이며 my-stores 버튼이 빠져 메뉴가 비던 문제(2026-12-10).
    const noStore = frRole === "__none" && node.dataset.menu !== "my-all";
    node.hidden = node.dataset.role !== (frIsStore() ? "store" : "hq") || (node.dataset.multi !== undefined && !multi) || (node.dataset.ownerOnly !== undefined && !frIsOwnerProfile()) || noStore;
  });
  // 본사 직원 권한(2026-12-11): 권한 없는 메뉴는 숨기고, 안의 메뉴가 다 숨은 묶음도 숨긴다.
  if (!frIsStore()) {
    document.querySelectorAll('#admin-nav [data-menu]').forEach((node) => { if (node.closest("[data-role]")?.dataset.role === "hq" || node.dataset.role === "hq") node.hidden = node.hidden || !hqCanMenu(node.dataset.menu); });
    document.querySelectorAll("#admin-nav [data-nav-sub]").forEach((sub) => {
      const empty = ![...sub.querySelectorAll("[data-menu]")].some((node) => !node.hidden);
      sub.hidden = sub.hidden || empty;
      const group = document.querySelector(`[data-nav-group="${sub.dataset.navSub}"]`);
      if (group) group.hidden = group.hidden || empty;
    });
  }
  document.querySelectorAll("[data-i18n]").forEach((node) => { const icon = node.querySelector(":scope > .ico"); node.textContent = ft(node.dataset.i18n); if (icon) node.prepend(icon); });
  const kicker = document.querySelector("#admin-nav .kicker");
  // 누가 보는지 먼저(2026-12-10 사용자: 1호점인데 2·3호점이 보여 헷갈림 → 대표 계정이면 '대표' 표시).
  if (kicker) {
    const ownerOf = frSession?.kind === "owner" ? frOwner(frSession.id) : null;
    kicker.innerHTML = !frIsStore() ? `<span class="fr-id-row"><span class="fr-role-chip is-hq">${frHqUser() ? "본사 직원" : "본사"}</span><b>${esc(frHqUser()?.loginId || "admin")}</b></span>`
      : frIsOwnerProfile() ? `<span class="fr-id-row"><span class="fr-role-chip">대표 아이디</span><b>${esc(ownerOf?.loginId || ownerOf?.name || "")}</b>${ownerOf?.name && ownerOf.name !== ownerOf.loginId ? `<small class="dim">${esc(ownerOf.name)}</small>` : ""}</span>${store ? `<span class="fr-kicker-store"><small>지금 보는 매장</small>${esc(store.name)}</span>` : ""}`
      : `<span class="fr-id-row"><span class="fr-role-chip is-store">매장 아이디</span><b>${esc(store?.loginId || "")}</b></span><span class="fr-kicker-store"><small>내 매장</small>${esc(store?.name || "")}</span>`;
  }
  const select = document.getElementById("fr-role");
  if (select) {
    const stores = frAccountStores();
    select.closest("label").hidden = stores.length < 2;
    select.innerHTML = stores.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
    select.value = frRole;
  }
  const who = document.getElementById("fr-who");
  if (who) {
    const owner = frSession?.kind === "owner" ? frOwner(frSession.id) : null;
    who.textContent = !frSession ? "" : frSession.byHq ? `본사에서 보는 중 · ${frOwner(frSession.id)?.loginId || ""} (대표)` : frSession.kind === "hq" ? (frHqUser() ? `본사 직원 · ${frHqUser().name || frHqUser().loginId}` : "본사 관리자") : frIsOwnerProfile() ? `가맹 대표 · ${owner?.name || owner?.loginId || ""}` : `매장 · ${store?.name || ""}`;
    who.classList.toggle("is-store", frIsStore());
    // 가맹 대표 · 매장 계정은 왼쪽 계정 상자(대표 아이디 · 매장 아이디)와 같은 내용이라 위쪽 표시를 숨긴다(2026-12-11 사용자). 본사가 대표 화면을 볼 때만 남긴다.
    who.hidden = !!frSession && frSession.kind !== "hq" && !frSession.byHq;
  }
  const back = document.querySelector("[data-fr='back-hq']");
  if (back) back.hidden = !frSession?.byHq;
  frPaintLogin();
}
function frPaintLogin() {
  const box = document.getElementById("login");
  if (!box) return;
  const setup = frPicking();
  box.hidden = Boolean(frSession) && !setup;
  document.body.classList.toggle("logged-out", !frSession || setup);
  document.getElementById("login-form").hidden = setup;
  const setupBox = document.getElementById("profile-pick");
  setupBox.hidden = !setup;
  // 계정이 바뀌면 다시 그린다(다른 아이디로 다시 들어왔을 때 예전 계정 화면이 남지 않게).
  const setupKey = setup ? `${frSession.kind}:${frSession.id || frSession.storeId || frSession.userId}` : "";
  if (setup && setupBox.querySelector("#setup-form")?.dataset.account !== setupKey) setupBox.innerHTML = frSetupHtml().replace('id="setup-form"', `id="setup-form" data-account="${esc(setupKey)}"`);
  const demo = document.getElementById("login-demo");
  if (demo) {
    // 로그인 화면에는 예시 아이디만 보인다(2026-12-10: 테스트하다 만든 owner3 같은 계정이 섞여 헷갈렸다).
    const owners = (fr.owners || []).filter((owner) => FR_DEMO_IDS.includes(owner.loginId) && owner.status !== "inactive");
    const idBtn = (loginId, label, account) => {
      const pending = account && (account.status === "pending" || account.accountStatus === "pending");
      return `<button type="button" class="login-demo-id" data-login-demo="${esc(loginId)}" data-login-temp="${pending ? esc(account.tempPw || "") : ""}">${esc(loginId)}</button><small>${esc(label)}${pending ? ` · 초기 비번 ${esc(account.tempPw || "")}` : account?.pwHash ? " · 정한 비번" : ""}</small>`;
    };
    demo.innerHTML = `<span class="dim">예시 아이디예요. 누르면 바로 들어가요.</span>
      <span class="login-demo-row">${idBtn("admin", "본사 관리자 · 전체")}</span>
      ${(fr.hqUsers || []).filter((user) => user.loginId === "staff01" && user.status !== "inactive").map((user) => `<span class="login-demo-row">${idBtn(user.loginId, "본사 일반 관리자 · 고른 메뉴만", user)}</span>`).join("")}
      ${owners.map((owner) => {
        const stores = fr.franchises.filter((store) => store.ownerId === owner.id && FR_DEMO_IDS.includes(store.loginId));
        const own = fr.franchises.filter((store) => store.ownerId === owner.id).length;
        return `<span class="login-demo-row">${idBtn(owner.loginId, own ? `가맹 대표 · 매장 ${own}곳` : "가맹 대표 · 매장 없음", owner)}${stores.map((store) => `<span class="login-demo-sub">└ ${idBtn(store.loginId, store.name, store)}</span>`).join("")}</span>`;
      }).join("")}`;
  }
}
function frSetupHtml() {
  const owner = frSession.kind === "owner" ? frOwner(frSession.id) || {} : null;
  const store = frSession.kind === "store" ? frStore(frSession.storeId) : null;
  const hqUser = frSession.kind === "hq" ? frHqUser() : null;
  const loginId = owner ? owner.loginId : hqUser ? hqUser.loginId : store?.loginId || "";
  // 첫 로그인 화면(2026-12-10 사용자: 글자만 나열돼 있었다) → 카드 · 계정 상자 · 단계 · 칸 아래 실시간 체크.
  const field = (name, label, attrs = "", help = "") => `
      <label class="setup-field"><span>${label}</span><input name="${name}" ${attrs} />${help}</label>`;
  return `
    <form class="setup-card" id="setup-form" autocomplete="off">
      <p class="setup-brand">포토카드 관리자 페이지</p>
      <div class="setup-steps"><span class="done"><b>✓</b>${frSession.invite ? "초대 링크로 들어옴" : "초기 비밀번호로 로그인"}</span><i></i><span class="on"><b>2</b>새 비밀번호${owner ? " · 내 정보" : ""}</span><i></i><span><b>3</b>시작</span></div>
      <div class="setup-head">
        <h1>${owner ? "새 비밀번호와 내 정보" : "새 비밀번호 정하기"}</h1>
        <p>${frSession.invite ? (owner ? "앞으로 쓸 비밀번호를 정하고 가맹 대표 정보를 넣어 주세요. 초대 링크는 한 번만 써요." : "앞으로 쓸 비밀번호를 정해 주세요. 초대 링크는 한 번만 써요.") : owner ? "본사가 알려 준 초기 비밀번호는 이번 한 번만 써요. 앞으로 쓸 비밀번호를 정하고 가맹 대표 정보를 넣어 주세요." : "대표가 알려 준 초기 비밀번호는 이번 한 번만 써요. 앞으로 쓸 비밀번호를 정해 주세요."}</p>
      </div>
      <div class="setup-account">
        <span class="fr-role-chip${owner ? "" : hqUser ? " is-hq" : " is-store"}">${owner ? "대표 아이디" : hqUser ? "본사 직원 아이디" : "매장 아이디"}</span>
        <b>${esc(loginId)}</b>
        ${store ? `<small>${esc(store.name)}</small>` : ""}
      </div>
      <fieldset class="setup-group">
        <legend>비밀번호</legend>
        <label class="setup-field"><span>새 비밀번호</span>
          <span class="setup-pw"><input name="pw" type="password" autocomplete="new-password" required /><button type="button" class="setup-eye" data-setup-eye aria-label="비밀번호 보기">보기</button></span>
        </label>
        <label class="setup-field"><span>새 비밀번호 확인</span><input name="pw2" type="password" autocomplete="new-password" required /></label>
        <ul class="setup-rules">
          <li data-rule="len">8자 이상</li>
          <li data-rule="same">두 칸이 같아요</li>
          ${frSession.invite ? "" : `<li data-rule="temp">초기 비밀번호와 달라요</li>`}
        </ul>
      </fieldset>
      ${owner ? `
      <fieldset class="setup-group">
        <legend>가맹 대표 정보 <small>본사가 연락할 때 써요</small></legend>
        ${field("name", "이름", `value="${esc(owner.name || "")}" required`)}
        ${frPhone("연락처", 'name="phone"', owner.phone, "required")}
        ${field("email", "이메일", `type="email" value="${esc(owner.email || "")}" required`)}
      </fieldset>` : ""}
      <p class="login-error" data-setup-error></p>
      <button class="save setup-submit" type="submit">저장하고 시작하기</button>
      <button class="setup-logout" type="button" data-fr="logout">다른 아이디로 로그인</button>
    </form>`;
}
// 비밀번호 규칙을 입력하는 동안 바로 표시한다.
function frSetupRules(form) {
  const pw = form.elements.pw?.value || "";
  const pw2 = form.elements.pw2?.value || "";
  const account = frSession?.kind === "owner" ? frOwner(frSession.id) : frStore(frSession?.storeId);
  const ok = { len: pw.length >= 8, same: Boolean(pw) && pw === pw2, temp: Boolean(pw) && pw !== (account?.tempPw || "") };
  form.querySelectorAll("[data-rule]").forEach((li) => li.classList.toggle("ok", ok[li.dataset.rule]));
}
document.addEventListener("input", (event) => { const form = event.target.closest?.("#setup-form"); if (form) frSetupRules(form); });
document.addEventListener("click", (event) => {
  const eye = event.target.closest?.("[data-setup-eye]");
  if (!eye) return;
  const input = eye.parentElement.querySelector("input");
  input.type = input.type === "password" ? "text" : "password";
  eye.textContent = input.type === "password" ? "보기" : "숨기기";
});
// 합친 메뉴 안의 탭(2026-12-10 사용자: 메뉴가 너무 많다). 화면 맨 위에 붙인다.
function frSubTabs() {
  const sets = [
    [["my-order", "새 발주"], ["my-ship", "발주 내역 · 수령"]],
    frIsOwnerProfile() ? [frMulti() && ["my-all", "매장 현황"], ["my-stores", "매장 · 계정 관리"], ["my-notice", "매장 공지"]].filter(Boolean) : null,
    [["fr-stores", "가맹점 · 계정"], ["fr-stock", "매장 재고"], ["fr-sales", "기기 판매"], ["fr-notice", "매장 공지"]],
    [["fr-orders", "발주"], ["fr-supply", "발주 설정"]],
  ].filter(Boolean);
  const set = sets.find((list) => list.some(([key]) => key === screen));
  if (!set) return "";
  const count = (key) => key === "my-ship" ? frMyOrders().filter((order) => order.status === "shipped").length : 0;
  return `<div class="oseg fr-subtabs" role="tablist">${set.map(([key, label]) => `<button type="button" role="tab" class="${key === screen ? "on" : ""}" aria-selected="${key === screen}" data-menu="${key}">${esc(label)}${count(key) ? `<b>${count(key)}</b>` : ""}</button>`).join("")}</div>`;
}
function frRender() {
  if (frAutoReceive()) frSave();
  ({
    "sales-cal": frRenderSalesCal,
    "fr-stores": frRenderStores,
    "fr-orders": frRenderOrders,
    "fr-stock": frRenderStock,
    "fr-sales": frRenderSales,
    "fr-supply": frRenderSupply,
    "fr-notice": frRenderNotices,
    "hq-users": frRenderHqUsers,
    "my-all": frRenderMyAll,
    "my-stores": frRenderMyStores,
    "my-notice": frRenderNotices,
    "my-machines": frRenderMyMachines,
    "my-dash": frRenderMyDash,
    "my-order": frRenderMyOrder,
    "my-ship": frRenderMyShip,
    "my-stock": frRenderMyMachines, // 재고 현황은 기기 관리로 합침(2026-12-10)
    "my-sales": frRenderMySales,
  })[screen]?.();
  const tabs = frSubTabs();
  if (tabs) document.getElementById("main")?.insertAdjacentHTML("afterbegin", tabs);
  if (screen === "my-dash" && frMe()) document.getElementById("main")?.insertAdjacentHTML("afterbegin", frStoreNoticeStrip(frMe()));
  frPaintBell();
  // 모달은 화면 전체를 덮어야 해서 본문(main) 밖, body 바로 아래에 둔다.
  let root = document.getElementById("fr-modal-root");
  if (!root) { root = document.createElement("div"); root.id = "fr-modal-root"; document.body.append(root); }
  root.innerHTML = frNtcScreen() ? frNtcModal() : frMachineSettingsModal();
}
// 기기 설정 팝업(2026-12-11 사용자: 카드 안에서 펼치니 저장 위치가 애매하고 닫기가 중간에 있어 못 찾았다).
// 위: 제목 · ✕ / 가운데: 이름 · 가수 · 판매가 · 최대 장수 / 아래 오른쪽: [닫기] [설정 저장]. 직접 넣은 장수는 따로 한 칸.
function frMachineSettingsModal() {
  if (screen !== "my-machines" || !frUi.mGear) return "";
  const store = frMe();
  const machine = store && frMachines(store).find((item) => item.no === frUi.mGear);
  if (!machine?.groupId) return "";
  const now = frMachineNow(store.id, machine.no);
  const close = `data-fr-mset-close`;
  return `<div class="fr-modal" data-fr-mset-backdrop><div class="fr-modal-box fr-mset-modal" role="dialog" aria-modal="true" aria-label="${esc(frMachineLabel(machine))} 설정">
    <header class="fr-mset-mh">${frFace(machine.groupId, "fr-mc3-face")}<div><b>${machine.no}번 기기 설정</b><small class="dim">${esc(frGroupName(machine.groupId))} · 지금 ${now}장</small></div><button type="button" class="fr-bell-x" ${close} aria-label="닫기">✕</button></header>
    <section class="fr-mset-sec">
      <div class="fr-mset-form">
        <label><span>기기 이름</span><input data-fr-m-name="${machine.no}" value="${esc(machine.name || "")}" maxlength="12" placeholder="예: 입구, 계산대 옆" /></label>
        <label><span>가수</span><select data-fr-m-group="${machine.no}">${frMachineGroupOptions(machine.groupId)}</select></label>
        <label><span>판매가 <small class="dim">1장</small></span><input type="number" min="0" inputmode="numeric" data-fr-m-price-draft="${machine.no}" value="${Number(machine.price || 0) || ""}" placeholder="0" /></label>
        <label><span>최대 장수 <small class="dim">선택</small></span><input type="number" min="0" inputmode="numeric" data-fr-m-cap="${machine.no}" value="${Number(machine.cap || 0) || ""}" placeholder="안 정함" /></label>
      </div>
      <p class="hint">원하는 가수가 목록에 없나요? <button class="text-btn fr-areq-link" type="button" data-fr-areq="goto">가수 요청하기 ›</button></p>
      ${now > 0 ? `<p class="hint">가수를 바꾸면 지금 남은 ${esc(frGroupName(machine.groupId))} ${now}장은 0으로 정리돼요. 바꾸기 전에 오늘 판매 장수를 먼저 저장해 주세요.</p>` : ""}
      ${(machine.priceLog || []).length ? `<p class="hint">판매가 이력: ${(machine.priceLog || []).slice(-3).map((log) => `${frMoney(store, log.price)} (${esc(log.from.slice(5).replace("-", "/"))}부터)`).join(" → ")}</p>` : ""}
      <div class="fr-mset-acts"><button class="text-btn" type="button" ${close}>닫기</button><button class="save" type="button" data-fr="machine-meta-save">설정 저장</button></div>
    </section>
    <section class="fr-mset-sec fr-mset-fill">
      <h4>직접 넣은 장수 <small class="dim">발주 수령 말고 따로 넣었을 때 · 잘못 넣었으면 −</small></h4>
      <div class="fr-mset-fillrow"><input type="number" step="1" data-fr-m-addfill="${machine.no}" placeholder="장수" />
        ${Number(machine.cap) && Number(machine.cap) > now ? `<button class="text-btn" type="button" data-fr="machine-fill-full">가득 +${frNum(Number(machine.cap) - now)}장</button>` : ""}
        <button class="save" type="button" data-fr="machine-fill">입고 넣기</button></div>
    </section>
  </div></div>`;
}
document.addEventListener("click", (event) => {
  const t = event.target;
  if (!(t instanceof Element)) return;
  if (t.closest("[data-fr-mset-close]") || t.matches("[data-fr-mset-backdrop]")) { frUi.mGear = 0; render(); }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && frUi.mGear && document.querySelector("[data-fr-mset-backdrop]")) { frUi.mGear = 0; render(); }
});

/* ---------- 자동 수령(2026-12-11 사용자) ----------
   직원이 수령을 안 눌러도 재고가 무너지지 않게: 출고 후 N일(본사가 발주 설정에서 정함, 0 = 끔)이 지나도
   배송중이면 '발주한 그대로' 기기에 넣은 걸로 수령 처리한다. 자동 수령 표시를 남기고, 다르면 매장이 기기 설정의 '직접 넣은 장수'로 고친다.
   출고 후 FR_REMIND_DAYS일부터는 매장 할 일에 "며칠 뒤 자동 수령"을 알려 준다. */
const FR_REMIND_DAYS = 3;
function frAutoReceiveDays() { return fr.autoReceiveDays === undefined ? 7 : Number(fr.autoReceiveDays || 0); }
function frAutoReceive() {
  const days = frAutoReceiveDays();
  if (!days) return false;
  let changed = false;
  fr.orders.filter((order) => order.status === "shipped" && order.shippedOn && frDaysBetween(order.shippedOn, frDay()) >= days).forEach((order) => {
    const store = frStore(order.franchiseId);
    if (!store || store.deletedAt) return;
    const { machineRows, groupRows } = frReceivePlan(order);
    const got = {};
    const machineGot = {};
    machineRows.forEach((row) => {
      machineGot[row.machine.no] = (machineGot[row.machine.no] || 0) + row.qty;
      got[row.groupId] = (got[row.groupId] || 0) + row.qty;
      frMachineAddFill(store.id, row.machine, row.qty);
    });
    groupRows.forEach((row) => { got[row.groupId] = (got[row.groupId] || 0) + row.qty; });
    order.storeGot = got;
    if (machineRows.length) order.machineGot = machineGot;
    order.lines.forEach((line) => { if (got[line.artistId]) frMove(order.franchiseId, line.artistId, got[line.artistId], "발주 수령", `${order.id} · 자동 수령`, frStoreName(order.franchiseId)); });
    order.status = "done";
    order.doneOn = frDay();
    order.autoReceived = frNow();
    changed = true;
  });
  return changed;
}
// 출고 며칠째인지, 자동 수령까지 며칠 남았는지(매장 할 일 문구)
function frAutoReceiveNote(orders) {
  const days = frAutoReceiveDays();
  const oldest = orders.filter((order) => order.shippedOn).map((order) => frDaysBetween(order.shippedOn, frDay())).sort((a, b) => b - a)[0];
  if (oldest === undefined || oldest < FR_REMIND_DAYS) return "";
  return days ? `출고 ${oldest}일째 · ${Math.max(1, days - oldest)}일 뒤 발주한 그대로 자동 수령돼요` : `출고 ${oldest}일째 · 도착했으면 수령해 주세요`;
}

/* ---------- 본사 계정 관리(admin만) ---------- */
function frRenderHqUsers() {
  const users = fr.hqUsers || [];
  const open = users.find((user) => user.id === frUi.hqUserOpen);
  const status = (user) => user.status === "pending" ? UI.chip("첫 로그인 대기", "prep") : user.status === "inactive" ? UI.chip("멈춤", "warn") : UI.chip("사용 중", "done");
  const areaText = (user) => { const list = HQ_AREAS.filter((area) => (user.perms || []).includes(area.id)); return list.length ? list.map((area) => area.label.split(" (")[0]).join(" · ") : `<span class="dim">대시보드만</span>`; };
  document.getElementById("main").innerHTML = `
    <section class="hq-card">
      <h3>본사 직원 아이디 만들기</h3>
      <p class="hint">본사 직원마다 아이디를 따로 만들고, 볼 수 있는 메뉴를 골라요. admin(최고 관리자)은 모든 메뉴와 이 화면을 봐요. 대시보드는 누구나 봐요.</p>
      <div class="hq-new">
        <label>아이디<input id="hq-new-id" placeholder="영문 소문자 · 숫자 4~20자" maxlength="20" autocomplete="off" /></label>
        <label>이름<input id="hq-new-name" placeholder="예: 김배송" maxlength="20" /></label>
        <button class="save" type="button" data-hq="add">아이디 만들기</button>
      </div>
    </section>
    <section class="hq-card">
      <h3>본사 계정 <small class="dim">${users.length + 1}개</small></h3>
      <div class="table-wrap"><table class="order-table fr-table hq-table"><thead><tr><th>아이디</th><th>이름</th><th>볼 수 있는 메뉴</th><th>상태</th><th>최종 접속</th><th></th></tr></thead>
      <tbody>
        <tr><td><b>admin</b></td><td>최고 관리자</td><td>전체 + 본사 계정 관리</td><td>${UI.chip("사용 중", "done")}</td><td>—</td><td></td></tr>
        ${users.map((user) => `<tr class="${open?.id === user.id ? "on" : ""}"><td><b>${esc(user.loginId)}</b></td><td>${esc(user.name || "")}</td><td class="hq-areas">${areaText(user)}</td><td>${status(user)}</td><td>${esc(user.lastLogin || "—")}</td><td><button class="text-btn" type="button" data-hq-open="${esc(user.id)}">${open?.id === user.id ? "닫기" : "권한 · 설정"}</button></td></tr>`).join("")}
      </tbody></table></div>
    </section>
    ${open ? `<section class="hq-card">
      <h3>${esc(open.name || open.loginId)} <small class="dim">${esc(open.loginId)}</small> ${status(open)}</h3>
      <div class="hq-perms">${HQ_AREAS.map((area) => `<label class="hq-perm${area.id === "money" ? " is-money" : ""}"><input type="checkbox" data-hq-perm="${area.id}" ${(open.perms || []).includes(area.id) ? "checked" : ""} /><span>${esc(area.label)}</span></label>`).join("")}</div>
      <p class="hint">고르면 바로 저장돼요. 다음에 그 직원이 화면을 새로 열 때부터 적용돼요.</p>
      ${open.status === "pending" ? frInviteBox(open, `${open.name || open.loginId} 님의 본사 직원`) : ""}
      <div class="ochips">
        <button class="text-btn" type="button" data-hq="pw">${open.status === "pending" ? "초대 링크 다시 만들기" : "비밀번호 초기화 (초대 링크 새로 만들기)"}</button>
        <button class="text-btn" type="button" data-hq="toggle">${open.status === "inactive" ? "다시 사용하기" : "사용 멈추기"}</button>
      </div>
    </section>` : ""}`;
}
document.addEventListener("click", (event) => {
  if (screen !== "hq-users" || !hqMaster()) return;
  const t = event.target;
  const openBtn = t.closest("[data-hq-open]");
  if (openBtn) { frUi.hqUserOpen = frUi.hqUserOpen === openBtn.dataset.hqOpen ? "" : openBtn.dataset.hqOpen; frRerender(); return; }
  const btn = t.closest("[data-hq]");
  if (!btn) return;
  const user = (fr.hqUsers || []).find((item) => item.id === frUi.hqUserOpen);
  if (btn.dataset.hq === "add") {
    const loginId = document.getElementById("hq-new-id").value.trim().toLowerCase();
    const name = document.getElementById("hq-new-name").value.trim();
    if (!FR_ID_RULE.test(loginId)) { toast(FR_ID_RULE_TEXT); return; }
    if (frLoginTaken(loginId)) { toast("이미 있는 아이디예요"); return; }
    if (!name) { toast("이름을 적어요"); return; }
    fr.hqUsers = fr.hqUsers || [];
    const created = { id: `hq-${Date.now().toString(36)}`, loginId, name, status: "pending", perms: [], createdOn: frDay(), lastLogin: "" };
    frMakeInvite(created);
    fr.hqUsers.push(created);
    frUi.hqUserOpen = created.id;
    toast("아이디를 만들었어요. 볼 수 있는 메뉴를 고르고 초대 링크를 보내 주세요");
  } else if (!user) return;
  else if (btn.dataset.hq === "pw") { frMakeInvite(user); if (user.status !== "inactive") user.status = "pending"; delete user.pwHash; toast("새 초대 링크를 만들었어요. 이전 링크와 비밀번호는 못 써요"); }
  else if (btn.dataset.hq === "toggle") { user.status = user.status === "inactive" ? (user.pwHash ? "active" : "pending") : "inactive"; toast(user.status === "inactive" ? "사용을 멈췄어요. 이 아이디로 로그인할 수 없어요" : "다시 사용할 수 있어요"); }
  frSave();
  frRerender();
});
document.addEventListener("change", (event) => {
  const box = event.target.closest("[data-hq-perm]");
  if (!box || screen !== "hq-users" || !hqMaster()) return;
  const user = (fr.hqUsers || []).find((item) => item.id === frUi.hqUserOpen);
  if (!user) return;
  const set = new Set(user.perms || []);
  if (box.checked) set.add(box.dataset.hqPerm); else set.delete(box.dataset.hqPerm);
  user.perms = HQ_AREAS.map((area) => area.id).filter((id) => set.has(id));
  frSave();
  frRerender();
});

/* ---------- 매장 공지(2026-12-11 사용자: 매장마다 공지 · 개별 또는 전체 / 같은 날 요청서로 공지 관리 화면으로 확장) ----------
   데이터: fr.notices = [{ id, type: "normal"|"important"|"urgent", title, body, to: "all" | [storeId], at, author,
                           readBy: { storeId: at }, readWho: { storeId: "대표 · 이름" | "매장" } }]
   - 확인은 '매장 기준'이다: 대표와 직원이 같은 매장 공지를 확인해도 한 번만 센다. 한 매장 확인은 다른 매장에 영향 없음.
   - 화면에 들어온 것만으로는 확인 처리하지 않는다. [확인]을 눌러야 한다.
   - 예전 공지(type 없음)는 일반 공지로 본다. 외부 푸시 · 메일은 없다. */
const FR_NOTICE_TYPES = { normal: { label: "일반", tone: "" }, important: { label: "중요", tone: "caution" }, urgent: { label: "긴급", tone: "bad" } };
const FR_NOTICE_ORDER = { urgent: 0, important: 1, normal: 2 };
function frNoticeType(notice) { return FR_NOTICE_TYPES[notice.type] ? notice.type : "normal"; }
function frNoticeChip(notice) { const t = FR_NOTICE_TYPES[frNoticeType(notice)]; return UI.chip(`${t.label} 공지`, t.tone, "fr-ntc-type"); }
function frNoticeAt(at) { return String(at || "").slice(0, 16).replace("T", " "); }
function frNoticeBody(text) { return esc(text || "").replace(/\n/g, "<br>"); }
// 보낸 사람(2026-12-11 사용자: 기기 점검 같은 매장 운영 공지는 가맹 대표가 자기 매장에 보낸다): notice.from = "hq"(없으면 본사) | 대표 id.
// 대표의 '전체 매장' = 그 대표의 매장. 본사 화면에는 본사 공지만, 대표 화면에는 그 대표가 보낸 공지만 보인다.
function frNoticeFrom(notice) { return notice.from || "hq"; }
function frNoticeAllStores(notice) { const from = frNoticeFrom(notice); return fr.franchises.filter((store) => !store.deletedAt && (from === "hq" || store.ownerId === from)); }
function frNoticesFor(storeId) {
  return (fr.notices || []).filter((notice) => (notice.to === "all" ? frNoticeAllStores(notice).some((store) => store.id === storeId) : Array.isArray(notice.to) && notice.to.includes(storeId))).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// 전체 매장 공지의 대상 = 보낸 그때 있던 매장(나중에 생긴 매장은 받지만 집계는 보낸 때 기준이 헷갈리지 않게 지금 있는 매장으로 센다)
function frNoticeTargets(notice) { return notice.to === "all" ? frNoticeAllStores(notice).map((store) => store.id) : notice.to.filter((id) => frStore(id)); }
function frNoticeToText(notice) {
  if (notice.to === "all") return frNoticeFrom(notice) === "hq" ? "전체 매장" : "내 매장 전체";
  const names = notice.to.map(frStoreName);
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} 외 ${names.length - 2}곳` : names.join(", ");
}
function frNoticeReadCount(notice) { const targets = frNoticeTargets(notice); return { targets, read: targets.filter((id) => notice.readBy?.[id]).length }; }
function frWhoLabel() {
  if (!frSession || frSession.kind === "hq") return "본사";
  if (frSession.kind === "owner") return `대표${frOwner(frSession.id)?.name ? ` · ${frOwner(frSession.id).name}` : ""}`;
  return "매장";
}
// 공지 카드 한 장(본사 미리보기 · 매장 대시보드 같은 모양)
function frNoticeCard(notice, { read = false, preview = false } = {}) {
  const type = frNoticeType(notice);
  return `<article class="fr-ntc t-${type}${read ? " is-read" : ""}">
      <header><span class="fr-ntc-ico" aria-hidden="true">📢</span><span class="fr-ntc-from">${frNoticeFrom(notice) === "hq" ? "본사 공지" : "대표 공지"}</span>${frNoticeChip(notice)}<small class="dim">${esc(frNoticeAt(notice.at).slice(0, 10))}</small></header>
      <b class="fr-ntc-title">${esc(notice.title)}</b>
      ${notice.body ? `<p>${frNoticeBody(notice.body)}</p>` : ""}
      ${read ? "" : `<button class="text-btn fr-ntc-ok" type="button" ${preview ? "disabled" : `data-fr-notice-read="${esc(notice.id)}"`}>확인했어요</button>`}
    </article>`;
}
/* 공지 알림 종(2026-12-11 사용자: 공지가 쌓이면 대시보드 위가 계속 커진다 → 종 모양에 넣기).
   위쪽 바의 🔔 + 안 읽은 수. 누르면 목록이 펼쳐지고, 줄을 누르면 내용, '확인'을 눌러야 읽음(들어오기만 해선 안 읽음).
   대시보드에는 안 읽은 긴급 공지만 한 줄로 남긴다. */
function frNoticeSorted(store) {
  const list = frNoticesFor(store.id);
  const unread = list.filter((notice) => !notice.readBy?.[store.id]).sort((a, b) => FR_NOTICE_ORDER[frNoticeType(a)] - FR_NOTICE_ORDER[frNoticeType(b)] || String(b.at).localeCompare(String(a.at)));
  const read = list.filter((notice) => notice.readBy?.[store.id]).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { unread, read };
}
// 공지 한 건(2026-12-11 요청서): 위 메타 줄(유형 · 보낸 곳 · 날짜) → 제목 줄. 안 읽음은 오른쪽 점, 접힌 줄은 오른쪽 ›.
// 펼치면 배경이 조금 밝아지고 내용 · [확인했어요]가 나온다. 왼쪽 색 막대는 쓰지 않는다.
function frNoticeLine(notice, { read = false, open = false, preview = false } = {}) {
  const t = FR_NOTICE_TYPES[frNoticeType(notice)];
  const chevron = `<svg class="fr-nl-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
  return `<details class="fr-nl t-${frNoticeType(notice)}${read ? " is-read" : ""}" data-ntc-id="${esc(notice.id)}"${open ? " open" : ""}>
    <summary>
      <span class="fr-nl-meta">${UI.chip(t.label, t.tone, "fr-nl-type")}<span>${frNoticeFrom(notice) === "hq" ? "본사" : "대표"}</span><span aria-hidden="true">·</span><span>${esc(frNoticeAt(notice.at).slice(0, 10).replaceAll("-", "."))}</span></span>
      <span class="fr-nl-title">${esc(notice.title)}</span>
      <span class="fr-nl-side">${read ? "" : `<i class="fr-nl-dot" aria-label="안 읽음"></i>`}${chevron}</span>
    </summary>
    <div class="fr-nl-body">${notice.body ? `<p>${frNoticeBody(notice.body)}</p>` : ""}${read ? `<span class="fr-nl-done">✓ 확인함</span>` : `<button class="save fr-nl-ok" type="button" ${preview ? "disabled" : `data-fr-notice-read="${esc(notice.id)}"`}>확인했어요</button>`}</div>
  </details>`;
}
function frPaintBell() {
  const bell = document.getElementById("fr-bell");
  const store = frIsStore() ? frMe() : null;
  let pop = document.getElementById("fr-bell-pop");
  if (!bell) return;
  bell.hidden = !store;
  if (!store) { frUi.bellOpen = false; pop?.remove(); return; }
  const { unread, read } = frNoticeSorted(store);
  const urgent = unread.some((notice) => frNoticeType(notice) === "urgent");
  bell.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>${unread.length ? `<b class="fr-bell-n${urgent ? " is-urgent" : ""}">${unread.length > 99 ? "99+" : unread.length}</b>` : ""}`;
  bell.setAttribute("aria-label", `공지 ${unread.length ? `안 읽은 ${unread.length}건` : "새 공지 없음"}`);
  bell.setAttribute("aria-expanded", String(Boolean(frUi.bellOpen)));
  bell.classList.toggle("on", Boolean(frUi.bellOpen));
  if (!frUi.bellOpen) { pop?.remove(); return; }
  if (!pop) { pop = document.createElement("div"); pop.id = "fr-bell-pop"; pop.className = "fr-bell-pop"; document.body.append(pop); }
  const r = bell.getBoundingClientRect();
  pop.style.top = `${Math.round(r.bottom + 8)}px`;
  pop.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
  const filter = frUi.bellFilter === "unread" ? "unread" : "all";
  const shown = filter === "unread" ? unread : [...unread, ...read];
  pop.innerHTML = `<div class="fr-bell-h">
      <b>공지사항</b>${unread.length ? `<span class="fr-bell-badge">${unread.length}</span>` : ""}
      <button type="button" class="fr-bell-x" data-fr-bell-close aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </div>
    <div class="fr-bell-f oseg" role="tablist" aria-label="공지 거르기">
      <button type="button" role="tab" class="${filter === "all" ? "on" : ""}" data-fr-bell-filter="all" aria-selected="${filter === "all"}">전체 <small>${unread.length + read.length}</small></button>
      <button type="button" role="tab" class="${filter === "unread" ? "on" : ""}" data-fr-bell-filter="unread" aria-selected="${filter === "unread"}">미확인 <small>${unread.length}</small></button>
    </div>
    <div class="fr-bell-list">
      ${shown.slice(0, 40).map((notice) => frNoticeLine(notice, { read: Boolean(notice.readBy?.[store.id]), open: frUi.bellOpenId === notice.id })).join("") || `<p class="fr-bell-empty">${filter === "unread" ? "확인할 공지가 없어요" : "받은 공지가 없어요"}</p>`}
    </div>`;
}
document.addEventListener("click", (event) => {
  const t = event.target;
  if (t.closest("[data-fr-bell]")) { frUi.bellOpen = !frUi.bellOpen; frPaintBell(); return; }
  if (t.closest("[data-fr-bell-close]")) { frUi.bellOpen = false; frPaintBell(); return; }
  const f = t.closest("[data-fr-bell-filter]");
  if (f) { frUi.bellFilter = f.dataset.frBellFilter; frUi.bellOpenId = ""; frPaintBell(); return; }
  if (frUi.bellOpen && !t.closest("#fr-bell-pop")) { frUi.bellOpen = false; frPaintBell(); }
});
// 펼친 공지는 한 건만(다른 줄은 접는다). 다시 그려도 펼친 줄을 기억한다.
document.addEventListener("toggle", (event) => {
  const line = event.target;
  if (!line.matches?.("#fr-bell-pop .fr-nl")) return;
  if (line.open) {
    document.querySelectorAll("#fr-bell-pop .fr-nl[open]").forEach((other) => { if (other !== line) other.open = false; });
    frUi.bellOpenId = line.dataset.ntcId || "";
  } else if (frUi.bellOpenId === line.dataset.ntcId) frUi.bellOpenId = "";
}, true);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && frUi.bellOpen) { frUi.bellOpen = false; frPaintBell(); } });
// 대시보드 맨 위: 안 읽은 긴급 공지만 한 줄. 누르면 종 목록이 열린다.
function frStoreNoticeStrip(store) {
  const urgent = frNoticeSorted(store).unread.filter((notice) => frNoticeType(notice) === "urgent");
  if (!urgent.length) return "";
  return `<button type="button" class="fr-ntc-strip" data-fr-bell><span class="obadge bad">긴급 공지</span><b>${esc(urgent[0].title)}</b>${urgent.length > 1 ? `<small>외 ${urgent.length - 1}건</small>` : ""}<span class="fr-ntc-strip-go">보기 ›</span></button>`;
}
// (예전) 매장 대시보드 맨 위 공지 상자 — 종으로 옮겨 쓰지 않는다.
function frStoreNoticeBlock(store) {
  const list = frNoticesFor(store.id);
  if (!list.length) return "";
  const unread = list.filter((notice) => !notice.readBy?.[store.id]).sort((a, b) => FR_NOTICE_ORDER[frNoticeType(a)] - FR_NOTICE_ORDER[frNoticeType(b)] || String(b.at).localeCompare(String(a.at)));
  const read = list.filter((notice) => notice.readBy?.[store.id]);
  const shown = frUi.ntcAll ? unread : unread.slice(0, 3);
  return `<section class="fr-ntc-box">
    ${unread.length ? `<div class="dash-h"><h3>공지 <b class="fr-ntc-n">${unread.length}</b></h3>${unread.length > 3 ? `<button class="text-btn" type="button" data-fr-ntc-all>${frUi.ntcAll ? "접기" : `전체 공지 보기 (${unread.length})`}</button>` : ""}</div>${shown.map((notice) => frNoticeCard(notice)).join("")}` : ""}
    ${read.length ? `<details class="fr-ntc-old"${frUi.ntcOldOpen ? " open" : ""}><summary>확인한 공지 ${read.length}건</summary>${read.slice(0, 20).map((notice) => frNoticeCard(notice, { read: true })).join("")}</details>` : ""}
  </section>`;
}

// ---- 본사: 공지 관리 ----
function frNtcDraft() {
  if (frUi.ntc && frUi.ntc.from !== frNtcFrom()) frUi.ntc = null;
  if (!frUi.ntc) frUi.ntc = { from: frNtcFrom(), type: "normal", mode: "all", ids: [], q: "", title: "", body: "" };
  return frUi.ntc;
}
// 지금 화면의 범위: 본사(fr-notice) = 모든 매장 · 본사 공지 / 대표(my-notice) = 내 매장 · 내가 보낸 공지
function frNtcFrom() { return screen === "my-notice" && frIsOwnerProfile() ? frSession.id : "hq"; }
function frNtcActive() { const from = frNtcFrom(); return fr.franchises.filter((store) => !store.deletedAt && (from === "hq" || store.ownerId === from)); }
function frNtcScreen() { return screen === "fr-notice" || screen === "my-notice"; }
function frNtcCount(d) { return d.mode === "all" ? frNtcActive().length : d.ids.filter((id) => frNtcActive().some((store) => store.id === id)).length; }
function frNtcValid(d) { return d.title.trim() && d.body.trim() && frNtcCount(d) > 0; }
function frNtcIcon() { return `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg>`; }
function frRenderNotices() {
  const d = frNtcDraft();
  const stores = frNtcActive();
  const list = (fr.notices || []).filter((notice) => frNoticeFrom(notice) === frNtcFrom()).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // 미확인 매장 수 = 안 읽은 공지가 1건이라도 있는 매장 수(같은 매장이 여러 공지를 안 읽어도 1곳으로 센다)
  const unreadStores = new Set();
  const targeted = new Set();
  list.forEach((notice) => frNoticeTargets(notice).forEach((id) => { targeted.add(id); if (!notice.readBy?.[id]) unreadStores.add(id); }));
  const q = d.q.trim().toLowerCase();
  const shownStores = stores.filter((store) => !q || store.name.toLowerCase().includes(q));
  const count = frNtcCount(d);
  document.getElementById("main").innerHTML = `
    <div class="fr-ntc-stats">
      <div class="fr-ntc-stat"><span>발송한 공지</span><b>${list.length}<small>건</small></b></div>
      <div class="fr-ntc-stat${unreadStores.size ? " is-warn" : ""}"><span>미확인 매장</span><b>${unreadStores.size}<small>곳</small></b><small class="dim">안 읽은 공지가 1건이라도 있는 매장</small></div>
      <div class="fr-ntc-stat"><span>발송 대상 매장</span><b>${targeted.size}<small>곳</small></b><small class="dim">공지를 한 번이라도 받은 매장 · 지금 매장 ${stores.length}곳</small></div>
    </div>
    <section class="fr-ntc-card" data-fr-ntc-form>
      <h3>공지 작성</h3>
      <div class="fr-ntc-row"><span class="fr-ntc-lbl">공지 유형</span>
        <div class="oseg fr-ntc-seg">${Object.entries(FR_NOTICE_TYPES).map(([key, t]) => `<button type="button" class="${d.type === key ? "on" : ""} t-${key}" data-fr-ntc-type="${key}">${t.label}</button>`).join("")}</div>
      </div>
      <div class="fr-ntc-row"><span class="fr-ntc-lbl">발송 대상</span>
        <div class="oseg fr-ntc-seg"><button type="button" class="${d.mode === "all" ? "on" : ""}" data-fr-ntc-mode="all">${frNtcFrom() === "hq" ? "전체 매장" : "내 매장 전체"} <small>${stores.length}곳</small></button><button type="button" class="${d.mode === "pick" ? "on" : ""}" data-fr-ntc-mode="pick">특정 매장 선택</button></div>
      </div>
      ${d.mode === "pick" ? `<div class="fr-ntc-picker">
        <div class="fr-ntc-picker-top">
          <input type="search" data-fr-ntc-q value="${esc(d.q)}" placeholder="매장 이름 검색" aria-label="매장 검색" />
          <button class="text-btn" type="button" data-fr-ntc-pickall="1">전체 선택</button>
          <button class="text-btn" type="button" data-fr-ntc-pickall="0">선택 해제</button>
          <span class="fr-ntc-picked"><b>${count}</b>곳 선택</span>
        </div>
        <div class="fr-ntc-stores">${shownStores.map((store) => `<label class="fr-ntc-pick"><input type="checkbox" data-fr-ntc-store value="${esc(store.id)}" ${d.ids.includes(store.id) ? "checked" : ""} /><span>${esc(store.name)}</span></label>`).join("") || `<p class="dim">맞는 매장이 없어요.</p>`}</div>
      </div>` : ""}
      <label class="fr-ntc-field"><span class="fr-ntc-lbl">공지 제목 <em>필수</em></span><input data-fr-ntc-title maxlength="60" value="${esc(d.title)}" placeholder="예: 12월 발주 마감일 안내" /></label>
      <label class="fr-ntc-field"><span class="fr-ntc-lbl">공지 내용 <em>필수</em><small class="dim fr-ntc-len" data-fr-ntc-len>${d.body.length} / 1000자</small></span><textarea data-fr-ntc-body maxlength="1000" rows="6" placeholder="매장에 알릴 내용. 줄바꿈은 그대로 보여요.">${esc(d.body)}</textarea></label>
      <p class="hint">매장 대시보드의 '오늘 할 일' 위에 떠요. 매장에서 [확인했어요]를 눌러야 확인으로 바뀌어요(대표 · 직원 누가 눌러도 그 매장 1번).</p>
      <footer class="fr-ntc-foot">
        <span>발송 대상 <b data-fr-ntc-count>${count}</b>곳</span>
        <button class="text-btn" type="button" data-fr-ntc-preview ${frNtcValid(d) ? "" : "disabled"}>미리보기</button>
        <button class="save" type="button" data-fr-ntc-confirm ${frNtcValid(d) ? "" : "disabled"}>공지 발송</button>
      </footer>
    </section>
    <section class="fr-ntc-card">
      <h3>발송 내역</h3>
      ${list.length ? `<div class="table-wrap"><table class="order-table fr-table fr-ntc-table"><thead><tr><th>공지 제목</th><th>유형</th><th>발송 대상</th><th>확인 현황</th><th class="num">미확인</th><th>발송일시</th><th></th></tr></thead>
      <tbody>${list.map((notice) => { const { targets, read } = frNoticeReadCount(notice); const done = targets.length && read === targets.length; const pct = targets.length ? Math.round((read / targets.length) * 100) : 0; return `<tr>
        <td class="fr-ntc-tcell"><b>${esc(notice.title)}</b></td>
        <td>${frNoticeChip(notice)}</td>
        <td>${esc(frNoticeToText(notice))}</td>
        <td><span class="fr-ntc-rate"><i style="width:${pct}%"></i></span><span>${read} / ${targets.length}개 매장 확인</span>${done ? ` ${UI.chip("완료", "done")}` : ""}</td>
        <td class="num">${targets.length - read ? `<b class="fr-low">${targets.length - read}</b>` : `<span class="dim">0</span>`}</td>
        <td>${esc(frNoticeAt(notice.at))}</td>
        <td><button class="text-btn" type="button" data-fr-ntc-detail="${esc(notice.id)}">상세 보기</button></td>
      </tr>`; }).join("")}</tbody></table></div>`
      : `<div class="fr-ntc-empty">${frNtcIcon()}<b>아직 보낸 공지가 없어요</b><span>위에서 공지를 작성해 전체 매장이나 특정 매장에 보내요.</span></div>`}
    </section>`;
}
function frNtcModal() {
  const m = frUi.ntcModal;
  if (!m) return "";
  const d = frNtcDraft();
  let inner = "";
  if (m.kind === "preview") {
    inner = `<h3>미리보기 <small class="dim">매장 대시보드에서 이렇게 보여요</small></h3>
      <div class="fr-ntc-box fr-bell-pop is-preview">${frNoticeLine({ id: "preview", type: d.type, from: frNtcFrom(), title: d.title.trim(), body: d.body.trim(), at: frNow() }, { open: true, preview: true })}</div>
      <footer><button class="text-btn" type="button" data-fr-ntc-close>닫기</button></footer>`;
  } else if (m.kind === "confirm") {
    inner = `<h3>이 공지를 보낼까요?</h3>
      <dl class="fr-ntc-dl"><div><dt>제목</dt><dd>${esc(d.title.trim())}</dd></div><div><dt>유형</dt><dd>${frNoticeChip({ type: d.type })}</dd></div><div><dt>발송 대상</dt><dd>${d.mode === "all" ? "전체 매장" : "고른 매장"} <b>${frNtcCount(d)}곳</b></dd></div></dl>
      <footer><button class="text-btn" type="button" data-fr-ntc-close>발송 취소</button><button class="save" type="button" data-fr-ntc-send>발송 확인</button></footer>`;
  } else if (m.kind === "detail") {
    const notice = (fr.notices || []).find((item) => item.id === m.id);
    if (!notice) { frUi.ntcModal = null; return ""; }
    const { targets, read } = frNoticeReadCount(notice);
    inner = `<h3>${esc(notice.title)}</h3>
      <dl class="fr-ntc-dl">
        <div><dt>유형</dt><dd>${frNoticeChip(notice)}</dd></div>
        <div><dt>작성자</dt><dd>${esc(notice.author || "본사")}</dd></div>
        <div><dt>발송일시</dt><dd>${esc(frNoticeAt(notice.at))}</dd></div>
        <div><dt>확인율</dt><dd><b>${targets.length ? Math.round((read / targets.length) * 100) : 0}%</b> · ${read} / ${targets.length}개 매장</dd></div>
      </dl>
      <div class="fr-ntc-full">${frNoticeBody(notice.body)}</div>
      <table class="order-table fr-table"><thead><tr><th>매장</th><th>확인</th><th>확인 일시</th><th>누가</th></tr></thead>
      <tbody>${targets.map((id) => `<tr><td>${esc(frStoreName(id))}</td><td>${notice.readBy?.[id] ? UI.chip("확인", "done") : UI.chip("미확인")}</td><td>${notice.readBy?.[id] ? esc(frNoticeAt(notice.readBy[id])) : `<span class="dim">—</span>`}</td><td>${esc(notice.readWho?.[id] || (notice.readBy?.[id] ? "—" : ""))}</td></tr>`).join("")}</tbody></table>
      <footer><button class="text-btn fr-ntc-del" type="button" data-fr-notice-del="${esc(notice.id)}">공지 삭제</button><button class="save" type="button" data-fr-ntc-close>닫기</button></footer>`;
  }
  return `<div class="fr-modal" data-fr-ntc-backdrop><div class="fr-modal-box" role="dialog" aria-modal="true">${inner}</div></div>`;
}
// 입력 중에는 다시 그리지 않는다(글자가 사라지지 않게). 글자 수 · 버튼 상태만 바꾼다.
document.addEventListener("input", (event) => {
  if (!frNtcScreen()) return;
  const d = frNtcDraft();
  const t = event.target;
  if (t.matches("[data-fr-ntc-title]")) d.title = t.value;
  else if (t.matches("[data-fr-ntc-body]")) d.body = t.value;
  else if (t.matches("[data-fr-ntc-q]")) { d.q = t.value; frRerender(); const box = document.querySelector("[data-fr-ntc-q]"); box?.focus(); box?.setSelectionRange(box.value.length, box.value.length); return; }
  else return;
  const len = document.querySelector("[data-fr-ntc-len]");
  if (len) len.textContent = `${d.body.length} / 1000자`;
  document.querySelectorAll("[data-fr-ntc-preview], [data-fr-ntc-confirm]").forEach((button) => { button.disabled = !frNtcValid(d); });
});
document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-fr-ntc-store]")) return;
  const d = frNtcDraft();
  const id = event.target.value;
  d.ids = event.target.checked ? [...new Set([...d.ids, id])] : d.ids.filter((item) => item !== id);
  frRerender();
});
document.addEventListener("click", (event) => {
  const t = event.target;
  // 매장 쪽: 확인 · 전체 공지 보기
  const read = t.closest("[data-fr-notice-read]");
  if (read) {
    const notice = (fr.notices || []).find((item) => item.id === read.dataset.frNoticeRead);
    const store = frMe();
    if (!notice || !store || notice.readBy?.[store.id]) return;
    notice.readBy = notice.readBy || {};
    notice.readWho = notice.readWho || {};
    notice.readBy[store.id] = frNow();
    notice.readWho[store.id] = frWhoLabel();
    frSave();
    frRerender();
    frPaintBell();
    return;
  }
  if (t.closest("[data-fr-ntc-all]")) { frUi.ntcAll = !frUi.ntcAll; frRerender(); return; }
  if (!frNtcScreen()) return;
  const d = frNtcDraft();
  const type = t.closest("[data-fr-ntc-type]");
  const mode = t.closest("[data-fr-ntc-mode]");
  const pickAll = t.closest("[data-fr-ntc-pickall]");
  const detail = t.closest("[data-fr-ntc-detail]");
  const del = t.closest("[data-fr-notice-del]");
  if (type) d.type = type.dataset.frNtcType;
  else if (mode) d.mode = mode.dataset.frNtcMode;
  else if (pickAll) {
    const q = d.q.trim().toLowerCase();
    const visible = frNtcActive().filter((store) => !q || store.name.toLowerCase().includes(q)).map((store) => store.id);
    d.ids = pickAll.dataset.frNtcPickall === "1" ? [...new Set([...d.ids, ...visible])] : d.ids.filter((id) => !visible.includes(id));
  } else if (t.closest("[data-fr-ntc-preview]")) { if (!frNtcValid(d)) return; frUi.ntcModal = { kind: "preview" }; }
  else if (t.closest("[data-fr-ntc-confirm]")) { if (!frNtcValid(d)) return; frUi.ntcModal = { kind: "confirm" }; }
  else if (detail) frUi.ntcModal = { kind: "detail", id: detail.dataset.frNtcDetail };
  else if (t.closest("[data-fr-ntc-close]") || (t.matches("[data-fr-ntc-backdrop]"))) frUi.ntcModal = null;
  else if (t.closest("[data-fr-ntc-send]")) {
    // 두 번 눌러도 한 번만 보낸다
    if (frUi.ntcSending || !frNtcValid(d)) return;
    frUi.ntcSending = true;
    t.closest("[data-fr-ntc-send]").disabled = true;
    const ids = d.mode === "all" ? "all" : d.ids.filter((id) => frNtcActive().some((store) => store.id === id));
    fr.notices = fr.notices || [];
    fr.notices.push({ id: `n-${Date.now().toString(36)}`, from: frNtcFrom(), type: d.type, title: d.title.trim(), body: d.body.trim(), to: ids, at: frNow(), author: frWhoLabel(), readBy: {}, readWho: {} });
    frSave();
    toast(ids === "all" ? `${frNtcFrom() === "hq" ? "전체 매장" : "내 매장"} ${frNtcActive().length}곳에 공지를 보냈어요` : `${ids.length}곳에 공지를 보냈어요`);
    frUi.ntc = null;
    frUi.ntcModal = null;
    setTimeout(() => { frUi.ntcSending = false; }, 400);
  } else if (del) {
    fr.notices = (fr.notices || []).filter((notice) => notice.id !== del.dataset.frNoticeDel);
    frSave();
    frUi.ntcModal = null;
    toast("공지를 지웠어요");
  } else return;
  frRerender();
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && frUi.ntcModal && frNtcScreen()) { frUi.ntcModal = null; frRerender(); } });

function frMissingYesterday() {
  const day = frDay(-1);
  // 기기가 있고 첫 로그인을 마친(영업 중인) 매장만 센다(2026-12-10: 테스트·영업 전 매장이 섞였다).
  return fr.franchises.filter((store) => store.status === "active" && store.accountStatus !== "pending" && frMachineMode(store) && !fr.sales?.[store.id]?.[day]);
}
// 한 번도 받은 적 없는 그룹(재고 기록 자체가 없음)은 품절이 아니라 "아직 없음"이다(2026-12-07). 경고에서 뺀다.
function frNeverHad(storeId, groupId) { return !(groupId in (fr.stock?.[storeId] || {})); }
// 대시보드 '지금 할 일'에 들어가는 가맹 쪽 일. 숫자가 0인 줄은 대시보드에서 빠진다.
// 매장 품절·재고 부족은 넣지 않는다(2026-12-09): 발주는 가맹점이 알아서 하고, 부족 알림은 가맹점에 메일·문자로 보낸다(서버 붙을 때).
function frDashTodos() {
  const count = (status) => fr.orders.filter((order) => order.status === status).length;
  const missing = frMissingYesterday();
  const diffOrders = fr.orders.filter(frNeedsSettle);
  const names = (list) => list.map(({ store, id }) => `${store.name} ${frGroupName(id)}`).join(", ");
  // always: 매일 보는 항목은 0건이어도 늘 보여 준다(2026-12-10 사용자). 예외(환불 · 부족분)는 있을 때만.
  const item = (n, label, sub, attrs, warn, always = true) => ({ n, label, sub, attrs, warn, always });
  return [
    item(count("requested"), "발주 확인", "새 가맹 발주예요. 포카에 물건이 있는지 확인해요", 'data-menu="fr-orders" data-fr-step="requested"'),
    item(fr.orders.filter((order) => FR_PREP.includes(order.status) && !order.paidOn).length, "입금 확인 필요", "가맹 발주 입금액을 확인해야 배송중으로 바꿀 수 있어요", 'data-menu="fr-orders" data-fr-step="all"'),
    (() => {
      const rows = frPocaTotals(fr.orders.filter((order) => order.status === "confirmed"));
      const qty = rows.reduce((sum, row) => sum + row.qty, 0);
      return item(qty ? `${frNum(qty)}장` : 0, "포카 주문 대기", rows.length ? `${rows.slice(0, 2).map((row) => `${frGroupName(row.id)} ${frNum(row.qty)}장`).join(" · ")}${rows.length > 2 ? ` 외 ${rows.length - 2}그룹` : ""} · 가맹점 발주를 합친 장수예요` : "", 'data-menu="fr-orders" data-fr-tab="poca"');
    })(),
    item(fr.orders.filter((order) => order.status === "canceled" && order.paidOn && !order.refundedOn).length, "취소 발주 환불", "입금된 금액을 가맹점에 돌려줘요", 'data-menu="fr-orders" data-fr-step="rejected"', true, false),
    item(count("received"), "송장 입력 대기", "검수한 가맹 발주 카드를 포장하고 송장을 적어 보내요", 'data-menu="fr-orders" data-fr-step="received"'),
    ...diffOrders.map((order) => ({ ...item(frShortAmount(order) ? frKrw(frShortAmount(order)) : `${frReceiveDiff(order)}장`, "부족분 처리 필요", `${frStoreName(order.franchiseId)} ${order.id} · 환불·추가 발송·차감 중 무엇으로 처리했는지 적어요`, `data-menu="fr-orders" data-fr-open-order="${esc(order.id)}"`, true, false) })),
    item(missing.length, "어제 판매 미입력", missing.map((store) => store.name).join(", "), 'data-menu="fr-sales"'),
    (() => { const open = frArtistReqGroups().filter((g) => g.open.length); return item(open.length, "가수 요청", open.slice(0, 3).map((g) => `${g.name} (${g.open.length}곳)`).join(" · ") + " · 오픈하면 모든 매장이 발주해요", 'data-menu="fr-supply"', false, false); })(),
    ...(() => {
      const due = (fr.owners || []).filter((owner) => owner.status !== "inactive").map((owner) => ({ owner, st: frContractState(owner) })).filter(({ st }) => st && (st.expired || st.soon));
      return due.length ? [item(due.length, "계약 만료 예정", due.map(({ owner, st }) => `${owner.name || owner.loginId} ${st.expired ? `만료 ${-st.left}일 지남` : `D-${st.left}`}`).join(" · "), `data-menu="fr-stores" data-fr-open-owner="${esc(due[0].owner.id)}"`, due.some(({ st }) => st.expired), false)] : [];
    })(),
  ];
}
function frDashFacts() { return []; }
/* ---------- 본사 대시보드 ②④ (2026-12-09) ----------
   ② 어제·오늘·이번 달: 매일 들어와서 먼저 보는 숫자. 이번 달은 지난달 같은 날짜까지와 비교한다.
   ④ 최근 7일 잘 팔린 것: 앱 상품(결제 장수)과 매장 그룹(기기 판매 장수) 상위 3개. 입고·발주를 정할 근거다.
   frAppPurchases·frMonthSalesRows·frPayRows는 날짜 앞부분으로 거르므로 하루(YYYY-MM-DD)를 넣어도 된다. */
function frDayTotals(prefix, upTo) {
  const until = (date) => !upTo || String(date || "").slice(0, 10) <= upTo;
  const app = frAppPurchases(prefix).filter((order) => until(order.purchasedOn));
  const sales = frMonthSalesRows(prefix).filter((row) => until(row.date));
  const pay = frPayRows(prefix).filter((order) => until(order.requestedOn));
  // 고객 택배비(TP): 앱 배송 주문 중 결제한 것, 결제일 기준. 환불한 건은 뺀다(2026-12-10).
  const fees = (Data.get("orders")?.orders || []).filter((order) => order.kind === "ship" && order.feeStatus === "paid" && Number(order.feeTp) > 0)
    .filter((order) => String(order.feePaidAt || "").slice(0, 10).startsWith(prefix) && until(String(order.feePaidAt).slice(0, 10)));
  return {
    shipFeeTp: fees.reduce((sum, order) => sum + Number(order.feeTp || 0), 0),
    shipFeeCount: fees.length,
    appTp: app.reduce((sum, order) => sum + Number(order.price || 0), 0),
    appQty: app.reduce((sum, order) => sum + Number(order.count || 0), 0),
    salesQty: sales.reduce((sum, row) => sum + row.qty, 0),
    frAmount: pay.reduce((sum, order) => sum + Number(order.total || 0), 0),
    frCount: pay.length,
    frQty: pay.reduce((sum, order) => sum + frQty(order), 0), // 가맹 발주 장수(2026-12-10 사용자)
    frPaid: pay.filter((order) => order.paidOn).reduce((sum, order) => sum + Number(order.total || 0), 0),
  };
}
function frDashSales() {
  const today = frDay();
  const yesterday = frDay(-1);
  const month = today.slice(0, 7);
  const [year, mon, day] = today.split("-").map(Number);
  const last = new Date(year, mon - 2, 1);
  const lastMonth = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;
  const lastDays = new Date(year, mon - 1, 0).getDate();
  const lastUpTo = `${lastMonth}-${String(Math.min(day, lastDays)).padStart(2, "0")}`;
  const t = frDayTotals(today), y = frDayTotals(yesterday), m = frDayTotals(month), p = frDayTotals(lastMonth, lastUpTo), pm = frDayTotals(lastMonth);
  // 2026-12-09 사용자: "앱 뽑기 매출 (기간)" 아래 큰 합계, 그 아래 "오늘 (장수) 금액 · 어제 (장수) 금액"만 깔끔하게.
  // 지난달 비교는 지난달 같은 기간에 숫자가 있을 때만 보여 준다(0이면 % 계산이 안 돼 헷갈렸다).
  const change = (now, before) => {
    if (!before) return "";
    const pct = Math.round(((now - before) / before) * 100);
    return `<em class="${pct >= 0 ? "dash-up" : "dash-down"}">지난달 같은 기간보다 ${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}%</em>`;
  };
  // 장수가 크게, 금액은 그 아래 작은 줄(2026-12-10 사용자).
  // 2026-12-10 사용자: 위에 크게 '오늘', 그 아래 '이번 달'(1일부터 오늘까지). 장수가 먼저, 금액은 옆에 작게.
  const card = (label, key, amtOf, extra = "", unit = "장") => ({
    label, tag: "오늘",
    mainHtml: `<b>${frU(frNum(t[key]), unit)}</b>${amtOf ? `<span>· ${amtOf(t)}</span>` : ""}`,
    rows: [
      { label: "이번 달", valueHtml: frU(frNum(m[key]), unit), restHtml: amtOf ? `· ${amtOf(m)}` : "" },
      { label: `지난달 (${Number(lastMonth.slice(5))}월 전체)`, cls: "is-prev", valueHtml: frU(frNum(pm[key]), unit), restHtml: amtOf ? `· ${amtOf(pm)}` : "" },
    ],
    footHtml: `${change(m[key], p[key])}${extra}`,
  });
  return UI.stats([
    card("앱 뽑기", "appQty", (d) => frU(frNum(d.appTp), "TP")),
    card("매장 기기 판매", "salesQty", null, `<small class="dim">매장이 입력한 판매 장수</small>`),
    card("가맹 발주", "frQty", (d) => frWonU(d.frAmount), `<small class="dim">발주 금액이에요. 입금은 아래 '가맹점 입금'에서 봐요</small>`),
  ]);
}
// 가맹점 입금 현황(2026-12-10 리디자인): 이번 달 확인한 발주의 발주 금액 중 본사가 입금을 확인한 금액.
// '미확인'은 아직 입금 확인을 안 누른 금액이지 미수금이 아니다(입금은 시스템 밖에서 받는다).
function frDashDeposit() {
  const m = frDayTotals(frDay().slice(0, 7));
  const pct = m.frAmount ? Math.round((m.frPaid / m.frAmount) * 100) : 0;
  return `<div class="dash-mini dash-deposit">
    <span>가맹점 입금 <small class="dim">이번 달 발주 기준</small></span>
    <b>${frU(frNum(m.frPaid), "원")} <small class="dim">/ ${frNum(m.frAmount)}원</small></b>
    <div class="bar" role="img" aria-label="입금 확인 ${pct}%"><i style="width:${pct}%"></i></div>
    <small class="dim">확인 ${pct}% · 아직 확인 안 함 ${frKrw(m.frAmount - m.frPaid)}</small>
    <button class="text-btn" type="button" data-menu="fr-orders" data-fr-tab="settle">입금 내역 보기 ›</button>
  </div>`;
}
// 택배비(2026-12-10 사용자: 받은 택배비와 쓴 택배비 둘 다 매출에 영향).
//   고객에게 받음(+, 1TP = 1원) − 고객 배송에 씀(−, 앱 주문 발송 때 적은 실제 택배비 · 직접 전달은 0) − 본사→가맹점(−, 발주 송장 때 적은 값).
//   모두 이번 달(받음은 결제 기준, 씀은 발송일 기준). 택배비를 안 적은 발송은 따로 센다.
function frDashShipFee() {
  const month = frDay().slice(0, 7);
  const m = frDayTotals(month);
  const appSent = (Data.get("orders")?.orders || []).filter((order) => order.kind === "ship" && (order.shippedOn || "").startsWith(month));
  const appCost = appSent.reduce((sum, order) => sum + (order.handDelivered ? 0 : Number(order.shipCost || 0)), 0);
  const hand = appSent.filter((order) => order.handDelivered).length;
  const frSent = fr.orders.filter((order) => (order.shippedOn || "").startsWith(month));
  const frCost = frSent.reduce((sum, order) => sum + Number(order.shipCost || 0), 0);
  const blank = appSent.filter((order) => !order.handDelivered && (order.shipCost === undefined || order.shipCost === "" || order.shipCost === null)).length
    + frSent.filter((order) => order.shipCost === undefined || order.shipCost === "" || order.shipCost === null).length;
  const net = Number(m.shipFeeTp || 0) - appCost - frCost;
  const sign = (v) => (v < 0 ? "−" : v > 0 ? "+" : "");
  return `<div class="dash-mini dash-shipfee">
    <span>택배비 <small class="dim">이번 달</small></span>
    <b class="${net < 0 ? "fr-bad" : ""}">${sign(net)}${frU(frNum(Math.abs(net)), "원")}</b>
    <dl class="dash-shipfee-rows">
      <div><dt>고객에게 받음 <small class="dim">${frNum(m.shipFeeCount)}건</small></dt><dd>+${frNum(m.shipFeeTp)}</dd></div>
      <div><dt>고객 배송에 씀 <small class="dim">${frNum(appSent.length)}건${hand ? ` · 직접 전달 ${hand}` : ""}</small></dt><dd>−${frNum(appCost)}</dd></div>
      <div><dt>본사 → 가맹점 <small class="dim">${frNum(frSent.length)}건</small></dt><dd>−${frNum(frCost)}</dd></div>
    </dl>
    ${blank ? `<small class="fr-low">택배비 안 적은 발송 ${blank}건</small>` : `<small class="dim">1TP = 1원으로 합쳤어요</small>`}
  </div>`;
}
// 최근 7일 잘 팔린 것(2026-12-09 사용자: 작게나마 사진도). 앱 상품은 가수 사진, 매장 그룹은 발주 설정의 그룹 사진.
function frDashTop() {
  const days = Array.from({ length: 7 }, (_, i) => frDay(-i));
  const tally = (rows) => [...rows.reduce((map, row) => {
    const hit = map.get(row.name) || { ...row, qty: 0 };
    hit.qty += row.qty;
    return map.set(row.name, hit);
  }, new Map()).values()].sort((a, b) => b.qty - a.qty).slice(0, 3);
  const appImage = (order) => {
    const bundle = typeof activeBundles === "function" ? activeBundles().find((item) => item.id === order.productId) : null;
    const artistId = bundle?.artistId || (typeof artistIdByName === "function" ? artistIdByName(order.artist || "") : "");
    return artistId && typeof profileSrc === "function" ? profileSrc(artistId, "") : "";
  };
  const app = tally(days.flatMap((d) => frAppPurchases(d)).map((order) => ({ name: order.productName || order.artist || "상품", qty: Number(order.count || 0), image: appImage(order) })));
  const store = tally(days.flatMap((d) => frMonthSalesRows(d)).map((row) => ({ name: row.group, qty: row.qty, image: frGroupImage(row.groupId) })));
  const thumb = (row) => row.image
    ? `<span class="dash-top-face" style="background-image:url('${esc(row.image)}')"></span>`
    : `<span class="dash-top-face is-empty">${esc(String(row.name).slice(0, 2))}</span>`;
  // 정렬(2026-12-10 사용자): '자세히'는 카드 제목 줄 오른쪽으로, 순위 · 사진 · 이름 · 장수는 한 줄 격자로.
  const list = (title, rows, menu) => `<div class="dash-top">
      <div class="dash-top-head"><h4>${title}</h4><button class="text-btn" type="button" data-menu="${menu}">자세히 ›</button></div>
      ${rows.length ? `<ol>${rows.map((row) => `<li>${thumb(row)}<span>${esc(row.name)}</span><b>${frNum(row.qty)}장</b></li>`).join("")}</ol>` : `<p class="dim">최근 7일 기록이 없어요.</p>`}
    </div>`;
  return `<div class="dash-tops">${list("앱 뽑기 TOP 3", app, "popular")}${list("매장 기기 TOP 3", store, "fr-sales")}</div>`;
}
 // 이번 달 숫자는 아래 "월별 매출"로 옮겼다(2026-12-07).

/* ---------- 본사 대시보드: 월별 매출(2026-12-07) ----------
   앱 뽑기 결제(TP)와 가맹 발주 금액(원), 매장 기기 판매 장수를 월별로 모아 보여 주고 엑셀로 내려받는다.
   가맹 발주는 입금 내역과 같은 기준(발주일, 반려·취소·신청 단계 제외)이다. */
function frAppPurchases(month) {
  const saved = Data.get("orders");
  return (Array.isArray(saved?.orders) ? saved.orders : []).filter((order) => order.kind === "purchase" && String(order.purchasedOn || "").startsWith(month))
    .sort((a, b) => String(a.purchasedOn).localeCompare(String(b.purchasedOn)));
}
function frMonthSalesRows(month) {
  // 삭제한 가맹점의 지난 판매도 월 합계에는 남긴다.
  return [...fr.franchises, ...(fr.removed || [])].flatMap((store) => Object.entries(fr.sales?.[store.id] || {}).filter(([date]) => date.startsWith(month))
    .flatMap(([date, entry]) => Object.entries(entry.lines || {}).filter(([, line]) => Number(line.qty) > 0).map(([groupId, line]) => ({ date, store: store.name, group: frGroupName(groupId), groupId, qty: Number(line.qty) }))))
    .sort((a, b) => (a.date + a.store).localeCompare(b.date + b.store));
}
function frMonthSummary(month) {
  const app = frAppPurchases(month);
  const pay = frPayRows(month);
  return {
    month,
    appTp: app.reduce((sum, order) => sum + Number(order.price || 0), 0),
    appQty: app.reduce((sum, order) => sum + Number(order.count || 0), 0),
    frAmount: pay.reduce((sum, order) => sum + Number(order.total || 0), 0),
    frPaid: pay.filter((order) => order.paidOn).reduce((sum, order) => sum + Number(order.total || 0), 0),
    frQty: pay.reduce((sum, order) => sum + frQty(order), 0),
    salesQty: frMonthSalesRows(month).reduce((sum, row) => sum + row.qty, 0),
  };
}
function frMonthsBack(month, count) {
  const [year, mon] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => { const d = new Date(year, mon - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
}
function frDashMonthly() {
  const month = frUi.dashMonth;
  const now = frMonthSummary(month);
  const rows = frMonthsBack(month, 6).map(frMonthSummary);
  const stat = (label, value, sub = "") => `<div class="stat"><span>${label}</span><b>${value}</b>${sub ? `<small class="dim">${sub}</small>` : ""}</div>`;
  return `
    <div class="form-head fr-month-head"><h3>월별 매출</h3>
      <div class="actions"><span class="fr-month-pick"><input type="month" data-fr-dash-month aria-label="볼 달" value="${esc(month)}" /></span><button class="text-btn" type="button" data-fr="month-excel">월 매출 엑셀</button></div>
    </div>
    <div class="stats mini">
      ${stat("앱 뽑기", frU(frNum(now.appQty), "장"), `${frNum(now.appTp)} TP`)}
      ${stat("가맹 발주", frU(frNum(now.frQty), "장"), `${frKrw(now.frAmount)} · 입금 확인 ${frKrw(now.frPaid)} · 미확인 ${frKrw(now.frAmount - now.frPaid)}`)}
      ${stat("매장 기기 판매", frU(frNum(now.salesQty), "장"), "매장이 입력한 수량")}
      ${!hqCan("money") ? "" : (() => { const b = typeof appBuysOf === "function" ? appBuysOf(month) : { qty: 0, amount: 0 }; return stat("앱 매입", frKrw(b.amount), `${frNum(b.qty)}장 · 앱 재고 관리 › 매입 기록`); })()}
    </div>
    <div class="table-wrap"><table class="order-table fr-table fr-month-table">
      <thead><tr><th>월</th><th>앱 뽑기 장수</th><th>앱 뽑기 (TP)</th><th>가맹 발주 장수</th><th>가맹 발주 금액</th><th>기기 판매 장수</th>${hqCan("money") ? "<th>앱 매입 금액</th>" : ""}</tr></thead>
      <tbody>${rows.map((row) => `<tr class="${row.month === month ? "on" : ""}"><td class="id">${row.month}</td><td class="num">${frNum(row.appQty)}</td><td class="num">${frNum(row.appTp)}</td><td class="num">${frNum(row.frQty)}</td><td class="num">${frKrw(row.frAmount)}</td><td class="num">${frNum(row.salesQty)}</td>${hqCan("money") ? `<td class="num">${frKrw(typeof appBuysOf === "function" ? appBuysOf(row.month).amount : 0)}</td>` : ""}</tr>`).join("")}</tbody>
    </table></div>
    <p class="hint">앱 매출은 TP(1 TP = 1원), 가맹 발주는 발주일 기준이에요.</p>`;
}

/* ---------- 본사: 가맹점 관리 ---------- */

function frHqOwnerId() { return frUi.ownerOpen || frStore(frUi.storeId)?.ownerId || ""; }
function frOwnerBadge(owner) {
  return owner.status === "pending" ? UI.chip("첫 로그인 대기", "prep") : owner.status === "inactive" ? UI.chip("멈춤", "warn") : UI.chip("사용 중", "done");
}
function frStoreAccountText(store) {
  return !store.loginId ? `<span class="dim">계정 없음</span>` : store.accountStatus === "inactive" ? `<span class="fr-bad">멈춤</span>` : store.accountStatus === "pending" ? "첫 로그인 대기" : "사용 중";
}
function frRenderStores() {
  // 2026-12-09: 가맹점 관리 = 가맹 대표 목록 → 대표 페이지(대표 정보 · 매장들) → 매장 페이지. 오른쪽 칸 대신 페이지로 연다.
  const store = frUi.storeOpen && frStore(frUi.storeId);
  if (store && fr.franchises.includes(store)) {
    const owner = frOwner(store.ownerId) || {};
    document.getElementById("main").innerHTML = `
      <div class="fr-page-head"><button class="text-btn" type="button" data-fr-open-owner="${esc(store.ownerId)}">‹ ${esc(owner.name || owner.loginId || "가맹 대표")}</button></div>
      <div class="fr-store-page">${frStoreDetail(store)}</div>`;
    return;
  }
  frUi.storeOpen = false;
  const owner = frUi.ownerOpen && frOwner(frUi.ownerOpen);
  if (owner) {
    document.getElementById("main").innerHTML = `
      <div class="fr-page-head"><button class="text-btn" type="button" data-fr="store-list">‹ 목록</button></div>
      <div class="fr-store-page">${frOwnerDetail(owner)}</div>`;
    return;
  }
  frUi.ownerOpen = "";
  const rows = (fr.owners || []).map((item) => {
    const stores = fr.franchises.filter((st) => st.ownerId === item.id);
    return `
    <tr data-fr-open-owner="${esc(item.id)}">
      <td class="id">${esc(item.name || "—")}</td>
      <td>${esc(item.loginId || "")}</td>
      <td>${frOwnerBadge(item)}</td>
      <td>${stores.length ? stores.map((st) => esc(st.name)).join(", ") : `<span class="dim">아직 없음</span>`}</td>
      <td class="num">${frNum(stores.reduce((n, st) => n + Number(st.devices || 0), 0))}대</td>
      <td>${esc(item.phone || "—")}</td>
      <td>${esc(item.createdOn || "—")}</td>
      <td>${item.contract?.signedOn ? esc(item.contract.signedOn) : `<span class="dim">안 적음</span>`}</td>
      <td>${esc(item.lastLogin || "—")}</td>
    </tr>`;
  }).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">가입 화면은 없어요. 계약하면 본사가 <b>가맹 대표 아이디</b>를 만들고 <b>초대 링크</b>를 보내요. 대표는 처음 로그인할 때 새 비밀번호와 본인 정보를 넣고, <b>매장과 매장 아이디는 대표가 직접</b> 만들어요.</p>
      <div class="actions">
        <button class="text-btn" type="button" data-fr="stores-excel">목록 엑셀</button>
        <button class="save" type="button" data-fr="add-store">새 가맹 계약</button>
      </div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>가맹 대표</th><th>아이디</th><th>계정</th><th>매장</th><th>계약 기기</th><th>연락처</th><th>등록일</th><th>계약일</th><th>최종 접속</th></tr></thead>
        <tbody>${rows || `<tr><td class="empty" colspan="9">가맹 계약이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
}

/* 계약(2026-12-11 사용자: 계약서도 관리자에 보관). 가맹 대표마다 계약 한 건.
   owner.contract = { signedOn, start, end, memo, files: [] } — files는 서버(파일 저장소)가 생기면 쓴다.
   지금은 브라우저에만 저장되는 목업이라 계약서 파일은 받지 않고 '서버 연결 후 사용'으로 둔다. 만료 30일 전부터 본사 할 일에 뜬다. */
const FR_CONTRACT_WARN_DAYS = 30;
function frContractState(owner) {
  const end = owner.contract?.end;
  if (!end) return null;
  const left = frDaysBetween(frDay(), end);
  return { end, left, expired: left < 0, soon: left >= 0 && left <= FR_CONTRACT_WARN_DAYS };
}
function frContractBox(owner) {
  const c = owner.contract || {};
  const st = frContractState(owner);
  const devices = fr.franchises.filter((store) => store.ownerId === owner.id).reduce((n, store) => n + Number(store.devices || 0), 0);
  const field = (label, key, type = "date") => `<label>${label}<input type="${type}" data-fr-contract="${key}" value="${esc(c[key] || "")}" /></label>`;
  return `<div class="fr-contract">
      <h4>계약 ${st ? (st.expired ? UI.chip(`만료 ${-st.left}일 지남`, "bad") : st.soon ? UI.chip(`만료 D-${st.left}`, "caution") : UI.chip("계약 중", "done")) : UI.chip("기간 안 적음")}</h4>
      <div class="fr-form">
        ${field("계약일", "signedOn")}
        ${field("계약 시작", "start")}
        ${field("계약 만료", "end")}
        <label>계약 기기 수<input value="${devices}대 (매장별 합계)" readonly /></label>
        <label class="span-2">메모<input data-fr-contract="memo" type="text" value="${esc(c.memo || "")}" placeholder="예: 3년 계약, 보증금, 특약" /></label>
      </div>
      <div class="fr-contract-file">
        <b>계약서 파일</b>
        <span class="dim">PDF · 사진을 올려 보관해요. <b>서버 연결 후 사용</b>할 수 있어요(지금은 이 브라우저에만 저장돼서 파일은 받지 않아요).</span>
        <button class="text-btn" type="button" disabled>파일 올리기</button>
      </div>
    </div>`;
}
function frOwnerDetail(owner) {
  const ownerField = (label, key, extra = "") => `<label>${label}<input data-fr-owner-field="${key}" value="${esc(owner[key] ?? "")}" ${extra} /></label>`;
  const stores = fr.franchises.filter((store) => store.ownerId === owner.id);
  const deviceOptions = (store) => [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40].map((n) => `<option value="${n}" ${Number(store.devices || 0) === n ? "selected" : ""}>${n ? `${n}대` : "아직 없음"}</option>`).join("");
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(owner.name || owner.loginId || "새 가맹 대표")}</h3>${frOwnerBadge(owner)}</div>
      <div class="fr-store-cols fr-owner-cols">
      <div class="fr-part">
        <h4>가맹 대표 계정</h4>
        <div class="fr-form">
          ${ownerField("아이디", "loginId", owner.status === "pending" ? "" : "readonly")}
          ${ownerField("이름", "name", 'placeholder="첫 로그인 때 대표가 넣어요"')}
          ${frPhone("연락처", 'data-fr-owner-field="phone"', owner.phone)}
          ${ownerField("계약자 이메일", "email", 'type="email" placeholder="초대 링크를 메일로 보낼 때"')}
          <label>계정 상태
            <select data-fr-owner-field="status">
              ${owner.status === "pending" ? `<option value="pending" selected>첫 로그인 대기</option>` : `<option value="active" ${owner.status === "active" ? "selected" : ""}>사용 중</option>`}
              <option value="inactive" ${owner.status === "inactive" ? "selected" : ""}>멈춤 (대표·매장 모두 로그인 막기)</option>
            </select>
          </label>
        </div>
        ${owner.status === "pending" ? frInviteBox(owner, owner.name ? `${owner.name} 님의 가맹 대표` : "가맹 대표") : ""}
        ${frUi.pwLink[owner.id] ? `<p class="fr-temp"><b>${esc(owner.email)}(으)로 보냈어요</b> · ${esc(frUi.pwLink[owner.id])}</p>` : ""}
        <div class="ochips">
          <button class="text-btn" type="button" data-fr="owner-pw">${owner.status === "pending" ? "초대 링크 다시 만들기" : "비밀번호 초기화 (초대 링크 새로 만들기)"}</button>
          ${owner.status === "pending" && frEmailOk(owner.email) ? `<button class="text-btn" type="button" data-fr="pw-link">이메일로 초대 링크 보내기</button>` : ""}
        </div>
        <dl>
          <div><dt title="관리자에 등록한 날">등록일</dt><dd>${esc(owner.createdOn || "—")}</dd></div>
          <div><dt>최종 접속</dt><dd>${esc(owner.lastLogin || "—")}</dd></div>
        </dl>
        ${frContractBox(owner)}
      </div>
      <div class="fr-part fr-part-wide">
        <h4>매장 <small>${stores.length}곳 · 매장과 매장 아이디는 대표가 만들어요. 본사는 계약 기기 수를 정해요</small></h4>
        <div class="table-wrap"><table class="order-table fr-table">
          <thead><tr><th>매장</th><th>매장 아이디</th><th>매장 계정</th><th>계약 기기 <small>4대 단위</small></th><th>매장 운영</th><th>매장 최종 접속</th><th></th></tr></thead>
          <tbody>${stores.map((store) => `<tr>
            <td class="id">${esc(store.name)}</td><td>${esc(store.loginId || "—")}</td><td>${frStoreAccountText(store)}</td>
            <td><select data-fr-owner-store-devices="${esc(store.id)}">${deviceOptions(store)}</select></td>
            <td><select data-fr-owner-store-status="${esc(store.id)}" aria-label="${esc(store.name)} 운영 상태"><option value="active" ${store.status !== "inactive" ? "selected" : ""}>운영 중</option><option value="inactive" ${store.status === "inactive" ? "selected" : ""}>멈춤 (로그인 막기)</option></select></td>
            <td>${esc(store.lastLogin || "—")}</td>
            <td><button class="text-btn" type="button" data-fr-goto-store="${esc(store.id)}">매장 정보 ›</button></td></tr>`).join("") || `<tr><td class="empty" colspan="7">대표가 아직 매장을 만들지 않았어요.</td></tr>`}</tbody>
        </table></div>
        ${stores.length ? `<div class="ochips"><button class="text-btn" type="button" data-fr="view-as" data-store="${esc(stores[0].id)}">이 가맹 대표 화면 보기</button></div>` : ""}
      </div>
      </div>
    </section>`;
}

function frStoreDetail(store) {
  const field = (label, key, extra = "") => `<label>${label}<input data-fr-store-field="${key}" value="${esc(store[key] ?? "")}" ${extra} /></label>`;
  const owner = frOwner(store.ownerId) || {};
  const ownerField = (label, key, extra = "") => `<label>${label}<input data-fr-owner-field="${key}" value="${esc(owner[key] ?? "")}" ${extra} /></label>`;
  const siblings = fr.franchises.filter((item) => item.ownerId === store.ownerId);
  const groupChecks = store.groups.length ? store.groups.map((id) => `<span class="check">${frFace(id, "fr-face sm")}${esc(frGroupName(id))}</span>`).join("") : `<span class="dim">아직 없어요.</span>`;
  const deviceOptions = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40].map((n) => `<option value="${n}" ${Number(store.devices || 0) === n ? "selected" : ""}>${n ? `${n}대` : "아직 없음"}</option>`).join("");
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(store.name || "새 매장")}</h3></div>
      <div class="fr-store-cols">
      <div class="fr-part">

      <h4>매장 계정 <small>대표가 만들어요</small></h4>
      <dl>
        <div><dt>가맹 대표</dt><dd>${esc(owner.name || owner.loginId || "—")}</dd></div>
        <div><dt>매장 아이디</dt><dd>${esc(store.loginId || "—")}</dd></div>
        <div><dt>계정</dt><dd>${frStoreAccountText(store)}</dd></div>
        <div><dt>매장 최종 접속</dt><dd>${esc(store.lastLogin || "—")}</dd></div>
        <div><dt>매장 등록일</dt><dd>${esc(store.createdOn || "—")}</dd></div>
      </dl>
      <p class="hint">매장 비밀번호는 대표가 '매장 관리'에서 초기화해요. 대표 계정을 멈추면 매장 계정도 로그인할 수 없어요.</p>
      <div class="ochips">
        <button class="text-btn" type="button" data-fr="view-as" data-store="${esc(store.id)}">이 가맹 대표 화면 보기</button>
      </div>

      </div>
      <div class="fr-part">
      <h4>매장</h4>
      <div class="fr-form">
        ${field("매장 이름", "name")}
        ${field("매장 담당자 (받는 사람)", "owner")}
        ${frPhone("매장 연락처", 'data-fr-store-field="phone"', store.phone)}
        <label>계약 기기 수 <small>4대 단위</small><select data-fr-store-field="devices">${deviceOptions}</select></label>
        <p class="span-2 hint">주소 · 해외 주소는 영문으로 적어요(국제 택배 송장에 그대로 찍혀요). 발주 카드는 기본으로 이 주소로 보내고, 발주할 때 바꿀 수 있어요.</p>
        <label>국가<select data-fr-store-field="country">${frCountryOptions(store.country)}</select></label>
        ${field("주 / 도 / 성 (State · Province)", "province")}
        ${field("시 / 군 / 구 (City)", "city")}
        ${field("우편번호 (Postal code)", "postcode")}
        <label class="span-2">주소 (Address line 1)<input data-fr-store-field="address" value="${esc(store.address || "")}" placeholder="번지, 도로명" /></label>
        <label class="span-2">상세 주소 (Address line 2)<input data-fr-store-field="addressDetail" value="${esc(store.addressDetail || "")}" placeholder="건물, 층, 호수" /></label>
        <label>매장 상태
          <select data-fr-store-field="status">
            <option value="active" ${store.status === "active" ? "selected" : ""}>운영 중</option>
            <option value="inactive" ${store.status === "inactive" ? "selected" : ""}>멈춤</option>
          </select>
        </label>
      </div>
      <h4>취급 아이돌 그룹 <small>${store.groups.length}개 · 발주하면 자동으로 생겨요</small></h4>
      <div class="fr-checks">${groupChecks}</div>

      </div>
      <div class="fr-part">
      <p class="hint">재고는 '매장 재고', 판매 수량은 '기기 판매'에서 봐요.</p>
      ${(() => {
        const open = frStoreOpenOrders(store.id);
        if (frUi.deleteAsk !== store.id) return `${UI.fold(`<summary>가맹점 삭제</summary><p>계약이 끝난 가맹점을 목록에서 빼요. 지난 발주와 입금 기록은 남아요.</p><button class="text-btn fr-danger" type="button" data-fr="store-delete-ask">가맹점 삭제</button>`)}`;
        if (open.length) return `${UI.box(`<p class="fr-warn"><b>지금은 삭제할 수 없어요.</b> 진행 중인 발주가 ${open.length}건 있어요(${open.map((order) => esc(order.id)).join(", ")}). 먼저 끝내거나 취소해요.</p><button class="text-btn" type="button" data-fr="store-delete-back">닫기</button>`)}`;
        return `${UI.box(`<p class="fr-warn"><b>${esc(store.name)}을(를) 삭제할까요?</b> 이 가맹점은 로그인할 수 없게 되고, 가맹점 목록·매장 재고·기기 판매에서 빠져요. 남은 매장 재고 ${frStockTotal(store.id)}장도 함께 빠져요. 지난 발주와 입금 기록은 남아요. 삭제한 내역에 남아서 되살릴 수 있어요.</p>
          <div class="ochips"><button class="save" type="button" data-fr="store-delete">삭제</button><button class="text-btn" type="button" data-fr="store-delete-back">취소</button></div>`)}`;
      })()}
      </div>
      </div>
    </section>`;
}

/* ---------- 본사: 발주 관리 ---------- */

function frVisibleOrders() {
  // 최근 발주가 위로
  return fr.orders.slice().sort((a, b) => (b.requestedOn + b.id).localeCompare(a.requestedOn + a.id)).filter((order) => {
    if (frUi.orderStore && order.franchiseId !== frUi.orderStore) return false;
    if (frUi.orderStep === "all") return true;
    return frHqStage(order.status) === frUi.orderStep;
  });
}

function frRenderOrders() {
  const seg = `
    <div class="oseg" role="tablist">
      <button type="button" class="${frUi.orderTab === "list" ? "on" : ""}" data-fr-tab="list">발주 목록 <b>${fr.orders.length}</b></button>
      <button type="button" class="${frUi.orderTab === "poca" ? "on" : ""}" data-fr-tab="poca">포카 주문${fr.orders.some((order) => order.status === "confirmed") ? ` <b>${frNum(fr.orders.filter((order) => order.status === "confirmed").reduce((sum, order) => sum + frQty(order), 0))}장</b>` : ""}</button>
      <button type="button" class="${frUi.orderTab === "settle" ? "on" : ""}" data-fr-tab="settle">입금 내역</button>
      ${hqCan("money") ? `<button type="button" class="${frUi.orderTab === "pokai" ? "on" : ""}" data-fr-tab="pokai">포카 결제</button>` : ""}
    </div>`;
  if (frUi.orderTab === "pokai" && !hqCan("money")) frUi.orderTab = "list";
  if (frUi.orderTab === "pokai") {
    frRenderPokai(seg);
    return;
  }
  if (frUi.orderTab === "poca") {
    frRenderPoca(seg);
    return;
  }
  if (frUi.orderTab === "settle") {
    frRenderSettle(seg);
    return;
  }
  const base = fr.orders.filter((order) => !frUi.orderStore || order.franchiseId === frUi.orderStore);
  const countOf = (id) => base.filter((order) => id === "all" || frHqStage(order.status) === id).length;
  const step = (id, label, extra = "") => `<button type="button" class="ostep${frUi.orderStep === id ? " on" : ""}${extra}" data-fr-step="${id}"><span>${label}</span><b>${countOf(id)}</b></button>`;
  const steps = FR_HQ_STEPS.map(([id, label]) => step(id, label)).join(`<i class="ostep-arrow" aria-hidden="true"></i>`);
  const rows = frVisibleOrders();
  if (!rows.some((order) => order.id === frUi.orderId)) frUi.orderId = rows[0]?.id || "";
  const body = rows.map((order) => `
    <tr class="${order.id === frUi.orderId ? "on" : ""}" data-fr-pick-order="${esc(order.id)}">
      <td class="id">${esc(order.id)}${order.splitRoot ? ` <small class="dim">나눔</small>` : ""}</td>
      <td>${esc(frStoreName(order.franchiseId))}</td>
      ${frLinesCell(order)}
      <td class="num">${frQty(order)}장</td>
      <td class="num">${order.total ? frKrw(order.total) : `<span class="dim">—</span>`}</td>
      <td>${esc(order.requestedOn.slice(5))}</td>
      <td>${frBadge(order.status)}</td>
      <td>${frPayCell(order)}</td>
    </tr>`).join("");
  const waiting = fr.orders.filter((order) => order.status === "confirmed").length;
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">
      ${seg}
      <div class="actions">
        <button class="text-btn" type="button" data-fr="supplier-excel" ${waiting ? "" : "disabled"}>포카 주문 목록 <b>${waiting}</b></button>
        <button class="text-btn" type="button" data-fr="orders-excel" ${rows.length ? "" : "disabled"}>목록 엑셀 <b>${rows.length}</b></button>
      </div>
    </div>
    <div class="ofilters">
      <label>가맹점
        <select data-fr-order-store>
          <option value="">전체</option>
          ${fr.franchises.map((store) => `<option value="${esc(store.id)}" ${store.id === frUi.orderStore ? "selected" : ""}>${esc(store.name)}</option>`).join("")}
        </select>
      </label>
    </div>
    <div class="osteps-row">
      <div class="osteps">${steps}</div>
      <div class="oviews">${step("all", "전체", " is-view")}${step("rejected", "반려·취소", " is-view is-exc")}</div>
    </div>
    <p class="otodo"><b>${(FR_HQ_STEPS.find(([id]) => id === frUi.orderStep) || [])[1] || (frUi.orderStep === "rejected" ? "반려·취소" : "전체")}</b> ${FR_TODO[frUi.orderStep] || ""}</p>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>발주번호</th><th>가맹점</th><th>그룹 수</th><th>장수</th><th>금액</th><th>발주일</th><th>할 일</th><th>가맹점 입금</th></tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="8">이 단계의 발주가 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const order = fr.orders.find((item) => item.id === frUi.orderId);
  document.getElementById("detail").innerHTML = order ? frOrderDetail(order, "hq") : `<p class="empty">발주를 고르면 상세가 나와요.</p>`;
}

// 선결제 금액과 실제 보낸 장수 금액의 차이. 덜 보냈을 때만 0보다 크다.
// 부족분 처리(2026-12-07): 덜 보냈거나(차액) 매장이 덜 받았을 때(수령 차이), 본사가 어떻게 처리했는지 적는다.
// settle = { how: refund 환불 | reship 추가 발송 | credit 다음 발주에서 차감 | none 처리 없음, on, amount, qty, tracking, memo }
const FR_SETTLE = { refund: "환불", reship: "추가 발송", credit: "다음 발주에서 차감", none: "처리 없이 종료" };
function frSettled(order) { return order.settle || (order.diffChecked ? { how: "none", on: String(order.diffChecked).slice(0, 10), memo: "확인함" } : null); }
function frNeedsSettle(order) { return Boolean(frShortAmount(order) || frReceiveDiff(order)) && !frSettled(order); }
function frSettleText(order) {
  const done = frSettled(order);
  if (!done) return "";
  const detail = done.how === "refund" ? ` ${frKrw(done.amount)}` : done.how === "reship" ? ` ${done.qty ? `${done.qty}장 · ` : ""}${done.tracking || ""}` : done.how === "credit" && done.amount ? ` ${frKrw(done.amount)}` : "";
  return `${done.on || ""} ${FR_SETTLE[done.how] || ""}${detail}`.trim();
}
function frSettleBox(order) {
  const short = frShortAmount(order);
  const diff = frReceiveDiff(order);
  if (!short && !diff) return "";
  const why = [short ? `<b>덜 보낸 차액 ${frKrw(short)}.</b> 주문보다 적게 보냈어요.` : "", diff ? `<b>수령 차이 ${diff}장.</b> 매장이 받은 장수가 보낸 장수와 달라요. 매장 재고는 매장이 받은 장수로 늘었어요.` : ""].filter(Boolean).join("<br>");
  const done = frSettled(order);
  if (done) return `${UI.box(`<p class="fr-warn">${why}</p><p><b>처리: ${esc(frSettleText(order))}</b>${done.memo ? ` <small class="dim">${esc(done.memo)}</small>` : ""}</p><button class="text-btn" type="button" data-fr="settle-reset">다시 적기</button>`)}`;
  return `${UI.box(`
      <p class="fr-warn">${why}</p>
      <p class="hint">가맹점은 이미 전액을 냈어요. 어떻게 처리했는지 적어야 이 발주가 끝나요.</p>
      ${UI.fields([
        { label: "처리 방법", html: `<select id="fr-settle-how">${Object.entries(FR_SETTLE).map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}</select>` },
        { label: "처리일", html: `<input id="fr-settle-on" type="date" value="${frDay()}" />` },
        { label: "금액 (원)", attrs: 'data-for="refund credit"', html: `<input id="fr-settle-amount" type="number" min="0" value="${short || ""}" />` },
        { label: "추가로 보낸 장수", attrs: 'data-for="reship"', html: `<input id="fr-settle-qty" type="number" min="0" />` },
        { label: "송장번호", attrs: 'data-for="reship"', html: `<input id="fr-settle-tracking" placeholder="송장번호" />` },
        { label: "메모", wide: true, html: `<input id="fr-settle-memo" placeholder="환불 계좌, 사유 등" />` },
      ], 2)}
      <p class="hint" data-for="reship">추가로 보낸 카드는 매장이 받으면 매장 재고의 재고 수정(추가)으로 올려요.</p>
      <button class="save wide" type="button" data-fr="settle">처리 내용 저장</button>
    `, ` fr-settle`, `data-how="refund"`)}`;
}
function frShortAmount(order) {
  // 선결제 발주만 차액이 생긴다. 전환 전 발주는 보낸 수량만큼만 청구했다.
  if (order.billing === "shipped" || !["shipped", "done"].includes(order.status)) return 0;
  return Math.max(0, Number(order.total || 0) - frLinesTotal(order, true));
}
function frStepper(order) {
  if (order.status === "canceled") return `<p class="ohold">${esc(frStatusText("canceled"))} · ${esc(order.canceledOn || "")}${order.cancelReason ? ` · ${esc(order.cancelReason)}` : ""}</p>`;
  if (order.status === "rejected") return `<p class="ohold">${esc(frStatusText("rejected"))}${order.rejectReason ? ` · ${esc(order.rejectReason)}` : ""}</p>`;
  const index = FR_STATUS.findIndex(([id]) => id === frStage(order.status));
  return `<ol class="ostepper">${FR_STATUS.map(([id, label], i) => `<li class="${i < index ? "past" : i === index ? "now" : ""}"><i></i><span>${esc(frIsStore() ? frStatusText(id) : label)}</span></li>`).join("")}</ol>`;
}

function frOrderDetail(order, view) {
  const store = frStore(order.franchiseId);
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "";
  const hq = view === "hq";
  const lineRows = order.lines.map((line) => {
    const receipt = order.receipt?.[line.artistId];
    const shipped = ["shipped", "done"].includes(order.status) ? frShipQtyOf(order, line.artistId) : "";
    const got = order.status === "done" ? frGotOf(order, line.artistId) : "";
    // 그룹마다 두 줄: 위 = 가수 · 단가, 아래 = 주문 · 보냄(2026-12-10 사용자: 주문했고 보냈으면 끝). (매장 받음 경고 줄도 뺐다, 2026-12-10 사용자)
    // 2026-12-10 컴포넌트화: 그룹마다 큰 상자 → 수량 표(UI.qtyTable) 한 줄. 단가는 그룹 이름 아래 작게.
    return {
      whoHtml: `${frWho(line.artistId)}<small class="dim fr-rcv-price">공급가 ${frNum(line.unitPrice || frPrice(line.artistId))}원 (1장당)</small>`,
      midHtml: `${line.qty}장`,
      endHtml: `<span class="fr-rcv-order${shipped !== "" && shipped < line.qty ? " fr-low" : ""}">${shipped === "" ? "—" : `${shipped}장`}</span>`,
    };
  });
  let action = "";
  if (!hq) return frMyOrderDetail(order);
  if (hq) action = frHqAction(order);
  else if (order.status === "shipped") {
    action = `${UI.box(`<p>카드가 도착했으면 수령 처리해요. 보낸 수량만큼 매장 재고가 늘어나요.</p><button class="save wide" type="button" data-fr="store-receive">수령 처리 (${frShipQty(order)}장)</button>`)}`;
  } else {
    const storeTodo = { requested: "본사가 확인하고 있어요.", confirmed: "본사가 공급사에 주문하고 있어요.", supplier: "카드를 준비하고 있어요.", received: "본사가 검수를 마치고 보낼 준비를 하고 있어요.", done: "수령이 끝났어요.", rejected: "본사가 반려했어요." };
    action = `${UI.box(`<p>${storeTodo[order.status] || ""}</p>`, ` done`)}`;
  }
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(order.id)}</h3>${frBadge(order.status)}</div>
      ${frStepper(order)}
      <dl>
        ${hq ? row("가맹점", esc(store?.name || "")) : ""}
        ${row("발주일", esc(order.requestedOn))}
        ${row("금액", `${frKrw(order.total || frLinesTotal(order))} <small class="dim">${order.billing === "shipped" ? "보낸 수량 × 단가 (선결제 전 방식)" : "주문 장수 × 단가"}</small>`)}
        ${hq && !FR_PREP.includes(order.status) && order.status !== "requested" && order.status !== "rejected" && !(order.status === "canceled" && !order.paidOn) ? row("입금", order.billing === "shipped" ? `<span class="dim">월 정산 (입금일 기록 없음)</span>` : order.paidOn ? `${esc(order.paidOn)} 확인${order.paidMemo ? ` · ${esc(order.paidMemo)}` : ""}` : `<span class="fr-low">미입금</span>`) : ""}
        ${hq && frShortAmount(order) ? row("차액", `${frKrw(frShortAmount(order))} <small class="${frSettled(order) ? "dim" : "fr-low"}">${frSettled(order) ? esc(frSettleText(order)) : "덜 보낸 만큼 · 처리 필요"}</small>`) : ""}
        ${hq ? row("공급사 주문", order.supplierOn ? `${esc(order.supplierOn)}${order.supplierMemo ? ` · ${esc(order.supplierMemo)}` : ""}` : "") : ""}
        ${order.status === "canceled" ? row("취소", `${esc(order.canceledOn || "")} · ${order.canceledBy === "store" ? "가맹점이 취소" : "본사가 취소"}${order.cancelReason ? ` · ${esc(order.cancelReason)}` : ""}`) : ""}
        ${order.status === "canceled" && order.paidOn ? row("환불", order.refundedOn ? `${esc(order.refundedOn)} 환불함 · ${frKrw(order.total)}` : `<span class="fr-low">${frKrw(order.total)} 돌려줘야 해요</span>`) : ""}
        ${order.splitRoot ? row("나눠 보냄", frSiblings(order).map((item) => `<button type="button" class="text-btn" data-fr-open-order="${esc(item.id)}">${esc(item.id)}</button> ${frBadge(item.status)}`).join(" ")) : ""}
        ${row("배송지", `${frShipText(frShipTo(order))}${order.shipTo?.assumed ? ` <small class="dim">발주 때 기록이 없어 가입 주소로 채움</small>` : ""}`)}
        ${row("송장", order.tracking ? `${esc(order.carrier)} <span class="mono">${esc(order.tracking)}</span>` : "")}
        ${row("특전 교환", (() => {
          const parts = order.lines.filter((line) => order.receipt?.[line.artistId]?.keep || order.receipt?.[line.artistId]?.sub)
            .map((line) => `${esc(frGroupName(line.artistId))} 특전 ${order.receipt[line.artistId].keep || 0}장 남김 · 본사 카드 ${order.receipt[line.artistId].sub || 0}장 넣음`);
          return parts.length ? `${parts.join("<br>")}${order.swapMemo ? `<br><small class="dim">${esc(order.swapMemo)}</small>` : ""} <small class="dim">본사만 보여요</small>` : "";
        })())}
        ${row("출고일", esc(order.shippedOn || ""))}
        ${order.autoReceived ? row("수령", `${esc(order.doneOn || "")} <span class="obadge">자동 수령</span>`) : ""}
        ${hq ? row("택배비", order.shipCost ? `${frKrw(order.shipCost)} <small class="dim">본사 부담</small>` : "") : ""}
        ${hq && !frClosed(order) && order.status !== "requested" ? row("포카 결제", (() => {
          const pays = frPaysOfOrder(order);
          if (!pays.length) return `<span class="dim">아직 안 적음</span> <button class="text-btn" type="button" data-fr-tab="pokai">포카 결제 ›</button>`;
          return pays.map((pay) => `${esc(pay.id)} ${frKrw(pay.amount)}${pay.orderIds.length > 1 ? ` <small class="dim">${pay.orderIds.length}건 묶음 중 이 발주 몫 ${frKrw(frPayShare(pay, order))}</small>` : ""}`).join("<br>");
        })()) : ""}
        ${hq && frOrderProfit(order) !== null ? row("발주 이익", `<b class="${frOrderProfit(order) < 0 ? "fr-bad" : ""}">${frKrw(frOrderProfit(order))}</b> <small class="dim">발주 ${frKrw(order.total)} − 매입 ${frKrw(frOrderCost(order))}${order.shipCost ? ` − 택배비 ${frKrw(order.shipCost)}` : ""}</small>`) : ""}
        ${row("수령일", esc(order.doneOn || ""))}
      </dl>
      ${hq && ["supplier", "requested"].includes(order.status) ? "" : `<h4>그룹별 수량 <small>${frQty(order)}장</small></h4>
      ${UI.qtyTable(["그룹", "주문", "보냄"], lineRows)}`}
      ${frSettleBox(order)}
      <h4>다음 할 일 <small>${FR_TASK_LABEL[order.status] || ""}</small></h4>
      ${frPayBlock(order)}${action}${frCancelBlock(order, "hq")}
    </section>`;
}

// 입금 확인. 결제는 시스템 밖(가맹점이 따로 송금)이고, 본사가 발주 금액과 맞는지 보고 날짜만 적는다.
// 발주 대기 중 언제든 할 수 있고, 배송중으로 바꾸려면 꼭 있어야 한다.
function frPayBlock(order) {
  if (!FR_PREP.includes(order.status)) return "";
  if (order.paidOn) return `${UI.box(`<p><b>입금 확인됨</b> ${esc(order.paidOn)} · ${frKrw(order.total)}${order.paidMemo ? ` · ${esc(order.paidMemo)}` : ""} <button class="text-btn" type="button" data-fr="unpaid">취소</button></p>`, ` done`)}`;
  return `
    ${UI.box(`
      <p><b>입금 확인 · ${frKrw(order.total)}</b> 가맹점이 보낸 금액이 발주 금액과 맞는지 통장에서 확인한 뒤 눌러요.${order.splitRoot ? ` <span class="dim">나눈 발주 ${frFamily(order).length}건 합계 ${frKrw(frFamily(order).reduce((sum, item) => sum + Number(item.total || 0), 0))} · 한 번 확인하면 같이 처리돼요.</span>` : ""}</p>
      ${UI.fields([{ label: "입금일", html: `<input id="fr-paid-on" type="date" value="${frDay()}" />` }, { label: "메모", html: `<input id="fr-paid-memo" placeholder="입금자명, 송금 방법" />` }], 2)}
      <button class="save wide" type="button" data-fr="paid">입금 확인</button>
    `)}`;
}
// 2026-12-10 사용자: 나눠 보내기는 우선 뺀다(화면에서만 숨김). 이미 나눈 발주는 그대로 보이고 처리된다.
// 나눠 보내기: 일부 그룹만 먼저 왔을 때 발주를 둘로 나눈다. 나눈 뒤에는 각각 검수·배송·매장 수령을 따로 한다.
// 포카 주문 전·카드 오는 중일 때만 나눈다(본사 도착 수량을 적은 뒤에는 수량 기록이 얽혀서 막는다).
function frSplitBlock(order) {
  if (!["confirmed", "supplier"].includes(order.status) || frQty(order) < 2) return "";
  const inputs = order.lines.map((line) => `<label>${frWho(line.artistId)} <small class="dim">주문 ${line.qty}</small><input type="number" min="0" max="${line.qty}" data-fr-split="${esc(line.artistId)}" value="${line.qty}" /></label>`).join("");
  return `
    ${UI.fold(`
      <summary>나눠 보내기 <small class="dim">일부만 먼저 보낼 때</small></summary>
      <p>먼저 보낼 장수를 그룹별로 적어요. 나중에 보낼 그룹은 0으로 적어요. 나머지는 새 발주로 나뉘어 따로 검수·배송해요. 입금은 한 번만 확인하면 같이 처리돼요.</p>
      <div class="fr-form">${inputs}</div>
      <button class="text-btn" type="button" data-fr="split">이대로 나누기</button>
    `)}`;
}
// 발주 취소(배송 전까지). 실수로 누르지 않게 한 번 더 묻는다.
function frCancelBlock(order, who) {
  const hq = who === "hq";
  if (order.status === "canceled" && hq && order.paidOn && !order.refundedOn) {
    return `${UI.box(`<p class="fr-warn"><b>환불 ${frKrw(order.total)}</b> 입금 확인된 발주를 취소했어요. 가맹점에 돌려준 뒤 눌러요.</p><button class="text-btn" type="button" data-fr="refunded">환불 완료로 표시</button>`)}`;
  }
  if (!frCanCancel(order)) return "";
  const warns = [];
  if (hq && ["supplier", "received"].includes(order.status)) warns.push("포카에 이미 주문한 카드예요. 포카와 먼저 정리해요.");
  if (order.paidOn) warns.push(hq ? `입금된 ${frKrw(order.total)}을 가맹점에 돌려줘야 해요.` : ft("s_cancel_paid"));
  const warnText = warns.map((text) => `<p class="hint fr-warn">${esc(text)}</p>`).join("");
  if (frUi.cancelAsk !== order.id) {
    return `${UI.fold(`<summary>${esc(hq ? "발주 취소" : ft("s_cancel"))}</summary><p>${esc(hq ? "배송 전까지만 취소할 수 있어요. 배송중이 되면 취소할 수 없어요." : ft("s_cancel_hint"))}</p>${warnText}${hq ? `<label>취소 사유<input id="fr-cancel-reason" placeholder="예: 가맹점 요청, 공급 불가" /></label>` : ""}<button class="text-btn" type="button" data-fr="cancel-ask">${esc(hq ? "발주 취소" : ft("s_cancel"))}</button>`)}`;
  }
  return `${UI.box(`<p class="fr-warn"><b>${esc(hq ? "이 발주를 취소할까요? 되돌릴 수 없어요." : ft("s_cancel_ask"))}</b></p>${warnText}<div class="fr-form"><button class="save" type="button" data-fr="cancel">${esc(hq ? "취소하기" : ft("s_cancel_yes"))}</button><button class="text-btn" type="button" data-fr="cancel-back">${esc(hq ? "돌아가기" : ft("s_cancel_no"))}</button></div>`)}`;
}
// 검수(보낼 장수) + 송장 입력을 한 단계로(2026-12-10 사용자: '카드 발송'과 '발송처리'가 두 번 같아 보임 → 하나로).
function frShipFields(order) {
  return `${UI.fields([
          { label: "배송회사", html: `<select id="fr-carrier">${CARRIERS_OVERSEAS.map((name) => `<option ${name === order.carrier ? "selected" : ""}>${name}</option>`).join("")}</select>` },
          { label: "송장번호", html: `<input id="fr-tracking" value="${esc(order.tracking || "")}" placeholder="송장번호" />` },
          { label: "택배비 (원)", html: `<input id="fr-shipcost" type="number" min="0" value="${esc(order.shipCost || "")}" />`, wide: true },
        ], 2)}
        <button class="save wide" type="button" data-fr="ship" ${order.paidOn ? "" : "disabled"}>발송처리</button>
        ${order.paidOn ? "" : `<p class="hint fr-warn">입금 확인이 돼야 발송처리할 수 있어요.</p>`}`;
}
function frHqAction(order) {
  if (order.status === "requested") {
    // 위쪽 그룹별 수량 표와 겹쳐서(2026-12-11 사용자) 표 하나로: 가수 · 공급가 / 주문 / 확인 수량(입력).
    const rows = order.lines.map((line) => ({
      whoHtml: `${frWho(line.artistId)}<small class="dim fr-rcv-price">공급가 ${frNum(line.unitPrice || frPrice(line.artistId))}원 (1장당)</small>`,
      midHtml: `${line.qty}장`,
      endHtml: `<input type="number" min="0" inputmode="numeric" aria-label="확인 수량" data-fr-line-qty="${esc(line.artistId)}" value="${line.qty}" />`,
    }));
    return `
      ${UI.box(`
        <h4>그룹별 수량 <small>${frQty(order)}장</small></h4>
        <p>포카에 물건이 있는지 먼저 확인해요. 일부만 되면 확인 수량을 고치고, 안 되면 반려해요. 확인하면 금액이 정해지고 가맹점이 그 금액을 입금해요.</p>
        ${UI.qtyTable(["그룹", "주문", "확인 수량"], rows)}
        <button class="save wide" type="button" data-fr="confirm">발주 확인</button>
        <label>반려 사유<input id="fr-reject-reason" placeholder="예: 공급 불가 그룹" /></label>
        <button class="text-btn" type="button" data-fr="reject">반려</button>
      `)}`;
  }
  if (order.status === "confirmed") {
    return `
      ${UI.box(`
        <p>포카에 전화로 주문한 뒤 눌러요. 여러 가맹점 발주를 합쳐 주문하려면 <button class="text-btn" type="button" data-fr-tab="poca">포카 주문 탭 ›</button>에서 한 번에 해요.</p>
        <label>주문일<input id="fr-supplier-on" type="date" value="${esc(order.supplierOn || frDay())}" max="${frDay()}" /></label>
        <label>포카 결제 금액 <small class="dim">이 발주만 따로 냈을 때</small><input id="fr-supplier-cost" type="number" min="0" placeholder="여러 발주를 한 번에 냈으면 비워 두고 '포카 결제' 탭에서 묶어요" /></label>
        <label>메모<input id="fr-supplier-memo" placeholder="담당자, 도착 예정일" value="${esc(order.supplierMemo || "")}" /></label>
        <button class="save wide" type="button" data-fr="supplier">공급사 주문 완료</button>
      `)}`;
  }
  if (order.status === "supplier") {
    // 2026-12-10 사용자: 포카 주문은 여러 가맹점을 합쳐 들어오니 발주별 '본사가 받은 장수'는 알 수 없다
    // → 주문한 장수 / 보낼 장수만. 보낼 장수는 주문 장수로 채워 두고 모자랄 때만 고친다.
    const rows = order.lines.map((line) => {
      const receipt = order.receipt?.[line.artistId];
      const arrived = receipt?.arrived ?? line.qty;
      const send = receipt ? Math.max(0, Number(receipt.got || 0) - Number(receipt.defect || 0)) : Math.min(arrived, line.qty);
      return {
        attrs: `data-fr-rcv-row="${esc(line.artistId)}" data-order-qty="${line.qty}"`,
        whoHtml: `${frWho(line.artistId)}<small class="dim fr-rcv-price">공급가 ${frNum(line.unitPrice || frPrice(line.artistId))}원 (1장당)</small>`,
        midHtml: `${line.qty}장`,
        endHtml: `<input type="number" min="0" inputmode="numeric" aria-label="보낼 장수" data-fr-got="${esc(line.artistId)}" value="${send}" />`,
        noteHtml: send < line.qty ? `<span class="fr-low">${line.qty - send}장 모자람</span>` : "",
      };
    });
    return `
      ${UI.box(`
        <h4>그룹별 수량 <small>${frQty(order)}장</small></h4>
        <p>카드가 오면 보낼 장수를 확인하고 송장을 적어 <b>발송처리</b>해요. 보낼 장수는 주문한 장수로 채워져 있어요. 모자라서 덜 보낼 때만 고쳐요.</p>
        ${UI.qtyTable(["그룹", "주문", "보낼 장수"], rows)}
        ${frShipFields(order)}
      `, ``, `data-fr-check`)}`;
  }
  if (order.status === "received") {
    const sums = order.lines.map((line) => `<div class="fr-shipsum"><span>${frWho(line.artistId)}</span><b>${frShipQtyOf(order, line.artistId)}장</b></div>`).join("");
    return `
      ${UI.box(`
        <p>검수한 카드를 포장해 보내고 송장을 적어요. 보내는 장수는 검수에서 적은 장수예요.</p>
        ${sums}
        ${frShipFields(order)}
      `)}`;
  }
  if (order.status === "shipped") return `${UI.box(`<p>가맹점 수령 처리를 기다려요.</p>`, ` done`)}`;
  if (order.status === "done") return `${UI.box(`<p>끝난 발주예요.</p>`, ` done`)}`;
  if (order.status === "canceled") return `${UI.box(`<p>배송 전에 취소한 발주예요.</p>`, ` done`)}`;
  return `${UI.box(`<p>반려한 발주예요.</p>`, ` done`)}`;
}

// 입금 내역. 선결제라 월 청구는 없고, 발주마다 입금 확인 여부만 본다. 그 달에 넣은 발주 기준.
function frPayRows(month) {
  // 전환 전 발주(billing "shipped")는 월 정산으로 처리돼 입금 확인 기록이 없으므로 넣지 않는다.
  return fr.orders.filter((order) => order.billing !== "shipped" && !frClosed(order) && order.status !== "requested" && order.requestedOn.startsWith(month))
    .sort((a, b) => (a.requestedOn + a.id).localeCompare(b.requestedOn + b.id));
}
function frRenderSettle(seg) {
  const month = frUi.settleMonth;
  const rows = frPayRows(month);
  const paid = rows.filter((order) => order.paidOn).reduce((sum, order) => sum + Number(order.total || 0), 0);
  const unpaid = rows.filter((order) => !order.paidOn).reduce((sum, order) => sum + Number(order.total || 0), 0);
  const short = rows.reduce((sum, order) => sum + frShortAmount(order), 0);
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${seg}
      <div class="actions"><button class="text-btn" type="button" data-fr="settle-excel" ${rows.length ? "" : "disabled"}>입금 내역 엑셀 <b>${rows.length}</b></button></div>
    </div>
    <div class="ofilters"><label>발주 월<input type="month" data-fr-settle-month value="${esc(month)}" /></label></div>
    <p class="otodo"><b>입금 내역</b> 발주는 선결제예요. 가맹점이 따로 입금하면 본사가 확인한 날을 발주에 적어요. 본사>가맹점 택배비는 본사 부담이라 받지 않아요.</p>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>발주번호</th><th>가맹점</th><th>발주일</th><th>금액</th><th>입금일</th><th>입금 메모</th><th>차액</th><th>차액 처리</th><th>상태</th></tr></thead>
        <tbody>${rows.map((order) => `<tr data-menu="fr-orders" data-fr-open-order="${esc(order.id)}"><td class="id">${esc(order.id)}</td><td>${esc(frStoreName(order.franchiseId))}</td><td>${esc(order.requestedOn)}</td><td class="num"><b>${frKrw(order.total)}</b></td><td>${order.paidOn ? esc(order.paidOn) : `<span class="fr-low">미입금</span>`}</td><td class="fr-paymemo">${order.paidMemo ? esc(order.paidMemo) : `<span class="dim">—</span>`}</td><td class="num ${frShortAmount(order) ? "" : "dim"}">${frShortAmount(order) ? frKrw(frShortAmount(order)) : "—"}</td><td>${frShortAmount(order) || frReceiveDiff(order) ? (frSettled(order) ? esc(frSettleText(order)) : `<span class="fr-low">처리 필요</span>`) : `<span class="dim">—</span>`}</td><td>${frBadge(order.status)}</td></tr>`).join("") || `<tr><td class="empty" colspan="8">이 달에 확인한 발주가 없어요.</td></tr>`}</tbody>
        <tfoot><tr><td>합계</td><td></td><td></td><td class="num">입금 <b>${frKrw(paid)}</b></td><td class="${unpaid ? "fr-low" : "dim"}">미입금 ${frKrw(unpaid)}</td><td></td><td class="num">${frKrw(short)}</td><td></td></tr></tfoot>
      </table>
    </div>`;
  document.getElementById("detail").innerHTML = "";
}

/* ---------- 본사: 매장 재고 ---------- */

// 매장 재고 표(2026-12-07). 그룹을 열로 펼치지 않는다: 그룹이 늘거나 매장마다 취급 그룹이 달라도 표 모양이 같다.
//   · 본사 목록(frStockGrid): 매장 한 줄 = 그룹 수 · 총 보유 · 확인할 그룹(품절·부족만 이름으로). 전체 그룹별 장수는 줄을 눌러 상세에서 본다.
//   · 매장 한 곳(frStockList): 그 매장이 취급하는 그룹만 세로로, 적은 순서로.
function frStockAlerts(store) {
  const list = store.groups.filter((id) => !frNeverHad(store.id, id)).map((id) => ({ id, qty: frStockOf(store.id, id) })).filter((item) => item.qty < FR_LOW).sort((a, b) => a.qty - b.qty);
  if (!list.length) return `<span class="dim">—</span>`;
  const text = (item) => `${frGroupName(item.id)} ${item.qty <= 0 ? ft("soldout") : `${item.qty}장`}`;
  const chip = (item) => `<span class="fr-chip${item.qty <= 0 ? " is-out" : ""}">${frFace(item.id, "fr-face sm")}${esc(frGroupName(item.id))}<b>${item.qty <= 0 ? esc(ft("soldout")) : `${item.qty}장`}</b></span>`;
  return `<span class="fr-chips" title="${esc(list.map(text).join(", "))}">${list.slice(0, 3).map(chip).join("")}${list.length > 3 ? `<span class="dim">외 ${list.length - 3}</span>` : ""}</span>`;
}
function frStockGrid(stores) {
  const head = `<tr><th>${ft("g_store")}</th><th>${ft("g_groups")}</th><th>${ft("g_total")}</th><th>확인할 그룹 <small class="dim">품절·${FR_LOW}장 미만</small></th><th>${ft("g_updated")}</th></tr>`;
  const body = stores.map((store) => `
    <tr class="${store.id === frUi.stockStore ? "on" : ""}" data-fr-pick-stock="${esc(store.id)}">
      <td class="id">${esc(store.name)}</td>
      <td class="num">${store.groups.length}</td>
      <td class="num"><b>${frStockTotal(store.id)}</b></td>
      <td class="fr-alerts">${frStockAlerts(store)}</td>
      <td>${esc(fr.stockUpdated?.[store.id] || "—")}</td>
    </tr>`).join("");
  return `<div class="table-wrap"><table class="order-table fr-table fr-grid"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}
function frStockList(store) {
  const rows = store.groups.map((id) => ({ id, qty: frStockOf(store.id, id), never: frNeverHad(store.id, id) })).sort((a, b) => a.never - b.never || a.qty - b.qty);
  if (!rows.length) return `<p class="hint">아직 그룹이 없어요. 발주하면 여기에 생겨요.</p>`;
  const state = (qty, never) => (never ? `<span class="dim">아직 없음</span>` : qty <= 0 ? `<span class="fr-low">${esc(ft("soldout"))}</span>` : qty < FR_LOW ? `<span class="fr-low">${esc(ft("o_low"))}</span>` : `<span class="dim">—</span>`);
  return `
    <table class="fr-lines fr-stocklist"><thead><tr><th>${ft("m_group")}</th><th>보유</th><th>상태</th></tr></thead>
      <tbody>${rows.map((item) => `<tr><td>${frWho(item.id)}</td><td class="num ${item.qty < FR_LOW && !item.never ? "fr-low" : ""}">${item.never ? "—" : `${item.qty}장`}</td><td>${state(item.qty, item.never)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>${ft("g_total")}</td><td class="num"><b>${frStockTotal(store.id)}장</b></td><td class="dim">${esc(fr.stockUpdated?.[store.id] || "")}</td></tr></tfoot>
    </table>`;
}
// 재고 기록 한 줄을 말로(2026-12-10 사용자: "-5 → 0", 메모 칸의 날짜가 무슨 뜻인지 모르겠다).
//   · 판매 기록의 메모는 '며칠 판매분'인지라 사유에 붙인다: "기기 판매 · 12/09분"
//   · 예전에 0 밑으로 내려간 기록은 "0장 · 3장 모자람"으로 보여 준다(재고는 0 밑으로 안 내려간다).
function frMoveParts(move) {
  const key = FR_REASON_KEY[move.reason];
  const base = key ? ft(key) : move.reason;
  const memo = String(move.memo || "");
  const day = memo.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  const reason = day ? `${base} · ${day[2]}/${day[3]}분` : base;
  const extra = day ? day[4].replace(/^\s*·\s*/, "") : memo;
  const after = Number(move.after);
  const short = after < 0 ? Math.min(-after, Math.abs(Number(move.delta))) : 0;
  const change = `${move.delta > 0 ? "+" : move.delta < 0 ? "−" : ""}${Math.abs(move.delta)}장`;
  const left = `${Math.max(0, after)}장${short ? ` <small class="fr-low">${short}장 모자람</small>` : ""}`;
  return { reason, extra, change, left, minus: move.delta < 0 };
}
// 옆 패널용 짧은 목록(2026-12-10 사용자: 옆 패널 표가 오른쪽이 잘린다 → 최근 몇 줄만, 전체는 넓은 화면으로).
function frMovesRecent(storeId, limit = 5) {
  const list = fr.moves.filter((move) => move.storeId === storeId).slice(0, limit);
  if (!list.length) return `<p class="hint">${ft("m_none")}</p>`;
  return `<ul class="fr-recent">${list.map((move) => { const p = frMoveParts(move); return `<li>
    <span class="fr-recent-top">${frWho(move.groupId)}<b class="${p.minus ? "is-minus" : ""}">${p.change}</b></span>
    <small class="dim">${esc(move.at.slice(5))} · ${esc(p.reason)} · 남은 ${p.left}</small>
  </li>`; }).join("")}</ul>`;
}
function frMovesTable(storeId, limit = 30) {
  const list = fr.moves.filter((move) => move.storeId === storeId).slice(0, limit);
  if (!list.length) return `<p class="hint">${ft("m_none")}</p>`;
  return `<table class="fr-lines fr-moves"><thead><tr><th>${ft("m_at")}</th><th>${ft("m_group")}</th><th>${ft("m_reason")}</th><th class="num">${ft("m_change")}</th><th class="num">남은 재고</th></tr></thead><tbody>${list.map((move) => { const p = frMoveParts(move); return `<tr><td>${esc(move.at.slice(5))}</td><td>${frWho(move.groupId)}</td><td>${esc(p.reason)}${p.extra ? `<small class="dim fr-move-memo">${esc(p.extra)}</small>` : ""}</td><td class="num ${p.minus ? "dim" : ""}">${p.change}</td><td class="num">${p.left}</td></tr>`; }).join("")}</tbody></table>`;
}

function frRenderStock() {
  if (!frUi.stockStore || !frStore(frUi.stockStore)) frUi.stockStore = fr.franchises[0]?.id || "";
  const histStore = frStore(frUi.stockHistory);
  if (histStore) {
    document.getElementById("main").innerHTML = `
      <div class="form-head">
        <button class="text-btn" type="button" data-fr="stock-history-close">‹ 매장 재고로</button>
        <h3>${esc(histStore.name)} 재고 히스토리</h3>
      </div>
      <div class="table-wrap">${frMovesTable(histStore.id, 300)}</div>`;
    document.getElementById("detail").innerHTML = "";
    return;
  }
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">매장을 누르면 그룹별 재고가 나와요. 숫자가 틀리면 오른쪽 재고 수정으로 고쳐요. <span class="fr-low-key">${FR_LOW}장 미만</span>은 부족으로 표시돼요.</p>
      <div class="actions"><button class="text-btn" type="button" data-fr="stock-excel">재고 엑셀</button></div>
    </div>
    ${frStockGrid(fr.franchises)}`;
  const store = frStore(frUi.stockStore);
  document.getElementById("detail").innerHTML = store ? `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(store.name)}</h3><span class="badge">총 ${frStockTotal(store.id)}장</span></div>
      <h4>그룹별 재고 <small>적은 순서</small></h4>
      ${frStockList(store)}
      <h4>재고 수정 <small>본사 관리자만</small></h4>
      ${UI.box(`
        <p>보통은 발주 수령과 판매 입력으로 자동으로 바뀌어요. 가맹점이 실제 장수와 다르다고 알려 왔을 때만 고쳐요.</p>
        <div class="fr-form">
          ${frMachineMode(store)
            ? `<label>기기<select id="fr-adj-machine">${frMachines(store).filter((machine) => machine.groupId).map((machine) => `<option value="${machine.no}">${esc(frMachineLabel(machine))} · ${esc(frGroupName(machine.groupId))} (${frMachineNow(store.id, machine.no)})</option>`).join("")}</select></label>`
            : `<label>그룹<select id="fr-adj-group">${[...store.groups, ...frGroups().filter((id) => !store.groups.includes(id))].map((id) => `<option value="${esc(id)}">${esc(frGroupName(id))} (${frStockOf(store.id, id)})</option>`).join("")}</select></label>`}
          <label>구분<select id="fr-adj-kind"><option value="in">추가 (+)</option><option value="sale">판매 (−)</option><option value="fix">조정 (±)</option></select></label>
          <label>수량<input id="fr-adj-qty" type="number" placeholder="조정은 -5처럼" /></label>
          <label>메모<input id="fr-adj-memo" placeholder="사유" /></label>
        </div>
        <button class="save wide" type="button" data-fr="adjust">반영</button>
      `)}
      <h4>최근 변동 <button class="text-btn" type="button" data-fr="stock-history" data-id="${esc(store.id)}">히스토리 전체 보기 ›</button></h4>
      ${frMovesRecent(store.id)}
    </section>` : "";
}

/* ---------- 본사: 기기 판매(수량만) ---------- */

function frSalesTotals(entry) {
  return Object.values(entry?.lines || {}).reduce((acc, line) => ({ qty: acc.qty + Number(line.qty || 0) }), { qty: 0 });
}
function frMonthDays(month) {
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(year, mon, 0).getDate();
  const today = frDay();
  const days = [];
  for (let d = last; d >= 1; d -= 1) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    if (date <= today) days.push(date);
  }
  return days;
}

function frRenderSales() {
  const stores = fr.franchises.filter((store) => !frUi.salesStore || store.id === frUi.salesStore);
  // 입력한 날만 보인다(2026-12-10 사용자: 미입력 줄은 빼기). 최근 날짜가 위.
  const rows = frMonthDays(frUi.salesMonth).flatMap((date) => stores.map((store) => ({ date, store, entry: fr.sales?.[store.id]?.[date], key: `${store.id}:${date}` }))).filter((row) => row.entry).sort((a, b) => b.date.localeCompare(a.date));
  const done = rows.filter((row) => row.entry);
  const sum = done.reduce((acc, row) => ({ qty: acc.qty + frSalesTotals(row.entry).qty }), { qty: 0 });
  if (!rows.some((row) => row.key === frUi.salesKey)) frUi.salesKey = done[0]?.key || "";
  const body = rows.map((row) => {
    const t = frSalesTotals(row.entry);
    return `<tr class="${row.key === frUi.salesKey ? "on" : ""}" data-fr-pick-sales="${esc(row.key)}">
      <td>${esc(row.date.slice(5))}</td><td>${esc(row.store.name)}</td>
      <td class="num">${row.entry ? `${t.qty}장` : "—"}</td>
      <td>${esc(row.entry.at.slice(5))}</td>
    </tr>`;
  }).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">가맹점이 매일 기기에서 팔린 장수를 그룹별로 입력해요. 금액은 받지 않고 수량만 봐요.</p>
      <div class="actions"><button class="text-btn" type="button" data-fr="sales-excel">판매 엑셀</button></div>
    </div>
    <div class="ofilters">
      <label>월<input type="month" data-fr-sales-month value="${esc(frUi.salesMonth)}" /></label>
      <label>가맹점<select data-fr-sales-store><option value="">전체</option>${fr.franchises.map((store) => `<option value="${esc(store.id)}" ${store.id === frUi.salesStore ? "selected" : ""}>${esc(store.name)}</option>`).join("")}</select></label>
    </div>
    <div class="stats">
      <div class="stat"><span>판매 수량</span><b>${frU(frNum(sum.qty), "장")}</b></div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>날짜</th><th>가맹점</th><th>판매 수량</th><th>입력</th></tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="4">기록이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const pick = rows.find((row) => row.key === frUi.salesKey);
  document.getElementById("detail").innerHTML = pick ? `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(pick.store.name)}</h3><span class="badge">${esc(pick.date)}</span></div>
      ${pick.entry ? `
        <table class="fr-lines"><thead><tr><th>그룹</th><th>판매 수량</th></tr></thead>
        <tbody>${Object.entries(pick.entry.lines).map(([id, line]) => `<tr><td>${frWho(id)}</td><td class="num">${line.qty}장</td></tr>`).join("")}</tbody></table>
        <p class="hint">입력 ${esc(pick.entry.at)}</p>` : `<p class="ohold">이 날 판매 수량이 입력되지 않았어요.</p>`}
    </section>` : `<p class="empty">날짜를 고르면 그룹별 판매 수량이 나와요.</p>`;
}

/* ---------- 본사: 발주 설정 (가맹 전용 발주 그룹) ---------- */

// 발주 설정(2026-12-09 다시 정리): 목록은 보기 전용(사진·이름·단가·발주 받기 스위치)이고, 줄을 누르면 그 그룹만 고친다.
// 고친 값은 바로 저장된다. 새 그룹은 이름과 단가를 적고 '추가'를 눌러야 생긴다(빈 그룹이 생기지 않게).
// '새 그룹 기본 단가'(fr.unitPrice)는 화면에서 뺐다. 값은 예전 발주 단가가 비었을 때의 대비값으로만 남는다.
function frAppArtists() {
  if (typeof categories === "undefined") return [];
  return categories.filter((item) => item.id !== "holding" && frAppArtistName(item));
}
function frAppArtistName(artist) {
  const name = typeof artistName === "function" ? artistName(artist.id) : "";
  return name && name !== "미분류" ? name : (artist.nameKo || artist.name || "");
}
/* ---------- 가수 요청(2026-12-11 사용자: 발주 목록에 없는 가수는 매장이 요청 → 본사가 확인 후 오픈, 오픈은 모든 매장에) ----------
   fr.artistReqs = [{ id, storeId, name, memo, at, by, status: "open" | "done" | "no", reason, groupId, doneAt }]
   본사는 같은 이름 요청을 한 줄로 묶어 본다. 오픈 = 그룹(공급가) 열기 + 전체 매장 공지. 어려움 = 요청한 매장에만 공지. */
function frArtistReqs() { if (!Array.isArray(fr.artistReqs)) fr.artistReqs = []; return fr.artistReqs; }
function frReqKey(name) { return String(name || "").trim().toLowerCase().replace(/\s+/g, ""); }
function frArtistReqGroups() {
  const map = new Map();
  frArtistReqs().forEach((req) => {
    const key = frReqKey(req.name);
    if (!map.has(key)) map.set(key, { key, name: req.name.trim(), open: [], closed: [] });
    (req.status === "open" ? map.get(key).open : map.get(key).closed).push(req);
  });
  return [...map.values()].sort((a, b) => b.open.length - a.open.length || String(b.open[0]?.at || "").localeCompare(String(a.open[0]?.at || "")));
}
// 이름으로 이미 있는 발주 그룹 / 앱 가수를 찾는다.
function frReqMatch(name) {
  const key = frReqKey(name);
  const group = (fr.groups || []).find((item) => [item.ko, frGroupName(item.id), item.appArtistId ? frAppArtistName(frAppArtists().find((a) => a.id === item.appArtistId)) : ""].some((v) => v && frReqKey(v) === key));
  if (group) return { group };
  const artist = frAppArtists().find((item) => [frAppArtistName(item), item.name, item.nameKo, item.nameEn, item.id].some((v) => v && frReqKey(v) === key));
  return artist ? { artist } : {};
}
function frArtistReqBlock(store) {
  const mine = frArtistReqs().filter((req) => req.storeId === store.id).slice(-5).reverse();
  const tone = { open: ["검토 중", "prep"], done: ["오픈됨", "done"], no: ["어려움", "bad"] };
  const list = mine.length ? `<ul class="fr-areq-mine">${mine.map((req) => `<li><b>${esc(req.name)}</b>${UI.chip(tone[req.status][0], tone[req.status][1])}<small class="dim">${esc(String(req.at).slice(5, 10).replace("-", "/"))} 요청${req.status === "no" && req.reason ? ` · ${esc(req.reason)}` : ""}${req.status === "done" ? " · 기기 ⚙ 설정에서 고를 수 있어요" : ""}</small></li>`).join("")}</ul>` : "";
  const form = frUi.areqOpen ? `<div class="fr-areq-form">
      <label>가수 이름<input data-fr-areq-name maxlength="30" placeholder="예: 아이브, NewJeans" /></label>
      <label>메모 <small class="dim">선택</small><input data-fr-areq-memo maxlength="80" placeholder="예: 손님 문의가 많아요" /></label>
      <div class="ochips"><button class="text-btn" type="button" data-fr-areq="cancel">취소</button><button class="save" type="button" data-fr-areq="send">요청 보내기</button></div>
    </div>` : "";
  return `<section class="fr-areq" id="fr-areq">
    <div class="fr-areq-cta"><span>원하는 가수가 없나요? <small class="dim">본사가 확인한 뒤 열면 모든 매장이 발주할 수 있어요</small></span>${frUi.areqOpen ? "" : `<button class="text-btn" type="button" data-fr-areq="open">가수 요청하기</button>`}</div>
    ${form}${list}
  </section>`;
}
function frArtistReqHq() {
  const groups = frArtistReqGroups();
  const open = groups.filter((g) => g.open.length);
  const done = frArtistReqs().filter((req) => req.status !== "open").slice(-6).reverse();
  if (!open.length && !done.length) return "";
  // 요청 카드(2026-12-11 사용자: 표 칸에 입력 칸이 끼어 잘렸다) — 위: 가수 · 상태 · 요청 수, 가운데: 요청 매장 · 메모, 아래: [공급가 + 오픈] 또는 [어려움 → 사유].
  const md = (d) => esc(String(d || "").slice(5, 10).replace("-", "/"));
  const cards = open.map((g) => {
    const m = frReqMatch(g.name);
    const where = m.group ? (m.group.orderable ? ["이미 발주 받는 중", "done"] : ["발주 그룹에 있음 · 멈춤", ""]) : m.artist ? ["앱 가수에 있음", "prep"] : ["앱에 없음 · 새 그룹으로", ""];
    const k = esc(g.key);
    const noOpen = frUi.areqNoKey === g.key;
    return `<article class="fr-areq-card">
      <header class="fr-areq-ch">
        ${m.group || m.artist ? frFace(m.group?.id || m.artist.id, "fr-areq-face") : `<span class="fr-areq-face is-empty" title="사진 없음"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5.5-5.5 4 4 2.5-2.5L20 18"/></svg></span>`}
        <div><b>${esc(g.name)}</b><span class="fr-areq-meta">${UI.chip(where[0], where[1])}<small class="dim">요청 ${g.open.length}곳 · 처음 요청 ${md(g.open[0].at)}</small></span></div>
      </header>
      <ul class="fr-areq-stores">${g.open.map((req) => `<li><b>${esc(frStoreName(req.storeId))}</b>${req.memo ? `<span>“${esc(req.memo)}”</span>` : `<span class="dim">메모 없음</span>`}<small class="dim">${md(req.at)}</small></li>`).join("")}</ul>
      <div class="fr-areq-acts">
        <label class="fr-areq-price"><span>공급가</span><input type="number" min="0" inputmode="numeric" data-fr-areq-price="${k}" value="${esc(m.group?.unitPrice || "")}" placeholder="예: 8000" /><small>원 / 장</small></label>
        <button class="save" type="button" data-fr-areq-ok="${k}">오픈하고 전체 매장에 알리기</button>
        <button class="text-btn fr-areq-nobtn" type="button" data-fr-areq-nomode="${k}" aria-expanded="${noOpen}">어려움</button>
      </div>
      ${noOpen ? `<div class="fr-areq-noform"><input data-fr-areq-reason="${k}" placeholder="어려운 이유 (요청한 매장에 그대로 보여요)" /><button class="text-btn" type="button" data-fr-areq-nomode="">취소</button><button class="save" type="button" data-fr-areq-no="${k}">요청 매장에 알리기</button></div>` : ""}
    </article>`;
  }).join("");
  return `<section class="policy-block fr-areq-hq">
    <h3>가수 요청 <small class="dim">${open.length ? `${open.length}건 · 오픈하면 모든 매장이 발주할 수 있어요` : "처리할 요청이 없어요"}</small></h3>
    ${cards ? `<div class="fr-areq-cards">${cards}</div>` : ""}
    ${done.length ? `<details class="fr-areq-done"><summary>처리한 요청 ${done.length}건</summary><ul>${done.map((req) => `<li>${esc(req.name)} · ${esc(frStoreName(req.storeId))} · ${req.status === "done" ? "오픈" : `어려움${req.reason ? ` (${esc(req.reason)})` : ""}`} · ${esc(String(req.doneAt || "").slice(0, 10))}</li>`).join("")}</ul></details>` : ""}
  </section>`;
}
function frReqNotice(to, type, title, body) {
  if (!Array.isArray(fr.notices)) fr.notices = [];
  fr.notices.push({ id: `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, from: "hq", type, title, body, to, at: frNow(), author: frWhoLabel(), readBy: {}, readWho: {} });
}
document.addEventListener("click", (event) => {
  const t = event.target;
  const a = t.closest("[data-fr-areq]");
  if (a) {
    const kind = a.dataset.frAreq;
    if (kind === "goto") { frUi.areqOpen = true; screen = "my-order"; render(); setTimeout(() => { document.getElementById("fr-areq")?.scrollIntoView({ block: "center" }); document.querySelector("[data-fr-areq-name]")?.focus(); }, 0); return; }
    if (kind === "open") { frUi.areqOpen = true; render(); setTimeout(() => document.querySelector("[data-fr-areq-name]")?.focus(), 0); return; }
    if (kind === "cancel") { frUi.areqOpen = false; render(); return; }
    if (kind === "send") {
      const store = frMe();
      const name = (document.querySelector("[data-fr-areq-name]")?.value || "").trim();
      const memo = (document.querySelector("[data-fr-areq-memo]")?.value || "").trim();
      if (!store) return;
      if (!name) { toast("가수 이름을 적어 주세요"); return; }
      const m = frReqMatch(name);
      if (m.group?.orderable) { toast(`${frGroupName(m.group.id)}은(는) 이미 발주할 수 있어요. 기기 ⚙ 설정에서 골라 주세요`); return; }
      if (frArtistReqs().some((req) => req.storeId === store.id && req.status === "open" && frReqKey(req.name) === frReqKey(name))) { toast("이미 요청한 가수예요. 본사가 확인하고 있어요"); return; }
      frArtistReqs().push({ id: `ar-${Date.now().toString(36)}`, storeId: store.id, name, memo, at: frNow(), by: frWhoLabel(), status: "open", reason: "", groupId: "", doneAt: "" });
      frUi.areqOpen = false;
      toast(`${name} 요청을 보냈어요. 본사가 확인하면 공지로 알려 드려요`);
      frRerender();
    }
    return;
  }
  const nm = t.closest("[data-fr-areq-nomode]");
  if (nm) { frUi.areqNoKey = nm.dataset.frAreqNomode; render(); setTimeout(() => document.querySelector(`[data-fr-areq-reason]`)?.focus(), 0); return; }
  const ok = t.closest("[data-fr-areq-ok]");
  const no = t.closest("[data-fr-areq-no]");
  if (!ok && !no) return;
  const key = (ok || no).dataset[ok ? "frAreqOk" : "frAreqNo"];
  const g = frArtistReqGroups().find((item) => item.key === key);
  if (!g || !g.open.length) return;
  if (ok) {
    const price = Number(document.querySelector(`[data-fr-areq-price="${CSS.escape(key)}"]`)?.value || 0);
    if (!price) { toast("공급가를 넣어야 오픈할 수 있어요"); return; }
    const m = frReqMatch(g.name);
    let group = m.group;
    if (!group) {
      const id = m.artist && !frGroup(m.artist.id) ? m.artist.id : `g-${Date.now().toString(36)}`;
      group = { id, ko: m.artist ? frAppArtistName(m.artist) : g.name, unitPrice: price, orderable: true, checkedOn: frDay(), appArtistId: m.artist?.id || "", image: "" };
      fr.groups.push(group);
    }
    Object.assign(group, { unitPrice: price, orderable: true, checkedOn: frDay() });
    delete group.pendingOpen;
    g.open.forEach((req) => Object.assign(req, { status: "done", groupId: group.id, doneAt: frNow() }));
    const name = frGroupName(group.id);
    frReqNotice("all", "normal", `${name} 발주를 받아요`, `매장 요청으로 ${name}을(를) 발주 그룹에 열었어요.\n공급가 ${frNum(price)}원 (1장당)\n기기 ⚙ 설정 › 가수에서 고르면 발주할 수 있어요.`);
    toast(`${name}을(를) 열었어요 · 모든 매장에 공지를 보냈어요`);
  } else {
    const reason = (document.querySelector(`[data-fr-areq-reason="${CSS.escape(key)}"]`)?.value || "").trim();
    if (!reason) { toast("어려운 이유를 적어 주세요. 요청한 매장에 그대로 보여요"); return; }
    g.open.forEach((req) => Object.assign(req, { status: "no", reason, doneAt: frNow() }));
    frUi.areqNoKey = "";
    frReqNotice([...new Set(g.open.map((req) => req.storeId))], "normal", `요청하신 ${g.name}은(는) 지금 어려워요`, reason);
    toast("요청한 매장에 공지로 알렸어요");
  }
  frRerender();
});
function frRenderSupply() {
  const open = frUi.supplyEdit || "";
  const editRow = (group, used, stores) => `<tr class="fr-sup-edit"><td colspan="4">
      <div class="fr-sup-form">
        <label class="fr-face-pick" aria-label="사진 바꾸기">${frFace(group.id)}<input type="file" accept="image/*" data-fr-group-image="${esc(group.id)}" /><small>사진 바꾸기</small></label>
        <label>그룹 이름<input data-fr-group-field="ko" data-id="${esc(group.id)}" value="${esc(group.ko || "")}" placeholder="그룹 이름" /></label>
        <label>공급가 (원, 1장당)${group.pendingOpen ? ` <small class="fr-sup-need">넣으면 발주를 받기 시작해요</small>` : ""}<input type="number" min="0" data-fr-group-field="unitPrice" data-id="${esc(group.id)}" value="${esc(group.unitPrice || "")}" placeholder="예: 8000" /></label>
        <div class="fr-sup-actions">
          ${used ? `<span class="dim">발주 기록이 있어 뺄 수 없어요${stores.length ? ` · 취급 ${stores.length}곳` : ""}</span>` : `<button class="text-btn danger" type="button" data-fr="remove-group" data-id="${esc(group.id)}">이 그룹 빼기</button>`}
          <button class="save" type="button" data-fr-sup-open="">닫기</button>
        </div>
      </div>
      <p class="hint">고치면 바로 저장돼요. 공급가를 바꾸면 <b>다음 발주부터</b> 적용되고, 이미 들어온 발주 금액은 매장이 발주한 때 공급가 그대로예요.</p>
    </td></tr>`;
  // 앱 가수 기준(2026-12-11 사용자): 앱은 스캔 입고 때 가수가 생긴다. 발주 그룹은 그 가수 목록을 그대로 보여 주고,
  // 스위치를 켜면 그 가수가 발주 그룹이 된다(이름 · 사진 공유). 앱에 없는 그룹만 아래에서 직접 추가한다.
  const apps = frAppArtists();
  const linked = (id) => (fr.groups || []).find((group) => group.appArtistId === id);
  const extra = (fr.groups || []).filter((group) => !apps.some((artist) => artist.id === group.appArtistId));
  const appRow = (artist) => {
    const group = linked(artist.id);
    if (group) return rowOf(group);
    const src = typeof profileSrc === "function" ? profileSrc(artist.id, "") : "";
    return `<tr class="fr-sup-row is-virtual">
      <td>${src ? `<span class="fr-face" style="background-image:url('${esc(src)}')"></span>` : `<span class="fr-face is-empty">${esc(frAppArtistName(artist).slice(0, 2))}</span>`}</td>
      <td><b>${esc(frAppArtistName(artist))}</b></td>
      <td class="num dim">—</td>
      <td><label class="fr-switch"><input type="checkbox" data-fr-supply-app="${esc(artist.id)}" /><i></i><span>안 받음</span></label></td>
    </tr>`;
  };
  const rowOf = (group) => {
    const stores = fr.franchises.filter((store) => store.groups.includes(group.id)).map((store) => store.name);
    const used = stores.length || fr.orders.some((order) => order.lines.some((line) => line.artistId === group.id));
    return `<tr class="fr-sup-row${open === group.id ? " on" : ""}" data-fr-sup-open="${open === group.id ? "" : esc(group.id)}">
      <td>${frFace(group.id)}</td>
      <td><b>${esc(group.ko || "이름 없음")}</b></td>
      <td class="num">${frKrw(group.unitPrice || 0)}</td>
      <td><label class="fr-switch"><input type="checkbox" data-fr-supply="${esc(group.id)}" ${group.orderable ? "checked" : ""} /><i></i><span>${group.orderable ? "받는 중" : "멈춤"}</span></label></td>
    </tr>${open === group.id ? editRow(group, used, stores) : ""}`;
  };
  const rows = apps.map(appRow).join("") || `<tr><td class="empty" colspan="4">앱에 아직 가수가 없어요. 스캔 입고를 하면 여기에 생겨요.</td></tr>`;
  const extraRows = extra.map(rowOf).join("");
  const d = frUi.supplyDraft;
  const addBlock = d ? `
      <div class="fr-sup-form fr-sup-new">
        <label>그룹 이름<input data-fr-sup-draft="ko" value="${esc(d.ko)}" placeholder="예: 아이브" /></label>
        <label>공급가 (원, 1장당)<input type="number" min="0" data-fr-sup-draft="unitPrice" value="${esc(d.unitPrice)}" placeholder="예: 8000" /></label>
        <div class="fr-sup-actions"><button class="text-btn" type="button" data-fr-sup-add="cancel">취소</button><button class="save" type="button" data-fr-sup-add="ok">추가</button></div>
      </div>
      <p class="hint">추가한 뒤 줄을 눌러 사진을 넣어요. 처음엔 발주를 받지 않는 상태(멈춤)로 생겨요.</p>`
    : `<button class="text-btn" type="button" data-fr-sup-add="open">+ 앱에 없는 그룹 추가</button>`;
  document.getElementById("main").innerHTML = `
    ${frArtistReqHq()}
    <section class="policy-block">
      <h3>발주 그룹 <small class="dim">앱 가수 기준</small></h3>
      <p class="hint">앱에서 스캔 입고로 생긴 가수가 그대로 나와요. 가맹점에 팔 가수만 스위치를 켜고 공급가(매장에 받는 1장 값)를 넣어요. 포카에 물건이 없으면 꺼요.</p>
      <div class="table-wrap">
        <table class="zone-table fr-groups fr-sup"><thead><tr><th>사진</th><th>그룹</th><th class="num">공급가 (1장당)</th><th>발주 받기</th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      <h3 class="fr-sup-extra-h">앱에 없는 그룹 <small class="dim">${extra.length}개 · 가맹점에만 파는 그룹</small></h3>
      ${extraRows ? `<div class="table-wrap"><table class="zone-table fr-groups fr-sup"><thead><tr><th>사진</th><th>그룹</th><th class="num">공급가 (1장당)</th><th>발주 받기</th></tr></thead><tbody>${extraRows}</tbody></table></div>` : ""}
      ${addBlock}
    </section>
    <section class="policy-block fr-sup-more">
      <h3>발주 규칙</h3>
      <div class="fr-sup-line"><span>처리 방식<small>매장이 늘면 주 1회 마감으로 묶어 보내요</small></span><select data-fr-setting="orderDay">${["들어올 때마다 처리", ...FR_WD.ko.map((day) => `주 1회 · ${day}요일 마감`)].map((label, i) => `<option value="${i}" ${Number(fr.orderDay || 0) === i ? "selected" : ""}>${label}</option>`).join("")}</select></div>
      <div class="fr-sup-line"><span>자동 수령<small>송장을 넣고 발송한 뒤 이 날짜가 지나도 매장이 수령을 안 누르면, 발주한 그대로 기기에 넣은 걸로 처리해요. 출고 ${FR_REMIND_DAYS}일째부터 매장에 미리 알려요.</small></span><select data-fr-setting="autoReceiveDays">${[0, 3, 5, 7, 10, 14].map((n) => `<option value="${n}" ${frAutoReceiveDays() === n ? "selected" : ""}>${n ? `출고 후 ${n}일` : "자동 수령 안 함"}</option>`).join("")}</select></div>
    </section>`;
}
document.addEventListener("click", (event) => {
  if (screen !== "fr-supply") return;
  const add = event.target.closest("[data-fr-sup-add]");
  if (add) {
    const kind = add.dataset.frSupAdd;
    if (kind === "open") frUi.supplyDraft = { ko: "", unitPrice: "" };
    if (kind === "cancel") frUi.supplyDraft = null;
    if (kind === "ok") {
      const d = frUi.supplyDraft || {};
      const name = String(d.ko || "").trim();
      const price = Number(d.unitPrice || 0);
      if (!name) return toast("그룹 이름을 적어 주세요");
      if (fr.groups.some((group) => (group.ko || "").trim() === name)) return toast("같은 이름의 그룹이 이미 있어요");
      if (!price) return toast("공급가를 적어 주세요");
      const id = `g-${Date.now().toString(36)}`;
      fr.groups.push({ id, ko: name, unitPrice: price, orderable: false, checkedOn: "", appArtistId: "", image: "" });
      frUi.supplyDraft = null;
      frUi.supplyEdit = id;
      return frRerender();
    }
    return render();
  }
  if (event.target.closest("input, select, label, .fr-sup-edit")) {
    const close = event.target.closest("button[data-fr-sup-open]");
    if (!close) return;
  }
  const row = event.target.closest("[data-fr-sup-open]");
  if (!row) return;
  frUi.supplyEdit = row.dataset.frSupOpen;
  render();
});
document.addEventListener("input", (event) => {
  const field = event.target.closest?.("[data-fr-sup-draft]");
  if (field && frUi.supplyDraft) frUi.supplyDraft[field.dataset.frSupDraft] = field.value;
});

/* ---------- 가맹점 화면 (가맹점 언어로) ---------- */

function frMyOrders() { return fr.orders.filter((order) => order.franchiseId === frRole); }

// 가맹 대표의 '매장 관리'(2026-12-09 사용자): 내 정보 + 매장 만들기 + 매장마다 아이디 · 초대 링크.
function frRenderMyStores() {
  const owner = frOwner(frSession?.id) || {};
  const stores = frOwnerStores();
  const open = stores.find((store) => store.id === frUi.myStoreId);
  const state = (store) => !store.loginId ? `<span class="dim">계정 없음</span>` : store.accountStatus === "inactive" ? UI.chip("멈춤", "warn") : store.accountStatus === "pending" ? UI.chip("첫 로그인 대기", "prep") : UI.chip("사용 중", "done");
  const temp = (key) => { const st = frStore(key); return st && st.accountStatus === "pending" ? frInviteBox(st, `${st.name} 매장`) : ""; };
  const field = (label, key, extra = "") => `<label>${label}<input data-fr-my-store-field="${key}" value="${esc(open?.[key] ?? "")}" ${extra} /></label>`;
  const draft = frUi.newStore || null;
  document.getElementById("main").innerHTML = `
    <section class="policy-block">
      <h3>내 정보 <small class="dim">가맹 대표</small></h3>
      <div class="fr-form">
        <label>아이디<input value="${esc(owner.loginId || "")}" readonly /></label>
        <label>이름<input data-fr-my-owner-field="name" value="${esc(owner.name || "")}" /></label>
        ${frPhone("연락처", 'data-fr-my-owner-field="phone"', owner.phone)}
        <label>이메일<input data-fr-my-owner-field="email" type="email" value="${esc(owner.email || "")}" /></label>
      </div>
    </section>
    <section class="policy-block">
      <div class="dash-h"><h3>내 매장 <small class="dim">${stores.length}곳</small></h3>${draft ? "" : `<button class="save" type="button" data-fr="my-store-new">+ 매장 추가</button>`}</div>
      <p class="hint">매장을 만들고 <b>초대 링크</b>를 매장에 보내면, 매장은 그 아이디로 로그인해서 <b>자기 매장만</b> 봐요. 발주는 매장이 직접 하거나, 대표가 위쪽에서 매장을 골라 대신 할 수 있어요. 계약 기기 수는 본사와 대표가 고칠 수 있어요.</p>
      ${draft ? `
      <div class="new-event-form">
        <div class="fr-form">
          <label>매장 이름<input data-fr-new-store="name" value="${esc(draft.name)}" placeholder="예: 하노이 2호점" /></label>
          <label>매장 아이디<input data-fr-new-store="loginId" value="${esc(draft.loginId)}" placeholder="예: hanoi01-2" autocomplete="off" /></label>
          ${frPhone("매장 연락처", 'data-fr-new-store="phone"', draft.phone)}
          <label>국가<select data-fr-new-store="country">${frCountryOptions(draft.country)}</select></label>
          <label>매장 담당자 (받는 사람)<input data-fr-new-store="owner" value="${esc(draft.owner || "")}" /></label>
          <label>주 / 도 / 성<input data-fr-new-store="province" value="${esc(draft.province || "")}" /></label>
          <label>시 / 군 / 구<input data-fr-new-store="city" value="${esc(draft.city || "")}" /></label>
          <label>우편번호<input data-fr-new-store="postcode" value="${esc(draft.postcode || "")}" /></label>
          <label class="span-2">주소 (영문)<input data-fr-new-store="address" value="${esc(draft.address || "")}" placeholder="본사가 카드를 보낼 주소" /></label>
          <label class="span-2">상세 주소<input data-fr-new-store="addressDetail" value="${esc(draft.addressDetail || "")}" /></label>
          <label>기기 수 <small>4대 단위 · 나중에 고칠 수 있어요</small><select data-fr-new-store="devices">${[4, 8, 12, 16, 20].map((n) => `<option value="${n}" ${Number(draft.devices ?? 4) === n ? "selected" : ""}>${n}대</option>`).join("")}</select></label>
        </div>
        <p class="login-error">${esc(draft.error || "")}</p>
        <div class="ochips"><button class="save" type="button" data-fr="my-store-add">매장 만들고 초대 링크 받기</button><button class="text-btn" type="button" data-fr="my-store-cancel">취소</button></div>
      </div>` : ""}
      <div class="table-wrap"><table class="order-table fr-table">
        <thead><tr><th>매장</th><th>매장 아이디</th><th>계정</th><th>계약 기기</th><th>매장 최종 접속</th></tr></thead>
        <tbody>${stores.map((store) => `<tr class="${store.id === frUi.myStoreId ? "on" : ""}" data-fr-my-store="${esc(store.id)}"><td class="id">${esc(store.name)}</td><td>${esc(store.loginId || "—")}</td><td>${state(store)}</td><td class="num">${store.devices ? `${store.devices}대` : `<span class="dim">아직 없음</span>`}</td><td>${esc(store.lastLogin || "—")}</td></tr>`).join("") || `<tr><td class="empty" colspan="5">아직 매장이 없어요. '+ 매장 추가'로 만들어요.</td></tr>`}</tbody>
      </table></div>
      ${open ? `
      <div class="fr-detail fr-my-store">
        <div class="odetail-head"><h3>${esc(open.name)}</h3>${state(open)}</div>
        ${temp(open.id)}
        <div class="fr-form">
          ${field("매장 이름", "name")}
          ${field("매장 아이디", "loginId", open.accountStatus === "pending" || !open.loginId ? 'autocomplete="off"' : "readonly")}
          ${field("매장 담당자 (받는 사람)", "owner")}
          ${frPhone("매장 연락처", 'data-fr-my-store-field="phone"', open?.phone)}
          <label>계약 기기 수 <small>4대 단위 · 본사와 대표가 고쳐요</small><select data-fr-my-store-field="devices">${[0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40].map((n) => `<option value="${n}" ${Number(open.devices || 0) === n ? "selected" : ""}>${n ? `${n}대` : "아직 없음"}</option>`).join("")}</select></label>
          <label>국가<select data-fr-my-store-field="country">${frCountryOptions(open.country)}</select></label>
          ${field("주 / 도 / 성", "province")}
          ${field("시 / 군 / 구", "city")}
          ${field("우편번호", "postcode")}
          <label class="span-2">주소 (영문)<input data-fr-my-store-field="address" value="${esc(open.address || "")}" /></label>
          <label class="span-2">상세 주소<input data-fr-my-store-field="addressDetail" value="${esc(open.addressDetail || "")}" /></label>
        </div>
        <div class="ochips">
          <button class="text-btn" type="button" data-fr="my-store-pw">${open.loginId ? "초대 링크 다시 만들기" : "매장 계정 만들기"}</button>
          ${open.loginId ? `<button class="text-btn" type="button" data-fr="my-store-lock">${open.accountStatus === "inactive" ? "매장 계정 다시 쓰기" : "매장 계정 멈추기"}</button>` : ""}
          <button class="text-btn" type="button" data-fr-switch-store="${esc(open.id)}">이 매장 화면 보기 ›</button>
        </div>
        <p class="hint">매장 직원이 바뀌거나 비밀번호를 잊으면 '초대 링크 다시 만들기'로 새 링크를 보내요. 이전 링크와 비밀번호는 더 못 써요.</p>
      </div>` : ""}
    </section>`;
}

// 대표의 '내 매장 전체'(2026-12-10): 매장마다 오늘 · 이번 달 매출, 마감 여부, 곧 품절 기기, 수령 대기를 한 줄로.
function frRenderMyAll() {
  const stores = frAccountStores();
  const info = stores.map((store) => {
    const machines = frMachines(store);
    const soon = machines.filter((machine) => machine.groupId && frMachineSoon(store.id, machine, frMachineNow(store.id, machine.no))).length;
    const shipping = fr.orders.filter((order) => order.franchiseId === store.id && order.status === "shipped").length;
    const closed = frMachineMode(store) ? Boolean(fr.machineDays?.[store.id]?.[frDay()]?.at) : Boolean(fr.sales?.[store.id]?.[frDay()]);
    return { store, soon, shipping, closed, today: frStoreDaySales(store, frDay()), month: frMonthCompare(store) };
  });
  const ref = stores[0];
  const sum = (fn) => info.reduce((acc, item) => acc + fn(item), 0);
  const monthTotal = sum((item) => item.month.thisMonth.money);
  const prevTotal = sum((item) => item.month.prev.money);
  const pct = prevTotal ? Math.round(((monthTotal - prevTotal) / prevTotal) * 100) : null;
  const trend = (p) => (p === null ? `<span class="dim">—</span>` : `<i class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "▲" : "▼"} ${Math.abs(p)}%</i>`);
  document.getElementById("main").innerHTML = `
    <div class="fr-kpis">
      <div class="fr-kpi"><span>오늘 매출 (마감한 매장)</span><b>${frShortMoney(ref, sum((item) => item.today.money))}</b><small>${info.filter((item) => item.closed).length} / ${stores.length}개 매장 입력</small></div>
      <div class="fr-kpi"><span>이번 달 매출</span><b>${frShortMoney(ref, monthTotal)}</b><small>지난달 같은 기간보다 ${trend(pct)}</small></div>
      <div class="fr-kpi"><span>곧 품절 기기</span><b class="${sum((item) => item.soon) ? "fr-bad" : ""}">${sum((item) => item.soon)}<small>대</small></b><small>전체 매장 합계</small></div>
      <div class="fr-kpi"><span>수령 대기</span><b>${sum((item) => item.shipping)}<small>건</small></b><small>배송중인 발주</small></div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table fr-all">
        <thead><tr><th>매장</th><th>오늘 마감</th><th>오늘 매출</th><th>이번 달 매출</th><th>지난달 대비</th><th>곧 품절 기기</th><th>수령 대기</th><th></th></tr></thead>
        <tbody>${info.map((item) => `<tr data-fr-switch-store="${esc(item.store.id)}">
          <td class="id">${esc(item.store.name)}<small class="fr-all-dev"> · 기기 ${frNum(item.store.devices || 0)}대</small></td>
          <td>${item.closed ? UI.chip("입력함", "done") : UI.chip("안 함", "warn")}</td>
          <td class="num">${item.closed ? frMoney(item.store, item.today.money) : `<span class="dim">—</span>`}</td>
          <td class="num"><b>${frMoney(item.store, item.month.thisMonth.money)}</b></td>
          <td class="num">${trend(item.month.pct)}</td>
          <td class="num ${item.soon ? "fr-bad" : ""}">${item.soon ? `${item.soon}대` : `<span class="dim">0</span>`}</td>
          <td class="num">${item.shipping ? `${item.shipping}건` : `<span class="dim">0</span>`}</td>
          <td><button class="text-btn" type="button">매장 보기 ›</button></td>
        </tr>`).join("")}</tbody>
      </table>
    </div>
    <p class="hint">'오늘 마감'은 매장이 오늘 '판매 입력'에서 기기마다 판매 장수를 적었는지예요. 매출은 판매 장수 × 판매가예요. 매장을 누르면 그 매장 대시보드로 가요.</p>`;
}

/* ---------- 매장 대시보드(2026-12-10): 한눈에 — 오늘 할 일 → 매출 → 기기 → 발주 ----------
   기기에 가수를 정한 매장에 쓴다. 매출은 마감 기록(판매 × 판매가)으로 계산한다. */
function frStoreDaySales(store, date) {
  const day = fr.machineDays?.[store.id]?.[date];
  if (!day) return { qty: 0, money: 0, has: false };
  return Object.keys(day.m || {}).reduce((acc, no) => {
    const row = frMachineRow(store.id, no, date);
    return row.has ? { qty: acc.qty + (row.sold || 0), money: acc.money + row.money, has: true } : acc;
  }, { qty: 0, money: 0, has: false });
}
function frStoreRangeSales(store, from, to) {
  return Object.keys(fr.machineDays?.[store.id] || {}).filter((d) => d >= from && d <= to)
    .reduce((acc, d) => { const x = frStoreDaySales(store, d); return { qty: acc.qty + x.qty, money: acc.money + x.money }; }, { qty: 0, money: 0 });
}
// 이번 달 1일~오늘 vs 지난달 1일~같은 날
function frMonthCompare(store) {
  const today = frDay();
  const thisMonth = frStoreRangeSales(store, `${today.slice(0, 7)}-01`, today);
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00`);
  d.setMonth(d.getMonth() - 1);
  const prevMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const prev = frStoreRangeSales(store, `${prevMonth}-01`, `${prevMonth}-${String(Math.min(Number(today.slice(8)), last)).padStart(2, "0")}`);
  const pct = prev.money ? Math.round(((thisMonth.money - prev.money) / prev.money) * 100) : null;
  return { thisMonth, prev, pct };
}
function frShortMoney(store, value) {
  const v = Number(value || 0);
  const unit = (FR_CURRENCY[store?.country] || [""])[0];
  const short = v >= 1e8 ? `${(Math.round(v / 1e7) / 10).toLocaleString("ko-KR")}억` : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString("ko-KR")}만` : frNum(v);
  return `${short}${unit ? ` ${unit}` : ""}`;
}
function frSalesBars(store, days = 14) {
  const list = Array.from({ length: days }, (_, i) => frDay(i - days + 1)).map((date) => ({ date, ...frStoreDaySales(store, date) }));
  const max = Math.max(1, ...list.map((item) => item.money));
  const total = list.reduce((sum, item) => sum + item.money, 0);
  return `
    <figure class="fr-bars" aria-label="최근 ${days}일 매출">
      <div class="fr-bars-plot">${list.map((item) => `
        <div class="fr-bar${item.date === frDay() ? " is-today" : ""}${item.has ? "" : " is-none"}" tabindex="0">
          <span class="fr-bar-fill" style="height:${item.has ? Math.max(2, Math.round((item.money / max) * 100)) : 0}%"></span>
          <span class="fr-bar-tip"><b>${esc(item.date.slice(5).replace("-", "/"))}</b>${item.has ? `${frMoney(store, item.money)}<br>${frNum(item.qty)}장` : "마감 기록 없음"}</span>
        </div>`).join("")}</div>
      <div class="fr-bars-axis">${list.map((item, i) => `<span>${i % 2 === (days - 1) % 2 ? esc(String(Number(item.date.slice(8)))) : ""}</span>`).join("")}</div>
      <figcaption>최근 ${days}일 합계 <b>${frMoney(store, total)}</b> · 마감한 날 기준</figcaption>
    </figure>`;
}
// 기기에 가수를 아직 안 정한 매장: 대시보드 · 발주 대신 '기기 설정부터' 안내(2026-12-10). 예전 그룹별 화면은 쓰지 않는다.
function frMachineSetupPrompt(store, what) {
  if (!frMachines(store).length) return `<section class="fr-setup-first">
      <h3>기기 수가 아직 없어요</h3>
      <p>이 매장의 계약 기기 수가 0대라 ${esc(what)}를 쓸 수 없어요. 가맹 대표(또는 본사)에게 기기 수를 정해 달라고 해 주세요.</p>
    </section>`;
  return `<section class="fr-setup-first">
      <h3>기기 설정부터 해요</h3>
      <p>기기마다 <b>가수 · 판매가</b>를 정하면 ${esc(what)}를 쓸 수 있어요. 매장에 있는 기기 ${frMachines(store).length}대를 하나씩 정해 주세요.</p>
      <button class="save" type="button" data-menu="my-machines">기기 관리로 가기 ›</button>
    </section>`;
}
function frRenderMyDash() {
  const store = frMe();
  if (!store) return;
  if (frMachineMode(store)) { frRenderMyDashMachines(store); return; }
  document.getElementById("main").innerHTML = frMachineSetupPrompt(store, "대시보드");
  return;
}

/* ---------- 대시보드 기기 현황(2026-12-11 사용자: 기기가 40대여도 같은 길이로. 봐야 할 기기만) ----------
   요약 한 줄(품절 · 3일 안 · 14일 안 · 정상 · 가수 미정) + 급한 순서 최대 6대. 전체는 기기 관리에서 본다. */
const FR_MLEVEL = { out: { label: "품절", tone: "bad" }, urgent: { get label() { return `${FR_URGENT_DAYS}일 안 품절`; }, tone: "bad" }, soon: { get label() { return `${FR_SOON_DAYS}일 안 품절`; }, tone: "caution" }, ok: { label: "정상", tone: "done" }, none: { label: "가수 미정", tone: "" } };
function frMachineLevel(store, machine) {
  if (!machine.groupId) return { level: "none", now: 0, days: null };
  const now = frMachineNow(store.id, machine.no);
  const fc = frMachineForecast(store.id, machine);
  const days = fc?.daysLeft ?? null;
  const level = now <= 0 ? "out" : days !== null && days <= FR_URGENT_DAYS ? "urgent" : frMachineSoon(store.id, machine, now) ? "soon" : "ok";
  return { level, now, days };
}
function frDashMachineWatch(store, machines) {
  const all = machines.map((machine) => ({ machine, ...frMachineLevel(store, machine) }));
  const count = (lv) => all.filter((item) => item.level === lv).length;
  const order = { out: 0, urgent: 1, soon: 2 };
  const watch = all.filter((item) => item.level in order).sort((a, b) => order[a.level] - order[b.level] || (a.days ?? 99) - (b.days ?? 99) || a.now - b.now);
  const chips = ["out", "urgent", "soon", "ok", "none"].filter((lv) => lv !== "none" || count(lv))
    .map((lv) => `<button type="button" class="fr-mw-chip t-${lv}${count(lv) ? "" : " is-zero"}" data-fr-mfocus="${lv}"><span>${FR_MLEVEL[lv].label}</span><b>${count(lv)}</b></button>`).join("");
  const rows = watch.slice(0, 6).map(({ machine, level, now, days }) => {
    const cap = Number(machine.cap || 0);
    const lvPct = cap ? Math.min(100, Math.round((Math.max(0, now) / cap) * 100)) : 0;
    const due = level === "out" ? "품절" : days === null ? FR_MLEVEL[level].label : days <= 0 ? "오늘" : `D-${days}`;
    return `<div class="fr-mw-row" role="row">
      <button type="button" class="fr-mw-who" data-fr-dash-machine="${machine.no}">${frFace(machine.groupId, "fr-mw-face")}<span><b>${machine.no}번 기기 · ${esc(frGroupName(machine.groupId))}</b>${machine.name ? `<small class="dim">${esc(machine.name)}</small>` : ""}</span></button>
      <span class="fr-mw-stock"><b>${frNum(Math.max(0, now))}</b><small>${cap ? ` / ${frNum(cap)}장` : "장"}</small><span class="fr-mc2-bar"><i data-tone="${frBarTone(now, lvPct, cap)}" style="width:${lvPct}%"></i></span></span>
      <span>${UI.chip(due, FR_MLEVEL[level].tone)}</span>
      <button type="button" class="text-btn fr-mw-order" data-fr="machine-order" data-no="${machine.no}">발주</button>
    </div>`;
  }).join("");
  return `<section class="dash-col fr-mw">
    <div class="dash-h"><h3>기기 현황 <small class="dim">전체 ${all.length}대 · 품절 예상은 최근 하루 평균 판매량 기준</small></h3><button class="text-btn" type="button" data-menu="my-machines">전체 기기 보기 ›</button></div>
    <div class="fr-mw-chips">${chips}</div>
    ${rows ? `<div class="fr-mw-list" role="table">${rows}</div>${watch.length > 6 ? `<button class="text-btn fr-mw-more" type="button" data-fr-mfocus="watch">주의 기기 ${watch.length - 6}대 더 보기 ›</button>` : ""}` : `<p class="fr-mw-empty">모든 기기 재고가 넉넉해요</p>`}
  </section>`;
}
function frRenderMyDashMachines(store) {
  const machines = frMachines(store);
  const soon = machines.map((machine) => ({ machine, now: frMachineNow(store.id, machine.no) })).filter((item) => item.machine.groupId && frMachineSoon(store.id, item.machine, item.now));
  const orders = frMyOrders().filter((order) => !["done", "rejected", "canceled"].includes(order.status));
  const shipping = orders.filter((order) => order.status === "shipped");
  const toPay = orders.filter((order) => FR_PREP.includes(order.status) && !order.paidOn && order.billing !== "shipped");
  const todayDone = Boolean(fr.machineDays?.[store.id]?.[frDay()]?.at);
  const missing = frMachineMissing(store);
  const countDue = machines.filter((machine) => frMachineCountDue(store.id, machine));
  // 오늘 할 일(2026-12-10 사용자: 표처럼 보여서 내가 해야 하는 건지 모르겠다) → 체크리스트.
  // 제목은 '~하기'로 무엇을 할지, 오른쪽 버튼은 바로 그 화면으로. 끝낸 마감은 체크된 줄로 남긴다. 할 일은 최대 5개.
  const day = (d) => d.slice(5).replace("-", "/");
  const payTotal = toPay.reduce((sum, order) => sum + Number(order.total || frLinesTotal(order)), 0);
  const closeAt = fr.machineDays?.[store.id]?.[frDay()]?.at;
  const todos = [
    (!todayDone || missing.length) && { urgent: missing.length > 0, title: todayDone ? `빠진 날 ${missing.length}일 판매 장수 적기` : "오늘 판매 장수 적기", text: missing.length ? `${todayDone ? "" : "빠진 날도 같이 적어요 · "}${missing.slice(0, 3).map(day).join(", ")}${missing.length > 3 ? ` 외 ${missing.length - 3}일` : ""}` : "기기마다 카운터를 보고 판매 장수를 적어요", btn: "적으러 가기", attrs: `data-menu="my-sales" data-fr-sales-day="${missing.length ? missing[0] : frDay()}"` },
    soon.length && { urgent: soon.some(({ now }) => now <= 0) || soon.length > 1, title: "곧 품절 기기", text: soon.map(({ machine, now }) => `${machine.no}번 ${now}장 남음`).join(" · "), btn: "발주하러 가기", attrs: `data-menu="my-order"` },
    toPay.length && { title: `발주 ${toPay.length}건 입금하기`, text: `${frKrw(payTotal)} · 입금해야 본사가 주문을 넣어요`, btn: "입금 정보 보기", attrs: `data-menu="my-ship"` },
    shipping.length && { title: `도착한 카드 수령 처리하기 (${shipping.length}건)`, text: frAutoReceiveNote(shipping) || "받은 카드를 기기에 넣고 몇 장 넣었는지 적어요", btn: "수령하러 가기", attrs: `data-menu="my-ship"` },
    countDue.length && { title: `기기 ${countDue.length}대 남은 장수 세기`, text: `${countDue.map((machine) => `${machine.no}번`).join(" · ")} · 일주일에 한 번 기기를 열어 실제로 세요`, btn: "세러 가기", attrs: `data-menu="my-sales" data-fr-sales-day="${frDay()}"` },
  ].filter(Boolean);
  const today = frStoreDaySales(store, frDay());
  const week = frStoreRangeSales(store, frDay(-6), frDay());
  const month = frMonthCompare(store);
  const ico = (name) => (typeof navIcon === "function" ? navIcon(name) : "");
  // 2026-12-10 사용자: 본사 대시보드 스타일(아이콘 · 큰 숫자 · 처리하러 가기 카드)을 가맹점에도.
  // 5개 항목을 늘 보여 준다(2026-12-10 사용자: 매일 확인할 5개를 항상, 할 일이 없으면 0건).
  const closeNeed = !todayDone || missing.length > 0;
  const slots = [
    { on: closeNeed, n: missing.length ? `${missing.length + (todayDone ? 0 : 1)}일` : "오늘", zeroN: "완료", label: "판매 장수 적기", todo: todos.find((t) => t && /판매 장수 적기/.test(t.title)), zeroText: `${closeAt ? `${closeAt.slice(11)}에 ` : ""}오늘 다 적었어요` },
    { on: soon.length > 0, n: `${soon.length}대`, zeroN: "0대", label: "곧 품절 기기", todo: todos.find((t) => t && t.title === "곧 품절 기기"), zeroText: "14일 안에 빌 기기가 없어요" },
    { on: toPay.length > 0, n: `${toPay.length}건`, zeroN: "0건", label: "발주 입금", todo: todos.find((t) => t && /입금하기/.test(t.title)), zeroText: "입금할 발주가 없어요" },
    { on: shipping.length > 0, n: `${shipping.length}건`, zeroN: "0건", label: "도착한 카드 수령", todo: todos.find((t) => t && /수령 처리/.test(t.title)), zeroText: "배송 중인 발주가 없어요" },
    { on: countDue.length > 0, n: `${countDue.length}대`, zeroN: "0대", label: "남은 장수 세기", todo: todos.find((t) => t && /남은 장수 세기/.test(t.title)), zeroText: "이번 주에 다 셌어요" },
  ];
  const cards = slots.map((slot) => UI.task(slot.on && slot.todo
    ? { label: slot.label, n: slot.n, unit: "", sub: slot.todo.text, go: slot.todo.btn, attrs: slot.todo.attrs, warn: slot.todo.urgent }
    : { label: slot.label, n: 0, zeroN: slot.zeroN, unit: "", zeroSub: slot.zeroText }));
  const inside = machines.reduce((sum, machine) => sum + (machine.groupId ? frMachineNow(store.id, machine.no) : 0), 0);
  const money = (v) => frShortMoney(store, v);
  document.getElementById("main").innerHTML = `
    <div class="dash-grid fr-store-dash">
      <section class="dash-col dash-todo">
        <div class="dash-h"><h3>오늘 할 일 <span class="count-pill">${slots.filter((slot) => slot.on).length}</span></h3><small class="dim">${esc(frDay())} 기준</small></div>
        <div class="task-grid">${cards.join("")}</div>
      </section>
      <section class="dash-col">
        <div class="dash-h"><h3>매출 현황</h3><button class="text-btn" type="button" data-menu="my-machines">기기별 기록 ›</button></div>
        ${UI.stats([
          { label: "매출", tag: "오늘", mainHtml: todayDone ? `<b>${money(today.money)}</b><span>· ${frNum(today.qty)}장</span>` : `<b class="dim">마감 전</b>`,
            rows: [{ label: "최근 7일", valueHtml: money(week.money), restHtml: `· ${frNum(week.qty)}장` }, { label: "이번 달", valueHtml: money(month.thisMonth.money), restHtml: `· ${frNum(month.thisMonth.qty || 0)}장` }],
            footHtml: month.pct === null ? "" : `<em class="${month.pct >= 0 ? "dash-up" : "dash-down"}">지난달 같은 기간보다 ${month.pct >= 0 ? "▲" : "▼"} ${Math.abs(month.pct)}%</em>` },
          { label: "기기 안 카드", tag: "지금", mainHtml: `<b>${frU(frNum(inside), "장")}</b>`,
            rows: [{ label: "운영 중인 기기", valueHtml: machines.filter((machine) => machine.groupId).length, restHtml: "대" }, { label: "곧 품절 기기", valueHtml: soon.length, strongCls: soon.length ? "fr-low" : "", restHtml: "대" }] },
          { label: "진행 중 발주", mainHtml: `<b>${frU(frNum(orders.length), "건")}</b>`,
            rows: [{ label: "입금할 발주", valueHtml: toPay.length, restHtml: `건 · ${frKrw(payTotal)}` }, { label: "배송 중", valueHtml: shipping.length, restHtml: "건" }] },
        ])}
      </section>
      ${frDashMachineWatch(store, machines)}
    </div>`;
}

// 그룹 묶음 규칙(4개 단위)은 없앴다(2026-12-09 사용자): 기기 4대에 같은 그룹을 여러 칸 넣을 수도, 4그룹을 다 넣을 수도 있다.
// 가맹점은 필요한 그룹을 몇 개든 골라 장수만 적는다. 기기 수는 가맹점의 '계약 기기 수'로만 보여 준다.
// 기기에 가수를 정한 매장은 기기별로 발주한다(초안 키 'm기기번호'). 아니면 예전처럼 그룹별.
function frDraftItems(store) {
  if (store && frMachineMode(store)) {
    return frMachines(store).filter((machine) => machine.groupId && frOrderable(machine.groupId))
      .map((machine) => ({ key: `m${machine.no}`, groupId: machine.groupId, machine, qty: Math.max(0, Math.floor(Number(frUi.draftOrder[`m${machine.no}`] || 0))) }));
  }
  return frGroups().filter((id) => frOrderable(id)).map((id) => ({ key: id, groupId: id, qty: Math.max(0, Math.floor(Number(frUi.draftOrder[id] || 0))) }));
}
function frDraftTotals() {
  const items = frDraftItems(frMe());
  const used = items.filter((item) => item.qty > 0);
  return {
    qty: used.reduce((sum, item) => sum + item.qty, 0),
    amount: used.reduce((sum, item) => sum + item.qty * frPrice(item.groupId), 0),
    groups: new Set(used.map((item) => item.groupId)).size,
    machines: used.filter((item) => item.machine).length,
  };
}
function frPackOk(total) { return total.groups > 0; }
function frPackText(total) { return total.machines ? `기기 ${total.machines}대 · 그룹 ${total.groups}개` : `그룹 ${total.groups}개`; }
function frPaintDraftTotal() {
  const total = frDraftTotals();
  document.querySelector("[data-fr-total-qty]").textContent = total.qty;
  document.querySelector("[data-fr-total-amount]").textContent = frKrw(total.amount);
  document.querySelector("[data-fr-pack]").textContent = frPackText(total);
  document.querySelector("[data-fr='place']").disabled = !total.qty || !frPackOk(total);
  // 기기별 발주 금액 · 추천 적용 표시(2026-12-11)
  document.querySelectorAll("[data-fr-line-sum]").forEach((el) => {
    const qty = Number(frUi.draftOrder[el.dataset.frLineSum] || 0);
    el.textContent = qty ? ft("o_line_sum", { n: frNum(qty), price: frKrw(Number(el.dataset.price)), sum: frKrw(qty * Number(el.dataset.price)) }) : "";
  });
  document.querySelectorAll(".fr-fill-btn[data-group]").forEach((el) => {
    const on = Number(frUi.draftOrder[el.dataset.group] || 0) === Number(el.dataset.qty);
    el.classList.toggle("is-applied", on);
    el.setAttribute("aria-pressed", String(on));
  });
}

function frRenderMyOrder() {
  const store = frMe();
  if (!store) return;
  if (!frMachineMode(store)) { document.getElementById("main").innerHTML = frMachineSetupPrompt(store, "발주"); document.getElementById("detail").innerHTML = ""; return; }
  // 공급 가능한 그룹은 어느 가맹점이든 발주할 수 있다. 공급이 꺼진 그룹은 이 매장이 갖고 있는 것만 알려 준다.
  const groups = frGroups().filter((id) => frOrderable(id));
  const off = store.groups.filter((id) => !frOrderable(id));
  const byMachine = frMachineMode(store);
  const total = frDraftTotals();
  if (!frUi.draftShip || frUi.draftShip.storeId !== store.id) frUi.draftShip = { storeId: store.id, editing: false, changed: false, ...frShipDefault(store) };
  const ship = frUi.draftShip;
  const card = (id) => {
    const qty = Number(frUi.draftOrder[id] || 0);
    const low = frStockOf(store.id, id) < FR_LOW && !frNeverHad(store.id, id);
    return `
      <div class="fr-pick${qty ? " on" : ""}">
        <div class="fr-pick-body">
          <div class="fr-pick-head">${frFace(id, "fr-pick-face")}<strong>${esc(frGroupName(id))}</strong></div>
          <span class="fr-pick-price">${esc(ft("o_per", { price: frKrw(frPrice(id)) }))}</span>
          <span class="${low ? "fr-low" : "dim"}">${esc(ft("o_have_n", { n: frStockOf(store.id, id) }))}${frNeverHad(store.id, id) ? " · 아직 없음" : frStockOf(store.id, id) <= 0 ? ` · ${ft("soldout")}` : low ? ` · ${ft("o_low")}` : ""}</span>
          <label class="fr-qty-field"><span class="fr-qty-lbl">발주 수량</span><span class="fr-qty-box"><input type="number" min="0" step="1" inputmode="numeric" data-fr-req="${esc(id)}" value="${qty || ""}" placeholder="장수 입력" aria-label="${esc(frGroupName(id))} 발주 수량" /><em>장</em></span></label>
        </div>
      </div>`;
  };
  // 기기별 발주 카드: 위는 기기 타일(남은 장수), 아래는 단가 · 추천 · 수량
  const machineCard = (machine) => {
    const key = `m${machine.no}`;
    const qty = Number(frUi.draftOrder[key] || 0);
    const now = frMachineNow(store.id, machine.no);
    const need = frMachineNeed(machine, now);
    const ok = frOrderable(machine.groupId);
    const fc = frMachineForecast(store.id, machine);
    return `
      <div class="fr-pick fr-pick-m${qty ? " on" : ""}${ok ? "" : " is-off"}${frUi.mFocus === machine.no ? " is-focus" : ""}">
        ${frMachineTile(store, machine)}
        <div class="fr-pick-body">
          ${ok ? `<span class="fr-pick-price">${esc(ft("o_per", { price: frKrw(frPrice(machine.groupId)) }))}</span>
          <span class="dim fr-fill-note">${frForecastText(fc)}</span>
          <label class="fr-qty-field"><span class="fr-qty-lbl">발주 수량</span><span class="fr-qty-box"><input type="number" min="0" step="1" inputmode="numeric" data-fr-req="${key}" value="${qty || ""}" placeholder="장수 입력" aria-label="${esc(frMachineLabel(machine))} 발주 수량" /><em>장</em></span></label>
          <div class="fr-fill-btns">
            ${fc?.suggest ? `<button class="text-btn fr-fill-btn" type="button" data-fr="qty-set" data-group="${key}" data-qty="${fc.suggest}"><span class="fr-fill-k">추천</span><b>+${frNum(fc.suggest)}장</b><small>${fc.suggest === need ? "가득 채움" : "2주치"}</small></button>` : ""}
            ${need && need !== fc?.suggest ? `<button class="text-btn fr-fill-btn is-soft" type="button" data-fr="qty-set" data-group="${key}" data-qty="${need}"><span class="fr-fill-k">가득</span><b>+${frNum(need)}장</b></button>` : !fc?.suggest ? `<span class="dim fr-fill-note">${Number(machine.cap) ? "가득 차 있어요" : "최대 장수를 정하면 가득 채우기를 추천해요"}</span>` : ""}
          </div>
          <p class="fr-pick-sum" data-fr-line-sum="${key}" data-price="${frPrice(machine.groupId)}"></p>` : `<span class="fr-low">지금 공급이 안 되는 그룹이에요</span>`}
        </div>
      </div>`;
  };
  // 리스트 보기 한 줄: 같은 data-fr-req · qty 버튼을 써서 합계 · 추천 표시가 그대로 돈다.
  const machineLine = (machine) => {
    const key = `m${machine.no}`;
    const qty = Number(frUi.draftOrder[key] || 0);
    const now = frMachineNow(store.id, machine.no);
    const need = frMachineNeed(machine, now);
    const ok = frOrderable(machine.groupId);
    const p = frMListParts(store, machine, now);
    const fc = p.fc;
    return `<div class="fr-ml-row${qty ? " on" : ""}${ok ? "" : " is-off"}">
      ${p.no}${p.who}${p.stock}<span>${p.badge}</span>
      ${ok ? `<span class="fr-ml-price">${frKrw(frPrice(machine.groupId))}</span>
      <span class="fr-ml-fill">${fc?.suggest ? `<button class="text-btn fr-fill-btn" type="button" data-fr="qty-set" data-group="${key}" data-qty="${fc.suggest}"><span class="fr-fill-k">추천</span><b>+${frNum(fc.suggest)}</b></button>` : ""}${need && need !== fc?.suggest ? `<button class="text-btn fr-fill-btn is-soft" type="button" data-fr="qty-set" data-group="${key}" data-qty="${need}"><span class="fr-fill-k">가득</span><b>+${frNum(need)}</b></button>` : ""}${!fc?.suggest && !need ? `<span class="dim">가득 참</span>` : ""}</span>
      <span class="fr-stepper"><input type="number" min="0" step="1" inputmode="numeric" data-fr-req="${key}" value="${qty || ""}" placeholder="0" aria-label="${esc(frMachineLabel(machine))}" /></span>
      <span class="fr-pick-sum fr-ml-sum" data-fr-line-sum="${key}" data-price="${frPrice(machine.groupId)}"></span>` : `<span class="fr-low fr-ml-offmsg">지금 공급이 안 되는 그룹이에요</span>`}
    </div>`;
  };
  const noGroup = frMachines(store).filter((machine) => !machine.groupId);
  const grid = byMachine
    ? `<div class="fr-mview-row">${frMViewSeg()}</div>${frMView() === "list" ? `<div class="fr-mlist fr-mlist-order">
        <div class="fr-ml-head"><span>기기</span><span>가수</span><span>남은 장수</span><span>품절 예상</span><span>공급가 (1장당)</span><span>추천</span><span>발주 수량</span><span>금액</span></div>
        ${frMachines(store).filter((machine) => machine.groupId).map(machineLine).join("")}
      </div>` : `<div class="fr-pick-grid fr-pick-grid-m">${frMachines(store).filter((machine) => machine.groupId).map(machineCard).join("")}</div>`}
       ${noGroup.length ? `<p class="hint">가수를 안 정한 기기 ${noGroup.length}대(${noGroup.map((machine) => esc(frMachineLabel(machine))).join(", ")}) · <button class="text-btn" type="button" data-menu="my-machines">기기 관리 ›</button></p>` : ""}`
    : `${frMachines(store).length ? `<p class="hint fr-warn">기기마다 가수를 정하면 기기별로 발주하고, 받을 때 어느 기기에 몇 장 넣었는지 적어 기기별로 관리해요. <button class="text-btn" type="button" data-menu="my-machines">기기 관리 ›</button></p>` : ""}
       <div class="fr-pick-grid">${groups.map(card).join("") || `<p class="empty">${ft("o_none")}</p>`}</div>`;
  // 가맹 대표는 매장을 골라 대신 발주한다(2026-12-09 사용자). 매장 계정은 자기 매장으로만 발주한다.
  const asOwner = !frMulti() ? `<p class="fr-order-store">${ft("o_store_fixed")} <b>${esc(store.name)}</b></p>` : frMulti() ? `<label class="fr-order-as">발주할 매장 <select data-fr-order-as>${frAccountStores().map((item) => `<option value="${esc(item.id)}" ${item.id === store.id ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select></label>` : "";
  document.getElementById("main").innerHTML = `
    ${asOwner}
    <section class="policy-block fr-ship">
      <h3 class="fr-ship-h">${ft("o_ship")} <small class="dim">${ft(ship.changed ? "o_ship_changed" : "o_ship_default")}</small>${ship.editing ? "" : `<button class="text-btn fr-ship-edit" type="button" data-fr="ship-edit">${ft("o_ship_edit")}</button>`}</h3>
      ${ship.editing ? `
      <p class="hint">${ft("o_ship_hint")}</p>
      <div class="fr-form">
        <label>${ft("o_ship_receiver")}<input data-fr-ship="receiver" value="${esc(ship.receiver)}" autocomplete="name" /></label>
        ${frPhone(ft("o_ship_phone"), 'data-fr-ship="phone"', ship.phone)}
        <label>${ft("o_ship_country")}<select data-fr-ship="country">${frCountryOptions(ship.country)}</select></label>
        <label>${ft("o_ship_province")}<input data-fr-ship="province" value="${esc(ship.province)}" /></label>
        <label>${ft("o_ship_city")}<input data-fr-ship="city" value="${esc(ship.city)}" /></label>
        <label>${ft("o_ship_postcode")}<input data-fr-ship="postcode" value="${esc(ship.postcode)}" /></label>
        <label class="span-2">${ft("o_ship_address")}<input data-fr-ship="address" value="${esc(ship.address)}" /></label>
        <label class="span-2">${ft("o_ship_detail")}<input data-fr-ship="detail" value="${esc(ship.detail)}" /></label>
      </div>
      <div class="ochips">
        <button class="save" type="button" data-fr="ship-done">${ft("o_ship_done")}</button>
        <button class="text-btn" type="button" data-fr="ship-reset">${ft("o_ship_reset")}</button>
      </div>` : `
      <div class="fr-ship-view">
        <p><b>${esc(ship.receiver)}</b> · ${esc(ship.phone)}<br>${esc(frAddrLine(ship))}</p>
      </div>`}
    </section>
    ${byMachine ? "" : `<p class="hint">${ft("o_hint")}</p>`}
    ${Number(fr.orderDay || 0) ? `<p class="hint fr-warn">${esc(ft("o_cycle", { day: FR_WD[frLang()][fr.orderDay - 1] }))}</p>` : ""}
    ${grid}
    ${!byMachine && off.length ? `<p class="hint">${esc(ft("o_off", { list: off.map(frGroupName).join(", ") }))}</p>` : ""}
    ${frArtistReqBlock(store)}
    <div class="fr-total">
      <div class="fr-total-stats">
        <span><small>${ft("o_total_qty")}</small><b><span data-fr-total-qty>${total.qty}</span><i>장</i></b></span>
        <span><small>${ft("o_total_target")}</small><b data-fr-pack>${frPackText(total)}</b></span>
        <span><small>${ft("o_total_amount")} <em>KRW</em></small><b data-fr-total-amount>${frKrw(total.amount)}</b></span>
      </div>
      <small class="dim fr-total-note">${ft("o_total_note")}</small>
      <button class="save" type="button" data-fr="place" ${total.qty && frPackOk(total) ? "" : "disabled"}>${ft("o_place")}</button>
    </div>
    <section class="policy-block">
      <h3>${ft("o_recent")}</h3>
      <table class="order-table fr-table"><thead><tr><th>${ft("o_no")}</th><th>${ft("o_lines")}</th><th>${ft("s_amount")}</th><th>${ft("o_date")}</th><th>${ft("o_status")}</th></tr></thead>
      <tbody>${frMyOrders().slice().reverse().slice(0, 5).map((order) => `<tr data-fr-open-my="${esc(order.id)}"><td class="id">${esc(order.id)}</td>${frLinesCell(order)}<td class="num">${frKrw(order.total || frLinesTotal(order))}</td><td>${esc(order.requestedOn)}</td><td>${frBadge(order.status)}</td></tr>`).join("") || `<tr><td class="empty" colspan="5">${ft("o_empty")}</td></tr>`}</tbody></table>
    </section>`;
  frPaintDraftTotal();
}

// 수령 때 기기별로 나눌 장수: 발주 때 적은 기기별 수량(나눠 보낸 발주는 먼저 받은 만큼 빼고)을 먼저 채우고,
// 남으면 그 그룹 기기 중 빈 자리가 가장 많은 기기에 넣는다. 그 그룹을 담은 기기가 없으면 매장 재고로만 받는다.
function frReceivePlan(order) {
  const store = frStore(order.franchiseId);
  const machines = store ? frMachines(store) : [];
  const machineRows = [];
  const groupRows = [];
  order.lines.forEach((line) => {
    const groupId = line.artistId;
    const sent = frShipQtyOf(order, groupId);
    const targets = machines.filter((machine) => machine.groupId === groupId);
    if (!targets.length) { groupRows.push({ groupId, qty: sent }); return; }
    let left = sent;
    const rows = targets.map((machine) => {
      const planned = (order.machines || []).filter((item) => item.no === machine.no && item.groupId === groupId).reduce((sum, item) => sum + Number(item.qty || 0), 0);
      const already = frSiblings(order).reduce((sum, item) => sum + Number(item.machineGot?.[machine.no] || 0), 0);
      const qty = Math.min(left, Math.max(0, planned - already));
      left -= qty;
      return { machine, groupId, planned, qty };
    });
    if (left > 0) {
      const room = (row) => Number(row.machine.cap || 0) - frMachineNow(store.id, row.machine.no) - row.qty;
      const best = rows.slice().sort((a, b) => room(b) - room(a))[0];
      best.qty += left;
    }
    machineRows.push(...rows);
  });
  return { machineRows, groupRows };
}
function frMyOrderDetail(order) {
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "";
  const plan = order.status === "shipped" ? frReceivePlan(order) : null;
  const inMachine = (groupId) => plan?.machineRows.some((item) => item.groupId === groupId);
  const lineRows = order.lines.map((line) => {
    const sent = ["shipped", "done"].includes(order.status) ? frShipQtyOf(order, line.artistId) : "—";
    const got = order.status === "shipped" && inMachine(line.artistId)
      ? `<span class="dim">아래 기기별</span>`
      : order.status === "shipped"
      ? `<input type="number" min="0" class="fr-got" data-fr-store-got="${esc(line.artistId)}" value="${sent}" />`
      : order.status === "done" ? `<span class="${frGotOf(order, line.artistId) !== sent ? "fr-low" : ""}">${frGotOf(order, line.artistId)}</span>` : "—";
    return `<tr><td>${frWho(line.artistId)}</td><td class="num">${line.qty}</td><td class="num">${frNum(line.unitPrice || frPrice(line.artistId))}</td><td class="num">${sent}</td><td class="num">${got}</td></tr>`;
  }).join("");
  const mainAction = order.status === "shipped"
    ? `${UI.box(`<p>${ft("s_receive_hint2")}</p><button class="save wide" type="button" data-fr="store-receive">${esc(ft("s_receive_btn"))}</button>`)}`
    : `${UI.box(`<p>${ft(FR_PREP.includes(order.status) ? (order.paidOn ? "s_todo_paid" : "s_todo_confirmed") : `s_todo_${order.status}`)}</p>`, ` done`)}`;
  const action = `${order.splitRoot && !frClosed(order) ? `<p class="hint">${esc(ft("s_split_hint"))}</p>` : ""}${mainAction}${frCancelBlock(order, "store")}`;
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(order.id)}</h3>${frBadge(order.status)}</div>
      ${frStepper(order)}
      <dl>
        ${row(ft("o_date"), esc(order.requestedOn))}
        ${row(ft("s_amount"), frKrw(order.total || frLinesTotal(order)))}
        ${order.status === "canceled" ? row(ft("s_canceled_on"), esc(order.canceledOn || "")) : ""}
        ${order.status === "canceled" && order.paidOn ? row(ft("s_refund"), esc(order.refundedOn ? ft("s_refund_done", { date: order.refundedOn }) : ft("s_refund_wait"))) : ""}
        ${order.splitRoot ? row(ft("s_split"), frSiblings(order).map((item) => `<span class="mono">${esc(item.id)}</span> ${frBadge(item.status)}`).join(" ")) : ""}
        ${order.billing !== "shipped" && order.status !== "requested" && !frClosed(order) ? row(ft("s_pay"), order.paidOn ? esc(ft("s_paid", { date: order.paidOn })) : `<span class="fr-low">${esc(ft("s_unpaid"))}</span>`) : ""}
        ${row(ft("o_ship"), frShipText(frShipTo(order)))}
        ${row(ft("s_track"), order.tracking ? `${esc(order.carrier)} <span class="mono">${esc(order.tracking)}</span>` : "")}
        ${row(ft("s_shipped_on"), esc(order.shippedOn || ""))}
        ${order.autoReceived ? row("수령", `${esc(order.doneOn || "")} <span class="obadge">자동 수령</span> <small class="dim">실제로 넣은 기기 · 장수가 다르면 기기 관리 ⚙의 '직접 넣은 장수'로 고쳐요</small>`) : ""}
        ${row(ft("s_done_on"), esc(order.doneOn || ""))}
      </dl>
      <h4>${ft("o_lines_detail")} <small>${esc(ft("n", { n: frQty(order) }))}</small></h4>
      <table class="fr-lines">
        <thead><tr><th>${ft("o_group")}</th><th>${ft("s_ordered")}</th><th>${ft("s_price")}</th><th>${ft("s_sent")}</th><th>${ft("s_got")}</th></tr></thead>
        <tbody>${lineRows}</tbody>
      </table>
      ${plan?.machineRows.length ? `
      ${(() => {
        const manual = frUi.recvManual === order.id;
        return `<div class="dash-h"><h4>기기에 넣은 장수</h4>
        <div class="oseg" role="group" aria-label="넣은 장수 입력 방식">
          <button type="button" class="${manual ? "" : "on"}" data-fr="recv-mode" data-mode="plan" aria-pressed="${!manual}">발주한 그대로</button>
          <button type="button" class="${manual ? "on" : ""}" data-fr="recv-mode" data-mode="manual" aria-pressed="${manual}">직접 입력</button>
        </div></div>
        <p class="hint">${manual ? "실제로 넣은 기기마다 장수를 적어요. 같은 가수 기기끼리 나눠 넣었으면 그대로 적어요." : "발주할 때 정한 기기에 그대로 넣었으면 이대로 수령해요. 다른 기기에 넣었으면 '직접 입력'을 눌러요."}</p>
        <table class="fr-lines fr-mgot">
          <thead><tr><th>기기</th><th>가수</th><th>발주</th><th>넣은 장수</th></tr></thead>
          <tbody>${plan.machineRows.map((item) => `<tr><td>${esc(frMachineLabel(item.machine))}</td><td>${frWho(item.groupId)}</td><td class="num">${item.planned || "—"}</td><td class="num">${manual ? "" : `<b>${frNum(item.qty)}</b>`}<input type="${manual ? "number" : "hidden"}" min="0" class="fr-got" data-fr-m-got="${item.machine.no}" data-group="${esc(item.groupId)}" value="${item.qty}" /></td></tr>`).join("")}</tbody>
        </table>`;
      })()}` : ""}
      ${order.status === "done" && order.machineGot ? `<p class="hint">기기에 넣음: ${Object.entries(order.machineGot).filter(([, qty]) => qty).map(([no, qty]) => { const machine = frMachines(frStore(order.franchiseId)).find((item) => String(item.no) === no); return `${esc(machine ? frMachineLabel(machine) : `${no}번`)} ${qty}장`; }).join(" · ")}</p>` : ""}
      ${frReceiveDiff(order) ? `<p class="hint fr-warn">${esc(ft("s_diff", { n: frReceiveDiff(order) }))}</p>` : ""}
      ${frShortAmount(order) ? `<p class="hint fr-warn">${esc(ft("s_short", { amount: frKrw(frShortAmount(order)) }))}</p>` : ""}
      ${frShortAmount(order) || frReceiveDiff(order) ? `<p class="hint">${frSettled(order) ? `<b>본사 처리: ${esc(frSettleText(order))}</b>` : "본사가 환불·추가 발송·다음 발주 차감 중 하나로 처리하고 여기에 알려 드려요."}</p>` : ""}
      <h4>${ft("s_next")} <small>${esc(frStatusText(order.status))}</small></h4>
      ${action}
    </section>`;
}

function frRenderMyShip() {
  const list = frMyOrders().slice().reverse();
  if (!list.some((order) => order.id === frUi.myOrderId)) frUi.myOrderId = (list.find((order) => order.status === "shipped") || list[0])?.id || "";
  document.getElementById("main").innerHTML = `
    <p class="hint">${ft("s_hint")}</p>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>${ft("o_no")}</th><th>${ft("o_lines")}</th><th>${ft("s_cards")}</th><th>${ft("s_track")}</th><th>${ft("o_date")}</th><th>${ft("o_status")}</th></tr></thead>
        <tbody>${list.map((order) => `<tr class="${order.id === frUi.myOrderId ? "on" : ""}" data-fr-pick-my="${esc(order.id)}"><td class="id">${esc(order.id)}</td>${frLinesCell(order)}<td class="num">${frQty(order)}</td><td class="ship">${order.tracking ? `${esc(order.carrier)} <small>${esc(order.tracking)}</small>` : `<span class="dim">—</span>`}</td><td>${esc(order.requestedOn.slice(5))}</td><td>${frBadge(order.status)}</td></tr>`).join("") || `<tr><td class="empty" colspan="6">${ft("o_empty")}</td></tr>`}</tbody>
      </table>
    </div>`;
  const order = fr.orders.find((item) => item.id === frUi.myOrderId);
  document.getElementById("detail").innerHTML = order ? frMyOrderDetail(order) : `<p class="empty">${ft("s_pick")}</p>`;
}

function frRenderMyStock() {
  const store = frMe();
  if (!store) return;
  document.getElementById("main").innerHTML = `
    <p class="hint">${ft("k_hint")}</p>
    ${frStockList(store)}
    <section class="policy-block">
      <h3>${ft("k_history")}</h3>
      ${frMovesTable(store.id, 50)}
    </section>`;
}


// 기기별 재고(2026-12-09 사용자): 매장마다 기기 번호(1번~계약 기기 수)가 있고, 기기마다 가수 · 판매가를 정한다(대표 · 매장).
// 매일 기기마다 '판매 장수'를 적으면 남은 = 이전 남은 + 입고 − 판매 로 자동 계산된다(2026-12-10 사용자: 남은 장수 입력에서 바꿈).
// 매장 계정도 판매가를 정하고 자기 매장 매출을 본다(2026-12-10 사용자). 판매는 그룹별로 모아 기존 '판매 입력'(fr.sales)과 매장 재고에 그대로 반영한다.
// fr.machineDays[매장][날짜] = { m: { 기기번호: { fill, left } }, at }
function frMachines(store) {
  const n = Number(store?.devices || 0);
  if (!store) return [];
  if (!Array.isArray(store.machines)) store.machines = [];
  while (store.machines.length < n) store.machines.push({ no: store.machines.length + 1, name: "", groupId: "", price: 0, cap: 0 });
  return store.machines.slice(0, n);
}
// 기기별 발주 · 수령(2026-12-10 사용자): 매장이 기기마다 이름 · 가수 · 최대 장수를 정하고, 발주도 기기별로 넣는다.
// 본사는 지금처럼 그룹별 합계로 보고 보낸다. 매장은 수령할 때 실제로 넣은 기기와 장수를 적는다(발주한 기기로 미리 채움, 창고 없음).
// 2026-12-10 사용자: '그 기기로 바로 들어가요'는 틀림 — 주인이 다른 기기에 넣을 수도 있다.
// 기기의 지금 남은 장수 = 마지막 마감 때 남은 + 그 뒤 수령한 장수.
function frMachineLabel(machine) { return `${machine.no}번${machine.name ? ` · ${machine.name}` : ""}`; }
// 마감 입력(2026-12-10 사용자): 매장은 기기마다 '판매 장수'만 적는다(기기 코인 카운터로 확인). 남은 장수는 계산한다.
// 남은 = 이전 남은 + 입고 − 판매. 예전 기록(남은 장수를 적은 날, rec.left)은 판매 = 이전 남은 + 입고 − 남은 으로 그대로 읽는다.
function frRecSet(value) { return value !== undefined && value !== null && value !== ""; }
function frRecHas(rec) { return Boolean(rec) && (frRecSet(rec.sold) || frRecSet(rec.left)); }
// 기기 하나의 날짜별 장부: 날짜 순으로 기기 안 장수를 굴린다. 마감 안 한 날의 입고도 다음 마감 계산에 들어간다.
function frMachineLedger(storeId, no) {
  const days = fr.machineDays?.[storeId] || {};
  const rows = [];
  let run = 0, last = "";
  Object.keys(days).filter((d) => d <= frDay()).sort().forEach((date) => {
    const rec = days[date].m?.[no] || {};
    const prev = run;
    const fill = Number(rec.fill || 0);
    const has = frRecHas(rec);
    let sold = null, left = null, calc = null, count = null, diff = null;
    if (frRecSet(rec.sold)) {
      sold = Number(rec.sold);
      calc = left = Math.max(0, prev + fill - sold);
      // 가끔 실제로 센 남은 장수(rec.count)가 있으면 그 값으로 맞추고, 계산과의 차이를 오차로 남긴다(− = 분실 · 걸림 · 잘못 셈).
      if (frRecSet(rec.count)) { count = Number(rec.count); diff = count - calc; left = count; }
    } else if (frRecSet(rec.left)) { left = Number(rec.left); sold = Math.max(0, prev + fill - left); }
    run = (has ? left : prev + fill) - Number(rec.cleared || 0);
    rows.push({ date, prev, fill, sold, left, calc, count, diff, has, since: last, after: run });
    if (has) last = date;
  });
  return rows;
}
// 그 날짜 직전까지의 상태(남은 장수 · 마지막 마감일)
function frMachineBefore(storeId, no, date) {
  const before = frMachineLedger(storeId, no).filter((row) => row.date < date);
  const end = before[before.length - 1];
  return { left: end ? end.after : 0, since: before.filter((row) => row.has).pop()?.date || "" };
}
function frMachineNow(storeId, no) {
  const rows = frMachineLedger(storeId, no);
  return rows.length ? rows[rows.length - 1].after : 0;
}
function frMachineLastClose(storeId, no) {
  return frMachineLedger(storeId, no).filter((row) => row.has).pop()?.date || "";
}
// 실제 남은 장수 확인(2026-12-10 사용자): 매일은 판매 장수만, 주 1회 · 채울 때 실제로 세어 맞춘다.
// 예전 '남은 장수' 기록도 센 값이라 확인으로 본다.
const FR_COUNT_DAYS = 7;
function frMachineLastCount(storeId, no) {
  return frMachineLedger(storeId, no).filter((row) => row.count !== null || (row.has && row.calc === null)).pop()?.date || "";
}
function frMachineCountDue(storeId, machine) {
  if (!machine.groupId) return false;
  const last = frMachineLastCount(storeId, machine.no);
  return !last || frDaysBetween(last, frDay()) >= FR_COUNT_DAYS;
}
// 남은 장수가 적은 기기: 최대 장수의 20% 이하(최대를 안 정했으면 10장 이하)
function frMachineLow(machine, now) { return Boolean(machine.groupId) && now <= (Number(machine.cap) ? Math.floor(Number(machine.cap) * 0.2) : 10); }
function frMachineNeed(machine, now) { return Number(machine.cap) ? Math.max(0, Number(machine.cap) - now) : 0; }
// 소진 예측(2026-12-10): 최근 14일 마감 기록의 판매 합 ÷ 그 기간 일수 = 하루 평균. 남은 장수 ÷ 하루 평균 = 며칠 뒤 빔.
// 추천 발주 = 2주치(하루 평균 × 14) − 지금 남은. 최대 장수를 정했으면 가득 찰 만큼까지만.
// 추천이 가득(최대 − 남은)과 같으면 버튼은 하나만 '추천 +N장 가득 채움'으로 보인다(2026-12-11 사용자: 같은 숫자 두 개가 헷갈림).
const FR_COVER_DAYS = 14;
function frMachineForecast(storeId, machine) {
  if (!machine?.groupId) return null;
  const days = Object.keys(fr.machineDays?.[storeId] || {}).filter((d) => d > frDay(-FR_COVER_DAYS) && d <= frDay() && frRecHas(fr.machineDays[storeId][d].m?.[machine.no])).sort();
  if (!days.length) return null;
  const first = frMachineRow(storeId, machine.no, days[0]);
  const start = first.since || days[0];
  const span = frDaysBetween(start, days[days.length - 1]);
  if (span < 1) return null;
  // 지난 마감이 없는 첫 기록은 기간을 알 수 없어 뺀다(그날이 기간의 시작점).
  const sold = days.reduce((sum, d, i) => sum + (i === 0 && !first.since ? 0 : frMachineRow(storeId, machine.no, d).sold || 0), 0);
  const avg = sold / span;
  const now = frMachineNow(storeId, machine.no);
  let suggest = Math.max(0, Math.ceil(avg * FR_COVER_DAYS) - now);
  if (Number(machine.cap)) suggest = Math.min(suggest, frMachineNeed(machine, now));
  return { avg, span, daysLeft: avg > 0 ? Math.floor(now / avg) : null, suggest };
}
// 소진 예측을 말로(2026-12-10 사용자: "6일 뒤에 비는지 오늘 비는지 어떻게 알아?").
// 계산: 최근 마감 기록의 판매 합 ÷ 그 기간 일수 = 하루 평균. 지금 남은 장수 ÷ 하루 평균 = 며칠 버티는지.
function frForecastText(fc) {
  if (!fc) return "마감 기록이 이틀 이상 쌓이면 언제 빌지 알려 줘요";
  const basis = `최근 ${fc.span}일 마감 기준 하루 ${frAvgText(fc.avg)}장 팔림`;
  if (fc.daysLeft === null) return `${basis} · 줄지 않고 있어요`;
  return `${basis} · ${fc.daysLeft <= 0 ? "오늘 안에 빌 수 있어요" : `약 ${fc.daysLeft}일 버텨요`}`;
}
function frAvgText(avg) { return avg >= 10 ? frNum(Math.round(avg)) : (Math.round(avg * 10) / 10).toLocaleString("ko-KR"); }
// 곧 품절 기기: 부족 기준이거나 품절 예상 14일 안(2026-12-10 사용자: 주문~배송 2주라 14일 전부터 알린다. 예전 5일 → 7일 → 14일).
const FR_SOON_DAYS = 14;
// 빨강으로 보일 만큼 급한 품절 예상(2026-12-11): 3일 이내. 4~14일은 주황.
const FR_URGENT_DAYS = 3;
function frMachineSoon(storeId, machine, now) {
  const fc = frMachineForecast(storeId, machine);
  return frMachineLow(machine, now) || (fc?.daysLeft !== null && fc?.daysLeft !== undefined && fc.daysLeft <= FR_SOON_DAYS);
}
// 수령한 카드를 기기에 넣는다. 판매 장수로 마감하면 입고는 남은 장수만 늘린다.
// 예전 방식(남은 장수를 적은 날)이면 남은 장수도 같이 늘려 판매로 잡히지 않게 한다.
function frMachineAddFill(storeId, machine, qty) {
  if (!qty) return;
  if (!fr.machineDays) fr.machineDays = {};
  if (!fr.machineDays[storeId]) fr.machineDays[storeId] = {};
  const day = fr.machineDays[storeId][frDay()] || (fr.machineDays[storeId][frDay()] = { m: {} });
  const rec = day.m[machine.no] || (day.m[machine.no] = { groupId: machine.groupId, price: Number(machine.price || 0) });
  rec.fill = Number(rec.fill || 0) + qty;
  if (!frRecSet(rec.sold) && frRecSet(rec.left)) rec.left = Number(rec.left) + qty;
}
// 기기 가수를 바꾸면 남은 카드는 0으로 정리한다(그 그룹 매장 재고에서도 뺀다).
function frMachineSetGroup(store, machine, groupId) {
  if (machine.groupId === groupId) return false;
  const now = frMachineNow(store.id, machine.no);
  let cleared = false;
  if (machine.groupId && now > 0) {
    if (!fr.machineDays) fr.machineDays = {};
    if (!fr.machineDays[store.id]) fr.machineDays[store.id] = {};
    const day = fr.machineDays[store.id][frDay()] || (fr.machineDays[store.id][frDay()] = { m: {} });
    const rec = day.m[machine.no] || (day.m[machine.no] = { groupId: machine.groupId, price: Number(machine.price || 0) });
    rec.cleared = Number(rec.cleared || 0) + now;
    frMove(store.id, machine.groupId, -now, "기기 가수 변경 정리", `${frMachineLabel(machine)}`, store.name);
    toast(`${frMachineLabel(machine)}: 남은 ${frGroupName(machine.groupId)} ${now}장을 0으로 정리했어요`);
    cleared = true;
  }
  machine.groupId = groupId;
  return cleared;
}
// 기기 관리 카드 막대 색(2026-12-11 사용자: 게이지 색이 대시보드와 다름) — 타일과 같은 기준: 60%↑ 안정 · 30~59 주의 · 1~29 위험 · 0 품절
function frBarTone(now, level, cap) { return now <= 0 ? "bad" : !cap ? "ok" : level >= 60 ? "ok" : level >= 30 ? "warn" : "bad"; }
// 기기 모양 정사각 타일. 남은 장수는 숫자 아래 가로 막대로 보여 준다(2026-12-10: 아래서 차오르는 색이 숫자와 겹쳐 헷갈렸다).
/* 기기 보기 방식(2026-12-11 사용자: 한 매장에 기기가 많이 들어가는 곳도 있다) — 박스 / 리스트.
   대시보드 기기 현황 · 기기 관리 · 발주에 같이 쓰고, 고른 방식은 이 기기(브라우저)에 기억한다. */
// 고른 적이 없으면 기기 수로 정한다: 8대까지 박스, 9대부터 리스트(2026-12-11). 고르면 그 선택을 기억한다.
function frMView() {
  let saved = "";
  try { saved = localStorage.getItem("fr-mview") || ""; } catch { /* 저장소를 못 쓰면 기기 수로 */ }
  if (saved === "list" || saved === "box") return saved;
  const store = typeof frMe === "function" ? frMe() : null;
  return store && frMachines(store).length > 8 ? "list" : "box";
}
function frMViewSeg() {
  const v = frMView();
  return `<div class="oseg fr-mview" role="group" aria-label="기기 보기 방식"><button type="button" class="${v === "box" ? "on" : ""}" data-fr-mview="box" aria-pressed="${v === "box"}">박스</button><button type="button" class="${v === "list" ? "on" : ""}" data-fr-mview="list" aria-pressed="${v === "list"}">리스트</button></div>`;
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-fr-mview]");
  if (!btn) return;
  try { localStorage.setItem("fr-mview", btn.dataset.frMview); } catch { /* 기억 못 해도 이번 화면은 바꾼다 */ }
  frRerender();
});
// 리스트 한 줄에 쓰는 공통 조각: 기기 · 가수 · 남은 장수(막대) · 품절 예상
function frMListParts(store, machine, now = machine.groupId ? frMachineNow(store.id, machine.no) : 0) {
  const cap = Number(machine.cap || 0);
  const fc = machine.groupId ? frMachineForecast(store.id, machine) : null;
  const soonDays = fc?.daysLeft !== null && fc?.daysLeft !== undefined && fc.daysLeft <= FR_SOON_DAYS ? fc.daysLeft : null;
  const level = cap ? Math.min(100, Math.round((now / cap) * 100)) : now > 0 ? 50 : 0;
  const badge = !machine.groupId ? "" : now <= 0 ? UI.chip("품절", "bad") : soonDays !== null ? UI.chip(soonDays === 0 ? "D-day" : `D-${soonDays}`, soonDays <= FR_URGENT_DAYS ? "bad" : "caution") : `<span class="dim">${fc?.daysLeft !== null && fc?.daysLeft !== undefined ? `${fc.daysLeft}일 뒤` : "—"}</span>`;
  return {
    no: `<span class="fr-ml-no"><b>${machine.no}</b>${machine.name ? `<small>${esc(machine.name)}</small>` : ""}</span>`,
    who: machine.groupId ? `<span class="fr-ml-who">${frFace(machine.groupId, "fr-ml-face")}<b>${esc(frGroupName(machine.groupId))}</b></span>` : `<span class="fr-ml-who"><span class="fr-ml-face is-empty">+</span><b class="dim">가수 정하기</b></span>`,
    stock: machine.groupId ? `<span class="fr-ml-stock"><span><b data-fr-mc2-left>${frNum(now)}</b><small>${cap ? ` / ${frNum(cap)}` : ""}장</small></span><span class="fr-mc2-bar"><i data-fr-mc2-bar data-tone="${frBarTone(now, level, cap)}" style="width:${level}%"></i></span></span>` : "",
    badge, fc,
  };
}
function frMachineTile(store, machine, { on = false, attrs = "" } = {}) {
  const now = machine.groupId ? frMachineNow(store.id, machine.no) : 0;
  const cap = Number(machine.cap || 0);
  const fc = machine.groupId ? frMachineForecast(store.id, machine) : null;
  const soonDays = fc?.daysLeft !== null && fc?.daysLeft !== undefined && fc.daysLeft <= FR_SOON_DAYS ? fc.daysLeft : null;
  const low = frMachineLow(machine, now) || soonDays !== null;
  const badge = now <= 0 ? "" : soonDays !== null ? (soonDays === 0 ? "D-day <small>품절 예상</small>" : `D-${soonDays} <small>품절 예상</small>`) : low && !cap ? "부족" : "";
  const level = machine.groupId ? (cap ? Math.min(100, Math.round((now / cap) * 100)) : now > 0 ? 50 : 0) : 0;
  // 상태(2026-12-10): 최대 장수 대비 안정 60%↑ · 주의 30~59% · 위험 1~29% · 품절 0. 최대 장수가 없으면 '부족' 기준만.
  // 색만으로 구분하지 않게 글자 배지를 같이 단다.
  const tone = !machine.groupId ? "" : now <= 0 ? "out" : cap ? (level >= 60 ? "ok" : level >= 30 ? "warn" : "bad") : low ? "bad" : "ok";
  const toneText = { ok: "안정", warn: "주의", bad: "위험", out: "품절" }[tone] || "";
  return `<div class="fr-mtile${on ? " on" : ""}${low ? " is-low" : ""}${machine.groupId ? "" : " is-empty"}${tone ? ` tone-${tone}` : ""}" ${attrs} style="--lv:${level}%">
    <span class="fr-mtile-no">${machine.no}<small>${esc(machine.name || "")}</small>${machine.groupId && (badge || tone === "out") ? `<em class="fr-mtile-badge${tone === "out" || (soonDays !== null && soonDays <= FR_URGENT_DAYS) ? "" : " is-soft"}" title="${esc(frForecastText(fc))}">${tone === "out" ? "품절" : badge}</em>` : ""}</span>
    <span class="fr-mtile-who">${machine.groupId ? `${frFace(machine.groupId, "fr-mtile-face")}<b>${esc(frGroupName(machine.groupId))}</b>` : `<span class="fr-mtile-face is-empty">+</span><b class="dim">가수 정하기</b>`}</span>
    <span class="fr-mtile-qty">${machine.groupId ? `<b>${frNum(now)}</b><small>${cap ? ` / ${frNum(cap)}장` : "장"}</small>` : ""}</span>
    ${machine.groupId ? `<span class="fr-mtile-bar" role="img" aria-label="${cap ? `최대 ${frNum(cap)}장 중 ${frNum(now)}장` : `${frNum(now)}장`}"><i style="width:${level}%"></i></span>` : ""}
  </div>`;
}
function frMachineMode(store) { return frMachines(store).some((machine) => machine.groupId); }
function frMachinePrevLeft(storeId, no, date) { return frMachineBefore(storeId, no, date).left; }
// 매출 관리(2026-12-09 사용자): 판매는 '입력한 시점'에 잡힌다. 무인매장이라 며칠에 한 번 적으면 그사이 판매가 그 입력 하루에 모인다.
// 그래서 입력마다 가수 · 판매가를 그때 값으로 박아 둔다(나중에 판매가를 바꿔도 지난 매출이 바뀌지 않게). 엑셀은 입력 한 건 = 한 줄.
function frMachinePrevDate(storeId, no, date) { return frMachineBefore(storeId, no, date).since; }
function frMachineRow(storeId, no, date) {
  const rec = fr.machineDays?.[storeId]?.[date]?.m?.[no] || {};
  const found = frMachineLedger(storeId, no).find((row) => row.date === date);
  const before = found ? null : frMachineBefore(storeId, no, date);
  const base = found || { prev: before.left, fill: Number(rec.fill || 0), sold: null, left: null, calc: null, count: null, diff: null, has: false, since: before.since };
  const machine = frStore(storeId)?.machines?.find((item) => item.no === Number(no));
  const price = rec.price !== undefined ? Number(rec.price) : Number(machine?.price || 0);
  return { prev: base.prev, fill: base.fill, left: base.left, sold: base.sold, calc: base.calc, count: base.count, diff: base.diff, has: base.has, price, groupId: rec.groupId || machine?.groupId || "", money: (base.sold || 0) * price, since: base.since };
}
function frMoney(store, value) {
  const unit = (FR_CURRENCY[store?.country] || [""])[0];
  return `${Number(value || 0).toLocaleString("ko-KR")}${unit ? ` ${unit}` : ""}`;
}
// 기기에 넣을 가수(2026-12-11): 본사가 발주를 받는 그룹만 고를 수 있다. 멈춘 그룹은 '발주 멈춤'으로 아래에 보이고, 이미 넣어 둔 기기만 그대로 둔다.
function frMachineGroupOptions(selected) {
  const on = frGroups().filter((id) => frOrderable(id));
  const off = frGroups().filter((id) => !frOrderable(id) && (frGroup(id)?.unitPrice || id === selected));
  const opt = (id, paused) => `<option value="${esc(id)}" ${id === selected ? "selected" : ""} ${paused && id !== selected ? "disabled" : ""}>${esc(frGroupName(id))}${paused ? " (발주 멈춤)" : ""}</option>`;
  return `<option value="">비어 있음</option>
    <optgroup label="발주 받는 그룹">${on.map((id) => opt(id, false)).join("")}</optgroup>
    ${off.length ? `<optgroup label="지금 발주 멈춤">${off.map((id) => opt(id, true)).join("")}</optgroup>` : ""}`;
}
// 하루치 저장. owner면 입고도 저장한다. 판매를 그룹별로 모아 fr.sales와 매장 재고에 반영한다.
function frSaveMachineDay(store, date) {
  if (date > frDay()) { toast(ft("a_future")); return; }
  const owner = frIsOwnerProfile();
  if (!fr.machineDays) fr.machineDays = {};
  if (!fr.machineDays[store.id]) fr.machineDays[store.id] = {};
  const day = fr.machineDays[store.id][date] || { m: {} };
  const next = { m: { ...day.m } };
  // 실제 센 남은 장수와 계산의 차이(오차)는 매장 재고에도 반영한다. 다시 저장하면 바뀐 만큼만.
  const diffBefore = Object.fromEntries(frMachines(store).map((machine) => [machine.no, frMachineRow(store.id, machine.no, date).diff || 0]));
  for (const machine of frMachines(store).filter((item) => item.groupId)) {
    const countInput = document.querySelector(`[data-fr-m-count="${machine.no}"]`);
    const soldInput = document.querySelector(`[data-fr-m-sold="${machine.no}"]`);
    const fillInput = document.querySelector(`[data-fr-m-fill="${machine.no}"]`);
    const rec = { ...(next.m[machine.no] || {}) };
    if (owner && fillInput) rec.fill = Number(fillInput.value || 0);
    if (soldInput) {
      rec.sold = soldInput.value === "" ? "" : Math.max(0, Math.floor(Number(soldInput.value)));
      delete rec.left; // 예전 '남은 장수' 기록은 판매 장수로 바꿔 적는다
    }
    if (countInput) rec.count = countInput.value === "" ? "" : Math.max(0, Math.floor(Number(countInput.value)));
    if (frRecSet(rec.count) && !frRecSet(rec.sold)) { toast(`${machine.no}번 기기: 실제 남은 장수를 적을 때는 그날 판매 장수도 적어 주세요`); return; }
    rec.groupId = machine.groupId;
    rec.price = Number(machine.price || 0); // 입력한 때의 판매가
    const prev = frMachinePrevLeft(store.id, machine.no, date);
    const inside = prev + Number(rec.fill || 0);
    if (frRecSet(rec.sold) && rec.sold > inside) { toast(`${machine.no}번 기기: 판매 ${rec.sold}장이 기기 안 장수 ${inside}장(이전 남은 ${prev} + 입고 ${Number(rec.fill || 0)})보다 많아요. 입고를 먼저 넣어 주세요`); return; }
    next.m[machine.no] = rec;
  }
  next.at = frNow();
  fr.machineDays[store.id][date] = next;
  frUi.mDraft = {};
  frMachines(store).forEach((machine) => {
    if (!machine.groupId) return;
    const change = (frMachineRow(store.id, machine.no, date).diff || 0) - (diffBefore[machine.no] || 0);
    if (change) frMove(store.id, machine.groupId, change, "재고 확인 차이", `${frMachineLabel(machine)} · ${date}`, store.name);
  });
  // 그룹별 판매로 모아 기존 판매 입력에 반영
  const byGroup = {};
  frMachines(store).forEach((machine) => {
    if (!machine.groupId) return;
    const row = frMachineRow(store.id, machine.no, date);
    if (row.sold) byGroup[machine.groupId] = (byGroup[machine.groupId] || 0) + row.sold;
  });
  if (!fr.sales[store.id]) fr.sales[store.id] = {};
  const before = fr.sales[store.id][date];
  const ids = new Set([...Object.keys(byGroup), ...Object.keys(before?.lines || {})]);
  const lines = {};
  ids.forEach((id) => {
    const qty = byGroup[id] || 0;
    const diff = qty - Number(before?.lines?.[id]?.qty || 0);
    if (diff) frMove(store.id, id, -diff, before ? "기기 판매 수정" : "기기 판매", date, store.name);
    lines[id] = { qty };
  });
  fr.sales[store.id][date] = { lines, at: frNow(), byMachine: true };
  toast(ft("a_saved", { date }));
  frRerender();
}
// 매장(과 대표)의 하루 입력: 기기마다 판매 장수(코인 카운터). 대표는 입고도 적는다. 판매가는 보이지 않는다.
function frMachineDayTable(store, date, { owner, readonly = false }) {
  const machines = frMachines(store);
  let sum = { prev: 0, fill: 0, left: 0, sold: 0, money: 0, diff: 0 };
  const rows = machines.map((machine) => {
    if (!machine.groupId) return `<tr class="dim"><td class="id">${machine.no}번</td><td colspan="${owner ? 9 : 7}"><span class="dim">비어 있음</span></td></tr>`;
    const row = frMachineRow(store.id, machine.no, date);
    const money = row.money;
    const last = frMachineLastCount(store.id, machine.no);
    const due = row.count === null && (!last || frDaysBetween(last, date) >= FR_COUNT_DAYS);
    sum = { prev: sum.prev + row.prev, fill: sum.fill + row.fill, left: sum.left + (row.calc ?? row.left ?? 0), sold: sum.sold + (row.sold || 0), money: sum.money + money, diff: sum.diff + (row.diff || 0) };
    return `<tr>
      <td class="id">${esc(frMachineLabel(machine))}</td>
      <td><span class="fr-who-line">${frFace(machine.groupId, "fr-face sm")}${esc(frGroupName(machine.groupId))}</span></td>
      ${owner ? `<td class="num">${frMoney(store, row.has ? row.price : machine.price)}</td>` : ""}
      <td class="num">${frNum(row.prev)}${row.since ? `<small class="fr-since ${frDayAfter(row.since) < date ? "fr-bad" : "dim"}">${esc(row.since.slice(5).replace("-", "/"))} 입력${frDayAfter(row.since) < date ? ` · ${frDaysBetween(row.since, date)}일치` : ""}</small>` : ""}</td>
      <td class="num">${row.fill ? frNum(row.fill) : `<span class="dim">0</span>`}</td>
      <td class="num">${readonly ? (row.has ? `<b>${frNum(row.sold)}</b>` : `<span class="dim">—</span>`) : `<input type="number" min="0" step="1" data-fr-m-sold="${machine.no}" value="${row.has ? row.sold : ""}" placeholder="판매 장수" />`}</td>
      <td class="num">${row.calc !== null ? frNum(row.calc) : row.has ? frNum(row.left) : `<span class="dim">—</span>`}</td>
      <td class="num">${readonly ? (row.count !== null ? frNum(row.count) : `<span class="dim">—</span>`) : `<input type="number" min="0" step="1" data-fr-m-count="${machine.no}" value="${row.count !== null ? row.count : ""}" placeholder="${due ? "세어 주세요" : "셌을 때만"}" class="${due ? "fr-due" : ""}" />`}${due && !readonly ? `<small class="fr-since fr-bad">${last ? `${frDaysBetween(last, date)}일째 안 셈` : "아직 안 셈"}</small>` : ""}</td>
      <td class="num">${row.diff === null ? `<span class="dim">—</span>` : row.diff ? `<b class="${row.diff < 0 ? "fr-bad" : ""}">${row.diff > 0 ? "+" : ""}${frNum(row.diff)}</b>` : `<span class="dim">0</span>`}</td>
      ${owner ? `<td class="num">${row.sold === null ? `<span class="dim">—</span>` : frMoney(store, money)}</td>` : ""}
    </tr>`;
  }).join("");
  return `
    <div class="table-wrap"><table class="order-table fr-table fr-machine-table">
      <thead><tr><th>기기</th><th>가수</th>${owner ? "<th>판매가 (1장)</th>" : ""}<th>이전 남은</th><th>입고</th><th>판매</th><th>계산상 남은</th><th>실제 남은 <small class="dim">주 1회 · 채울 때</small></th><th>차이</th>${owner ? "<th>매출</th>" : ""}</tr></thead>
      <tbody>${rows || `<tr><td class="empty" colspan="10">계약 기기가 없어요.</td></tr>`}</tbody>
      <tfoot><tr><td>합계</td><td></td>${owner ? "<td></td>" : ""}<td class="num">${frNum(sum.prev)}</td><td class="num">${frNum(sum.fill)}</td><td class="num"><b>${frNum(sum.sold)}</b></td><td class="num">${frNum(sum.left)}</td><td></td><td class="num">${sum.diff ? `<b class="${sum.diff < 0 ? "fr-bad" : ""}">${sum.diff > 0 ? "+" : ""}${frNum(sum.diff)}</b>` : `<span class="dim">0</span>`}</td>${owner ? `<td class="num"><b>${frMoney(store, sum.money)}</b></td>` : ""}</tr></tfoot>
    </table></div>
    ${readonly ? "" : `<div class="ochips"><button class="save" type="button" data-fr="machine-save">${ft("a_save")}</button></div>`}`;
}
// 판매 입력(2026-12-10 사용자: 표가 헷갈린다): 기기마다 카드 한 장. 카드 안에서 판매 장수(매일) · 실제 남은(주 1회 · 채울 때)을 적고,
// 계산상 남은 · 차이 · 매출은 적는 대로 바로 보인다. 저장은 아래 버튼 하나로 모든 기기.
function frMachineDayCards(store, date) {
  const machines = frMachines(store);
  if (!machines.length) return `<p class="empty">계약 기기가 없어요.</p>`;
  const cards = machines.map((machine) => {
    if (!machine.groupId) return `<article class="fr-mday is-empty"><header class="fr-mday-head"><b>${esc(frMachineLabel(machine))}</b></header><p class="dim">가수를 정하지 않은 기기예요.</p><button class="text-btn" type="button" data-menu="my-machines">기기 관리에서 정하기 ›</button></article>`;
    const row = frMachineRow(store.id, machine.no, date);
    const price = row.has ? row.price : Number(machine.price || 0);
    const last = frMachineLastCount(store.id, machine.no);
    const due = row.count === null && (!last || frDaysBetween(last, date) >= FR_COUNT_DAYS);
    const late = row.since && frDayAfter(row.since) < date;
    return `<article class="fr-mday" data-fr-mday="${machine.no}" data-prev="${row.prev}" data-fill="${row.fill}" data-price="${price}">
      <header class="fr-mday-head">${frFace(machine.groupId, "fr-face")}<div><b>${esc(frMachineLabel(machine))}</b><span class="dim">${esc(frGroupName(machine.groupId))} · 판매가 ${frMoney(store, price)} (1장당)</span></div></header>
      <dl class="fr-mday-facts">
        <div><dt>이전 남은</dt><dd>${frNum(row.prev)}${row.since ? `<small class="${late ? "fr-bad" : "dim"}">${esc(row.since.slice(5).replace("-", "/"))} 입력${late ? ` · ${frDaysBetween(row.since, date)}일치` : ""}</small>` : ""}</dd></div>
        <div><dt>입고</dt><dd>${frNum(row.fill)}</dd></div>
        <div><dt>기기 안</dt><dd>${frNum(row.prev + row.fill)}</dd></div>
      </dl>
      <div class="fr-mday-inputs">
        <label><span>판매 장수 <small class="dim">매일 · 카운터에서</small></span><input type="number" min="0" step="1" inputmode="numeric" data-fr-m-sold="${machine.no}" value="${row.has ? row.sold : ""}" placeholder="0" /></label>
        <label><span>실물 재고 (기기에 남은 재고) <small class="dim">${due ? (last ? `미확인 · 마지막 확인 ${frDaysBetween(last, date)}일 전` : "미확인") : "주 1회 · 채울 때"}</small></span><input type="number" min="0" step="1" inputmode="numeric" class="${due ? "fr-due" : ""}" data-fr-m-count="${machine.no}" value="${row.count !== null ? row.count : ""}" placeholder="셌을 때만" /></label>
      </div>
      <div class="fr-mday-out" data-fr-mday-out></div>
    </article>`;
  }).join("");
  return `<div class="fr-mday-grid">${cards}</div>
    <div class="fr-mday-foot"><span data-fr-mday-total></span><button class="save" type="button" data-fr="machine-save">${ft("a_save")}</button></div>`;
}
// 카드 아래 결과를 적는 대로 다시 쓴다.
function frPaintMachineDay() {
  const store = frMe();
  const grid = document.getElementById("main");
  if (!grid || !store || !grid.querySelector("[data-fr-mday]")) return;
  let sold = 0, money = 0, done = 0, total = 0;
  grid.querySelectorAll("[data-fr-mday]").forEach((card) => {
    const out = card.querySelector("[data-fr-mday-out]");
    const inside = Number(card.dataset.prev) + Number(card.dataset.fill);
    const cap = Number(card.dataset.cap || 0);
    const soldRaw = card.querySelector("[data-fr-m-sold]").value;
    const countRaw = card.querySelector("[data-fr-m-count]")?.value ?? "";
    const leftEl = card.querySelector("[data-fr-mc2-left]");
    const barEl = card.querySelector("[data-fr-mc2-bar]");
    const stateEl = card.querySelector("[data-fr-mc2-state]");
    const diffEl = card.querySelector("[data-fr-mc2-diff]");
    total += 1;
    const n = soldRaw === "" ? null : Math.max(0, Math.floor(Number(soldRaw)));
    const over = n !== null && n > inside;
    const calc = n === null || over ? inside : inside - n;
    if (leftEl) leftEl.textContent = frNum(calc);
    if (barEl) { const lv = cap ? Math.min(100, Math.round((calc / cap) * 100)) : 0; barEl.style.width = `${lv}%`; barEl.dataset.tone = frBarTone(calc, lv, cap); }
    // 판매 0장과 미입력을 다르게: 빈 칸 = 미입력(빨간 칩), 0 = '0장 입력'
    // 상태(2026-12-11 요청서): 미입력(회색) · 입력함-저장 전(파랑) · 마감 완료(초록, 저장된 값과 같을 때만).
    const saved = card.dataset.saved === undefined || card.dataset.saved === "" ? null : Number(card.dataset.saved);
    if (stateEl) stateEl.innerHTML = n === null ? UI.chip(ft("m_not")) : saved !== null && saved === n ? UI.chip("마감 완료", "done") : UI.chip(`${frNum(n)}장 · 저장 전`, "prep");
    const noteEl = card.querySelector("[data-fr-mc3-note]");
    if (noteEl) noteEl.innerHTML = frUi.mClamp?.[frMDraftKey("sold", card.dataset.frMday)] ? `기기 안 ${frNum(inside)}장까지만 적을 수 있어요. 더 팔렸다면 ⚙ 설정에서 입고를 먼저 넣어 주세요.` : "";
    card.classList.toggle("is-missing", n === null);
    const isRow = card.dataset.view === "row";
    if (n === null) { if (out) out.innerHTML = isRow ? `<span class="dim">—</span>` : card.classList.contains("fr-mc3") ? `<span class="dim">예상 매출 —</span>` : card.classList.contains("fr-mc2") ? `<span class="dim">판매 장수를 적으면 예상 매출이 나와요</span>` : ""; }
    else if (over) { if (out) out.innerHTML = isRow ? `<span class="fr-bad" title="입고를 먼저 넣어 주세요">기기 안 ${frNum(inside)}장보다 많아요</span>` : `<span class="fr-bad">판매 ${frNum(n)}장이 기기 안 ${frNum(inside)}장보다 많아요. 입고를 먼저 넣어 주세요</span>`; }
    else {
      const m = n * Number(card.dataset.price);
      sold += n; money += m; done += 1;
      if (out) out.innerHTML = isRow ? `<b>${frMoney(store, m)}</b>` : card.classList.contains("fr-mc2") ? `예상 매출 <b>${frMoney(store, m)}</b>` : `<p class="fr-mday-result">→ 남은 <b>${frNum(calc)}장</b> · 매출 <b>${frMoney(store, m)}</b></p>`;
    }
    if (diffEl) {
      const diff = countRaw === "" ? null : Math.max(0, Math.floor(Number(countRaw))) - calc;
      diffEl.innerHTML = diff === null ? "" : isRow ? (diff === 0 ? `<span class="dim">맞음</span>` : `<span class="${diff < 0 ? "fr-bad" : ""}">${diff > 0 ? "+" : ""}${frNum(diff)}</span>`) : card.classList.contains("fr-mc3") ? (diff === 0 ? `<span class="fr-mc3-ok">예상 ${frNum(calc)}장과 일치</span>` : `<span class="${diff < 0 ? "fr-mc3-neg" : "fr-mc3-pos"}">예상 ${frNum(calc)}장 · 차이 <b>${diff > 0 ? "+" : ""}${frNum(diff)}장</b></span>`) : diff === 0 ? `<span class="dim">예상과 같아요</span>` : `<span class="${diff < 0 ? "fr-bad" : ""}">예상 ${frNum(calc)}장과 <b>${diff > 0 ? "+" : ""}${frNum(diff)}장</b> 차이</span>`;
    }
  });
  const set = (sel, html) => { const el = document.querySelector(sel); if (el) el.innerHTML = html; };
  set("[data-fr-mday-total]", `합계 판매 <b>${frNum(sold)}장</b> · 매출 <b>${frMoney(store, money)}</b>`);
  set("[data-fr-mbar-sold]", `${frNum(sold)}장`);
  set("[data-fr-mbar-done]", `${done} / ${total}대`);
  set("[data-fr-mbar-money]", frMoney(store, money));
  set("[data-fr-mprog-n]", String(done));
  set("[data-fr-mbar-warn]", done < total ? `<span class="fr-bad">미입력 ${total - done}대가 있어요</span>` : "");
  const bar = document.querySelector("[data-fr-mprog-bar]");
  if (bar) bar.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
}
// 적던 값은 화면을 다시 그려도(톱니 열기 등) 남긴다. 저장하면 지운다.
// 판매 장수는 다음 날 오전에 전날 것을 적는다(2026-12-11 사용자). 그래서 처음 여는 마감 날짜는
// 어제가 아직 마감 전이면 어제, 어제를 이미 마감했으면 오늘. 날짜 칸에서 언제든 바꿀 수 있다.
function frMDefaultDate() {
  const store = frMe();
  if (!store) return frDay();
  const days = fr.machineDays?.[store.id] || {};
  const entered = (date) => frMachines(store).filter((m) => m.groupId).every((m) => frRecSet(days[date]?.m?.[m.no]?.sold));
  // 오늘을 이미 마감했으면(전날 몫까지 합쳐 적은 경우 포함) 오늘, 어제가 다 적혀 있으면 오늘, 아니면 어제.
  if (days[frDay()]?.at || entered(frDay(-1))) return frDay();
  return frDay(-1);
}
function frMDraftKey(kind, no) { return `${frMe()?.id}|${frUi.mDate || frMDefaultDate()}|${kind}|${no}`; }
document.addEventListener("input", (event) => {
  if (!event.target.closest?.("[data-fr-mday]")) return;
  const t = event.target;
  // 음수 · 소수점 막기, 판매 장수는 기기 안 장수까지(2026-12-11 요청서)
  if ((t.dataset.frMSold !== undefined || t.dataset.frMCount !== undefined) && t.value !== "") {
    const card = t.closest("[data-fr-mday]");
    let v = Math.floor(Math.abs(Number(t.value)));
    if (!Number.isFinite(v)) v = 0;
    if (t.dataset.frMSold !== undefined) {
      const max = Number(card.dataset.prev) + Number(card.dataset.fill);
      if (!frUi.mClamp) frUi.mClamp = {};
      frUi.mClamp[frMDraftKey("sold", t.dataset.frMSold)] = v > max;
      if (v > max) v = Math.max(0, max);
    }
    if (String(v) !== t.value) t.value = String(v);
  } else if (t.dataset.frMSold !== undefined && frUi.mClamp) frUi.mClamp[frMDraftKey("sold", t.dataset.frMSold)] = false;
  if (!frUi.mDraft) frUi.mDraft = {};
  if (t.dataset.frMSold !== undefined) frUi.mDraft[frMDraftKey("sold", t.dataset.frMSold)] = t.value;
  if (t.dataset.frMCount !== undefined) frUi.mDraft[frMDraftKey("count", t.dataset.frMCount)] = t.value;
  frPaintMachineDay();
});

function frMachinePeriod(store, from, to) {
  const days = Object.keys(fr.machineDays?.[store.id] || {}).filter((d) => d >= from && d <= to).sort();
  let total = { fill: 0, sold: 0, money: 0, left: 0, diff: 0 };
  const rows = frMachines(store).filter((machine) => machine.groupId).map((machine) => {
    let fill = 0, sold = 0, last = null, money = 0, diff = 0;
    days.forEach((d) => { const row = frMachineRow(store.id, machine.no, d); fill += row.fill; sold += row.sold || 0; money += row.money; diff += row.diff || 0; if (row.has) last = row.left; });
    total = { fill: total.fill + fill, sold: total.sold + sold, money: total.money + money, left: total.left + (last || 0), diff: total.diff + diff };
    return `<tr><td class="id">${esc(frMachineLabel(machine))}</td><td>${frWho(machine.groupId)}</td><td class="num">${frNum(fill)}</td><td class="num">${frNum(sold)}</td><td class="num">${frMoney(store, money)}</td><td class="num">${diff ? `<span class="${diff < 0 ? "fr-bad" : ""}">${diff > 0 ? "+" : ""}${frNum(diff)}</span>` : `<span class="dim">0</span>`}</td><td class="num">${last === null ? `<span class="dim">—</span>` : frNum(last)}</td></tr>`;
  }).join("");
  return `
    <div class="table-wrap"><table class="order-table fr-table">
      <thead><tr><th>기기</th><th>가수</th><th>수령 합</th><th>판매 합</th><th>매출 합</th><th>확인 차이</th><th>마지막 남은</th></tr></thead>
      <tbody>${rows || `<tr><td class="empty" colspan="7">가수를 정한 기기가 없어요.</td></tr>`}</tbody>
      <tfoot><tr><td>합계</td><td>${days.length}일 입력</td><td class="num">${frNum(total.fill)}</td><td class="num">${frNum(total.sold)}</td><td class="num"><b>${frMoney(store, total.money)}</b></td><td class="num">${total.diff ? `${total.diff > 0 ? "+" : ""}${frNum(total.diff)}` : "0"}</td><td class="num">${frNum(total.left)}</td></tr></tfoot>
    </table></div>`;
}
// 매출 엑셀: 입력 한 건 = 한 줄. 판매 기간은 '지난 입력 다음 날 ~ 이번 입력 날'로 적는다.
function frMachineSheetRows(stores, from, to) {
  const rows = [["입력일", "입력 시각", "판매 기간", "매장", "기기", "가수", "이전 남은", "입고", "판매", "남은", "실제 센 남은", "확인 차이", "판매가", "매출", "통화"]];
  stores.forEach((store) => {
    Object.keys(fr.machineDays?.[store.id] || {}).filter((d) => d >= from && d <= to).sort().forEach((date) => {
      const day = fr.machineDays[store.id][date];
      Object.keys(day.m || {}).sort((a, b) => a - b).forEach((no) => {
        const row = frMachineRow(store.id, no, date);
        if (!row.has) return;
        const start = row.since ? frDayAfter(row.since) : "처음";
        const machine = store.machines?.find((item) => String(item.no) === String(no));
        rows.push([date, day.at || "", start === date ? date : `${start} ~ ${date}`, store.name, machine ? frMachineLabel(machine) : `${no}번`, frGroupName(row.groupId), row.prev, row.fill, row.sold, row.left, row.count ?? "", row.diff ?? "", row.price, row.money, (FR_CURRENCY[store.country] || ["", ""])[1]]);
      });
    });
  });
  return rows;
}
function frDaysBetween(a, b) { return Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000); }
// 최근 7일 중 기기 재고를 안 적은 날(매일 적어야 그날 판매가 정확하다)
function frMachineMissing(store, days = 7) {
  if (!frMachineMode(store)) return [];
  return Array.from({ length: days }, (_, i) => frDay(-i - 1)).filter((d) => !fr.machineDays?.[store.id]?.[d]);
}
function frDayAfter(date) {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// 기간 조회: 빠른 선택(최근 7일 · 30일 · 이번 달 · 지난 달) 또는 직접 시작 · 끝
function frMachineRange() {
  const today = frDay();
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevEnd = (() => { const d = new Date(`${monthStart}T00:00:00`); d.setDate(0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const key = frUi.mRange || "month";
  if (key === "7") return { from: frDay(-6), to: today };
  if (key === "30") return { from: frDay(-29), to: today };
  if (key === "prev") return { from: `${prevEnd.slice(0, 7)}-01`, to: prevEnd };
  if (key === "custom") return { from: frUi.mFrom || monthStart, to: frUi.mTo || today };
  return { from: monthStart, to: today };
}
// '기기 관리'(2026-12-10): 대표 · 매장 모두. 기기 모양 정사각 타일로 남은 장수를 보고, 타일을 누르면 그 기기 설정이 열린다.
// 이름 · 가수 · 최대 장수 · 판매가는 매장도 정하고, 자기 매장 매출도 본다(2026-12-10 사용자: 매일 재고조사를 하니 매장도 매출을 본다). 모든 매장 엑셀만 대표.
// 기기 관리(2026-12-10 사용자): 기기마다 긴 카드 한 장에서 다 한다.
// 왼쪽 = 기기 타일(지금 남은, 그대로), 오른쪽 = 오늘 마감(판매 장수 · 실제 남은) 입력, 톱니바퀴 = 이름 · 가수 · 판매가 설정,
// 아래 = 이 기기 판매 기록. 판매 입력 메뉴도 이 화면으로 합쳤다(기기에 가수를 정한 매장).
function frMachineSalesLog(store, machine, limit = 7) {
  const rows = frMachineLedger(store.id, machine.no).filter((row) => row.has).reverse().slice(0, limit);
  if (!rows.length) return `<p class="fr-mlog-empty dim">아직 판매 기록이 없어요. 오늘 판매 장수를 적으면 여기에 쌓여요.</p>`;
  return `<table class="fr-mlog">
    <thead><tr><th>날짜</th><th>판매</th><th>남은</th><th>확인 차이</th><th>매출</th></tr></thead>
    <tbody>${rows.map((row) => {
      const full = frMachineRow(store.id, machine.no, row.date);
      const span = row.since && frDayAfter(row.since) < row.date ? `<small class="dim"> · ${frDaysBetween(row.since, row.date)}일치</small>` : "";
      return `<tr><td>${esc(row.date.slice(5).replace("-", "/"))}${span}</td><td class="num"><b>${frNum(row.sold)}</b>장</td><td class="num">${frNum(row.left)}${row.count !== null ? `<small class="dim"> 셈</small>` : ""}</td><td class="num">${row.diff === null ? `<span class="dim">—</span>` : row.diff ? `<span class="${row.diff < 0 ? "fr-bad" : ""}">${row.diff > 0 ? "+" : ""}${frNum(row.diff)}</span>` : `<span class="dim">0</span>`}</td><td class="num">${frMoney(store, full.money)}</td></tr>`;
    }).join("")}</tbody>
  </table>`;
}
function frMachineSettings(store, machine) {
  const now = frMachineNow(store.id, machine.no);
  return `<div class="fr-mset">
    <div class="fr-mset-form">
      <label><span>기기 이름</span><input data-fr-m-name="${machine.no}" value="${esc(machine.name || "")}" maxlength="12" placeholder="예: 입구, 계산대 옆" /></label>
      <label><span>가수</span><select data-fr-m-group="${machine.no}">${frMachineGroupOptions(machine.groupId)}</select></label>
      <label><span>판매가 <small class="dim">1장</small></span><input type="number" min="0" data-fr-m-price-draft="${machine.no}" value="${Number(machine.price || 0) || ""}" placeholder="0" /></label>
      <label><span>최대 장수 <small class="dim">선택</small></span><input type="number" min="0" data-fr-m-cap="${machine.no}" value="${Number(machine.cap || 0) || ""}" placeholder="안 정함" /></label>
    </div>
    <p class="hint">원하는 가수가 목록에 없나요? <button class="text-btn fr-areq-link" type="button" data-fr-areq="goto">가수 요청하기 ›</button></p>
    ${machine.groupId && now > 0 ? `<p class="hint">가수를 바꾸면 지금 남은 ${esc(frGroupName(machine.groupId))} ${now}장은 0으로 정리돼요. 바꾸기 전에 오늘 판매 장수를 먼저 저장해 주세요.</p>` : ""}
    ${(machine.priceLog || []).length ? `<p class="hint">판매가 이력: ${(machine.priceLog || []).slice(-3).map((log) => `${frMoney(store, log.price)} (${esc(log.from.slice(5).replace("-", "/"))}부터)`).join(" → ")}</p>` : ""}
    <div class="ochips"><button class="save" type="button" data-fr="machine-meta-save">설정 저장</button>${machine.groupId ? `<button class="text-btn" type="button" data-fr-m-countopen="${machine.no}">남은 장수 직접 세기</button>` : ""}<button class="text-btn" type="button" data-fr-m-gear="${machine.no}">닫기</button></div>
    ${machine.groupId ? `<div class="fr-mfill-row">
      <label>직접 넣은 장수 <small class="dim">발주 수령 말고 따로 넣었을 때 · 잘못 넣었으면 −</small><input type="number" step="1" data-fr-m-addfill="${machine.no}" placeholder="0" /></label>
      <button class="save" type="button" data-fr="machine-fill">입고 넣기</button>
      ${Number(machine.cap) && Number(machine.cap) > now ? `<button class="text-btn" type="button" data-fr="machine-fill-full">가득 +${frNum(Number(machine.cap) - now)}장</button>` : ""}
    </div>` : ""}
  </div>`;
}
// 기기 관리 카드(2026-12-10 사용자 기획서): 헤더(번호 · 위치 · 가수 사진 · 이름 · 단가 · 상태 · 톱니) /
// 본문 왼쪽 재고(예상 잔여가 가장 큰 숫자 + 최대 + 막대) · 오른쪽 판매 입력 / 최근 7회 기록은 접힘 / 아래 오른쪽 추가 발주.
// 대시보드와 겹치는 요약 카드는 두지 않는다. 판매 0장과 미입력은 다르게 보인다(빈 칸 = 미입력).
const FR_GEAR_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`;
// 기기 설정(이름 · 가수 · 판매가 · 최대 장수) 버튼(2026-12-11 사용자: 톱니가 어디 갔는지 안 보였다 → 아이콘 + "설정" 글자)
function frGearBtn(machine, gear) { return `<button type="button" class="fr-gear fr-gear-lbl${gear ? " on" : ""}" data-fr-m-gear="${machine.no}" aria-label="${esc(frMachineLabel(machine))} 설정 (이름 · 가수 · 판매가)" aria-expanded="${gear}" title="이름 · 가수 · 판매가 · 최대 장수">${FR_GEAR_SVG}<span>설정</span></button>`; }
function frMachineLongCard(store, machine, date) {
  const gear = frUi.mGear === machine.no || !machine.groupId;
  const gearBtn = frGearBtn(machine, gear);
  if (!machine.groupId) {
    return `<article class="fr-mc2 is-empty">
      <header class="fr-mc2-head"><span class="fr-mc2-face is-empty">${machine.no}</span><div class="fr-mc2-title"><b>${esc(frMachineLabel(machine))}</b><span class="dim">가수를 정해 주세요</span></div><div class="fr-mc2-acts">${gearBtn}</div></header>
      ${frMachineSettings(store, machine)}
    </article>`;
  }
  const row = frMachineRow(store.id, machine.no, date);
  const price = row.has ? row.price : Number(machine.price || 0);
  const inside = row.prev + row.fill;
  const cap = Number(machine.cap || 0);
  const last = frMachineLastCount(store.id, machine.no);
  const due = row.count === null && (!last || frDaysBetween(last, date) >= FR_COUNT_DAYS);
  const late = row.since && frDayAfter(row.since) < date;
  const soldVal = frUi.mDraft?.[frMDraftKey("sold", machine.no)] ?? (row.has ? row.sold : "");
  const countVal = frUi.mDraft?.[frMDraftKey("count", machine.no)] ?? (row.count ?? "");
  const countOpen = due || row.count !== null || frUi.mCountOpen?.[machine.no] || countVal !== "";
  const fc = frMachineForecast(store.id, machine);
  const soonDays = fc?.daysLeft !== null && fc?.daysLeft !== undefined && fc.daysLeft <= FR_SOON_DAYS ? fc.daysLeft : null;
  // 상태 색(2026-12-11 요청서): 품절 · 3일 이내 = 빨강, 4~14일 = 주황. 14일은 주문~배송 기간(FR_SOON_DAYS) 그대로.
  const badge = inside <= 0 ? UI.chip("품절", "bad") : soonDays !== null ? UI.chip(soonDays === 0 ? "D-day 품절 예상" : `D-${soonDays} 품절 예상`, soonDays <= FR_URGENT_DAYS ? "bad" : "caution") : "";
  // 카드 v3(2026-12-11 요청서): 헤더 = 사진(라운드 사각) · "N번 기기 · 가수" · 판매가, 상태 칩, 아이콘 설정.
  // 본문 = 재고 45% | 판매 입력 55%(안쪽 테두리 없이 구분선만), 실물 재고 = 아래 가로 한 줄, 맨 아래 = 판매 기록 · 추가 발주.
  const md = (d) => esc(String(d || "").slice(5).replace("-", "/"));
  const from = late ? frDayAfter(row.since) : date;
  const nDays = late ? frDaysBetween(row.since, date) : 1;
  const stats = [
    ["직전 마감", row.since ? `${md(row.since)} · ${frNum(row.prev)}장` : `${frNum(row.prev)}장`],
    ...(row.fill ? [["이후 입고", `+${frNum(row.fill)}장`]] : []),
    ["일평균 판매", fc ? `${frAvgText(fc.avg)}장 <small>(최근 ${fc.span}일)</small>` : "—"],
    ["예상 소진", !fc ? "기록 부족" : fc.daysLeft === null ? "감소 없음" : fc.daysLeft <= 0 ? "오늘" : `약 ${fc.daysLeft}일 후`],
  ];
  const lv = cap ? Math.min(100, Math.round((inside / cap) * 100)) : 0;
  const countState = row.count !== null ? `<span class="fr-mc3-ok">${md(date)} 입력</span>` : due ? `<span class="fr-mc3-due">미확인${last ? ` · 마지막 확인 ${md(last)} (${frDaysBetween(last, date)}일 전)` : ""}</span>` : `<span class="dim">마지막 확인 ${md(last)}</span>`;
  return `<article class="fr-mc2 fr-mc3${frUi.mPick === machine.no ? " is-pick" : ""}${frUi.mFocusNos?.includes(machine.no) ? " is-focus" : ""}" data-fr-mday="${machine.no}" data-prev="${row.prev}" data-fill="${row.fill}" data-price="${price}" data-cap="${cap}" data-saved="${row.has ? Number(row.sold) : ""}">
    <div class="fr-mc3-top"><header class="fr-mc3-head">
      ${frFace(machine.groupId, "fr-mc3-face")}
      <div class="fr-mc3-title"><b>${machine.no}번 기기 · ${esc(frGroupName(machine.groupId))}</b><span>${machine.name ? `${esc(machine.name)} · ` : ""}판매가 ${frMoney(store, price)} / 장</span></div>
      <div class="fr-mc3-acts">${badge}${gearBtn}</div>
    </header>
    </div>
    <div class="fr-mc3-body">
      <section class="fr-mc3-stock" aria-label="예상 재고">
        <span class="fr-mc3-lbl">예상 잔여 재고</span>
        <p class="fr-mc3-left"><b data-fr-mc2-left>${frNum(inside)}</b><small>${cap ? `/ ${frNum(cap)}장` : "장"}</small></p>
        <span class="fr-mc2-bar fr-mc3-bar" role="img" aria-label="최대 ${frNum(cap)}장 중"><i data-fr-mc2-bar data-tone="${frBarTone(inside, lv, cap)}" style="width:${lv}%"></i></span>
        <dl class="fr-mc3-stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </section>
      <section class="fr-mc3-sell" aria-label="판매 장수 입력">
        <div class="fr-mc3-sellh"><span class="fr-mc3-lbl">${late ? `${md(from)}~${md(date)}` : md(date)} 판매 장수</span></div>
        ${late ? `<p class="fr-mc3-late">마감 안 한 날이 있어 <b>${nDays}일 치를 합쳐</b> 적어요</p>` : ""}
        <span class="fr-step fr-mc3-step"><input type="number" min="0" max="${inside}" step="1" inputmode="numeric" data-fr-m-sold="${machine.no}" value="${esc(soldVal)}" placeholder="${ft("m_not")}" aria-label="${esc(frMachineLabel(machine))} 판매 장수 (${md(from)}${late ? `~${md(date)}` : ""})" /></span>
        <div class="fr-mc3-sellf"><button type="button" class="text-btn fr-mc2-zero" data-fr-m-zero="${machine.no}">${ft("m_zero")}</button><p class="fr-mc2-money" data-fr-mday-out></p></div>
        <p class="fr-mc3-note" data-fr-mc3-note></p>
      </section>
    </div>
    <div class="fr-mc3-count${due && row.count === null ? " is-due" : ""}">
      <span class="fr-mc3-lbl">실물 재고 <small class="dim">(기기에 남은 재고)</small></span>
      ${countState}
      ${countOpen ? `<span class="fr-mc3-countin"><input type="number" min="0" step="1" inputmode="numeric" data-fr-m-count="${machine.no}" value="${esc(countVal)}" placeholder="장수" aria-label="${esc(frMachineLabel(machine))} 실물 재고" /><small class="dim">장</small></span><p class="fr-mc2-diff" data-fr-mc2-diff></p><p class="fr-mc3-counthint">마감(저장)할 때 같이 저장돼요. 저장하면 남은 재고를 이 숫자로 맞추고, 예상과의 차이는 재고 기록에 남아요.</p>` : `<button type="button" class="text-btn fr-mc3-countbtn" data-fr-m-countopen="${machine.no}">실물 재고 입력</button>`}
    </div>
    <footer class="fr-mc3-foot">
      <details class="fr-mc2-log fr-mc3-log"${frUi.mLogMachine === machine.no ? " open" : ""}><summary><svg class="fr-mc3-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>최근 판매 기록 <small class="dim">7회</small></summary>${frMachineSalesLog(store, machine)}</details>
      <button type="button" class="text-btn fr-mc3-order" data-fr="machine-order" data-no="${machine.no}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>추가 발주</button>
    </footer>
  </article>`;
}
// 기기 관리 리스트 한 줄: 박스 카드와 같은 data 속성 · 입력 칸을 써서 계산 · 저장 로직을 그대로 탄다.
function frMachineListRow(store, machine, date) {
  const gear = frUi.mGear === machine.no || !machine.groupId;
  const gearBtn = frGearBtn(machine, gear);
  const settings = gear && !machine.groupId ? `<div class="fr-ml-set">${frMachineSettings(store, machine)}</div>` : "";
  if (!machine.groupId) {
    const p = frMListParts(store, machine);
    return `<div class="fr-ml-row is-empty">${p.no}${p.who}<span></span><span></span><span class="dim">가수를 정해 주세요</span><span></span><span></span>${gearBtn}</div>${settings}`;
  }
  const row = frMachineRow(store.id, machine.no, date);
  const price = row.has ? row.price : Number(machine.price || 0);
  const inside = row.prev + row.fill;
  const p = frMListParts(store, machine, inside);
  const last = frMachineLastCount(store.id, machine.no);
  const due = row.count === null && (!last || frDaysBetween(last, date) >= FR_COUNT_DAYS);
  const soldVal = frUi.mDraft?.[frMDraftKey("sold", machine.no)] ?? (row.has ? row.sold : "");
  const countVal = frUi.mDraft?.[frMDraftKey("count", machine.no)] ?? (row.count ?? "");
  return `<div class="fr-ml-row${frUi.mFocusNos?.includes(machine.no) ? " is-focus" : ""}" data-fr-mday="${machine.no}" data-view="row" data-prev="${row.prev}" data-fill="${row.fill}" data-price="${price}" data-cap="${Number(machine.cap || 0)}">
    ${p.no}${p.who.replace(/<\/span>$/, `<small class="fr-ml-sale">판매가 ${frMoney(store, price)} (1장당)</small></span>`)}${p.stock}<span>${p.badge}</span>
    <span class="fr-ml-sold"><span class="fr-step"><input type="number" min="0" step="1" inputmode="numeric" data-fr-m-sold="${machine.no}" value="${esc(soldVal)}" placeholder="${ft("m_not")}" aria-label="${esc(frMachineLabel(machine))} 판매 장수" /></span><button type="button" class="text-btn fr-ml-zero" data-fr-m-zero="${machine.no}" title="${ft("m_zero")}">0장</button></span>
    <span class="fr-ml-money" data-fr-mday-out></span>
    <span class="fr-ml-count"><input type="number" min="0" step="1" inputmode="numeric" class="${due ? "fr-due" : ""}" data-fr-m-count="${machine.no}" value="${esc(countVal)}" placeholder="${due ? "미확인" : "입력"}" aria-label="${esc(frMachineLabel(machine))} 실물 재고" /><small data-fr-mc2-diff></small></span>
    ${gearBtn}
  </div>${settings}`;
}
function frRenderMyMachines() {
  const store = frMe();
  if (!store) return;
  const owner = frIsOwnerProfile();
  const date = frUi.mDate || frMDefaultDate();
  const { from, to } = frMachineRange();
  const machines = frMachines(store);
  const day = fr.machineDays?.[store.id]?.[date];
  const active = machines.filter((machine) => machine.groupId);
  // 대시보드 요약에서 고른 상태의 기기를 표시(숨기지 않는다: 마감은 모든 기기를 같이 적기 때문)
  const focus = frUi.mFocus;
  const focused = focus ? machines.filter((machine) => { const lv = frMachineLevel(store, machine).level; return focus === "watch" ? ["out", "urgent", "soon"].includes(lv) : lv === focus; }).map((machine) => machine.no) : [];
  frUi.mFocusNos = focused;
  document.getElementById("main").innerHTML = `
    <div class="fr-mtop fr-mtop2">
      <label class="fr-mtop-date">마감 날짜${UI.dateRow(`<input type="date" data-fr-m-date value="${esc(date)}" max="${frDay()}" />`, day?.at ? UI.chip(`마감 ${String(day.at).slice(11, 16)}`, "done", "fr-date-state") : UI.chip("마감 전", "", "fr-date-state"))}</label>
      ${active.length ? `<div class="fr-mprog"><span>판매량 입력 <b data-fr-mprog-n>0</b> / ${active.length}대</span><span class="fr-mprog-bar"><i data-fr-mprog-bar style="width:0%"></i></span></div>` : ""}
    </div>
    ${machines.length ? `<div class="fr-mview-row">${focus ? `<span class="fr-mfocus-note">${focus === "watch" ? "주의 기기" : FR_MLEVEL[focus].label} ${focused.length}대 표시 중 <button class="text-btn" type="button" data-fr-mfocus="">해제</button></span>` : ""}${frMViewSeg()}</div>` : ""}
    ${frMView() === "list" && machines.length ? `<div class="fr-mlist fr-mlist-day${frUi.mConfirmMissing ? " is-confirm" : ""}">
      <div class="fr-ml-head"><span>기기</span><span>가수</span><span>남은 장수</span><span>품절 예상</span><span>판매 장수</span><span>예상 매출</span><span>실물 재고</span><span>설정</span></div>
      ${machines.map((machine) => frMachineListRow(store, machine, date)).join("")}
    </div>` : `<div class="fr-mcards fr-mcards2${frUi.mConfirmMissing ? " is-confirm" : ""}">${machines.map((machine) => frMachineLongCard(store, machine, date)).join("") || `<p class="empty">계약 기기가 없어요.${owner ? " '매장 관리'에서 계약 기기 수를 정해요." : " 본사나 대표에게 계약 기기 수를 확인해 주세요."}</p>`}</div>`}
    ${active.length ? `<div class="fr-mday-foot fr-mbar">
      <span>판매 <b data-fr-mbar-sold>0장</b></span>
      <span>입력 완료 <b data-fr-mbar-done>0 / ${active.length}대</b></span>
      <span>예상 매출 <b data-fr-mbar-money>${frMoney(store, 0)}</b></span>
      ${frUi.mConfirmMissing ? `<span class="fr-mbar-warn" data-fr-mbar-warn></span><button class="text-btn" type="button" data-fr="machine-save-cancel">계속 입력</button><button class="save" type="button" data-fr="machine-save" data-force="1">그래도 마감</button>` : day?.at ? `${UI.chip(ft("m_closed", { at: String(day.at).slice(11, 16) }), "done")}<button class="text-btn" type="button" data-fr="machine-save" data-resave="1">${ft("m_resave")}</button>` : `<button class="save" type="button" data-fr="machine-save">${esc(ft("m_close", { date: date.slice(5).replace("-", "/") }))}</button>`}
    </div>` : ""}
    <div class="fr-mlog-toggle"><button class="text-btn" type="button" data-fr="machine-log-toggle" aria-expanded="${Boolean(frUi.mLogOpen)}">${frUi.mLogOpen ? "기록 접기" : "기록 보기 · 기간 매출 · 엑셀 · 재고 히스토리"} ${frUi.mLogOpen ? "▴" : "▾"}</button></div>
    ${frUi.mLogOpen ? `<section class="policy-block">
      <div class="dash-h"><h3>기간 조회</h3></div>
      <div class="ofilters fr-range">
        <div class="oseg">${[["7", "최근 7일"], ["30", "최근 30일"], ["month", "이번 달"], ["prev", "지난 달"]].map(([key, label]) => `<button type="button" class="${frUi.mRange === key || (!frUi.mRange && key === "month") ? "on" : ""}" data-fr-m-range="${key}">${label}</button>`).join("")}</div>
        <label>시작 <input type="date" data-fr-m-from value="${esc(from)}" max="${frDay()}" /></label>
        <label>끝 <input type="date" data-fr-m-to value="${esc(to)}" max="${frDay()}" /></label>
        <button class="text-btn" type="button" data-fr="machine-excel">이 매장 엑셀</button>${frMulti() ? `<button class="text-btn" type="button" data-fr="machine-excel-all">모든 매장 엑셀</button>` : ""}
      </div>
      ${frMachinePeriod(store, from, to)}
    </section>
    <section class="policy-block">
      <div class="dash-h"><h3>재고 히스토리</h3><span class="dim">입고 · 판매 · 확인 차이가 모두 남아요</span></div>
      ${frMovesTable(store.id, 50)}
    </section>` : ""}`;
  frPaintMachineDay();
}

// 날짜 옆 입력 상태 칩(2026-12-10 사용자: 정렬 맞추고 '미입력'처럼 짧게). 입력 칸과 같은 줄 · 같은 높이.
function frDateState(at) { return at ? UI.chip(ft("a_entered", { at: String(at).slice(5, 16).replace("-", "/") }), "", "fr-date-state") : UI.chip(ft("a_not"), "warn", "fr-date-state"); }
function frRenderMySales() {
  const store = frMe();
  if (!store) return;
  const date = frUi.salesDate;
  if (frMachineMode(store)) {
    document.getElementById("main").innerHTML = `
      ${"" /* 2026-12-10 사용자: 기기 관리의 '최근 7일 중 안 적은 날' 줄은 필요 없음 */}
      <p class="hint">기기 카드마다 <b>판매 장수</b>를 매일 적어요. <b>주 1회나 카드를 채울 때</b>는 실제 남은 장수도 세어 적어요. 계산과 다르면 차이(− = 분실 · 걸림 · 잘못 셈)로 남고 재고가 실제에 맞춰져요.</p>
      <div class="ofilters"><label>${ft("a_date")}${UI.dateRow(`<input type="date" data-fr-sales-date value="${esc(date)}" max="${frDay()}" />`, frDateState(fr.machineDays?.[store.id]?.[date]?.at))}</label></div>
      ${frMachineDayCards(store, date)}`;
    frPaintMachineDay();
    return;
  }
  const entry = fr.sales?.[store.id]?.[date];
  const recent = [];
  for (let back = 0; back < 10; back += 1) recent.push(frDay(-back));
  const state = (day, e) => (e ? esc(e.at.slice(5)) : day === frDay() ? UI.chip(ft("a_today")) : UI.chip(ft("a_missing"), "warn"));
  document.getElementById("main").innerHTML = `
    <p class="hint">${ft("a_hint")}</p>
    <div class="ofilters">
      <label>${ft("a_date")}${UI.dateRow(`<input type="date" data-fr-sales-date value="${esc(date)}" max="${frDay()}" />`, frDateState(entry?.at))}</label>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table fr-order-form">
        <thead><tr><th>${ft("o_group")}</th><th>${ft("a_qty")}</th><th>${ft("a_now")}</th></tr></thead>
        <tbody>${store.groups.map((id) => `<tr><td class="id">${frWho(id)}</td><td><input type="number" min="0" data-fr-sale-qty="${esc(id)}" value="${esc(entry?.lines?.[id]?.qty ?? "")}" placeholder="0" /></td><td class="num ${frStockOf(store.id, id) < FR_LOW ? "fr-low" : ""}">${esc(ft("n", { n: frStockOf(store.id, id) }))}</td></tr>`).join("")}</tbody>
      </table>
    </div>
    <div class="fr-total"><span>${ft("a_blank")}</span><button class="save" type="button" data-fr="save-sales">${ft(entry ? "a_resave" : "a_save")}</button></div>
    <section class="policy-block">
      <div class="cal-head"><h3>판매 달력</h3>${frCalNav()}</div>
      <p class="hint">날짜를 누르면 위 입력이 그날로 바뀌어요. 빨간 칸은 입력이 빠진 날이에요.</p>
      ${frCalendar(frUi.calMonth, (day) => {
        const e = fr.sales?.[store.id]?.[day];
        const missing = !e && day < frDay();
        return { attrs: `data-fr-sales-day="${day}"`, on: day === date, warn: missing, body: e ? `<b>${frNum(frSalesTotals(e).qty)}장</b>` : missing ? `<small>미입력</small>` : "" };
      })}
    </section>`;
}

/* ---------- 매출 달력(2026-12-09, 기획 엑셀 '판매 관리 > 달력', '매출 관리 > 달력') ----------
   본사: 날짜 칸마다 그날 매출 금액 = 앱 뽑기(TP, 1 TP = 1원) + 가맹 발주 금액(발주일 기준, 대시보드와 같은 기준).
   가맹점: 기기 판매는 금액을 받지 않으므로 장수만 보여 준다. 미래 날짜는 비워 둔다. */
function frCalMonthShift(month, by) {
  const [year, mon] = month.split("-").map(Number);
  const d = new Date(year, mon - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function frCalNav() {
  const [year, mon] = frUi.calMonth.split("-").map(Number);
  return `<div class="cal-nav">
      <button class="text-btn" type="button" data-cal-move="-1" aria-label="이전 달">‹</button>
      <label class="cal-month"><b>${year}년 ${mon}월</b><input type="month" data-cal-month value="${esc(frUi.calMonth)}" aria-label="달 고르기" /></label>
      <button class="text-btn" type="button" data-cal-move="1" aria-label="다음 달">›</button>
      ${frUi.calMonth !== frDay().slice(0, 7) ? `<button class="text-btn" type="button" data-cal-today>이번 달</button>` : ""}
    </div>`;
}
function frCalendar(month, cellOf) {
  const [year, mon] = month.split("-").map(Number);
  const first = new Date(year, mon - 1, 1).getDay();
  const last = new Date(year, mon, 0).getDate();
  const today = frDay();
  const cells = Array.from({ length: first }, () => `<div class="cal-cell blank"></div>`);
  for (let d = 1; d <= last; d += 1) {
    const day = `${month}-${String(d).padStart(2, "0")}`;
    const future = day > today;
    const cell = future ? { body: "" } : cellOf(day);
    const weekday = (first + d - 1) % 7;
    cells.push(`<button type="button" class="cal-cell${cell.on ? " on" : ""}${cell.warn ? " warn" : ""}${day === today ? " today" : ""}${future ? " future" : ""}${weekday === 0 ? " sun" : weekday === 6 ? " sat" : ""}" ${future ? "disabled" : cell.attrs || ""}>
        <span class="cal-d">${d}</span>${cell.body || ""}</button>`);
  }
  return `<div class="cal">${["일", "월", "화", "수", "목", "금", "토"].map((w, i) => `<div class="cal-w${i === 0 ? " sun" : i === 6 ? " sat" : ""}">${w}</div>`).join("")}${cells.join("")}</div>`;
}
function frShortWon(value) {
  if (value >= 10000) return `${(Math.round(value / 1000) / 10).toLocaleString("ko-KR")}만`;
  return frNum(value);
}
function frRenderSalesCal() {
  const month = frUi.calMonth;
  const m = frDayTotals(month);
  const pick = frUi.calDay.startsWith(month) ? frUi.calDay : "";
  // 칸 하나에 세 줄: 앱 뽑기(원) · 가맹 발주(원) · 매장 기기 판매(장). 입력 안 한 매장은 날짜를 눌렀을 때 아래 상세에만 보여 준다.
  const stores = fr.franchises.filter((store) => store.status === "active");
  const entered = (day) => stores.filter((store) => fr.sales?.[store.id]?.[day]).length;
  const cal = frCalendar(month, (day) => {
    const t = frDayTotals(day);
    const line = (kind, label, value) => `<span class="cal-line ${kind}${value ? "" : " zero"}"><i>${label}</i><span>${value || "—"}</span></span>`;
    return {
      attrs: `data-cal-day="${day}"`,
      on: day === pick,
      body: line("app", "앱", t.appQty ? frU(frNum(t.appQty), "장") : "")
        + line("fr", "가맹", t.frQty ? frU(frNum(t.frQty), "장") : "")
        + line("dev", "기기", t.salesQty ? frU(frNum(t.salesQty), "장") : ""),
    };
  });
  let detail = `<p class="hint">날짜를 누르면 그날 내역이 여기 나와요.</p>`;
  if (pick) {
    const t = frDayTotals(pick);
    const app = frAppPurchases(pick);
    const pay = frPayRows(pick);
    const [, pm, pd] = pick.split("-").map(Number);
    detail = `
      <h3>${pm}월 ${pd}일</h3>
      <div class="stats mini">
        <div class="stat"><span>앱 뽑기</span><b>${frU(frNum(t.appQty), "장")}</b><small class="dash-amt">${frU(frNum(t.appTp), "TP")}</small></div>
        <div class="stat"><span>가맹 발주</span><b>${frU(frNum(t.frQty), "장")}</b><small class="dash-amt">${frWonU(t.frAmount)}</small><small class="dim">입금 확인 ${frKrw(t.frPaid)}</small></div>
        <div class="stat"><span>매장 기기 판매</span><b>${frU(frNum(t.salesQty), "장")}</b><small class="dim">입력 ${entered(pick)}/${stores.length}곳${entered(pick) < stores.length ? ` · <button class="text-btn" type="button" data-menu="fr-sales">기기 판매에서 보기 ›</button>` : ""}</small></div>
      </div>
      ${pay.length ? `<table class="order-table fr-table"><thead><tr><th>가맹 발주</th><th>매장</th><th class="num">장수</th><th class="num">금액</th><th>가맹점 입금</th></tr></thead>
        <tbody>${pay.map((order) => `<tr data-menu="fr-orders" data-fr-open-order="${esc(order.id)}"><td class="id">${esc(order.id)}</td><td>${esc(frStoreName(order.franchiseId))}</td><td class="num">${frQty(order)}장</td><td class="num">${frKrw(order.total)}</td><td>${order.paidOn ? `확인 ${esc(order.paidOn.slice(5))}` : `<span class="fr-low">미확인</span>`}</td></tr>`).join("")}</tbody></table>` : ""}
      ${app.length ? `<table class="order-table fr-table"><thead><tr><th>앱 뽑기 상품</th><th class="num">장수</th><th class="num">금액</th></tr></thead>
        <tbody>${app.map((order) => `<tr><td>${esc(order.productName || order.artist || "상품")}</td><td class="num">${frNum(order.count)}장</td><td class="num">${frNum(order.price)} TP</td></tr>`).join("")}</tbody></table>` : ""}`;
  }
  document.getElementById("main").innerHTML = `
    <div class="ochips"><button class="text-btn" type="button" data-menu="dash">‹ 대시보드로</button></div>
    <div class="cal-head">${frCalNav()}
      <div class="cal-sums">
        <span class="cal-sum app"><i>앱 뽑기</i><b>${frU(frNum(m.appQty), "장")}</b><small>${frU(frNum(m.appTp), "TP")}</small></span>
        <span class="cal-sum fr"><i>가맹 발주</i><b>${frU(frNum(m.frQty), "장")}</b><small>${frWonU(m.frAmount)}</small></span>
        <span class="cal-sum dev"><i>매장 기기 판매</i><b>${frU(frNum(m.salesQty), "장")}</b></span>
      </div>
    </div>
    <p class="hint">칸의 숫자는 장수예요. 앱 = 앱 뽑기 · 가맹 = 가맹 발주(발주일 기준) · 기기 = 매장이 입력한 판매. 금액은 위 합계와 날짜를 누르면 나와요.</p>
    ${cal}
    <section class="cal-detail">${detail}</section>`;
}
document.addEventListener("click", (event) => {
  const move = event.target.closest("[data-cal-move]");
  if (move) { frUi.calMonth = frCalMonthShift(frUi.calMonth, Number(move.dataset.calMove)); render(); return; }
  if (event.target.closest("[data-cal-today]")) { frUi.calMonth = frDay().slice(0, 7); frUi.calDay = frDay(); render(); return; }
  const day = event.target.closest("[data-cal-day]");
  if (day) { frUi.calDay = day.dataset.calDay; render(); }
});
document.addEventListener("change", (event) => {
  if (event.target.matches?.("[data-cal-month]")) { frUi.calMonth = event.target.value || frDay().slice(0, 7); render(); }
});

/* ---------- 이벤트 ---------- */

function frRerender() { frSave(); render(); }

document.addEventListener("click", (event) => {
  const target = event.target;
  // 초대 링크 보내기: 대표 행(data-fr-open-owner) 안에 있어도 먼저 처리한다.
  const shareBtn = target.closest("[data-fr-share]");
  if (shareBtn) { frShare(shareBtn.dataset.frShare); return; }
  const roleView = target.closest("[data-fr='view-as']");
  // 대시보드 숫자처럼 data-menu와 같이 달린 버튼은 app.js가 먼저 화면을 바꾼다. 여기서 필터만 맞추고 다시 그린다.
  const step = target.closest("[data-fr-step]");
  if (step) { frUi.orderStep = step.dataset.frStep; frUi.orderTab = "list"; frUi.orderId = ""; render(); return; }
  const openOrder = target.closest("[data-fr-open-order]");
  if (openOrder) { frUi.orderId = openOrder.dataset.frOpenOrder; frUi.orderStep = "all"; frUi.orderTab = "list"; frUi.orderStore = ""; render(); return; }
  const openStock = target.closest("[data-fr-open-stock]");
  if (openStock) { frUi.stockStore = openStock.dataset.frOpenStock; render(); return; }
  const salesDay = target.closest("[data-fr-sales-day]");
  if (salesDay) { frUi.salesDate = salesDay.dataset.frSalesDay; render(); return; }
  const tab = target.closest("[data-fr-tab]");
  if (tab) { frUi.orderTab = tab.dataset.frTab; render(); return; }
  const pick = (attr, apply) => { const node = target.closest(`[${attr}]`); if (!node || target.closest("input, select, button")) return false; apply(node.getAttribute(attr)); render(); return true; };
  if (pick("data-fr-pick-store", (id) => { frUi.storeId = id; frUi.storeOpen = true; window.scrollTo(0, 0); })) return;
  const openOwner = target.closest("[data-fr-open-owner]");
  if (openOwner && !target.closest("input, select")) { frUi.ownerOpen = openOwner.dataset.frOpenOwner; frUi.storeOpen = false; window.scrollTo(0, 0); render(); return; }
  if (pick("data-fr-pick-order", (id) => { frUi.orderId = id; })) return;
  if (pick("data-fr-pick-stock", (id) => { frUi.stockStore = id; frUi.stockHistory = ""; })) return;
  if (pick("data-fr-pick-sales", (id) => { frUi.salesKey = id; })) return;
  if (pick("data-fr-pick-my", (id) => { frUi.myOrderId = id; })) return;
  if (pick("data-fr-open-my", (id) => { frUi.myOrderId = id; screen = "my-ship"; })) return;
  if (pick("data-fr-my-store", (id) => { frUi.myStoreId = frUi.myStoreId === id ? "" : id; })) return;
  const jump = target.closest("[data-fr-switch-store], [data-fr-goto-store]");
  if (jump) {
    if (jump.dataset.frGotoStore) { frUi.storeId = jump.dataset.frGotoStore; frUi.storeOpen = true; window.scrollTo(0, 0); }
    else if (frIsOwnerProfile()) { frSession.storeId = jump.dataset.frSwitchStore; frKeepSession(); frApplySession(); screen = "my-dash"; }
    render();
    return;
  }
  const mRange = target.closest("[data-fr-m-range]");
  if (mRange) { frUi.mRange = mRange.dataset.frMRange; render(); return; }
  const dashMachine = target.closest("[data-fr-dash-machine]");
  if (dashMachine) { frUi.mPick = Number(dashMachine.dataset.frDashMachine); screen = "my-machines"; render(); return; }
  // 판매 없음(2026-12-11): 미입력과 구분해 0장으로 적는다.
  const mZero = target.closest("[data-fr-m-zero]");
  if (mZero) {
    const input = document.querySelector(`[data-fr-m-sold="${mZero.dataset.frMZero}"]`);
    if (input) { input.value = "0"; input.dispatchEvent(new Event("input", { bubbles: true })); }
    return;
  }
  const mStep = target.closest("[data-fr-m-step]");
  if (mStep) {
    const input = document.querySelector(`[data-fr-m-sold="${mStep.dataset.frMStep}"]`);
    if (input) { input.value = String(Math.max(0, Number(input.value || 0) + Number(mStep.dataset.d))); input.dispatchEvent(new Event("input", { bubbles: true })); }
    return;
  }
  const mCountOpen = target.closest("[data-fr-m-countopen]");
  if (mCountOpen) { frUi.mCountOpen = { ...(frUi.mCountOpen || {}), [mCountOpen.dataset.frMCountopen]: true }; frUi.mGear = 0; render(); document.querySelector(`[data-fr-m-count="${mCountOpen.dataset.frMCountopen}"]`)?.focus(); return; }
  const mGear = target.closest("[data-fr-m-gear]");
  if (mGear) { const no = Number(mGear.dataset.frMGear); frUi.mGear = frUi.mGear === no ? 0 : no; frUi.mPick = no; render(); return; }
  const mPick = target.closest("[data-fr-m-pick]");
  if (mPick) { frUi.mPick = Number(mPick.dataset.frMPick); render(); return; }
  const mGoto = target.closest("[data-fr-m-goto]");
  // 빠진 날을 누르면 언제나 '판매 입력'에서 그날 마감을 적는다(2026-12-10: 판매 장수 입력은 판매 입력 한 곳).
  if (mGoto) { frUi.salesDate = mGoto.dataset.frMGoto; screen = "my-sales"; render(); return; }
  const button = target.closest("[data-fr]");
  if (!button || button.disabled) return;
  const action = button.dataset.fr;
  const order = fr.orders.find((item) => item.id === (frIsStore() ? frUi.myOrderId : frUi.orderId));
  // 수령 때 기기에 넣은 장수: '발주한 그대로'(기본) 또는 '직접 입력'(2026-12-10 사용자: 주인이 다른 기기에 넣을 수도 있다)
  if (action === "recv-mode") { frUi.recvManual = button.dataset.mode === "manual" ? order?.id || "" : ""; render(); return; }

  if (roleView) {
    const store = frStore(roleView.dataset.store);
    if (!store) return;
    frSession = { kind: "owner", id: store.ownerId, storeId: store.id, byHq: true };
    frKeepSession();
    frApplySession();
    screen = "my-dash";
    render();
    return;
  }
  if (action === "back-hq") {
    const storeId = frRole;
    frSession = { kind: "hq" };
    frKeepSession();
    frApplySession();
    frUi.storeId = storeId;
    frUi.ownerOpen = frStore(storeId)?.ownerId || "";
    frUi.storeOpen = false;
    screen = "fr-stores";
    render();
    return;
  }
  if (action === "logout") { frLogout(); render(); return; }
  if (action === "store-list") { frUi.storeOpen = false; frUi.ownerOpen = ""; render(); return; }
  if (action === "owner-pw") {
    const owner = frOwner(frHqOwnerId());
    if (!owner) return;
    frMakeInvite(owner);
    if (owner.status !== "inactive") owner.status = "pending";
    toast("초대 링크를 새로 만들었어요. 이전 링크와 비밀번호는 더 못 써요");
    frRerender();
    return;
  }
  if (action === "machine-excel" || action === "machine-excel-all") {
    if (action === "machine-excel-all" && !frIsOwnerProfile()) return;
    const { from, to } = frMachineRange();
    const stores = action === "machine-excel" ? [frMe()].filter(Boolean) : frAccountStores();
    frSheet(`machine-sales-${from}_${to}.xls`, [{ name: "기기 매출", rows: frMachineSheetRows(stores, from, to) }]);
    return;
  }
  if (action === "machine-order") {
    const store = frMe();
    const machine = store && frMachines(store).find((item) => item.no === Number(button.dataset.no));
    if (!machine) return;
    const now = frMachineNow(store.id, machine.no);
    const qty = frMachineForecast(store.id, machine)?.suggest || frMachineNeed(machine, now);
    frUi.draftOrder[`m${machine.no}`] = qty ? String(qty) : "";
    frUi.mFocus = machine.no;
    screen = "my-order";
    render();
    document.querySelector(".fr-pick.is-focus")?.scrollIntoView({ block: "center" });
    return;
  }
  if (action === "machine-meta-save") {
    const store = frMe();
    const machine = store && frMachines(store).find((item) => item.no === frUi.mPick);
    if (!machine) return;
    const no = machine.no;
    machine.name = (document.querySelector(`[data-fr-m-name="${no}"]`)?.value || "").trim();
    machine.cap = Math.max(0, Math.floor(Number(document.querySelector(`[data-fr-m-cap="${no}"]`)?.value || 0)));
    const priceInput = document.querySelector(`[data-fr-m-price-draft="${no}"]`);
    if (priceInput && Number(priceInput.value || 0) !== Number(machine.price || 0)) {
      machine.price = Number(priceInput.value || 0);
      machine.priceLog = [...(machine.priceLog || []), { price: machine.price, from: frDay(), at: frNow() }];
    }
    const group = document.querySelector(`[data-fr-m-group="${no}"]`)?.value ?? machine.groupId;
    if (!frMachineSetGroup(store, machine, group)) toast(`${frMachineLabel(machine)} 설정을 저장했어요`);
    frUi.mGear = 0; // 저장하면 팝업을 닫는다
    frRerender();
    return;
  }
  if (action === "machine-fill" || action === "machine-fill-full") {
    const store = frMe();
    const machine = store && frMachines(store).find((item) => item.no === frUi.mPick);
    if (!machine?.groupId) return;
    const now = frMachineNow(store.id, machine.no);
    const qty = action === "machine-fill-full" ? Math.max(0, Number(machine.cap || 0) - now) : Math.trunc(Number(document.querySelector(`[data-fr-m-addfill="${machine.no}"]`)?.value || 0));
    if (!qty) { toast("넣은 장수를 적어 주세요"); return; }
    const todayFill = frMachineRow(store.id, machine.no, frDay()).fill;
    if (qty < 0 && (-qty > todayFill || -qty > now)) { toast(`오늘 입고(${todayFill}장)와 지금 남은(${now}장)보다 많이 뺄 수 없어요`); return; }
    frMachineAddFill(store.id, machine, qty);
    frMove(store.id, machine.groupId, qty, "기기 입고", frMachineLabel(machine), store.name);
    toast(`${frMachineLabel(machine)}에 ${qty > 0 ? "+" : ""}${qty}장 입고했어요 · 지금 ${now + qty}장`);
    frRerender();
    return;
  }
  if (action === "machine-price-save") {
    const store = frMe();
    if (!store || !frIsOwnerProfile()) return;
    let changed = 0;
    frMachines(store).forEach((machine) => {
      const input = document.querySelector(`[data-fr-m-price-draft="${machine.no}"]`);
      const price = Number(input?.value || 0);
      if (!input || price === Number(machine.price || 0)) return;
      machine.price = price;
      machine.priceLog = [...(machine.priceLog || []), { price, from: frDay(), at: frNow() }];
      changed += 1;
    });
    toast(changed ? `판매가 ${changed}개를 저장했어요. 오늘 입력부터 새 가격으로 계산돼요` : "바뀐 판매가가 없어요");
    frRerender();
    return;
  }
  if (action === "machine-log-toggle") { frUi.mLogOpen = !frUi.mLogOpen; render(); return; }
  if (action === "machine-save-cancel") { frUi.mConfirmMissing = false; render(); return; }
  if (action === "machine-save") {
    const store = frMe();
    if (!store) return;
    // 마감 전 확인(2026-12-10 기획서): 판매 장수를 안 적은 기기가 있으면 한 번 더 묻는다. 0장은 적은 것으로 본다.
    // 이미 마감한 날의 '고친 내용 저장'은 묻지 않는다(2026-12-11 사용자: 이미 그래도 마감을 골랐는데 또 빈 기기를 적으라고 나왔다).
    if (screen === "my-machines" && !button.dataset.force && !button.dataset.resave) {
      const missing = [...document.querySelectorAll("[data-fr-m-sold]")].filter((input) => input.value === "");
      if (missing.length) { frUi.mConfirmMissing = true; render(); missing[0] && document.querySelector(`[data-fr-m-sold="${missing[0].dataset.frMSold}"]`)?.focus(); return; }
    }
    frUi.mConfirmMissing = false;
    frSaveMachineDay(store, screen === "my-machines" ? (frUi.mDate || frMDefaultDate()) : frUi.salesDate);
    return;
  }
  if (action === "my-store-new") { frUi.newStore = { name: "", loginId: "", phone: "", country: frOwnerStores()[0]?.country || "VN", devices: "4", error: "" }; render(); return; }
  if (action === "my-store-cancel") { frUi.newStore = null; render(); return; }
  if (action === "my-store-add") {
    const draft = frUi.newStore;
    if (!draft || !frIsOwnerProfile()) return;
    // 2026-12-10 사용자: 주소를 매장 만든 뒤에 따로 넣게 하지 말고 추가 폼에서 한 번에(본사가 카드를 보낼 배송지).
    draft.error = !draft.name.trim() ? "매장 이름을 넣어 주세요." : !FR_ID_RULE.test(draft.loginId.trim()) ? FR_ID_RULE_TEXT : frLoginTaken(draft.loginId) ? "이미 쓰는 아이디예요." : !(draft.city || "").trim() || !(draft.address || "").trim() ? "배송 받을 시 / 군 / 구와 주소를 넣어 주세요." : "";
    if (draft.error) { render(); return; }
    const id = `store-${Date.now().toString(36)}`;
    fr.franchises.push({ id, ownerId: frSession.id, name: draft.name.trim(), owner: (draft.owner || "").trim(), phone: draft.phone.trim(), email: "", country: draft.country || "VN", province: (draft.province || "").trim(), city: (draft.city || "").trim(), address: (draft.address || "").trim(), addressDetail: (draft.addressDetail || "").trim(), postcode: (draft.postcode || "").trim(), devices: Number(draft.devices ?? 4), groups: [], status: "active", createdOn: frDay(), loginId: draft.loginId.trim(), accountStatus: "pending", tempPw: "", lastLogin: "" }); // 초대 링크로 바꾸며 남은 pw 변수 오류 수정(2026-12-10)
    frUi.newStore = null;
    frUi.myStoreId = id;
    frMakeInvite(frStore(id));
    if (frRole === "__none") { frSession.storeId = id; frKeepSession(); frApplySession(); }
    toast("매장을 만들었어요. 초대 링크를 매장에 보내 주세요");
    frRerender();
    return;
  }
  if (action === "my-store-pw") {
    const store = frOwnerStores().find((item) => item.id === frUi.myStoreId);
    if (!store || !frIsOwnerProfile()) return;
    if (!store.loginId) {
      let n = 1;
      const base = (frOwner(frSession.id)?.loginId || "store").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/owner$/, "") || "store";
      while (frLoginTaken(`${base}store${n}`)) n += 1;
      store.loginId = `${base}store${n}`;
    }
    Object.assign(store, { accountStatus: "pending" });
    frMakeInvite(store);
    toast("초대 링크를 새로 만들었어요. 이전 링크와 비밀번호는 더 못 써요");
    frRerender();
    return;
  }
  if (action === "my-store-lock") {
    const store = frOwnerStores().find((item) => item.id === frUi.myStoreId);
    if (!store) return;
    store.accountStatus = store.accountStatus === "inactive" ? "active" : "inactive";
    toast(store.accountStatus === "inactive" ? "이 매장 계정으로는 로그인할 수 없어요" : "매장 계정을 다시 쓸 수 있어요");
    frRerender();
    return;
  }
  if (action === "add-store") {
    // 새 가맹 계약 = 가맹 대표 아이디 + 초대 링크. 매장은 대표가 만든다.
    const ownerId = `own-${Date.now().toString(36)}`;
    let n = (fr.owners || []).length + 1;
    while (frLoginTaken(`owner${n}`)) n += 1;
    fr.owners = [...(fr.owners || []), { id: ownerId, name: "", loginId: `owner${n}`, phone: "", email: "", status: "pending", createdOn: frDay(), lastLogin: "" }];
    frMakeInvite(frOwner(ownerId));
    frUi.ownerOpen = ownerId;
    frUi.storeOpen = false;
    toast("가맹 대표 아이디를 만들었어요. 초대 링크를 대표에게 보내 주세요");
    frRerender();
    return;
  }
  if (action === "ship-edit" || action === "ship-done" || action === "ship-reset") {
    const store = frMe();
    if (!store || !frUi.draftShip) return;
    if (action === "ship-reset") frUi.draftShip = { storeId: store.id, editing: false, changed: false, ...frShipDefault(store) };
    else if (action === "ship-edit") frUi.draftShip.editing = true;
    else {
      if (frShipMissing(frUi.draftShip)) { toast(ft("o_ship_need")); return; }
      frUi.draftShip.editing = false;
      frUi.draftShip.changed = FR_ADDR_KEYS.some((key) => (frUi.draftShip[key] || "").trim() !== (frShipDefault(store)[key] || "").trim());
    }
    render();
    return;
  }
  if (action === "qty-set") {
    const id = button.dataset.group;
    frUi.draftOrder[id] = String(Number(button.dataset.qty || 0));
    const input = document.querySelector(`[data-fr-req="${id}"]`);
    if (input) input.value = frUi.draftOrder[id];
    button.closest(".fr-pick")?.classList.add("on");
    frPaintDraftTotal();
    return;
  }
  if (action === "qty") {
    const id = button.dataset.group;
    const next = Math.max(0, Number(frUi.draftOrder[id] || 0) + Number(button.dataset.delta));
    frUi.draftOrder[id] = next ? String(next) : "";
    const input = document.querySelector(`[data-fr-req="${id}"]`);
    if (input) input.value = frUi.draftOrder[id];
    button.closest(".fr-pick")?.classList.toggle("on", next > 0);
    frPaintDraftTotal();
    return;
  }
  if (action === "add-group") {
    fr.groups.push({ id: `g-${Date.now().toString(36)}`, ko: "", unitPrice: 0, orderable: false, checkedOn: "", appArtistId: "", image: "" });
    frRerender();
    return;
  }
  if (action === "remove-group") {
    const goneGroup = fr.groups.find((group) => group.id === button.dataset.id);
    if (goneGroup) trashAdd("fr-group", goneGroup.ko || goneGroup.name || goneGroup.id, goneGroup);
    fr.groups = fr.groups.filter((group) => group.id !== button.dataset.id);
    frUi.supplyEdit = "";
    frRerender();
    return;
  }
  if (action === "store-delete-ask" || action === "store-delete-back") {
    frUi.deleteAsk = action === "store-delete-ask" ? frUi.storeId : "";
    frRerender();
    return;
  }
  if (action === "store-delete") {
    const store = fr.franchises.find((item) => item.id === frUi.storeId);
    if (!store || frStoreOpenOrders(store.id).length) return;
    store.deletedAt = new Date().toISOString();
    fr.removed = [...(fr.removed || []), store];
    fr.franchises = fr.franchises.filter((item) => item.id !== store.id);
    frUi.storeId = "";
    frUi.deleteAsk = "";
    if (frUi.stockStore === store.id) frUi.stockStore = "";
    if (frUi.orderStore === store.id) frUi.orderStore = "";
    frSave();
    if (typeof frPaintRole === "function") frPaintRole();
    toast(`${store.name}을(를) 삭제했어요`);
    frRerender();
    return;
  }
  if (action === "pw-link") {
    const owner = frOwner(frHqOwnerId());
    if (!owner) return;
    if (!frEmailOk(owner.email)) { toast("계약자 이메일을 먼저 넣어 주세요"); return; }
    if (!frInviteOk(owner)) frMakeInvite(owner);
    frUi.pwLink[owner.id] = frNow();
    toast(`초대 링크를 ${owner.email}(으)로 보냈어요`);
    frRerender();
    return;
  }
  if (action === "stores-excel") {
    frSheet("franchises.xls", [{ name: "가맹점", rows: [["매장", "가맹 대표", "대표 아이디", "매장 아이디", "매장 담당자", "연락처", "이메일", "국가", "주소", "계약 기기", "취급 그룹", "상태", "등록일", "최종 접속"], ...fr.franchises.map((s) => [s.name, frOwner(s.ownerId)?.name || "", frOwner(s.ownerId)?.loginId || "", s.loginId || "", s.owner, s.phone, frOwner(s.ownerId)?.email || "", frCountryName(s.country, "ko"), frAddrLine({ ...frShipDefault(s), country: "" }, "ko"), s.devices, s.groups.map(frGroupName).join(", "), s.status, s.createdOn, frOwner(s.ownerId)?.lastLogin || ""])] }]);
    return;
  }
  if (action === "orders-excel") {
    const list = frVisibleOrders();
    frSheet("franchise-orders.xls", [
      { name: "발주", rows: [["발주번호", "가맹점", "발주일", "상태", "장수", "금액", "입금일", "받는 사람", "받는 연락처", "국가", "주/도", "시", "주소", "상세 주소", "우편번호", "공급사 주문", "본사 도착", "출고일", "배송회사", "송장", "본사>가맹점 택배비", "수령일"], ...list.map((o) => [o.id, frStoreName(o.franchiseId), o.requestedOn, FR_STATUS_LABEL[o.status], frQty(o), o.total, o.paidOn || "", ...["receiver", "phone", "country", "province", "city", "address", "detail", "postcode"].map((key) => frShipTo(o)[key] || ""), o.supplierOn, o.receivedOn, o.shippedOn, o.carrier, o.tracking, o.shipCost, o.doneOn])] },
      { name: "그룹별", rows: [["발주번호", "가맹점", "그룹", "단가", "주문", "검수", "보냄"], ...list.flatMap((o) => o.lines.map((l) => [o.id, frStoreName(o.franchiseId), frGroupName(l.artistId), l.unitPrice, l.qty, o.receipt?.[l.artistId] ? Number(o.receipt[l.artistId].got || 0) - Number(o.receipt[l.artistId].defect || 0) : "", ["shipped", "done"].includes(o.status) ? frShipQtyOf(o, l.artistId) : ""]))] },
    ]);
    return;
  }
  if (action === "poca-order") {
    const { picked } = frPocaPick();
    if (!picked.length) return;
    const on = document.getElementById("fr-poca-on")?.value || frDay();
    const memo = document.getElementById("fr-poca-memo")?.value.trim() || "";
    const cost = Math.max(0, Math.floor(Number(document.getElementById("fr-poca-cost")?.value || 0)));
    picked.forEach((order) => Object.assign(order, { status: "supplier", supplierOn: on, supplierMemo: memo }));
    if (cost) frAddSupplierPay({ on, amount: cost, memo, orderIds: picked.map((order) => order.id) });
    const qty = picked.reduce((sum, order) => sum + frQty(order), 0);
    frUi.pocaPick = null;
    toast(`포카 주문 ${frNum(qty)}장 · 발주 ${picked.length}건을 본사 입고 대기로 넘겼어요`);
    frRerender();
    return;
  }
  if (action === "pokai-save") {
    const draft = frPokaiDraft();
    const amount = Math.max(0, Math.floor(Number(draft?.amount || 0)));
    if (!amount) { toast("결제 금액을 적어 주세요"); return; }
    const pay = frAddSupplierPay({ on: draft.on || frDay(), amount, memo: (draft.memo || "").trim(), orderIds: [...draft.ids] });
    let moved = 0;
    if (draft.advance) draft.ids.forEach((id) => {
      const order = fr.orders.find((item) => item.id === id);
      if (order?.status !== "confirmed") return;
      Object.assign(order, { status: "supplier", supplierOn: pay.on, supplierMemo: order.supplierMemo || pay.memo });
      moved += 1;
    });
    frUi.pokaiDraft = null;
    frUi.pokaiMonth = pay.on.slice(0, 7);
    toast(`${pay.id} 저장${pay.orderIds.length ? ` · 발주 ${pay.orderIds.length}건 묶음` : ""}${moved ? ` · ${moved}건 주문 완료로 넘김` : ""}`);
    frRerender();
    return;
  }
  if (action === "pokai-del-arm") { frUi.pokaiDelArm = button.dataset.id; render(); return; }
  if (action === "pokai-del-cancel") { frUi.pokaiDelArm = ""; render(); return; }
  if (action === "pokai-del") {
    frUi.pokaiDelArm = "";
    fr.supplierPays = frSupplierPays().filter((pay) => pay.id !== button.dataset.id);
    toast("포카 결제를 지웠어요. 발주 단계는 그대로예요");
    frRerender();
    return;
  }
  if (action === "supplier-excel") {
    const list = fr.orders.filter((o) => o.status === "confirmed");
    const byGroup = {};
    list.forEach((o) => o.lines.forEach((l) => { byGroup[l.artistId] = (byGroup[l.artistId] || 0) + Number(l.qty || 0); }));
    frSheet(`pokai-order-${frDay()}.xls`, [
      { name: "포카 주문", rows: [["그룹", "수량"], ...Object.entries(byGroup).map(([id, qty]) => [frGroupName(id), qty]), ["합계", Object.values(byGroup).reduce((a, b) => a + b, 0)]] },
      { name: "발주별", rows: [["발주번호", "가맹점", "그룹", "수량"], ...list.flatMap((o) => o.lines.map((l) => [o.id, frStoreName(o.franchiseId), frGroupName(l.artistId), l.qty]))] },
    ]);
    return;
  }
  if (action === "month-excel") {
    const month = frUi.dashMonth;
    const summary = frMonthsBack(month, 6).reverse().map(frMonthSummary);
    frSheet(`photocard-sales-${month}.xls`, [
      { name: "요약", rows: [["월", "앱 뽑기 매출(TP)", "앱 뽑은 장수", "가맹 발주 금액(원)", "가맹 입금 확인(원)", "가맹 발주 장수", "매장 기기 판매(장)"], ...summary.map((r) => [r.month, r.appTp, r.appQty, r.frAmount, r.frPaid, r.frQty, r.salesQty])] },
      { name: "앱 뽑기 결제", rows: [["결제번호", "결제일", "상품", "가수", "장수", "금액(TP)"], ...frAppPurchases(month).map((o) => [o.id, o.purchasedOn, o.productName || o.album || "", o.artist || "", o.count || 0, o.price ?? ""])] },
      { name: "가맹 발주", rows: [["발주번호", "가맹점", "발주일", "장수", "금액", "입금일", "차액", "차액 처리", "상태"], ...frPayRows(month).map((o) => [o.id, frStoreName(o.franchiseId), o.requestedOn, frQty(o), o.total, o.paidOn || "미입금", frShortAmount(o) || "", frShortAmount(o) || frReceiveDiff(o) ? (frSettleText(o) || "처리 필요") : "", FR_STATUS_LABEL[o.status]])] },
      { name: "매장 기기 판매", rows: [["날짜", "가맹점", "그룹", "판매 장수"], ...frMonthSalesRows(month).map((r) => [r.date, r.store, r.group, r.qty])] },
    ]);
    return;
  }
  if (action === "settle-excel") {
    const month = frUi.settleMonth;
    frSheet(`franchise-payments-${month}.xls`, [{ name: "입금 내역", rows: [["발주번호", "가맹점", "발주일", "금액", "입금일", "입금 메모", "차액", "차액 처리", "상태"], ...frPayRows(month).map((o) => [o.id, frStoreName(o.franchiseId), o.requestedOn, o.total, o.paidOn || "미입금", o.paidMemo || "", frShortAmount(o) || "", frShortAmount(o) || frReceiveDiff(o) ? (frSettleText(o) || "처리 필요") : "", FR_STATUS_LABEL[o.status]])] }]);
    return;
  }
  if (action === "stock-history") { frUi.stockHistory = button.dataset.id; window.scrollTo(0, 0); render(); return; }
  if (action === "stock-history-close") { frUi.stockHistory = ""; render(); return; }
  if (action === "stock-excel") {
    const groups = [...new Set(fr.franchises.flatMap((s) => s.groups))];
    frSheet("store-stock.xls", [
      { name: "매장 재고", rows: [["가맹점", ...groups.map(frGroupName), "총 보유", "마지막 수정"], ...fr.franchises.map((s) => [s.name, ...groups.map((id) => (s.groups.includes(id) ? frStockOf(s.id, id) : "")), frStockTotal(s.id), fr.stockUpdated?.[s.id] || ""])] },
      { name: "히스토리", rows: [["일시", "가맹점", "그룹", "변동", "이후", "사유", "메모", "처리"], ...fr.moves.map((m) => [m.at, frStoreName(m.storeId), frGroupName(m.groupId), m.delta, m.after, m.reason, m.memo, m.by])] },
    ]);
    return;
  }
  if (action === "sales-excel") {
    const stores = fr.franchises.filter((s) => !frUi.salesStore || s.id === frUi.salesStore);
    const rows = [["날짜", "가맹점", "그룹", "판매 수량", "입력 시각"]];
    frMonthDays(frUi.salesMonth).forEach((date) => stores.forEach((s) => {
      const e = fr.sales?.[s.id]?.[date];
      if (!e) { rows.push([date, s.name, "미입력", "", ""]); return; }
      Object.entries(e.lines).forEach(([id, l]) => rows.push([date, s.name, frGroupName(id), l.qty, e.at]));
    }));
    frSheet(`device-sales-${frUi.salesMonth}.xls`, [{ name: "기기 판매", rows }]);
    return;
  }
  if (action === "adjust") {
    const storeId = frUi.stockStore;
    const adjStore = frStore(storeId);
    const adjMachine = document.getElementById("fr-adj-machine") ? frMachines(adjStore).find((item) => item.no === Number(document.getElementById("fr-adj-machine").value)) : null;
    const group = adjMachine ? adjMachine.groupId : document.getElementById("fr-adj-group")?.value;
    if (!group) { toast("그룹을 골라요"); return; }
    const kind = document.getElementById("fr-adj-kind").value;
    let qty = Number(document.getElementById("fr-adj-qty").value || 0);
    const memo = document.getElementById("fr-adj-memo").value.trim();
    if (!qty) { toast("수량을 넣어요"); return; }
    if (kind === "in") qty = Math.abs(qty);
    if (kind === "sale") qty = -Math.abs(qty);
    if ((adjMachine ? frMachineNow(storeId, adjMachine.no) : frStockOf(storeId, group)) + qty < 0) { toast("재고가 0보다 작아질 수 없어요"); return; }
    if (adjMachine) frMachineAddFill(storeId, adjMachine, qty);
    frMove(storeId, group, qty, { in: "본사 수정 (+)", sale: "판매 수정", fix: "본사 조정" }[kind], memo, "본사 관리자");
    toast("재고를 고쳤어요");
    frRerender();
    return;
  }
  if (!order) {
    if (action === "place") frPlaceOrder();
    if (action === "save-sales") frSaveSales();
    return;
  }
  if (action === "confirm") {
    const kept = order.lines.filter((line) => Number(line.qty) > 0);
    if (!kept.length) { toast("수량이 모두 0이에요. 반려하세요."); return; }
    order.lines = kept;
    // 매장이 발주한 때의 공급가로 고정(2026-12-11 사용자: 공급가 관리 2번). 공급가를 바꾸면 다음 발주부터 적용.
    order.lines.forEach((line) => { if (!Number(line.unitPrice || 0)) line.unitPrice = frPrice(line.artistId); });
    order.total = frLinesTotal(order);
    order.status = "confirmed";
    order.confirmedOn = frDay();
    frUi.orderStep = frHqStage(order.status);
    toast("발주를 확인했어요. 가맹점이 입금하면 입금 확인을 눌러요.");
  } else if (action === "paid") {
    if (!FR_PREP.includes(order.status)) return;
    // 나눈 발주는 입금이 한 번이라 같은 묶음의 발주 대기 건에 같이 적는다.
    const paidOn = document.getElementById("fr-paid-on")?.value || frDay();
    const paidMemo = document.getElementById("fr-paid-memo")?.value.trim() || "";
    frFamily(order).filter((item) => FR_PREP.includes(item.status)).forEach((item) => { item.paidOn = paidOn; item.paidMemo = paidMemo; });
    toast("입금을 확인했어요.");
  } else if (action === "unpaid") {
    if (!FR_PREP.includes(order.status)) return;
    frFamily(order).filter((item) => FR_PREP.includes(item.status)).forEach((item) => { item.paidOn = ""; item.paidMemo = ""; });
  } else if (action === "split") {
    if (!["confirmed", "supplier"].includes(order.status)) return;
    const first = [];
    const rest = [];
    order.lines.forEach((line) => {
      const asked = Math.floor(Number(document.querySelector(`[data-fr-split="${line.artistId}"]`)?.value));
      const now = Math.min(Number(line.qty), Math.max(0, Number.isFinite(asked) ? asked : Number(line.qty)));
      if (now > 0) first.push({ ...line, qty: now });
      if (line.qty - now > 0) rest.push({ ...line, qty: line.qty - now });
    });
    if (!first.length || !rest.length) { toast("먼저 보낼 것과 나중에 보낼 것이 모두 있어야 해요. 나중에 보낼 그룹은 0으로 적어요."); return; }
    const root = order.splitRoot || order.id;
    order.splitRoot = root;
    const sum = (lines) => lines.reduce((acc, line) => acc + Number(line.unitPrice || 0) * Number(line.qty || 0), 0);
    const later = { ...JSON.parse(JSON.stringify(order)), id: `${root}-${frFamily(order).length + 1}`, lines: rest, total: sum(rest), receipt: {} };
    order.lines = first;
    order.total = sum(first);
    fr.orders.splice(fr.orders.indexOf(order) + 1, 0, later);
    toast(`나눴어요. 나머지는 ${later.id}로 따로 처리해요.`);
  } else if (action === "cancel-ask") {
    frUi.cancelAsk = order.id;
    frUi.cancelReason = document.getElementById("fr-cancel-reason")?.value.trim() || "";
    render();
    return;
  } else if (action === "cancel-back") {
    frUi.cancelAsk = "";
    render();
    return;
  } else if (action === "cancel") {
    frUi.cancelAsk = "";
    // 배송중부터는 취소할 수 없다. 화면이 낡았을 수 있어 여기서 다시 확인한다.
    if (!frCanCancel(order)) { toast(frIsStore() ? ft("s_cancel_hint") : "배송중이 된 발주는 취소할 수 없어요."); render(); return; }
    order.canceledFrom = order.status;
    order.status = "canceled";
    order.canceledOn = frDay();
    order.canceledBy = frIsStore() ? "store" : "hq";
    order.cancelReason = frIsStore() ? "" : (frUi.cancelReason || "");
    toast(frIsStore() ? ft("s_cancel_done") : order.paidOn ? "취소했어요. 입금된 금액을 돌려준 뒤 환불 완료로 표시해요." : "발주를 취소했어요.");
  } else if (action === "refunded") {
    if (order.status !== "canceled" || !order.paidOn) return;
    order.refundedOn = frDay();
    toast("환불 완료로 표시했어요.");
  } else if (action === "reject") {
    order.status = "rejected";
    order.rejectReason = document.getElementById("fr-reject-reason")?.value.trim() || "";
    toast("반려했어요");
  } else if (action === "supplier") {
    order.status = "supplier";
    order.supplierOn = document.getElementById("fr-supplier-on")?.value || frDay(); // 포카에 전화로 주문한 날
    order.supplierMemo = document.getElementById("fr-supplier-memo")?.value.trim() || "";
    const cost = Math.max(0, Math.floor(Number(document.getElementById("fr-supplier-cost")?.value || 0)));
    if (cost) frAddSupplierPay({ on: order.supplierOn, amount: cost, memo: order.supplierMemo, orderIds: [order.id] });
    frUi.orderStep = frHqStage(order.status);
  } else if (action === "receive") {
    order.lines.forEach((line) => {
      const got = Number(document.querySelector(`[data-fr-got="${line.artistId}"]`)?.value || 0);
      const arrived = Number(document.querySelector(`[data-fr-got="${line.artistId}"]`)?.value || 0); // 본사 도착 칸은 없앴다: 보낼 장수와 같게 둔다
      const defect = 0; // 불량은 따로 적지 않는다(2026-12-10 사용자).
      // 본사 재고와 교환(특전 남김 · 대신 넣기)은 없앴다(2026-12-10 사용자: 수기로 한다).
      // arrived = 본사가 포카에서 받은 장수, got = 가맹점에 보낼 장수.
      order.receipt[line.artistId] = { arrived, got, defect };
    });
    order.status = "received";
    order.receivedOn = frDay();
    frUi.orderStep = frHqStage(order.status);
  } else if (action === "ship") {
    if (!order.paidOn) { toast("입금 확인을 먼저 해요"); return; }
    const tracking = document.getElementById("fr-tracking").value.trim();
    if (!tracking) { toast("송장번호를 넣어요"); return; }
    if (order.status === "supplier") {
      // 한 단계로 합쳤다: 보낼 장수를 여기서 같이 저장한다(도착 = 보낼 장수, 불량은 따로 안 적음).
      order.receipt = order.receipt || {};
      order.lines.forEach((line) => {
        const got = Math.max(0, Number(document.querySelector(`[data-fr-got="${line.artistId}"]`)?.value ?? line.qty) || 0);
        order.receipt[line.artistId] = { arrived: got, got, defect: 0 };
      });
      order.receivedOn = frDay();
    }
    order.carrier = document.getElementById("fr-carrier").value;
    order.tracking = tracking;
    order.shipCost = document.getElementById("fr-shipcost").value;
    order.status = "shipped";
    order.shippedOn = frDay();
    frUi.orderStep = frHqStage(order.status);
    toast(frShortAmount(order) ? `배송중으로 바꿨어요. 덜 보낸 차액 ${frKrw(frShortAmount(order))}을 어떻게 처리했는지 적어요.` : "배송중으로 바꿨어요.");
  } else if (action === "store-receive") {
    if (order.status !== "shipped") return;
    const got = {};
    const machineGot = {};
    const mInputs = [...document.querySelectorAll("[data-fr-m-got]")];
    for (const input of mInputs) {
      if (input.value === "" || Number(input.value) < 0) { toast("기기마다 넣은 장수를 적어요"); return; }
      const qty = Math.floor(Number(input.value));
      machineGot[input.dataset.frMGot] = qty;
      got[input.dataset.group] = (got[input.dataset.group] || 0) + qty;
    }
    for (const line of order.lines) {
      if (mInputs.some((input) => input.dataset.group === line.artistId)) continue;
      const raw = document.querySelector(`[data-fr-store-got="${line.artistId}"]`)?.value ?? "";
      if (raw === "" || Number(raw) < 0) { toast(ft("c_blank")); return; }
      got[line.artistId] = Math.floor(Number(raw));
    }
    order.storeGot = got;
    if (mInputs.length) {
      order.machineGot = machineGot;
      const store = frStore(order.franchiseId);
      frMachines(store).forEach((machine) => frMachineAddFill(store.id, machine, Number(machineGot[machine.no] || 0)));
    }
    { const store = frStore(order.franchiseId);
      if (!mInputs.length && store && frMachineMode(store)) order.lines.forEach((line) => { const machine = frMachines(store).find((item) => item.groupId === line.artistId); if (machine && got[line.artistId]) frMachineAddFill(store.id, machine, got[line.artistId]); }); }
    order.lines.forEach((line) => { if (got[line.artistId]) frMove(order.franchiseId, line.artistId, got[line.artistId], "발주 수령", order.id, frStoreName(order.franchiseId)); });
    order.status = "done";
    order.doneOn = frDay();
    const diff = frReceiveDiff(order);
    toast(diff ? ft("s_diff_toast", { n: diff }) : ft("s_received_toast"));
  } else if (action === "settle") {
    const how = document.getElementById("fr-settle-how").value;
    const amount = Number(document.getElementById("fr-settle-amount").value || 0);
    const qty = Number(document.getElementById("fr-settle-qty").value || 0);
    const tracking = document.getElementById("fr-settle-tracking").value.trim();
    if (how === "refund" && !(amount > 0)) { toast("환불한 금액을 넣어요"); return; }
    if (how === "reship" && !tracking) { toast("추가로 보낸 송장번호를 넣어요"); return; }
    order.settle = { how, on: document.getElementById("fr-settle-on").value || frDay(), memo: document.getElementById("fr-settle-memo").value.trim(), at: frNow(),
      ...(how === "refund" || how === "credit" ? { amount } : {}), ...(how === "reship" ? { qty, tracking } : {}) };
    toast("처리 내용을 저장했어요");
  } else if (action === "settle-reset") {
    delete order.settle;
    delete order.diffChecked;
  } else if (action === "diff-checked") {
    order.diffChecked = frNow();
  } else if (action === "place") {
    frPlaceOrder();
    return;
  } else if (action === "save-sales") {
    frSaveSales();
    return;
  } else return;
  frRerender();
});

function frPlaceOrder() {
  const store = frMe();
  const items = frDraftItems(store).filter((item) => item.qty > 0);
  const lines = [];
  items.forEach((item) => {
    const line = lines.find((row) => row.artistId === item.groupId);
    if (line) line.qty += item.qty;
    else lines.push({ artistId: item.groupId, qty: item.qty, unitPrice: frPrice(item.groupId) });
  });
  if (!lines.length) return;
  // 기기별 내역은 매장 쪽 수령 때 쓴다. 본사는 lines(그룹별 합계)만 보고 보낸다.
  const machinePlan = items.filter((item) => item.machine).map((item) => ({ no: item.machine.no, name: item.machine.name || "", groupId: item.groupId, qty: item.qty }));
  const draft = frUi.draftShip || frShipDefault(store);
  const shipTo = Object.fromEntries(FR_ADDR_KEYS.map((key) => [key, (draft[key] || "").trim()]));
  if (frShipMissing(shipTo)) { frUi.draftShip = { storeId: store.id, changed: false, ...draft, editing: true }; toast(ft("o_ship_need")); render(); return; }
  const id = frNextOrderId();
  fr.orders.push({ id, franchiseId: store.id, shipTo, status: "requested", lines, total: lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0), requestedOn: frDay(), ...(machinePlan.length ? { machines: machinePlan } : {}), confirmedOn: "", paidOn: "", paidMemo: "", supplierOn: "", supplierMemo: "", receivedOn: "", receipt: {}, shippedOn: "", carrier: "", tracking: "", shipCost: "", doneOn: "", rejectReason: "", memo: "" });
  frUi.draftOrder = {};
  frUi.mFocus = 0;
  frUi.draftShip = null;
  frUi.myOrderId = id;
  toast(ft("o_placed", { id }));
  screen = "my-ship";
  frRerender();
}

function frSaveSales() {
  const store = frMe();
  const date = frUi.salesDate;
  if (date > frDay()) { toast(ft("a_future")); return; }
  if (!fr.sales[store.id]) fr.sales[store.id] = {};
  const before = fr.sales[store.id][date];
  const lines = {};
  for (const id of store.groups) {
    const qty = Number(document.querySelector(`[data-fr-sale-qty="${id}"]`)?.value || 0);
    const diff = qty - Number(before?.lines?.[id]?.qty || 0);
    if (frStockOf(store.id, id) - diff < 0) { toast(ft("a_over", { group: frGroupName(id) })); return; }
    lines[id] = { qty };
  }
  store.groups.forEach((id) => {
    const diff = lines[id].qty - Number(before?.lines?.[id]?.qty || 0);
    if (diff) frMove(store.id, id, -diff, before ? "기기 판매 수정" : "기기 판매", date, store.name);
  });
  fr.sales[store.id][date] = { lines, at: frNow() };
  toast(ft("a_saved", { date }));
  frRerender();
}

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.dataset.frShip !== undefined) {
    if (frUi.draftShip) { frUi.draftShip[target.dataset.frShip] = target.value; frUi.draftShip.changed = true; }
    return;
  }
  if (target.dataset.frReq !== undefined) {
    frUi.draftOrder[target.dataset.frReq] = target.value;
    const store = frMe();
    frPaintDraftTotal();
    target.closest(".fr-pick")?.classList.toggle("on", Number(target.value || 0) > 0);
    return;
  }
  if (target.dataset.frLineQty !== undefined) {
    const order = fr.orders.find((item) => item.id === frUi.orderId);
    const line = order?.lines.find((item) => item.artistId === target.dataset.frLineQty);
    if (line) { line.qty = Number(target.value || 0); frSave(); }
    return;
  }
  if (target.dataset.frNewStore !== undefined && frUi.newStore) { frUi.newStore[target.dataset.frNewStore] = target.value; return; }
  if (target.dataset.frMyOwnerField !== undefined && frIsOwnerProfile()) {
    const owner = frOwner(frSession.id);
    if (owner) { owner[target.dataset.frMyOwnerField] = target.value; frSave(); }
    return;
  }
  if (target.dataset.frMyStoreField !== undefined && frIsOwnerProfile()) {
    const store = frOwnerStores().find((item) => item.id === frUi.myStoreId);
    const key = target.dataset.frMyStoreField;
    if (!store || key === "loginId") return;
    store[key] = key === "devices" ? Number(target.value || 0) : target.value;
    frSave();
    return;
  }
  if (target.dataset.frStoreField !== undefined) {
    const store = frStore(frUi.storeId);
    if (!store) return;
    const key = target.dataset.frStoreField;
    if (key === "loginId") return; // 아이디는 다 적은 뒤(change) 겹치는지 보고 저장한다
    store[key] = key === "devices" ? Number(target.value || 0) : target.value;
    frSave();
  }
  if (target.dataset.frContract !== undefined) {
    const owner = frOwner(frHqOwnerId());
    if (!owner) return;
    owner.contract = { ...(owner.contract || {}), [target.dataset.frContract]: target.value };
    frSave();
    if (target.type === "date") frRerender();
    return;
  }
  if (target.dataset.frOwnerField !== undefined) {
    const owner = frOwner(frHqOwnerId());
    const key = target.dataset.frOwnerField;
    if (!owner || key === "loginId") return;
    owner[key] = target.value;
    frSave();
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (frIsOwnerProfile() && target.dataset.frMDevices !== undefined) {
    const store = frMe();
    if (!store) return;
    store.devices = Number(target.value || 0);
    frRerender();
    return;
  }
  if (target.dataset.frMDate !== undefined) { frUi.mDate = target.value || frDay(); render(); return; }
  if (target.dataset.frMFrom !== undefined || target.dataset.frMTo !== undefined) {
    const cur = frMachineRange();
    frUi.mFrom = target.dataset.frMFrom !== undefined ? (target.value || cur.from) : cur.from;
    frUi.mTo = target.dataset.frMTo !== undefined ? (target.value || cur.to) : cur.to;
    if (frUi.mFrom > frUi.mTo) [frUi.mFrom, frUi.mTo] = [frUi.mTo, frUi.mFrom];
    frUi.mRange = "custom";
    render();
    return;
  }
  if (target.dataset.frOwnerStoreStatus !== undefined) {
    // 매장별 운영 멈춤(2026-12-11 사용자): 멈추면 그 매장 아이디로 로그인할 수 없다(대표 · 다른 매장은 그대로).
    const store = frStore(target.dataset.frOwnerStoreStatus);
    if (store) { store.status = target.value; frSave(); toast(target.value === "inactive" ? `${store.name}을(를) 멈췄어요. 이 매장 아이디로 로그인할 수 없어요` : `${store.name}을(를) 다시 운영해요`); frRerender(); }
    return;
  }
  if (target.dataset.frOwnerStoreDevices !== undefined) {
    const store = frStore(target.dataset.frOwnerStoreDevices);
    if (store) { store.devices = Number(target.value || 0); frRerender(); }
    return;
  }
  if (target.dataset.frOrderAs !== undefined && frIsOwnerProfile()) {
    frSession.storeId = target.value;
    frKeepSession();
    frApplySession();
    frUi.draftShip = null;
    render();
    return;
  }
  if (target.id === "fr-role") {
    if (!frIsOwnerProfile()) return;
    frSession.storeId = target.value;
    frKeepSession();
    frApplySession();
    if (screen === "my-all") screen = "my-dash";
    render();
    return;
  }
  if (target.dataset.frMyStoreField === "loginId" && frIsOwnerProfile()) {
    const store = frOwnerStores().find((item) => item.id === frUi.myStoreId);
    const value = target.value.trim();
    if (!store) return;
    if (!FR_ID_RULE.test(value)) { toast(FR_ID_RULE_TEXT); render(); return; }
    if (frLoginTaken(value, store)) { toast("이미 쓰는 아이디예요"); render(); return; }
    store.loginId = value;
    frRerender();
    return;
  }
  if (target.dataset.frMyStoreField !== undefined || target.dataset.frMyOwnerField !== undefined) { frRerender(); return; }
  if (target.dataset.frNewStore === "country" && frUi.newStore) { frUi.newStore.country = target.value; return; }
  const loginField = target.dataset.frOwnerField === "loginId" ? frOwner(frHqOwnerId()) : null;
  if (loginField) {
    const value = target.value.trim();
    if (!FR_ID_RULE.test(value)) { toast(FR_ID_RULE_TEXT); render(); return; }
    if (frLoginTaken(value, loginField)) { toast("이미 쓰는 아이디예요"); render(); return; }
    loginField.loginId = value;
    frRerender();
    return;
  }
  if (target.dataset.frStoreField !== undefined || target.dataset.frOwnerField !== undefined) { frRerender(); return; }
  if (target.dataset.frStoreGroup !== undefined) {
    const store = frStore(frUi.storeId);
    const id = target.dataset.frStoreGroup;
    store.groups = target.checked ? [...new Set([...store.groups, id])] : store.groups.filter((item) => item !== id);
    frRerender();
    return;
  }
  if (target.dataset.frOrderStore !== undefined) { frUi.orderStore = target.value; frUi.orderId = ""; render(); return; }
  if (target.dataset.frDashMonth !== undefined) { frUi.dashMonth = target.value || frDay().slice(0, 7); render(); return; }
  if (target.dataset.frPokaiMonth !== undefined) { frUi.pokaiMonth = target.value || frDay().slice(0, 7); render(); return; }
  if (target.dataset.frPokai !== undefined && frUi.pokaiDraft) {
    const key = target.dataset.frPokai;
    frUi.pokaiDraft[key] = target.type === "checkbox" ? target.checked : target.value;
    // 다시 그리지 않는다: 금액을 적고 바로 '결제 저장'을 누르면, 다시 그리는 사이 버튼이 바뀌어 첫 클릭이 사라졌다(코드 리뷰).
    const hint = document.querySelector("[data-fr-pokai-hint]");
    if (hint) hint.innerHTML = frPokaiHint();
    return;
  }
  if (target.dataset.frPocaId !== undefined) {
    const id = target.dataset.frPocaId;
    frUi.pocaPick = target.checked ? [...new Set([...(frUi.pocaPick || []), id])] : (frUi.pocaPick || []).filter((item) => item !== id);
    render();
    return;
  }
  if (target.dataset.frPokaiId !== undefined && frUi.pokaiDraft) {
    const id = target.dataset.frPokaiId;
    frUi.pokaiDraft.ids = target.checked ? [...new Set([...frUi.pokaiDraft.ids, id])] : frUi.pokaiDraft.ids.filter((item) => item !== id);
    const hint = document.querySelector("[data-fr-pokai-hint]");
    if (hint) hint.innerHTML = frPokaiHint();
    return;
  }
  if (target.dataset.frSettleMonth !== undefined) { frUi.settleMonth = target.value || frDay().slice(0, 7); render(); return; }
  if (target.dataset.frSalesMonth !== undefined) { frUi.salesMonth = target.value || frDay().slice(0, 7); frUi.salesKey = ""; render(); return; }
  if (target.dataset.frSalesStore !== undefined) { frUi.salesStore = target.value; frUi.salesKey = ""; render(); return; }
  if (target.dataset.frSalesDate !== undefined) { frUi.salesDate = target.value || frDay(); render(); return; }
  if (target.dataset.frSupplyApp !== undefined) {
    // 앱 가수를 발주 그룹으로 넣는다(2026-12-11 사용자: 공급가 관리 1번). 기본 단가를 넣지 않는다 —
    // 공급가 칸만 열어 두고, 공급가를 넣는 순간 발주를 받기 시작한다(pendingOpen).
    const artistId = target.dataset.frSupplyApp;
    const artist = frAppArtists().find((item) => item.id === artistId);
    if (!artist) return;
    const id = frGroup(artistId) ? `g-${Date.now().toString(36)}` : artistId;
    fr.groups.push({ id, ko: frAppArtistName(artist), unitPrice: 0, orderable: false, pendingOpen: true, checkedOn: frDay(), appArtistId: artistId, image: "" });
    frUi.supplyEdit = id;
    toast("공급가를 넣으면 발주를 받기 시작해요");
    frRerender();
    setTimeout(() => document.querySelector(`[data-fr-group-field="unitPrice"][data-id="${CSS.escape(id)}"]`)?.focus(), 0);
    return;
  }
  if (target.dataset.frSupply !== undefined) {
    const group = frGroup(target.dataset.frSupply);
    if (target.checked && !Number(group.unitPrice || 0)) { target.checked = false; frUi.supplyEdit = group.id; toast("공급가를 먼저 넣어 주세요"); frRerender(); return; }
    group.orderable = target.checked;
    group.checkedOn = frDay();
    frRerender();
    return;
  }
  if (target.dataset.frSupplyDate !== undefined) {
    frGroup(target.dataset.frSupplyDate).checkedOn = target.value;
    frSave();
    return;
  }
  if (target.dataset.frGroupField !== undefined) {
    const field = target.dataset.frGroupField;
    const group = frGroup(target.dataset.id);
    group[field] = field === "unitPrice" ? Number(target.value || 0) : target.value.trim();
    if (field === "unitPrice") {
      const price = Number(group.unitPrice || 0);
      // 공급가가 없으면 발주를 받지 않는다. 새로 켠 그룹은 공급가를 넣으면 바로 열린다.
      if (!price && group.orderable) { group.orderable = false; toast("공급가가 없어 발주 받기를 껐어요"); }
      else if (price && group.pendingOpen) { group.orderable = true; delete group.pendingOpen; group.checkedOn = frDay(); toast(`${frGroupName(group.id)} 발주를 받기 시작해요 · 공급가 ${frNum(price)}원 (1장당)`); }
    }
    frRerender();
    return;
  }
  if (target.dataset.frGroupImage !== undefined && target.files?.[0]) {
    const group = frGroup(target.dataset.frGroupImage);
    readCover(target.files[0], 320).then((data) => {
      group.image = data;
      frRerender();
    }).catch(() => toast("사진을 읽지 못했어요"));
    return;
  }
  if (target.dataset.frSetting !== undefined) {
    fr[target.dataset.frSetting] = Number(target.value || 0);
    frSave();
    toast("저장했어요");
  }
});

// 검수 칸을 고칠 때마다 그룹별 최종 출고 장수(받음 − 불량 − 남길 특전 + 대신 넣을 카드)를 바로 보여 준다.
document.addEventListener("input", (event) => {
  const box = event.target.closest("[data-fr-check]");
  if (!box) return;
  box.querySelectorAll("[data-fr-final]").forEach((out) => {
    const id = out.dataset.frFinal;
    const val = (kind) => Math.max(0, Number(box.querySelector(`[data-fr-${kind}="${id}"]`)?.value || 0));
    const base = Math.max(0, val("got") - val("defect"));
    out.textContent = base - Math.min(val("keep"), base) + val("sub");
  });
});

// 부족분 처리: 고른 방법에 맞는 칸만 보여 준다.
document.addEventListener("change", (event) => {
  if (event.target.id === "fr-settle-how") event.target.closest(".fr-settle").dataset.how = event.target.value;
});

// 목업 아이디를 누르면 그 아이디로 바로 로그인한다.
document.addEventListener("click", (event) => {
  const pick = event.target.closest("[data-login-demo]");
  if (!pick) return;
  const form = document.getElementById("login-form");
  form.elements.loginId.value = pick.dataset.loginDemo;
  form.elements.password.value = pick.dataset.loginTemp || "";
  if (pick.dataset.loginTemp || pick.dataset.loginDemo === "본사") form.requestSubmit();
  else form.elements.password.focus();
});
// 로그인 화면(목업). 아이디로 본사 / 가맹 대표 / 매장 계정을 나눈다.
document.addEventListener("submit", (event) => {
  if (event.target.id !== "login-form") return;
  event.preventDefault();
  const form = event.target;
  const error = frLogin(form.elements.loginId.value, form.elements.password.value);
  form.querySelector("[data-login-error]").textContent = error;
  if (error) return;
  form.reset();
  render();
});

// 첫 로그인: 새 비밀번호(+ 대표 정보)
document.addEventListener("submit", (event) => {
  if (event.target.id !== "setup-form") return;
  event.preventDefault();
  const error = frFinishSetup(event.target);
  event.target.querySelector("[data-setup-error]").textContent = error;
  if (error) return;
  document.getElementById("profile-pick").innerHTML = "";
  screen = frRole === "__none" || frIsOwnerProfile() && !frOwnerStores().length ? "my-stores" : frMulti() ? "my-all" : "my-dash";
  toast("새 비밀번호를 저장했어요");
  render();
});

// 판매 · 실물 재고 칸에 음수 · 소수점 · 지수 글자를 못 넣게(2026-12-11 요청서)
document.addEventListener("keydown", (event) => {
  const t = event.target;
  if (!(t.dataset?.frMSold !== undefined || t.dataset?.frMCount !== undefined || t.dataset?.frReq !== undefined)) return;
  if (["-", "+", ".", ",", "e", "E"].includes(event.key)) event.preventDefault();
});

// 대시보드 기기 요약 → 기기 관리에서 그 상태 기기 표시
document.addEventListener("click", (event) => {
  const f = event.target.closest("[data-fr-mfocus]");
  if (!f) return;
  frUi.mFocus = f.dataset.frMfocus || "";
  screen = "my-machines";
  render();
  setTimeout(() => document.querySelector("#main .is-focus")?.scrollIntoView({ block: "center", behavior: "smooth" }), 0);
});
