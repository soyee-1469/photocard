# 포토카드 앱 전달 (2026-12-01)

개발자용 변경 정리. 기준 커밋 `e2064f4`(11/30 마지막 전달분) 이후 33개 커밋.

- 전체 변경 비교: https://github.com/soyee-1469/photocard/compare/e2064f4...main
- 라이브 시안: https://photocard-kappa-nine.vercel.app/service/app/
- 새 관리자(1단계): https://photocard-kappa-nine.vercel.app/service/admin/

> 저장은 전부 브라우저 localStorage다. 서버가 붙을 때 바꿀 곳은 아래 "서버 연결 지점"에 모았다.

## 1. 상품 구조: 일반 랜덤 / 레어 랜덤

| | 일반 랜덤 (Normal) | 레어 랜덤 (Rare) |
|---|---|---|
| 구성 | 가수별 앨범 포토카드 | 가수별 특전 카드(럭키드로우, 예판특전, MD 특전 등) |
| 데이터 | `STOCK_PRODUCTS` (`line` 없음 = random) | `RARE_PRODUCTS` (`line: "rare"`, id `<artist>-rare`) |
| 가격(TP=원) | BLACKPINK·SEVENTEEN·TWICE 8,000 / BTS 9,000 / CORTIS 12,000 | 11,000 / 12,000 / 13,000 |
| 홈 위치 | 아래 "일반 랜덤" 선반 캐러셀 | 위 "레어 랜덤" 가로 레일(3초 자동 넘김) + 전체보기 2열 |
| 이미지 띠 | NORMAL | RARE |

- 생성: `service/scripts/build-stock-catalog.py` → `service/shared/stock-catalog.js`. 특전(`구분=특전`)은 `RARE_PRODUCTS`로만 가고 일반 상품에 섞이지 않는다.
- 등급: `NORMAL` 일반 / `RARE` 레어(=특전) / `SUPER_RARE` 희귀(예정, 재고 없음). 예전 `SPECIAL`은 `RARE`로 바뀜.
- 특전 스캔 82장 추가: `assets/photocards/` (레어 상품 카드 사진).
- 선반 커버: 앨범 실물 비율 투명 PNG `assets/covers/<GROUP>/shelf/*.png` (같은 정사각 캔버스·같은 축척·바닥 맞춤). `SHELF_GROUPS[].shelfCovers`.

## 2. 화면 규칙 (손님 앱 `service/app/`)

**레어는 구성 숫자를 숨긴다**
- 종수·남은 장수·카드 번호를 보이지 않는다: 목록, 상세, 결제 시트, 펼침, 결과 모두.
- 남은 재고 ≤ 기준(기본 5, 상품별 `lowStock`)이면 RARE 띠 아래 "소량 재고".
- 상세 문구 "특전 카드 중 랜덤 1장", 결과 제목 "<가수> 특전".

**품절**
- 상품의 모든 카드가 0장이 되면 품절(관리자 상태가 판매중이어도). 일반·레어 모두 마지막 1장까지 판다(예전 "2종 미만 판매중지" 규칙 삭제, `MIN_DRAWABLE_KINDS = 1`).
- 상세 구성의 카드별 품절 표시: **일반은 보인다**(흑백 + "품절"), **레어는 숨긴다**(`SHOW_RARE_CARD_SOLDOUT = false`). 상세 안내 문구도 두지 않는다(2026-12-01 결정으로 뺌). 일부 카드 소진 가능성은 이용약관 제4조(v1.1)에만 있다.
  - 운영 결정(2026-12-01): 우선 이대로 간다. 나중에 문제가 되면 상세 구성에서 **앞면(흐린 사진)을 빼고 뒷면만** 보여 주고, **"N종 중 1종 랜덤"**처럼 종수 기준 문구로 바꾼다.
- 레어 품절: 검정 "품절" 띠 + 흑백. 일반 선반: "품절" 글자만.

**연속 뽑기**
- 최대 5장, 남은 재고가 적으면 그 장수까지(`multiCount`). 1장 남으면 1장 뽑기만.
- 개봉 포장 수: 뽑기 전 재고가 5장 미만이면 그 장수만큼 부채꼴, 아니면 5개 부채꼴/10개 원형.
- 2~4장 펼침 배치 추가(`SPREAD_SMALL`).
- 버그 수정: 관리자 저장본이 있을 때 뽑기가 재고를 줄이지 않아 같은 1장짜리 카드가 두 번 나오던 문제. 이제 한 배열에서 줄이고 저장(`draw` → `saveRegisterStock`).

