// ── 입고(2026-12-01) ──
// 대표가 Mac 스캔 도구(tools/photocard-intake 「기존 카드와 비교」)로 만든 입고 폴더를 올리는 곳.
//   입고_YYYY-MM-DD/입고표.xlsx + 이미지/P###_..._NN_1앞|2뒤.jpg
// 규칙
//   · 수량은 '이번에 들어온 장수'다. 서버 재고는 판매로 줄어드니 더하기만 한다(총수량으로 덮어쓰지 않는다).
//   · 제품번호가 있으면 → 그 카드에 재고만 더한다(없는 번호면 막는다).
//   · 제품번호가 없으면 → 제품명으로 기존 카드를 찾아 재고만 더하고, 못 찾으면 새 카드로 제품번호를 자동으로 매긴다.
//     (서버가 생기면 번호는 서버가 매긴다.) '입고 구분' 칸은 쓰지 않는다.
//   · 같은 입고 폴더는 한 번만 반영한다.
// 서버가 생기기 전이라 「반영」은 확인 기록만 남긴다. 실제 반영은 INTAKE_SERVER.apply 한 곳만 서버에 연결하면 된다.

const INTAKE_HISTORY_KEY = "photocard-intake-history";
const INTAKE_IMAGE_MAX = 1000; // 앱에 쓰는 크기. 600dpi 스캔 원본(장당 3MB쯤)은 대표 Mac에 둔다.
let intakeBatch = null; // { name, files: Map(파일명 → File), rows: [...], sheetName, error }

// 서버 연결 자리. 개발팀은 여기만 채우면 된다.
const INTAKE_SERVER = {
  connected: false,
  // batch.rows 중 ok 인 줄만 넘어온다. 줄마다 images: [{ name, file }] 가 붙어 있다.
  // 해야 할 일(한 트랜잭션): 같은 폴더(batch.name) 반영 기록 확인 → 이미지 업로드(intakeResize 로 줄여서)
  //   → 신규: 새 제품번호를 서버에서 다시 매겨(동시에 올려도 겹치지 않게) cards 행 추가(수량 = 이번 입고 수량), 이미지는 images[].target 이름으로
  //     넣을 행사 = row.target.packId(기존 행사). row.target.newEvent 면 그 값으로 행사를 먼저 만들고 넣는다(같은 폴더 안 같은 newEvent는 하나만).
  //     추가 줄은 카드가 지금 있는 행사 그대로다(행사를 바꾸지 않는다).
  //   / 추가: row.code 재고 += 이번 입고 수량 → 반영 기록 남기기
  async apply(batch) {
    return { ok: false, reason: "서버 연결 전이라 재고·이미지는 아직 바뀌지 않았어요. 확인 기록만 남겼어요." };
  },
};

// 앱용으로 줄인 JPEG(가로세로 긴 쪽 INTAKE_IMAGE_MAX). 서버 업로드 때 쓴다.
async function intakeResize(file, max = INTAKE_IMAGE_MAX) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
}

// ── .xlsx 읽기(패키지 없이). 엑셀에서 다시 저장한 파일(공유 문자열)도 읽는다. ──
async function intakeUnzip(buffer) {
  const view = new DataView(buffer);
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("엑셀 파일을 열 수 없어요(.xlsx 가 아니에요).");
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  const out = {};
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n += 1) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(new Uint8Array(buffer, at + 46, nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    if (!name.endsWith(".xml")) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = new Uint8Array(buffer, start, size);
    if (method === 0) out[name] = decoder.decode(raw);
    else if (method === 8) out[name] = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return out;
}

function intakeColIndex(ref) {
  const letters = String(ref).replace(/\d+/g, "");
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

async function intakeReadXlsx(file) {
  const parts = await intakeUnzip(await file.arrayBuffer());
  const xml = (text) => new DOMParser().parseFromString(text, "application/xml");
  const shared = parts["xl/sharedStrings.xml"] ? [...xml(parts["xl/sharedStrings.xml"]).getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent).join("")) : [];
  const sheetName = Object.keys(parts).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
  if (!sheetName) throw new Error("엑셀에 시트가 없어요.");
  const grid = [...xml(parts[sheetName]).getElementsByTagName("row")].map((row) => {
    const cells = [];
    [...row.getElementsByTagName("c")].forEach((c) => {
      const type = c.getAttribute("t");
      let value = "";
      if (type === "inlineStr") value = [...c.getElementsByTagName("t")].map((t) => t.textContent).join("");
      else {
        const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
        value = type === "s" ? shared[Number(v)] ?? "" : v;
      }
      cells[intakeColIndex(c.getAttribute("r"))] = value;
    });
    return cells;
  });
  return intakeTableToRows(grid);
}

function intakeReadCsv(text) {
  const grid = [];
  let row = [], cell = "", quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell); grid.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); grid.push(row); }
  return intakeTableToRows(grid);
}

