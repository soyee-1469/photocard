/* 가맹(베트남 매장) 관리 목업. app.js보다 먼저 로드하고, app.js의 함수·상태(categories, allCards, toast, downloadText, xmlRow, render)는 실행 시점에만 쓴다.
   기준: plans/photocard-admin-spec-gap-2026-11-30.md 3장
   - 가맹점은 그룹별 장수만 발주한다(디자인·등급은 본사가 정한다).
   - 본사 확인 → 포카아이 유선 주문 → 본사 입고·검수 → 보낼 카드 결정·송장 → 가맹점 입고.
   - 매장 기기 매출은 가맹점이 매일 그룹별 수량·VND로 입력한다.
   - 매장 재고는 그룹별 수량이고 앱 재고와 별개다. 수정은 본사 관리자만. 20장 미만이면 부족.
   - 앱 주문 배송은 전부 본사(A안)라 가맹점 배송 관리는 자기 발주만 본다. */

const FR_KEY = "photocard-franchise-v1";
const FR_ROLE_KEY = "photocard-admin-role-v1";
const FR_LOW = 20;
const FR_STATUS = [
  ["requested", "발주 요청"],
  ["confirmed", "본사 확인"],
  ["supplier", "공급사 주문"],
  ["received", "본사 입고"],
  ["shipped", "배송중"],
  ["done", "입고 완료"],
];
const FR_STATUS_LABEL = Object.fromEntries([...FR_STATUS, ["rejected", "반려"]]);
const FR_BADGE = { requested: "new", confirmed: "prep", supplier: "prep", received: "prep", shipped: "ship", done: "done", rejected: "warn" };
const FR_TODO = {
  requested: "수량을 확인하고 확인 또는 반려해요. 확인하면 금액이 정해져요.",
  confirmed: "포카아이에 전화로 주문한 뒤 '공급사 주문 완료'를 눌러요. 위의 '포카아이 주문 목록' 엑셀을 보고 주문하면 돼요.",
  supplier: "포카아이에서 카드가 오면 그룹별로 받은 수량과 불량을 적어요.",
  received: "그룹마다 보낼 카드를 정하고 송장을 넣어 출고해요.",
  shipped: "가맹점이 받으면 가맹점 화면에서 입고 처리해요.",
  done: "끝난 발주예요. 기록만 봐요.",
  rejected: "반려한 발주예요.",
  all: "모든 단계를 한 번에 봐요.",
};
const FR_HQ_SCREENS = ["fr-stores", "fr-orders", "fr-stock", "fr-sales", "fr-supply"];
const FR_MY_SCREENS = ["my-dash", "my-order", "my-ship", "my-stock", "my-sales"];
const FR_TITLES = {
  "fr-stores": "가맹점 관리",
  "fr-orders": "발주 관리",
  "fr-stock": "매장 재고",
  "fr-sales": "기기 매출",
  "fr-supply": "발주 설정",
  "my-dash": "대시보드",
  "my-order": "발주하기",
  "my-ship": "배송 관리",
  "my-stock": "재고 관리",
  "my-sales": "매출 입력",
};

/* ---------- 가맹점 화면 언어 (가맹점 계정마다 고름. 본사 화면은 한국어) ----------
   베트남어 문구는 초안이다. 현지 가맹점주에게 한 번 확인받는다. */
const FR_LANGS = [["ko", "한국어"], ["en", "English"], ["vi", "Tiếng Việt"]];
const FR_I18N = {
  ko: {
    nav_dash: "대시보드", nav_g_order: "발주", nav_order: "발주하기", nav_ship: "배송 관리", nav_g_store: "매장", nav_stock: "재고 관리", nav_sales: "매출 입력",
    who: "가맹점", lang: "언어", n: "{n}장", count: "{n}건", groups: "{n}개",
    st_requested: "발주 요청", st_confirmed: "본사 확인", st_supplier: "카드 준비", st_received: "검수 완료", st_shipped: "배송중", st_done: "입고 완료", st_rejected: "반려",
    d_missing: "어제({date}) 매출이 입력되지 않았어요.", d_enter_y: "어제 매출 입력", d_total: "매장 보유 카드", d_low: "재고 부족 그룹 ({n}장 미만)", d_active: "진행 중 발주", d_shipping: "배송중 (입고 대기)", d_today: "오늘 매출 입력", d_done: "완료", d_notyet: "아직 안 함", d_order: "발주하기", d_order_sub: "그룹·수량 선택", d_by_group: "그룹별 보유",
    g_store: "가맹점", g_groups: "그룹 수", g_total: "총 보유", g_updated: "마지막 수정",
    m_none: "아직 기록이 없어요. 입고·판매·조정이 생기면 여기에 쌓여요.", m_at: "일시", m_group: "그룹", m_change: "변동", m_reason: "사유",
    r_in: "발주 입고", r_sale: "기기 판매", r_sale_fix: "기기 판매 수정", r_hq_in: "본사 입고 수정", r_hq_sale: "판매 수정", r_fix: "실사 조정",
    o_hint: "그룹 사진을 보고 장수를 넣어요. 그룹마다 1장 가격이 달라요. 카드 디자인과 등급은 본사가 검수한 뒤 정해서 보내요.", o_group: "아이돌", o_have: "매장 보유", o_qty: "발주 수량", o_low: "부족", o_none: "지금 발주할 수 있는 그룹이 없어요.", o_off: "지금 공급이 안 되는 그룹: {list}",
    o_sum: "합계", o_est: "예상", o_price_note: "(본사 확인 때 확정)", o_per: "1장 {price}", o_have_n: "보유 {n}장", o_place: "발주하기", o_recent: "최근 발주", o_no: "발주번호", o_lines: "그룹별 수량", o_more: "외 {n}팀", o_date: "요청일", o_status: "상태", o_empty: "발주가 없어요.", o_placed: "{id} 발주를 넣었어요. 본사가 확인하면 금액이 정해져요.",
    s_hint: "본사에 넣은 발주의 진행과 배송을 봐요. 카드가 도착하면 입고 처리를 눌러요.", s_cards: "장수", s_track: "송장", s_pick: "발주를 고르면 상세가 나와요.", s_amount: "금액", s_price: "단가", s_price_tbd: "본사 확인 때 확정", s_shipped_on: "출고일", s_done_on: "입고일", s_ordered: "주문", s_sent: "보냄",
    s_design_note: "카드 디자인과 등급은 본사가 정해서 보내요.", s_next: "다음 할 일", s_receive_hint: "카드가 도착했으면 입고 처리해요. 보낸 수량만큼 매장 재고가 늘어나요.", s_receive: "입고 처리 ({n}장)",
    s_todo_requested: "본사가 확인하고 있어요.", s_todo_confirmed: "본사가 카드를 준비하고 있어요.", s_todo_supplier: "본사가 카드를 준비하고 있어요.", s_todo_received: "본사가 검수를 마치고 보낼 준비를 하고 있어요.", s_todo_done: "입고가 끝났어요.", s_todo_rejected: "본사가 반려했어요.", s_received_toast: "입고 처리했어요. 매장 재고가 늘었어요.",
    k_hint: "발주 입고와 매출 입력으로 자동으로 바뀌어요. 직접 수정은 본사 관리자만 할 수 있어요. 차이가 있으면 본사에 알려 주세요.", k_history: "히스토리",
    a_hint: "매일 기기에서 팔린 장수와 매출을 그룹별로 입력해요. 저장하면 판매 장수만큼 매장 재고가 줄어요. 고쳐서 다시 저장하면 차이만큼만 바뀌어요.", a_date: "날짜", a_entered: "입력함 · {at}", a_not: "아직 입력하지 않았어요",
    a_qty: "판매 수량", a_amount: "매출 (VND)", a_now: "지금 보유", a_blank: "판매가 없던 그룹은 비워 두면 0으로 저장돼요.", a_save: "저장", a_resave: "고쳐서 저장", a_recent: "최근 10일", a_qty_col: "수량", a_sales_col: "매출", a_input_col: "입력", a_today: "오늘", a_missing: "미입력",
    a_saved: "{date} 매출을 저장했어요", a_future: "오늘 이후 날짜는 입력할 수 없어요", a_over: "{group}: 재고보다 많이 팔 수 없어요",
    s_got: "받은 장수", s_receive_btn: "입고 처리", s_receive_hint2: "도착한 카드를 그룹별로 세서 받은 장수를 적어요. 보낸 장수와 다르면 고쳐 적으면 본사에 차이가 표시돼요.", s_diff: "차이 {n}장", s_diff_toast: "입고 처리했어요. 보낸 장수와 {n}장 차이가 있어 본사에 표시했어요.",
    soldout: "품절", d_soldout: "품절 그룹", d_count: "이번 달 실사", d_count_todo: "아직 안 함", d_count_wait: "본사 확인 대기", d_count_done: "반영 완료", d_count_alert: "{month} 실사를 아직 보내지 않았어요. 월 정산 전에 기기와 창고의 카드를 세서 보내 주세요.", d_count_go: "실사하기",
    c_title: "월 실사 ({month})", c_hint: "한 달에 한 번, 기기와 창고에 남은 카드를 그룹별로 세서 적어요. 본사가 확인하면 재고가 센 숫자로 맞춰져요.", c_system: "계산 재고", c_actual: "실제 센 장수", c_diff: "차이", c_submit: "실사 보내기", c_resubmit: "고쳐서 다시 보내기", c_sent: "{at} 보냄 · 본사 확인 대기", c_applied: "{at} 본사가 반영했어요", c_toast: "실사를 본사에 보냈어요", c_blank: "모든 그룹의 장수를 적어요", r_count: "월 실사 반영",
  },
  en: {
    nav_dash: "Dashboard", nav_g_order: "Orders", nav_order: "Place order", nav_ship: "Orders & delivery", nav_g_store: "Store", nav_stock: "Stock", nav_sales: "Daily sales",
    who: "Store", lang: "Language", n: "{n} cards", count: "{n}", groups: "{n}",
    st_requested: "Requested", st_confirmed: "Confirmed", st_supplier: "Preparing", st_received: "Checked", st_shipped: "Shipping", st_done: "Received", st_rejected: "Rejected",
    d_missing: "Yesterday's sales ({date}) have not been entered.", d_enter_y: "Enter yesterday's sales", d_total: "Cards in store", d_low: "Low-stock groups (under {n})", d_active: "Open orders", d_shipping: "Shipping (to receive)", d_today: "Today's sales", d_done: "Done", d_notyet: "Not yet", d_order: "Place order", d_order_sub: "Pick group & quantity", d_by_group: "Stock by group",
    g_store: "Store", g_groups: "Groups", g_total: "Total", g_updated: "Last updated",
    m_none: "No history yet. Receipts, sales and corrections will show here.", m_at: "Time", m_group: "Group", m_change: "Change", m_reason: "Reason",
    r_in: "Order received", r_sale: "Machine sales", r_sale_fix: "Sales corrected", r_hq_in: "HQ correction (+)", r_hq_sale: "HQ correction (−)", r_fix: "Stock count adjustment",
    o_hint: "Pick a group and enter a quantity. Each group has its own price per card. HQ picks the card designs and grades after inspection.", o_group: "Group", o_have: "In store", o_qty: "Quantity", o_low: "Low", o_none: "No groups available to order right now.", o_off: "Not available right now: {list}",
    o_sum: "Total", o_est: "est.", o_price_note: "(final when HQ confirms)", o_per: "{price} per card", o_have_n: "In store: {n}", o_place: "Place order", o_recent: "Recent orders", o_no: "Order no.", o_lines: "Quantities", o_more: "+{n} more", o_date: "Requested", o_status: "Status", o_empty: "No orders yet.", o_placed: "Order {id} sent. HQ will confirm the amount.",
    s_hint: "Track your orders to HQ. Press Receive when the cards arrive.", s_cards: "Cards", s_track: "Tracking", s_pick: "Select an order to see details.", s_amount: "Amount", s_price: "Unit price", s_price_tbd: "final when HQ confirms", s_shipped_on: "Shipped", s_done_on: "Received", s_ordered: "Ordered", s_sent: "Sent",
    s_design_note: "HQ chooses the card designs and grades.", s_next: "Next step", s_receive_hint: "When the cards arrive, receive them. Store stock goes up by the quantity sent.", s_receive: "Receive ({n} cards)",
    s_todo_requested: "HQ is reviewing your order.", s_todo_confirmed: "HQ is preparing the cards.", s_todo_supplier: "HQ is preparing the cards.", s_todo_received: "Cards checked. Getting ready to ship.", s_todo_done: "Received.", s_todo_rejected: "HQ rejected this order.", s_received_toast: "Received. Store stock updated.",
    k_hint: "Stock updates automatically from received orders and daily sales. Only HQ can edit it. Contact HQ if the numbers are off.", k_history: "History",
    a_hint: "Enter each day's machine sales by group. Saving lowers store stock by the cards sold. Saving again only applies the difference.", a_date: "Date", a_entered: "Entered · {at}", a_not: "Not entered yet",
    a_qty: "Cards sold", a_amount: "Sales (VND)", a_now: "In stock", a_blank: "Leave a group blank if nothing sold. It saves as 0.", a_save: "Save", a_resave: "Save changes", a_recent: "Last 10 days", a_qty_col: "Cards", a_sales_col: "Sales", a_input_col: "Entered", a_today: "Today", a_missing: "Missing",
    a_saved: "Saved sales for {date}", a_future: "You can't enter future dates", a_over: "{group}: more than in stock",
    s_got: "Received", s_receive_btn: "Receive", s_receive_hint2: "Count the cards that arrived and enter the number per group. If it differs from what HQ sent, change it and HQ will see the difference.", s_diff: "{n} off", s_diff_toast: "Received. {n} cards differ from what HQ sent, so HQ has been flagged.",
    soldout: "Sold out", d_soldout: "Sold-out groups", d_count: "Stock count this month", d_count_todo: "Not yet", d_count_wait: "Waiting for HQ", d_count_done: "Applied", d_count_alert: "You haven't sent the {month} stock count. Count the cards in the machines and storage before monthly settlement.", d_count_go: "Count stock",
    c_title: "Monthly stock count ({month})", c_hint: "Once a month, count the cards left in the machines and storage by group. When HQ confirms, stock is set to your count.", c_system: "System stock", c_actual: "Counted", c_diff: "Difference", c_submit: "Send count", c_resubmit: "Send again", c_sent: "Sent {at} · waiting for HQ", c_applied: "Applied by HQ {at}", c_toast: "Stock count sent to HQ", c_blank: "Enter a count for every group", r_count: "Monthly count applied",
  },
  vi: {
    nav_dash: "Tổng quan", nav_g_order: "Đặt hàng", nav_order: "Đặt hàng mới", nav_ship: "Đơn hàng & giao hàng", nav_g_store: "Cửa hàng", nav_stock: "Tồn kho", nav_sales: "Doanh thu hằng ngày",
    who: "Cửa hàng", lang: "Ngôn ngữ", n: "{n} thẻ", count: "{n} đơn", groups: "{n} nhóm",
    st_requested: "Đã gửi yêu cầu", st_confirmed: "Đã xác nhận", st_supplier: "Đang chuẩn bị", st_received: "Đã kiểm hàng", st_shipped: "Đang giao", st_done: "Đã nhận hàng", st_rejected: "Bị từ chối",
    d_missing: "Chưa nhập doanh thu hôm qua ({date}).", d_enter_y: "Nhập doanh thu hôm qua", d_total: "Thẻ trong cửa hàng", d_low: "Nhóm sắp hết (dưới {n} thẻ)", d_active: "Đơn đang xử lý", d_shipping: "Đang giao (chờ nhận)", d_today: "Doanh thu hôm nay", d_done: "Đã nhập", d_notyet: "Chưa nhập", d_order: "Đặt hàng", d_order_sub: "Chọn nhóm & số lượng", d_by_group: "Tồn kho theo nhóm",
    g_store: "Cửa hàng", g_groups: "Số nhóm", g_total: "Tổng", g_updated: "Cập nhật lần cuối",
    m_none: "Chưa có lịch sử. Nhập hàng, bán hàng và điều chỉnh sẽ hiện ở đây.", m_at: "Thời gian", m_group: "Nhóm", m_change: "Thay đổi", m_reason: "Lý do",
    r_in: "Nhập hàng từ đơn", r_sale: "Bán qua máy", r_sale_fix: "Sửa doanh thu", r_hq_in: "Trụ sở điều chỉnh (+)", r_hq_sale: "Trụ sở điều chỉnh (−)", r_fix: "Điều chỉnh kiểm kê",
    o_hint: "Chọn nhóm và nhập số lượng. Mỗi nhóm có giá riêng cho một thẻ. Trụ sở sẽ chọn mẫu thẻ và hạng sau khi kiểm hàng.", o_group: "Nhóm", o_have: "Trong cửa hàng", o_qty: "Số lượng", o_low: "Sắp hết", o_none: "Hiện chưa có nhóm nào để đặt.", o_off: "Tạm thời không cung cấp: {list}",
    o_sum: "Tổng", o_est: "dự kiến", o_price_note: "(chốt khi trụ sở xác nhận)", o_per: "{price}/thẻ", o_have_n: "Tồn: {n} thẻ", o_place: "Đặt hàng", o_recent: "Đơn gần đây", o_no: "Mã đơn", o_lines: "Số lượng theo nhóm", o_more: "+{n} nhóm", o_date: "Ngày đặt", o_status: "Trạng thái", o_empty: "Chưa có đơn.", o_placed: "Đã gửi đơn {id}. Trụ sở sẽ xác nhận số tiền.",
    s_hint: "Theo dõi đơn đã đặt với trụ sở. Bấm Nhận hàng khi thẻ về đến.", s_cards: "Số thẻ", s_track: "Mã vận đơn", s_pick: "Chọn một đơn để xem chi tiết.", s_amount: "Số tiền", s_price: "Đơn giá", s_price_tbd: "chốt khi trụ sở xác nhận", s_shipped_on: "Ngày gửi", s_done_on: "Ngày nhận", s_ordered: "Đặt", s_sent: "Đã gửi",
    s_design_note: "Trụ sở chọn mẫu thẻ và hạng.", s_next: "Bước tiếp theo", s_receive_hint: "Khi thẻ về đến, hãy bấm nhận hàng. Tồn kho tăng theo số lượng đã gửi.", s_receive: "Nhận hàng ({n} thẻ)",
    s_todo_requested: "Trụ sở đang xem đơn.", s_todo_confirmed: "Trụ sở đang chuẩn bị thẻ.", s_todo_supplier: "Trụ sở đang chuẩn bị thẻ.", s_todo_received: "Đã kiểm hàng, đang chuẩn bị gửi.", s_todo_done: "Đã nhận hàng.", s_todo_rejected: "Trụ sở đã từ chối đơn này.", s_received_toast: "Đã nhận hàng. Tồn kho đã cập nhật.",
    k_hint: "Tồn kho tự cập nhật theo hàng nhận và doanh thu nhập vào. Chỉ trụ sở được sửa. Nếu có chênh lệch, hãy báo trụ sở.", k_history: "Lịch sử",
    a_hint: "Mỗi ngày nhập số thẻ bán qua máy và doanh thu theo nhóm. Khi lưu, tồn kho giảm theo số thẻ đã bán. Sửa và lưu lại chỉ tính phần chênh lệch.", a_date: "Ngày", a_entered: "Đã nhập · {at}", a_not: "Chưa nhập",
    a_qty: "Số thẻ bán", a_amount: "Doanh thu (VND)", a_now: "Tồn kho", a_blank: "Nhóm không bán được thì để trống, sẽ lưu là 0.", a_save: "Lưu", a_resave: "Lưu thay đổi", a_recent: "10 ngày gần đây", a_qty_col: "Số thẻ", a_sales_col: "Doanh thu", a_input_col: "Đã nhập", a_today: "Hôm nay", a_missing: "Chưa nhập",
    a_saved: "Đã lưu doanh thu ngày {date}", a_future: "Không thể nhập ngày trong tương lai", a_over: "{group}: vượt quá tồn kho",
    s_got: "Đã nhận", s_receive_btn: "Nhận hàng", s_receive_hint2: "Đếm thẻ đã về theo từng nhóm và nhập số lượng nhận được. Nếu khác số trụ sở đã gửi, hãy sửa lại, trụ sở sẽ thấy phần chênh lệch.", s_diff: "Lệch {n} thẻ", s_diff_toast: "Đã nhận hàng. Lệch {n} thẻ so với số đã gửi, đã báo cho trụ sở.",
    soldout: "Hết hàng", d_soldout: "Nhóm hết hàng", d_count: "Kiểm kê tháng này", d_count_todo: "Chưa làm", d_count_wait: "Chờ trụ sở xác nhận", d_count_done: "Đã áp dụng", d_count_alert: "Chưa gửi kiểm kê tháng {month}. Hãy đếm thẻ trong máy và kho trước khi quyết toán tháng.", d_count_go: "Kiểm kê",
    c_title: "Kiểm kê tháng ({month})", c_hint: "Mỗi tháng một lần, đếm số thẻ còn lại trong máy và kho theo từng nhóm. Khi trụ sở xác nhận, tồn kho sẽ được chỉnh theo số đã đếm.", c_system: "Tồn theo hệ thống", c_actual: "Số đếm thực tế", c_diff: "Chênh lệch", c_submit: "Gửi kiểm kê", c_resubmit: "Gửi lại", c_sent: "Đã gửi {at} · chờ trụ sở", c_applied: "Trụ sở đã áp dụng {at}", c_toast: "Đã gửi kiểm kê cho trụ sở", c_blank: "Hãy nhập số cho tất cả các nhóm", r_count: "Áp dụng kiểm kê tháng",
  },
};
// 재고 기록의 사유는 한국어로 저장돼 있다. 가맹점 화면에서는 키로 바꿔 번역한다.
const FR_REASON_KEY = { "발주 입고": "r_in", "기기 판매": "r_sale", "기기 판매 수정": "r_sale_fix", "본사 입고 수정": "r_hq_in", "판매 수정": "r_hq_sale", "실사 조정": "r_fix", "월 실사 반영": "r_count" };
function frLang() { return frIsStore() ? (frMe()?.lang || "ko") : "ko"; }
function ft(key, vars = {}) {
  let text = (FR_I18N[frLang()] || FR_I18N.ko)[key] ?? FR_I18N.ko[key] ?? key;
  Object.entries(vars).forEach(([name, value]) => { text = text.replaceAll(`{${name}}`, String(value)); });
  return text;
}
function frStatusText(status) { return frIsStore() ? ft(`st_${status}`) : (FR_STATUS_LABEL[status] || status); }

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
function frVnd(value) { return `${frNum(Math.round(value))} ₫`; }

