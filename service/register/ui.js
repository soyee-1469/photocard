// 화면 공통 부품(2026-12-10 사용자: 컴포넌트화). 화면마다 따로 쓰던 HTML을 여기 한 곳에서 만든다.
// 모양(클래스)은 예전 그대로라 화면은 바뀌지 않고, 고칠 때 이 파일만 고치면 모든 화면이 같이 맞춰진다.
// 값은 넘기기 전에 esc()로 감싸지 않는다: 글자(text)는 여기서 감싸고, 이미 만든 HTML은 html 이름의 칸으로 받는다.
const UI = (() => {
  const icon = (name) => (typeof navIcon === "function" ? navIcon(name) : "");
  const attr = (value) => (value ? ` ${value}` : "");

  // 상태 칩: tone = "" | "warn" | "ok" | "info". 예: 미입력, 입력 12/10 18:05, 배송중
  function chip(text, tone = "", cls = "") {
    return `<span class="obadge${tone ? ` ${tone}` : ""}${cls ? ` ${cls}` : ""}">${esc(text)}</span>`;
  }
  // 제목 옆 작은 칩(오늘 · 지금)
  function tag(text) { return `<i class="dash-today-chip">${esc(text)}</i>`; }

  // 할 일 카드 한 장. n이 0/빈 값이면 '할 일 없음' 모양(체크 · 흐림)으로 바뀐다.
  //   { label, n, unit, sub, go, attrs, warn, zeroN, zeroSub }
  function task(item) {
    const zero = !item.n || item.n === "0";
    const n = String(zero ? (item.zeroN ?? 0) : item.n);
    const unit = item.unit ?? (/^\d+$/.test(n) ? "건" : "");
    if (zero) {
      return `<div class="task is-zero">
      <span class="task-label">${icon("check")}${esc(item.label)}</span>
      <b class="task-n">${esc(n)}${unit ? `<small>${esc(unit)}</small>` : ""}</b>
      <span class="task-sub">${esc(item.zeroSub || "오늘은 할 일 없어요")}</span>
    </div>`;
    }
    return `<button type="button" class="task${item.warn ? " is-danger" : ""}"${attr(item.attrs)}>
      <span class="task-label">${icon(item.warn ? "alert" : "clock")}${esc(item.label)}</span>
      <b class="task-n">${esc(n)}${unit ? `<small>${esc(unit)}</small>` : ""}</b>
      <span class="task-sub">${esc(item.sub || "")}</span>
      <span class="task-go">${esc(item.go || "처리하러 가기")} ›</span>
    </button>`;
  }
  function tasks(list) { return `<div class="task-grid">${list.map(task).join("")}</div>`; }

  // 숫자 카드: 제목(+칩) · 큰 숫자 · 작은 줄들 · 아래 메모.
  //   { label, tag, mainHtml, rows: [{ label, valueHtml, restHtml, cls }], footHtml }
  function stat(card) {
    const rows = (card.rows || []).map((row) => `<p class="dash-month${row.cls ? ` ${row.cls}` : ""}"><span class="dim">${esc(row.label)}</span><strong${row.strongCls ? ` class="${row.strongCls}"` : ""}>${row.valueHtml}</strong>${row.restHtml ? `<span>${row.restHtml}</span>` : ""}</p>`).join("");
    return `<div class="stat dash-sale">
      <span class="dash-sale-label">${esc(card.label)}${card.tag ? tag(card.tag) : ""}</span>
      <p class="dash-today">${card.mainHtml}</p>
      ${rows}${card.footHtml || ""}
    </div>`;
  }
  function stats(list) { return `<div class="stats dash-sales">${list.map(stat).join("")}</div>`; }

  // 입력 줄: 라벨 + 칸을 1~3칸 나란히. 칸 높이 · 아래선이 늘 맞는다.
  //   fields([{ label, html, hint, wide }], cols)
  //   item: { label, html, hint, wide, cls, attrs } — cls · attrs는 화면 스크립트가 찾는 표시(data-for, carrier-name 등)
  function fields(items, cols = 2) {
    return `<div class="ui-fields" style="--ui-cols:${cols}">${items.map((item) => `<label class="ui-field${item.wide ? " is-wide" : ""}${item.cls ? ` ${item.cls}` : ""}"${attr(item.attrs)}>${esc(item.label)}${item.hint ? ` <small class="dim">${esc(item.hint)}</small>` : ""}${item.html}</label>`).join("")}</div>`;
  }

  // 수량 표: 그룹(사진 · 이름) | 숫자 | 입력 칸. 열 너비와 숫자 정렬이 머리글과 맞는다.
  //   qtyTable(["그룹", "주문", "보낼 장수"], [{ whoHtml, midHtml, endHtml, noteHtml, attrs }])
  function qtyTable(head, rows) {
    return `<div class="fr-rcv fr-rcv-table"><div class="fr-rcv-head">${head.map((h) => `<span>${esc(h)}</span>`).join("")}</div>${rows.map((row) => `<div class="fr-rcv-row fr-rcv-line"${attr(row.attrs)}>
        <span class="fr-rcv-who">${row.whoHtml}</span>
        <span class="fr-rcv-order">${row.midHtml}</span>
        ${row.endHtml}
        <div class="fr-rcv-note" data-fr-rcv-note>${row.noteHtml || ""}</div>
      </div>`).join("")}</div>`;
  }

  // 처리 상자: 안내 문구 + 내용 + 큰 버튼(선택).
  //   action({ textHtml, bodyHtml, button: { label, attrs, disabled }, footHtml, attrs, done })
  function action(box) {
    const b = box.button;
    return `<div class="oaction${box.done ? " done" : ""}"${attr(box.attrs)}>
        ${box.textHtml ? `<p>${box.textHtml}</p>` : ""}
        ${box.bodyHtml || ""}
        ${b ? `<button class="save wide" type="button"${attr(b.attrs)}${b.disabled ? " disabled" : ""}>${esc(b.label)}</button>` : ""}
        ${box.footHtml || ""}
      </div>`;
  }

  // 날짜 칸 + 상태 칩을 한 줄로. stateHtml은 chip()으로 만든 칩.
  function dateRow(inputHtml, stateHtml = "") { return `<span class="fr-date-row">${inputHtml}${stateHtml}</span>`; }

  // 처리 상자 겉(안의 내용은 화면마다 다르다). cls = " done" 같은 덧붙일 클래스, attrs = data-* 표시.
  function box(innerHtml, cls = "", attrs = "") { return `<div class="oaction${cls}"${attr(attrs)}>${innerHtml}</div>`; }
  // 접히는 처리 상자(발주 취소 · 가맹점 삭제 등)
  function fold(innerHtml, cls = "") { return `<details class="oaction fr-fold${cls}">${innerHtml}</details>`; }

  return { chip, tag, task, tasks, stat, stats, fields, qtyTable, action, dateRow, box, fold };
})();