function intakeTableToRows(grid) {
  const [header = [], ...body] = grid;
  const keys = header.map((h) => String(h ?? "").trim());
  return body
    .filter((cells) => cells.some((v) => String(v ?? "").trim()))
    .map((cells, index) => ({ line: index + 2, ...Object.fromEntries(keys.map((k, i) => [k, String(cells[i] ?? "").trim()])) }));
}

// ── 입고표 양식(.xlsx) 내려받기 ──
// 열은 Mac 스캔 도구(tools/photocard-intake/match.js INTAKE_COLUMNS)가 만드는 입고표와 같다. 바꾸면 둘 다 바꾼다.
const INTAKE_COLUMNS = ["제품번호", "수령일", "구분", "그룹", "앨범/버전", "행사코드", "행사명", "행사 종류", "멤버", "제품명", "등급", "이번 입고 수량", "앞면 파일", "뒷면 파일", "확신도", "시세(원)", "시세 출처", "시세 확인일", "메모"];
const INTAKE_GUIDE = [
  ["칸", "적는 법"],
  ["제품번호", "있는 카드면 P001 처럼 적어요. 새 카드면 비워 두세요. 관리자가 자동으로 매겨요."],
  ["제품명", "카드마다 하나뿐인 이름. 제품번호가 비었을 때 이 이름으로 기존 카드를 찾고, 없으면 새 카드로 등록해요. 예: TWICE_THIS_IS_FOR_Sana_v1"],
  ["구분", "일반 또는 특전"],
  ["그룹 · 앨범/버전 · 멤버", "새 카드는 꼭 적어요. 앨범/버전에는 이름만 적고 근거·추정은 메모에 적어요."],
  ["행사코드", "새 카드가 들어갈 행사. 관리자 행사 목록의 코드만 적어요(예: cortis-greengreen-everline-ld). 목록에 없는 행사면 NEW. 있는 카드(제품번호 있음)는 지금 행사 그대로라 비워도 돼요."],
  ["행사명 · 행사 종류", "사람이 알아보라고 적는 이름. 행사코드가 NEW일 때만 새 행사 이름과 종류(앨범 수록 · 사전예약 특전 · 팬사인 / 영상통화 · 일본반 특전 · 기타)로 써요. 새 행사는 관리자가 확인 화면에서 직접 눌러야 만들어져요."],
  ["등급", "NORMAL · RARE · SUPER_RARE"],
  ["이번 입고 수량", "이번에 들어온 장수만(총수량 아님). 재고에 더해져요."],
  ["앞면 파일 · 뒷면 파일", "이미지 폴더 안의 파일 이름. 여러 장이면 쉼표로 이어 적고, 앞면 개수 = 수량 = 뒷면 개수."],
  ["폴더", "입고_날짜/ 안에 입고표.xlsx 와 이미지/ 폴더를 두고 폴더째 올려요."],
  [],
  ["예시", ""],
  INTAKE_COLUMNS,
  ["P001", "2026-12-05", "일반", "CORTIS", "GREENGREEN 스크래치 카드 (미개봉, 핑크 로고)", "", "", "", "스크래치(미개봉)", "CORTIS_GREENGREEN_SCRATCH-PINK", "NORMAL", 2, "P001_CORTIS_GREENGREEN_SCRATCH-PINK_05_1앞.jpg, P001_CORTIS_GREENGREEN_SCRATCH-PINK_06_1앞.jpg", "P001_CORTIS_GREENGREEN_SCRATCH-PINK_05_2뒤.jpg, P001_CORTIS_GREENGREEN_SCRATCH-PINK_06_2뒤.jpg", "높음", "", "", "", "있는 카드 → 재고 +2"],
  ["", "2026-12-05", "일반", "TWICE", "THIS IS FOR", "twice-this-is-for", "앨범 수록", "앨범 수록", "Sana", "TWICE_THIS_IS_FOR_Sana_v3", "NORMAL", 1, "NEW_TWICE_THIS_IS_FOR_Sana_v3_01_1앞.jpg", "NEW_TWICE_THIS_IS_FOR_Sana_v3_01_2뒤.jpg", "중간", "3000", "번개장터", "2026-12-05", "새 카드 → 제품번호 자동"],
];

function intakeCrc32(bytes) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

