// 저장 안 한 수정 지키기(2026-12-07).
// 저장 버튼이 있는 화면에서 값을 고친 뒤 저장하지 않고 다른 메뉴로 가려 하면 확인 창을 띄운다.
// 브라우저 기본 알림창 대신 화면 안의 창을 쓴다. 새로고침·탭 닫기는 브라우저가 묻는다.
(() => {
  const SAVE = "#save, #save-new, #save-policy, #save-rates, [data-draw-save], [data-app-display-save]";
  let dirty = false;
  const hasSave = () => Boolean(document.querySelector(`#main ${SAVE.split(", ").join(`, #main `)}, #detail ${SAVE.split(", ").join(`, #detail `)}`));
  const mark = (event) => {
    const el = event.target;
    if (!el.closest || !el.closest("#main, #detail")) return;
    if (!el.matches("input, select, textarea") || el.type === "search" || el.id === "query") return;
    if (hasSave()) dirty = true;
  };
  document.addEventListener("input", mark, true);
  document.addEventListener("change", mark, true);

  let modal = null;
  const close = () => { modal?.remove(); modal = null; };
  const ask = (onLeave) => {
    close();
    modal = document.createElement("div");
    modal.className = "guard-back";
    modal.innerHTML = `
      <div class="guard-box" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="guard-title">
        <h3 id="guard-title">저장하지 않은 수정이 있어요</h3>
        <p>이대로 나가면 방금 고친 내용이 사라져요.</p>
        <div class="guard-actions">
          <button type="button" class="text-btn" data-guard="leave">저장 안 하고 나가기</button>
          <button type="button" class="save" data-guard="stay">계속 수정하기</button>
        </div>
      </div>`;
    modal.addEventListener("click", (event) => {
      const pick = event.target.closest("[data-guard]")?.dataset.guard;
      if (pick === "leave") { close(); dirty = false; onLeave(); }
      else if (pick === "stay" || event.target === modal) close();
    });
    document.body.append(modal);
    modal.querySelector(".guard-box").focus(); // 키보드 초점만 창 안으로 옮긴다(버튼에 굵은 테두리가 생기지 않게)
  };
  document.addEventListener("keydown", (event) => { if (modal && event.key === "Escape") close(); });

  document.addEventListener("click", (event) => {
    if (modal) return;
    const target = event.target.closest ? event.target : null;
    if (!target) return;
    // 저장하면 지킬 것이 없다. 되돌리기도 마찬가지. 기본값 불러오기는 아직 저장 전이다.
    if (target.closest(SAVE) || target.closest("[data-app-display-revert]")) { setTimeout(() => { dirty = false; }, 0); return; }
    if (target.closest("[data-draw-reset], [data-app-display-reset]")) { dirty = true; return; }
    // 로그아웃·본사 화면으로 돌아가기도 화면을 떠나는 일이다.
    const leave = target.closest("[data-fr='logout'], [data-fr='back-hq'], [data-fr='switch-profile']");
    if (leave && dirty && hasSave() && !leave.dataset.guardOk) {
      event.preventDefault();
      event.stopImmediatePropagation();
      ask(() => { dirty = false; leave.dataset.guardOk = "1"; leave.click(); delete leave.dataset.guardOk; });
      return;
    }
    const menu = target.closest("[data-menu]");
    if (!menu || !dirty) return;
    if (!hasSave()) { dirty = false; return; }
    event.preventDefault();
    event.stopImmediatePropagation();
    // 고친 내용은 화면 메모리에 남아 있으므로, 버리려면 저장된 상태로 그 메뉴를 새로 연다.
    ask(() => { location.href = `${location.pathname}?menu=${encodeURIComponent(menu.dataset.menu)}`; });
  }, true);

  // 보기 전환(본사 ↔ 가맹점)도 화면을 떠나는 일이다.
  let roleBefore = "";
  document.addEventListener("focusin", (event) => { if (event.target.id === "fr-role") roleBefore = event.target.value; }, true);
  document.addEventListener("change", (event) => {
    if (event.target.id !== "fr-role" || !dirty || modal || !hasSave()) return;
    const select = event.target;
    const wanted = select.value;
    event.stopImmediatePropagation();
    select.value = roleBefore || select.value;
    ask(() => { select.value = wanted; select.dispatchEvent(new Event("change", { bubbles: true })); });
  }, true);

  window.addEventListener("beforeunload", (event) => {
    if (!dirty || !hasSave()) return;
    event.preventDefault();
    event.returnValue = "";
  });
  window.__guardState = () => dirty; // 확인용
})();