**그 밖**
- 홈 섹션 제목 "레어 랜덤 / 일반 랜덤", 강약(제목 22 > 가수명 18 > 가격 15), 띠·뱃지는 어두운 반투명으로 차분하게.
- 관리자 "미노출" 상품은 홈·전체보기에서 빠짐(`shownOnHome`), 홈 순서는 `pack.sort`(`homeOrder`).
- 공지: 목록 → 상세로 열림, 노출 기간·상단 고정 반영. 기본 공지 "토마톡 포토카드 오픈 안내"(`shared/common.js` `DEFAULT_NOTICES`).
- 교환 확인 시트(교환하기 → 한 번 더 확인), 지갑 이름 표시.
- 보유 카드·레어 목록 줄 간격 확대.

## 3. 새 관리자 1단계 (`service/admin/`)

기존 관리자(`service/register/`)는 그대로 두고 옆에 새로 만들었다. 같은 저장소 키(`REGISTER_KEY`)를 쓰므로 저장하면 같은 브라우저의 손님 앱에 바로 반영된다.

- **상품**: 일반 랜덤 / 레어 특전 탭, 홈 순서(▲▼), 가격·판매 상태·노출, 레어 "소량 재고" 기준
  - 일반: 선반 이미지 올리기·순서·빼기(`pack.shelfCovers`)
  - 레어: 대표 이미지(특전 뒷면 3장) 고르기(`pack.heroBacks`)
  - 구성 묶음: 특전 종류·판매처 → 앱 뱃지와 구성 묶음(`pack.units`, 같은 id로 재고표 유닛을 덮어씀)
  - 카드: P번호, 앞뒤 사진, 멤버, 등급, 재고, 묶음, 추가·삭제
- **인기 상품**: 상품별 조회·뽑기 클릭·판매 장수·전환율, 기간(오늘/7일/30일/전체). 손님 개인 정보 없이 합계만.

## 4. 데이터 변경 요약

`pack`(상품) 필드 추가: `line`("random"|"rare"), `sort`, `units[]`, `shelfCovers[]`, `heroBacks[]`, `lowStock`
`unit`(구성 묶음): `{ id, name, badge(특전 종류), eventName(판매처), eventType }` — 앱 뱃지 문구 규칙은 `rareBadgeLabels`
집계 이벤트(`photocard-stats-v1`): `{ t, type: "view"|"buy"|"sale", id: productId, n }`

localStorage 키: `photocard-register-v5`(상품·카드·재고), `photocard-stats-v1`(집계), `photocard-notices-v1`(공지), 그 밖 기존 키 그대로.

## 5. 서버 연결 지점

| 할 일 | 위치 |
|---|---|
| 관리자 읽기·쓰기 → API | `service/admin/store.js` `loadStore` / `saveStore` / `loadStats` |
| 손님 앱 상품·재고 읽기 → API | `service/app/app.js` `registerStore` / `registerPack` / `catalog` |
| 뽑기(재고 차감) → 서버에서 원자적으로 | `draw` / `saveRegisterStock` (지금은 클라이언트에서 무작위 + 차감) |
| 인기 집계 이벤트 → API | `service/shared/common.js` `trackStat` |
| 관리자 묶음 덮어쓰기 조회 | `shared/common.js` `adminUnitOf` |
| 공지 | `shared/common.js` `readNoticeStore` |

뽑기 무작위와 재고 차감은 반드시 서버로 옮겨야 한다(지금은 데모용).

## 6. 스위치(상수)

| 상수 | 값 | 뜻 |
|---|---|---|
| `SHOW_RARE_CARD_SOLDOUT` | false | 레어 상세의 카드별 품절 표시(일반은 항상 표시) |
| `RARE_LOW` | 5 | 레어 "소량 재고" 기본 기준 |
| `MULTI_MAX` | 5 | 연속 뽑기 최대 장수 |
| `MIN_DRAWABLE_KINDS` | 1 | 이 종류 수 미만이면 판매중지 |
| `SHOW_RARITY` | false | 손님에게 등급 뱃지 표시 |

## 7. 남은 결정·할 일

- 법률 검토: 랜덤 상품 구성·확률 표시, 소진 카드를 목록에 남기는 방식, 레어 수량 숨김, 청약 철회 문구(실물 배송인데 "디지털 콘텐츠"로 적혀 있음), TOTT→TP 구조, 미성년자, 해외 판매. 질문지는 대화에서 정리해 전달함.
- 판매처 미확인 특전: 조사 결과 BLACKPINK 셀카 = 위드뮤(확실), SEVENTEEN 생일력 = YES24(중간), BLACKPINK 드레스 = 공용 특전(중간), CORTIS P016 = 미확인. 반영 여부 결정 대기 (새 관리자 구성 묶음에서 바로 바꿀 수 있음).
- 레어 대표 이미지 변경(변경사항 문서 4번): 쓸 이미지 결정 대기.
- 관리자 2단계(입고·재고, P번호 기준), 3단계(대시보드 매출, 가맹, 계정·권한).