// 압축 없이 묶는 zip(.xlsx 는 zip 이다)
function intakeZip(entries) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(text);
    const crc = intakeCrc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true); head.setUint16(4, 20, true); head.setUint16(6, 20, true); head.setUint16(8, 0x0800, true);
    head.setUint32(16, crc, true); head.setUint32(20, data.length, true); head.setUint32(24, data.length, true); head.setUint16(28, nameBytes.length, true); head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function intakeSheetXml(rows, widths) {
  const x = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (i) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const cols = widths ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const body = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
    const ref = `${col(c)}${r + 1}`;
    if (v === "" || v == null) return "";
    if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${r === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${body}</sheetData></worksheet>`;
}

function intakeTemplateBlob() {
  const ns = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  const widths = [10, 12, 8, 12, 34, 14, 34, 11, 13, 46, 46, 8, 10, 14, 12, 26];
  return intakeZip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships ${ns}><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="입고표" sheetId="1" r:id="rId1"/><sheet name="작성법" sheetId="2" r:id="rId2"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships ${ns}><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", intakeSheetXml([INTAKE_COLUMNS], widths)],
    ["xl/worksheets/sheet2.xml", intakeSheetXml(INTAKE_GUIDE, [22, 90])],
  ]);
}

function intakeDownloadTemplate() {
  const url = URL.createObjectURL(intakeTemplateBlob());
  const a = Object.assign(document.createElement("a"), { href: url, download: "입고표_양식.xlsx" });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── 폴더 받기 ──
async function intakeFromFiles(fileList, folderName) {
  const files = new Map();
  let sheet = null;
  for (const file of fileList) {
    const name = file.name;
    if (name.startsWith(".") || name.startsWith("~$")) continue;
    if (/\.xlsx$/i.test(name) || /\.csv$/i.test(name)) { if (!sheet || /입고표/.test(name)) sheet = file; continue; }
    if (/\.(jpe?g|png|webp)$/i.test(name)) files.set(name.normalize("NFC"), file);
  }
  const rel = fileList[0]?.webkitRelativePath || "";
  const name = folderName || rel.split("/")[0] || "입고";
  if (!sheet) return { name, files, rows: [], error: "폴더에 입고표(.xlsx)가 없어요." };
  try {
    const rows = /\.csv$/i.test(sheet.name) ? intakeReadCsv(await sheet.text()) : await intakeReadXlsx(sheet);
    return { name, files, rows: intakeCheck(rows, files, name), sheetName: sheet.name };
  } catch (error) {
    return { name, files, rows: [], error: error.message };
  }
}

// 드래그한 폴더 안을 모두 펼친다(하위 폴더 포함).
async function intakeEntries(entry) {
  if (entry.isFile) return [await new Promise((resolve, reject) => entry.file(resolve, reject))];
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    all.push(...batch);
  }
  return (await Promise.all(all.map(intakeEntries))).flat();
}

// ── 검사 ──
const INTAKE_NEEDED = ["제품번호", "제품명", "이번 입고 수량", "앞면 파일"];
const intakeList = (text) => String(text || "").split(/[,\n]/).map((s) => s.trim().normalize("NFC")).filter(Boolean);

// 관리자에 있는 카드: 제품번호 → 카드, 제품명(파일 이름의 P번호 뒤 부분) → 제품번호
function intakeKnownCodes() {
  const codes = new Map();
  const byTitle = new Map();
  packs.filter((item) => !item.deletedAt).forEach((item) => (item.cards || []).forEach((card) => {
    if (!card.code) return;
    codes.set(card.code, { pack: item, card });
    [card.front, ...(card.stockFiles || [])].forEach((file) => {
      const m = String(file || "").normalize("NFC").split("/").pop().match(/^(P\d{3,})_(.+)_\d{2}_1앞\./); // 경로(/assets/photocards/…)면 파일 이름만
      if (m && m[1] === card.code) byTitle.set(m[2], card.code);
    });
  }));
  return { codes, byTitle };
}

function intakeHistory() {
  try { return JSON.parse(localStorage.getItem(INTAKE_HISTORY_KEY) || "[]"); } catch { return []; }
}

const intakeNum = (code) => Number(String(code || "").replace(/^P/, "")) || 0;
const intakeCode = (n) => `P${String(n).padStart(3, "0")}`;

// 줄마다 검사하고 제품번호를 정한다(맨 위 규칙).
function intakeCheck(rows, files, name) {
  const { codes: known, byTitle } = intakeKnownCodes();
  const history = intakeHistory();
  // 서버 전에는 관리자가 매긴 번호가 카드 목록에 아직 없으니 반영 기록에서도 찾는다.
  history.forEach((entry) => Object.entries(entry.titles || {}).forEach(([title, code]) => { if (!byTitle.has(title)) byTitle.set(title, code); }));
  const done = history.some((entry) => entry.name === name);
  let next = Math.max(0, ...[...known.keys()].map(intakeNum), ...history.flatMap((entry) => Object.values(entry.titles || {})).map(intakeNum)) + 1;
  const headerMissing = rows.length ? INTAKE_NEEDED.filter((key) => !(key in rows[0])) : [];
  const seen = new Set();
  const newTitles = new Map(); // 같은 입고표 안에서 같은 새 카드가 두 줄이면 같은 번호
  return rows.map((row) => {
    const problems = [];
    const notes = [];
    if (headerMissing.length) problems.push(`엑셀에 ${headerMissing.join(", ")} 열이 없어요`);
    const excelCode = String(row["제품번호"] || "").trim().toUpperCase();
    const qty = Number(row["이번 입고 수량"]);
    const fronts = intakeList(row["앞면 파일"]);
    const backs = intakeList(row["뒷면 파일"]);
    const title = String(row["제품명"] || "").trim().normalize("NFC").replace(/[\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "");
    let code = "";
    let kind = "";
    if (excelCode) {
      kind = "추가";
      if (known.has(excelCode) || [...byTitle.values()].includes(excelCode)) code = excelCode;
      else problems.push(`없는 제품번호예요(${excelCode}). 새 카드면 제품번호 칸을 비워 주세요`);
    } else if (title && byTitle.has(title)) {
      kind = "추가";
      code = byTitle.get(title);
      notes.push(`제품명으로 기존 ${code}를 찾았어요`);
    } else if (title) {
      kind = "신규";
      code = newTitles.get(title) || intakeCode(next++);
      newTitles.set(title, code);
      notes.push(`새 카드 · 제품번호 ${code} 자동 등록`);
      ["그룹", "멤버", "앨범/버전"].forEach((key) => { if (!row[key]) problems.push(`새 카드에 ${key}가 비어 있어요`); });
    } else problems.push("제품번호도 제품명도 없어요");
    if (kind === "추가" && code) {
      if (seen.has(code)) problems.push(`${code}가 두 줄이에요`);
      seen.add(code);
    }
    if (!Number.isInteger(qty) || qty < 1) problems.push("이번 입고 수량이 1 이상 정수가 아니에요");
    else if (fronts.length !== qty) problems.push(`수량 ${qty}장인데 앞면 파일이 ${fronts.length}개예요`);
    if (backs.length && backs.length !== fronts.length) problems.push(`앞면 ${fronts.length}개 · 뒷면 ${backs.length}개로 짝이 안 맞아요`);
    if (!backs.length) problems.push("뒷면 파일이 없어요");
    const missing = [...fronts, ...backs].filter((file) => !files.has(file));
    if (missing.length) problems.push(`이미지 폴더에 없는 파일: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` 외 ${missing.length - 3}개` : ""}`);
    if (done) problems.push("이미 반영한 입고 폴더예요");
    const current = known.get(code);
    const event = intakeEventOf(row, kind, current);
    // 올릴 때 쓸 이름: 파일 이름 맨 앞(P### 또는 NEW)을 정해진 제품번호로 바꾼다.
    const target = (file) => (code ? file.replace(/^(P\d{3,}|NEW)_/, `${code}_`) : file);
    return {
      ...row, code, excelCode, title, kind, qty, fronts, backs, problems, notes, event,
      ok: !problems.length,
      currentStock: kind === "추가" && current ? Number(current.card.stock) || 0 : null,
      currentName: current ? `${artistName(current.pack.artistId)} · ${current.card.member || ""}` : "",
      images: [...fronts, ...backs].filter((file) => files.has(file)).map((file) => ({ name: file, target: target(file), file: files.get(file) })),
    };
  });
}

// ── 행사 정하기(2026-12-09) ──
// 같은 카드가 두 행사로 갈리지 않게: 있는 카드는 지금 행사 그대로(행사 칸을 보지 않는다).
// 새 카드는 행사코드가 관리자 행사와 정확히 같을 때만 자동. 아니면 '행사 확인 필요'로 멈추고
// 관리자가 기존 행사를 고르거나 '새 행사 만들기'를 직접 골라야 반영된다. 이름으로 짐작해 붙이지 않는다.
function intakeEventLabel(pack) {
  return `${artistName(pack.artistId)} · ${pack.album || "앨범 없음"} · ${pack.eventName || "행사 없음"}`;
}
function intakeEventOf(row, kind, current) {
  if (kind === "추가") return current ? { packId: current.pack.id, auto: true } : null;
  if (kind !== "신규") return null;
  const code = String(row["행사코드"] || "").trim();
  const artistId = artistIdByName(row["그룹"]);
  const albumText = String(row["앨범/버전"] || "").trim();
  const albums = [...new Set(activePacks().filter((item) => item.artistId === artistId).map((item) => item.album).filter(Boolean))];
  const album = albums.filter((name) => albumText.toLowerCase().startsWith(name.toLowerCase())).sort((a, b) => b.length - a.length)[0] || albumText;
  const typeText = String(row["행사 종류"] || "").trim();
  const eventType = (EVENT_TYPES.find((type) => type.label === typeText || type.id === typeText) || EVENT_TYPES.find((type) => type.id === "unknown")).id;
  const draft = { artistId, album, eventName: String(row["행사명"] || "").trim(), eventType };
  const hit = code && code.toUpperCase() !== "NEW" ? activePacks().find((item) => item.id === code) : null;
  if (hit) return { packId: hit.id, auto: true };
  return {
    packId: "", auto: false, draft,
    why: !code ? "행사코드가 비어 있어요" : code.toUpperCase() === "NEW" ? "새 행사로 적혀 있어요" : `행사코드 ${code}가 관리자에 없어요`,
  };
}
// 반영해도 되는 줄: 문제 없음 + 행사가 정해짐(자동이거나 관리자가 고름).
function intakeRowOk(row) {
  return row.ok && (!row.event || row.event.auto || Boolean(row.event.packId));
}
function intakeEventCell(row, index) {
  if (!row.event) return `<span class="muted">-</span>`;
  const pack = row.event.packId && row.event.packId !== "new" ? activePacks().find((item) => item.id === row.event.packId) : null;
  if (row.event.auto) return `${escapeAttr(pack ? intakeEventLabel(pack) : "-")}${row.kind === "추가" ? `<small>있는 카드라 지금 행사 그대로</small>` : ""}`;
  const { draft } = row.event;
  const same = activePacks().filter((item) => item.artistId === draft.artistId);
  const near = (item) => (item.album === draft.album ? 0 : 1);
  return `<select data-intake-event="${index}" class="${row.event.packId ? "" : "ik-need"}">
      <option value="">행사를 골라 주세요</option>
      ${same.sort((a, b) => near(a) - near(b) || String(a.album).localeCompare(String(b.album))).map((item) => `<option value="${escapeAttr(item.id)}" ${row.event.packId === item.id ? "selected" : ""}>${escapeAttr(intakeEventLabel(item))}</option>`).join("")}
      <option value="new" ${row.event.packId === "new" ? "selected" : ""}>+ 새 행사 만들기: ${escapeAttr(draft.album || "앨범?")} · ${escapeAttr(draft.eventName || "이름 없음")} (${escapeAttr(EVENT_TYPES.find((type) => type.id === draft.eventType)?.label || "기타")})</option>
    </select><small class="${row.event.packId ? "" : "ik-warn"}">${escapeAttr(row.event.why)}${row.event.packId === "new" ? " · 반영하면 새 행사가 생겨요" : ""}</small>`;
}
document.addEventListener("change", (event) => {
  const select = event.target.closest?.("[data-intake-event]");
  if (!select || !intakeBatch) return;
  const row = intakeBatch.rows[Number(select.dataset.intakeEvent)];
  // 같은 새 카드(같은 제품번호)가 여러 줄이면 같이 정한다.
  intakeBatch.rows.filter((item) => item === row || (item.kind === "신규" && item.code && item.code === row.code)).forEach((item) => { if (item.event && !item.event.auto) item.event.packId = select.value; });
  renderIntake();
});

// ── 화면 ──
const intakeUrls = new Map();
function intakeThumb(file) {
  if (!file) return `<span class="ik-noimg">없음</span>`;
  if (!intakeUrls.has(file)) intakeUrls.set(file, URL.createObjectURL(file));
  return `<img loading="lazy" src="${intakeUrls.get(file)}" alt="" />`;
}

/* ---------- 앱 판매용 매입 기록(2026-12-11 사용자) ----------
   앱에서 팔 카드를 산 기록. 카드마다 금액을 적지 않고 '산 한 건 = 한 줄'(산 날 · 어디서 · 장수 · 낸 금액 · 메모 · 연결한 입고 폴더).
   가맹점 발주용 포카 결제(가맹점 발주 관리 › 포카 결제)와는 따로다. 가맹 발주 여분을 앱 재고로 넣은 건 0원이라 적지 않아도 된다.
   저장: Data "appBuys" = [{ id, on, from, qty, amount, intake, memo, at }] → 서버 app_purchases */
let intakeTab = "in";
function appBuys() { return Data.get("appBuys", []); }
function appBuysSave(list) { Data.put("appBuys", list); }
function appBuysOf(month) {
  const list = appBuys().filter((buy) => String(buy.on || "").startsWith(month));
  return { qty: list.reduce((n, buy) => n + Number(buy.qty || 0), 0), amount: list.reduce((n, buy) => n + Number(buy.amount || 0), 0), count: list.length };
}
const APP_BUY_FROM = ["포카", "기타"];
function renderAppBuys() {
  const list = appBuys().slice().sort((a, b) => String(b.on).localeCompare(String(a.on)) || String(b.at).localeCompare(String(a.at)));
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const month = day.slice(0, 7);
  const now = appBuysOf(month);
  const won = (n) => `${Number(n || 0).toLocaleString("ko-KR")}원`;
  const months = [...Array(6)].map((_, i) => { const d = new Date(today.getFullYear(), today.getMonth() - i, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; });
  const history = intakeHistory().slice().reverse();
  return `
    <p class="hint">앱에서 팔 카드를 <b>산 한 건마다 한 줄</b> 적어요. 카드마다 금액은 적지 않아요. 가맹점 발주용으로 포카에 낸 돈은 '가맹점 발주 관리 › 포카 결제'에 따로 적어요.</p>
    <div class="ab-stats">
      <div><span>이번 달 매입 금액</span><b>${won(now.amount)}</b><small class="dim">${now.count}건</small></div>
      <div><span>이번 달 매입 장수</span><b>${now.qty.toLocaleString("ko-KR")}<small>장</small></b></div>
      <div><span>장당 평균</span><b>${now.qty ? won(Math.round(now.amount / now.qty)) : "—"}</b><small class="dim">금액 ÷ 장수</small></div>
    </div>
    <section class="ab-card">
      <h3>매입 기록 추가</h3>
      <div class="ab-form">
        <label>산 날<input type="date" id="ab-on" value="${day}" max="${day}" /></label>
        <label>어디서<select id="ab-from">${APP_BUY_FROM.map((name) => `<option>${name}</option>`).join("")}</select></label>
        <label>장수<input type="number" id="ab-qty" min="1" step="1" placeholder="0" /></label>
        <label><span>낸 금액 <small class="dim">원</small></span><input type="number" id="ab-amount" min="0" step="1" placeholder="0" /></label>
        <label class="is-wide"><span>연결할 입고 <small class="dim">선택 · 이 카드를 올린 입고 폴더</small></span><select id="ab-intake"><option value="">연결 안 함</option>${history.map((entry) => `<option value="${escapeAttr(entry.name)}">${escapeAttr(entry.name)} · ${escapeAttr(entry.at.slice(0, 10))}</option>`).join("")}</select></label>
        <label class="is-wide">메모<input id="ab-memo" maxlength="100" placeholder="예: 12월 앨범 특전 묶음, 거래처 이름" /></label>
      </div>
      <div class="ab-actions"><button class="save" type="button" data-ab-add>기록 추가</button></div>
    </section>
    <section class="ab-card">
      <h3>매입 기록</h3>
      ${list.length ? `<div class="table-wrap"><table class="ik-table ab-table"><thead><tr><th>산 날</th><th>어디서</th><th class="num">장수</th><th class="num">낸 금액</th><th class="num">장당</th><th>입고 연결</th><th>메모</th><th></th></tr></thead><tbody>${list.map((buy) => `
        <tr><td>${escapeAttr(buy.on)}</td><td>${escapeAttr(buy.from)}</td><td class="num">${Number(buy.qty || 0).toLocaleString("ko-KR")}장</td><td class="num"><b>${won(buy.amount)}</b></td><td class="num">${buy.qty ? won(Math.round(buy.amount / buy.qty)) : "—"}</td><td>${buy.intake ? escapeAttr(buy.intake) : `<span class="muted">—</span>`}</td><td class="ab-memo">${escapeAttr(buy.memo || "")}</td><td><button class="text-btn" type="button" data-ab-del="${escapeAttr(buy.id)}">삭제</button></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="muted">아직 적은 매입이 없어요.</p>`}
      <h3 class="ab-sub">월별 합계 <small class="dim">최근 6개월</small></h3>
      <div class="table-wrap"><table class="ik-table ab-table"><thead><tr><th>월</th><th class="num">건수</th><th class="num">장수</th><th class="num">금액</th></tr></thead><tbody>${months.map((m) => { const r = appBuysOf(m); return `<tr><td>${m}</td><td class="num">${r.count}</td><td class="num">${r.qty.toLocaleString("ko-KR")}장</td><td class="num">${won(r.amount)}</td></tr>`; }).join("")}</tbody></table></div>
    </section>`;
}
document.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-ik-tab]");
  if (tab) { intakeTab = tab.dataset.ikTab; renderIntake(); return; }
  if (event.target.closest("[data-ab-add]")) {
    const on = document.getElementById("ab-on").value;
    const qty = Math.floor(Number(document.getElementById("ab-qty").value || 0));
    const amount = Math.floor(Number(document.getElementById("ab-amount").value || 0));
    if (!on) { toast("산 날을 골라요"); return; }
    if (!(qty > 0)) { toast("장수를 적어요"); return; }
    if (!(amount >= 0) || document.getElementById("ab-amount").value === "") { toast("낸 금액을 적어요"); return; }
    const list = appBuys();
    list.push({ id: `ab-${Date.now().toString(36)}`, on, from: document.getElementById("ab-from").value, qty, amount, intake: document.getElementById("ab-intake").value, memo: document.getElementById("ab-memo").value.trim(), at: new Date().toISOString() });
    appBuysSave(list);
    toast("매입 기록을 추가했어요");
    renderIntake();
    return;
  }
  const del = event.target.closest("[data-ab-del]");
  if (del) {
    appBuysSave(appBuys().filter((buy) => buy.id !== del.dataset.abDel));
    toast("매입 기록을 지웠어요");
    renderIntake();
  }
});

