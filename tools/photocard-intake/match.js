// 새 스캔 ↔ 기존 카드(P번호) 이미지 비교. Mac 로컬 전용, 외부 패키지 없음.
//
//   node tools/photocard-intake/match.js <새 스캔 폴더>   새 스캔을 기존 P번호와 대조해 보고서를 만든다
//   node tools/photocard-intake/match.js --test           기존 카드로 시험(한 장씩 빼고 다시 찾기)
//   node tools/photocard-intake/match.js --events         새 카드에 적을 행사코드 목록
//
// 기준(기존 카드) = 프로젝트의 `포토카드 스캔/P###_..._NN_1앞|2뒤.jpg`. P번호 = 카드 한 종류, NN = 같은 카드 n번째 장.
// 판정은 파일 이름이 아니라 이미지(macOS Vision 특징 벡터)로 한다. 앞면·뒷면을 둘 다 본다
// (P001 핑크 로고 / P002 화이트 로고처럼 앞면이 같고 뒷면만 다른 카드가 있다).
// 비교는 보고서(data/match/)만 만든다. 반영(applyDecisions)은 확인을 받은 뒤에만 한다:
//   같은 카드 → 새 스캔을 그 P번호의 다음 장(NN+1) 이름으로 스캔 폴더에 '복사'하고 재고조사표 수량 +1
//   새 카드   → data/match/new-cards.json 에 쌓아 AI 조사 단계로 넘긴다
// 새 스캔 원본은 옮기거나 지우지 않는다. 반영한 스캔은 data/match/applied.json 에 적어 두어 두 번 세지 않는다.
"use strict";
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { writeXlsx } = require("./xlsx");

const ROOT = __dirname;
const PROJECT = path.resolve(ROOT, "..", "..");
// 시험할 때는 환경변수로 복사본 폴더를 가리킨다(진짜 스캔·재고조사표를 건드리지 않게).
const REF_DIR = process.env.PHOTOCARD_SCAN_DIR || path.join(PROJECT, "포토카드 스캔");
const SHEET_DIR = process.env.PHOTOCARD_SHEET_DIR || path.join(PROJECT, "service", "scripts", "_snapshots");
const HELPER = path.join(ROOT, "bin", "vision");
const OUT_DIR = process.env.PHOTOCARD_MATCH_OUT || path.join(ROOT, "data", "match");
const CACHE = path.join(ROOT, "data", "match-prints.json");
const IMAGE_EXT = /\.(jpe?g|png|tiff?|heic|bmp)$/i;
// P###_제품명_NN_1앞.jpg = 제품번호가 있는 카드, NEW_제품명_NN_1앞.jpg = 아직 제품번호를 못 받은 새 카드
// (제품번호는 관리자가 매긴다. 번호 없이 넘긴 카드는 다음에도 제품명으로 찾는다.)
const REF_NAME = /^(P\d{3,}|NEW)_(.+)_(\d{2})_(1앞|2뒤)\.jpe?g$/i;

// 판정 기준. 2026-12-01 기존 161종 시험으로 맞춘 값. 바꾸면 --test 를 다시 돌려 확인한다.
// 1) 특징 벡터 거리(dF): 같은 카드 두 장은 최대 0.30, 서로 다른 카드 중 가장 가까운 쌍은 0.27(트와이스 사나 v1·v2,
//    같은 촬영 다른 컷). 특징 벡터만으로는 이 둘이 겹친다.
// 2) 픽셀 비교(px, 32×48 흑백 상관): 같은 카드는 최소 0.86, 사나 v1·v2는 0.77. 그래서 후보를 특징 벡터로 찾고
//    같은지는 픽셀로 정한다. 다른 카드에 재고를 잘못 더하는 게 가장 큰 사고라 사이 구간은 사람이 확인한다.
const NEAR_FRONT = 0.36; // 특징 벡터 거리가 이 이하인 카드만 같은 카드 후보로 본다. 넘으면 새 카드
const SAME_PIXEL = 0.85; // 픽셀 상관이 이 이상이면 같은 카드
const DIFF_PIXEL = 0.8; //  이 미만이면 비슷하지만 다른 카드(새 카드). 사이는 확인 필요
const SAME_BACK = 0.5; //   뒷면 거리도 이 이하여야 같은 카드. 핑크/화이트 로고 뒷면 차이는 0.57

