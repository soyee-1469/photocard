// 헷갈리기 쉬운 메뉴 옆 "!" 설명(2026-12-09). 모든 메뉴가 아니라 이름이 비슷하거나 뜻이 바로 안 보이는 것만.
// 메뉴 버튼 안에 점을 넣고, 누르면 메뉴 이동 대신 설명 말풍선만 연다.
(() => {
  const HELP = {
    intake: "본사 창고에 들어온 카드를 앱 재고에 더하는 곳이에요. 스캔 도구가 만든 입고 폴더를 올려요. 가맹점 매장 재고와는 따로예요.",
    orders: "앱 손님이 뽑은 카드를 배송 요청한 주문이에요. 송장을 넣고 발송 처리해요. 가맹점 주문은 '가맹점 발주 관리'에 있어요.",
    "fr-orders": "가맹점이 본사에 카드를 주문(발주)한 건이에요. 포카 주문 → 카드 도착 → 발송처리 순서로 처리해요. 앱 손님 주문은 '앱 주문 관리'에 있어요.",
    cards: "카드 한 종씩 사진·등급·재고 장수를 적는 곳이에요. 카드는 따로 팔지 않고 '판매 상품' 안의 구성으로 들어가요.",
    bundles: "앱에서 실제로 파는 상품이에요. 가수마다 일반(랜덤)·레어(특전) 상품이 자동으로 생기고, 여기서 가격·판매·노출 순서를 정해요.",
    "draw-rule": "뽑기에서 등급별로 카드가 나올 확률을 정해요. 저장하면 앱의 모든 상품 뽑기에 바로 적용돼요.",
    "fr-stock": "가맹점 매장마다 그룹별로 남은 카드 장수예요. 본사 앱 재고와는 따로고, 틀리면 본사가 직접 고쳐요.",
    "fr-sales": "가맹점 매장 기기에서 하루에 팔린 장수예요. 가맹점이 매일 입력하고, 금액 없이 수량만 봐요.",
    "fr-supply": "가맹점이 발주할 수 있는 그룹과 1장 단가, 기기 칸 수, 마감 방식을 정해요. 들어온 발주 처리는 '가맹점 발주 관리'에서 해요.",
    "my-ship": "본사에 넣은 발주의 진행과 배송을 봐요. 카드가 도착하면 여기서 수령 처리를 눌러요.",
  };

  // 2026-12-10 리디자인: 메뉴 옆 '!'는 처리 대기 건수 자리로 바꾸고, 설명은 화면 제목 옆 'ⓘ'로 옮겼다.
  const nav = document.getElementById("admin-nav");
  const title = document.getElementById("page-title");
  const addDots = () => {
    const menu = nav.querySelector("[data-menu].on")?.dataset.menu;
    let dot = document.getElementById("title-help");
    if (!HELP[menu]) { dot?.remove(); return; }
    if (!dot) {
      dot = document.createElement("span");
      dot.id = "title-help";
      dot.className = "help-dot";
      dot.setAttribute("role", "button");
      dot.setAttribute("tabindex", "0");
      dot.setAttribute("aria-label", "이 화면 설명");
      dot.textContent = "i";
      title.after(dot);
    }
    dot.dataset.help = menu;
  };
  addDots();
  new MutationObserver(addDots).observe(nav, { attributes: true, attributeFilter: ["class"], subtree: true });
  new MutationObserver(addDots).observe(title, { childList: true, characterData: true, subtree: true });

  const tip = document.createElement("div");
  tip.className = "help-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let openFor = null;

  const close = () => { tip.hidden = true; openFor = null; };
  const open = (dot) => {
    if (openFor === dot) return close();
    openFor = dot;
    tip.textContent = dot.dataset.helpText || HELP[dot.dataset.help]; // 화면 안 항목 옆 "!"는 data-help-text로 직접 설명
    tip.hidden = false;
    const box = dot.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    tip.style.width = `${width}px`;
    tip.style.left = `${Math.max(8, Math.min(box.left - 12, window.innerWidth - width - 8)) + window.scrollX}px`;
    tip.style.top = `${box.bottom + 8 + window.scrollY}px`;
  };

  // 창 단계에서 먼저 받아 메뉴 이동(다른 클릭 처리)까지 가지 않게 막는다.
  window.addEventListener("click", (event) => {
    const dot = event.target.closest?.(".help-dot");
    if (dot) {
      event.preventDefault();
      event.stopPropagation();
      return open(dot);
    }
    if (!event.target.closest?.(".help-tip")) close();
  }, true);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") return close();
    const dot = event.target.closest?.(".help-dot");
    if (dot && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      open(dot);
    }
  }, true);
  window.addEventListener("resize", close);
  nav.addEventListener("scroll", close);
})();