function renderIntake() {
  const main = document.getElementById("main");
  const money = typeof hqCan !== "function" || hqCan("money"); // 매입 금액은 '금액 보기' 권한이 있는 본사 계정만
  if (!money) intakeTab = "in";
  const tabs = money ? `<div class="oseg ik-tabs" role="tablist"><button type="button" class="${intakeTab === "in" ? "on" : ""}" data-ik-tab="in">입고</button><button type="button" class="${intakeTab === "buy" ? "on" : ""}" data-ik-tab="buy">매입 기록</button></div>` : "";
  if (intakeTab === "buy") {
    main.innerHTML = `<div class="form-head"><h2>앱 재고 관리</h2></div>${tabs}${renderAppBuys()}`;
    return;
  }
  const history = intakeHistory();
  const batch = intakeBatch;
  let body = "";
  if (batch?.error) body = `<p class="ik-alert">${escapeAttr(batch.error)}</p>`;
  else if (batch) {
    const ok = batch.rows.filter(intakeRowOk);
    const bad = batch.rows.filter((row) => !row.ok);
    const waiting = batch.rows.filter((row) => row.ok && !intakeRowOk(row));
    const sum = (list, kind) => list.filter((row) => row.kind === kind).reduce((n, row) => n + (row.qty || 0), 0);
    const kinds = (list, kind) => list.filter((row) => row.kind === kind).length;
    body = `
      <div class="ik-summary">
        <div><span>폴더</span><b>${escapeAttr(batch.name)}</b><small>${escapeAttr(batch.sheetName || "")} · 이미지 ${batch.files.size}장</small></div>
        <div><span>재고 추가</span><b>${sum(ok, "추가")}장</b><small>${kinds(ok, "추가")}종</small></div>
        <div><span>신규 카드</span><b>${kinds(ok, "신규")}종</b><small>${sum(ok, "신규")}장</small></div>
        <div class="${waiting.length ? "is-wait" : ""}"><span>행사 확인 필요</span><b>${waiting.length}줄</b><small>${waiting.length ? "행사를 골라야 반영돼요" : "없어요"}</small></div>
        <div class="${bad.length ? "is-bad" : ""}"><span>문제</span><b>${bad.length}줄</b><small>${bad.length ? "이 줄은 반영하지 않아요" : "없어요"}</small></div>
      </div>
      <div class="table-wrap">
        <table class="ik-table">
          <thead><tr><th>상태</th><th>제품번호</th><th>구분</th><th>카드</th><th>그룹 · 멤버</th><th>앨범/버전</th><th>들어갈 행사</th><th class="num">이번 입고</th><th class="num">반영 후 재고</th><th>확인할 것</th></tr></thead>
          <tbody>${batch.rows.map((row, index) => {
            const firstFront = row.images.find((img) => img.name === row.fronts[0])?.file;
            const firstBack = row.images.find((img) => img.name === row.backs[0])?.file;
            const wait = row.ok && !intakeRowOk(row);
            const after = !row.ok ? "-" : row.kind === "추가" && row.currentStock != null ? `${row.currentStock} → ${row.currentStock + (row.qty || 0)}장` : row.kind === "신규" ? `${row.qty || 0}장(새로)` : "-";
            return `<tr class="${row.ok ? (wait ? "is-wait" : "") : "is-bad"}">
              <td><span class="ik-state ${row.ok ? (wait ? "wait" : "ok") : "bad"}">${row.ok ? (wait ? "행사 확인" : "정상") : "문제"}</span></td>
              <td><b>${escapeAttr(row.code || row.excelCode || "-")}</b><small>${row.kind === "신규" && row.code ? "자동 번호" : `${row.line}행`}</small></td>
              <td><span class="line-badge ${row.kind === "신규" ? "rare" : ""}">${escapeAttr(row.kind || "-")}</span></td>
              <td><div class="ik-pair">${intakeThumb(firstFront)}${intakeThumb(firstBack)}</div></td>
              <td>${escapeAttr(row["그룹"] || "")} · ${escapeAttr(row["멤버"] || "")}${row.kind === "추가" && row.currentName ? `<small>관리자: ${escapeAttr(row.currentName)}</small>` : ""}</td>
              <td>${escapeAttr(row["앨범/버전"] || "")}</td>
              <td class="ik-event">${intakeEventCell(row, index)}</td>
              <td class="num">${row.qty || "-"}장</td>
              <td class="num">${after}</td>
              <td>${row.problems.map((p) => `<div class="ik-problem">${escapeAttr(p)}</div>`).join("")}${row.notes.map((n) => `<div class="ik-note">${escapeAttr(n)}</div>`).join("")}${row.problems.length || row.notes.length ? "" : `<span class="muted">-</span>`}</td>
            </tr>`;
          }).join("")}</tbody>
        </table>
      </div>
      <div class="ik-actions">
        <button class="text-btn" type="button" data-intake-clear>다른 폴더 올리기</button>
        <button class="save" type="button" data-intake-apply ${ok.length ? "" : "disabled"}>정상 ${ok.length}줄 반영</button>
      </div>`;
  }
  main.innerHTML = `
    <div class="form-head"><h2>앱 재고 관리</h2><div class="actions"><button class="text-btn" type="button" data-intake-template>입고표 양식 받기</button></div></div>
    ${tabs}
    <p class="hint">스캔 도구가 만든 입고 폴더를 통째로 올려요. 수량은 재고에 더해지고, 처음 보는 카드는 새 번호가 붙어요.</p>
    ${batch ? "" : `
    <label class="ik-drop" id="intake-drop">
      <input type="file" id="intake-input" webkitdirectory multiple hidden />
      <b>입고 폴더를 여기로 끌어다 놓거나 눌러서 고르세요</b>
      <span>예: 입고_2026-12-05 (입고표.xlsx + 이미지 폴더)</span>
    </label>`}
    ${body}
    <h3 class="ik-h">반영 기록</h3>
    ${history.length ? `<div class="table-wrap"><table class="ik-table ik-history"><thead><tr><th>폴더</th><th>올린 때</th><th class="num">재고 추가</th><th class="num">신규</th><th>서버</th></tr></thead><tbody>${history.slice().reverse().map((entry) => `
      <tr><td><b>${escapeAttr(entry.name)}</b></td><td>${escapeAttr(entry.at.slice(0, 16).replace("T", " "))}</td><td class="num">${entry.stock}장</td><td class="num">${entry.fresh}종</td><td>${entry.server ? "반영됨" : `<span class="muted">서버 연결 전(확인만)</span>`}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">아직 없어요.</p>`}`;
}

async function intakeLoad(files, folderName) {
  if (!files.length) return;
  document.getElementById("main").insertAdjacentHTML("afterbegin", `<p class="ik-alert">읽는 중…</p>`);
  intakeBatch = await intakeFromFiles(files, folderName);
  renderIntake();
}

document.addEventListener("change", (event) => {
  if (event.target.id === "intake-input") intakeLoad([...event.target.files]);
});
document.addEventListener("dragover", (event) => {
  const zone = event.target.closest?.("#intake-drop");
  if (!zone) return;
  event.preventDefault();
  zone.classList.add("is-over");
});
document.addEventListener("dragleave", (event) => event.target.closest?.("#intake-drop")?.classList.remove("is-over"));
document.addEventListener("drop", async (event) => {
  const zone = event.target.closest?.("#intake-drop");
  if (!zone) return;
  event.preventDefault();
  const entries = [...event.dataTransfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  const folder = entries.find((entry) => entry.isDirectory);
  const files = (await Promise.all(entries.map(intakeEntries))).flat();
  intakeLoad(files, folder?.name);
});
document.addEventListener("click", async (event) => {
  if (event.target.closest("[data-intake-template]")) { intakeDownloadTemplate(); return; }
  if (event.target.closest("[data-intake-clear]")) {
    intakeUrls.forEach((url) => URL.revokeObjectURL(url));
    intakeUrls.clear();
    intakeBatch = null;
    renderIntake();
    return;
  }
  if (event.target.closest("[data-intake-apply]")) {
    // 줄마다 event: { packId } (기존 행사) 또는 { newEvent: { artistId, album, eventName, eventType } } 를 붙여 넘긴다.
    const ok = intakeBatch.rows.filter(intakeRowOk).map((row) => ({ ...row, target: row.event?.packId === "new" ? { newEvent: row.event.draft } : { packId: row.event?.packId || "" } }));
    const result = await INTAKE_SERVER.apply({ name: intakeBatch.name, rows: ok });
    const history = intakeHistory();
    history.push({
      name: intakeBatch.name,
      at: new Date().toISOString(),
      stock: ok.filter((row) => row.kind === "추가").reduce((n, row) => n + row.qty, 0),
      fresh: ok.filter((row) => row.kind === "신규").length,
      // 그룹별 이번 입고 장수(신규+추가). 카드 관리 '가수별 재고'의 오늘 입고에 쓴다(2026-12-09).
      byGroup: ok.reduce((map, row) => { const group = String(row["그룹"] || "").trim() || "그룹 없음"; map[group] = (map[group] || 0) + Number(row.qty || 0); return map; }, {}),
      // 새 카드 제품명 → 매긴 번호. 서버 전까지 같은 번호를 다시 매기지 않고, 다음 입고 때 제품명으로 찾는다.
      titles: Object.fromEntries(ok.filter((row) => row.kind === "신규").map((row) => [row.title, row.code])),
      server: Boolean(result.ok),
    });
    localStorage.setItem(INTAKE_HISTORY_KEY, JSON.stringify(history));
    toast(result.ok ? "반영했어요." : result.reason);
    intakeBatch = null;
    renderIntake();
  }
});