// ---------- 특징 벡터 ----------
// 키는 폴더를 빼고 파일 이름·크기·수정시각으로 잡는다(폴더를 복사해도 다시 계산하지 않게).
let cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : {};
for (const key of Object.keys(cache)) {
  if (!key.includes("/")) continue;
  const [abs, mtime, size] = key.split("|");
  cache[`${path.basename(abs)}|${size}|${mtime}`] = cache[key];
  delete cache[key];
}
function keyOf(abs) {
  const s = fs.statSync(abs);
  return `${path.basename(abs)}|${s.size}|${Math.round(s.mtimeMs)}`;
}
function runHelper(files) {
  return new Promise((resolve) => {
    const proc = spawn(HELPER, ["--fast", ...files]);
    let buf = "";
    const out = [];
    proc.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (line.trim()) try { out.push(JSON.parse(line)); } catch {}
      }
    });
    proc.stderr.on("data", () => {});
    proc.on("close", () => resolve(out));
  });
}
async function ensurePrints(files) {
  const want = files.filter((abs) => !cache[keyOf(abs)]?.tiny);
  if (!want.length) return;
  if (!fs.existsSync(HELPER)) throw new Error("분석기(bin/vision)가 없어요. 먼저 node tools/photocard-intake/server.js 를 한 번 실행해 주세요.");
  let done = 0;
  const queue = [];
  for (let i = 0; i < want.length; i += 6) queue.push(want.slice(i, i + 6));
  const worker = async () => {
    while (queue.length) {
      const chunk = queue.shift();
      const results = await runHelper(chunk);
      results.forEach((r) => {
        if (r.ok && r.print?.length) cache[keyOf(r.path)] = { print: r.print, tiny: r.tiny, faces: r.faces, stddev: r.stddev };
      });
      done += chunk.length;
      process.stderr.write(`\r특징 계산 ${done}/${want.length}`);
      fs.writeFileSync(CACHE, JSON.stringify(cache));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  process.stderr.write("\n");
}
const printOf = (abs) => cache[keyOf(abs)]?.print || null;
const tinyOf = (abs) => cache[keyOf(abs)]?.tiny || null;

// 32×48 흑백 축소본끼리의 상관계수(1 = 똑같음). 스캔 위치가 조금 어긋나도 되게 ±2칸 밀어 보며 가장 높은 값을 쓴다.
// 특징 벡터는 "비슷한 사진"(같은 촬영의 다른 컷)을 가깝게 보기 때문에, 애매한 구간에서 픽셀로 한 번 더 본다.
const TW = 32, TH = 48, EDGE = 3;
function pixelMatch(a, b) {
  if (!a || !b || a.length !== TW * TH || b.length !== TW * TH) return null;
  let best = -1;
  for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = EDGE; y < TH - EDGE; y += 1) for (let x = EDGE; x < TW - EDGE; x += 1) {
      const va = a[y * TW + x], vb = b[(y + dy) * TW + (x + dx)];
      n += 1; sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb;
    }
    const cov = sab / n - (sa / n) * (sb / n);
    const den = Math.sqrt(Math.max(1e-9, (saa / n - (sa / n) ** 2) * (sbb / n - (sb / n) ** 2)));
    best = Math.max(best, cov / den);
  }
  return best;
}
function l2(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

// ---------- 기존 카드 ----------
function loadRefs() {
  const byP = new Map();
  for (const name of fs.readdirSync(REF_DIR)) {
    const m = name.match(REF_NAME);
    if (!m) continue;
    const [, prefix, title, copy, side] = m;
    const p = prefix === "NEW" ? `NEW_${title}` : prefix; // 카드 하나를 가리키는 키
    if (!byP.has(p)) byP.set(p, { p, prefix, title, copies: new Map() });
    const entry = byP.get(p);
    if (!entry.copies.has(copy)) entry.copies.set(copy, {});
    entry.copies.get(copy)[side === "1앞" ? "front" : "back"] = path.join(REF_DIR, name);
  }
  return [...byP.values()].sort((a, b) => a.p.localeCompare(b.p));
}

// 한 장(앞·뒤)을 기존 P들과 비교. exclude: 시험할 때 뺄 "P|NN".
function rank(front, back, refs, exclude = new Set()) {
  const fp = printOf(front);
  const bp = back ? printOf(back) : null;
  const rows = [];
  for (const ref of refs) {
    let dF = Infinity, dB = Infinity, nearF = "", nearB = "";
    for (const [copy, files] of ref.copies) {
      if (exclude.has(`${ref.p}|${copy}`)) continue;
      const rf = files.front && printOf(files.front);
      const rb = files.back && printOf(files.back);
      if (rf && fp) { const d = l2(fp, rf); if (d < dF) { dF = d; nearF = files.front; } }
      if (rb && bp) { const d = l2(bp, rb); if (d < dB) { dB = d; nearB = files.back; } }
    }
    if (dF < Infinity) rows.push({ p: ref.p, title: ref.title, copies: ref.copies.size, dF, dB, nearF, nearB });
  }
  rows.sort((a, b) => a.dF - b.dF);
  // 위 3개만 픽셀 비교(같은 P의 여러 장 중 가장 잘 맞는 장)
  const ft = tinyOf(front);
  for (const row of rows.slice(0, 3)) {
    const ref = refs.find((entry) => entry.p === row.p);
    let px = null;
    for (const [copy, files] of ref.copies) {
      if (exclude.has(`${ref.p}|${copy}`) || !files.front) continue;
      const v = pixelMatch(ft, tinyOf(files.front));
      if (v != null && (px == null || v > px)) px = v;
    }
    row.px = px;
  }
  return rows;
}

function decide(rows, hasBack) {
  const best = rows[0];
  if (!best) return { verdict: "new", reason: "기존 카드가 없어요" };
  const f = (v) => (v == null || !Number.isFinite(v) ? "-" : v.toFixed(2));
  const facts = `${best.p}와 앞면 거리 ${f(best.dF)} · 픽셀 일치 ${f(best.px)} · 뒷면 거리 ${hasBack ? f(best.dB) : "-"}`;
  if (best.dF > NEAR_FRONT) return { verdict: "new", reason: `가장 비슷한 ${best.p}도 앞면 거리 ${f(best.dF)}로 멀어요` };
  const backOk = !hasBack || best.dB <= SAME_BACK;
  if (best.px != null && best.px >= SAME_PIXEL && backOk) return { verdict: "same", p: best.p, reason: facts };
  if (best.px != null && best.px < DIFF_PIXEL) return { verdict: "new", p: best.p, reason: `${best.p}와 비슷한 사진이지만 픽셀이 달라요(${f(best.px)}). 같은 촬영의 다른 컷일 수 있어요` };
  const why = [];
  if (!backOk) why.push(`앞면은 ${best.p}와 같은데 뒷면이 달라요`);
  if (best.px == null || best.px < SAME_PIXEL) why.push("같다고 하기엔 픽셀 차이가 조금 있어요");
  return { verdict: "check", p: best.p, reason: `${why.join(" · ")} (${facts})` };
}

// ---------- 새 스캔 짝 맞추기 ----------
// 스캐너는 앞면 → 뒷면 순서로 저장한다. 파일명 순서대로 두 장씩 묶고, 어느 쪽이 앞면인지는
// 기존 카드와 더 잘 맞는 방향으로 정한다(파일명의 앞/뒤 표시는 믿지 않는다).
function pairScans(files) {
  const pairs = [];
  for (let i = 0; i < files.length; i += 2) pairs.push([files[i], files[i + 1] || null]);
  return pairs;
}

// ---------- 보고서 ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const img = (abs) => (abs ? `<img loading="lazy" src="${esc("file://" + abs)}" />` : `<span class="noimg">없음</span>`);
const VERDICT = { same: ["재고 추가", "same"], new: ["새 카드", "new"], check: ["확인 필요", "check"] };

function reportHtml(title, summary, items) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font:14px/1.5 -apple-system,sans-serif;background:#0b0b0d;color:#eee;margin:24px}
h1{font-size:20px;margin:0 0 6px}.sum{color:#aaa;margin-bottom:18px}.sum b{color:#fff}
.item{display:grid;grid-template-columns:220px 1fr;gap:16px;border-top:1px solid #2a2a30;padding:14px 0}
.pair,.cand .imgs{display:flex;gap:6px}img{width:100px;height:154px;object-fit:cover;border-radius:6px;background:#222}
.cand{display:flex;gap:14px;align-items:flex-start;margin-bottom:10px}.cand small{color:#999}
.tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;margin-right:6px}
.same{background:#1f6f43}.new{background:#2c4fa8}.check{background:#a8742c}.miss{background:#a83232}
.noimg{display:inline-grid;place-items:center;width:100px;height:154px;background:#222;border-radius:6px;color:#777}
.meta{color:#999;font-size:12px;margin:4px 0 8px}
</style></head><body><h1>${esc(title)}</h1><div class="sum">${summary}</div>${items.join("")}</body></html>`;
}

function itemHtml({ label, front, back, rows, result, expect, ok }) {
  const [word, cls] = VERDICT[result.verdict];
  const cands = rows.slice(0, 3).map((r) => `
    <div class="cand"><div class="imgs">${img(r.nearF)}${img(r.nearB)}</div>
    <div><b>${esc(r.p)}</b> <small>${esc(r.title)} · ${r.copies}장</small><br>
    <small>앞면 거리 ${r.dF.toFixed(3)} · 픽셀 일치 ${r.px == null ? "-" : r.px.toFixed(3)} · 뒷면 거리 ${Number.isFinite(r.dB) ? r.dB.toFixed(3) : "-"}</small></div></div>`).join("");
  const expectLine = expect ? `<div class="meta">정답: ${esc(expect)} ${ok ? "✓ 맞음" : "<span class='tag miss'>틀림</span>"}</div>` : "";
  return `<div class="item"><div><div class="pair">${img(front)}${img(back)}</div><div class="meta">${esc(label)}</div></div>
  <div><span class="tag ${cls}">${word}</span>${esc(result.reason)}${expectLine}${cands}</div></div>`;
}

function writeReport(name, html, json) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const htmlPath = path.join(OUT_DIR, `${name}.html`);
  fs.writeFileSync(htmlPath, html);
  fs.writeFileSync(path.join(OUT_DIR, `${name}.json`), JSON.stringify(json, null, 2));
  return htmlPath;
}

// ---------- 시험: 기존 카드 한 장씩 빼고 다시 찾기 ----------
async function selfTest() {
  const refs = loadRefs();
  const all = refs.flatMap((r) => [...r.copies.values()].flatMap((c) => [c.front, c.back]).filter(Boolean));
  await ensurePrints(all);
  const items = [];
  const json = [];
  const tally = { right: 0, wrong: 0, check: 0 };
  const dist = { sameF: [], sameB: [], otherF: [] };
  for (const ref of refs) {
    const [copy, files] = [...ref.copies.entries()][0];
    if (!files.front) continue;
    const many = ref.copies.size > 1;
    // 여러 장이면 01만 빼서 같은 P를 찾아야 하고, 한 장뿐이면 그 P를 통째로 빼서 '새 카드'가 나와야 한다.
    const exclude = new Set(many ? [`${ref.p}|${copy}`] : [...ref.copies.keys()].map((c) => `${ref.p}|${c}`));
    const rows = rank(files.front, files.back, refs, exclude);
    const result = decide(rows, Boolean(files.back));
    const expect = many ? `${ref.p} 재고 추가` : "새 카드";
    const ok = many ? result.verdict === "same" && result.p === ref.p : result.verdict === "new";
    const hard = !ok && (many ? !(result.verdict === "check" && result.p === ref.p) : result.verdict !== "check");
    if (ok) tally.right += 1; else if (hard) tally.wrong += 1; else tally.check += 1;
    if (many) {
      const own = rows.find((r) => r.p === ref.p);
      if (own) { dist.sameF.push(own.dF); dist.sameB.push(own.dB); }
    }
    const other = rows.find((r) => r.p !== ref.p);
    if (other) dist.otherF.push(other.dF);
    json.push({ p: ref.p, copy, expect, result, top: rows.slice(0, 3).map(({ p, dF, dB, px }) => ({ p, dF, dB, px })) });
    if (!ok) items.push(itemHtml({ label: `${ref.p}_${copy} (${ref.title})`, front: files.front, back: files.back, rows, result, expect, ok }));
  }
  const q = (arr, f) => { const s = [...arr].filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))].toFixed(3) : "-"; };
  const summary = `기존 ${refs.length}종으로 시험: <b>자동으로 맞음 ${tally.right}</b> · 확인 필요로 넘김 ${tally.check} · <b>틀림 ${tally.wrong}</b><br>
  같은 카드끼리 앞면 거리 중앙 ${q(dist.sameF, 0.5)} / 95% ${q(dist.sameF, 0.95)} / 최대 ${q(dist.sameF, 1)} ·
  뒷면 95% ${q(dist.sameB, 0.95)} / 최대 ${q(dist.sameB, 1)}<br>
  가장 가까운 다른 카드 앞면 거리 최소 ${q(dist.otherF, 0)} / 5% ${q(dist.otherF, 0.05)} / 중앙 ${q(dist.otherF, 0.5)}<br>
  기준: 후보 = 앞면 거리 ≤ ${NEAR_FRONT} / 같은 카드 = 픽셀 ≥ ${SAME_PIXEL} · 뒷면 ≤ ${SAME_BACK} / 다른 카드 = 픽셀 < ${DIFF_PIXEL}<br>
  아래에는 자동으로 맞지 않은 것만 보여요.`;
  const file = writeReport("self-test", reportHtml("기존 카드로 비교 시험", summary, items), { tally, json });
  console.log(summary.replace(/<br>/g, "\n").replace(/<[^>]+>/g, ""));
  console.log(file);
}

// ---------- 새 스캔 대조 ----------
const LAST = () => path.join(OUT_DIR, "last.json");
const APPLIED = () => path.join(OUT_DIR, "applied.json");
const NEW_QUEUE = () => path.join(OUT_DIR, "new-cards.json");
const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

// 새 스캔 폴더를 대조한다. 이미 반영한 스캔은 뺀다. 결과는 last.json 에 두고 반영할 때 그걸 쓴다.
async function matchFolder(folder, { report = true } = {}) {
  const abs = path.resolve(folder);
  const applied = readJson(APPLIED(), {});
  const all = fs.readdirSync(abs).filter((n) => IMAGE_EXT.test(n) && !n.startsWith(".")).sort().map((n) => path.join(abs, n));
  const files = all.filter((f) => !applied[keyOf(f)]);
  const refs = loadRefs();
  const refFiles = refs.flatMap((r) => [...r.copies.values()].flatMap((c) => [c.front, c.back]).filter(Boolean));
  await ensurePrints([...refFiles, ...files]);
  const items = [];
  const html = [];
  const count = { same: 0, new: 0, check: 0 };
  for (const [a, b] of pairScans(files)) {
    let rows = rank(a, b, refs);
    let front = a, back = b;
    if (b) {
      const swapped = rank(b, a, refs);
      if (swapped[0] && rows[0] && swapped[0].dF < rows[0].dF) { rows = swapped; front = b; back = a; }
    }
    const result = decide(rows, Boolean(back));
    count[result.verdict] += 1;
    items.push({
      id: keyOf(front),
      front, back,
      backKey: back ? keyOf(back) : "",
      result,
      top: rows.slice(0, 3).map(({ p, title, copies, dF, dB, px, nearF, nearB }) => ({ p, title, copies, dF, dB: Number.isFinite(dB) ? dB : null, px, nearF, nearB })),
    });
    html.push(itemHtml({ label: `${path.basename(front)}${back ? " / " + path.basename(back) : ""}`, front, back, rows, result }));
  }
  const out = { folder: abs, at: new Date().toISOString(), skipped: all.length - files.length, count, items };
  writeJson(LAST(), out);
  if (report) {
    const summary = `새 스캔 ${files.length}장(${items.length}짝)${out.skipped ? ` · 이미 반영한 ${out.skipped}장 제외` : ""}: <b>재고 추가 ${count.same}</b> · <b>새 카드 ${count.new}</b> · <b>확인 필요 ${count.check}</b><br>파일은 아직 옮기거나 이름을 바꾸지 않았어요.`;
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    out.reportFile = writeReport(`match-${stamp}`, reportHtml("새 스캔 ↔ 기존 카드 비교", summary, html), out);
    out.summary = summary.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "");
  }
  return out;
}

// ---------- 재고조사표 ----------
// stock-inventory.json(앱 빌드가 읽는 것)과 stock-inventory.csv(사람이 보는 표)를 같이 고친다.
function readSheet() {
  const rows = readJson(path.join(SHEET_DIR, "stock-inventory.json"), []);
  const csvText = fs.readFileSync(path.join(SHEET_DIR, "stock-inventory.csv"), "utf8");
  const bom = csvText.startsWith("﻿");
  const header = csvText.replace(/^﻿/, "").split(/\r?\n/, 1)[0].split(",");
  return { rows, header, bom };
}
function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function writeSheet({ rows, header, bom }) {
  writeJson(path.join(SHEET_DIR, "stock-inventory.json"), rows);
  const lines = [header.join(","), ...rows.map((row) => header.map((col) => csvCell(row[col])).join(","))];
  fs.writeFileSync(path.join(SHEET_DIR, "stock-inventory.csv"), (bom ? "﻿" : "") + lines.join("\r\n") + "\r\n");
}

// 카드 키(P### 또는 NEW_제품명)로 재고조사표 줄 찾기
function sheetRowOf(sheet, key) {
  if (key.startsWith("NEW_")) return sheet.rows.find((r) => !r["제품번호"] && `NEW_${r["제품명"]}` === key);
  return sheet.rows.find((r) => r["제품번호"] === key);
}

// ---------- 반영 ----------
// decisions: [{ id, to }]. to = "P012"(그 카드에 재고 추가) | "new"(새 카드로 AI 조사) | "skip"(이번엔 두기)
function applyDecisions(decisions) {
  const last = readJson(LAST(), null);
  if (!last) throw new Error("먼저 비교를 실행해 주세요.");
  const applied = readJson(APPLIED(), {});
  const queue = readJson(NEW_QUEUE(), []);
  const sheet = readSheet();
  const refs = loadRefs();
  const done = { stock: [], new: [], skip: 0, errors: [] };
  for (const { id, to } of decisions) {
    const item = last.items.find((entry) => entry.id === id);
    if (!item) { done.errors.push(`${id}: 비교 결과에 없어요`); continue; }
    if (applied[item.id]) { done.errors.push(`${path.basename(item.front)}: 이미 반영했어요`); continue; }
    if (!to || to === "skip") { done.skip += 1; continue; }
    if (to === "new") {
      // info 는 AI 조사 단계가 채운다(그룹·앨범/버전·멤버·제품명 등). 채워져야 입고 폴더에 들어간다.
      queue.push({ id: item.id, front: item.front, back: item.back, at: new Date().toISOString(), nearest: item.top.map(({ p, title, dF }) => ({ p, title, dF })), info: null });
      applied[item.id] = { to: "new", at: new Date().toISOString() };
      if (item.backKey) applied[item.backKey] = applied[item.id];
      done.new.push(path.basename(item.front));
      continue;
    }
    const ref = refs.find((entry) => entry.p === to);
    const row = sheetRowOf(sheet, to);
    if (!ref || !row) { done.errors.push(`${to}: 기존 카드나 재고조사표 줄이 없어요`); continue; }
    const next = String(Math.max(0, ...[...ref.copies.keys()].map(Number)) + 1).padStart(2, "0");
    const frontName = `${ref.prefix}_${ref.title}_${next}_1앞.jpg`;
    const backName = `${ref.prefix}_${ref.title}_${next}_2뒤.jpg`;
    try {
      // COPYFILE_EXCL: 같은 이름이 있으면 덮어쓰지 않고 멈춘다.
      fs.copyFileSync(item.front, path.join(REF_DIR, frontName), fs.constants.COPYFILE_EXCL);
      if (item.back) fs.copyFileSync(item.back, path.join(REF_DIR, backName), fs.constants.COPYFILE_EXCL);
    } catch (error) {
      done.errors.push(`${to}: 복사 실패 (${error.message})`);
      continue;
    }
    // 복사본은 수정시각이 바뀌니 특징 벡터를 새 키로 옮겨 다시 계산하지 않게 한다.
    for (const [src, name] of [[item.front, frontName], [item.back, backName]]) {
      if (!src) continue;
      const hit = cache[keyOf(src)];
      if (hit) cache[keyOf(path.join(REF_DIR, name))] = hit;
    }
    ref.copies.set(next, { front: path.join(REF_DIR, frontName), back: item.back ? path.join(REF_DIR, backName) : undefined });
    row["수량"] = String((Number(row["수량"]) || 0) + 1);
    row._fronts = [...(row._fronts || []), frontName];
    row["해당 스캔 앞면 파일들"] = row._fronts.join(", ");
    applied[item.id] = { to, files: [frontName, item.back ? backName : null].filter(Boolean), at: new Date().toISOString() };
    if (item.backKey) applied[item.backKey] = applied[item.id];
    done.stock.push({ p: to, file: frontName, qty: row["수량"] });
  }
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  writeSheet(sheet);
  writeJson(APPLIED(), applied);
  writeJson(NEW_QUEUE(), queue);
  return done;
}

// ---------- 입고 폴더 ----------
// 개발팀·관리자에 넘기는 형식(2026-12-01 결정):
//   입고_YYYY-MM-DD/입고표.xlsx + 이미지/P###_..._NN_1앞|2뒤.jpg
//   수량은 '이번에 들어온 장수'만 적는다(총수량 X). 서버 재고는 판매로 줄어들기 때문에 관리자는 더하기만 한다.
//   제품번호는 관리자가 매긴다(2026-12-01). 있는 카드 = 제품번호(또는 제품명) → 재고 추가,
//   새 카드 = 제품번호 빈칸 + 제품명 → 관리자가 새 번호를 매김. 그래서 제품명은 카드마다 달라야 한다.
const PACKAGE_ROOT = process.env.PHOTOCARD_PACKAGE_DIR || path.join(process.env.HOME || "", "포토카드 입고");
const PACKAGED = () => path.join(OUT_DIR, "packaged.json");
const INTAKE_COLUMNS = ["제품번호", "수령일", "구분", "그룹", "앨범/버전", "행사코드", "행사명", "행사 종류", "멤버", "제품명", "등급", "이번 입고 수량", "앞면 파일", "뒷면 파일", "확신도", "시세(원)", "시세 출처", "시세 확인일", "메모"];
// AI 조사 결과(info)에 꼭 있어야 하는 칸
const NEW_REQUIRED = ["구분", "그룹", "앨범/버전", "멤버", "제품명"];

// 행사(2026-12-09): 새 카드는 관리자 행사 목록(service/shared/stock-catalog.js 의 ALBUM_UNITS)의 코드로만 적는다.
// 이름을 직접 쓰면 오타로 같은 카드가 두 행사로 갈릴 수 있어서다. 목록에 없으면 "NEW" + 행사명 + 행사 종류.
// 서버가 생기기 전이라 관리자에서 새로 만든 행사는 여기 목록에 없다(그때는 NEW로 넘기고 관리자가 골라 준다).
const CATALOG_FILE = path.join(PROJECT, "service", "shared", "stock-catalog.js");
const EVENT_TYPE_LABELS = { album: "앨범 수록", pob: "사전예약 특전", fansign: "팬사인 / 영상통화", japan: "일본반 특전", unknown: "기타" };
function loadEvents() {
  try {
    const vm = require("vm");
    const box = {};
    vm.runInNewContext(`${fs.readFileSync(CATALOG_FILE, "utf8")}\n;this.units = typeof ALBUM_UNITS !== "undefined" ? ALBUM_UNITS : [];`, box);
    return box.units.map((u) => ({ code: u.id, artistId: u.artistId, album: u.album || "", name: u.event || "", type: EVENT_TYPE_LABELS[u.eventType] || "기타" }));
  } catch (error) {
    return [];
  }
}
function eventProblem(info, events = loadEvents()) {
  const code = String(info["행사코드"] || "").trim();
  if (!code) return "행사코드";
  if (code.toUpperCase() === "NEW") {
    if (!String(info["행사명"] || "").trim()) return "행사명(새 행사)";
    if (!Object.values(EVENT_TYPE_LABELS).includes(String(info["행사 종류"] || "").trim())) return "행사 종류(새 행사)";
    return "";
  }
  return events.some((e) => e.code === code) ? "" : `행사코드 ${code}가 목록에 없음`;
}

function missingInfo(entry, events) {
  if (!entry.info) return ["AI 조사 전"];
  if (entry.info.sameAs) return [];
  const missing = NEW_REQUIRED.filter((key) => !String(entry.info[key] || "").trim());
  const ev = eventProblem(entry.info, events);
  return ev ? [...missing, ev] : missing;
}

// 아직 입고 폴더로 안 넘긴 것: 반영한 재고 추가 + 조사가 끝난 새 카드
function pendingPackage() {
  const applied = readJson(APPLIED(), {});
  const packaged = readJson(PACKAGED(), {});
  const seen = new Set();
  const stock = [];
  for (const [key, entry] of Object.entries(applied)) {
    if (!/^(P\d+|NEW_)/.test(entry.to) || !entry.files?.length) continue;
    // 앞·뒷면 스캔 두 키가 같은 기록을 가리키므로 복사한 파일 이름으로 한 번만 센다.
    const sig = entry.files.join("|");
    if (seen.has(sig) || packaged[sig]) continue;
    seen.add(sig);
    stock.push({ key: sig, ...entry });
  }
  const queue = readJson(NEW_QUEUE(), []);
  const fresh = queue.filter((entry) => !entry.packaged);
  const events = loadEvents();
  return {
    stock,
    ready: fresh.filter((entry) => !missingInfo(entry, events).length),
    waiting: fresh.filter((entry) => missingInfo(entry, events).length).map((entry) => ({ id: entry.id, front: entry.front, back: entry.back, missing: missingInfo(entry, events) })),
  };
}

function buildPackage({ date = new Date() } = {}) {
  const pending = pendingPackage();
  if (!pending.stock.length && !pending.ready.length) throw new Error("넘길 게 없어요. 재고 추가를 반영하거나 새 카드 조사를 마쳐 주세요.");
  const sheet = readSheet();
  const refs = loadRefs();
  const day = date.toISOString().slice(0, 10);
  let dir = path.join(PACKAGE_ROOT, `입고_${day}`);
  for (let n = 2; fs.existsSync(dir); n += 1) dir = path.join(PACKAGE_ROOT, `입고_${day}_${n}`);
  const imgDir = path.join(dir, "이미지");
  fs.mkdirSync(imgDir, { recursive: true });
  const rowsByP = new Map(); // P → 입고표 한 줄(여러 장이면 수량·파일을 합친다)
  const addLine = (p, kind, base, front, back) => {
    if (!rowsByP.has(p)) rowsByP.set(p, { ...base, "제품번호": p.startsWith("NEW_") ? "" : p, kind, "수령일": day, fronts: [], backs: [] });
    const row = rowsByP.get(p);
    row.fronts.push(front);
    if (back) row.backs.push(back);
    fs.copyFileSync(path.join(REF_DIR, front), path.join(imgDir, front));
    if (back) fs.copyFileSync(path.join(REF_DIR, back), path.join(imgDir, back));
  };
  const events = loadEvents();
  // 행사코드가 목록 코드면 행사명·종류는 목록 값으로 채운다(사람이 읽는 용도). 있는 카드(재고 추가)는 행사를 비운다: 관리자가 지금 행사 그대로 둔다.
  const withEvent = (info) => {
    const code = String(info["행사코드"] || "").trim();
    const hit = events.find((e) => e.code === code);
    return hit ? { "행사코드": code, "행사명": hit.name, "행사 종류": hit.type } : { "행사코드": code.toUpperCase() === "NEW" ? "NEW" : code, "행사명": info["행사명"] || "", "행사 종류": info["행사 종류"] || "" };
  };
  const pick = (row) => Object.fromEntries(["구분", "그룹", "앨범/버전", "멤버", "제품명", "등급", "확신도", "시세(원)", "시세 출처", "시세 확인일"].map((k) => [k, row?.[k] ?? ""]));

  // 1) 재고 추가: 스캔 폴더에 이미 다음 장 이름으로 복사돼 있다(반영 단계).
  for (const entry of pending.stock) {
    const [front, back] = [entry.files.find((f) => f.includes("_1앞")), entry.files.find((f) => f.includes("_2뒤"))];
    addLine(entry.to, "추가", pick(sheetRowOf(sheet, entry.to)), front, back);
  }

  // 2) 새 카드: 제품번호 없이 NEW_제품명 으로 스캔 폴더·재고조사표에 넣는다(번호는 관리자가 매긴다).
  //    sameAs 로 같은 새 카드끼리 묶는다. 제품명이 이미 있으면 같은 카드일 수 있어 넘기지 않고 남긴다.
  const queue = readJson(NEW_QUEUE(), []);
  const titles = new Set(sheet.rows.map((r) => r["제품명"]));
  const keyOfEntry = new Map();
  const slugName = (text) => String(text).trim().replace(/[\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "");
  const skipped = [];
  const ordered = [...pending.ready].sort((a, b) => Boolean(a.info.sameAs) - Boolean(b.info.sameAs));
  for (const entry of ordered) {
    const lead = entry.info.sameAs ? queue.find((q) => q.id === entry.info.sameAs) : entry;
    const info = lead.info;
    const title = slugName(info["제품명"]);
    let key = keyOfEntry.get(lead.id);
    if (!key) {
      if (titles.has(title)) { skipped.push(`${path.basename(entry.front)}: 제품명 ${title}가 이미 있어요`); continue; }
      key = `NEW_${title}`;
      keyOfEntry.set(lead.id, key);
      titles.add(title);
    }
    const copy = String((rowsByP.get(key)?.fronts.length || 0) + 1).padStart(2, "0");
    const front = `NEW_${title}_${copy}_1앞.jpg`;
    const back = entry.back ? `NEW_${title}_${copy}_2뒤.jpg` : "";
    fs.copyFileSync(entry.front, path.join(REF_DIR, front), fs.constants.COPYFILE_EXCL);
    if (back) fs.copyFileSync(entry.back, path.join(REF_DIR, back), fs.constants.COPYFILE_EXCL);
    for (const [src, name] of [[entry.front, front], [entry.back, back]]) {
      const hit = src && cache[keyOf(src)];
      if (hit && name) cache[keyOf(path.join(REF_DIR, name))] = hit;
    }
    addLine(key, "신규", { ...pick(info), ...withEvent(info), "제품명": title, "메모": info["메모"] || "" }, front, back);
    let sheetRow = sheetRowOf(sheet, key);
    if (!sheetRow) {
      sheetRow = { ...Object.fromEntries(sheet.header.map((k) => [k, ""])), ...pick(info), "제품번호": "", "수령일": day, "제품명": title, "수량": "0", "메모": info["메모"] || "", _fronts: [], "등급": info["등급"] || "NORMAL" };
      sheet.rows.push(sheetRow);
    }
    sheetRow["수량"] = String((Number(sheetRow["수량"]) || 0) + 1);
    sheetRow._fronts = [...(sheetRow._fronts || []), front];
    sheetRow["해당 스캔 앞면 파일들"] = sheetRow._fronts.join(", ");
    const qEntry = queue.find((q) => q.id === entry.id);
    if (qEntry) { qEntry.packaged = path.basename(dir); qEntry.file = front; }
  }

  // 있는 카드(제품번호 순) 먼저, 새 카드(제품번호 빈칸)는 뒤에
  const lines = [...rowsByP.values()].sort((a, b) => (a.kind === b.kind ? (a["제품번호"] || a["제품명"]).localeCompare(b["제품번호"] || b["제품명"]) : a.kind === "추가" ? -1 : 1));
  const table = [INTAKE_COLUMNS, ...lines.map((row) => INTAKE_COLUMNS.map((col) => {
    if (col === "이번 입고 수량") return row.fronts.length;
    if (col === "앞면 파일") return row.fronts.join(", ");
    if (col === "뒷면 파일") return row.backs.join(", ");
    return row[col] ?? "";
  }))];
  if (!lines.length) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`넘길 게 없어요. ${skipped.join(" / ")}`);
  }
  writeXlsx(path.join(dir, "입고표.xlsx"), table);

  const packaged = readJson(PACKAGED(), {});
  for (const entry of pending.stock) packaged[entry.key] = path.basename(dir);
  writeJson(PACKAGED(), packaged);
  writeJson(NEW_QUEUE(), queue);
  writeSheet(sheet);
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  const added = lines.filter((r) => r.kind === "추가").map((r) => r.fronts.length);
  const fresh = lines.filter((r) => r.kind === "신규").map((r) => r.fronts.length);
  return {
    skipped,
    dir,
    rows: table.length - 1,
    stockCards: added.reduce((n, v) => n + v, 0),
    newKinds: fresh.length,
    newCards: fresh.reduce((n, v) => n + v, 0),
    waiting: pending.waiting.length,
  };
}

module.exports = { matchFolder, applyDecisions, selfTest, pendingPackage, buildPackage, loadEvents, INTAKE_COLUMNS, REF_DIR, OUT_DIR, PACKAGE_ROOT, thresholds: { NEAR_FRONT, SAME_PIXEL, DIFF_PIXEL, SAME_BACK } };

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === "--test") selfTest();
  else if (arg === "--events") loadEvents().forEach((e) => console.log(`${e.code}\t${e.artistId} · ${e.album} · ${e.name} (${e.type})`));
  else if (arg) matchFolder(arg).then((out) => { console.log(out.summary); console.log(out.reportFile); });
  else console.log("사용법: node tools/photocard-intake/match.js <새 스캔 폴더> | --test | --events(행사코드 목록)");
}