function frSeed() {
  const PRICE = { bts: 9000, blackpink: 8000, cortis: 12000, twice: 8000, seventeen: 8000 }; // 2026-11-30 확정 단가
  const lines = (pairs) => pairs.map(([artistId, qty]) => ({ artistId, qty, unitPrice: PRICE[artistId] }));
  const order = (partial) => ({
    lines: [], unitPrice: 3000, total: 0, requestedOn: frDay(), confirmedOn: "", supplierOn: "", supplierMemo: "",
    receivedOn: "", receipt: {}, designs: {}, shippedOn: "", carrier: "", tracking: "", shipCost: "", doneOn: "",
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
        entry[id] = { qty, amount: qty * 60000 };
      });
      sales[storeId][date] = { lines: entry, at: `${date} 22:${String(10 + (back % 40)).padStart(2, "0")}` };
    }
  };
  daily("hanoi", [3, 6], 6);
  daily("hcm", [1], 3);
  const data = {
    unitPrice: 8000, // 새 그룹을 추가할 때 넣어 주는 기본 단가
    vndPerKrw: 18.5,
    // 가맹 전용 발주 그룹. 앱 '가수' 등록과 따로 관리하고, 앱 가수와는 선택으로만 연결한다.
    groups: [
      { id: "bts", ko: "방탄소년단", en: "BTS", orderable: true, checkedOn: frDay(-2), unitPrice: 9000, appArtistId: "bts" },
      { id: "blackpink", ko: "블랙핑크", en: "BLACKPINK", orderable: true, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "blackpink" },
      { id: "cortis", ko: "코르티스", en: "CORTIS", orderable: true, checkedOn: frDay(-2), unitPrice: 12000, appArtistId: "cortis" },
      { id: "twice", ko: "트와이스", en: "TWICE", orderable: true, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "twice" },
      { id: "seventeen", ko: "세븐틴", en: "SEVENTEEN", orderable: false, checkedOn: frDay(-2), unitPrice: 8000, appArtistId: "seventeen" },
    ],
    franchises: [
      { id: "hanoi", name: "하노이점", loginId: "hanoi01", owner: "Nguyen Van An", phone: "+84 90 123 4567", email: "", country: "베트남", address: "Hoan Kiem, Ha Noi", devices: 3, groups: ["bts", "blackpink", "cortis", "twice", "seventeen"], lang: "vi", status: "active", createdOn: frDay(-60), lastLogin: `${frDay()} 09:12` },
      { id: "hcm", name: "호찌민 1호점", loginId: "hcm01", owner: "Nguyen Van An", phone: "+84 90 123 4567", email: "", country: "베트남", address: "District 1, Ho Chi Minh", devices: 2, groups: ["bts", "blackpink", "twice"], lang: "en", status: "active", createdOn: frDay(-30), lastLogin: `${frDay(-1)} 21:40` },
    ],
    stock: {
      hanoi: { bts: 160, blackpink: 150, cortis: 140, twice: 18, seventeen: 0 },
      hcm: { bts: 45, blackpink: 12, twice: 60 },
    },
    stockUpdated: { hanoi: `${frDay(-1)} 22:30`, hcm: `${frDay(-2)} 22:05` },
    moves: [],
    sales,
    settlements: {},
    // 월 실사: counts[매장][YYYY-MM] = { at, lines: { 그룹: { system, actual } }, appliedAt }
    counts: { hcm: { [frDay().slice(0, 7)]: { at: `${frDay()} 10:20`, lines: { bts: { system: 45, actual: 43 }, blackpink: { system: 12, actual: 12 }, twice: { system: 60, actual: 61 } }, appliedAt: "" } } },
    orders: [
      order({ id: `PO-${frDay(-24).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "done", lines: lines([["bts", 50], ["blackpink", 40]]), total: 270000, requestedOn: frDay(-24), confirmedOn: frDay(-24), supplierOn: frDay(-23), receivedOn: frDay(-20), receipt: full([["bts", 50], ["blackpink", 40]]), shippedOn: frDay(-19), carrier: "EMS", tracking: "EE123456789KR", shipCost: "48000", doneOn: frDay(-14), storeGot: { bts: 50, blackpink: 38 } }),
      order({ id: `PO-${frDay(-9).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "shipped", lines: lines([["twice", 30], ["cortis", 20]]), total: 150000, requestedOn: frDay(-9), confirmedOn: frDay(-9), supplierOn: frDay(-8), receivedOn: frDay(-5), receipt: full([["twice", 30], ["cortis", 20]]), shippedOn: frDay(-3), carrier: "DHL", tracking: "1234567890", shipCost: "62000" }),
      order({ id: `PO-${frDay(-5).slice(2).replaceAll("-", "")}-02`, franchiseId: "hcm", status: "received", lines: lines([["bts", 30]]), total: 90000, requestedOn: frDay(-5), confirmedOn: frDay(-5), supplierOn: frDay(-4), receivedOn: frDay(-1), receipt: { bts: { got: 30, defect: 1 } } }),
      order({ id: `PO-${frDay(-2).slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "supplier", lines: lines([["seventeen", 30]]), total: 90000, requestedOn: frDay(-2), confirmedOn: frDay(-2), supplierOn: frDay(-1), supplierMemo: "포카아이 김 과장, 금요일 도착 예정" }),
      order({ id: `PO-${frDay(-1).slice(2).replaceAll("-", "")}-01`, franchiseId: "hcm", status: "confirmed", lines: lines([["blackpink", 40]]), total: 120000, requestedOn: frDay(-1), confirmedOn: frDay() }),
      order({ id: `PO-${frDay().slice(2).replaceAll("-", "")}-01`, franchiseId: "hanoi", status: "requested", lines: lines([["twice", 40], ["bts", 20]]), requestedOn: frDay() }),
    ],
  };
  // 금액: 확인 전은 0, 확인 후는 주문 장수, 출고 후는 보낸 장수 × 그룹 단가
  data.orders.forEach((order) => {
    if (order.status === "requested") order.total = 0;
    else order.total = order.lines.reduce((sum, line) => sum + line.unitPrice * (["shipped", "done"].includes(order.status) ? Math.max(0, (order.receipt[line.artistId]?.got || line.qty) - (order.receipt[line.artistId]?.defect || 0)) : line.qty), 0);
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
      if (!stored.counts) stored.counts = {};
      return stored;
    }
  } catch (error) { /* 새로 만든다 */ }
  return frSeed();
}

let fr = frLoad();
let frRole = Data.device.get(FR_ROLE_KEY) || "hq"; // "hq" 또는 가맹점 id
const frUi = {
  storeId: "", orderId: "", orderTab: "list", orderStep: "all", orderStore: "", stockStore: "",
  salesMonth: frDay().slice(0, 7), salesStore: "", salesKey: "", settleMonth: frDay().slice(0, 7),
  myOrderId: "", salesDate: frDay(), draftOrder: {}, tempPw: {},
};
(() => {
  const as = new URLSearchParams(location.search).get("as");
  if (as) frRole = as;
  if (frRole !== "hq" && !fr.franchises.some((item) => item.id === frRole)) frRole = "hq";
})();

function frSave() { Data.put("franchise", fr); }
function frIsStore() { return frRole !== "hq"; }
function frMe() { return fr.franchises.find((item) => item.id === frRole); }
function frStore(id) { return fr.franchises.find((item) => item.id === id); }
function frStoreName(id) { return frStore(id)?.name || id; }

function frGroup(id) { return (fr.groups || []).find((item) => item.id === id); }
function frGroupName(id) {
  const group = frGroup(id);
  if (!group) return id;
  return frLang() === "ko" ? (group.ko || group.en || id) : (group.en || group.ko || id);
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
function frStockOf(storeId, groupId) { return Number(fr.stock?.[storeId]?.[groupId] || 0); }
function frStockTotal(storeId) { return (frStore(storeId)?.groups || []).reduce((sum, id) => sum + frStockOf(storeId, id), 0); }
function frQty(order) { return order.lines.reduce((sum, line) => sum + Number(line.qty || 0), 0); }
function frShipQtyOf(order, groupId) {
  const keys = Object.keys(order.designs || {}).filter((key) => order.designs[key].group === groupId);
  if (keys.length) return keys.reduce((sum, key) => sum + Number(order.designs[key].qty || 0), 0);
  const receipt = order.receipt?.[groupId];
  if (receipt) return Math.max(0, Number(receipt.got || 0) - Number(receipt.defect || 0));
  return Number(order.lines.find((line) => line.artistId === groupId)?.qty || 0);
}
function frShipQty(order) { return order.lines.reduce((sum, line) => sum + frShipQtyOf(order, line.artistId), 0); }
function frLinesText(order) { return order.lines.map((line) => `${frGroupName(line.artistId)} ${line.qty}`).join(" · "); }
// 목록 칸: 그룹이 많아도 한 줄. 많이 시킨 순으로 2팀만 보이고 나머지는 '외 N팀'. 전체는 마우스를 올리거나 상세에서 본다.
function frLinesCell(order) {
  const lines = order.lines.slice().sort((a, b) => b.qty - a.qty);
  const shown = lines.slice(0, 2).map((line) => `${esc(frGroupName(line.artistId))} <b>${line.qty}</b>`).join(" · ");
  const more = lines.length > 2 ? ` <span class="fr-more">${esc(ft("o_more", { n: lines.length - 2 }))}</span>` : "";
  return `<td class="fr-lines" title="${esc(frLinesText(order))}">${shown}${more}</td>`;
}
function frBadge(status) { return `<span class="obadge ${FR_BADGE[status] || ""}">${esc(frStatusText(status))}</span>`; }

function frMove(storeId, groupId, delta, reason, memo, by) {
  if (!fr.stock[storeId]) fr.stock[storeId] = {};
  fr.stock[storeId][groupId] = frStockOf(storeId, groupId) + delta;
  fr.stockUpdated[storeId] = frNow();
  fr.moves.unshift({ at: frNow(), storeId, groupId, delta, after: fr.stock[storeId][groupId], reason, memo: memo || "", by });
}

// 매장이 입고 때 적은 받은 장수. 안 적었으면 보낸 장수와 같다고 본다.
function frGotOf(order, groupId) {
  const got = order.storeGot?.[groupId];
  return got === undefined ? frShipQtyOf(order, groupId) : Number(got);
}
function frReceiveDiff(order) {
  if (order.status !== "done" || !order.storeGot) return 0;
  return order.lines.reduce((sum, line) => sum + Math.abs(frGotOf(order, line.artistId) - frShipQtyOf(order, line.artistId)), 0);
}
function frStockCell(storeId, groupId) {
  const qty = frStockOf(storeId, groupId);
  if (qty <= 0) return `<td class="num fr-low">0 <small class="fr-out">${esc(ft("soldout"))}</small></td>`;
  return `<td class="num ${qty < FR_LOW ? "fr-low" : ""}">${qty}</td>`;
}
function frMonth() { return frDay().slice(0, 7); }
function frCountOf(storeId, month = frMonth()) { return fr.counts?.[storeId]?.[month]; }
function frCountState(storeId, month = frMonth()) {
  const count = frCountOf(storeId, month);
  return !count ? "todo" : count.appliedAt ? "done" : "wait";
}

function frNextOrderId() {
  const prefix = `PO-${frDay().slice(2).replaceAll("-", "")}-`;
  const used = fr.orders.filter((order) => order.id.startsWith(prefix)).length;
  return `${prefix}${String(used + 1).padStart(2, "0")}`;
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

function frGuardScreen() {
  if (frIsStore() && !FR_MY_SCREENS.includes(screen)) screen = "my-dash";
  if (!frIsStore() && FR_MY_SCREENS.includes(screen)) screen = "dash";
}
function frOwns(name) { return FR_HQ_SCREENS.includes(name) || FR_MY_SCREENS.includes(name); }
function frTitle(name) {
  const keys = { "my-dash": "nav_dash", "my-order": "nav_order", "my-ship": "nav_ship", "my-stock": "nav_stock", "my-sales": "nav_sales" };
  return keys[name] ? ft(keys[name]) : FR_TITLES[name];
}
function frHasPanel(name) {
  if (name === "fr-orders") return frUi.orderTab === "list";
  return ["fr-stores", "fr-stock", "fr-sales", "my-ship"].includes(name);
}
function frPaintRole() {
  const store = frMe();
  document.querySelectorAll("[data-role]").forEach((node) => {
    node.hidden = node.dataset.role !== (frIsStore() ? "store" : "hq");
  });
  document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = ft(node.dataset.i18n); });
  const langWrap = document.getElementById("fr-lang-wrap");
  if (langWrap) {
    langWrap.hidden = !frIsStore();
    langWrap.querySelector("span").textContent = ft("lang");
    const langSelect = langWrap.querySelector("select");
    langSelect.innerHTML = FR_LANGS.map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
    langSelect.value = frLang();
  }
  document.documentElement.lang = frLang();
  const kicker = document.querySelector("#admin-nav .kicker");
  if (kicker) kicker.textContent = frIsStore() ? `${ft("who")} · ${store?.name || ""}` : "포토카드 관리자";
  const select = document.getElementById("fr-role");
  if (select) {
    select.innerHTML = `<option value="hq">본사 관리자</option>${fr.franchises.map((item) => `<option value="${esc(item.id)}">가맹점 · ${esc(item.name)}</option>`).join("")}`;
    select.value = frRole;
  }
  const who = document.getElementById("fr-who");
  if (who) {
    who.textContent = frIsStore() ? ft("who") : "관리자";
    who.classList.toggle("is-store", frIsStore());
  }
}
function frRender() {
  ({
    "fr-stores": frRenderStores,
    "fr-orders": frRenderOrders,
    "fr-stock": frRenderStock,
    "fr-sales": frRenderSales,
    "fr-supply": frRenderSupply,
    "my-dash": frRenderMyDash,
    "my-order": frRenderMyOrder,
    "my-ship": frRenderMyShip,
    "my-stock": frRenderMyStock,
    "my-sales": frRenderMySales,
  })[screen]?.();
}

function frMissingYesterday() {
  const day = frDay(-1);
  return fr.franchises.filter((store) => store.status === "active" && !fr.sales?.[store.id]?.[day]);
}
function frLowPairs() {
  return fr.franchises.flatMap((store) => store.groups.filter((id) => frStockOf(store.id, id) > 0 && frStockOf(store.id, id) < FR_LOW).map((id) => ({ store, id })));
}
function frSoldOutPairs() {
  return fr.franchises.flatMap((store) => store.groups.filter((id) => frStockOf(store.id, id) <= 0).map((id) => ({ store, id })));
}
function frDashBlock() {
  const count = (status) => fr.orders.filter((order) => order.status === status).length;
  const missing = frMissingYesterday();
  const low = frLowPairs();
  const soldOut = frSoldOutPairs();
  const diffOrders = fr.orders.filter((order) => frReceiveDiff(order) && !order.diffChecked);
  const countWait = fr.franchises.filter((store) => frCountState(store.id) === "wait");
  const month = frDay().slice(0, 7);
  const monthOrders = fr.orders.filter((order) => (order.shippedOn || "").startsWith(month));
  const monthSales = fr.franchises.reduce((sum, store) => sum + Object.entries(fr.sales?.[store.id] || {}).filter(([date]) => date.startsWith(month)).reduce((acc, [, entry]) => acc + Object.values(entry.lines).reduce((a, line) => a + Number(line.amount || 0), 0), 0), 0);
  const stats = [
    ["발주 요청", count("requested"), "fr-orders", "requested"],
    ["포카아이 주문 대기", count("confirmed"), "fr-orders", "confirmed"],
    ["출고 대기", count("received"), "fr-orders", "received"],
    ["이번 달 가맹 발주", frKrw(monthOrders.reduce((sum, order) => sum + Number(order.total || 0), 0)), "fr-orders", ""],
    ["이번 달 기기 매출", frVnd(monthSales), "fr-sales", ""],
    ["어제 매출 미입력", missing.length ? missing.map((store) => store.name).join(", ") : "없음", "fr-sales", ""],
  ];
  return `
    <section class="policy-block">
      <h3>가맹</h3>
      <div class="stats">${stats.map(([label, value, menu, step]) => `<button type="button" class="stat is-link" data-menu="${menu}" ${step ? `data-fr-step="${step}"` : ""}><span>${label}</span><b class="${typeof value === "string" && value.length > 8 ? "fr-small" : ""}">${esc(String(value))}</b></button>`).join("")}</div>
      ${soldOut.length ? `<p class="hint fr-warn"><b>품절</b> ${soldOut.map(({ store, id }) => `${esc(store.name)} ${esc(frGroupName(id))}`).join(" · ")}</p>` : ""}
      ${low.length ? `<p class="hint fr-warn">재고 부족(${FR_LOW}장 미만): ${low.map(({ store, id }) => `${esc(store.name)} ${esc(frGroupName(id))} ${frStockOf(store.id, id)}장`).join(" · ")}</p>` : ""}
      ${diffOrders.length ? `<p class="hint fr-warn">입고 차이: ${diffOrders.map((order) => `<button type="button" class="text-btn" data-menu="fr-orders" data-fr-open-order="${esc(order.id)}">${esc(frStoreName(order.franchiseId))} ${esc(order.id)} (${frReceiveDiff(order)}장)</button>`).join(" ")}</p>` : ""}
      ${countWait.length ? `<p class="hint fr-warn">실사 확인 대기: ${countWait.map((store) => `<button type="button" class="text-btn" data-menu="fr-stock" data-fr-open-stock="${esc(store.id)}">${esc(store.name)}</button>`).join(" ")}</p>` : ""}
    </section>`;
}

/* ---------- 본사: 가맹점 관리 ---------- */

function frRenderStores() {
  if (!frUi.storeId || !frStore(frUi.storeId)) frUi.storeId = fr.franchises[0]?.id || "";
  const statusText = { active: "활성", inactive: "비활성", pending: "첫 로그인 대기" };
  const rows = fr.franchises.map((store) => `
    <tr class="${store.id === frUi.storeId ? "on" : ""}" data-fr-pick-store="${esc(store.id)}">
      <td class="id">${esc(store.name)}</td>
      <td>${esc(store.loginId)}</td>
      <td>${esc(store.owner || "—")}</td>
      <td>${esc(store.phone || "—")}</td>
      <td class="num">${store.devices || 0}대</td>
      <td class="num">${store.groups.length}개</td>
      <td><span class="obadge ${store.status === "active" ? "done" : store.status === "pending" ? "prep" : "warn"}">${statusText[store.status]}</span></td>
      <td>${esc(store.lastLogin || "—")}</td>
    </tr>`).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">한 사람이 여러 매장을 가질 수 있어서 매장 단위로 보여요. 계정은 본사가 만들고, 가맹점주가 첫 로그인 때 새 비밀번호를 정하면 활성이 돼요.</p>
      <div class="actions">
        <button class="text-btn" type="button" data-fr="stores-excel">목록 엑셀</button>
        <button class="save" type="button" data-fr="add-store">가맹점 추가</button>
      </div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>가맹점명</th><th>아이디</th><th>이름</th><th>연락처</th><th>기기</th><th>그룹</th><th>상태</th><th>최종 접속</th></tr></thead>
        <tbody>${rows || `<tr><td class="empty" colspan="8">가맹점이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const store = frStore(frUi.storeId);
  document.getElementById("detail").innerHTML = store ? frStoreDetail(store) : `<p class="empty">가맹점을 고르면 상세가 나와요.</p>`;
}

function frStoreDetail(store) {
  const field = (label, key, extra = "") => `<label>${label}<input data-fr-store-field="${key}" value="${esc(store[key] ?? "")}" ${extra} /></label>`;
  const groupChecks = frGroups().map((id) => `<label class="check"><input type="checkbox" data-fr-store-group="${esc(id)}" ${store.groups.includes(id) ? "checked" : ""} />${frFace(id, "fr-face sm")}${esc(frGroupName(id))}</label>`).join("");
  const temp = frUi.tempPw[store.id];
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(store.name || "새 가맹점")}</h3>${store.status === "pending" ? `<span class="obadge prep">첫 로그인 대기</span>` : ""}</div>
      <div class="fr-form">
        ${field("가맹점명", "name")}
        ${field("아이디", "loginId", store.status === "pending" ? "" : "readonly")}
        ${field("이름", "owner")}
        ${field("연락처", "phone")}
        ${field("이메일", "email", `placeholder="비밀번호 찾기용"`)}
        ${field("국가", "country")}
        <label class="span-2">주소<input data-fr-store-field="address" value="${esc(store.address || "")}" /></label>
        <label>보유 기기 대수<input type="number" min="0" data-fr-store-field="devices" value="${esc(store.devices ?? 0)}" /></label>
        <label>가맹점 화면 언어
          <select data-fr-store-field="lang">${FR_LANGS.map(([id, label]) => `<option value="${id}" ${id === (store.lang || "ko") ? "selected" : ""}>${label}</option>`).join("")}</select>
        </label>
        <label>계정 상태
          <select data-fr-store-field="status">
            <option value="active" ${store.status === "active" ? "selected" : ""}>활성</option>
            <option value="inactive" ${store.status === "inactive" ? "selected" : ""}>비활성</option>
            ${store.status === "pending" ? `<option value="pending" selected>첫 로그인 대기</option>` : ""}
          </select>
        </label>
      </div>
      <h4>취급 아이돌 그룹 <small>${store.groups.length}개</small></h4>
      <div class="fr-checks">${groupChecks}</div>
      <h4>계정</h4>
      <dl>
        <div><dt>등록일</dt><dd>${esc(store.createdOn || "—")}</dd></div>
        <div><dt>최종 접속</dt><dd>${esc(store.lastLogin || "—")}</dd></div>
      </dl>
      ${temp ? `<p class="fr-temp">임시 비밀번호 <b class="mono">${esc(temp)}</b><br><small>가맹점주에게 전달하세요. 첫 로그인 때 새 비밀번호를 정해요. (목업이라 실제 계정은 바뀌지 않아요)</small></p>` : ""}
      <div class="ochips">
        <button class="text-btn" type="button" data-fr="temp-pw">임시 비밀번호 발급</button>
        <button class="text-btn" type="button" data-fr="view-as" data-store="${esc(store.id)}">이 가맹점 화면 보기</button>
      </div>
      <p class="hint">재고는 '매장 재고', 매출은 '기기 매출'에서 봐요.</p>
    </section>`;
}

/* ---------- 본사: 발주 관리 ---------- */

function frVisibleOrders() {
  // 최근 발주가 위로
  return fr.orders.slice().sort((a, b) => (b.requestedOn + b.id).localeCompare(a.requestedOn + a.id)).filter((order) => {
    if (frUi.orderStore && order.franchiseId !== frUi.orderStore) return false;
    if (frUi.orderStep === "all") return true;
    return order.status === frUi.orderStep;
  });
}

function frRenderOrders() {
  const seg = `
    <div class="oseg" role="tablist">
      <button type="button" class="${frUi.orderTab === "list" ? "on" : ""}" data-fr-tab="list">발주 목록 <b>${fr.orders.length}</b></button>
      <button type="button" class="${frUi.orderTab === "settle" ? "on" : ""}" data-fr-tab="settle">월 정산</button>
    </div>`;
  if (frUi.orderTab === "settle") {
    frRenderSettle(seg);
    return;
  }
  const base = fr.orders.filter((order) => !frUi.orderStore || order.franchiseId === frUi.orderStore);
  const countOf = (id) => base.filter((order) => id === "all" || order.status === id).length;
  const step = (id, label, extra = "") => `<button type="button" class="ostep${frUi.orderStep === id ? " on" : ""}${extra}" data-fr-step="${id}"><span>${label}</span><b>${countOf(id)}</b></button>`;
  const steps = FR_STATUS.map(([id, label]) => step(id, label)).join(`<i class="ostep-arrow" aria-hidden="true"></i>`);
  const rows = frVisibleOrders();
  if (!rows.some((order) => order.id === frUi.orderId)) frUi.orderId = rows[0]?.id || "";
  const body = rows.map((order) => `
    <tr class="${order.id === frUi.orderId ? "on" : ""}" data-fr-pick-order="${esc(order.id)}">
      <td class="id">${esc(order.id)}</td>
      <td>${esc(frStoreName(order.franchiseId))}</td>
      ${frLinesCell(order)}
      <td class="num">${frQty(order)}장</td>
      <td class="num">${order.total ? frKrw(order.total) : `<span class="dim">확인 전</span>`}</td>
      <td>${esc(order.requestedOn.slice(5))}</td>
      <td>${frBadge(order.status)}</td>
    </tr>`).join("");
  const waiting = fr.orders.filter((order) => order.status === "confirmed").length;
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">
      ${seg}
      <div class="actions">
        <button class="text-btn" type="button" data-fr="supplier-excel" ${waiting ? "" : "disabled"}>포카아이 주문 목록 <b>${waiting}</b></button>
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
      <div class="oviews">${step("all", "전체", " is-view")}${step("rejected", "반려", " is-view is-exc")}</div>
    </div>
    <p class="otodo"><b>${FR_STATUS_LABEL[frUi.orderStep] || "전체"}</b> ${FR_TODO[frUi.orderStep] || ""}</p>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>발주번호</th><th>가맹점</th><th>그룹별 수량</th><th>장수</th><th>금액</th><th>요청일</th><th>상태</th></tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="7">이 단계의 발주가 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const order = fr.orders.find((item) => item.id === frUi.orderId);
  document.getElementById("detail").innerHTML = order ? frOrderDetail(order, "hq") : `<p class="empty">발주를 고르면 상세가 나와요.</p>`;
}

function frStepper(order) {
  if (order.status === "rejected") return `<p class="ohold">${esc(frStatusText("rejected"))}${order.rejectReason ? ` · ${esc(order.rejectReason)}` : ""}</p>`;
  const index = FR_STATUS.findIndex(([id]) => id === order.status);
  return `<ol class="ostepper">${FR_STATUS.map(([id], i) => `<li class="${i < index ? "past" : i === index ? "now" : ""}"><i></i><span>${esc(frStatusText(id))}</span></li>`).join("")}</ol>`;
}

function frGroupCards(groupId) {
  const artistId = frGroup(groupId)?.appArtistId;
  if (!artistId || typeof allCards !== "function") return [];
  return allCards().filter((entry) => entry.item.artistId === artistId).map((entry) => ({
    key: entry.key,
    label: entry.card.code || entry.card.no || entry.key,
    member: entry.card.member || "",
    rarity: entry.card.rarity || "NORMAL",
    album: entry.item.album || "",
  }));
}

function frOrderDetail(order, view) {
  const store = frStore(order.franchiseId);
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "";
  const hq = view === "hq";
  const lineRows = order.lines.map((line) => {
    const receipt = order.receipt?.[line.artistId];
    const shipped = ["shipped", "done"].includes(order.status) ? frShipQtyOf(order, line.artistId) : "";
    const got = order.status === "done" ? frGotOf(order, line.artistId) : "";
    return `<tr><td>${esc(frGroupName(line.artistId))}</td><td class="num">${line.qty}</td><td class="num">${frNum(line.unitPrice || frPrice(line.artistId))}</td><td class="num">${receipt ? `${receipt.got}${receipt.defect ? ` <small class="dim">불량 ${receipt.defect}</small>` : ""}` : "—"}</td><td class="num">${shipped === "" ? "—" : shipped}</td><td class="num ${got !== "" && got !== shipped ? "fr-low" : ""}">${got === "" ? "—" : got}</td></tr>`;
  }).join("");
  let action = "";
  if (!hq) return frMyOrderDetail(order);
  if (hq) action = frHqAction(order);
  else if (order.status === "shipped") {
    action = `<div class="oaction"><p>카드가 도착했으면 입고 처리해요. 보낸 수량만큼 매장 재고가 늘어나요.</p><button class="save wide" type="button" data-fr="store-receive">입고 처리 (${frShipQty(order)}장)</button></div>`;
  } else {
    const storeTodo = { requested: "본사가 확인하고 있어요.", confirmed: "본사가 공급사에 주문하고 있어요.", supplier: "카드를 준비하고 있어요.", received: "본사가 검수를 마치고 보낼 준비를 하고 있어요.", done: "입고가 끝났어요.", rejected: "본사가 반려했어요." };
    action = `<div class="oaction done"><p>${storeTodo[order.status] || ""}</p></div>`;
  }
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(order.id)}</h3>${frBadge(order.status)}</div>
      ${frStepper(order)}
      <dl>
        ${hq ? row("가맹점", esc(store?.name || "")) : ""}
        ${row("요청일", esc(order.requestedOn))}
        ${row("금액", order.total ? frKrw(order.total) : `${frKrw(frLinesTotal(order))} <small class="dim">예상 · 확인 때 확정</small>`)}
        ${hq ? row("공급사 주문", order.supplierOn ? `${esc(order.supplierOn)}${order.supplierMemo ? ` · ${esc(order.supplierMemo)}` : ""}` : "") : ""}
        ${row("송장", order.tracking ? `${esc(order.carrier)} <span class="mono">${esc(order.tracking)}</span>` : "")}
        ${row("출고일", esc(order.shippedOn || ""))}
        ${hq ? row("배송비", order.shipCost ? `${frKrw(order.shipCost)} <small class="dim">본사 부담</small>` : "") : ""}
        ${row("입고일", esc(order.doneOn || ""))}
      </dl>
      <h4>그룹별 수량 <small>${frQty(order)}장</small></h4>
      <table class="fr-lines">
        <thead><tr><th>그룹</th><th>주문</th><th>단가</th><th>본사 입고</th><th>보냄</th><th>매장 받음</th></tr></thead>
        <tbody>${lineRows}</tbody>
      </table>
      ${frReceiveDiff(order) ? `<div class="oaction"><p class="fr-warn"><b>입고 차이 ${frReceiveDiff(order)}장.</b> 매장이 받은 장수가 보낸 장수와 달라요. 매장 재고는 매장이 받은 장수로 늘었어요. 청구 금액은 보낸 장수 기준이라 분실·오출고를 확인한 뒤 필요하면 조정해요.</p>${order.diffChecked ? `<p class="dim">${esc(order.diffChecked)} 확인함</p>` : `<button class="text-btn" type="button" data-fr="diff-checked">확인함으로 표시</button>`}</div>` : ""}
      ${!hq ? `<p class="hint">카드 디자인과 등급은 본사가 정해서 보내요.</p>` : ""}
      <h4>다음 할 일 <small>${FR_STATUS_LABEL[order.status]}</small></h4>
      ${action}
    </section>`;
}

function frHqAction(order) {
  if (order.status === "requested") {
    const inputs = order.lines.map((line) => `<label>${esc(frGroupName(line.artistId))}<input type="number" min="0" data-fr-line-qty="${esc(line.artistId)}" value="${line.qty}" /></label>`).join("");
    return `
      <div class="oaction">
        <p>수량을 고칠 수 있어요. 확인하면 지금 그룹별 단가로 금액이 정해져요.</p>
        <div class="fr-form">${inputs}</div>
        <button class="save wide" type="button" data-fr="confirm">발주 확인</button>
        <label>반려 사유<input id="fr-reject-reason" placeholder="예: 공급 불가 그룹" /></label>
        <button class="text-btn" type="button" data-fr="reject">반려</button>
      </div>`;
  }
  if (order.status === "confirmed") {
    return `
      <div class="oaction">
        <p>포카아이에 전화로 주문한 뒤 눌러요. 시스템 연동은 없어요.</p>
        <label>메모<input id="fr-supplier-memo" placeholder="담당자, 도착 예정일" value="${esc(order.supplierMemo || "")}" /></label>
        <button class="save wide" type="button" data-fr="supplier">공급사 주문 완료</button>
      </div>`;
  }
  if (order.status === "supplier") {
    const inputs = order.lines.map((line) => {
      const receipt = order.receipt?.[line.artistId] || { got: line.qty, defect: 0 };
      return `<div class="fr-receipt"><span>${esc(frGroupName(line.artistId))} <small class="dim">주문 ${line.qty}</small></span><label>받음<input type="number" min="0" data-fr-got="${esc(line.artistId)}" value="${receipt.got}" /></label><label>불량<input type="number" min="0" data-fr-defect="${esc(line.artistId)}" value="${receipt.defect}" /></label></div>`;
    }).join("");
    return `
      <div class="oaction">
        <p>포카아이에서 받은 카드를 검수하고 그룹별 수량을 적어요. 불량은 빼고 보내요.</p>
        ${inputs}
        <button class="save wide" type="button" data-fr="receive">본사 입고 완료</button>
      </div>`;
  }
  if (order.status === "received") {
    const groups = order.lines.map((line) => {
      const target = Math.max(0, Number(order.receipt?.[line.artistId]?.got || 0) - Number(order.receipt?.[line.artistId]?.defect || 0));
      const cards = frGroupCards(line.artistId);
      const sum = cards.reduce((acc, card) => acc + Number(order.designs?.[card.key]?.qty || 0), 0);
      const list = cards.length
        ? cards.map((card) => `<tr><td class="mono">${esc(card.label)}</td><td>${esc(card.member || "—")}</td><td>${esc((RARITY_LABEL[card.rarity] || card.rarity).split(" ")[0])}</td><td><input type="number" min="0" data-fr-design="${esc(card.key)}" data-group="${esc(line.artistId)}" value="${order.designs?.[card.key]?.qty || ""}" placeholder="0" /></td></tr>`).join("")
        : "";
      if (!cards.length) {
        return `<div class="fr-design"><div class="fr-design-head"><strong>${esc(frGroupName(line.artistId))}</strong><span class="fr-sum ok">${target}장</span></div><p class="hint">앱 카드관리와 연결되지 않은 그룹이라 장수만 기록해요. 발주 설정에서 앱 가수를 연결하면 보낼 카드를 고를 수 있어요.</p></div>`;
      }
      return `
        <div class="fr-design">
          <div class="fr-design-head"><strong>${esc(frGroupName(line.artistId))}</strong><span class="fr-sum ${sum === target ? "ok" : "bad"}" data-fr-sum="${esc(line.artistId)}" data-target="${target}">${sum} / ${target}장</span><button class="text-btn" type="button" data-fr="autofill" data-group="${esc(line.artistId)}">고르게 채우기</button></div>
          <div class="fr-design-list"><table><thead><tr><th>관리번호</th><th>멤버</th><th>등급</th><th>장수</th></tr></thead><tbody>${list}</tbody></table></div>
        </div>`;
    }).join("");
    return `
      <div class="oaction">
        <p>그룹마다 보낼 카드를 정해요. 합계가 검수 후 수량과 같아야 출고할 수 있어요. 가맹점에는 그룹별 장수만 보여요.</p>
        ${groups}
        <div class="oship-fields">
          <label>배송회사<select id="fr-carrier">${CARRIERS_OVERSEAS.map((name) => `<option ${name === order.carrier ? "selected" : ""}>${name}</option>`).join("")}</select></label>
          <label>송장번호<input id="fr-tracking" value="${esc(order.tracking || "")}" placeholder="송장번호" /></label>
          <label>배송비 (본사 부담, 원)<input id="fr-shipcost" type="number" min="0" value="${esc(order.shipCost || "")}" /></label>
        </div>
        <button class="save wide" type="button" data-fr="ship" ${frDesignsReady(order) ? "" : "disabled"}>출고</button>
      </div>`;
  }
  if (order.status === "shipped") return `<div class="oaction done"><p>가맹점 입고 처리를 기다려요.</p></div>`;
  if (order.status === "done") return `<div class="oaction done"><p>끝난 발주예요.</p></div>`;
  return `<div class="oaction done"><p>반려한 발주예요.</p></div>`;
}

function frDesignsReady(order) {
  return order.lines.every((line) => {
    if (!frGroupCards(line.artistId).length) return true; // 앱 카드와 연결이 없으면 장수만 기록한다
    const target = Math.max(0, Number(order.receipt?.[line.artistId]?.got || 0) - Number(order.receipt?.[line.artistId]?.defect || 0));
    const sum = Object.values(order.designs || {}).filter((item) => item.group === line.artistId).reduce((acc, item) => acc + Number(item.qty || 0), 0);
    return sum === target;
  });
}

function frRenderSettle(seg) {
  const month = frUi.settleMonth;
  const rows = fr.franchises.map((store) => {
    const list = fr.orders.filter((order) => order.franchiseId === store.id && ["shipped", "done"].includes(order.status) && (order.shippedOn || "").startsWith(month));
    const qty = list.reduce((sum, order) => sum + frShipQty(order), 0);
    const amount = list.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const cost = list.reduce((sum, order) => sum + Number(order.shipCost || 0), 0);
    const key = `${store.id}:${month}`;
    return { store, list, qty, amount, cost, key, paid: fr.settlements[key] === "paid" };
  });
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  document.getElementById("main").innerHTML = `
    <div class="form-head ohead">${seg}
      <div class="actions"><button class="text-btn" type="button" data-fr="settle-excel">정산 엑셀</button></div>
    </div>
    <div class="ofilters"><label>정산 월<input type="month" data-fr-settle-month value="${esc(month)}" /></label></div>
    <p class="otodo"><b>월 정산</b> 그 달에 출고한 발주 금액을 가맹점에 청구해요. 본사→매장 배송비는 본사 부담이라 청구하지 않고 참고로만 보여요.</p>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>가맹점</th><th>출고 건수</th><th>출고 장수</th><th>청구 금액</th><th>배송비(본사 부담)</th><th>정산</th></tr></thead>
        <tbody>${rows.map((row) => `<tr><td class="id">${esc(row.store.name)}</td><td class="num">${row.list.length}건</td><td class="num">${row.qty}장</td><td class="num"><b>${frKrw(row.amount)}</b></td><td class="num dim">${frKrw(row.cost)}</td><td><button class="text-btn fr-paid${row.paid ? " on" : ""}" type="button" data-fr="toggle-paid" data-key="${esc(row.key)}">${row.paid ? "정산 완료" : "미정산"}</button></td></tr>`).join("")}</tbody>
        <tfoot><tr><td>합계</td><td></td><td></td><td class="num"><b>${frKrw(total)}</b></td><td></td><td></td></tr></tfoot>
      </table>
    </div>`;
  document.getElementById("detail").innerHTML = "";
}

/* ---------- 본사: 매장 재고 ---------- */

function frStockGrid(stores, clickable) {
  const groups = [...new Set(stores.flatMap((store) => store.groups))];
  const countLabel = { todo: "아직", wait: "확인 대기", done: "반영" };
  const head = `<tr><th>${ft("g_store")}</th><th>${ft("g_groups")}</th>${groups.map((id) => `<th>${esc(frGroupName(id))}</th>`).join("")}<th>${ft("g_total")}</th><th>${ft("g_updated")}</th>${clickable ? "<th>이번 달 실사</th>" : ""}</tr>`;
  const body = stores.map((store) => `
    <tr class="${clickable && store.id === frUi.stockStore ? "on" : ""}" ${clickable ? `data-fr-pick-stock="${esc(store.id)}"` : ""}>
      <td class="id">${esc(store.name)}</td>
      <td class="num">${store.groups.length}</td>
      ${groups.map((id) => store.groups.includes(id) ? frStockCell(store.id, id) : `<td class="dim">—</td>`).join("")}
      <td class="num"><b>${frStockTotal(store.id)}</b></td>
      <td>${esc(fr.stockUpdated?.[store.id] || "—")}</td>
      ${clickable ? `<td><span class="obadge ${{ todo: "", wait: "new", done: "done" }[frCountState(store.id)]}">${countLabel[frCountState(store.id)]}</span></td>` : ""}
    </tr>`).join("");
  return `<div class="table-wrap"><table class="order-table fr-table fr-grid"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

function frMovesTable(storeId, limit = 30) {
  const list = fr.moves.filter((move) => move.storeId === storeId).slice(0, limit);
  if (!list.length) return `<p class="hint">${ft("m_none")}</p>`;
  const reason = (text) => (frIsStore() && FR_REASON_KEY[text] ? ft(FR_REASON_KEY[text]) : text);
  return `<table class="fr-lines fr-moves"><thead><tr><th>${ft("m_at")}</th><th>${ft("m_group")}</th><th>${ft("m_change")}</th><th>${ft("m_reason")}</th></tr></thead><tbody>${list.map((move) => `<tr><td>${esc(move.at.slice(5))}</td><td>${esc(frGroupName(move.groupId))}</td><td class="num ${move.delta < 0 ? "dim" : ""}">${move.delta > 0 ? "+" : ""}${move.delta} → ${move.after}</td><td>${esc(reason(move.reason))}${move.memo ? ` <small class="dim">${esc(move.memo)}</small>` : ""}</td></tr>`).join("")}</tbody></table>`;
}

function frRenderStock() {
  if (!frUi.stockStore || !frStore(frUi.stockStore)) frUi.stockStore = fr.franchises[0]?.id || "";
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">매장 재고는 기기에 넣는 카드로, 앱 재고와 별개예요. 기기가 그룹별이라 그룹별 장수로 세요. <span class="fr-low-key">${FR_LOW}장 미만</span>은 빨간색, 0장은 품절로 보여요. 매장이 월 실사를 보내면 확인하고 반영해요.</p>
      <div class="actions"><button class="text-btn" type="button" data-fr="stock-excel">재고 엑셀</button></div>
    </div>
    ${frStockGrid(fr.franchises, true)}`;
  const store = frStore(frUi.stockStore);
  document.getElementById("detail").innerHTML = store ? `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(store.name)}</h3><span class="badge">총 ${frStockTotal(store.id)}장</span></div>
      ${frCountReview(store)}
      <h4>재고 수정 <small>본사 관리자만</small></h4>
      <div class="oaction">
        <p>보통은 발주 입고와 매출 입력으로 자동으로 바뀌어요. 본사 배송 사정이나 실사 차이가 있을 때만 고쳐요.</p>
        <div class="fr-form">
          <label>그룹<select id="fr-adj-group">${store.groups.map((id) => `<option value="${esc(id)}">${esc(frGroupName(id))} (${frStockOf(store.id, id)})</option>`).join("")}</select></label>
          <label>구분<select id="fr-adj-kind"><option value="in">입고 (+)</option><option value="sale">판매 (−)</option><option value="fix">실사 조정 (±)</option></select></label>
          <label>수량<input id="fr-adj-qty" type="number" placeholder="조정은 -5처럼" /></label>
          <label>메모<input id="fr-adj-memo" placeholder="사유" /></label>
        </div>
        <button class="save wide" type="button" data-fr="adjust">반영</button>
      </div>
      <h4>히스토리</h4>
      ${frMovesTable(store.id)}
    </section>` : "";
}

function frCountTable(store, count) {
  return `<table class="fr-lines"><thead><tr><th>${ft("o_group")}</th><th>${ft("c_system")}</th><th>${ft("c_actual")}</th><th>${ft("c_diff")}</th></tr></thead><tbody>${store.groups.filter((id) => count.lines[id]).map((id) => { const line = count.lines[id]; const diff = line.actual - line.system; return `<tr><td>${esc(frGroupName(id))}</td><td class="num">${line.system}</td><td class="num">${line.actual}</td><td class="num ${diff ? "fr-low" : "dim"}">${diff > 0 ? "+" : ""}${diff}</td></tr>`; }).join("")}</tbody></table>`;
}
function frCountReview(store) {
  const month = frMonth();
  const count = frCountOf(store.id, month);
  if (!count) return `<h4>${month} 실사 <small>아직 안 보냄</small></h4><p class="hint">매장이 월 실사를 보내면 여기서 확인하고 반영해요.</p>`;
  return `<h4>${month} 실사 <small>${count.appliedAt ? `${esc(count.appliedAt)} 반영함` : `${esc(count.at)} 받음`}</small></h4>
    ${frCountTable(store, count)}
    ${count.appliedAt ? "" : `<div class="oaction"><p>반영하면 차이만큼 매장 재고가 고쳐지고 히스토리에 '월 실사 반영'으로 남아요. 실사 뒤에 들어온 판매·입고는 그대로 유지돼요.</p><button class="save wide" type="button" data-fr="apply-count">실사 반영</button></div>`}`;
}

/* ---------- 본사: 기기 매출 ---------- */

function frSalesTotals(entry) {
  return Object.values(entry?.lines || {}).reduce((acc, line) => ({ qty: acc.qty + Number(line.qty || 0), amount: acc.amount + Number(line.amount || 0) }), { qty: 0, amount: 0 });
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
  const rows = frMonthDays(frUi.salesMonth).flatMap((date) => stores.map((store) => ({ date, store, entry: fr.sales?.[store.id]?.[date], key: `${store.id}:${date}` })));
  const done = rows.filter((row) => row.entry);
  const sum = done.reduce((acc, row) => { const t = frSalesTotals(row.entry); return { qty: acc.qty + t.qty, amount: acc.amount + t.amount }; }, { qty: 0, amount: 0 });
  const missing = rows.filter((row) => !row.entry && row.date < frDay()).length;
  if (!rows.some((row) => row.key === frUi.salesKey)) frUi.salesKey = done[0]?.key || "";
  const body = rows.map((row) => {
    const t = frSalesTotals(row.entry);
    const today = row.date === frDay();
    return `<tr class="${row.key === frUi.salesKey ? "on" : ""}${!row.entry && !today ? " is-exc" : ""}" data-fr-pick-sales="${esc(row.key)}">
      <td>${esc(row.date.slice(5))}</td><td>${esc(row.store.name)}</td>
      <td class="num">${row.entry ? `${t.qty}장` : "—"}</td>
      <td class="num">${row.entry ? frVnd(t.amount) : "—"}</td>
      <td class="num dim">${row.entry ? `≈ ${frKrw(t.amount / fr.vndPerKrw)}` : ""}</td>
      <td>${row.entry ? esc(row.entry.at.slice(5)) : today ? `<span class="obadge">오늘</span>` : `<span class="obadge warn">미입력</span>`}</td>
    </tr>`;
  }).join("");
  document.getElementById("main").innerHTML = `
    <div class="form-head">
      <p class="hint">가맹점이 매일 기기 매출을 그룹별 수량과 VND로 입력해요. 원화는 참고 환율(1원 = ${fr.vndPerKrw} ₫)로 바꾼 값이에요.</p>
      <div class="actions"><button class="text-btn" type="button" data-fr="sales-excel">매출 엑셀</button></div>
    </div>
    <div class="ofilters">
      <label>월<input type="month" data-fr-sales-month value="${esc(frUi.salesMonth)}" /></label>
      <label>가맹점<select data-fr-sales-store><option value="">전체</option>${fr.franchises.map((store) => `<option value="${esc(store.id)}" ${store.id === frUi.salesStore ? "selected" : ""}>${esc(store.name)}</option>`).join("")}</select></label>
    </div>
    <div class="stats">
      <div class="stat"><span>판매 수량</span><b>${frNum(sum.qty)}장</b></div>
      <div class="stat"><span>매출 (VND)</span><b class="fr-small">${frVnd(sum.amount)}</b></div>
      <div class="stat"><span>미입력</span><b class="${missing ? "fr-bad" : ""}">${missing}일</b></div>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table">
        <thead><tr><th>날짜</th><th>가맹점</th><th>수량</th><th>매출</th><th>원화 참고</th><th>입력</th></tr></thead>
        <tbody>${body || `<tr><td class="empty" colspan="6">기록이 없어요.</td></tr>`}</tbody>
      </table>
    </div>`;
  const pick = rows.find((row) => row.key === frUi.salesKey);
  document.getElementById("detail").innerHTML = pick ? `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(pick.store.name)}</h3><span class="badge">${esc(pick.date)}</span></div>
      ${pick.entry ? `
        <table class="fr-lines"><thead><tr><th>그룹</th><th>수량</th><th>매출</th></tr></thead>
        <tbody>${Object.entries(pick.entry.lines).map(([id, line]) => `<tr><td>${esc(frGroupName(id))}</td><td class="num">${line.qty}</td><td class="num">${frVnd(line.amount)}</td></tr>`).join("")}</tbody></table>
        <p class="hint">입력 ${esc(pick.entry.at)}</p>` : `<p class="ohold">이 날 매출이 입력되지 않았어요.</p>`}
    </section>` : `<p class="empty">날짜를 고르면 그룹별 매출이 나와요.</p>`;
}

/* ---------- 본사: 발주 설정 (가맹 전용 발주 그룹) ---------- */

function frRenderSupply() {
  const artists = (typeof categories !== "undefined" ? categories : []).filter((item) => item.id !== "holding");
  const rows = (fr.groups || []).map((group) => {
    const stores = fr.franchises.filter((store) => store.groups.includes(group.id)).map((store) => store.name);
    const used = stores.length || fr.orders.some((order) => order.lines.some((line) => line.artistId === group.id));
    return `<tr>
      <td><label class="fr-face-pick" aria-label="사진 바꾸기">${frFace(group.id)}<input type="file" accept="image/*" data-fr-group-image="${esc(group.id)}" /></label></td>
      <td><input data-fr-group-field="ko" data-id="${esc(group.id)}" value="${esc(group.ko || "")}" placeholder="한국어" /></td>
      <td><input data-fr-group-field="en" data-id="${esc(group.id)}" value="${esc(group.en || "")}" placeholder="English" /></td>
      <td><input type="number" min="0" data-fr-group-field="unitPrice" data-id="${esc(group.id)}" value="${esc(group.unitPrice || "")}" placeholder="원" /></td>
      <td><label class="check"><input type="checkbox" data-fr-supply="${esc(group.id)}" ${group.orderable ? "checked" : ""} />${group.orderable ? "가능" : "불가"}</label></td>
      <td><input type="date" data-fr-supply-date="${esc(group.id)}" value="${esc(group.checkedOn || "")}" /></td>
      <td><select data-fr-group-field="appArtistId" data-id="${esc(group.id)}"><option value="">연결 안 함</option>${artists.map((artist) => `<option value="${esc(artist.id)}" ${artist.id === group.appArtistId ? "selected" : ""}>${esc(artist.profileName || artist.nameKo || artist.name)}</option>`).join("")}</select></td>
      <td class="dim">${esc(stores.join(", ") || "—")}</td>
      <td>${used ? `<span class="dim">사용 중</span>` : `<button class="text-btn" type="button" data-fr="remove-group" data-id="${esc(group.id)}">빼기</button>`}</td>
    </tr>`;
  }).join("");
  document.getElementById("main").innerHTML = `
    <section class="policy-block">
      <h3>발주 그룹</h3>
      <p class="hint">가맹점 발주·재고·매출에 쓰는 그룹 목록이에요. 앱 '가수' 등록과 따로 관리해요. 포카아이가 알려 준 공급 가능 여부를 켜고 끄면, 가맹점 발주하기에는 켜진 그룹 중 그 매장이 취급하는 그룹만 나와요.</p>
      <p class="hint">앱 가수 연결은 선택이에요. 연결하면 본사가 출고할 때 앱 카드관리의 카드로 보낼 카드를 기록할 수 있고, 없으면 장수만 기록해요. 가맹점 화면에는 영문명이, 한국어를 고른 가맹점에는 한국어명이 보여요.</p>
      <div class="table-wrap">
        <table class="zone-table fr-groups"><thead><tr><th>사진</th><th>그룹명 KO</th><th>그룹명 EN</th><th>1장 단가 (원)</th><th>포카아이 공급</th><th>확인일</th><th>앱 가수 연결</th><th>취급 매장</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      <button class="text-btn" type="button" data-fr="add-group">그룹 추가</button>
    </section>
    <section class="policy-block">
      <h3>기본값</h3>
      <p class="hint">단가는 위 표에서 그룹마다 정해요. 발주를 확인할 때 그 단가를 발주에 저장해서, 나중에 바꿔도 지난 발주는 그대로예요. 통화는 KRW로 제안했어요(확정 전).</p>
      <div class="grid fields">
        <label>새 그룹 기본 단가 (원)<input type="number" min="0" data-fr-setting="unitPrice" value="${esc(fr.unitPrice)}" /><span class="field-help">그룹을 추가할 때 처음 들어가는 값이에요.</span></label>
        <label>참고 환율 (1원 = ₫)<input type="number" min="0" step="any" data-fr-setting="vndPerKrw" value="${esc(fr.vndPerKrw)}" /><span class="field-help">기기 매출(VND)을 원화로 바꿔 보여 줄 때만 써요.</span></label>
      </div>
    </section>`;
}

/* ---------- 가맹점 화면 (가맹점 언어로) ---------- */

function frMyOrders() { return fr.orders.filter((order) => order.franchiseId === frRole); }

function frRenderMyDash() {
  const store = frMe();
  if (!store) return;
  const active = frMyOrders().filter((order) => !["done", "rejected"].includes(order.status));
  const shipping = frMyOrders().filter((order) => order.status === "shipped");
  const low = store.groups.filter((id) => frStockOf(store.id, id) > 0 && frStockOf(store.id, id) < FR_LOW);
  const soldOut = store.groups.filter((id) => frStockOf(store.id, id) <= 0);
  const countState = frCountState(store.id);
  const todayDone = Boolean(fr.sales?.[store.id]?.[frDay()]);
  const yesterdayDone = Boolean(fr.sales?.[store.id]?.[frDay(-1)]);
  document.getElementById("main").innerHTML = `
    ${soldOut.length ? `<p class="ohold">${esc(ft("d_soldout"))}: ${soldOut.map((id) => esc(frGroupName(id))).join(", ")} <button class="text-btn" type="button" data-menu="my-order">${ft("d_order")}</button></p>` : ""}
    ${countState === "todo" && Number(frDay().slice(8)) >= 25 ? `<p class="ohold">${esc(ft("d_count_alert", { month: frMonth() }))} <button class="text-btn" type="button" data-menu="my-stock">${ft("d_count_go")}</button></p>` : ""}
    ${!yesterdayDone ? `<p class="ohold">${esc(ft("d_missing", { date: frDay(-1) }))} <button class="text-btn" type="button" data-menu="my-sales" data-fr-sales-day="${frDay(-1)}">${ft("d_enter_y")}</button></p>` : ""}
    <div class="stats">
      <div class="stat"><span>${ft("d_total")}</span><b>${esc(ft("n", { n: frNum(frStockTotal(store.id)) }))}</b></div>
      <button type="button" class="stat is-link" data-menu="my-stock"><span>${esc(ft("d_low", { n: FR_LOW }))}</span><b class="${low.length ? "fr-bad" : ""}">${esc(ft("groups", { n: low.length }))}</b></button>
      <button type="button" class="stat is-link" data-menu="my-ship"><span>${ft("d_active")}</span><b>${esc(ft("count", { n: active.length }))}</b></button>
      <button type="button" class="stat is-link" data-menu="my-ship"><span>${ft("d_shipping")}</span><b>${esc(ft("count", { n: shipping.length }))}</b></button>
      <button type="button" class="stat is-link" data-menu="my-sales" data-fr-sales-day="${frDay()}"><span>${ft("d_today")}</span><b class="${todayDone ? "" : "fr-small"}">${ft(todayDone ? "d_done" : "d_notyet")}</b></button>
      <button type="button" class="stat is-link" data-menu="my-stock"><span>${ft("d_soldout")}</span><b class="${soldOut.length ? "fr-bad" : ""}">${esc(ft("groups", { n: soldOut.length }))}</b></button>
      <button type="button" class="stat is-link" data-menu="my-stock"><span>${ft("d_count")}</span><b class="fr-small ${countState === "todo" ? "fr-bad" : ""}">${ft(`d_count_${countState}`)}</b></button>
      <button type="button" class="stat is-link" data-menu="my-order"><span>${ft("d_order")}</span><b class="fr-small">${ft("d_order_sub")}</b></button>
    </div>
    <section class="policy-block">
      <h3>${ft("d_by_group")}</h3>
      ${frStockGrid([store], false)}
    </section>`;
}

function frDraftTotals() {
  const store = frMe();
  return store.groups.filter((id) => frOrderable(id)).reduce((acc, id) => {
    const qty = Number(frUi.draftOrder[id] || 0);
    return { qty: acc.qty + qty, amount: acc.amount + qty * frPrice(id) };
  }, { qty: 0, amount: 0 });
}
function frPaintDraftTotal() {
  const total = frDraftTotals();
  document.querySelector("[data-fr-total-qty]").textContent = total.qty;
  document.querySelector("[data-fr-total-amount]").textContent = frKrw(total.amount);
  document.querySelector("[data-fr='place']").disabled = !total.qty;
}

function frRenderMyOrder() {
  const store = frMe();
  if (!store) return;
  const groups = store.groups.filter((id) => frOrderable(id));
  const off = store.groups.filter((id) => !frOrderable(id));
  const total = frDraftTotals();
  const card = (id) => {
    const qty = Number(frUi.draftOrder[id] || 0);
    const low = frStockOf(store.id, id) < FR_LOW;
    return `
      <div class="fr-pick${qty ? " on" : ""}">
        ${frFace(id, "fr-pick-photo")}
        <div class="fr-pick-body">
          <strong>${esc(frGroupName(id))}</strong>
          <span class="fr-pick-price">${esc(ft("o_per", { price: frKrw(frPrice(id)) }))}</span>
          <span class="${low ? "fr-low" : "dim"}">${esc(ft("o_have_n", { n: frStockOf(store.id, id) }))}${frStockOf(store.id, id) <= 0 ? ` · ${ft("soldout")}` : low ? ` · ${ft("o_low")}` : ""}</span>
          <div class="fr-stepper">
            <button class="text-btn" type="button" data-fr="qty" data-group="${esc(id)}" data-delta="-10" aria-label="-10">−10</button>
            <input type="number" min="0" step="1" data-fr-req="${esc(id)}" value="${qty || ""}" placeholder="0" aria-label="${esc(frGroupName(id))}" />
            <button class="text-btn" type="button" data-fr="qty" data-group="${esc(id)}" data-delta="10" aria-label="+10">+10</button>
          </div>
        </div>
      </div>`;
  };
  document.getElementById("main").innerHTML = `
    <p class="hint">${ft("o_hint")}</p>
    <div class="fr-pick-grid">${groups.map(card).join("") || `<p class="empty">${ft("o_none")}</p>`}</div>
    ${off.length ? `<p class="hint">${esc(ft("o_off", { list: off.map(frGroupName).join(", ") }))}</p>` : ""}
    <div class="fr-total">
      <span>${ft("o_sum")} <b data-fr-total-qty>${total.qty}</b> · ${ft("o_est")} <b data-fr-total-amount>${frKrw(total.amount)}</b> <small class="dim">${ft("o_price_note")}</small></span>
      <button class="save" type="button" data-fr="place" ${total.qty ? "" : "disabled"}>${ft("o_place")}</button>
    </div>
    <section class="policy-block">
      <h3>${ft("o_recent")}</h3>
      <table class="order-table fr-table"><thead><tr><th>${ft("o_no")}</th><th>${ft("o_lines")}</th><th>${ft("s_amount")}</th><th>${ft("o_date")}</th><th>${ft("o_status")}</th></tr></thead>
      <tbody>${frMyOrders().slice().reverse().slice(0, 5).map((order) => `<tr data-fr-open-my="${esc(order.id)}"><td class="id">${esc(order.id)}</td>${frLinesCell(order)}<td class="num">${frKrw(order.total || frLinesTotal(order))}</td><td>${esc(order.requestedOn)}</td><td>${frBadge(order.status)}</td></tr>`).join("") || `<tr><td class="empty" colspan="5">${ft("o_empty")}</td></tr>`}</tbody></table>
    </section>`;
}

function frMyOrderDetail(order) {
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "";
  const lineRows = order.lines.map((line) => {
    const sent = ["shipped", "done"].includes(order.status) ? frShipQtyOf(order, line.artistId) : "—";
    const got = order.status === "shipped"
      ? `<input type="number" min="0" class="fr-got" data-fr-store-got="${esc(line.artistId)}" value="${sent}" />`
      : order.status === "done" ? `<span class="${frGotOf(order, line.artistId) !== sent ? "fr-low" : ""}">${frGotOf(order, line.artistId)}</span>` : "—";
    return `<tr><td>${esc(frGroupName(line.artistId))}</td><td class="num">${line.qty}</td><td class="num">${frNum(line.unitPrice || frPrice(line.artistId))}</td><td class="num">${sent}</td><td class="num">${got}</td></tr>`;
  }).join("");
  const action = order.status === "shipped"
    ? `<div class="oaction"><p>${ft("s_receive_hint2")}</p><button class="save wide" type="button" data-fr="store-receive">${esc(ft("s_receive_btn"))}</button></div>`
    : `<div class="oaction done"><p>${ft(`s_todo_${order.status}`)}</p></div>`;
  return `
    <section class="fr-detail">
      <div class="odetail-head"><h3>${esc(order.id)}</h3>${frBadge(order.status)}</div>
      ${frStepper(order)}
      <dl>
        ${row(ft("o_date"), esc(order.requestedOn))}
        ${row(ft("s_amount"), order.total ? frKrw(order.total) : `${frKrw(frLinesTotal(order))} <small class="dim">${ft("s_price_tbd")}</small>`)}
        ${row(ft("s_track"), order.tracking ? `${esc(order.carrier)} <span class="mono">${esc(order.tracking)}</span>` : "")}
        ${row(ft("s_shipped_on"), esc(order.shippedOn || ""))}
        ${row(ft("s_done_on"), esc(order.doneOn || ""))}
      </dl>
      <h4>${ft("o_lines")} <small>${esc(ft("n", { n: frQty(order) }))}</small></h4>
      <table class="fr-lines">
        <thead><tr><th>${ft("o_group")}</th><th>${ft("s_ordered")}</th><th>${ft("s_price")}</th><th>${ft("s_sent")}</th><th>${ft("s_got")}</th></tr></thead>
        <tbody>${lineRows}</tbody>
      </table>
      ${frReceiveDiff(order) ? `<p class="hint fr-warn">${esc(ft("s_diff", { n: frReceiveDiff(order) }))}</p>` : ""}
      <p class="hint">${ft("s_design_note")}</p>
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
    ${frStockGrid([store], false)}
    ${frMyCountBlock(store)}
    <section class="policy-block">
      <h3>${ft("k_history")}</h3>
      ${frMovesTable(store.id, 50)}
    </section>`;
}

function frMyCountBlock(store) {
  const month = frMonth();
  const count = frCountOf(store.id, month);
  const head = `<h3>${esc(ft("c_title", { month }))}</h3><p class="hint">${ft("c_hint")}</p>`;
  if (count?.appliedAt) return `<section class="policy-block">${head}<p class="hint">${esc(ft("c_applied", { at: count.appliedAt }))}</p>${frCountTable(store, count)}</section>`;
  return `<section class="policy-block">${head}
    ${count ? `<p class="hint">${esc(ft("c_sent", { at: count.at }))}</p>` : ""}
    <table class="order-table fr-table fr-order-form">
      <thead><tr><th>${ft("o_group")}</th><th>${ft("c_system")}</th><th>${ft("c_actual")}</th></tr></thead>
      <tbody>${store.groups.map((id) => `<tr><td class="id">${esc(frGroupName(id))}</td><td class="num">${frStockOf(store.id, id)}</td><td><input type="number" min="0" data-fr-count="${esc(id)}" value="${esc(count?.lines?.[id]?.actual ?? "")}" /></td></tr>`).join("")}</tbody>
    </table>
    <div class="fr-total"><span></span><button class="save" type="button" data-fr="send-count">${ft(count ? "c_resubmit" : "c_submit")}</button></div>
  </section>`;
}

function frRenderMySales() {
  const store = frMe();
  if (!store) return;
  const date = frUi.salesDate;
  const entry = fr.sales?.[store.id]?.[date];
  const recent = [];
  for (let back = 0; back < 10; back += 1) recent.push(frDay(-back));
  const state = (day, e) => (e ? esc(e.at.slice(5)) : day === frDay() ? `<span class="obadge">${ft("a_today")}</span>` : `<span class="obadge warn">${ft("a_missing")}</span>`);
  document.getElementById("main").innerHTML = `
    <p class="hint">${ft("a_hint")}</p>
    <div class="ofilters">
      <label>${ft("a_date")}<input type="date" data-fr-sales-date value="${esc(date)}" max="${frDay()}" /></label>
      <span class="hint">${entry ? esc(ft("a_entered", { at: entry.at })) : ft("a_not")}</span>
    </div>
    <div class="table-wrap">
      <table class="order-table fr-table fr-order-form">
        <thead><tr><th>${ft("o_group")}</th><th>${ft("a_qty")}</th><th>${ft("a_amount")}</th><th>${ft("a_now")}</th></tr></thead>
        <tbody>${store.groups.map((id) => `<tr><td class="id">${esc(frGroupName(id))}</td><td><input type="number" min="0" data-fr-sale-qty="${esc(id)}" value="${esc(entry?.lines?.[id]?.qty ?? "")}" placeholder="0" /></td><td><input type="number" min="0" data-fr-sale-amount="${esc(id)}" value="${esc(entry?.lines?.[id]?.amount ?? "")}" placeholder="0" /></td><td class="num ${frStockOf(store.id, id) < FR_LOW ? "fr-low" : ""}">${esc(ft("n", { n: frStockOf(store.id, id) }))}</td></tr>`).join("")}</tbody>
      </table>
    </div>
    <div class="fr-total"><span>${ft("a_blank")}</span><button class="save" type="button" data-fr="save-sales">${ft(entry ? "a_resave" : "a_save")}</button></div>
    <section class="policy-block">
      <h3>${ft("a_recent")}</h3>
      <table class="order-table fr-table"><thead><tr><th>${ft("a_date")}</th><th>${ft("a_qty_col")}</th><th>${ft("a_sales_col")}</th><th>${ft("a_input_col")}</th></tr></thead>
      <tbody>${recent.map((day) => { const e = fr.sales?.[store.id]?.[day]; const t = frSalesTotals(e); return `<tr class="${day === date ? "on" : ""}${!e && day !== frDay() ? " is-exc" : ""}" data-fr-sales-day="${day}"><td>${day}</td><td class="num">${e ? t.qty : "—"}</td><td class="num">${e ? frVnd(t.amount) : "—"}</td><td>${state(day, e)}</td></tr>`; }).join("")}</tbody></table>
    </section>`;
}

/* ---------- 이벤트 ---------- */

function frRerender() { frSave(); render(); }

document.addEventListener("click", (event) => {
  const target = event.target;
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
  if (pick("data-fr-pick-store", (id) => { frUi.storeId = id; })) return;
  if (pick("data-fr-pick-order", (id) => { frUi.orderId = id; })) return;
  if (pick("data-fr-pick-stock", (id) => { frUi.stockStore = id; })) return;
  if (pick("data-fr-pick-sales", (id) => { frUi.salesKey = id; })) return;
  if (pick("data-fr-pick-my", (id) => { frUi.myOrderId = id; })) return;
  if (pick("data-fr-open-my", (id) => { frUi.myOrderId = id; screen = "my-ship"; })) return;
  const button = target.closest("[data-fr]");
  if (!button || button.disabled) return;
  const action = button.dataset.fr;
  const order = fr.orders.find((item) => item.id === (frIsStore() ? frUi.myOrderId : frUi.orderId));

  if (roleView) { frRole = roleView.dataset.store; Data.device.set(FR_ROLE_KEY, frRole); screen = "my-dash"; render(); return; }
  if (action === "add-store") {
    const id = `store-${Date.now().toString(36)}`;
    fr.franchises.push({ id, name: "새 가맹점", loginId: `store${fr.franchises.length + 1}`, owner: "", phone: "", email: "", country: "베트남", address: "", devices: 1, groups: [], lang: "vi", status: "pending", createdOn: frDay(), lastLogin: "" });
    frUi.storeId = id;
    frUi.tempPw[id] = Math.random().toString(36).slice(2, 10);
    toast("가맹점을 추가했어요. 정보를 채우고 임시 비밀번호를 전달하세요.");
    frRerender();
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
    fr.groups.push({ id: `g-${Date.now().toString(36)}`, ko: "", en: "", unitPrice: Number(fr.unitPrice || 0), orderable: false, checkedOn: "", appArtistId: "", image: "" });
    frRerender();
    return;
  }
  if (action === "remove-group") {
    fr.groups = fr.groups.filter((group) => group.id !== button.dataset.id);
    frRerender();
    return;
  }
  if (action === "temp-pw") {
    frUi.tempPw[frUi.storeId] = Math.random().toString(36).slice(2, 10);
    frRerender();
    return;
  }
  if (action === "stores-excel") {
    frSheet("franchises.xls", [{ name: "가맹점", rows: [["가맹점명", "아이디", "이름", "연락처", "이메일", "국가", "주소", "기기", "취급 그룹", "상태", "등록일", "최종 접속"], ...fr.franchises.map((s) => [s.name, s.loginId, s.owner, s.phone, s.email, s.country, s.address, s.devices, s.groups.map(frGroupName).join(", "), s.status, s.createdOn, s.lastLogin])] }]);
    return;
  }
  if (action === "orders-excel") {
    const list = frVisibleOrders();
    frSheet("franchise-orders.xls", [
      { name: "발주", rows: [["발주번호", "가맹점", "요청일", "상태", "장수", "금액", "공급사 주문", "본사 입고", "출고일", "배송회사", "송장", "배송비(본사)", "입고일"], ...list.map((o) => [o.id, frStoreName(o.franchiseId), o.requestedOn, FR_STATUS_LABEL[o.status], frQty(o), o.total, o.supplierOn, o.receivedOn, o.shippedOn, o.carrier, o.tracking, o.shipCost, o.doneOn])] },
      { name: "그룹별", rows: [["발주번호", "가맹점", "그룹", "단가", "주문", "받음", "불량", "보냄"], ...list.flatMap((o) => o.lines.map((l) => [o.id, frStoreName(o.franchiseId), frGroupName(l.artistId), l.unitPrice, l.qty, o.receipt?.[l.artistId]?.got ?? "", o.receipt?.[l.artistId]?.defect ?? "", ["shipped", "done"].includes(o.status) ? frShipQtyOf(o, l.artistId) : ""]))] },
    ]);
    return;
  }
  if (action === "supplier-excel") {
    const list = fr.orders.filter((o) => o.status === "confirmed");
    const byGroup = {};
    list.forEach((o) => o.lines.forEach((l) => { byGroup[l.artistId] = (byGroup[l.artistId] || 0) + Number(l.qty || 0); }));
    frSheet(`pokai-order-${frDay()}.xls`, [
      { name: "포카아이 주문", rows: [["그룹", "수량"], ...Object.entries(byGroup).map(([id, qty]) => [frGroupName(id), qty]), ["합계", Object.values(byGroup).reduce((a, b) => a + b, 0)]] },
      { name: "발주별", rows: [["발주번호", "가맹점", "그룹", "수량"], ...list.flatMap((o) => o.lines.map((l) => [o.id, frStoreName(o.franchiseId), frGroupName(l.artistId), l.qty]))] },
    ]);
    return;
  }
  if (action === "settle-excel") {
    const month = frUi.settleMonth;
    frSheet(`settlement-${month}.xls`, [{ name: "월 정산", rows: [["가맹점", "발주번호", "출고일", "그룹", "보낸 장수", "단가", "금액", "배송비(본사 부담)"], ...fr.orders.filter((o) => ["shipped", "done"].includes(o.status) && (o.shippedOn || "").startsWith(month)).flatMap((o) => o.lines.map((l, i) => [frStoreName(o.franchiseId), o.id, o.shippedOn, frGroupName(l.artistId), frShipQtyOf(o, l.artistId), l.unitPrice, frShipQtyOf(o, l.artistId) * l.unitPrice, i === 0 ? o.shipCost : ""]))] }]);
    return;
  }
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
    const rows = [["날짜", "가맹점", "그룹", "수량", "매출(VND)", "입력 시각"]];
    frMonthDays(frUi.salesMonth).forEach((date) => stores.forEach((s) => {
      const e = fr.sales?.[s.id]?.[date];
      if (!e) { rows.push([date, s.name, "미입력", "", "", ""]); return; }
      Object.entries(e.lines).forEach(([id, l]) => rows.push([date, s.name, frGroupName(id), l.qty, l.amount, e.at]));
    }));
    frSheet(`device-sales-${frUi.salesMonth}.xls`, [{ name: "기기 매출", rows }]);
    return;
  }
  if (action === "toggle-paid") {
    const key = button.dataset.key;
    fr.settlements[key] = fr.settlements[key] === "paid" ? "" : "paid";
    frRerender();
    return;
  }
  if (action === "adjust") {
    const storeId = frUi.stockStore;
    const group = document.getElementById("fr-adj-group").value;
    if (!group) { toast("이 가맹점에 취급 그룹이 없어요. 가맹점 관리에서 먼저 골라요."); return; }
    const kind = document.getElementById("fr-adj-kind").value;
    let qty = Number(document.getElementById("fr-adj-qty").value || 0);
    const memo = document.getElementById("fr-adj-memo").value.trim();
    if (!qty) { toast("수량을 넣어요"); return; }
    if (kind === "in") qty = Math.abs(qty);
    if (kind === "sale") qty = -Math.abs(qty);
    if (frStockOf(storeId, group) + qty < 0) { toast("재고가 0보다 작아질 수 없어요"); return; }
    frMove(storeId, group, qty, { in: "본사 입고 수정", sale: "판매 수정", fix: "실사 조정" }[kind], memo, "본사 관리자");
    toast("재고를 고쳤어요");
    frRerender();
    return;
  }
  if (action === "send-count") {
    const store = frMe();
    const lines = {};
    for (const id of store.groups) {
      const raw = document.querySelector(`[data-fr-count="${id}"]`)?.value ?? "";
      if (raw === "" || Number(raw) < 0) { toast(ft("c_blank")); return; }
      lines[id] = { system: frStockOf(store.id, id), actual: Math.floor(Number(raw)) };
    }
    if (!fr.counts[store.id]) fr.counts[store.id] = {};
    fr.counts[store.id][frMonth()] = { at: frNow(), lines, appliedAt: "" };
    toast(ft("c_toast"));
    frRerender();
    return;
  }
  if (action === "apply-count") {
    const store = frStore(frUi.stockStore);
    const count = store && frCountOf(store.id);
    if (!count || count.appliedAt) return;
    store.groups.forEach((id) => {
      const line = count.lines[id];
      if (!line) return;
      const delta = Math.max(line.actual - line.system, -frStockOf(store.id, id));
      if (delta) frMove(store.id, id, delta, "월 실사 반영", frMonth(), "본사 관리자");
    });
    count.appliedAt = frNow();
    toast("실사를 반영했어요");
    frRerender();
    return;
  }
  if (action === "autofill" && order) {
    const group = button.dataset.group;
    const target = Math.max(0, Number(order.receipt?.[group]?.got || 0) - Number(order.receipt?.[group]?.defect || 0));
    const cards = frGroupCards(group);
    if (!cards.length) return;
    Object.keys(order.designs).forEach((key) => { if (order.designs[key].group === group) delete order.designs[key]; });
    cards.forEach((card, i) => {
      const qty = Math.floor(target / cards.length) + (i < target % cards.length ? 1 : 0);
      if (qty) order.designs[card.key] = { group, qty, label: card.label };
    });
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
    order.lines.forEach((line) => { line.unitPrice = frPrice(line.artistId); });
    order.total = frLinesTotal(order);
    order.status = "confirmed";
    order.confirmedOn = frDay();
    frUi.orderStep = "confirmed";
    toast("발주를 확인했어요. 포카아이에 주문하세요.");
  } else if (action === "reject") {
    order.status = "rejected";
    order.rejectReason = document.getElementById("fr-reject-reason")?.value.trim() || "";
    toast("반려했어요");
  } else if (action === "supplier") {
    order.status = "supplier";
    order.supplierOn = frDay();
    order.supplierMemo = document.getElementById("fr-supplier-memo")?.value.trim() || "";
    frUi.orderStep = "supplier";
  } else if (action === "receive") {
    order.lines.forEach((line) => {
      const got = Number(document.querySelector(`[data-fr-got="${line.artistId}"]`)?.value || 0);
      const defect = Number(document.querySelector(`[data-fr-defect="${line.artistId}"]`)?.value || 0);
      order.receipt[line.artistId] = { got, defect: Math.min(defect, got) };
    });
    order.status = "received";
    order.receivedOn = frDay();
    frUi.orderStep = "received";
  } else if (action === "ship") {
    const tracking = document.getElementById("fr-tracking").value.trim();
    if (!tracking) { toast("송장번호를 넣어요"); return; }
    order.carrier = document.getElementById("fr-carrier").value;
    order.tracking = tracking;
    order.shipCost = document.getElementById("fr-shipcost").value;
    order.total = frLinesTotal(order, true);
    order.status = "shipped";
    order.shippedOn = frDay();
    frUi.orderStep = "shipped";
    toast("출고했어요. 청구 금액은 보낸 장수로 다시 계산했어요.");
  } else if (action === "store-receive") {
    if (order.status !== "shipped") return;
    const got = {};
    for (const line of order.lines) {
      const raw = document.querySelector(`[data-fr-store-got="${line.artistId}"]`)?.value ?? "";
      if (raw === "" || Number(raw) < 0) { toast(ft("c_blank")); return; }
      got[line.artistId] = Math.floor(Number(raw));
    }
    order.storeGot = got;
    order.lines.forEach((line) => { if (got[line.artistId]) frMove(order.franchiseId, line.artistId, got[line.artistId], "발주 입고", order.id, frStoreName(order.franchiseId)); });
    order.status = "done";
    order.doneOn = frDay();
    const diff = frReceiveDiff(order);
    toast(diff ? ft("s_diff_toast", { n: diff }) : ft("s_received_toast"));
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
  const lines = store.groups.filter((id) => frOrderable(id) && Number(frUi.draftOrder[id] || 0) > 0).map((id) => ({ artistId: id, qty: Number(frUi.draftOrder[id]), unitPrice: frPrice(id) }));
  if (!lines.length) return;
  const id = frNextOrderId();
  fr.orders.push({ id, franchiseId: store.id, status: "requested", lines, total: 0, requestedOn: frDay(), confirmedOn: "", supplierOn: "", supplierMemo: "", receivedOn: "", receipt: {}, designs: {}, shippedOn: "", carrier: "", tracking: "", shipCost: "", doneOn: "", rejectReason: "", memo: "" });
  frUi.draftOrder = {};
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
    const amount = Number(document.querySelector(`[data-fr-sale-amount="${id}"]`)?.value || 0);
    const diff = qty - Number(before?.lines?.[id]?.qty || 0);
    if (frStockOf(store.id, id) - diff < 0) { toast(ft("a_over", { group: frGroupName(id) })); return; }
    lines[id] = { qty, amount };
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
  if (target.dataset.frDesign !== undefined) {
    const order = fr.orders.find((item) => item.id === frUi.orderId);
    if (!order) return;
    const group = target.dataset.group;
    const qty = Number(target.value || 0);
    if (qty) order.designs[target.dataset.frDesign] = { group, qty };
    else delete order.designs[target.dataset.frDesign];
    frSave();
    const badge = document.querySelector(`[data-fr-sum="${group}"]`);
    const sum = Object.values(order.designs).filter((item) => item.group === group).reduce((acc, item) => acc + Number(item.qty || 0), 0);
    badge.textContent = `${sum} / ${badge.dataset.target}장`;
    badge.classList.toggle("ok", String(sum) === badge.dataset.target);
    badge.classList.toggle("bad", String(sum) !== badge.dataset.target);
    document.querySelector("[data-fr='ship']").disabled = !frDesignsReady(order);
    return;
  }
  if (target.dataset.frStoreField !== undefined) {
    const store = frStore(frUi.storeId);
    if (!store) return;
    const key = target.dataset.frStoreField;
    store[key] = key === "devices" ? Number(target.value || 0) : target.value;
    frSave();
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (target.id === "fr-role") {
    frRole = target.value;
    Data.device.set(FR_ROLE_KEY, frRole);
    screen = frIsStore() ? "my-dash" : "dash";
    render();
    return;
  }
  if (target.dataset.frStoreField !== undefined) { frRerender(); return; }
  if (target.dataset.frStoreGroup !== undefined) {
    const store = frStore(frUi.storeId);
    const id = target.dataset.frStoreGroup;
    store.groups = target.checked ? [...new Set([...store.groups, id])] : store.groups.filter((item) => item !== id);
    frRerender();
    return;
  }
  if (target.dataset.frOrderStore !== undefined) { frUi.orderStore = target.value; frUi.orderId = ""; render(); return; }
  if (target.dataset.frSettleMonth !== undefined) { frUi.settleMonth = target.value || frDay().slice(0, 7); render(); return; }
  if (target.dataset.frSalesMonth !== undefined) { frUi.salesMonth = target.value || frDay().slice(0, 7); frUi.salesKey = ""; render(); return; }
  if (target.dataset.frSalesStore !== undefined) { frUi.salesStore = target.value; frUi.salesKey = ""; render(); return; }
  if (target.dataset.frSalesDate !== undefined) { frUi.salesDate = target.value || frDay(); render(); return; }
  if (target.dataset.frSupply !== undefined) {
    const group = frGroup(target.dataset.frSupply);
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
    frGroup(target.dataset.id)[field] = field === "unitPrice" ? Number(target.value || 0) : target.value.trim();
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
  if (target.id === "fr-lang") {
    const store = frMe();
    if (store) store.lang = target.value;
    frRerender();
    return;
  }
  if (target.dataset.frSetting !== undefined) {
    fr[target.dataset.frSetting] = Number(target.value || 0);
    frSave();
    toast("저장했어요");
  }
});
