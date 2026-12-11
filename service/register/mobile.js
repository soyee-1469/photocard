// 휴대폰(760px 이하) 전용 동작(2026-12-07). 데스크톱 구조는 그대로 둔다.
// 1) 메뉴: 가로로 잘리던 메뉴 대신 "전체 메뉴" 버튼으로 펼치고, 지금 메뉴 이름은 항상 보여 준다.
// 2) 목록 → 상세: 줄을 누르면 상세만 보이고, "목록으로"를 누르면 보던 위치로 돌아온다(필터는 화면 상태라 그대로 남는다).
(() => {
  const mobile = () => window.matchMedia("(max-width: 760px)").matches;
  const nav = document.getElementById("admin-nav");
  const title = document.getElementById("page-title");
  const bar = document.createElement("button");
  bar.type = "button";
  bar.id = "nav-toggle";
  bar.className = "group nav-toggle";
  bar.setAttribute("aria-expanded", "false");
  bar.innerHTML = `<span class="nav-toggle-icon" aria-hidden="true">☰</span><span>전체 메뉴</span><b id="nav-current"></b>`;
  nav.prepend(bar);
  const current = bar.querySelector("#nav-current");
  // 목록·상세를 나눠 보여 주는 화면만(나머지 화면은 예전처럼 상세가 아래에 붙는다).
  const SPLIT = ["orders", "fr-orders", "fr-stores", "fr-stock", "fr-sales", "my-ship"];
  const syncTitle = () => {
    current.textContent = title.textContent;
    const menu = nav.querySelector("[data-menu].on")?.dataset.menu;
    document.body.classList.toggle("m-split", SPLIT.includes(menu));
    if (!SPLIT.includes(menu)) document.body.classList.remove("m-detail");
  };
  new MutationObserver(syncTitle).observe(nav, { attributes: true, attributeFilter: ["class"], subtree: true });
  new MutationObserver(syncTitle).observe(title, { childList: true, characterData: true, subtree: true });
  syncTitle();
  // 메뉴를 펼쳐도 아래 화면이 밀리지 않게(2026-12-11 사용자): 열린 메뉴는 화면 위에 덮고(fixed),
  // 메뉴가 있던 자리는 같은 높이의 빈칸으로 남겨 둔다.
  const spacer = document.createElement("div");
  spacer.className = "nav-spacer";
  const setOpen = (open) => {
    if (open && mobile()) {
      const rect = nav.getBoundingClientRect();
      spacer.style.height = `${rect.height}px`;
      nav.before(spacer);
      nav.style.top = `${Math.max(0, rect.top)}px`;
    } else {
      spacer.remove();
      nav.style.top = "";
    }
    nav.classList.toggle("nav-open", open);
    bar.setAttribute("aria-expanded", String(open));
    bar.children[1].textContent = open ? "메뉴 닫기" : "전체 메뉴";
  };

  const back = document.createElement("div");
  back.className = "m-back";
  back.innerHTML = `<button type="button" class="text-btn" id="m-back">← 목록으로</button>`;
  document.getElementById("detail").before(back);
  let listScroll = 0;
  const ROW = "[data-fr-pick-order], [data-fr-pick-my], [data-fr-pick-stock], [data-fr-pick-store], [data-fr-pick-sales], tr[data-order], [data-fr-open-my], [data-fr-open-order], [data-fr-open-stock]";

  document.addEventListener("click", (event) => {
    if (event.target.closest("#nav-toggle")) return setOpen(!nav.classList.contains("nav-open"));
    // 메뉴 바깥을 누르면 닫기만 한다(뒤 화면 버튼은 눌리지 않게).
    if (nav.classList.contains("nav-open") && !event.target.closest("#admin-nav")) { event.preventDefault(); event.stopPropagation(); return setOpen(false); }
    if (event.target.closest("#m-back")) {
      document.body.classList.remove("m-detail");
      return window.scrollTo(0, listScroll);
    }
    if (event.target.closest("#admin-nav [data-menu]")) {
      setOpen(false);
      document.body.classList.remove("m-detail");
      return;
    }
    if (!mobile() || !document.body.classList.contains("m-split")) return;
    // 체크박스·입력·버튼을 누른 건 줄 선택이 아니다.
    if (event.target.closest("input, select, textarea, label") || (event.target.closest("button") && !event.target.closest(ROW)?.matches("button"))) return;
    if (!event.target.closest(ROW)) return;
    if (!document.body.classList.contains("m-detail")) listScroll = window.scrollY;
    document.body.classList.add("m-detail");
    setTimeout(() => window.scrollTo(0, 0), 0);
  }, true); // 화면이 줄을 다시 그리기 전에 먼저 받는다(다시 그리면 누른 줄이 문서에서 떨어진다).
  // 대시보드 "지금 할 일"에서 발주로 바로 들어온 경우에도 메뉴가 바뀌므로 위에서 m-detail이 풀린다. 그 뒤 상세를 다시 켠다.
  document.addEventListener("click", (event) => {
    if (!mobile() || !event.target.closest("[data-menu][data-fr-open-order], [data-menu][data-fr-open-stock]")) return;
    document.body.classList.add("m-detail");
    listScroll = 0;
  }, true);
})();

// 3) 표 → 카드(2026-12-10 사용자: "모바일에서 난리다"). 폰에서는 표가 옆으로 넘쳐서,
//    칸 이름(머리글)을 각 칸에 붙여 두고 CSS로 한 줄 = 카드 한 장, 칸 = "이름 · 값" 줄로 바꾼다. 데스크톱은 그대로.
(() => {
  const label = (root) => {
    root.querySelectorAll("table").forEach((table) => {
      const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      if (!heads.length) return;
      table.classList.add("m-cards");
      table.querySelectorAll("tbody tr").forEach((tr) => {
        [...tr.children].forEach((td, i) => {
          if (td.colSpan > 1) { td.dataset.mWide = ""; return; }
          const name = heads[i] || "";
          if (td.dataset.mLabel !== name) td.dataset.mLabel = name;
        });
      });
    });
  };
  ["main", "detail"].forEach((id) => {
    const root = document.getElementById(id);
    if (!root) return;
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; label(root); });
    }).observe(root, { childList: true, subtree: true });
    label(root);
  });
})();
